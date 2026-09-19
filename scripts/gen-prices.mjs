/*
 * One-shot generator that wrote src/data/prices.json from the researched price
 * list. Kept so the provenance of every figure is in the repo rather than in a
 * session transcript; re-running it needs the source file named in _source.
 */
import fs from 'node:fs';

const SRC = process.argv[2];
if (!SRC) { console.error('usage: node scripts/gen-prices.mjs <price-map.json>'); process.exit(1); }

const src = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const catalogue = JSON.parse(fs.readFileSync('src/data/catalogue.json', 'utf8'));

const products = {};
const missing = [];
for (const c of catalogue) {
  const p = src.products[c.slug];
  if (typeof p !== 'number') { missing.push(c.slug); continue; }
  products[c.slug] = p;
}
if (missing.length) { console.error('no price for:', missing.join(', ')); process.exit(1); }

const out = {
  _what: 'The one place a price is written on this site. Everything else derives from '
    + 'it: the "From $X" line under a product h1, every tile in every listing, the Offer '
    + 'in the Product schema, the client-side cart and the sort/search grid.',
  _source: src._source,
  _rule: src._rule,
  currency: 'USD',
  minimumPieces: 10,
  note: 'Starting price per piece at the 10-piece minimum for this rate. Final price '
    + 'depends on quantity, fabric and decoration, and is confirmed in your written quote.',
  products,
};
fs.writeFileSync('src/data/prices.json', `${JSON.stringify(out, null, 2)}\n`);
console.log('src/data/prices.json:', Object.keys(products).length, 'products');
