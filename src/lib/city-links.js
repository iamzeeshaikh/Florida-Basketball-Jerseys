/*
 * Real internal links to the twenty Florida city pages, and to the guides.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * Search Console reported 39 URLs "Discovered — currently not indexed": all
 * twenty /basketball-jerseys-<city>-fl/ pages, the thirteen guides, and a
 * handful of hubs. "Discovered, not indexed" is Google saying it knows the URL
 * from the sitemap and has not thought it worth fetching — which is what a
 * page with almost nothing linking to it looks like from outside. Twelve of
 * the twenty cities had between three and six inbound links on a 110-page
 * site; the other eight, the ones in the footer, had 110 each. The footer was
 * doing all the work and it only carried eight names.
 *
 * ── What this adds ───────────────────────────────────────────────────────────
 *   footer          all twenty cities instead of eight        (see chrome.js)
 *   home page       a "Basketball jerseys by city" block, all twenty
 *   home page       a guides block, all twelve articles
 *   product pages   six cities each, led by the cities whose own page
 *                   recommends that product, then filled by rotation so every
 *                   city is linked from several products
 *
 * These are link blocks — a directory, like the footer column — not prose, so
 * the one-internal-link-per-section rule that governs body copy does not apply
 * to them; what that rule forbids is stuffing links into sentences, and there
 * are no sentences here. Every href is built from locations.json / blog.json,
 * so a link can only exist if the page does.
 */
import locations from '../data/locations.json';
import posts from '../data/blog.json';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CITY_COUNT_PER_PRODUCT = 6;

/** slug -> the city pages that recommend that product in their own "picks". */
const CITIES_BY_PRODUCT = (() => {
  const out = new Map();
  for (const loc of locations) {
    for (const block of Object.values(loc.blocks || {})) {
      for (const pick of block.picks || []) {
        if (!out.has(pick.slug)) out.set(pick.slug, []);
        if (!out.get(pick.slug).includes(loc.slug)) out.get(pick.slug).push(loc.slug);
      }
    }
  }
  return out;
})();

const BY_SLUG = new Map(locations.map((l) => [l.slug, l]));

/**
 * Which cities a product page should link to.
 *
 * The cities that already chose this product come first — that link is a real
 * relationship, stated in the city's own copy, and it makes the pair reciprocal.
 * The list is then topped up by walking the full city list from an offset
 * derived from the product slug, so the fifteen products no city picked still
 * link somewhere, and no city is left to the same two products every time.
 */
export function citiesForProduct(productSlug) {
  const picked = (CITIES_BY_PRODUCT.get(productSlug) || []).slice();
  let seed = 0;
  for (const ch of productSlug) seed = (seed * 31 + ch.charCodeAt(0)) % locations.length;
  for (let i = 0; picked.length < CITY_COUNT_PER_PRODUCT && i < locations.length; i += 1) {
    const slug = locations[(seed + i) % locations.length].slug;
    if (!picked.includes(slug)) picked.push(slug);
  }
  return picked.slice(0, CITY_COUNT_PER_PRODUCT).map((s) => BY_SLUG.get(s)).filter(Boolean);
}

/* The arrow is decorative: the card is already a link and the text already
 * says where it goes, so announcing "right arrow" adds nothing. */
const GO = '<span class="fbj-citylinks-go" aria-hidden="true">'
  + '<svg viewBox="0 0 16 16" fill="none"><path d="M3 8h9M8.5 4l4 4-4 4" stroke="currentColor" '
  + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

/*
 * One card per city.
 *
 * The anchor text used to be the city name alone — "Miami", two words with the
 * county — which describes the place and not the page. The portfolio linking
 * standard asks for three to eight words that describe the destination, so the
 * first line now names what is on the other end and the county stays as a
 * quiet second line. The longest city in locations.json, Port St. Lucie,
 * lands on exactly eight; nothing here goes over.
 */
function cityGrid(list) {
  return list.map((l) => `<a class="fbj-citylinks-link" href="/${l.slug}/">`
    + '<span class="fbj-citylinks-text">'
    + `<span class="fbj-citylinks-city">${esc(l.city)} basketball jerseys</span>`
    + `<span class="fbj-citylinks-county">${esc(l.county)}</span></span>`
    + `${GO}</a>`).join('\n        ');
}

/**
 * The city block for a product page: the cities this product is recommended in.
 */
export function productCitiesSection(productSlug, productName) {
  const list = citiesForProduct(productSlug);
  if (!list.length) return '';
  return `
<section class="fbj-citylinks fbj-citylinks--product">
  <div class="fbj-citylinks-inner">
    <h2 class="fbj-citylinks-h2">${esc(productName || 'These jerseys')} across Florida</h2>
    <p class="fbj-citylinks-lede">Every city page below sets out what teams there order, how the local season runs and what we ship into that county.</p>
    <div class="fbj-citylinks-grid">
        ${cityGrid(list)}
    </div>
    <p class="fbj-citylinks-more"><a href="/locations/">See all twenty Florida cities we serve</a></p>
  </div>
</section>`;
}

/** The home page block: all twenty cities, nothing left to the footer alone. */
export function homeCitiesSection() {
  return `
<section class="fbj-citylinks" id="cities">
  <div class="fbj-citylinks-inner">
    <h2 class="fbj-citylinks-h2">Basketball jerseys by city</h2>
    <p class="fbj-citylinks-lede">We ship free to every Florida address. These twenty pages cover the cities we are asked for most, each with the fabrics, sizing and season dates that matter there.</p>
    <div class="fbj-citylinks-grid">
        ${cityGrid(locations)}
    </div>
    <p class="fbj-citylinks-more"><a href="/locations/">Browse the full Florida coverage map</a></p>
  </div>
</section>`;
}

/** The home page block for the guides, which had no route in from the home page. */
export function homeGuidesSection() {
  const items = posts.map((p) => `<a class="fbj-citylinks-guide" href="/blog/${p.slug}/">`
    + `<span class="fbj-citylinks-guide-title">${esc(p.title)}</span>`
    + `<span class="fbj-citylinks-guide-meta">${esc(p.topic)} · ${p.readMinutes} min read</span></a>`)
    .join('\n        ');
  return `
<section class="fbj-citylinks fbj-citylinks--guides">
  <div class="fbj-citylinks-inner">
    <h2 class="fbj-citylinks-h2">Guides before you order</h2>
    <p class="fbj-citylinks-lede">Written for coaches and team managers placing a uniform order, and answering the questions we are asked before every quote.</p>
    <div class="fbj-citylinks-guides">
        ${items}
    </div>
    <p class="fbj-citylinks-more"><a href="/blog/">Read all the basketball uniform guides</a></p>
  </div>
</section>`;
}
