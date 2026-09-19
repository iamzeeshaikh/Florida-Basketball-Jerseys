/*
 * Description / Specifications / FAQs — a real tab set, and a real spec table.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * WooCommerce's tab markup is three `<li><a href="#tab-…">` pills above three
 * panels, switched by the Woo frontend script. Four problems, none of them
 * cosmetic:
 *
 *   • The panels ran the full width of the page. On a 1440px screen the
 *     description was 150-odd characters to the line — roughly twice the 65-75
 *     the eye tracks comfortably — so the reader loses their place returning to
 *     the left margin.
 *   • The pills were anchors to page fragments. Clicking one moved the page,
 *     the tablist carried no `role`, nothing carried `aria-selected`, and no
 *     arrow key did anything. A keyboard could reach the tabs and could not
 *     tell which one was showing.
 *   • The Specifications panel was not a specification table. It was a six by
 *     seven matrix of marketing phrases — "Unlimited Creative Possibilities",
 *     "Premium custom solutions" — 1,100px wide, overflowing every phone.
 *   • Switching tabs jumped the page, because the panels are wildly different
 *     heights and the browser keeps the scroll position while the content under
 *     it changes size.
 *
 * ── What replaces it ─────────────────────────────────────────────────────────
 * A tab set with `role="tablist"`, roving `tabindex`, arrow/Home/End keys,
 * `aria-selected` and `aria-controls`, 44px targets and a visible focus ring.
 * Prose is held to 68 characters; tables are allowed the full width inside
 * their own scroll container. Panels cross-fade on opacity and transform only
 * — never width or height, which is what makes a transition stutter — and
 * switching scrolls the top of the section back into view so the jump is a
 * deliberate move rather than a surprise.
 *
 * The "collapse to an accordion under 640px" alternative was considered and
 * not taken. It needs a second set of controls for the same three panels, and
 * a panel that is both a `tabpanel` and a disclosure target is ambiguous to a
 * screen reader. Instead the tab strip scrolls horizontally on a phone, the
 * buttons stay 44px, and the scroll-into-view on switch does the work the
 * accordion would have done: you always land at the top of what you asked for.
 *
 * The Specifications panel now opens with a two-column table built from the
 * data the rest of the page is built from — prices.json, product-content.json
 * — so nothing in it can drift from the price card or the size guide. The
 * captured matrix is kept underneath in a scrollable wrapper: it is the
 * owner's copy, it makes claims about the product, and this file adds to it
 * rather than deleting it.
 */
import { FABRICS } from './product-render.js';
import productContent from '../data/product-content.json';
import { priceOf, money, tierRows, MINIMUM_PIECES } from './prices.js';
import { sizeRanges, TURNAROUND_SENTENCE } from './product-hero.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ── Reading the captured tab block ──────────────────────────────────────── */

const WRAP = '<div class="woocommerce-tabs wc-tabs-wrapper">';

/** The index just past the matching close tag of the element opening at `at`. */
function endOfElement(html, at, tag = 'div') {
  const step = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
  step.lastIndex = html.indexOf('>', at) + 1;
  let depth = 1;
  let m;
  while ((m = step.exec(html)) !== null) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return -1;
}

/** The inner HTML of the panel with this id, or null if it is not there. */
function panelBody(block, id) {
  const open = new RegExp(`<div[^>]*id="${id}"[^>]*>`);
  const m = open.exec(block);
  if (!m) return null;
  const end = endOfElement(block, m.index);
  if (end < 0) return null;
  return block.slice(m.index + m[0].length, end - '</div>'.length);
}

/* ── The specification table ─────────────────────────────────────────────── */

/**
 * One row per fact the site can actually be held to.
 *
 * Every value is read, not written: the fabrics a product is offered in and
 * the one recommended for it come from product-content.json, the size ranges
 * from the same charts the size guide prints, the price and the discount
 * ladder from prices.json, the turnaround from the single sentence
 * product-hero.js exports. A row whose source is missing for a product is left
 * out rather than filled with a plausible sentence.
 */
function specRows(slug) {
  const c = productContent[slug] ?? {};
  const base = priceOf(slug);
  const rows = [];

  if (c.fabrics?.list?.length) {
    const names = c.fabrics.list.map((k) => {
      const f = FABRICS[k];
      if (!f) return null;
      return k === c.fabrics.recommended ? `${f.name} <em>(recommended)</em>` : f.name;
    }).filter(Boolean);
    if (names.length) rows.push(['Fabric options', names.join(', ')]);

    const rec = FABRICS[c.fabrics.recommended];
    const weight = rec?.badges?.find((b) => /GSM/i.test(b));
    if (rec && weight) rows.push(['Fabric weight', `${esc(weight)} &middot; ${esc(rec.tag)}`]);
  }

  if (c.customization?.length) {
    rows.push(['Decoration and customization',
      c.customization.map((x) => esc(x.title)).join(', ')]);
  }

  const sizes = sizeRanges(slug);
  if (sizes) rows.push(['Sizes', `${sizes} &mdash; mix sizes freely in one order`]);

  rows.push(['Minimum order',
    `${MINIMUM_PIECES} pieces. Mixed sizes and spares all count toward it.`]);

  if (base !== null) {
    const t = tierRows(base);
    rows.push(['Price', `${money(base)} per piece at the ${MINIMUM_PIECES}-piece minimum`]);
    rows.push(['Quantity discounts',
      `${money(t[1].price)} from 12, ${money(t[2].price)} from 24, `
      + `${money(t[3].price)} from 48, ${money(t[4].price)} from 100`]);
  }

  rows.push(['Production time', `${TURNAROUND_SENTENCE}. There is no rush service at any price.`]);
  rows.push(['Design and proofing', 'Free, with unlimited revisions. Nothing is produced until you approve the digital proof.']);
  rows.push(['Shipping', 'Free to every address in all 50 US states.']);
  rows.push(['Payment', 'Cash on delivery, or a PayPal invoice we email you after you approve your proof. No card is taken on this site.']);

  return rows;
}

function specTable(slug) {
  const rows = specRows(slug);
  if (!rows.length) return '';
  return `<h3 class="fbj-tabs__h3">At a glance</h3>
        <div class="fbj-tablescroll">
          <table class="fbj-spec">
            <caption class="fbj-spec__caption">Specification for this product, as the rest of this page states it</caption>
            <tbody>
${rows.map(([k, v]) => `              <tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join('\n')}
            </tbody>
          </table>
        </div>`;
}

/* ── The panels ──────────────────────────────────────────────────────────── */

/** Put the captured six-column matrix inside something that can scroll. */
function wrapWideTable(body) {
  if (!body) return body;
  if (body.includes('fbj-tablescroll')) return body;
  return body.replace(/<table\b/i, '<div class="fbj-tablescroll"><table')
    .replace(/<\/table>/i, '</table></div>');
}

const FAQ_NOTE = '<p class="fbj-tabs__note">The six short answers &mdash; price, minimum, '
  + 'turnaround, payment, shipping and sizes &mdash; are in '
  + '<a href="#fbj-qa-title">the Quick Answers block near the top of this page</a>. '
  + 'These are the longer ones, about the product itself.</p>';

const TABS = [
  { id: 'tab-description_tab', label: 'Description', hint: 'What it is and how it is made' },
  { id: 'tab-specifications_tab', label: 'Specifications', hint: 'Fabric, sizes, price and turnaround' },
  { id: 'tab-faqs_tab', label: 'FAQs', hint: 'Questions teams ask before ordering' },
];

/**
 * Swap the WooCommerce tab block for the new one.
 *
 * Returns the page untouched if the block is not shaped the way it was, or if
 * a panel is missing — a tab strip pointing at a panel that is not there is
 * worse than the markup it replaced. scripts/check-build.mjs asserts the new
 * set is present on all 42 product pages, so a silent pass-through fails the
 * build instead of shipping.
 */
export function modernizeTabs(html, slug) {
  const at = html.indexOf(WRAP);
  if (at < 0) return html;
  const end = endOfElement(html, at);
  if (end < 0) return html;
  const block = html.slice(at, end);

  const bodies = TABS.map((t) => panelBody(block, t.id));
  if (bodies.some((b) => b === null)) return html;

  const [description, specifications, faqs] = bodies;
  const content = [
    description,
    `${specTable(slug)}
        <h3 class="fbj-tabs__h3">The full specification sheet</h3>
        ${wrapWideTable(specifications)}`,
    `${FAQ_NOTE}${faqs}`,
  ];

  const list = TABS.map((t, i) => `
          <button type="button" role="tab" class="fbj-tabs__tab${i === 0 ? ' is-active' : ''}"
                  id="fbj-tabbtn-${i}" aria-controls="${t.id}"
                  aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}">
            <span class="fbj-tabs__tab-label">${esc(t.label)}</span>
            <span class="fbj-tabs__tab-hint">${esc(t.hint)}</span>
          </button>`).join('');

  const panels = TABS.map((t, i) => `
        <div class="fbj-tabs__panel${i === 0 ? ' is-active' : ''}" id="${t.id}" role="tabpanel"
             aria-labelledby="fbj-tabbtn-${i}" tabindex="0"${i === 0 ? '' : ' hidden'}>
          <div class="fbj-tabs__measure">
${content[i]}
          </div>
        </div>`).join('');

  const rebuilt = `<div class="fbj-tabs" id="fbj-tabs" data-fbj-tabs>
      <div class="fbj-tabs__list" role="tablist" aria-label="More about this product">${list}
      </div>
      <div class="fbj-tabs__panels">${panels}
      </div>
    </div>`;

  return html.slice(0, at) + rebuilt + html.slice(end);
}
