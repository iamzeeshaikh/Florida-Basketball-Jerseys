/*
 * "Design Your Jerseys" — the step-by-step tool, on every product page and on
 * /design-your-jersey/.
 *
 * ── What it replaces ─────────────────────────────────────────────────────────
 * A drawn SVG jersey with colour swatches under it: pick a base, pick an
 * accent, type a number, and the drawing recolors. The owner asked for it to
 * go. It has two problems that are not matters of taste. It shows a garment
 * this site does not sell — a generic sleeveless outline standing in for all
 * 42 products, shorts included — and it promises a colour the factory cannot
 * be held to, because a screen builds colour out of light and cloth builds it
 * out of dye.
 *
 * ── What this is ─────────────────────────────────────────────────────────────
 * The same tool thebaseballjerseys.com runs, ported to this site's navy and
 * orange: numbered steps down the left, a live "Your specification" card down
 * the right, and picker tiles that are the site's own product photographs.
 *
 * Two rules, carried over from that implementation:
 *
 *   1. Every price is a catalogue price. A tile reads its figure from
 *      prices.json — the same call the product page's price card and the
 *      Product schema's Offer make — and the estimate applies the same team
 *      tiers as the product page and the cart. Nothing else here carries a
 *      number: decoration, fabric and extras are specification choices, priced
 *      in the written quote, because the site publishes no surcharge for them
 *      and inventing one would be making a price up.
 *   2. Every picture is the site's own product photograph, looked up by slug
 *      in catalogue.json. Nothing is matched on a filename, and a product with
 *      no photo is left out of the picker rather than given someone else's.
 *      Fabric is the one step with no honest photograph, so it shows a
 *      labelled swatch and says what it is.
 *
 * The word "configurator" does not appear on this site.
 */
import catalogue from '../data/catalogue.json';
import { priceOf, money, MINIMUM_PIECES } from './prices.js';
import { webpFor } from './images.js';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A space ends the URL for the srcset parser and voids every candidate.
const enc = (s) => String(s ?? '').replace(/ /g, '%20');

const BY_SLUG = new Map(catalogue.map((p) => [p.slug, p]));

/* ── The picker ──────────────────────────────────────────────────────────────
 *
 * Fourteen of the forty-two, chosen to span the decisions a team actually
 * makes — cut, sleeve length, reversible or not, jersey or full set, adult or
 * youth — rather than to list the catalogue. The whole catalogue in a picker
 * is a catalogue, not a first step; the eleven colour variants of the same
 * jersey are a colour choice, and colour is step two.
 *
 * The hint beside each name is what distinguishes it from its neighbours. The
 * name and the price are read from the product's own record.
 */
const PICKS = [
  ['sublimated-basketball-jerseys', 'Sublimated jersey', 'Full dye, unlimited colors'],
  ['reversible-basketball-jerseys', 'Reversible jersey', 'Two jerseys in one, home and away'],
  ['mesh-basketball-jerseys', 'Mesh jersey', 'Most airflow for a Florida gym'],
  ['sleeveless-basketball-jerseys', 'Sleeveless jersey', 'The classic basketball cut'],
  ['short-sleeve-basketball-jerseys', 'Short sleeve jersey', 'Shooting-shirt style'],
  ['long-sleeve-basketball-jerseys', 'Long sleeve jersey', 'Warm-ups and cold gyms'],
  ['youth-basketball-jerseys', 'Youth jersey', 'Cut for youth XS to XL'],
  ['basketball-practice-jerseys', 'Practice jersey', 'Built for daily training'],
  ['men-basketball-uniforms', "Men's uniform set", 'Jersey and shorts together'],
  ['women-basketball-uniforms', "Women's uniform set", 'Cut for a women\u2019s roster'],
  ['youth-basketball-uniforms', 'Youth uniform set', 'Jersey and shorts, youth sizing'],
  ['reversible-basketball-uniforms', 'Reversible uniform set', 'Reversible top and shorts'],
  ['mesh-basketball-shorts', 'Mesh shorts', 'Shorts on their own'],
  ['basketball-game-shorts', 'Game shorts', 'Game-weight, matched to your jersey'],
];

/* The site's own palette, carried over from the tool this replaces. Colors are
 * indicative and the page says so in the step itself — the honest version of
 * a color picker on a site that prints onto cloth. */
const COLORS = [
  ['Navy', '#0B1F3A'], ['Black', '#111111'], ['White', '#FFFFFF'], ['Red', '#B01B2E'],
  ['Maroon', '#7A1F1F'], ['Royal blue', '#1B4F9C'], ['Columbia blue', '#7DD3FC'], ['Kelly green', '#2E9E4F'],
  ['Forest green', '#1D6F42'], ['Gold', '#F5C518'], ['Orange', '#F4700A'], ['Purple', '#5B2D8E'],
  ['Gray', '#8A8F98'], ['Teal', '#00A3A3'], ['Pink', '#D94E8F'], ['Silver', '#C7CDD4'],
];

const METHODS = [
  ['Sublimation', 'Dyed into the fabric \u2014 never cracks or peels', 'M4 12c3-6 13-6 16 0M4 12c3 6 13 6 16 0M12 9v6'],
  ['Screen print', 'Bold solid colors, strong value on larger runs', 'M4 5h16v4H4zM7 9v10h10V9'],
  ['Twill / stitched', 'Sewn-on letters and numbers, pro weight', 'M5 19L19 5M8 5l11 11M5 8l11 11'],
  ['Heat transfer', 'Names and numbers, added late in the build', 'M12 3v18M5 8l7-5 7 5M5 16l7 5 7-5'],
  ['Recommend for me', 'Send the artwork and we pick the method', 'M12 17h.01M9.1 9a3 3 0 115.8 1c0 2-3 2-3 4'],
];

const PERSONALIZE = ['Player names', 'Player numbers', 'Team logo or crest', 'Sponsor logo', 'School name', 'Captain patch'];
const FONTS = ['Athletic block', 'Collegiate', 'Script', 'Varsity', 'Modern sans', 'Match our old kit'];

const FABRICS = [
  ['Sublimation polyester', '100% poly, 150-160 GSM, four-way stretch', '#1F3F6D'],
  ['Athletic mesh', '120-130 GSM open weave, the most airflow', '#2E6F5E'],
  ['Moisture-wicking performance', '92/8 poly-spandex, 140-150 GSM, quick dry', '#3A4759'],
  ['Not sure \u2014 advise me', 'Tell us the gym and the season and we will choose', '#8A939F'],
];

const FITS = [
  ['Adult', 'S to 5XL'],
  ['Youth', 'XS to XL'],
  ['Mixed roster', 'Adult and youth in one order'],
  ['Not decided yet', 'Send sizes later, after the proof'],
];

const QTY = [10, 12, 15, 20, 24, 30, 48, 100];

/* Not a rush CHIP. The owner settled turnaround on 2026-09-19 as one window —
 * 1 to 2 weeks after approval — and on 2026-09-28 confirmed that rush orders
 * are taken but that no number of days can be promised for one. So rush is an
 * invitation next to the date field below, where we can answer it, and never a
 * tick-box that quietly implies a second published window or a surcharge. */
const EXTRAS = ['Home and away set', 'Matching shorts', 'Shooting shirts', 'Warm-up jackets', 'Coach polos', 'Player bags'];

/* ── Tiles ───────────────────────────────────────────────────────────────── */

function tile(slug, label, hint) {
  const p = BY_SLUG.get(slug);
  const price = priceOf(slug);
  // A product with no photo or no price is omitted, not improvised.
  if (!p || !p.imgSrc || price === null) return null;
  return {
    slug, label, hint,
    id: p.id,
    name: p.name,
    price,
    url: p.url,
    thumb: enc(p.imgSrc),
    // The summary card swaps its photo as the garment changes, and the build's
    // image pass wraps every <img> in a <picture> offering a WebP. Swapping
    // only the <img src> would leave the <source> pointing at the first
    // product's WebP, which every browser that can decode WebP would keep
    // showing — so the WebP path travels with the row and the script moves
    // both. Null where no WebP was generated, and the script then points the
    // <source> at the original file rather than at a URL that 404s.
    webp: webpFor(p.imgSrc),
    alt: p.imgAlt || p.name,
  };
}

/**
 * The tiles to show, with the page's own product first when there is one.
 *
 * A product page opening the tool on a different garment makes the visitor's
 * first action undoing a default the page already knew was wrong.
 */
export function tiles(ownSlug = null) {
  const list = PICKS.map(([s, l, h]) => tile(s, l, h)).filter(Boolean);
  if (ownSlug && !list.some((t) => t.slug === ownSlug)) {
    const own = BY_SLUG.get(ownSlug);
    const extra = own ? tile(ownSlug, own.name, 'The product on this page') : null;
    if (extra) list.unshift(extra);
  }
  return list;
}

const step = (n, title, note = '') => `
        <div class="fbj-dt__step-head">
          <span class="fbj-dt__num" aria-hidden="true">${n}</span>
          <h3>${title}</h3>
          ${note ? `<span class="fbj-dt__note">${note}</span>` : ''}
        </div>`;

/**
 * The tool.
 *
 * @param {string|null} ownSlug   preselect this product (a product page)
 * @param {string} headingLevel   h1 on its own page, h2 when embedded
 * @param {string} refererTitle   the page <title>, so the email says where the
 *                                enquiry came from — the same field every other
 *                                form on this site sends
 */
export function designTool({ ownSlug = null, headingLevel = 'h2', refererTitle = '' } = {}) {
  const list = tiles(ownSlug);
  if (!list.length) throw new Error('design tool: no product has both a photo and a price');
  const start = list.find((t) => t.slug === ownSlug) || null;
  const H = headingLevel;

  // The data the browser needs to keep the summary card in step: the photo,
  // the label and the price of every tile. Serialised as JSON in a script tag
  // rather than as attributes, because the summary needs the whole row for a
  // product that is not the one currently in the DOM near it.
  const data = {
    moq: MINIMUM_PIECES,
    products: Object.fromEntries(list.map((t) => [t.slug, {
      id: t.id, label: t.label, name: t.name, price: t.price,
      img: t.thumb, webp: t.webp ? enc(t.webp) : null, alt: t.alt, url: t.url,
    }])),
    colors: Object.fromEntries(COLORS.map(([n, h]) => [n, h])),
  };

  return `
<section class="fbj-dt" id="fbj-designer" aria-labelledby="fbj-dt-title">
  <div class="fbj-dt__in">
    <header class="fbj-dt__head">
      <p class="fbj-dt__eyebrow">Design Your Jerseys</p>
      <${H} id="fbj-dt-title">Design Your Team&rsquo;s <span>Jerseys</span></${H}>
      <p class="fbj-dt__lede">Pick the garment, set your colors and say how it should be decorated.
        We draw the artwork for free and send a digital proof before anything is produced.
        <strong>Minimum ${MINIMUM_PIECES} pieces</strong>, free design, free US shipping.</p>
    </header>

    <form class="fbj-dt__grid" data-fbj-design novalidate
          method="post" action="/api/quote/" enctype="multipart/form-data">
      <script type="application/json" data-fbj-design-data>${JSON.stringify(data).replace(/</g, '\\u003c')}</script>

      <input type="hidden" name="referer_title" value="${esc(refererTitle)}" />
      <input type="hidden" name="page_url" value="" data-fbj-dt-url />
      <input type="hidden" name="form_fields[field_a858f27]" value="" data-fbj-dt-product />
      <input type="hidden" name="form_fields[message]" value="" data-fbj-dt-message />
      <div class="fbj-dt__hp" aria-hidden="true">
        <label>Leave this empty<input type="text" name="form_fields[field_228829a]" tabindex="-1" autocomplete="off" /></label>
      </div>

      <div class="fbj-dt__steps">

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Pick your jersey</legend>${step(1, 'Pick your jersey')}
          <div class="fbj-dt__tiles">${list.map((t) => `
            <label class="fbj-dt__tile">
              <input type="radio" name="product" value="${t.slug}" class="fbj-dt__sr"${t === start ? ' checked' : ''} />
              <span class="fbj-dt__tile-img">
                <img src="${esc(t.thumb)}" alt="${esc(t.alt)}" width="324" height="324" loading="lazy" decoding="async" />
              </span>
              <span class="fbj-dt__tile-txt">
                <strong>${esc(t.label)}</strong>
                <span>${esc(t.hint)}</span>
                <em>from ${money(t.price)} / piece</em>
              </span>
              <span class="fbj-dt__tick" aria-hidden="true"></span>
            </label>`).join('')}
          </div>
          <p class="fbj-dt__fineprint">Every price above is the rate at the ${MINIMUM_PIECES}-piece minimum &mdash; the same figure the product page states.</p>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Team colors</legend>${step(2, 'Team colors', 'Pick up to three')}
          <div class="fbj-dt__colors">${COLORS.map(([n, h]) => `
            <label class="fbj-dt__color">
              <input type="checkbox" name="colors" value="${esc(n)}" class="fbj-dt__sr" />
              <span class="fbj-dt__swatch" style="background:${h}"></span>
              <span class="fbj-dt__color-name">${esc(n)}</span>
            </label>`).join('')}
          </div>
          <label class="fbj-dt__field"><span>Pantone codes or a color you already own (optional)</span>
            <input type="text" name="other_colors" placeholder="e.g. PMS 186 C, or match our current jerseys" /></label>
          <p class="fbj-dt__fineprint"><strong>The swatches above are indicative.</strong> A screen makes color out of
            light and fabric makes it out of dye, and the two do not fully overlap. Send a Pantone value or a garment
            you already own and we match to that, then keep it on file for reorders. Design and proofing are free and
            commit you to nothing.</p>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Decoration method</legend>${step(3, 'How it gets onto the fabric')}
          <div class="fbj-dt__opts fbj-dt__opts--5">${METHODS.map(([n, h, d]) => `
            <label class="fbj-dt__opt">
              <input type="radio" name="method" value="${esc(n)}" class="fbj-dt__sr" />
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <strong>${esc(n)}</strong><span>${esc(h)}</span>
            </label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Names, numbers and logos</legend>${step(4, 'Names, numbers and logos', 'Select all that apply')}
          <div class="fbj-dt__chips">${PERSONALIZE.map((n) => `
            <label class="fbj-dt__chip"><input type="checkbox" name="personalize" value="${esc(n)}" class="fbj-dt__sr" /><span>${esc(n)}</span></label>`).join('')}
          </div>
          <p class="fbj-dt__sub">Lettering style</p>
          <div class="fbj-dt__chips">${FONTS.map((n) => `
            <label class="fbj-dt__chip"><input type="radio" name="font" value="${esc(n)}" class="fbj-dt__sr" /><span>${esc(n)}</span></label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Fabric</legend>${step(5, 'Fabric')}
          <div class="fbj-dt__opts fbj-dt__opts--4">${FABRICS.map(([n, h, c]) => `
            <label class="fbj-dt__opt">
              <input type="radio" name="fabric" value="${esc(n)}" class="fbj-dt__sr" />
              <span class="fbj-dt__fab" style="background:${c}" aria-hidden="true"></span>
              <strong>${esc(n)}</strong><span>${esc(h)}</span>
            </label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Sizes and fit</legend>${step(6, 'Sizes and fit')}
          <div class="fbj-dt__opts fbj-dt__opts--4">${FITS.map(([n, h]) => `
            <label class="fbj-dt__opt fbj-dt__opt--slim">
              <input type="radio" name="fit" value="${esc(n)}" class="fbj-dt__sr" />
              <strong>${esc(n)}</strong><span>${esc(h)}</span>
            </label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">How many pieces</legend>${step(7, 'How many pieces?', `Minimum ${MINIMUM_PIECES}`)}
          <div class="fbj-dt__chips">${QTY.map((q) => `
            <label class="fbj-dt__chip fbj-dt__chip--round"><input type="radio" name="qty_pick" value="${q}" class="fbj-dt__sr"${q === 12 ? ' checked' : ''} /><span>${q}</span></label>`).join('')}
          </div>
          <label class="fbj-dt__inline">Or type your number
            <input type="number" name="qty_custom" min="${MINIMUM_PIECES}" max="9999" inputmode="numeric" placeholder="e.g. 34" /></label>
          <label class="fbj-dt__field"><span>Roster (optional) &mdash; one player per line: name, number, size</span>
            <textarea name="roster" rows="4" placeholder="WILLIAMS, 23, AL&#10;PEREZ, 7, YM"></textarea></label>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Extras</legend>${step(8, 'Anything else for the team?', 'Optional')}
          <div class="fbj-dt__chips">${EXTRAS.map((n) => `
            <label class="fbj-dt__chip"><input type="checkbox" name="extras" value="${esc(n)}" class="fbj-dt__sr" /><span>${esc(n)}</span></label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="fbj-dt__box">
          <legend class="fbj-dt__sr-only">Where we send your proof</legend>${step(9, 'Where do we send your proof?')}
          <div class="fbj-dt__fields">
            <label class="fbj-dt__field"><span>Name <b aria-hidden="true">*</b></span>
              <input type="text" name="form_fields[name]" autocomplete="name" required /></label>
            <label class="fbj-dt__field"><span>Team, school or club</span>
              <input type="text" name="team" autocomplete="organization" /></label>
            <label class="fbj-dt__field"><span>Email <b aria-hidden="true">*</b></span>
              <input type="email" name="form_fields[email]" autocomplete="email" required /></label>
            <label class="fbj-dt__field"><span>Phone <b aria-hidden="true">*</b></span>
              <input type="tel" name="form_fields[field_f54cfcb]" autocomplete="tel" required /></label>
            <label class="fbj-dt__field"><span>Date the kit is needed</span>
              <input type="date" name="needed_by" />
              <small>Need them sooner? We do take rush orders &mdash; give us the date and we&rsquo;ll confirm what&rsquo;s possible before you order.</small></label>
            <label class="fbj-dt__field"><span>Logo or artwork (optional)</span>
              <input type="file" name="form_fields[field_e4013ab][]" multiple accept="image/*,.pdf,.ai,.eps,.svg,.psd" /></label>
            <label class="fbj-dt__field fbj-dt__field--wide"><span>Anything else we should know?</span>
              <textarea name="notes" rows="3"></textarea></label>
          </div>
          <p class="fbj-dt__error" data-fbj-dt-error role="alert" hidden></p>
        </fieldset>
      </div>

      <aside class="fbj-dt__sum" aria-label="Your specification">
        <div class="fbj-dt__sum-card">
          <p class="fbj-dt__sum-title">Your specification</p>
          <div class="fbj-dt__photo">
            <img data-fbj-dt-photo${start ? ` src="${esc(start.thumb)}"` : ''}
                 alt="${start ? esc(start.alt) : 'The garment you are designing'}"
                 width="324" height="324"${start ? '' : ' hidden'} loading="lazy" decoding="async" />
            <span class="fbj-dt__photo-empty" data-fbj-dt-empty${start ? ' hidden' : ''}>Pick a garment and its photo appears here.</span>
            <span class="fbj-dt__photo-bar" data-fbj-dt-bar${start ? '' : ' hidden'}>${start ? esc(start.label) : ''}</span>
          </div>
          <div class="fbj-dt__picked" data-fbj-dt-colors hidden>
            <p>Colors you picked</p>
            <div data-fbj-dt-chips></div>
            <small>The photo is a real jersey we make, not a recolor of your design. Your free proof is drawn in these colors.</small>
          </div>
          <dl class="fbj-dt__rows" data-fbj-dt-rows></dl>
          <div class="fbj-dt__est" data-fbj-dt-est></div>
          <div class="fbj-dt__actions">
            <button type="submit" class="fbj-dt__btn fbj-dt__btn--primary" data-fbj-dt-send>Send this for a free proof</button>
            <a class="fbj-dt__btn fbj-dt__btn--dark add_to_cart_button ajax_add_to_cart"
               href="#" rel="nofollow" data-fbj-dt-cart hidden>Add to cart</a>
          </div>
          <p class="fbj-dt__fine">Free design and a free proof &middot; minimum ${MINIMUM_PIECES} pieces &middot; free shipping to every address in every city in Florida &middot; pay online by PayPal or card, against an invoice we email you after you approve your proof.</p>
        </div>
      </aside>
    </form>
  </div>
</section>`;
}
