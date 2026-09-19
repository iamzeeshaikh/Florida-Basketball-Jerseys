/*
 * The price, in one place.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * WooCommerce shipped every one of the 42 products at $4.00 — a placeholder
 * somebody typed into the WordPress admin and never replaced. The migration
 * carried it faithfully into three separate places: the amount a visitor reads
 * on a tile and under a product's <h1>, the `price` field of the Product
 * schema Google reads, and the `catalogue.json` the client-side cart adds up.
 * Merchant listings were the site's best surface — 57 clicks at a 46% CTR —
 * and every one of those shoppers clicked a $4 jersey, landed on a page that
 * repeated $4, and left. That is the exact shape of the misrepresentation that
 * has suspended a sibling site three times.
 *
 * ── How this is fixed ────────────────────────────────────────────────────────
 * src/data/prices.json is the only file with a number in it. Everything that
 * renders a price derives from here, so the page, the schema, the tile and the
 * cart cannot drift apart:
 *
 *   product <h1> line   showStartingPrice()      site.js
 *   listing tiles       applyPrices()            this file, via [...path].astro
 *   Product schema      merchantOffer()          site.js
 *   cart / sort grid    scripts/apply-prices.mjs stamps the static JSON assets
 *
 * Nothing here guesses. A block of markup that prints a price but cannot be
 * resolved to a product throws, which fails the build — the alternative is a
 * tile that quietly keeps the placeholder, which is what we are fixing.
 */
import prices from '../data/prices.json';
import catalogue from '../data/catalogue.json';

export const MINIMUM_PIECES = prices.minimumPieces;
export const PRICE_NOTE = prices.note;

const BY_SLUG = new Map(Object.entries(prices.products));
const BY_ID = new Map(catalogue
  .filter((p) => BY_SLUG.has(p.slug))
  .map((p) => [String(p.id), BY_SLUG.get(p.slug)]));

/** The starting price for a product slug, or null if the catalogue has none. */
export function priceOf(slug) {
  const p = BY_SLUG.get(slug);
  return typeof p === 'number' ? p : null;
}

export function priceOfId(id) {
  const p = BY_ID.get(String(id));
  return typeof p === 'number' ? p : null;
}

/** "basketball-game-shorts" out of any absolute or relative product URL. */
export function slugFromUrl(url) {
  return String(url || '').match(/\/product\/([a-z0-9-]+)\/?(?:[?#]|$)/)?.[1] ?? null;
}

export const money = (n) => `$${n.toFixed(2)}`;

/* ── Rewriting the prices already in the captured markup ─────────────────────
 *
 * The listings are WordPress HTML replayed verbatim, so the amounts sit inside
 * WooCommerce's own spans. Rather than rebuild the tiles, each tile is located
 * and its amount replaced with the figure prices.json holds for that product.
 *
 * A tile is delimited by its opening <li>, not by a closing tag: the markup
 * nests divs and anchors freely, and splitting on the next tile's opening tag
 * is the one boundary that is always right. Both shapes WooCommerce prints
 * appear on this site — the classic `<li class="product …">` archive loop and
 * the Blocks `<li class="wc-block-grid__product">` grid on /cart/.
 */
const TILE_SPLIT = /(?=<li class="(?:product |wc-block-grid__product))/;
const IS_TILE = /^<li class="(?:product |wc-block-grid__product)/;

// WooCommerce prints the symbol in its own span, then the bare amount.
// WordPress prints the symbol as `&#036;` in some templates and as a literal
// `$` in the Blocks grid; a regex that knows only one of them silently skips
// half the tiles, which is how /cart/ kept the placeholder after the rest of
// the site was fixed.
const AMOUNT = /(<span class="woocommerce-Price-currencySymbol"[^>]*>(?:&#0?36;|\$)<\/span>)\s*([\d,]+\.\d{2})/g;
// The Blocks add-to-cart button carries the unit price as an attribute too.
const DATA_PRICE = /data-price="[\d.]+"/g;

/**
 * Put the real price on every product tile in a page.
 *
 * @throws if a tile shows a price but names no product we can price — a silent
 *         skip there is how the placeholder would survive in one corner.
 */
export function applyPrices(html) {
  if (!html) return html;
  const parts = html.split(TILE_SPLIT);
  for (let i = 0; i < parts.length; i += 1) {
    const tile = parts[i];
    // String.split() emits no empty leading element when the string starts with
    // a zero-width match, so the first part is a tile whenever the markup opens
    // with one. Test every part rather than assuming index 0 is a prefix.
    if (!IS_TILE.test(tile)) continue;
    if (!AMOUNT.test(tile) && !DATA_PRICE.test(tile)) continue;
    AMOUNT.lastIndex = 0; DATA_PRICE.lastIndex = 0;

    const id = tile.match(/post-(\d+)/)?.[1] ?? tile.match(/data-product_id="(\d+)"/)?.[1] ?? null;
    const slug = slugFromUrl(tile.match(/href="([^"]*\/product\/[a-z0-9-]+\/)"/)?.[1]);
    const price = (id && priceOfId(id)) ?? (slug && priceOf(slug)) ?? null;
    if (price === null) {
      throw new Error(`applyPrices: a product tile shows a price but resolves to no priced product `
        + `(post id ${id ?? '?'}, slug ${slug ?? '?'})`);
    }
    parts[i] = tile
      .replace(AMOUNT, (_m, symbol) => `${symbol}${price.toFixed(2)}`)
      .replace(DATA_PRICE, `data-price="${price.toFixed(2)}"`);
  }
  return parts.join('');
}

/* ── Quantity tiers ──────────────────────────────────────────────────────────
 *
 * Confirmed by the owner on 2026-09-19: the minimum order is 10 pieces, the
 * price in prices.json is the rate at 10–11, and a team that buys more pays
 * less per piece — 5% off from 12, 10% from 24, 15% from 48, 20% from 100.
 *
 * The table is computed from the product's own base price rather than written
 * down per product, because a second list of numbers is a second thing that
 * can drift from prices.json. Rounding is done on whole cents (3199 × 0.95)
 * rather than on a float dollar amount, so the figure the page prints, the
 * figure the tier table prints and the figure the cart multiplies are produced
 * by one calculation and are byte-identical. public/assets/cart.js carries the
 * same three lines — that copy exists because the cart runs in the browser,
 * and check-build.mjs asserts the two agree.
 */
export const MINIMUM_QTY = prices.minimumPieces;

export const TIERS = [
  { min: 10, max: 11, off: 0 },
  { min: 12, max: 23, off: 0.05 },
  { min: 24, max: 47, off: 0.10 },
  { min: 48, max: 99, off: 0.15 },
  { min: 100, max: null, off: 0.20 },
];

/** The per-piece price at a quantity, in dollars, rounded to whole cents. */
export function tierPrice(base, qty) {
  return Math.round(base * 100 * (1 - tierFor(qty).off)) / 100;
}

export function tierFor(qty) {
  const q = Math.max(MINIMUM_QTY, Math.floor(Number(qty) || MINIMUM_QTY));
  return TIERS.find((t) => q >= t.min && (t.max === null || q <= t.max)) ?? TIERS[0];
}

/** The rows of the tier table for a base price: label, unit price, discount. */
export function tierRows(base, unit = 'jerseys') {
  return TIERS.map((t) => ({
    label: t.max === null ? `${t.min}+ ${unit}` : `${t.min}–${t.max} ${unit}`,
    price: tierPrice(base, t.min),
    off: t.off ? `${Math.round(t.off * 100)}% off` : '',
  }));
}
