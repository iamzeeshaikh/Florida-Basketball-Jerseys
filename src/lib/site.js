import { priceOf, slugFromUrl, money, PRICE_NOTE } from './prices.js';

export const PROD_ORIGIN = 'https://floridabasketballjerseys.com';

// Absolute page URLs (canonicals, Open Graph, schema, internal links) are
// carried over from WordPress verbatim. A QA build (SITE_ORIGIN=http://host:port)
// repoints them at a local server so the copy can be crawled and screenshotted
// without touching the live site. Asset URLs are already root-relative.
export const ORIGIN = process.env.SITE_ORIGIN || PROD_ORIGIN;

export function rewrite(html) {
  if (ORIGIN === PROD_ORIGIN || !html) return html;
  return html.split(PROD_ORIGIN).join(ORIGIN)
             .split(PROD_ORIGIN.replace(/\//g, '\\/')).join(ORIGIN.replace(/\//g, '\\/'));
}

// ── Webfonts ─────────────────────────────────────────────────────────────────
// Every page on this site pulled Barlow Condensed and DM Sans through
// `@import url('https://fonts.googleapis.com/…')` written INSIDE an inline
// <style> block — the header carries one, the footer carries one, and product
// pages carried five more in their section CSS. An @import nested in a style
// element is the worst case for a webfont: the browser cannot even discover the
// request until it has downloaded and started parsing the stylesheet that
// contains it, and every one of them blocks rendering.
//
// The rules are removed here and the same two families are requested once from
// <head>, behind a preconnect, in Shell.astro. Same fonts, same weights,
// discovered immediately instead of two round-trips late.
const FONT_IMPORT = /@import\s+url\(\s*['"]?https:\/\/fonts\.googleapis\.com\/[^)]*\)\s*;?/g;

export const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=DM+Sans:wght@400;500;600&display=swap';

export function dropFontImports(html) {
  return html ? html.replace(FONT_IMPORT, '') : html;
}

/**
 * Remove Elementor's entrance-animation marker from the markup.
 *
 * On a product page, 126 elements across the catalogue carry
 * `elementor-invisible`, which holds them at visibility:hidden until
 * Elementor's script notices them entering the viewport and removes the class.
 *
 * For a visitor with working JavaScript that is invisible in both senses — the
 * content appears as they scroll to it and nothing is wrong. Without
 * JavaScript, or before it runs, the product gallery, the specification table,
 * the FAQs and the description are all permanently hidden while still
 * occupying nearly 8,000 pixels of layout. A visitor on a bad connection
 * reaches a product page with no photograph of the product and no description
 * of it.
 *
 * Content should not depend on an animation having run. The class is stripped
 * rather than overridden in CSS because Elementor keys its animation off it:
 * forced visible but still present, the script removes the class and runs the
 * fade anyway, whose first keyframe is opacity 0 — so the element blinks out
 * and back, which measures worse than leaving it alone. With the class absent
 * the script finds nothing to animate and does nothing.
 */
const ELEMENTOR_INVISIBLE = /\s*\belementor-invisible\b/g;

export function dropEntranceAnimations(html) {
  return html ? html.replace(ELEMENTOR_INVISIBLE, '') : html;
}

/**
 * Remove font and stylesheet requests the site does not need.
 *
 * Checked against the rendered page before removing anything, by walking every
 * element's computed style across six page types and comparing what the design
 * asks for against what the browser actually downloads.
 *
 *   Roboto and Roboto Slab -- Elementor requests both from Google with every
 *     weight and every italic, eighteen variants each. Neither family is set on
 *     any element anywhere on the site.
 *
 *   Source Sans Pro -- the Storefront theme's family, which IS used on a few
 *     theme-rendered elements. Not dropped but self-hosted, so the Google copy
 *     is a second download of fonts the page already has locally.
 */
const GOOGLE_FONT_LINKS =
  /<link[^>]+fonts\.googleapis\.com\/css\?family=(?:Roboto(?:\+Slab)?|Source\+Sans\+Pro):[^>]*>\s*/gi;

export function trimUnusedFonts(html) {
  return html ? html.replace(GOOGLE_FONT_LINKS, '') : html;
}

/**
 * WordPress's default "Uncategorized" term.
 *
 * It has no products, seventy words of page around an empty grid, and it was
 * being offered to search engines as indexable and listed in the sitemap. That
 * is a thin page competing with the seven real category pages for the same
 * crawl budget, and it exists only because WordPress creates it.
 *
 * Noindexed rather than removed, because the URL has been live and a 404 is a
 * worse answer than an honest "there is nothing here worth indexing".
 */
export function noindexEmptyCategory(head, route) {
  if (route !== '/product-category/uncategorized/') return head;
  return head.replace(
    /<meta name=(["'])robots\1 content=(["'])[^"']*\2\s*\/?>/i,
    "<meta name='robots' content='noindex, follow' />");
}

/* ── Head metadata the migration never carried over ──────────────────────────
 *
 * `<meta name="description">` existed on product pages and the home page only:
 * not on 7 category pages, 20 city pages or 13 blog posts. Yoast had written
 * an `og:description` for most of them, which is what a social card reads and
 * not what a search snippet does, so Google was writing its own snippet for
 * 58 of 104 indexable pages.
 *
 * `og:image` was worse than absent on products -- it was there and relative
 * (`/wp-content/uploads/...`). Open Graph requires an absolute URL, so every
 * product shared to a social network rendered as a bare text link. Everything
 * that is not a product had no image at all.
 *
 * And WooCommerce titles every archive "<Name> Archives - <Site>", a word
 * describing WordPress rather than the page.
 *
 * Nothing is invented: a page with no description source keeps none rather
 * than being given a generated one.
 */
export const DEFAULT_OG = '/og-default.jpg';

const HEAD_TITLE = /<title>([\s\S]*?)<\/title>/;
const OG_DESC = /<meta property="og:description" content="([^"]*)"/;
const OG_IMAGE = /(<meta property="og:image" content=")(\/[^"]*)(")/g;
const FIRST_UPLOAD = /<img\b[^>]*\bsrc="([^"]*\/wp-content\/uploads\/[^"]+\.(?:jpg|jpeg|png|webp))"/i;

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function ensureMeta(head, { description, image } = {}) {
  if (!head) return head;
  let out = head.replace(OG_IMAGE, (_, a, path, b) => a + ORIGIN + path + b);

  out = out.replace(/([^"><]) Archives( -| \||<)/g, '$1$2');

  const desc = description || (out.match(OG_DESC)?.[1] ?? null);
  const add = [];

  if (desc && !/<meta\s+name="description"/.test(out))
    add.push(`<meta name="description" content="${attr(desc)}" />`);
  if (desc && !OG_DESC.test(out))
    add.push(`<meta property="og:description" content="${attr(desc)}" />`);

  const img = image || ORIGIN + DEFAULT_OG;
  if (!/property="og:image"/.test(out))
    add.push(`<meta property="og:image" content="${attr(img)}" />`,
             `<meta name="twitter:image" content="${attr(img)}" />`);

  if (!add.length) return out;
  return HEAD_TITLE.test(out)
    ? out.replace(HEAD_TITLE, (m) => m + '\n' + add.join('\n'))
    : add.join('\n') + out;
}

/** The first content image on the page, absolutised -- what a share card shows. */
export function firstImage(bodyHtml) {
  let src = bodyHtml?.match(FIRST_UPLOAD)?.[1];
  if (!src) return null;
  // The markup usually points at a thumbnail rendition. A 324px square is
  // below the 600px floor most networks crop to, so the size suffix is
  // dropped -- WordPress keeps the original alongside every rendition.
  src = src.replace(/-\d{2,4}x\d{2,4}(\.(?:jpg|jpeg|png|webp))$/i, '$1');
  return src.startsWith('http') ? src : ORIGIN + (src.startsWith('/') ? src : '/' + src);
}

/* The brand archive lists exactly the same products as the shop page, under a
 * different URL and with no copy of its own; `uncategorized` is a WooCommerce
 * default that nothing should ever have been filed under. Both stay crawlable
 * so their product links still pass, and both stay out of the index.
 */
const DUPLICATE_ARCHIVE = /^\/(brand\/|product-category\/uncategorized\/)/;

export function noindexDuplicateArchive(head, route) {
  if (!head || !DUPLICATE_ARCHIVE.test(route) || /name="robots"/.test(head)) return head;
  return head.replace(/<title>/, '<meta name="robots" content="noindex,follow" />\n<title>');
}

/* Page two of a listing inherits page one's description, which would make two
 * URLs claim the same snippet. Naming the page keeps them distinguishable in
 * a search result without writing copy nobody reads.
 */
export function pageOf(description, route) {
  const n = route.match(/page\/(\d+)\/$/)?.[1];
  return description && n ? `${description} Page ${n}.` : description;
}

/* ── "From" on a starting price ──────────────────────────────────────────────
 *
 * WooCommerce renders the catalogue's unit price as a flat amount, so a custom
 * jersey read as "$4.00" in 236 places -- product pages, shop and category
 * listings, related products and pagination. It is a starting per-unit rate
 * rather than what a team pays, and an unqualified number reads as the
 * finished price to everyone who has not been told otherwise.
 *
 * The amount is left exactly as it is and labelled. Matching on the amount
 * span that follows means an already-labelled price cannot be labelled twice.
 */
const WOO_PRICE = /<span class="price">(?!\s*<span class="fbj-price-from")(\s*<span class="woocommerce-Price-amount)/g;

export function markPriceAsFrom(html) {
  if (!html) return html;
  return html.replace(WOO_PRICE, '<span class="price"><span class="fbj-price-from">From</span>$1');
}

/* ── An offer Google can use ─────────────────────────────────────────────────
 *
 * The Product block comes from WordPress rather than from us. Saying "from" in
 * the markup by turning it into an AggregateOffer with a lowPrice matched the
 * wording of the page, but it cost the site every merchant listing: Google
 * does not treat an AggregateOffer as eligible for a product rich result, so
 * all 42 product pages and the seven category listings failed the check.
 *
 * So the price range goes back to being one Offer, carrying the same figure
 * the catalogue has always quoted -- the AggregateOffer's own lowPrice, which
 * is the site's floor rate, not a new number -- plus the fields a merchant
 * listing is graded on. Everything stated here is stated somewhere a visitor
 * can read it:
 *
 *   itemCondition  new goods; every item is made to order
 *   priceValidUntil  a year from the build, refreshed by the next deploy
 *   seller  the business named in the brand block and the footer
 *   acceptedPaymentMethod  the two the checkout actually offers, and only
 *                          those two: cash on delivery, and a PayPal invoice
 *                          sent after the design proof is approved. No card
 *                          method is listed because none is accepted.
 *   hasMerchantReturnPolicy  /refund-policy/: custom orders cannot be returned
 *                            unless they are defective or we made the error
 *   shippingDetails  /shipping-policy/: free to all 50 states, no minimum
 *
 * Nothing is invented: no delivery window is claimed here, because the
 * published one varies with order size, and no rating or review is touched.
 * The figure is also rendered on the product page itself (showStartingPrice)
 * -- a price nobody can see on the page is one Google will not honour.
 */
const OFFER_BLOCK = /\{"@type":"(?:Aggregate)?Offer",[^{}]*\}/g;

/** The build date plus a year: as far out as a yearly-deployed price can claim. */
const priceValidUntil = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()))
    .toISOString().slice(0, 10);
};

/** The starting price a WordPress offer block states, or null if it states none. */
export function offerPrice(head) {
  const m = head?.match(OFFER_BLOCK);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    const price = Number(o.price ?? o.lowPrice);
    return price > 0 ? { price, currency: o.priceCurrency || 'USD' } : null;
  } catch { return null; }
}

export function merchantOffer(head) {
  if (!head || !/"@type":"(?:Aggregate)?Offer"/.test(head)) return head;
  const validUntil = priceValidUntil();
  return head.replace(OFFER_BLOCK, (block) => {
    let o;
    try { o = JSON.parse(block); } catch { return block; }
    // The figure WordPress wrote is a $4.00 placeholder. The offer is priced
    // from src/data/prices.json instead, keyed on the product URL the offer
    // already carries, so the schema states the same number the page prints.
    // A product with no entry there keeps whatever WordPress said rather than
    // being quietly dropped — see scripts/check-build.mjs, which fails on one.
    const price = priceOf(slugFromUrl(o.url)) ?? Number(o.price ?? o.lowPrice);
    // No usable figure means no offer we could stand behind; leave it alone.
    if (!(price > 0)) return block;
    return JSON.stringify({
      '@type': 'Offer',
      price: price.toFixed(2),
      priceCurrency: o.priceCurrency || 'USD',
      url: o.url,
      availability: o.availability || 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      // GoodRelations URIs: schema.org's own PaymentMethod enumeration still
      // points at them, and they are the only vocabulary that has a term for
      // cash on delivery. Truthful because these are the two the checkout
      // offers -- see api/order.js, which rejects anything else.
      acceptedPaymentMethod: [
        'http://purl.org/goodrelations/v1#COD',
        'http://purl.org/goodrelations/v1#PayPal',
      ],
      priceValidUntil: validUntil,
      seller: { '@type': 'Organization', name: 'Florida Basketball Jerseys', url: `${PROD_ORIGIN}/` },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'US',
        returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
        merchantReturnLink: `${PROD_ORIGIN}/refund-policy/`,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: '0', currency: 'USD' },
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
      },
    });
  });
}

/* The product page never printed its own price. WooCommerce's price widget is
 * not in this Elementor template -- the only "From $4.00" on the page belongs
 * to the four related products at the bottom -- so the page said one thing to
 * a reader and another to a crawler. The same figure the Offer carries is put
 * under the product's <h1>, labelled the way every other price on the site is.
 */
const PRODUCT_H1 = /<h1[^>]*class="[^"]*elementor-heading-title[^"]*"[^>]*>[\s\S]*?<\/h1>/;

/**
 * The starting price, and what it is a price for, under the product's <h1>.
 *
 * The figure comes from src/data/prices.json via priceOf(), the same call
 * merchantOffer() makes for the schema, so the two cannot disagree. The line
 * below it exists because a bare number invites the reading the $4.00
 * placeholder got: that this is what a finished jersey costs. It is the
 * per-piece rate at the quantity the rate is quoted for, and the invoice is
 * settled on quantity, fabric and decoration.
 *
 * @param slug the product slug; a product prices.json does not know keeps its
 *             page unpriced rather than being given an invented figure.
 */
export function showStartingPrice(html, slug) {
  if (!html || html.includes('fbj-price-lead')) return html;
  const price = priceOf(slug);
  if (price === null) return html;
  return html.replace(PRODUCT_H1, (h1) => `${h1}\n<p class="fbj-price-lead">`
    + '<span class="fbj-price-from">From</span>'
    + `<span class="fbj-price-lead-amount">${money(price)}</span>`
    + '<span class="fbj-price-lead-unit">per unit</span></p>'
    + `\n<p class="fbj-price-note">${PRICE_NOTE}</p>`);
}

/* ── Links to pages that were never built ───────────────────────────────────
 *
 * /sitemap/ carries a "Find the Right Page Faster" index, and 30 of its links
 * 404: 27 WooCommerce category URLs the migration never produced (this site
 * has seven categories, not twenty-seven), plus /shop and /about-us. It is the
 * one page whose whole job is to be a working list of where things are.
 *
 * /shop is dead everywhere, not only there -- the "Browse Jerseys" button on
 * /thank-you/, the page every successful form submission lands on, pointed at
 * it too. So the map is applied to every page and the sitemap only gets the
 * extra step it needs.
 *
 * Each dead link is repointed at the page it was describing -- "Mesh Jerseys"
 * to the mesh jersey product, "All Shorts" to the shorts category. One,
 * "Full Uniform Sets", describes nothing that exists, so its list item is
 * removed rather than aimed at the nearest thing and left to mislead.
 */
const SITEMAP_LI = /<li>\s*<a href="([^"]+)"[\s\S]*?<\/a>\s*<\/li>/g;
const ANY_HREF = /href="(\/[^":#?]*)"/g;

export function repointDeadLinks(html, route, map) {
  if (!html) return html;
  let out = route === '/sitemap/'
    ? html.replace(SITEMAP_LI, (li, href) => (map[href] === null ? '' : li))
    : html;
  return out.replace(ANY_HREF, (m, href) => {
    const to = map[href] ?? map[href.replace(/\/$/, '')];
    return to ? `href="${to}"` : m;
  });
}

const INTERNAL_HREF = /(href|action)="(\/[^":#?]*)"/g;

export function trailingSlashLinks(html) {
  if (!html) return html;
  return html.replace(INTERNAL_HREF, (m, attr, href) => {
    if (href === '/' || href.endsWith('/')) return m;
    if (href.startsWith('/cdn-cgi/')) return m;
    if (href.slice(href.lastIndexOf('/') + 1).includes('.')) return m;
    return `${attr}="${href}/"`;
  });
}

/* ── The WordPress assets the mirror never fetched ───────────────────────────
 *
 * Every page on this site has thrown `ReferenceError: wp is not defined` since
 * launch. WooCommerce Blocks enqueued `wp-hooks`, `wp-i18n`, the block-library
 * stylesheet and ~35 prefetch hints for the Gutenberg runtime, all under
 * /wp-includes/js/dist/ and /wp-includes/css/dist/ — directories the crawl
 * never mirrored, because nothing on the captured pages linked into them in a
 * way the asset walker followed. They 404 on the live domain today: 224 script
 * tags, 62 stylesheets and 35 prefetches across 112 pages.
 *
 * The inline `wp.i18n.setLocaleData(...)` that WordPress prints straight after
 * the i18n script then throws, on every page load, in every browser.
 *
 * Fetching the files would be the wrong fix. Nothing here can depend on them:
 * the Blocks React app never hydrates on a static host — /cart/ and /checkout/
 * are rendered by public/assets/cart.js against localStorage — and the site
 * has been rendering correctly without the block-library stylesheet for a
 * month. So the dead references are dropped instead: one fewer console error,
 * and 300-odd requests that could only ever 404 never leave the browser.
 *
 * Only /wp-includes/{js,css}/dist/ is touched. jQuery, jQuery Migrate, the
 * emoji loader and classic-themes.css live at other paths under
 * /wp-includes/, they were mirrored, and they still load.
 */
const DEAD_WP = '/wp-includes/js/dist/';
const DEAD_WP_CSS = '/wp-includes/css/dist/';

export function dropMissingWordPressAssets(html) {
  if (!html || (!html.includes(DEAD_WP) && !html.includes(DEAD_WP_CSS))) return html;
  return html
    // <script src="/wp-includes/js/dist/hooks.min.js"></script>
    .replace(/<script\b[^>]*\bsrc=["'][^"']*\/wp-includes\/(?:js|css)\/dist\/[^"']*["'][^>]*>\s*<\/script>\s*/gi, '')
    // the inline snippet WordPress prints after wp-i18n, which needs it
    .replace(/<script\b[^>]*>[^<]*\bwp\.i18n\.setLocaleData\([\s\S]*?<\/script>\s*/gi, '')
    // <link rel=stylesheet> and <link rel=prefetch as=script>
    .replace(/<link\b[^>]*\bhref=["'][^"']*\/wp-includes\/(?:js|css)\/dist\/[^"']*["'][^>]*>\s*/gi, '');
}
