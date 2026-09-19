/*
 * "You might also like" — the related-products grid, rebuilt.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * The block at the foot of every product page was WooCommerce's stock loop:
 * a serif `<h2>Related products</h2>` that matches nothing else on the page,
 * four square thumbnails, and a grey "Add to cart" button under each one. The
 * button carried `data-quantity="1"`, which on a site with a ten-piece minimum
 * is an action the store cannot fulfil — public/assets/cart.js floors it at 10
 * anyway, so the button was quietly doing something other than what it said.
 *
 * ── What replaces it ─────────────────────────────────────────────────────────
 * The site's own card: the gallery's tint behind the photo, the product name,
 * the real starting price from prices.json, and one honest action per card.
 * The card links through to the product page, and the secondary button adds a
 * full minimum order and says so — "Add 10 to cart" — rather than adding one
 * piece under a label that implies a single purchase is possible.
 *
 * ── Which products are shown ─────────────────────────────────────────────────
 * The captured list is whatever WooCommerce decided on the day of the crawl,
 * and on several pages it is a jersey page recommending shorts before it
 * recommends other jerseys. The list is chosen here instead: products sharing
 * a category first, in catalogue order, then the rest of the catalogue by the
 * same rotation the city links use, so a product with a one-item category
 * still fills its row. A product is only ever shown if catalogue.json holds a
 * photo and prices.json holds a price for it.
 */
import catalogue from '../data/catalogue.json';
import { priceOf, money } from './prices.js';
import { MINIMUM_PIECES } from './prices.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A raw space ends the URL for the srcset parser, which then discards every
// candidate and silently falls back to `src`. See project_srcset_space_encoding.
const enc = (s) => String(s ?? '').replace(/ /g, '%20');
const encSrcset = (s) => String(s ?? '').split(',')
  .map((part) => {
    const [u, ...rest] = part.trim().split(/\s+/);
    return [enc(u), ...rest].join(' ');
  }).join(', ');

const COUNT = 4;
const BY_SLUG = new Map(catalogue.map((p) => [p.slug, p]));

/** Products we can show: a photo, a price and a page of their own. */
const SHOWABLE = catalogue.filter((p) => p.imgSrc && priceOf(p.slug) !== null);

function sameCategory(product) {
  const cats = new Set((product.categories || []).map((c) => c.slug));
  if (!cats.size) return [];
  return SHOWABLE.filter((p) => p.slug !== product.slug
    && (p.categories || []).some((c) => cats.has(c.slug)));
}

/**
 * The four products to recommend beside this one.
 *
 * Category first, because that is the only relationship the catalogue actually
 * records; then a deterministic walk from an offset derived from the slug, so
 * the twelve products whose category holds fewer than five members still show
 * four cards and no product is left recommending the same two every time.
 */
export function relatedTo(slug) {
  const self = BY_SLUG.get(slug);
  if (!self) return [];
  const picked = sameCategory(self).slice(0, COUNT);
  let seed = 0;
  for (const ch of slug) seed = (seed * 31 + ch.charCodeAt(0)) % (SHOWABLE.length || 1);
  for (let i = 0; picked.length < COUNT && i < SHOWABLE.length; i += 1) {
    const p = SHOWABLE[(seed + i) % SHOWABLE.length];
    if (p.slug !== slug && !picked.includes(p)) picked.push(p);
  }
  return picked.slice(0, COUNT);
}

/* The word a price is quoted in. Shorts are counted in pairs; everything else
 * takes the garment's own singular. Getting this wrong prints "$37.99 / short",
 * which is the kind of line that makes a price look machine-written. */
function unitOf(product) {
  const name = product.name.toLowerCase();
  if (/shorts/.test(name)) return 'pair';
  if (/uniform/.test(name)) return 'set';
  return 'piece';
}

function card(p) {
  const price = priceOf(p.slug);
  const add = `/product/${esc(p.slug)}/?add-to-cart=${p.id}&amp;quantity=${MINIMUM_PIECES}`;
  return `
      <article class="fbj-rp__card">
        <a class="fbj-rp__media" href="${esc(p.url)}" tabindex="-1" aria-hidden="true">
          <img src="${esc(enc(p.imgSrc))}"${p.imgSrcset ? ` srcset="${esc(encSrcset(p.imgSrcset))}"` : ''}
               sizes="(max-width: 600px) 45vw, (max-width: 1000px) 30vw, 270px"
               width="324" height="324" alt="${esc(p.imgAlt || p.name)}"
               loading="lazy" decoding="async" />
        </a>
        <div class="fbj-rp__body">
          <h3 class="fbj-rp__name"><a href="${esc(p.url)}">${esc(p.name)}</a></h3>
          <p class="fbj-rp__price"><span>From</span> <strong>${money(price)}</strong> <small>/ ${unitOf(p)}</small></p>
          <a class="fbj-rp__add add_to_cart_button ajax_add_to_cart" href="${add}"
             data-quantity="${MINIMUM_PIECES}" data-price="${price.toFixed(2)}"
             data-product_id="${p.id}" rel="nofollow"
             aria-label="Add ${MINIMUM_PIECES} ${esc(p.name)} to the cart">Add ${MINIMUM_PIECES} to cart</a>
        </div>
      </article>`;
}

export function relatedSection(slug, title) {
  const list = relatedTo(slug);
  if (!list.length) return '';
  return `<section class="fbj-rp" aria-labelledby="fbj-rp-title">
    <div class="fbj-rp__in">
      <div class="fbj-rp__head">
        <h2 class="fbj-rp__h2" id="fbj-rp-title">You might also <span>like</span></h2>
        <p class="fbj-rp__lede">Priced at the ten-piece minimum, like everything else on the site. Free design, free proof and free US shipping apply to all of them.</p>
      </div>
      <div class="fbj-rp__grid">${list.map(card).join('')}
      </div>
      <p class="fbj-rp__more"><a href="/product/">Browse all 42 basketball products</a></p>
    </div>
  </section>`;
}

/**
 * Swap the WooCommerce loop for the new grid.
 *
 * Returns the page unchanged if the captured block is not where it was — a
 * product page with two related grids, or with the new one stacked under the
 * old, is worse than one that kept the old. scripts/check-build.mjs asserts
 * the WooCommerce markup is gone from every product page, so a boundary that
 * quietly stopped matching fails the build rather than shipping.
 */
export function replaceRelated(html, slug, title) {
  const at = html.indexOf('<section class="related products">');
  if (at < 0) return html;
  const end = html.indexOf('</section>', at);
  if (end < 0) return html;
  const replacement = relatedSection(slug, title);
  if (!replacement) return html;
  return html.slice(0, at) + replacement + html.slice(end + '</section>'.length);
}
