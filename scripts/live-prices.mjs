/*
 * The 42-product price, schema and copy sweep, run against the LIVE domain.
 *
 *   node scripts/live-prices.mjs
 *
 * check-build.mjs proves dist/ is right. This proves the bytes a shopper
 * actually receives are right, which is a different claim: a deploy can land
 * in the wrong Vercel project, an immutable cache can keep serving last
 * month's CSS, and both look like success from here.
 */
import fs from 'node:fs';
const prices = JSON.parse(fs.readFileSync('src/data/prices.json', 'utf8')).products;
const TIERS = [[10,0],[12,.05],[24,.10],[48,.15],[100,.20]];
const bad = [];
let ok = 0;
const slugs = Object.keys(prices);
for (const slug of slugs) {
  const url = `https://floridabasketballjerseys.com/product/${slug}/`;
  const r = await fetch(url);
  if (!r.ok) { bad.push(`${slug} — HTTP ${r.status}`); continue; }
  const h = await r.text();
  const want = prices[slug].toFixed(2);
  const shown = h.match(/class="fbj-price-lead-amount">\$([\d.]+)</)?.[1] ?? null;
  const offers = [...h.matchAll(/"@type":"Offer","price":"([\d.]+)"/g)].map((m) => m[1]);
  const tiers = [...h.matchAll(/<li[^>]*><span>([^<]+)<\/span><strong>\$([\d.]+)<\/strong>/g)].map((m) => m[2]);
  const wantTiers = TIERS.map(([, off]) => (Math.round(prices[slug]*100*(1-off))/100).toFixed(2));
  const flat = h.replace(/<(script|style)[\s\S]*?<\/\1>/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  const probs = [];
  if (shown !== want) probs.push(`page shows ${shown}, want ${want}`);
  if (!offers.includes(want)) probs.push(`Offer ${offers.join('/')||'none'}`);
  if (offers.length !== 1) probs.push(`${offers.length} Offers`);
  if (tiers.join() !== wantTiers.join()) probs.push(`tiers ${tiers.join('/')||'none'}`);
  if (!/aggregateRating/.test(h)) probs.push('aggregateRating gone');
  if (!/"review"/.test(h)) probs.push('review gone');
  if (!/1(?:&ndash;|–| to )2 weeks/.test(h)) probs.push('no 1-2 week turnaround');
  if (/No online payment/i.test(flat) === false) probs.push('no payment statement');
  if (/payments\.png|payment-image|secure-icons/.test(h)) probs.push('fake payment badge');
  if (!/dmca/i.test(h)) probs.push('DMCA badge gone');
  if (/business days|\brush (order|fee|charge|available)/i.test(flat)) probs.push('old turnaround copy');
  if (/wp-includes\/(js|css)\/dist\//.test(h.replace(/sourceURL=[^\s*]*/g,''))) probs.push('dead wp asset');
  if (probs.length) bad.push(`${slug} — ${probs.join('; ')}`); else ok++;
}
console.log(`${ok}/${slugs.length} product pages clean on the live domain`);
bad.forEach((b) => console.log('  ', b));
process.exit(bad.length ? 1 : 0);
