/*
 * Assert that the build actually did what the transforms claim to do.
 *
 * This exists because of a silent failure. The image transform ran on every
 * page, found no convertible images because this site prints absolute URLs
 * and the lookup expected relative ones, wrapped nothing, and reported
 * success. A transform that produces zero effect looks exactly like a
 * transform that had nothing to do, and neither the build nor my eye could
 * tell them apart.
 *
 * Every check below is a claim made elsewhere in the codebase. If one stops
 * being true, this fails the build rather than shipping quietly.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === 'index.html') pages.push(p);
  }
})(DIST);

const problems = [];
const stat = { pages: pages.length, imgs: 0, wrapped: 0, emptyAlt: 0, noLoading: 0, faq: 0, crumbs: 0, british: 0, inlineFontImport: 0, placeholderPrice: 0, pricedPages: 0 };

/* ── The $4.00 placeholder ───────────────────────────────────────────────────
 *
 * WooCommerce shipped all 42 products at $4.00 and the migration carried it.
 * The figure a reader sees, the figure in the Offer and the figure the cart
 * multiplies all come from src/data/prices.json now; these assertions are what
 * stops one of the three drifting back. See src/lib/prices.js.
 */
const prices = JSON.parse(fs.readFileSync('src/data/prices.json', 'utf8'));
const PLACEHOLDER = /(?:&#0?36;|\$)<?[^>]*>?\s*4\.00\b/;
const priced = new Set(Object.values(prices.products).map((n) => n.toFixed(2)));

const BRITISH = /\b(colour\w*|fibre\w*|programme\w*|centre\w*|customis\w*|organis\w*|specialis\w*|favourite\w*|behaviour\w*|centimetre\w*)\b/i;

for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(DIST, path.dirname(file));
  const route = rel === '' ? '/' : `/${rel}/`;

  stat.imgs += (html.match(/<img\b/g) || []).length;
  stat.wrapped += (html.match(/<picture><source/g) || []).length;
  for (const tag of html.match(/<img\b[^>]*>/g) || []) {
    const alt = /\balt\s*=\s*"([^"]*)"/.exec(tag);
    if (alt && !alt[1].trim()) stat.emptyAlt++;
    if (!/\bloading\s*=/.test(tag)) stat.noLoading++;
  }
  if (html.includes('"FAQPage"')) stat.faq++;
  if (html.includes('BreadcrumbList')) stat.crumbs++;
  if (/@import\s+url\(\s*['"]?https:\/\/fonts\.googleapis/.test(html)) stat.inlineFontImport++;

  // Nothing on this site costs $4.00 any more; a page that still says so has a
  // price the pricing pass did not reach.
  if (PLACEHOLDER.test(html)) { stat.placeholderPrice++; problems.push(`${route} — still prints the $4.00 placeholder`); }

  // A product page must show its price AND publish the same number, so a
  // shopper arriving from a merchant listing reads what the listing promised.
  const isProductPage = route.startsWith('/product/') && route !== '/product/' && !route.includes('/page/');
  if (isProductPage) {
    const slug = route.slice('/product/'.length, -1);
    const expected = prices.products[slug];
    const shown = html.match(/class="fbj-price-lead-amount">\$([\d.]+)</)?.[1] ?? null;
    const offers = [...html.matchAll(/"@type":"Offer","price":"([\d.]+)"/g)].map((m) => m[1]);
    if (expected == null) problems.push(`${route} — no entry in src/data/prices.json`);
    else if (shown !== expected.toFixed(2)) problems.push(`${route} — page shows ${shown ?? 'no price'}, prices.json says ${expected.toFixed(2)}`);
    else if (!offers.includes(expected.toFixed(2))) problems.push(`${route} — Offer says ${offers.join('/') || 'nothing'}, page shows ${shown}`);
    else stat.pricedPages++;
    if (!html.includes('fbj-price-note')) problems.push(`${route} — price is stated with no note on what it is a price for`);
  }

  // Every priced Offer anywhere on the site must carry a figure prices.json knows.
  for (const m of html.matchAll(/"@type":"Offer","price":"([\d.]+)"/g)) {
    if (!priced.has(m[1])) problems.push(`${route} — Offer price ${m[1]} is not in prices.json`);
  }

  const withoutAria = html.replace(/aria-labelledby/g, '');
  if (BRITISH.test(withoutAria)) { stat.british++; if (problems.length < 6) problems.push(`${route} — British spelling`); }

  // A product page shows FAQs; it must also publish them.
  const looksProduct = route.startsWith('/product/') && !route.includes('/page/') && route !== '/product/';
  const visibleFaqs = (html.match(/<h3[^>]*>[^<]{6,160}\?<\/h3>/g) || []).length;
  if (looksProduct && visibleFaqs >= 3 && !html.includes('"FAQPage"')) {
    problems.push(`${route} — ${visibleFaqs} FAQs shown to readers, none marked up`);
  }
  // The home page is the root of the trail, so it has no trail. Cart, checkout
  // and thank-you are steps in a flow rather than places in a hierarchy, and a
  // breadcrumb on them would describe a structure that does not exist.
  const FLOW = ['/', '/cart/', '/checkout/', '/thank-you/', '/my-account/'];
  // The category pages shipped as WooCommerce shells with 137-204 words around
  // a product grid. These assertions are what stops that state returning.
  if (/^\/product-category\/(?!uncategorized)[^/]+\/$/.test(route)) {
    const words = html
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' ').length;
    if (words < 800) problems.push(`${route} — thin category page (${words} words)`);
    if (!html.includes('"FAQPage"')) problems.push(`${route} — no FAQPage`);
    if (!html.includes('fbj-qq')) problems.push(`${route} — no quote form`);
  }

  if (!html.includes('BreadcrumbList') && !FLOW.includes(route)) {
    problems.push(`${route} — no BreadcrumbList`);
  }
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
console.log(`${stat.pages} pages, ${stat.imgs} images`);
console.log(`  wrapped in <picture> : ${stat.wrapped} (${pct(stat.wrapped, stat.imgs)}%)`);
console.log(`  empty alt            : ${stat.emptyAlt}`);
console.log(`  missing loading      : ${stat.noLoading}`);
console.log(`  FAQPage pages        : ${stat.faq}`);
console.log(`  BreadcrumbList pages : ${stat.crumbs}`);
console.log(`  inline font @import  : ${stat.inlineFontImport}`);
console.log(`  British spellings    : ${stat.british}`);
console.log(`  $4.00 placeholders   : ${stat.placeholderPrice}`);
console.log(`  products priced 3 ways: ${stat.pricedPages}`);

/* ── Inbound links to the pages Google would not index ───────────────────────
 *
 * All twenty city pages and the thirteen guides were reported "Discovered —
 * currently not indexed". Twelve cities had three to six inbound links on a
 * 110-page site. These assertions are the denominator check: enumerate the
 * pages that SHOULD be linked and confirm each one is, rather than spot-checking
 * the ones that are.
 */
const locations = JSON.parse(fs.readFileSync('src/data/locations.json', 'utf8'));
const inbound = new Map();
for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ');
  for (const m of html.matchAll(/href="(?:https:\/\/floridabasketballjerseys\.com)?(\/[^"#?]*)"/g)) {
    if (!inbound.has(m[1])) inbound.set(m[1], new Set());
    inbound.get(m[1]).add(file);
  }
}
/* The static assets the browser downloads never pass through a page template,
 * so nothing above would notice a placeholder left in one. /cart/ kept its
 * $4.00 for exactly this reason: its tiles print the symbol as a literal `$`
 * where every other template prints `&#036;`. */
for (const asset of ['assets/catalogue.json', 'assets/loops.json', 'assets/cart-templates.json']) {
  const raw = fs.readFileSync(path.join(DIST, asset), 'utf8');
  const amounts = [...raw.matchAll(/(?:&#0?36;|\\?\$)<\/span>\s*([\d.]+)/g)].map((m) => m[1]);
  const bad = amounts.filter((a) => !priced.has(a));
  if (bad.length) problems.push(`${asset} — ${bad.length} amount(s) not in prices.json: ${[...new Set(bad)].join(', ')}`);
  for (const m of raw.matchAll(/"price":"?([\d.]+)"?/g)) {
    if (!priced.has(Number(m[1]).toFixed(2))) problems.push(`${asset} — price ${m[1]} is not in prices.json`);
  }
}

const linkFloor = 20;
for (const loc of locations) {
  const n = inbound.get(`/${loc.slug}/`)?.size ?? 0;
  if (n < linkFloor) problems.push(`/${loc.slug}/ — only ${n} inbound pages (floor ${linkFloor})`);
}
for (const hub of ['/locations/', '/blog/', '/design-your-jersey/', '/product/page/2/', '/product/page/3/']) {
  if (!inbound.has(hub)) problems.push(`${hub} — nothing links to it`);
}
const cityLinks = locations.reduce((a, l) => a + (inbound.get(`/${l.slug}/`)?.size ?? 0), 0);
console.log(`  city-page inbound    : ${cityLinks} page→city links across ${locations.length} cities`);

// The zero-effect guard: if a transform is wired up it must have done something.
if (stat.imgs > 0 && stat.wrapped === 0) problems.push('image transform wrapped NOTHING — it is wired up but doing nothing');
if (stat.emptyAlt > 0) problems.push(`${stat.emptyAlt} images still have an empty alt`);
if (stat.noLoading > 0) problems.push(`${stat.noLoading} images have no loading attribute`);
if (stat.inlineFontImport > 0) problems.push(`${stat.inlineFontImport} pages still request fonts via @import inside <style>`);
if (stat.wrapped && pct(stat.wrapped, stat.imgs) < 90) problems.push(`only ${pct(stat.wrapped, stat.imgs)}% of images are WebP-wrapped`);

if (problems.length === 0) { console.log('\nall build assertions pass'); }
else {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems.slice(0, 20)) console.log('  ', p);
  if (problems.length > 20) console.log(`   … and ${problems.length - 20} more`);
  process.exit(1);
}
