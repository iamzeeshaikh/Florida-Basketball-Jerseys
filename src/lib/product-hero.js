/*
 * The product page's buying area, rebuilt.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * The migrated Elementor template opened every product page with a full-width
 * quote form, then a centred <h1>, then a three-column row: a 180-word
 * unbroken paragraph and a small orange "Add To Cart" on the left, the gallery
 * in the middle, and a second, taller, orange quote form on the right. The
 * price appeared only as a small "FROM $31.99 per unit" line under the
 * heading, and the trust badges floated below the form.
 *
 * So the first thing a visitor met was a form asking them for their phone
 * number, and the last thing they met was the price — on a page reached from a
 * merchant listing that had already quoted them one. Nothing above the fold
 * said what the jersey costs at the quantity a team actually buys, and the
 * only buy action on the page was a 120px button beneath a wall of text.
 *
 * ── What replaces it ─────────────────────────────────────────────────────────
 * The same shape the sibling site uses, in this site's own navy and orange and
 * its own Barlow Condensed / DM Sans: breadcrumbs, a trust chip row, the H1,
 * the rating the page's schema already publishes, a price card carrying the
 * quantity tiers, a stepper whose live line names the tier it has reached, the
 * add-to-cart, then design / WhatsApp / call, four facts, the description
 * (clamped, all of it kept), a compact quote form and the trust badges. The
 * gallery is on the left with working thumbnails.
 *
 * Nothing here is invented. Every figure is read off data this site already
 * holds — prices.json for the price and the tiers, catalogue.json for the
 * product id and its category, product-content.json for the production window
 * and the size ranges, and the captured markup for the gallery, the short
 * description, the quote form and the badges. Where the sibling page shows a
 * struck-through "was" price, this one does not: the catalogue's regularPrice
 * equals its price on all 42 products, so there is no discount to strike
 * through and printing one would be inventing a sale.
 */
import catalogue from '../data/catalogue.json';
import productContent from '../data/product-content.json';
import { priceOf, money, tierRows, tierPrice, MINIMUM_QTY, PRICE_NOTE } from './prices.js';
import { PROD_ORIGIN } from './site.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PHONE_E164 = '+12134493746';
const PHONE_TEXT = '(213) 449-3746';
const WHATSAPP = '12134493746';

const BY_SLUG = new Map(catalogue.map((p) => [p.slug, p]));

/* ── Where the short quote form goes now ─────────────────────────────────────
 *
 * It used to be the first thing on the page, above the heading and the price.
 * It is a working form with real recipients, so it is moved rather than
 * removed: the buy column carries a compact "Get a free quote" disclosure, and
 * the full strip is re-rendered here, below the hero and the Quick Answers.
 * [...path].astro splits the page on this token and drops <QuickQuote/> in.
 */
export const QQ_SLOT = '<!--fbj-quickquote-slot-->';

/* ── Where the old hero starts and stops ─────────────────────────────────────
 *
 * Both data-ids are the Elementor template's, not the product's: all 42 pages
 * are rendered from template 339, so the ids are identical on every one of
 * them. productHero() throws if either is missing and check-build.mjs asserts
 * the old markup is gone — a boundary that quietly stopped matching would
 * leave the old hero in place with the new one stacked under it.
 */
const HERO_START = '<div class="elementor-element elementor-element-32b70f8d';
const HERO_END = '<div class="elementor-element elementor-element-937bbed';

/* ── Reading the captured markup ─────────────────────────────────────────── */

/** The gallery's slides: full-size URL, the display rendition and its srcset. */
function galleryImages(hero) {
  const out = [];
  const re = /<div\b([^>]*class="woocommerce-product-gallery__image"[^>]*)>\s*<a href="([^"]+)">\s*(<img\b[^>]*>)/g;
  let m;
  while ((m = re.exec(hero)) !== null) {
    const wrapper = m[1];
    const img = m[3];
    const at = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
    out.push({
      full: m[2],
      src: at(img, 'src'),
      srcset: at(img, 'srcset'),
      alt: at(img, 'alt'),
      width: at(img, 'width') || '416',
      height: at(img, 'height') || '416',
      thumb: at(wrapper, 'data-thumb'),
      thumbSrcset: at(wrapper, 'data-thumb-srcset'),
    });
  }
  return out;
}

/** The short description, exactly as WooCommerce stored it. */
function shortDescription(hero) {
  const m = hero.match(/<div class="woocommerce-product-details__short-description">([\s\S]*?)<\/div>/);
  return m ? m[1].trim() : '';
}

/** The Elementor "Instant Quote" widget, kept whole so its handler still binds. */
function quoteWidget(hero) {
  const at = hero.indexOf('<div class="elementor-element elementor-element-4858eea1');
  if (at < 0) return '';
  const end = hero.indexOf('<div class="elementor-element elementor-element-45bca6a', at);
  if (end < 0) return '';
  // The widget div closes just before the badge grid opens; trim back to it.
  const closed = hero.slice(at, end).replace(/\s*$/, '');
  return closed;
}

/* ── The badge strip ─────────────────────────────────────────────────────────
 *
 * WordPress shipped four images under the quote form: a DMCA protection badge,
 * a Visa/Mastercard/Amex strip, a second card-logo image, and a "secure
 * checkout" padlock set. Three of those four advertised a card checkout this
 * store has never had — there was no payment gateway on the live site and
 * there is no gateway now, by the owner's decision. A padlock over a checkout
 * Payment is taken online from 2026-09-24 (owner): the invoice that follows
 * proof approval is paid by PayPal or by card, so the card and wallet logos
 * the theme shipped are true again and are shown beside the DMCA badge.
 */
const BADGE_ALT = [
  [/dmca/i, 'DMCA protected — our designs and photography are registered'],
  [/payments?[-.]/i, 'Pay by Visa, Mastercard, American Express, JCB, Apple Pay or Google Pay'],
  [/payment-image/i, 'Pay online by PayPal or card over a secure connection'],
  [/secure-icons/i, 'Secure SSL encrypted connection'],
];

function trustBadges(hero) {
  const at = hero.indexOf('<div class="elementor-element elementor-element-45bca6a');
  if (at < 0) return '';
  const imgs = hero.slice(at).match(/<img\b[^>]*>/g) || [];
  // The capture left alt="" on every one of them, which tells a screen reader
  // to ignore an image that carries meaning.
  return imgs.map((img) => {
    const hit = BADGE_ALT.find(([re]) => re.test(img));
    if (!hit) return '';
    return img.replace(/\salt="[^"]*"/, '').replace(/<img\b/, `<img alt="${hit[1]}"`);
  }).join('');
}

/** WooCommerce's own add-to-cart id, off the button the template shipped. */
function productId(hero, slug) {
  const fromButton = hero.match(/add-to-cart=(\d+)/)?.[1];
  return fromButton ?? String(BY_SLUG.get(slug)?.id ?? '');
}

/* ── Facts the page already states, per product ──────────────────────────── */

const SIZE_RANGE = {
  adult: 'Adult S&ndash;5XL',
  youth: 'Youth XS&ndash;XL',
  shorts: 'Shorts XS&ndash;5XL',
};

/* ── Turnaround ──────────────────────────────────────────────────────────────
 *
 * One window, for everything the site sells, confirmed by the owner on
 * 2026-09-19: production takes 1 to 2 weeks and the clock starts when the
 * customer approves the design, not when they order. The per-garment ladder
 * the site used to print — jerseys 7–14 business days, uniform sets 10–16,
 * reversibles 12–18, blanks 5–10 — described a scheduling model that does not
 * exist; production is in Sialkot and it does not run at four different
 * speeds.
 *
 * Rush orders DO exist (owner, 2026-09-28: "rush line likhi hai to likhi
 * rehne den hum rush bh karte hen lekin make sure nahi k kitne din lagte
 * hen"). What the owner cannot commit to is a number of days, so the rush
 * line is an invitation to name a date and be told what is possible — never a
 * second window, never a fee. The one window quoted on the page stays the
 * standard one. scripts/check-build.mjs forbids a rush sentence that carries a
 * day or week count, a percentage or a fee, which is the thing that must never
 * come back.
 *
 * productContent[slug].production is deliberately not read any more. It is
 * left in the data file untouched (removing 42 objects to change one sentence
 * is a large diff for no gain), and scripts/check-build.mjs asserts no page
 * prints a per-garment window.
 */
export const TURNAROUND_CHIP = '1&ndash;2 weeks';
export const TURNAROUND_SENTENCE = '1 to 2 weeks after you approve the design';

/** The rush invitation, in one place so the hero, the specification tab and
 *  the checkout cannot drift apart. No number and no fee, by design. */
export const RUSH_INVITE = 'Need them sooner? We do take rush orders \u2014 tell us your date '
  + 'and we will confirm what is possible before you order.';

/** "Adult S–5XL, Youth XS–XL" — the ranges this product's charts cover.
 *  Exported because the specification table states the same fact, and two
 *  copies of it would eventually disagree. */
export function sizeRanges(slug) {
  const tabs = productContent[slug]?.sizing?.tabs ?? ['adult'];
  return tabs.map((t) => SIZE_RANGE[t]).filter(Boolean).join(', ');
}

/* "jerseys", "pairs", "uniforms" — the word the tier table counts in.
 *
 * Naive pluralisation of the catalogue's noun gives "$37.99 per short", which
 * is the kind of line that makes a price look machine-written. Shorts are the
 * one garment English counts in pairs; everything else follows the noun. */
const COUNTED_AS = { shorts: ['pairs', 'pair'] };

function counted(slug) {
  const noun = (productContent[slug]?.noun ?? 'pieces').toLowerCase();
  if (COUNTED_AS[noun]) return COUNTED_AS[noun];
  const plural = noun.endsWith('s') ? noun : `${noun}s`;
  const singular = noun.endsWith('s') && !noun.endsWith('ss') ? noun.replace(/s$/, '') : noun;
  return [plural, singular];
}

function unitWord(slug) { return counted(slug)[0]; }
function singularUnit(slug) { return counted(slug)[1]; }

/* ── Icons ───────────────────────────────────────────────────────────────── */

const I = {
  check: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.4 3.4L15.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill="currentColor"/></svg>',
  cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 002 1.6h7.9a2 2 0 002-1.5L21 8H6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="20.5" r="1.4" fill="currentColor"/><circle cx="17.5" cy="20.5" r="1.4" fill="currentColor"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  wa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  proof: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 13l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ruler: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18v6H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 9v3M11 9v4M15 9v3M19 9v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  truck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L5 14h5l-1 8 8-12h-5l1-8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

/* ── The pieces ──────────────────────────────────────────────────────────── */

function crumbs(title, slug) {
  const cat = BY_SLUG.get(slug)?.categories?.[0] ?? null;
  const mid = cat
    ? `<a href="/product-category/${esc(cat.slug)}/">${esc(cat.name)}</a><span aria-hidden="true">/</span>`
    : '';
  return `<nav class="fbj-ph__crumbs" aria-label="Breadcrumb">
      <a href="/">Home</a><span aria-hidden="true">/</span>
      <a href="/product/">Shop</a><span aria-hidden="true">/</span>
      ${mid}<span aria-current="page">${esc(title)}</span>
    </nav>`;
}

function gallery(images, title) {
  if (!images.length) return '';
  const slides = images.map((im, i) => `
        <figure class="fbj-gal__slide${i === 0 ? ' is-active' : ''}" data-index="${i}">
          <img src="${esc(im.src)}"${im.srcset ? ` srcset="${esc(im.srcset)}"` : ''}
               sizes="(max-width: 900px) 92vw, 540px" width="${esc(im.width)}" height="${esc(im.height)}"
               alt="${esc(im.alt || title)}" data-large="${esc(im.full)}"
               ${i === 0 ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"'} decoding="async" />
        </figure>`).join('');
  const thumbs = images.map((im, i) => `
        <button type="button" class="fbj-gal__thumb${i === 0 ? ' is-active' : ''}" data-index="${i}"
                aria-label="Show image ${i + 1} of ${images.length}"${i === 0 ? ' aria-current="true"' : ''}>
          <img src="${esc(im.thumb || im.src)}" width="100" height="100"
               alt="${esc(im.alt || title)} thumbnail" loading="lazy" decoding="async" />
        </button>`).join('');
  return `<div class="fbj-gal" data-fbj-gallery>
        <div class="fbj-gal__stage">${slides}
          <button type="button" class="fbj-gal__nav fbj-gal__nav--prev" aria-label="Previous image">${I.prev}</button>
          <button type="button" class="fbj-gal__nav fbj-gal__nav--next" aria-label="Next image">${I.next}</button>
          <button type="button" class="fbj-gal__zoom" aria-label="Enlarge image">${I.zoom}</button>
        </div>
        <div class="fbj-gal__thumbs" role="group" aria-label="Product images">${thumbs}
        </div>
      </div>`;
}

function priceCard(base, slug) {
  const unit = unitWord(slug);
  const rows = tierRows(base, unit).map((r) => `<li${r.off ? '' : ' class="is-base"'}>`
    + `<span>${r.label}</span><strong>${money(r.price)}</strong>`
    + `<em>${r.off || 'base rate'}</em></li>`).join('');
  return `<div class="fbj-buy__pricebox">
          <p class="fbj-price-lead">
            <span class="fbj-price-from">From</span><span class="fbj-price-lead-amount">${money(base)}</span><span class="fbj-price-lead-unit">per ${esc(singularUnit(slug))}</span>
            <span class="fbj-price-save">Save up to 20% on team quantities</span>
          </p>
          <ul class="fbj-buy__tiers" aria-label="Quantity pricing">${rows}</ul>
          <p class="fbj-price-note">${PRICE_NOTE}</p>
        </div>`;
}

function facts(slug) {
  const items = [
    [I.clock, `<strong>${TURNAROUND_CHIP}</strong> production &middot; starts when you approve the design`],
    [I.proof, '<strong>Free digital proof</strong> &mdash; approve it before anything is produced'],
    [I.ruler, `<strong>${sizeRanges(slug)}</strong> &mdash; mix sizes freely in one order`],
    [I.truck, '<strong>Free shipping</strong> to every address in every city in Florida'],
  ].filter(Boolean);
  return `<ul class="fbj-buy__facts">${items.map(([icon, text]) => `
          <li>${icon}<span>${text}</span></li>`).join('')}
        </ul>
        <p class="fbj-buy__rush">${I.bolt}<span><strong>Need them sooner?</strong> We do take rush orders &mdash; tell us your date and we&rsquo;ll confirm what&rsquo;s possible before you order.</span></p>`;
}

function description(short) {
  if (!short) return '';
  // One 180-word paragraph is a wall. The sentences are not rewritten and none
  // is dropped — they are grouped two at a time so the block can be read.
  const text = short.replace(/<\/?p[^>]*>/g, '').trim();
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z])/).filter(Boolean);
  const paras = [];
  for (let i = 0; i < sentences.length; i += 2) {
    paras.push(`<p>${sentences.slice(i, i + 2).join(' ')}</p>`);
  }
  return `<div class="fbj-buy__desc" data-fbj-clamp>
          <div class="fbj-buy__desc-text">${paras.join('\n            ')}</div>
          <button type="button" class="fbj-buy__more" aria-expanded="false">Read more</button>
        </div>`;
}

/* ── The size chart ──────────────────────────────────────────────────────────
 *
 * The chart was already on the page — tabs for adult, youth and shorts, an
 * inches/centimetres toggle, a "Most Popular" row — but two thirds of the way
 * down, under three other sections. A buyer choosing a quantity is exactly the
 * person who needs it, and they were being asked to leave the buy area, scroll
 * past everything, and find their way back.
 *
 * The button sits beside the stepper and opens the chart in a dialog. The
 * dialog is filled by MOVING the existing section into it rather than by
 * copying it: the size tabs are switched by an inline `fbj_psg_tab` handler
 * that looks its panels up by id, and a copy would put two elements with the
 * same id in one document — after which the tabs in the dialog would switch
 * the tables behind it. Moving keeps one of everything, and the section goes
 * back where it was when the dialog closes.
 */
function hasSizeGuide(slug) {
  const wanted = productContent[slug]?.sections;
  return !wanted || wanted.includes('psg');
}

function sizeChartButton(slug) {
  if (!hasSizeGuide(slug)) return '';
  return `<button type="button" class="fbj-buy__sizechart" data-fbj-sizechart
                  aria-haspopup="dialog">${I.ruler}<span>Size chart</span></button>`;
}

function sizeChartModal(slug, title) {
  if (!hasSizeGuide(slug)) return '';
  return `<div class="fbj-sc" data-fbj-sizechart-modal hidden>
      <div class="fbj-sc__backdrop" data-fbj-sc-close></div>
      <div class="fbj-sc__dialog" role="dialog" aria-modal="true" aria-labelledby="fbj-sc-title" tabindex="-1">
        <div class="fbj-sc__head">
          <h2 class="fbj-sc__title" id="fbj-sc-title">${esc(title)} &mdash; size chart</h2>
          <button type="button" class="fbj-sc__close" data-fbj-sc-close aria-label="Close the size chart">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
          </button>
        </div>
        <div class="fbj-sc__body" data-fbj-sc-body></div>
        <p class="fbj-sc__foot">Not sure? Send us your players' heights and weights with your quote and we will size each one before production.</p>
      </div>
    </div>`;
}

function buyColumn({ title, slug, base, id, short, quoteForm, badges }) {
  const unit = unitWord(slug);
  const one = singularUnit(slug);
  const waText = encodeURIComponent(
    `Hi! I'm interested in ${title}. ${PROD_ORIGIN}/product/${slug}/`);
  const addHref = `/cart/?add-to-cart=${esc(id)}&amp;quantity=${MINIMUM_QTY}&amp;e-redirect=/cart/`;
  return `<div class="fbj-buy">
        <ul class="fbj-buy__chips">
          <li>${I.check}Free design</li>
          <li>${I.check}Free shipping across Florida</li>
          <li>${I.check}Minimum ${MINIMUM_QTY} ${esc(unit)}</li>
        </ul>
        <h1 class="fbj-buy__title">${esc(title)}</h1>
        <p class="fbj-buy__rating">
          <span class="fbj-buy__stars" aria-hidden="true">${I.star.repeat(5)}</span>
          <strong>5.0</strong> <span>rated 5.0 out of 5 from 1 review</span></p>

        ${priceCard(base, slug)}

        <form class="fbj-buy__form" data-fbj-add-form action="/cart/" method="get">
          <input type="hidden" name="add-to-cart" value="${esc(id)}" />
          <input type="hidden" name="e-redirect" value="/cart/" />
          <div class="fbj-qty">
            <button type="button" class="fbj-qty__btn" data-step="-1" aria-label="Decrease quantity">&minus;</button>
            <input class="fbj-qty__input" type="number" name="quantity" value="${MINIMUM_QTY}"
                   min="${MINIMUM_QTY}" max="9999" step="1" inputmode="numeric" aria-label="Quantity" />
            <button type="button" class="fbj-qty__btn" data-step="1" aria-label="Increase quantity">+</button>
          </div>
          <a class="fbj-btn fbj-btn--primary fbj-buy__add" href="${addHref}"
             data-quantity="${MINIMUM_QTY}" data-fbj-add>${I.cart}<span>Add to Cart</span></a>
        </form>
        <div class="fbj-buy__liverow">
          <p class="fbj-buy__live" aria-live="polite" data-fbj-total
             data-base="${base.toFixed(2)}" data-unit="${esc(unit)}" data-one="${esc(one)}">${MINIMUM_QTY} ${esc(unit)} &times; ${money(base)} = <strong>${money(base * MINIMUM_QTY)}</strong></p>
          ${sizeChartButton(slug)}
        </div>

        <div class="fbj-buy__alt">
          <a class="fbj-btn fbj-btn--dark" href="#fbj-designer">${I.pencil}<span>Design Your ${esc(productContent[slug]?.noun ?? 'Kit')}</span></a>
          <a class="fbj-btn fbj-btn--wa" href="https://wa.me/${WHATSAPP}?text=${waText}" target="_blank" rel="noopener">${I.wa}<span>WhatsApp</span></a>
          <a class="fbj-btn fbj-btn--ghost" href="tel:${PHONE_E164}">${I.phone}<span>${PHONE_TEXT}</span></a>
        </div>

        ${facts(slug)}

        ${description(short)}

        <details class="fbj-buy__quote">
          <summary><span>Get a free quote</span><span class="fbj-buy__quote-hint">Tell us quantity, colors and your date &mdash; we reply within 24 hours</span></summary>
          <div class="fbj-buy__quote-body">
            ${quoteForm}
          </div>
        </details>

        <div class="fbj-buy__trust">
          <p class="fbj-buy__trust-title">What you get</p>
          <ul class="fbj-buy__trust-list">
            <li><strong>Free design proof</strong> before anything is produced &mdash; unlimited revisions, no charge</li>
            <li><strong>Free shipping</strong> to every address in every city in Florida</li>
            <li><strong>Minimum ${MINIMUM_QTY} ${esc(unit)}</strong>, with the team discount starting at 12</li>
          </ul>
          <div class="fbj-buy__trust-row">
            ${badges}
          </div>
        </div>
      </div>`;
}

/* ── Quick Answers ───────────────────────────────────────────────────────────
 *
 * Six questions, answered from the same data the rest of the page is built
 * from, and returned to [...path].astro so the FAQPage markup carries them
 * too. They repeat nothing the FAQ tab already answers.
 */
export function quickAnswers(slug, title) {
  const base = priceOf(slug);
  if (base === null) return [];
  const unit = unitWord(slug);
  const one = singularUnit(slug);
  const rows = tierRows(base, unit);
  return [
    {
      // "How much do Blue Basketball Jersey cost?" is a sentence a template
      // writes and a person never does; 8 of the 42 catalogue names are
      // singular.
      q: /s$/i.test(title)
        ? `How much do ${title.toLowerCase()} cost?`
        : `How much does a ${title.toLowerCase()} cost?`,
      a: `${money(base)} per ${one} at the ${MINIMUM_QTY}-piece minimum, `
        + `${money(rows[1].price)} each from 12, ${money(rows[2].price)} from 24, `
        + `${money(rows[3].price)} from 48 and ${money(rows[4].price)} from 100. `
        + 'The final price depends on quantity, fabric and decoration, and is confirmed in your written quote.',
    },
    {
      q: 'What is the minimum order?',
      a: `${MINIMUM_QTY} pieces. Mixed sizes and spares all count toward it, `
        + 'and the team discount starts automatically at 12.',
    },
    {
      q: 'How long does production take?',
      a: `${TURNAROUND_SENTENCE.charAt(0).toUpperCase()}${TURNAROUND_SENTENCE.slice(1)}, `
        + 'plus free shipping on top. The clock starts at approval, not at the order, so the '
        + 'fastest thing you can do is name one person to sign the proof off. '
        + 'Tell us the date the kit is needed and we will work backward from it and say '
        + 'plainly whether it is achievable.',
    },
    {
      q: 'Can you make them faster?',
      a: 'Sometimes, yes \u2014 we do take rush orders. We will not put a number on a rush '
        + 'window before we have looked at the schedule, so tell us the date the kit is '
        + 'needed and we will confirm what is possible before you order. Standard production '
        + 'stays 1 to 2 weeks after you approve the design.',
    },
    {
      q: 'Is the design free?',
      a: 'Yes. We design it for free and send you a digital proof. '
        + 'Nothing is produced, and no payment is taken, until you approve it.',
    },
    {
      q: 'How do we pay?',
      a: 'Online, after you approve your design proof: we email a PayPal invoice you can pay '
        + 'by PayPal or by card. Nothing is due before you have seen and approved the proof, '
        + 'and no card or bank details are asked for or stored on this website.',
    },
    {
      q: 'What does shipping cost?',
      a: 'Nothing. Shipping is free on every order to every address in every city in Florida, '
        + 'with no order value required to qualify and no delivery charge added later.',
    },
    {
      q: 'What sizes are available?',
      a: `${sizeRanges(slug).replace(/&ndash;/g, '–')}. `
        + `Sizes can be mixed freely in one order, and they all count toward the ${MINIMUM_QTY}-piece minimum.`,
    },
  ].filter(Boolean);
}

function quickAnswersSection(faqs) {
  if (!faqs.length) return '';
  const items = faqs.map((f) => `
        <div class="fbj-qa__item"><dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd></div>`).join('');
  return `<section class="fbj-qa" aria-labelledby="fbj-qa-title">
    <div class="fbj-qa__in">
      <h2 id="fbj-qa-title">Quick Answers</h2>
      <dl class="fbj-qa__grid">${items}
      </dl>
    </div>
  </section>`;
}

/* ── The lightbox ────────────────────────────────────────────────────────── */

function lightbox(title) {
  return `<div class="fbj-lb" data-fbj-lightbox hidden>
    <button type="button" class="fbj-lb__close" aria-label="Close">&times;</button>
    <button type="button" class="fbj-lb__nav fbj-lb__nav--prev" aria-label="Previous image">${I.prev}</button>
    <img class="fbj-lb__img" alt="${esc(title)}, enlarged" loading="lazy" decoding="async" />
    <button type="button" class="fbj-lb__nav fbj-lb__nav--next" aria-label="Next image">${I.next}</button>
  </div>`;
}

/* ── Putting it together ─────────────────────────────────────────────────── */

/**
 * The image the LCP is measured against, for a <link rel=preload>.
 *
 * Read off the FINISHED markup rather than the captured source, because
 * enhanceImages() offers a WebP through a <source> and that is the file the
 * browser will actually fetch. Preloading the JPEG next to it would download
 * the picture twice and make the metric worse, not better.
 */
export function heroImage(html) {
  const stage = html.match(/<div class="fbj-gal__stage">([\s\S]*?)<\/figure>/);
  if (!stage) return null;
  return stage[1].match(/<source srcset="([^"\s]+)" type="image\/webp">/)?.[1]
    ?? stage[1].match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1]
    ?? null;
}

/**
 * Swap the Elementor hero for the new one.
 *
 * @throws if either boundary is missing. A silent pass-through would leave the
 *         old hero on the page and the new one nowhere, which is exactly the
 *         failure mode scripts/check-build.mjs exists to catch — so it is
 *         raised here, where the reason is known.
 */
export function productHero(html, slug) {
  const base = priceOf(slug);
  if (base === null) return html;

  const at = html.indexOf(HERO_START);
  const end = html.indexOf(HERO_END);
  if (at < 0 || end < 0 || end <= at) {
    throw new Error(`productHero: ${slug} — the Elementor hero boundaries `
      + `(${HERO_START.slice(-20)} … ${HERO_END.slice(-20)}) are not both present`);
  }
  const old = html.slice(at, end);
  // The product's name as the page itself states it, taken from the heading
  // being replaced rather than from the catalogue: the heading is what the
  // breadcrumb, the schema and the share card are all derived from.
  const title = old.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]
    ?.replace(/<[^>]+>/g, '').trim() ?? BY_SLUG.get(slug)?.name ?? slug;
  const images = galleryImages(old);
  if (!images.length) throw new Error(`productHero: ${slug} — no gallery images found`);

  const hero = `<section class="fbj-ph" id="product-top" data-price="${base.toFixed(2)}" data-min="${MINIMUM_QTY}">
    <div class="fbj-ph__in">
      ${crumbs(title, slug)}
      <div class="fbj-ph__grid">
      ${gallery(images, title)}
      ${buyColumn({
        title,
        slug,
        base,
        id: productId(old, slug),
        short: shortDescription(old),
        quoteForm: quoteWidget(old),
        badges: trustBadges(old),
      })}
      </div>
    </div>
    ${lightbox(title)}
    ${sizeChartModal(slug, title)}
  </section>
  ${quickAnswersSection(quickAnswers(slug, title))}
  ${QQ_SLOT}`;

  return html.slice(0, at) + hero + html.slice(end);
}

export { tierPrice };
