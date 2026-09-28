/*
 * Every live URL in the sitemap, plus the three order-flow pages, checked for
 * the copy that was supposed to go and the copy that was supposed to arrive.
 *
 *   node scripts/live-check.mjs
 *
 * "business days" is allowed only next to the thing it legitimately measures
 * (a claims response, a refund, a carrier investigation) — it is never again a
 * unit of production.
 *
 * Rush orders are real (owner, 2026-09-28) and the site offers them. What it
 * must never publish is a rush FIGURE or a rush FEE, so the patterns below
 * match a rush word and a promise inside the SAME sentence — `[^.!?]` is what
 * holds them to one — rather than the word "rush" on its own. Mirrors
 * scripts/check-build.mjs; keep the two in step.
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
  [/\bno\s+(?:strict\s+)?minimums?\b/i, '"no minimum"'],
  [/\bconfigurator\b/i, 'the word configurator'],
  [/\bsecure checkout\b/i, '"secure checkout"'],
  [/there are no payment methods/i, 'the dead-end payment notice'],
  /* Bank transfer stopped being a payment method on 2026-09-19: the owner
   * never supplied bank details, so it promised an invoice nobody could send.
   * A live page still offering it contradicts the checkout form. The OK_DENIAL
   * guard above keeps "we do not accept bank transfers" legal. */
  [/\b(?:by|via|against|through|using|with)\s+(?:an?\s+|the\s+)?bank[\s-]?transfer/i, 'an offer to pay by bank transfer'],
  /* Cash on delivery went the same way on 2026-09-24, and there is now exactly
   * one method — so copy promising a CHOICE is false even where cash is never
   * named. OK_DENIAL keeps "we do not accept cash on delivery" legal. */
  [/\bcash[\s-]?on[\s-]?delivery\b/i, 'cash on delivery'],
  [/\bpay(?:ing|ment)?\s+(?:the\s+)?(?:driver|courier)\b/i, 'paying the driver'],
  [/\bpay\s+(?:in|with|by)\s+cash\b/i, 'paying in cash'],
  [/\bcash\s+to\s+the\s+driver\b/i, 'cash to the driver'],
  [/\b(?:two|three|both)\s+ways\s+to\s+pay\b/i, 'more than one way to pay'],
  [/\bhow\s+you\s+would\s+like\s+to\s+pay\b/i, 'a payment choice'],
  [/\bchoose\s+(?:how|which|your|a)\b[^.!?]{0,30}\bpay/i, 'a payment choice'],
  /* The owner invoices through PayPal by hand, after the proof is approved.
   * An SDK or a checkout redirect on a live page would charge up front. */
  [/paypal\.com\/(?:sdk|checkoutnow|cgi-bin\/webscr)/i, 'a PayPal SDK or checkout redirect'],
];
/* A rush word and a promise in one sentence. Same source as check-build.mjs. */
const RUSH = '(?:rush|expedit(?:e|ed|ing)|priority\\s+(?:service|production)|fast[- ]track)';
const COUNT = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|twenty)'
  + '\\s*(?:to|or|[–—-])?\\s*(?:\\d+|two|three|four|five|six|seven|eight|nine|ten)?\\s*'
  + '(?:business\\s+|working\\s+|calendar\\s+)?(?:hours?|days?|weeks?)\\b';
const FEE = '(?:fee|fees|surcharge|surcharges|upcharge|extra charge|extra cost|'
  + 'additional charge|additional cost|\\$\\s?\\d)';
BANNED.push(
  [new RegExp(`${RUSH}[^.!?]{0,80}?${COUNT}`, 'i'), 'a rush turnaround figure'],
  [new RegExp(`${COUNT}[^.!?]{0,60}?${RUSH}`, 'i'), 'a rush turnaround figure'],
  [new RegExp(`${RUSH}[^.!?]{0,80}?${FEE}`, 'i'), 'a rush fee'],
  [new RegExp(`${FEE}[^.!?]{0,60}?${RUSH}`, 'i'), 'a rush fee'],
  [/\b\d+\s*%[^.!?]{0,40}?\b(?:faster|quicker|sooner|earlier)\b/i, 'a percentage speed-up claim'],
  [new RegExp(`${COUNT}[^.!?]{0,30}?\\b(?:faster|quicker|sooner|earlier)\\b`, 'i'),
    'an "X days faster" claim'],
);

const OK_DENIAL = /\b(?:no|not|never|cannot|do not|does not|withdrew|withdrawn)\b[^.]{0,40}$/i;
/* A denial can follow the phrase as easily as precede it. */
const POST_DENIAL = /^[^.!?]{0,40}\b(?:withdrawn|withdrew|no longer|is not|are not|was not|not available|not accepted|not offered|never)\b/i;
/* EVERY occurrence, not the first. `search()` stops at the first hit, so a
 * legitimate denial early in a page ("we do not take cash on delivery") used to
 * excuse a real offer further down the same page. */
function offence(hay, re) {
  const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  for (const m of hay.matchAll(all)) {
    if (OK_DENIAL.test(hay.slice(Math.max(0, m.index - 60), m.index))) continue;
    if (POST_DENIAL.test(hay.slice(m.index + m[0].length, m.index + m[0].length + 60))) continue;
    return hay.slice(Math.max(0, m.index - 50), m.index + 60).trim();
  }
  return null;
}
const BD_OK = /(respond|response|answer|answered|reply|replies|claim|refund|process|investigat|enquir|inquir)/i;
let bad = 0, checked = 0, bdSurvivors = 0, rushLive = 0, rushMissing = 0;
for (const u of urls) {
  const r = await fetch(u);
  if (!r.ok) { console.log(`  ${r.status} ${u}`); bad++; continue; }
  const raw = await r.text();
  checked++;
  const flat = raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g,'&').replace(/\s+/g, ' ');
  for (const [re, what] of BANNED) {
    const hit = offence(flat, re);
    if (hit === null) continue;
    console.log(`  ${u} — ${what}: "${hit}"`);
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
  /* The other half: the rush offer has to be LIVE, not merely legal. It was
   * swept off every product page on 2026-09-19 and no check noticed, because
   * every check was looking for it to be gone. The pattern is deliberately
   * anchored: /product/ and /product/page/2/ are the shop listing, which sells
   * no single garment and states no turnaround. */
  if (/\/product\/[^/]+\/$/.test(u)) {
    if (!/we do take rush orders/i.test(flat)) {
      console.log(`  ${u} — no rush-order invitation; the owner takes them`); bad++;
      rushMissing++;
    } else {
      rushLive++;
      if (!/confirm what(?:'|’)?s possible|confirm what is possible/i.test(flat)) {
        console.log(`  ${u} — rush offered with no "we'll confirm what's possible" hedge`); bad++;
      }
    }
  }
}
/* ── The panel the checkout really renders ───────────────────────────────────
 *
 * /checkout/ ships an empty shell and hydrates the panel from
 * /assets/cart-templates.json, so every assertion above that reads the page's
 * own HTML is blind to it. That is precisely how the 2026-09-24 change shipped
 * half-done: the source template lost cash on delivery, the built JSON kept it
 * AND kept it preselected, api/order.js rejected it, and no check looked here.
 */
{
  const r = await fetch(`${BASE}/assets/cart-templates.json`);
  if (!r.ok) { console.log(`  ${r.status} ${BASE}/assets/cart-templates.json`); bad++; }
  else {
    const checkout = (await r.json()).checkout ?? '';
    const flat = checkout.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    for (const [re, what] of BANNED) {
      const hit = offence(flat, re);
      if (hit === null) continue;
      console.log(`  live checkout template — ${what}: "${hit}"`);
      bad++;
    }
    const declared = [...checkout.matchAll(/data-fbj-payment-method="([^"]*)"/g)].map((m) => m[1]);
    if (declared.length !== 1 || declared[0] !== 'paypal') {
      console.log(`  live checkout template — declares payment method(s) [${declared.join(', ')}], expected exactly [paypal]`);
      bad++;
    }
    const payStep = (checkout.match(/<fieldset\b[^>]*id="payment-method"[\s\S]*?<\/fieldset>/) || [''])[0];
    const controls = [...payStep.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((m) => m[0]);
    if (controls.length) {
      console.log(`  live checkout template — the payment step carries ${controls.length} form control(s): `
        + controls.map((c) => c.slice(0, 60)).join(' | '));
      bad++;
    }
    /* The live endpoint is the other half, and the half that actually broke: a
     * panel declaring a method the server rejects is a checkout nobody can
     * complete. Probing it without placing a real order works because
     * api/order.js validates in a fixed sequence — items, required fields,
     * email, PAYMENT METHOD, then country. Posting a deliberately foreign
     * country means a rejected method answers with the payment message and an
     * accepted one answers with the shipping message, so the shipping message
     * is proof the method got through. Nothing is stored and no email is sent.
     * (The honeypot cannot be used for this: it short-circuits to 200 before
     * the payment method is looked at, which would pass no matter what.) */
    const body = new FormData();
    body.append('items', JSON.stringify([{ slug: 'mesh-basketball-jerseys', qty: 10 }]));
    for (const [k, v] of Object.entries({
      name: 'live-check probe', email: 'live-check@example.com', phone: '4075550100',
      address_1: '4820 S. Orange Ave', city: 'Orlando', state: 'FL', postcode: '32806',
      country: 'GB', payment_method: declared[0] || '',
    })) body.append(k, v);
    const order = await fetch(`${BASE}/api/order/`, { method: 'POST', body });
    const msg = (await order.json().catch(() => ({}))).message || '';
    if (!/United States only/i.test(msg)) {
      console.log(`  live /api/order/ does not accept the method the checkout declares `
        + `("${declared[0]}"): HTTP ${order.status} — "${msg}"`);
      bad++;
    }
  }
}

console.log(`\n${checked} live URLs checked, ${bad} problem(s); ${bdSurvivors} legitimate "business days" SLA mentions`);
console.log(`rush invitation live on ${rushLive} product pages, missing on ${rushMissing}`);
console.log('order-confirmed in sitemap:', sm.includes('/order-confirmed/'));

/* This sweep used to exit 0 whatever it found, so nothing that read its exit
 * status could tell a clean live site from a broken one. */
process.exit(bad ? 1 : 0);
