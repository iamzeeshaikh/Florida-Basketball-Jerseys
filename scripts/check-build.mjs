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
import { generate as generateOrderCatalog } from './gen-order-catalog.mjs';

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
const stat = { pages: pages.length, imgs: 0, wrapped: 0, emptyAlt: 0, noLoading: 0, faq: 0, crumbs: 0, british: 0, inlineFontImport: 0, placeholderPrice: 0, pricedPages: 0, noMinimum: 0, subTen: 0, tierTables: 0, oldWindow: 0, rushInvite: 0, deadWp: 0 };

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

// Read before the page loop: the header assertions below need it per page.
const locationsData = JSON.parse(fs.readFileSync('src/data/locations.json', 'utf8'));

const BRITISH = /\b(colour\w*|fibre\w*|programme\w*|centre\w*|customis\w*|organis\w*|specialis\w*|favourite\w*|behaviour\w*|centimetre\w*|catalogue\w*|optimis(?:e|ed|es|ing|ation)|moulded?|labelled?)\b/i;

// "no minimum" in any spelling, including the "no strict minimum" the FAQ page
// used, which the first pass of the rewrite walked straight past.
const NO_MINIMUM = /no\s+(?:strict\s+)?minimums?\b/i;

// The family NO_MINIMUM turned out to be. Shared with scripts/live-check.mjs.
import { SUB_TEN } from './sub-ten.mjs';
import { SEAL_MARKERS } from '../src/lib/trust-seals.js';

// The tiers the price card, the stepper and the cart all use. Written out here
// rather than imported so this file checks the SHIPPED numbers rather than
// re-running the code that produced them.
const TIERS = [
  { min: 10, off: 0 }, { min: 12, off: 0.05 }, { min: 24, off: 0.10 },
  { min: 48, off: 0.15 }, { min: 100, off: 0.20 },
];

/* ── Turnaround: one published window, and no rush FIGURE ────────────────────
 *
 * The owner settled this on 2026-09-19: production is 1 to 2 weeks after the
 * customer approves the design, for everything the site sells. Before that the
 * site printed a per-garment ladder — jerseys 7–14 business days, uniform sets
 * 10–16, reversibles 12–18, blanks 5–10, plus a per-quantity table running to
 * 18–25 — in roughly 190 places across hand-written prose on 111 pages.
 *
 * On 2026-09-28 the owner corrected the other half of it: "rush line likhi hai
 * to likhi rehne den hum rush bh karte hen lekin make sure nahi k kitne din
 * lagte hen". Rush orders ARE taken. What cannot be committed to is a number
 * of days — so the 2026-09-19 sweep that deleted the word "rush" was wrong,
 * and this file used to enforce that mistake.
 *
 * What is forbidden now is narrower and is the thing that actually misleads a
 * buyer: a rush sentence carrying a turnaround FIGURE (a day or week count),
 * a FEE, or a "X days / X% faster" claim. The invitation itself — "we do take
 * rush orders, tell us your date and we will confirm what is possible" — is
 * required copy, asserted further down on every product page.
 *
 * Prose that long cannot be find-and-replaced: a blind swap produces "most
 * jerseys run 1 to 2 weeks, uniform sets 10 to 16" and contradicts itself. It
 * was rewritten passage by passage, which is exactly the kind of work that
 * leaves one paragraph behind. These patterns are the denominator check.
 */
// The number alone is not evidence — "18–25 kg" is a youth size chart. Every
// numeric pattern has to be followed by the unit that made it a promise.
const DAYS = '\\s*(?:working\\s+|business\\s+)?days?\\b';
const OLD_WINDOW = [
  [new RegExp(`\\b7\\s*(?:to|[–—-])\\s*(?:10|14)${DAYS}`, 'i'), 'the old 7–10 / 7–14 window'],
  [new RegExp(`\\b10\\s*(?:to|[–—-])\\s*(?:14|16)${DAYS}`, 'i'), 'the old 10–14 / 10–16 window'],
  [new RegExp(`\\b12\\s*(?:to|[–—-])\\s*(?:16|18)${DAYS}`, 'i'), 'the old 12–16 / 12–18 window'],
  [new RegExp(`\\b14\\s*(?:to|[–—-])\\s*18${DAYS}`, 'i'), 'the old 14–18 window'],
  [new RegExp(`\\b18\\s*(?:to|[–—-])\\s*25${DAYS}`, 'i'), 'the old 18–25 window'],
  [/\b(?:seven to fourteen|ten to sixteen|twelve to eighteen|five to ten)\s+(?:business\s+)?days?\b/i, 'a spelt-out old window'],
];

/* ── A rush order may be offered. A rush NUMBER may not ──────────────────────
 *
 * Every pattern below is a rush word and a promise in the SAME sentence —
 * `[^.!?]` is what keeps it inside one, so "…1 to 2 weeks after you approve
 * the design. Need them sooner? We do take rush orders…" is the intended copy
 * and passes, while "rush orders ship in 5 days" and "a $25 rush fee applies"
 * do not. That is also the house rule the copy follows: the rush invitation is
 * written BEFORE the standard window in a passage, never after it, so no
 * sentence ever has a week count sitting next to the word rush.
 *
 * Both directions are checked. "rush in 5 days" and "5 days on a rush" are the
 * same promise, and only one of them reads left to right.
 */
const RUSH = '(?:rush|expedit(?:e|ed|ing)|priority\\s+(?:service|production)|fast[- ]track)';
// A count with the unit that turns it into a promise. "18–25 kg" is a size
// chart; "18-25 days" is a commitment. Spelt-out numbers included, because
// "five days" is the form a hand-written passage uses.
const COUNT = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|twenty)'
  + '\\s*(?:to|or|[–—-])?\\s*(?:\\d+|two|three|four|five|six|seven|eight|nine|ten)?\\s*'
  + '(?:business\\s+|working\\s+|calendar\\s+)?(?:hours?|days?|weeks?)\\b';
// Money, in the forms this site would write it. A decimal price self-terminates
// on its own dot, so `\$\s?\d` is deliberately the only numeric form here.
const FEE = '(?:fee|fees|surcharge|surcharges|upcharge|extra charge|extra cost|'
  + 'additional charge|additional cost|\\$\\s?\\d)';

const RUSH_PROMISE = [
  [new RegExp(`${RUSH}[^.!?]{0,80}?${COUNT}`, 'i'), 'a rush turnaround figure'],
  [new RegExp(`${COUNT}[^.!?]{0,60}?${RUSH}`, 'i'), 'a rush turnaround figure'],
  [new RegExp(`${RUSH}[^.!?]{0,80}?${FEE}`, 'i'), 'a rush fee'],
  [new RegExp(`${FEE}[^.!?]{0,60}?${RUSH}`, 'i'), 'a rush fee'],
  [/\b\d+\s*%[^.!?]{0,40}?\b(?:faster|quicker|sooner|earlier)\b/i, 'a percentage speed-up claim'],
  [new RegExp(`${COUNT}[^.!?]{0,30}?\\b(?:faster|quicker|sooner|earlier)\\b`, 'i'),
    'an "X days faster" claim'],
];

/** The rush invitation itself, which every product page must carry. It is an
 *  invitation to ask, so "we do take rush orders" on its own is not enough —
 *  a bare "rush available" over-promises exactly the thing the owner cannot
 *  commit to. The confirm-before-you-order half is the point. */
const RUSH_INVITE_VISIBLE = /we do take rush orders/i;
const RUSH_INVITE_HEDGE = /confirm what(?:'|’|&rsquo;|&#39;)?s possible|confirm what is possible/i;

/* "business days" is still a true and useful unit for the claims SLA, the
 * refund-processing window and the carrier's investigation. It is never again
 * a unit of PRODUCTION. Rather than banning the phrase, every occurrence has
 * to sit next to one of the things it legitimately measures. */
const BUSINESS_DAYS_OK = /(respond|response|answer|answered|reply|replies|claim|refund|process|investigat|enquir|inquir|dispatch notification)/i;

/** The single window, as the site now states it. The chip prints the dash as
 *  `&ndash;`, the prose spells it "1 to 2", and the quick-info tile splits the
 *  number across a <span>; all three are the same promise. */
const TURNAROUND = /1\s*(?:to|&ndash;|[–—-])\s*2\s*weeks|1(?:&ndash;|[–—-])<span>2<\/span>/i;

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
  const FLOW = ['/', '/cart/', '/checkout/', '/thank-you/', '/my-account/', '/order-confirmed/'];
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

  /* ── The 10-piece minimum, on every page that mentions a minimum ──────────
   *
   * The owner set the minimum at 10 on 2026-09-19. The site had said the
   * opposite in ~610 places, including inside FAQPage markup, so search
   * engines were repeating it. scripts/moq-10.py rewrote them; this is what
   * stops one coming back with the next content edit.
   */
  // Tags are stripped first: the product trust bar wrote the claim as
  // "<span>No</span> Minimum Order", which survived a full text-only pass on
  // all 42 product pages because no pattern could see across the markup.
  const flat = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  /* NO_MINIMUM is the original phrase check; SUB_TEN is the family it turned
   * out to be. Both run, so the counter below still means what it meant. */
  if (NO_MINIMUM.test(flat)) {
    stat.noMinimum++;
    if (problems.length < 12) {
      const at = flat.search(NO_MINIMUM);
      problems.push(`${route} — still claims "${flat.slice(Math.max(0, at - 30), at + 50).trim()}"`);
    }
  }
  for (const [re, what] of SUB_TEN) {
    const at = flat.search(re);
    if (at < 0) continue;
    stat.subTen++;
    if (problems.length < 24) {
      problems.push(`${route} — ${what}, which invites an order below the 10-piece minimum: `
        + `"${flat.slice(Math.max(0, at - 50), at + 70).trim()}"`);
    }
  }
  /* /about/'s spec table gave "Order minimum" the value "None" — one word, in
   * its own cell, next to a note that had already been corrected to say ten.
   * Asserted by absence rather than left to the prose patterns. */
  if (route === '/about/') {
    const row = html.match(/<span class="fbj-ab-stat-label">Order minimum<\/span>\s*<div class="fbj-ab-stat-val">([^<]*)</);
    if (!row) problems.push('/about/ — no "Order minimum" row in the spec table');
    else if (!/\b10\b|\bten\b/i.test(row[1])) {
      problems.push(`/about/ — the "Order minimum" row reads "${row[1].trim()}", which does not state ten`);
    }
  }

  // The user asked for this word never to appear on the site.
  if (/configurator/i.test(html)) problems.push(`${route} — says "configurator"`);

  /* Nothing may reference /wp-includes/{js,css}/dist/. Those directories were
   * never mirrored and 404 on the live domain, which is why every page threw
   * `ReferenceError: wp is not defined`. See dropMissingWordPressAssets(). */
  // Only a real request counts. Some of those stylesheets were inlined during
  // the migration and kept their `sourceURL` comment, which is a string in a
  // <style> block, not a fetch.
  if (/(?:src|href)=["'][^"']*\/wp-includes\/(?:js|css)\/dist\//.test(html)) {
    stat.deadWp++;
    if (problems.length < 24) problems.push(`${route} — still links a /wp-includes/*/dist/ asset that 404s`);
  }

  /* ── Turnaround and rush claims ──────────────────────────────────────────
   * Read off the flattened text, because half of these lived inside table
   * cells and <strong> tags where a pattern over raw HTML walks past them. */
  for (const [re, what] of [...OLD_WINDOW, ...RUSH_PROMISE]) {
    const at = flat.search(re);
    if (at < 0) continue;
    // Saying plainly that we do NOT put a number on a rush is the point, not a
    // breach of it: "we will not put a number on a rush window" is the sentence
    // the copy actually uses, and /terms-of-service/ carries its own.
    if (/\b(?:no|not|never|cannot|do not|does not|don't)\b[^.]{0,40}$/i.test(flat.slice(Math.max(0, at - 60), at))) {
      continue;
    }
    stat.oldWindow++;
    if (problems.length < 24) {
      problems.push(`${route} — ${what}: "${flat.slice(Math.max(0, at - 40), at + 70).trim()}"`);
    }
  }
  for (const m of flat.matchAll(/business days/gi)) {
    const around = flat.slice(Math.max(0, m.index - 150), m.index + 60);
    if (!BUSINESS_DAYS_OK.test(around)) {
      stat.oldWindow++;
      if (problems.length < 24) {
        problems.push(`${route} — production measured in business days: "${around.slice(-110).trim()}"`);
      }
    }
  }

  /* ── The header's Locations menu, and the footer list it replaced ─────────
   *
   * The owner asked for the footer's twenty-name "Cities We Serve" column to
   * go. Those twenty pages were reported "Discovered — currently not indexed"
   * the last time they depended on a handful of inbound links, and that column
   * was the fix. So the column may only leave if something site-wide replaces
   * it: src/lib/nav.js puts every city in the header's Locations panel, on
   * every page. These two assertions are a pair — the second is what makes the
   * first safe, and neither is allowed to hold on its own.
   */
  // Matched on the footer's own markup, not on the words: /locations/ is
  // titled "Basketball Jersey Suppliers Across Florida | Cities We Serve" and
  // a text search flags that page for saying what it is.
  if (/fbj-ftr-col--cities|fbj-ftr-col-links--cities|<div class="fbj-ftr-col-title">Cities We Serve<\/div>/.test(html)) {
    problems.push(`${route} — the footer still carries the "Cities We Serve" column`);
  }
  if (!html.includes('id="fbj-dd-locations"')) {
    problems.push(`${route} — no Locations menu in the header`);
  } else {
    const panel = html.slice(html.indexOf('id="fbj-dd-locations"'));
    const missing = locationsData.filter((l) => !panel.includes(`href="/${l.slug}/"`));
    if (missing.length) {
      problems.push(`${route} — the Locations menu is missing ${missing.length} of `
        + `${locationsData.length} cities (${missing.slice(0, 3).map((l) => l.city).join(', ')})`);
    }
  }
  /* Three dropdowns, three toggle buttons, three panels — and no anchor left
   * pretending to be a menu trigger. Reordering the header transforms once
   * left every dropdown on hover-only with no toggle at all, and everything
   * still built, deployed and looked right; counting is what catches that. */
  {
    const btns = (html.match(/data-fbj-dd-btn/g) || []).length;
    const panels = (html.match(/data-fbj-dd-panel/g) || []).length;
    if (btns !== 3) problems.push(`${route} — ${btns} dropdown toggle buttons in the header, expected 3`);
    if (panels !== 3) problems.push(`${route} — ${panels} dropdown panels in the header, expected 3`);
    // `aria-haspopup="true"` is the captured nav trigger's; the size-chart
    // button's own `aria-haspopup="dialog"` is correct and stays.
    if (/aria-haspopup="true"/.test(html)) {
      problems.push(`${route} — a nav link still carries aria-haspopup="true"; the panel opens from a button now`);
    }
    const thumbs = (html.match(/class="fbj-nav-dd-thumb"/g) || []).length;
    if (thumbs < 20) problems.push(`${route} — only ${thumbs} product thumbnails in the navigation, expected 20`);
  }
  /* ── About and Contact left the main menu ────────────────────────────────
   *
   * Asked for on 2026-09-19, on the same condition as the footer's city list:
   * a page may leave the header only while something else on every page still
   * links it. Both halves are asserted, because either one alone is wrong —
   * a header that still carries them means the removal matched nothing, and a
   * page that links them nowhere else means two pages just became orphans.
   *
   * The header region is sliced out rather than searched for, because the
   * footer links both of these deliberately and a whole-page search would flag
   * the thing that makes the removal safe.
   */
  {
    const at = html.indexOf('class="fbj-hdr-wrap"');
    const end = html.indexOf('</header>', at);
    const header = at < 0 ? '' : html.slice(at, end < 0 ? html.length : end);
    /* Everything BELOW the header, which is where the footer lives. Taking the
     * document head as well would count the canonical link and og:url as
     * inbound links to the page itself, and /about/ would pass its own orphan
     * check by linking to itself from its own <head>. */
    const rest = at < 0 || end < 0 ? html : html.slice(end);
    if (!header) problems.push(`${route} — no header to check`);
    for (const href of ['/about/', '/contact/']) {
      if (new RegExp(`href="(?:https://floridabasketballjerseys\\.com)?${href}"`).test(header)) {
        problems.push(`${route} — ${href} is still in the main menu`);
      }
      if (!new RegExp(`href="(?:https://floridabasketballjerseys\\.com)?${href}"`).test(rest)) {
        problems.push(`${route} — ${href} is linked nowhere outside the header; it is now an orphan`);
      }
    }
    // The menu got shorter; the ways to reach the business did not.
    if (!/href="tel:\+12134493746"/.test(header)) problems.push(`${route} — the header lost its phone number`);
    if (!/href="mailto:/.test(header)) problems.push(`${route} — the header lost its email link`);
    if (!/Get a Free Quote/.test(header)) problems.push(`${route} — the header lost its quote button`);
  }
  if (!html.includes('data-fbj-mobsec-btn')) {
    problems.push(`${route} — the mobile drawer has no expandable sections`);
  }
  if (!/id="fbj-mobsec-locations"/.test(html)) {
    problems.push(`${route} — the mobile drawer has no Locations section`);
  }

  /* ── The rebuilt product hero ─────────────────────────────────────────────
   *
   * A transform that silently does nothing looks exactly like a transform that
   * had nothing to do, which is the failure this whole file exists for. Assert
   * the new hero is present, the old Elementor one is gone, the stepper cannot
   * go below the minimum, and the tier table prints the figures prices.json
   * produces — the numbers a visitor is shown have to be the ones the cart
   * will charge.
   */
  if (isProductPage) {
    const slug = route.slice('/product/'.length, -1);
    const expected = prices.products[slug];
    if (!html.includes('class="fbj-ph"')) problems.push(`${route} — the rebuilt hero is missing`);
    if (html.includes('elementor-element-32b70f8d')) problems.push(`${route} — the old Elementor hero is still here`);
    if (!/class="fbj-qty__input"[^>]*min="10"/.test(html)) problems.push(`${route} — the quantity stepper does not floor at 10`);
    if (!/value="10"/.test(html)) problems.push(`${route} — the quantity stepper does not start at 10`);
    if (!html.includes('id="fbj-qa-title"')) problems.push(`${route} — no Quick Answers block`);
    if (!html.includes('data-fbj-gallery')) problems.push(`${route} — no gallery`);

    /* ── Trust seals and how an order is paid ──────────────────────────────
     *
     * From 2026-10-16 (owner) every product page carries the trust seals
     * (src/lib/trust-seals.js) under the Add to Cart area: Secure Checkout,
     * Satisfaction Guarantee, Free Shipping, Free Mockup and "We accept
     * PayPal". The card-logo strips and the DMCA badge the theme shipped are
     * gone and must stay gone: no card is taken on this site, and no
     * third-party seal is shown. */
    if (!/<div class="trust-seals trust-seals--light"/.test(html)) problems.push(`${route} — the trust seals are missing`);
    for (const needle of SEAL_MARKERS) {
      if (!html.includes(needle)) problems.push(`${route} — trust seals lack "${needle}"`);
    }
    for (const logo of [/payments?\.png/i, /payment-image\.jpe?g/i, /secure-icons/i, /dmca-badge/i]) {
      if (logo.test(html)) problems.push(`${route} — a card-logo or third-party badge is back (${logo})`);
    }
    if (/cash on delivery/i.test(flat)) problems.push(`${route} — offers cash on delivery, which the owner withdrew`);
    if (!html.includes('fbj-buy__trust-list')) problems.push(`${route} — the honest trust list is missing`);
    if (!/paypal invoice/i.test(flat)) {
      problems.push(`${route} — does not say how an order is paid for`);
    }
    // The one window, on the page that sells the garment.
    if (!TURNAROUND.test(html)) problems.push(`${route} — does not state the 1–2 week turnaround`);

    /* ── The rush invitation ────────────────────────────────────────────────
     * The mirror of RUSH_PROMISE: that forbids a rush figure, this requires
     * the rush offer to be on the page at all. It was swept off all 42 product
     * pages on 2026-09-19 on the false belief that no such service existed,
     * and nothing failed — so it is asserted by absence, per surface.
     *
     * Per surface matters: the design tool renders on every product page and
     * carries its own copy of the line, so a whole-page text search stays
     * green while the hero, the specification tab and the Quick Answers all
     * lose it. Each of the three places a buyer weighs the date is named.
     *
     * The hedge is part of the assertion. A bare "rush available" promises the
     * one thing the owner cannot commit to — a date. */
    const rushSurfaces = [
      ['the hero, under the turnaround chip',
        /<p class="fbj-buy__rush">[\s\S]{0,400}?we do take rush orders/i.test(html)],
      ['the specification tab\'s Production time row',
        /<th scope="row">Production time<\/th><td>[^<]{0,400}?rush orders/i.test(html)],
      ['the Quick Answers block',
        /<dt>Can you make them faster\?<\/dt>/.test(html)],
    ];
    for (const [where, ok] of rushSurfaces) {
      if (!ok) problems.push(`${route} — no rush-order invitation in ${where}; the owner takes them`);
    }
    if (rushSurfaces.every(([, ok]) => ok)) stat.rushInvite++;
    if (RUSH_INVITE_VISIBLE.test(flat) && !RUSH_INVITE_HEDGE.test(flat)) {
      problems.push(`${route} — offers rush orders without "we'll confirm what's possible"; `
        + 'a bare rush offer promises a turnaround the owner cannot commit to');
    }
    /* The visible Quick Answer and the FAQPage answer are the same object in
     * src/lib/product-hero.js, so they cannot drift — asserted anyway, because
     * "they come from one source" is exactly what was true of the price before
     * the pricing pass proved otherwise. */
    if (/Can you make them faster\?/.test(html)
        && !/"name":"Can you make them faster\?"/.test(html)) {
      problems.push(`${route} — the rush answer is visible but not in the FAQPage markup`);
    }

    /* ── The six quick-info tiles ────────────────────────────────────────────
     *
     * Identical markup, different words, so anything that edits them by class
     * name rewrites whichever one comes first. That is not hypothetical: the
     * turnaround pass rewrote the Design Fee tile to say "1–2 Weeks, after
     * approval" before this assertion caught it. Each tile is checked by the
     * label it prints.
     *
     * "Minimum Order: None — 1 or 500 both fine" survived the 2026 MOQ-10 pass
     * for the same reason the "no minimum" guard missed it: the claim is one
     * word, and the guard looks for a phrase. */
    const tile = (label) => html.match(new RegExp(
      `<div class="fbj-pov-qi-label">${label}</div>\\s*<div class="fbj-pov-qi-val">([\\s\\S]*?)</div>`
    ))?.[1]?.replace(/<[^>]+>/g, '').trim() ?? null;
    for (const [label, want] of [['Production', '1–2'], ['Minimum Order', '10'], ['Design Fee', 'Free']]) {
      const got = tile(label);
      if (got !== want) problems.push(`${route} — the "${label}" tile reads ${got === null ? 'nothing' : `"${got}"`}, expected "${want}"`);
    }

    /* ── The other minimum on the page, in the stat column ──────────────────
     *
     * "Why School Programs Choose Us" printed three figures: 24h, $0 and — on
     * all 42 pages from the migration until 2026-09-28 — a 0 labelled
     * "Minimum order quantity", noted as "One replacement jersey or a full
     * 50-player program order". A one-character claim is invisible to every
     * prose pattern, including SUB_TEN's, the moment the words around it are
     * reworded, so the value is asserted directly. Found by its own label, for
     * the same reason the tiles are: all three cards share these classes. */
    const moqStat = html.match(/<div class="fbj-pwb-featured-stat-val">([^<]*)<\/div>\s*<div class="fbj-pwb-featured-stat-label">Minimum order quantity<\/div>\s*<div class="fbj-pwb-featured-stat-note">([^<]*)<\/div>/);
    if (!moqStat) problems.push(`${route} — no "Minimum order quantity" stat card`);
    else {
      if (moqStat[1].trim() !== '10') {
        problems.push(`${route} — the "Minimum order quantity" stat reads "${moqStat[1].trim()}", expected "10"`);
      }
      if (!/\bten\b|\b10\b/i.test(moqStat[2])) {
        problems.push(`${route} — the "Minimum order quantity" note does not name ten: "${moqStat[2].trim()}"`);
      }
    }

    /* ── The three sections rebuilt on 2026-09-19 ───────────────────────────
     *
     * A transform that silently does nothing looks exactly like a transform
     * that had nothing to do. Each of these asserts BOTH halves: the new
     * markup is present and the markup it replaced is gone, so a boundary
     * that quietly stops matching fails the build rather than shipping a page
     * with the old section stacked under the new one.
     */
    if (!html.includes('data-fbj-tabs')) problems.push(`${route} — the rebuilt tab set is missing`);
    if (html.includes('wc-tabs-wrapper')) problems.push(`${route} — WooCommerce's tab markup is still here`);
    if (!/<div[^>]*role="tablist"/.test(html)) problems.push(`${route} — the tab strip has no role="tablist"`);
    if (!html.includes('class="fbj-spec"')) problems.push(`${route} — Specifications has no real spec table`);
    for (const id of ['tab-description_tab', 'tab-specifications_tab', 'tab-faqs_tab']) {
      if (!html.includes(`aria-controls="${id}"`)) problems.push(`${route} — no tab controls ${id}`);
      if (!html.includes(`id="${id}"`)) problems.push(`${route} — the ${id} panel is missing`);
    }

    if (!html.includes('fbj-rp__grid')) problems.push(`${route} — the related-products grid was not rebuilt`);
    if (html.includes('<section class="related products">')) {
      problems.push(`${route} — WooCommerce's related-products loop is still here`);
    }
    /* Adding one piece from a related card is an order this store cannot
     * fulfil. Every add link in the grid asks for the minimum. */
    for (const m of html.matchAll(/class="fbj-rp__add[^"]*" href="([^"]*)"[^>]*data-quantity="(\d+)"/g)) {
      if (Number(m[2]) < 10) problems.push(`${route} — a related card adds ${m[2]}, below the minimum`);
      if (!/quantity=10\b/.test(m[1])) problems.push(`${route} — a related card's href does not ask for 10`);
    }

    // The size chart was on the page and buried. The button is what surfaces it.
    // Matched on the button's own class: `data-fbj-sizechart` is also the
    // prefix of `data-fbj-sizechart-modal`, so an includes() on the attribute
    // passes when only the dialog is there and the button is gone.
    if (!html.includes('class="fbj-buy__sizechart"')) problems.push(`${route} — no size-chart button in the buy area`);
    if (!html.includes('data-fbj-sizechart-modal')) problems.push(`${route} — no size-chart dialog`);
    if (!/role="dialog"[^>]*aria-modal="true"|aria-modal="true"[^>]*role="dialog"/.test(html)) {
      problems.push(`${route} — the size-chart dialog is not marked up as a modal dialog`);
    }

    // The SVG recolor tool the owner asked to have removed.
    for (const dead of ['data-dz-form', 'fbj-dz-canvas', 'data-canvas', 'in your colors']) {
      if (html.includes(dead)) problems.push(`${route} — the old jersey builder is still here (${dead})`);
    }

    const rows = [...html.matchAll(/<li[^>]*><span>([^<]+)<\/span><strong>\$([\d.]+)<\/strong>/g)]
      .map((m) => [m[1], m[2]]);
    if (expected != null) {
      const want = TIERS.map((t) => (Math.round(expected * 100 * (1 - t.off)) / 100).toFixed(2));
      const got = rows.map((r) => r[1]);
      if (got.length !== 5 || want.some((w, i) => w !== got[i])) {
        problems.push(`${route} — tier table shows ${got.join('/') || 'nothing'}, expected ${want.join('/')}`);
      } else stat.tierTables++;
    }
  }
}

/* ── The design tool prices what the product pages price ─────────────────────
 *
 * The tool shows a "from $X / piece" on every picker tile and an estimate
 * built from it. Those figures are read from prices.json at build time, which
 * is the same call the product page's price card and the Product schema's
 * Offer make — but "read from the same file" is a claim about the code, and
 * this is the claim about the OUTPUT. A tile that quotes a figure the product
 * page does not is the exact shape of the misrepresentation that has suspended
 * a sibling site's Merchant Center listing three times.
 *
 * Both surfaces are checked: the JSON the browser prices the estimate from,
 * and the text a reader actually sees on the tile.
 */
{
  let toolPages = 0;
  let tilesChecked = 0;
  for (const file of pages) {
    const html = fs.readFileSync(file, 'utf8');
    const rel = path.relative(DIST, path.dirname(file));
    const route = rel === '' ? '/' : `/${rel}/`;
    if (!html.includes('data-fbj-design-data')) continue;
    toolPages += 1;

    const json = html.match(/<script type="application\/json" data-fbj-design-data>([\s\S]*?)<\/script>/)?.[1];
    if (!json) { problems.push(`${route} — the design tool ships no data block`); continue; }
    let data;
    try { data = JSON.parse(json.replace(/\\u003c/g, '<')); }
    catch { problems.push(`${route} — the design tool's data block is not valid JSON`); continue; }

    if (data.moq !== prices.minimumPieces) {
      problems.push(`${route} — the design tool's minimum is ${data.moq}, prices.json says ${prices.minimumPieces}`);
    }
    for (const [slug, p] of Object.entries(data.products || {})) {
      const want = prices.products[slug];
      if (want == null) problems.push(`${route} — the design tool offers ${slug}, which prices.json does not price`);
      else if (Number(p.price).toFixed(2) !== want.toFixed(2)) {
        problems.push(`${route} — the design tool prices ${slug} at ${p.price}, product pages say ${want}`);
      }
      if (!p.img) problems.push(`${route} — the design tool shows ${slug} with no photo`);
    }

    // The visible figure on each tile, not only the one in the data block.
    for (const m of html.matchAll(/name="product" value="([a-z0-9-]+)"[\s\S]{0,1400}?<em>from \$([\d.]+) \/ piece<\/em>/g)) {
      tilesChecked += 1;
      const want = prices.products[m[1]];
      if (want == null || m[2] !== want.toFixed(2)) {
        problems.push(`${route} — the ${m[1]} tile reads $${m[2]}, prices.json says ${want ?? 'nothing'}`);
      }
    }
  }
  // The tool is on 42 product pages and on /design-your-jersey/.
  if (toolPages < 43) problems.push(`the design tool is on ${toolPages} pages, expected 43`);
  if (tilesChecked < toolPages * 10) {
    problems.push(`only ${tilesChecked} design-tool tile prices were readable across ${toolPages} pages `
      + '— the tile markup changed shape and this check stopped checking anything');
  }
  console.log(`  design-tool pages    : ${toolPages}, ${tilesChecked} tile prices verified`);

  // The word the owner asked never to appear is already checked per page; this
  // covers the assets a page links to rather than inlines.
  for (const asset of ['assets/fbj-design.js', 'assets/fbj-design.css', 'assets/fbj.js',
                       'assets/fbj-product-hero.js', 'assets/fbj-product-page.css']) {
    const raw = fs.readFileSync(path.join(DIST, asset), 'utf8');
    if (/configurator/i.test(raw)) problems.push(`${asset} — says "configurator"`);
  }
}

/* ── One tier table, three runtimes ──────────────────────────────────────────
 *
 * src/lib/prices.js renders it, public/assets/fbj-product-hero.js recomputes it
 * as the stepper moves, and public/assets/cart.js charges it. Three copies is
 * two too many, but two of them run in the browser and cannot import the first.
 * So the copies are compared here instead: same five boundaries, same five
 * discounts, in the same order. A page that promises 20% and a cart that
 * charges full price is the exact defect this guards.
 */
for (const [file, label] of [['public/assets/fbj-product-hero.js', 'the product page'],
                             ['public/assets/cart.js', 'the cart'],
                             ['api/_catalog.js', 'the order endpoint']]) {
  const src = fs.readFileSync(file, 'utf8');
  const got = [...src.matchAll(/\{ min: (\d+), max: (?:\d+|null), off: ([\d.]+) \}/g)]
    .map((m) => ({ min: Number(m[1]), off: Number(m[2]) }));
  if (got.length !== TIERS.length || TIERS.some((t, i) => got[i]?.min !== t.min || got[i]?.off !== t.off)) {
    problems.push(`${file} — ${label}'s tier table does not match the one the price card prints`);
  }
  if (!/MIN(?:IMUM)?_QTY\s*=\s*10|var MIN = 10/.test(src)) {
    problems.push(`${file} — ${label} does not floor the quantity at 10`);
  }
}

/* ── The checkout is a real order form, not a dead end ───────────────────────
 *
 * /checkout/ used to end at "There are no payment methods available. Please
 * contact us for help placing your order." — every Add to Cart on the site led
 * there. The panel is re-hydrated client-side from assets/cart-templates.json,
 * so the page's own HTML proves nothing; the template is what has to be right.
 *
 * The owner's decision is that there is no online gateway and that money is
 * taken only after the design proof is approved, against a PayPal invoice the
 * owner raises by hand. Cash on delivery was withdrawn on 2026-09-24 and there
 * is now exactly ONE method, so what is asserted here is that the checkout
 * STATES that method rather than offering a choice of it, that nothing on the
 * page asks for a card, and that no PayPal SDK, button or redirect has crept
 * in -- a PayPal button would charge before the proof exists, which is the one
 * thing this arrangement is designed to avoid.
 *
 * Why the statement and not a radio: from 2026-09-24 to 2026-09-28 the built
 * template still shipped a two-option radio group with cash on delivery
 * PRESELECTED, while api/order.js had already been cut down to PayPal only.
 * Every buyer who left the default alone got a 400. The radio group is gone
 * because a one-option control is a question the buyer cannot answer, and the
 * assertions below are the ones that would have caught it: they are pinned to
 * the SHIPPED template, which is the file /checkout/ hydrates from.
 */
{
  const templates = JSON.parse(fs.readFileSync(path.join(DIST, 'assets/cart-templates.json'), 'utf8'));
  const checkout = templates.checkout ?? '';
  /* The trust seals (owner, 2026-10-16) sit under Place Order and under
   * Proceed to Checkout. Both panels are hydrated from this JSON, so the JSON
   * is the only place the claim can be checked. */
  for (const [name, tpl] of [['checkout', checkout], ['filled cart', templates.filled ?? '']]) {
    if (!tpl.includes('trust-seals--light')) problems.push(`${name} template — the trust seals are missing`);
    for (const needle of SEAL_MARKERS) {
      if (!tpl.includes(needle)) problems.push(`${name} template — trust seals lack "${needle}"`);
    }
  }
  const must = [
    ['data-fbj-payment-method="paypal"', 'the machine-readable payment method'],
    ['fbj-pay__label', 'the payment statement'],
    ['name="website"', 'the honeypot'],
    ['name="needed_by"', 'the needed-by date'],
    ['name="notes"', 'the order note field'],
    ['fbj-pay-note', 'the statement of how an order is paid for'],
  ];
  for (const [needle, what] of must) {
    if (!checkout.includes(needle)) problems.push(`checkout template — ${what} is missing`);
  }
  if (/There are no payment methods available/i.test(checkout)) {
    problems.push('checkout template — still shows WooCommerce\'s "no payment methods available" dead end');
  }
  // Nothing here may ask for a payment credential. There is no gateway and no
  // PCI scope, and a card field on a page that cannot process one is a trap.
  for (const forbidden of [/card[-_ ]?number/i, /\bcvv\b/i, /\bcvc\b/i, /expiry|exp[-_ ]?date/i,
                           /autocomplete="[^"]*cc-/i, /\bsort[-_ ]?code\b/i, /\biban\b/i]) {
    if (forbidden.test(checkout)) {
      problems.push(`checkout template — asks for a payment credential (${forbidden})`);
    }
  }
  // Free shipping is quoted for the United States only. A 251-country list
  // offered a buyer in Portugal free delivery the store cannot honour.
  /* A carrier has to be able to reach the buyer, so the phone is required and
   * api/order.js rejects a blank one — a field still labelled "(optional)"
   * would be a trap. */
  if (/aria-label="Phone \(optional\)"|>Phone \(optional\)</.test(checkout)) {
    problems.push('checkout template — phone is still labelled optional, but the order endpoint requires it');
  }
  /* "Select a state" shipped `disabled`, so browsers selected the first
   * ENABLED option instead and every untouched checkout shipped to Alabama. */
  if (/<option value="" data-alternate-values="\[Select a state\]" disabled/.test(checkout)) {
    problems.push('checkout template — the state placeholder is disabled, so the form silently defaults to Alabama');
  }

  const countries = [...checkout.matchAll(/<select[^>]*id="shipping-country"[\s\S]*?<\/select>/g)]
    .flatMap((m) => [...m[0].matchAll(/<option value="([A-Z]{2})"/g)].map((o) => o[1]));
  if (countries.length !== 1 || countries[0] !== 'US') {
    problems.push(`checkout template — country list offers ${countries.length} countries, expected the United States only`);
  }

  /* Every reference to an api/ route carries the trailing slash. vercel.json
   * sets trailingSlash, so /api/order 308s to /api/order/ — and a 308 on a
   * POST re-sends the entire multipart body, which on this form can be an 8 MB
   * artwork file. It works, it just uploads everything twice. */
  for (const f of ['public/assets/cart.js', 'public/assets/fbj.js',
                   'public/assets/fbj-design.js', 'src/components/QuickQuote.astro']) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/["'](\/api\/[a-z-]+)(["'])/g)) {
      problems.push(`${f} — posts to ${m[1]} with no trailing slash; it will 308 and re-send the body`);
    }
  }

  // Whatever the client posts, the server re-prices from its own copy. That
  // copy is generated, so it can go stale silently; regenerate and compare.
  const committed = fs.readFileSync('api/_catalog.js', 'utf8');
  if (committed !== generateOrderCatalog()) {
    problems.push('api/_catalog.js is stale — run `node scripts/gen-order-catalog.mjs` '
      + '(prices.json or catalogue.json changed and the order endpoint would invoice the old figures)');
  }

  // The page a buyer lands on after ordering must never be indexable.
  const confirmed = path.join(DIST, 'order-confirmed', 'index.html');
  if (!fs.existsSync(confirmed)) problems.push('/order-confirmed/ — the page was not built');
  else {
    const h = fs.readFileSync(confirmed, 'utf8');
    if (!/<meta name="robots" content="noindex/i.test(h)) {
      problems.push('/order-confirmed/ — is indexable; it must be noindex');
    }
    if (!h.includes('data-fbj-order-ref')) problems.push('/order-confirmed/ — shows no order reference');
  }

  /* ── Exactly one method, stated and not offered ───────────────────────────
   *
   * Three separate things, because they failed separately:
   *   a) no payment CONTROL at all — a radio, select or checkbox in the
   *      payment step means a choice is being offered where there is none, and
   *      a preselected one that the server rejects is a checkout that cannot
   *      be completed (which is exactly what shipped from 2026-09-24);
   *   b) the method the template names is the one api/order.js accepts, and
   *      there is only one of each;
   *   c) the statement a buyer reads is actually there.
   */
  const payStep = (checkout.match(/<fieldset\b[^>]*id="payment-method"[\s\S]*?<\/fieldset>/) || [''])[0];
  if (!payStep) problems.push('checkout template — the payment step is missing entirely');
  const controls = [...payStep.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((m) => m[0]);
  if (controls.length) {
    problems.push(`checkout template — the payment step carries ${controls.length} form control(s) `
      + `(${controls.map((c) => c.slice(0, 60)).join(' | ')}); with one method there is nothing to choose`);
  }
  if (/role="radiogroup"/.test(payStep) || /name="fbj-payment-method"/.test(checkout)) {
    problems.push('checkout template — the payment step is still a radio group; one method is a statement');
  }
  const declared = [...checkout.matchAll(/data-fbj-payment-method="([^"]*)"/g)].map((m) => m[1]);
  if (declared.length !== 1 || declared[0] !== 'paypal') {
    problems.push(`checkout template — declares payment method(s) [${declared.join(', ')}], expected exactly [paypal]`);
  }
  const methodsBlock = (fs.readFileSync('api/order.js', 'utf8')
    .match(/const PAYMENT_METHODS = \{[\s\S]*?\n\};/) || [''])[0];
  const accepted = [...methodsBlock.matchAll(/^ {2}([a-z-]+): \{$/gm)].map((m) => m[1]);
  if (accepted.length !== 1 || accepted[0] !== declared[0]) {
    problems.push(`checkout template names [${declared.join(', ')}] but api/order.js accepts `
      + `[${accepted.join(', ')}] — a buyer leaving the default alone would be 400'd`);
  }
  if (!/fbj-pay__label">PayPal invoice</.test(payStep)) {
    problems.push('checkout template — the payment statement does not name the PayPal invoice');
  }
}

/* ── Nothing on this site offers a bank transfer, or charges at checkout ─────
 *
 * Bank transfer was one of the two methods until 2026-09-19. The owner never
 * supplied bank details, so it promised an invoice nobody could send, and it
 * has been replaced by a PayPal invoice raised after the proof is approved.
 * Removing it from /checkout/ is the easy half: the sentence describing it was
 * also on the FAQ, how-it-works, the policies, every product page, the design
 * tool and llms.txt, and a page still offering it is a page contradicting the
 * form. Tags are stripped first because the offer is usually written
 * "or by <strong>bank transfer…", which no plain-text pattern would catch.
 *
 * Negations survive on purpose -- "no card, account or bank details are
 * collected", "we do not accept bank transfers" -- so the patterns match the
 * OFFER, not the word.
 */
{
  const OFFERS_BANK = [
    [/value="bank-transfer"/i, 'a bank-transfer payment option'],
    [/\b(?:by|via|against|through|using|with)\s+(?:an?\s+|the\s+)?bank[\s-]?transfer/i, 'paying by bank transfer'],
    [/\bbank[\s-]?transfers?\s+(?:details|instructions|orders?|option)\b/i, 'bank-transfer instructions'],
    [/\b(?:our|the following|these)\s+bank\s+(?:details|account)/i, 'the seller\'s bank details'],
    [/\bbank\s+details\s+(?:are|will be|can be)\s+(?:emailed|sent|supplied|provided)/i, 'bank details on request'],
  ];
  /* ── Cash on delivery, and the promise of a choice ────────────────────────
   *
   * Withdrawn by the owner on 2026-09-24. Removing it from the checkout markup
   * was the easy half: the offer was also in llms.txt, the policies, the order
   * confirmation and the shipped cart template, and the shipped template was
   * the one nobody regenerated — so for four days the site offered cash on
   * delivery, preselected it, and had the order endpoint reject it.
   *
   * With one method there is also no choice to present, so copy that promises
   * one ("choose how you would like to pay", "two ways to pay") is now false
   * even where cash is never named.
   *
   * Negations survive on purpose — "we do not accept cash on delivery" is a
   * true sentence the site is allowed to publish — so every hit is checked
   * against OK_DENIAL first, exactly as RUSH_PROMISE is.
   */
  const OFFERS_COD = [
    [/value="cod"/i, 'a cash-on-delivery payment option'],
    [/\bcash[\s-]?on[\s-]?delivery\b/i, 'cash on delivery'],
    [/\bpay(?:ing|ment)?\s+(?:the\s+)?(?:driver|courier)\b/i, 'paying the driver'],
    [/\bpay\s+(?:in|with|by)\s+cash\b/i, 'paying in cash'],
    [/\bcash\s+(?:is\s+)?(?:collected|taken|due)\s+on\s+delivery\b/i, 'cash collected on delivery'],
    [/\bcash\s+to\s+the\s+driver\b/i, 'cash to the driver'],
  ];
  const OFFERS_CHOICE = [
    [/\b(?:two|three|both)\s+ways\s+to\s+pay\b/i, 'more than one way to pay'],
    [/\bchoose\s+(?:how|which|your|a)\b[^.!?]{0,30}\bpay/i, 'a payment choice'],
    [/\bhow\s+you\s+would\s+like\s+to\s+pay\b/i, 'a payment choice'],
    [/\bselect\s+(?:a|your)\s+payment\s+(?:method|option)\b/i, 'a payment choice'],
    [/\bpayment\s+options\b/i, 'payment options in the plural'],
  ];
  /* The same lookbehind live-check.mjs uses: a denial within 40 characters of
   * the hit, and no sentence boundary between them. POST_DENIAL is the other
   * half, because a denial can follow the phrase as easily as precede it —
   * "cash on delivery is no longer offered" denies it just as plainly as
   * "we do not take cash on delivery". */
  const OK_DENIAL = /\b(?:no|not|never|cannot|do not|does not|don't|withdrew|withdrawn)\b[^.!?]{0,40}$/i;
  const POST_DENIAL = /^[^.!?]{0,40}\b(?:withdrawn|withdrew|no longer|is not|are not|was not|not available|not accepted|not offered|never)\b/i;
  const denied = (hay, at, len) => OK_DENIAL.test(hay.slice(Math.max(0, at - 60), at))
    || POST_DENIAL.test(hay.slice(at + len, at + len + 60));

  // A PayPal *button* is the other half of the owner's decision: money is
  // taken after the proof is approved, by an invoice sent by hand. An SDK or a
  // checkout redirect charges before the proof exists.
  const PAYPAL_GATEWAY = [
    [/paypal\.com\/sdk/i, 'the PayPal JS SDK'],
    [/paypal\.com\/(?:checkoutnow|cgi-bin\/webscr|donate)/i, 'a redirect into PayPal checkout'],
    [/data-paypal-|paypal-button|PayPalButton/i, 'a PayPal button'],
  ];
  const strip = (h) => h
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/\s+/g, ' ');

  const surfaces = pages.map((f) => [f, fs.readFileSync(f, 'utf8')]);
  surfaces.push([path.join(DIST, 'llms.txt'), fs.readFileSync(path.join(DIST, 'llms.txt'), 'utf8')]);
  surfaces.push([path.join(DIST, 'assets/cart-templates.json'),
                 fs.readFileSync(path.join(DIST, 'assets/cart-templates.json'), 'utf8')]);

  let bank = 0, cod = 0;
  for (const [file, raw] of surfaces) {
    const text = strip(raw);
    for (const [re, what] of OFFERS_BANK) {
      if (re.test(raw) || re.test(text)) { problems.push(`${file} — still offers ${what}`); bank += 1; }
    }
    /* Both the raw bytes and the stripped text: `value="cod"` only exists in
     * the markup, and "or by <strong>cash on delivery" only reads as a phrase
     * once the tags are gone.
     *
     * EVERY match, not the first. The first draft of this used `search()`, and
     * llms.txt opens with the legitimate denial "we do not take cash on
     * delivery" — so a genuine offer further down the same file was skipped
     * along with it. A file is only clean when every occurrence is a denial. */
    for (const [re, what] of [...OFFERS_COD, ...OFFERS_CHOICE]) {
      const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
      let hit = null;
      for (const hay of [raw, text]) {
        all.lastIndex = 0;
        for (const m of hay.matchAll(all)) {
          if (denied(hay, m.index, m[0].length)) continue;
          hit = hay.slice(Math.max(0, m.index - 50), m.index + 60).trim();
          break;
        }
        if (hit) break;
      }
      if (hit) { problems.push(`${file} — offers ${what}: "${hit}"`); cod += 1; }
    }
    for (const [re, what] of PAYPAL_GATEWAY) {
      if (re.test(raw)) problems.push(`${file} — carries ${what}; money is taken only after the proof is approved`);
    }
    /* llms.txt and the checkout template are the two surfaces the page loop
     * never sees, and both talk about dates: llms.txt is what an assistant
     * quotes back to a buyer, and the checkout template is the panel that is
     * re-hydrated from JSON so the built /checkout/ HTML proves nothing. A rush
     * figure invented in either is a promise nobody on this site made. */
    for (const [re, what] of RUSH_PROMISE) {
      const at = text.search(re);
      if (at < 0) continue;
      if (/\b(?:no|not|never|cannot|do not|does not|don't)\b[^.]{0,40}$/i.test(text.slice(Math.max(0, at - 60), at))) continue;
      problems.push(`${file} — ${what}: "${text.slice(Math.max(0, at - 40), at + 70).trim()}"`);
    }
  }
  console.log(`  pages offering bank transfer: ${bank} of ${surfaces.length} surfaces`);
  console.log(`  pages offering cash on delivery or a payment choice: ${cod} of ${surfaces.length} surfaces`);

  /* Required, not merely permitted. The needed-by date field is where a buyer
   * with a deadline is standing, and llms.txt is the copy an assistant repeats;
   * both lost the rush line in the 2026-09-19 sweep without anything failing. */
  for (const [file, needle, what] of [
    [path.join(DIST, 'llms.txt'), /rush orders are taken/i, 'llms.txt'],
    [path.join(DIST, 'assets/cart-templates.json'), /we do take rush orders/i,
      "the checkout template's needed-by helper text"],
  ]) {
    if (!needle.test(fs.readFileSync(file, 'utf8'))) {
      problems.push(`${what} — does not mention that rush orders are taken`);
    }
  }
}


/* ── The surfaces the page loop cannot see ───────────────────────────────────
 *
 * Everything above walks dist/**\/index.html. The site also ships twelve
 * WordPress RSS feeds as static XML, a sitemap, llms.txt and three JSON
 * bundles the browser reads directly — and the feeds are where sixty
 * "no minimum orders" claims sat untouched for nine days after the rest of the
 * site was rewritten, because scripts/moq-10.py never opened them and no check
 * here ever looked at a file not named index.html.
 *
 * A feed is fetched, cached and quoted like any other page. Enumerated by
 * walking dist/ rather than listed, so a feed added later is covered by
 * default; the count is asserted so an empty walk cannot pass as a clean one.
 */
{
  const extra = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['_astro', 'fonts', 'wp-content', 'wp-includes'].includes(e.name)) walk(p); }
      else if (/\.(xml|txt)$/.test(e.name) && e.name !== 'robots.txt') extra.push(p);
    }
  })(DIST);
  for (const a of ['assets/cart-templates.json', 'assets/catalogue.json', 'assets/loops.json']) {
    extra.push(path.join(DIST, a));
  }
  const feeds = extra.filter((f) => f.endsWith('feed/index.xml')).length;
  if (feeds < 12) problems.push(`only ${feeds} RSS feeds were swept, expected 12 — the walk stopped seeing them`);
  if (!extra.some((f) => f.endsWith('llms.txt'))) problems.push('llms.txt was not swept');

  for (const file of extra) {
    /* JSON and XML hide the same sentence behind different escapes: \\u2014 for
     * an em dash, \\n for the line break a feed's CDATA wraps on, and &#8212; in
     * the XML entities. Normalise before matching, or a claim survives by
     * spelling. */
    const raw = fs.readFileSync(file, 'utf8')
      .replace(/\\u2014/g, '—').replace(/\\u2013/g, '–')
      .replace(/\\n|\\t/g, ' ').replace(/\\"/g, '"').replace(/\\\//g, '/');
    const text = raw
      .replace(/<!\[CDATA\[|\]\]>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&mdash;|&#8212;/g, '—').replace(/&ndash;|&#8211;/g, '–')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&rsquo;/g, "'")
      .replace(/\s+/g, ' ');
    for (const [re, what] of SUB_TEN) {
      let at = text.search(re);
      if (at < 0) at = raw.search(re);
      if (at < 0) continue;
      const hay = text.search(re) >= 0 ? text : raw;
      stat.subTen++;
      if (problems.length < 24) {
        problems.push(`${path.relative(DIST, file)} — ${what}, which invites an order below the `
          + `10-piece minimum: "${hay.slice(Math.max(0, at - 50), at + 70).trim()}"`);
      }
    }
  }
  console.log(`  sub-ten sweep        : ${pages.length} pages + ${extra.length} feed/text/JSON surfaces`);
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
console.log(`  tier tables correct  : ${stat.tierTables}`);
console.log(`  "no minimum" claims  : ${stat.noMinimum}`);
console.log(`  sub-ten claims       : ${stat.subTen}`);
console.log(`  rush invitation      : ${stat.rushInvite} product pages`);

/* ── Inbound links to the pages Google would not index ───────────────────────
 *
 * All twenty city pages and the thirteen guides were reported "Discovered —
 * currently not indexed". Twelve cities had three to six inbound links on a
 * 110-page site. These assertions are the denominator check: enumerate the
 * pages that SHOULD be linked and confirm each one is, rather than spot-checking
 * the ones that are.
 */
const locations = locationsData;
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
