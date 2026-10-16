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
  /* Payment moved online on 2026-09-24 (owner): the invoice that follows proof
   * approval is paid by PayPal or by card, so the card/PayPal/SSL badges the
   * theme shipped are true again and are EXPECTED, and "No online payment" is
   * copy that no longer exists. This check still asserted the pre-2026-09-24
   * position and had been failing against the live domain on all 42 pages ever
   * since — the same inversion scripts/check-build.mjs already carries. */
  if (!/paypal invoice/i.test(flat)) probs.push('no payment statement');
  if (/cash on delivery/i.test(flat)) probs.push('offers cash on delivery, which the owner withdrew');
  /* 2026-10-16 (owner): the trust seals replaced the card-logo and DMCA
   * images. No card is taken on this site, so a card logo coming back is a
   * defect, and so is a page without the seals. */
  if (!/trust-seals--light/.test(h)) probs.push('trust seals gone');
  for (const needle of ['Secure Checkout', 'Satisfaction', 'Free Shipping', 'Free Mockup', 'We accept', 'PayPal']) {
    if (!h.includes(needle)) probs.push(`trust seals lack "${needle}"`);
  }
  if (/payments?\.png|payment-image\.jpe?g|secure-icons|dmca-badge/i.test(h)) probs.push('a card logo or third-party badge is back');
  if (/business days/i.test(flat)) probs.push('old turnaround copy');
  /* Rush orders are offered again (owner, 2026-09-28) — what may never appear
   * is a rush FIGURE or a rush FEE, i.e. a rush word and a promise in the same
   * sentence. `[^.!?]` is what keeps the match inside one. Mirrors
   * scripts/check-build.mjs. */
  if (/(?:rush|expedited)[^.!?]{0,80}?\d+\s*(?:hours?|days?|weeks?)\b/i.test(flat)
      || /\d+\s*(?:hours?|days?|weeks?)[^.!?]{0,60}?(?:rush|expedited)/i.test(flat)
      || /(?:rush|expedited)[^.!?]{0,80}?(?:fee|surcharge|upcharge|\$\s?\d)/i.test(flat)) {
    probs.push('a rush figure or fee');
  }
  if (!/we do take rush orders/i.test(flat)) probs.push('no rush-order invitation');
  /* The minimum, as the page states it rather than as the stepper enforces it.
   * Until 2026-09-28 every product page printed a stat card reading "0 /
   * Minimum order quantity / One replacement jersey or a full 50-player program
   * order" while the stepper next to it floored at 10 — and check-build.mjs's
   * "no minimum" guard could not see it, because the claim was one character. */
  const moqStat = h.match(/<div class="fbj-pwb-featured-stat-val">([^<]*)<\/div>\s*<div class="fbj-pwb-featured-stat-label">Minimum order quantity<\/div>/);
  if (!moqStat) probs.push('no "Minimum order quantity" stat card');
  else if (moqStat[1].trim() !== '10') probs.push(`the minimum-order stat reads "${moqStat[1].trim()}", want "10"`);
  if (/\bany\s+(?:qty|quantity)\b/i.test(flat) || /\bno\s+(?:strict\s+)?minimums?\b/i.test(flat)) {
    probs.push('a claim that any quantity is welcome, below the 10-piece minimum');
  }
  if (/wp-includes\/(js|css)\/dist\//.test(h.replace(/sourceURL=[^\s*]*/g,''))) probs.push('dead wp asset');
  if (probs.length) bad.push(`${slug} — ${probs.join('; ')}`); else ok++;
}
console.log(`${ok}/${slugs.length} product pages clean on the live domain`);
bad.forEach((b) => console.log('  ', b));
process.exit(bad.length ? 1 : 0);
