/*
 * Every live URL in the sitemap, plus the three order-flow pages, checked for
 * the copy that was supposed to go and the copy that was supposed to arrive.
 *
 *   node scripts/live-check.mjs
 *
 * "business days" is allowed only next to the thing it legitimately measures
 * (a claims response, a refund, a carrier investigation) — it is never again a
 * unit of production. A sentence that plainly DENIES a rush service is allowed
 * too; that is the point of it.
 */
// that was supposed to go and the copy that was supposed to arrive.
const BASE = 'https://floridabasketballjerseys.com';
const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
const urls = [...new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  .concat([`${BASE}/cart/`, `${BASE}/checkout/`, `${BASE}/order-confirmed/`, `${BASE}/llms.txt`]))];
const DAYS = '\\s*(?:working\\s+|business\\s+)?days?\\b';
const BANNED = [
  [new RegExp(`\\b7\\s*(?:to|[–—-])\\s*(?:10|14)${DAYS}`, 'i'), '7–10/7–14 window'],
  [new RegExp(`\\b10\\s*(?:to|[–—-])\\s*(?:14|16)${DAYS}`, 'i'), '10–14/10–16 window'],
  [new RegExp(`\\b12\\s*(?:to|[–—-])\\s*(?:16|18)${DAYS}`, 'i'), '12–16/12–18 window'],
  [new RegExp(`\\b14\\s*(?:to|[–—-])\\s*18${DAYS}`, 'i'), '14–18 window'],
  [new RegExp(`\\b18\\s*(?:to|[–—-])\\s*25${DAYS}`, 'i'), '18–25 window'],
  [/\brush\s+(?:order|orders|charge|fee|fees|service|production|available)\b/i, 'rush offer'],
  [/\bexpedited?\b/i, 'expedited'],
  [/\bno\s+(?:strict\s+)?minimums?\b/i, '"no minimum"'],
  [/\bconfigurator\b/i, 'the word configurator'],
  [/\bsecure checkout\b/i, '"secure checkout"'],
  [/there are no payment methods/i, 'the dead-end payment notice'],
  /* Bank transfer stopped being a payment method on 2026-09-19: the owner
   * never supplied bank details, so it promised an invoice nobody could send.
   * A live page still offering it contradicts the checkout form. The OK_DENIAL
   * guard above keeps "we do not accept bank transfers" legal. */
  [/\b(?:by|via|against|through|using|with)\s+(?:an?\s+|the\s+)?bank[\s-]?transfer/i, 'an offer to pay by bank transfer'],
  /* The owner invoices through PayPal by hand, after the proof is approved.
   * An SDK or a checkout redirect on a live page would charge up front. */
  [/paypal\.com\/(?:sdk|checkoutnow|cgi-bin\/webscr)/i, 'a PayPal SDK or checkout redirect'],
];
const OK_DENIAL = /\b(?:no|not|never|cannot|do not|does not)\b[^.]{0,40}$/i;
const BD_OK = /(respond|response|answer|answered|reply|replies|claim|refund|process|investigat|enquir|inquir)/i;
let bad = 0, checked = 0, bdSurvivors = 0;
for (const u of urls) {
  const r = await fetch(u);
  if (!r.ok) { console.log(`  ${r.status} ${u}`); bad++; continue; }
  const raw = await r.text();
  checked++;
  const flat = raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g,'&').replace(/\s+/g, ' ');
  for (const [re, what] of BANNED) {
    const at = flat.search(re);
    if (at < 0) continue;
    if (OK_DENIAL.test(flat.slice(Math.max(0, at - 60), at))) continue;
    console.log(`  ${u} — ${what}: "${flat.slice(Math.max(0, at - 50), at + 60).trim()}"`);
    bad++;
  }
  for (const m of flat.matchAll(/business days/gi)) {
    const around = flat.slice(Math.max(0, m.index - 150), m.index + 60);
    if (BD_OK.test(around)) { bdSurvivors++; continue; }
    console.log(`  ${u} — production in business days: "${around.slice(-110).trim()}"`);
    bad++;
  }
  if (/wp-includes\/(?:js|css)\/dist\//.test(raw.replace(/sourceURL=[^\s*]*/g, ''))) {
    console.log(`  ${u} — dead /wp-includes/*/dist/ asset`); bad++;
  }
}
console.log(`\n${checked} live URLs checked, ${bad} problem(s); ${bdSurvivors} legitimate "business days" SLA mentions`);
console.log('order-confirmed in sitemap:', sm.includes('/order-confirmed/'));
