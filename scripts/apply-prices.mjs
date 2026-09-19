/*
 * Stamp src/data/prices.json onto the artifacts the browser downloads.
 *
 * Most of the site is priced at render time (src/lib/prices.js), but four
 * things are shipped as pre-built files and never pass through Astro:
 *
 *   src/data/catalogue.json        the product record, incl. its <li> loop tile
 *   public/assets/catalogue.json   what cart.js multiplies by the quantity
 *   public/assets/loops.json       the tiles fbj.js paints when a visitor sorts
 *                                  or searches — client-rendered, so they never
 *                                  meet applyPrices()
 *   the three cart/checkout captures, and the cart-templates.json built from
 *   them, which show a price before cart.js has replaced it
 *
 * Leaving any one of them behind is how a $4.00 survives in a corner nobody
 * looks at until a shopper sorts by price. Re-run after editing prices.json:
 *
 *     node scripts/apply-prices.mjs
 *
 * It is idempotent: it rewrites whatever amount is there to the current one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const write = (p, s) => fs.writeFileSync(path.join(ROOT, p), s);

/* scripts/catalogue.py and scripts/cart-templates.py write these files with
   Python's json defaults, which escape every non-ASCII character. Matching that
   keeps the diff to the figures that actually changed. */
const ascii = (s) => s.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const asciiJson = (value, indent) => ascii(JSON.stringify(value, null, indent));

const prices = readJson('src/data/prices.json').products;
const catalogue = readJson('src/data/catalogue.json');

const byId = new Map(catalogue.filter((p) => prices[p.slug] != null).map((p) => [String(p.id), prices[p.slug]]));
const money = (n) => n.toFixed(2);

const missing = catalogue.filter((p) => prices[p.slug] == null).map((p) => p.slug);
if (missing.length) { console.error('no price for:', missing.join(', ')); process.exit(1); }

/* The same tile rewrite src/lib/prices.js does, applied to stored markup.
   A tile is delimited by the next tile's opening <li>, not by a closing tag. */
const TILE_SPLIT = /(?=<li class="(?:product |wc-block-grid__product))/;
// WordPress prints the symbol as `&#036;` in some templates and as a literal
// `$` in the Blocks grid; a regex that knows only one of them silently skips
// half the tiles, which is how /cart/ kept the placeholder after the rest of
// the site was fixed.
const AMOUNT = /(<span class="woocommerce-Price-currencySymbol"[^>]*>(?:&#0?36;|\$)<\/span>)\s*([\d,]+\.\d{2})/g;
const DATA_PRICE = /data-price="[\d.]+"/g;
const PRODUCT_HREF = /href="([^"]*\/product\/[a-z0-9-]+\/)"/;

let rewritten = 0;
const unresolved = [];

const IS_TILE = /^<li class="(?:product |wc-block-grid__product)/;

function priceTiles(html, where) {
  if (!html) return html;
  const parts = html.split(TILE_SPLIT);
  for (let i = 0; i < parts.length; i += 1) {
    const tile = parts[i];
    // split() emits no empty leading element when the string IS a tile, so
    // every part has to be tested rather than assuming the first is a prefix.
    if (!IS_TILE.test(tile)) continue;
    if (!/woocommerce-Price-currencySymbol|data-price="/.test(tile)) continue;
    const id = tile.match(/post-(\d+)/)?.[1] ?? tile.match(/data-product_id="(\d+)"/)?.[1] ?? null;
    const slug = tile.match(PRODUCT_HREF)?.[1]?.match(/\/product\/([a-z0-9-]+)\//)?.[1] ?? null;
    const price = (id && byId.get(id)) ?? (slug && prices[slug]) ?? null;
    if (price == null) { unresolved.push(`${where}: post ${id ?? '?'} / ${slug ?? '?'}`); continue; }
    parts[i] = tile
      .replace(AMOUNT, (_m, symbol) => { rewritten += 1; return `${symbol}${money(price)}`; })
      .replace(DATA_PRICE, `data-price="${money(price)}"`);
  }
  return parts.join('');
}

/* 1. src/data/catalogue.json — the scalar price and the stored loop tile. */
for (const p of catalogue) {
  p.price = money(prices[p.slug]);
  p.regularPrice = money(prices[p.slug]);
  p.loop = priceTiles(p.loop, `catalogue ${p.slug}`);
}
write('src/data/catalogue.json', asciiJson(catalogue, 1));

/* 2 + 3. The two browser copies, rebuilt from the record above exactly the way
   scripts/catalogue.py builds them, so this script and that one agree. */
const loops = readJson('public/assets/loops.json');
for (const l of loops) {
  const slug = l.slug;
  l.price = prices[slug];
  l.loop = catalogue.find((p) => p.slug === slug)?.loop ?? priceTiles(l.loop, `loops ${slug}`);
}
write('public/assets/loops.json', asciiJson(loops));

const slim = readJson('public/assets/catalogue.json');
for (const p of slim) p.price = money(prices[p.slug]);
write('public/assets/catalogue.json', asciiJson(slim));

/* 4. The cart and checkout captures.
 *
 * cart-empty.html carries WooCommerce's "New in store" tile grid, so it is
 * priced per tile like any other listing.
 *
 * cart-filled.html and checkout-filled.html are React-rendered Blocks panels
 * captured with ONE unit of one product in the basket. cart.js overwrites
 * every figure in them from catalogue.json the moment it runs, but the capture
 * is what a reader sees first, and it printed $4.00 in plain money spans that
 * carry no currency-symbol element of their own. Because the captured quantity
 * is one, the line price, the subtotal and the total are all the same number:
 * that product's unit price. Anything else in there would be arithmetic this
 * script has no business doing, so it asserts the quantity instead.
 */
write('src/data/cart-empty.html', priceTiles(read('src/data/cart-empty.html'), 'cart-empty.html'));

const BLOCKS_AMOUNT = /\$[\d,]+\.\d{2}/g;
const CAPTURED_ITEM = { slug: 'blank-basketball-jerseys', name: 'Blank Basketball Jerseys' };

for (const f of ['src/data/cart-filled.html', 'src/data/checkout-filled.html']) {
  let html = read(f);
  if (!html.includes(CAPTURED_ITEM.name)) { unresolved.push(`${f}: no longer holds ${CAPTURED_ITEM.name}`); continue; }
  if (!/Total price for 1 |value="1"/.test(html)) { unresolved.push(`${f}: captured quantity is not 1`); continue; }
  const price = prices[CAPTURED_ITEM.slug];
  html = html.replace(BLOCKS_AMOUNT, () => { rewritten += 1; return `$${money(price)}`; });
  write(f, html);
}

if (unresolved.length) {
  console.error(`${unresolved.length} block(s) could not be priced:`);
  for (const u of unresolved) console.error('  ', u);
  process.exit(1);
}

/* 5. public/assets/cart-templates.json is built from those three files by
 *    scripts/cart-templates.py, which also pins React's per-render ids. Run it
 *    rather than re-implementing it, so the two can never disagree. */
execFileSync('python3', [path.join(ROOT, 'scripts', 'cart-templates.py')], { stdio: 'inherit' });

console.log(`priced ${catalogue.length} products; ${rewritten} amounts rewritten in stored markup`);
