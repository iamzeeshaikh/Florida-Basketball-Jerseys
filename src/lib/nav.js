/*
 * The header navigation: product thumbnails, a Locations menu, and dropdowns
 * that open for a keyboard as well as a mouse.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * The captured Elementor header carries two dropdowns, Jerseys and Uniforms,
 * whose items are a 13px line-art glyph and a label. The glyphs are generic —
 * a triangle for "Sublimated", a rectangle for "Mesh" — so they carry no
 * information about the garment, on a site whose whole proposition is how the
 * garment looks. The panels also opened on `:hover` alone: no keyboard could
 * reach them, and on a touch screen the first tap followed the link instead of
 * revealing the menu.
 *
 * There was no route into the twenty city pages from the header at all. They
 * were linked from a single-column "Cities We Serve" list in the footer, which
 * the owner asked to have removed (see chrome.js). Removing a site-wide link
 * block without replacing it is how a page becomes an orphan, so the two
 * changes ship together: the footer list goes, and the header gains a
 * Locations menu that carries every city.
 *
 * ── Rules this file follows ──────────────────────────────────────────────────
 *   • A thumbnail is only ever the photo the catalogue holds for the product
 *     the link points at. The slug is read out of the href and looked up in
 *     catalogue.json; nothing is matched on a filename. A link that resolves to
 *     no catalogue row keeps its glyph rather than borrowing another product's
 *     picture.
 *   • Every city in the menu comes from locations.json. Nothing is typed here,
 *     so a city cannot be listed unless its page exists.
 *   • The markup is generated; the behaviour lives in public/assets/fbj.js so
 *     it is fetched once for the whole site rather than inlined on 112 pages.
 */
import catalogue from '../data/catalogue.json';
import locations from '../data/locations.json';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A space is legal in `src` and fatal in `srcset` — the parser ends the URL at
// the first space and drops every candidate. See project_srcset_space_encoding.
const url = (s) => String(s ?? '').replace(/ /g, '%20');

const BY_SLUG = new Map(catalogue.map((p) => [p.slug, p]));

/** The product slug a header link points at, or null for anything else. */
function slugOf(href) {
  return String(href || '').match(/\/product\/([a-z0-9-]+)\/?(?:[?#]|$)/)?.[1] ?? null;
}

/**
 * The smallest rendition WordPress generated for a product photo.
 *
 * The menu shows the picture at 52px, and the catalogue's default `imgSrc` is
 * the 324px file. Serving that into a 52px box is 40KB per item for pixels
 * nobody sees, and there are eleven items. The 100x100 rendition is in the
 * product's own srcset, so it is read from there rather than constructed by
 * rewriting the filename — a constructed path is a guess, and a guess that
 * 404s shows a broken image in the navigation of every page.
 */
function smallest(product) {
  const candidates = String(product.imgSrcset || '').split(',')
    .map((part) => part.trim().split(/\s+/))
    .filter((p) => p.length === 2 && /^\d+w$/.test(p[1]))
    .map(([u, w]) => [u, parseInt(w, 10)])
    .sort((a, b) => a[1] - b[1]);
  return candidates[0]?.[0] ?? product.imgSrc ?? null;
}

/** A 52px product thumbnail, or null when the catalogue has no photo. */
export function thumbFor(href) {
  const slug = slugOf(href);
  if (!slug) return null;
  const p = BY_SLUG.get(slug);
  if (!p) return null;
  const src = smallest(p);
  if (!src) return null;
  return `<img class="fbj-nav-dd-thumb" src="${esc(url(src))}" alt="${esc(p.imgAlt || p.name)}"`
    + ' width="52" height="52" loading="lazy" decoding="async" />';
}

/* ── Thumbnails in the two product dropdowns ─────────────────────────────── */

/**
 * Swap each dropdown item's decorative glyph for the product's own photo.
 *
 * Scoped to links inside a `.fbj-nav-dropdown`, and only to the ones whose
 * href names a product we hold a row for. "View All Jerseys →" points at the
 * shop archive and keeps its arrow, which is correct: it is not a product.
 */
export function addNavThumbnails(html) {
  return html.replace(
    /(<a href="([^"]+)" class="fbj-nav-dd-link"[^>]*>)\s*<svg\b[\s\S]*?<\/svg>/g,
    (m, open, href) => {
      const thumb = thumbFor(href);
      return thumb ? `${open}\n              ${thumb}` : m;
    },
  );
}

/* ── Triggers a keyboard can open ────────────────────────────────────────── */

const CHEVRON = '<svg class="fbj-nav-arrow" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">'
  + '<path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * Give every dropdown a real toggle button beside its link.
 *
 * The captured trigger is an anchor carrying `aria-haspopup` and a chevron.
 * That is one control doing two jobs badly: pressing Enter navigates, so the
 * panel is unreachable without a mouse, and on a phone the first tap leaves
 * the page. Splitting them gives the link its normal behaviour and the panel
 * its own 44px button with `aria-expanded` and `aria-controls`.
 */
export function splitNavTriggers(html) {
  let n = 0;
  return html.replace(
    /<div class="fbj-nav-item">\s*<a href="([^"]+)" class="fbj-nav-link" aria-haspopup="true">\s*([^<]+?)\s*<svg class="fbj-nav-arrow"[\s\S]*?<\/svg>\s*<\/a>\s*<div class="fbj-nav-dropdown" role="menu">/g,
    (_m, href, label) => {
      const id = `fbj-dd-${(n += 1)}-${label.toLowerCase().replace(/[^a-z]+/g, '')}`;
      return `<div class="fbj-nav-item fbj-nav-item--dd" data-fbj-dd>
          <a href="${href}" class="fbj-nav-link">${label}</a>
          <button type="button" class="fbj-nav-toggle" aria-expanded="false" aria-controls="${id}" aria-label="Open the ${esc(label)} menu" data-fbj-dd-btn>${CHEVRON}</button>
          <div class="fbj-nav-dropdown" id="${id}" data-fbj-dd-panel>`;
    },
  );
}

/* ── Links the header no longer carries ──────────────────────────────────────
 *
 * The owner asked for About and Contact to come out of the main menu on
 * 2026-09-19: the bar had grown to seven items and the two pages a visitor
 * reaches least were taking the same weight as the six products.
 *
 * Same condition as the footer's city list. A page may leave the header only
 * if it is still linked somewhere else on every page, and both are: the
 * footer's Company column carries "About Us" and "Contact Us", and the bottom
 * bar carries a second pair. scripts/check-build.mjs asserts that on every
 * page rather than trusting this comment.
 *
 * Nothing that reaches the business goes with them. The phone number is in the
 * top bar, in the desktop row and in the drawer; the email is in the top bar;
 * "Get a Free Quote" is in both the desktop actions and the drawer. This is a
 * shorter menu, not fewer ways to get in touch.
 *
 * The removal is by href, and whether it matched is not assumed: assertGone
 * re-reads the finished header and throws if either path is still linked
 * there. A rewrite that silently matches nothing is the failure mode this
 * whole file is built to avoid, and it is the one a diff never shows.
 */
const DROP_FROM_HEADER = ['/about', '/contact'];

function dropNavItems(html) {
  let out = html;
  for (const href of DROP_FROM_HEADER) {
    const re = new RegExp(
      `\\s*<div class="fbj-nav-item">\\s*<a href="${href}\\/?" class="fbj-nav-link">[^<]*</a>\\s*</div>`,
      'g');
    out = out.replace(re, '');
  }
  return out;
}

function assertGone(html) {
  // The header region only: the footer links both pages, deliberately.
  const at = html.indexOf('class="fbj-hdr-wrap"');
  const end = html.indexOf('</header>', at);
  const header = at < 0 ? html : html.slice(at, end < 0 ? html.length : end);
  const left = DROP_FROM_HEADER.filter((h) => new RegExp(`href="${h}\\/?"`).test(header));
  if (left.length) {
    throw new Error(`nav: ${left.join(' and ')} ${left.length > 1 ? 'are' : 'is'} still linked from `
      + 'the header — the removal matched nothing, or the markup moved');
  }
  return html;
}

/* ── The Locations menu ──────────────────────────────────────────────────── */

const PIN = '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">'
  + '<path d="M7 1C4.8 1 3 2.8 3 5c0 3.2 4 8 4 8s4-4.8 4-8c0-2.2-1.8-4-4-4z" stroke="currentColor" stroke-width="1.3" fill="none"/>'
  + '<circle cx="7" cy="5" r="1.2" stroke="currentColor" stroke-width="1.2" fill="none"/></svg>';

const ARROW = '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">'
  + '<path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * The desktop Locations panel: every city in locations.json, in two columns,
 * with its county as a quiet second line.
 *
 * All twenty are listed rather than a shortlist. The list is the site's only
 * site-wide link into those pages now that the footer column is gone, and the
 * pages were reported "Discovered — currently not indexed" the last time they
 * depended on a handful of inbound links. A panel is a cheap place to keep
 * twenty links and an expensive place to lose them.
 */
function locationsPanel(id) {
  const links = locations.map((l) => `
            <a href="/${l.slug}/" class="fbj-nav-dd-link fbj-nav-dd-link--city">
              <span class="fbj-nav-dd-city">${esc(l.city)}</span>
              <span class="fbj-nav-dd-county">${esc(l.county)}</span>
            </a>`).join('');
  return `<div class="fbj-nav-dropdown fbj-nav-dropdown--wide" id="${id}" data-fbj-dd-panel>
            <div class="fbj-nav-dd-head">Basketball jerseys, city by city</div>
            <div class="fbj-nav-dd-cities">${links}
            </div>
            <div class="fbj-nav-dd-divider"></div>
            <a href="/locations/" class="fbj-nav-dd-link fbj-nav-dd-link--cta">
              ${ARROW}All twenty Florida cities we serve
            </a>
          </div>`;
}

const LOCATIONS_ITEM = `<div class="fbj-nav-item fbj-nav-item--dd" data-fbj-dd>
          <a href="/locations/" class="fbj-nav-link">Locations</a>
          <button type="button" class="fbj-nav-toggle" aria-expanded="false" aria-controls="fbj-dd-locations" aria-label="Open the Locations menu" data-fbj-dd-btn>${CHEVRON}</button>
          ${locationsPanel('fbj-dd-locations')}
        </div>

        `;

/** Put Locations in the desktop bar, between Shop All and How It Works. */
export function addLocationsItem(html) {
  if (html.includes('fbj-dd-locations')) return html;
  const anchor = '<div class="fbj-nav-item">\n          <a href="/get-a-quote" class="fbj-nav-link">How It Works</a>';
  const at = html.indexOf(anchor);
  if (at < 0) return html;                 // header changed shape: leave it alone
  return html.slice(0, at) + LOCATIONS_ITEM + html.slice(at);
}

/* ── The mobile drawer ───────────────────────────────────────────────────── */

/**
 * Rebuild the drawer as expandable sections.
 *
 * The captured drawer is a flat list of eight links: five of the eleven
 * products the desktop dropdowns carry, and no cities at all. A hover panel
 * has no meaning on a phone, so the same two groups become disclosure sections
 * — button, `aria-expanded`, panel — and Locations joins them. Every existing
 * link is kept; the sections are added around them.
 *
 * The section contents are generated from the SAME source as the desktop
 * panels, so the two copies of the navigation cannot drift apart.
 */
function mobileSection(id, label, icon, inner) {
  return `      <div class="fbj-mobsec" data-fbj-mobsec>
        <button type="button" class="fbj-mobsec-btn" aria-expanded="false" aria-controls="${id}" data-fbj-mobsec-btn>
          ${icon}
          <span>${esc(label)}</span>
          ${CHEVRON}
        </button>
        <div class="fbj-mobsec-panel" id="${id}" hidden>
${inner}
        </div>
      </div>
`;
}

/** The product links a desktop dropdown carries, read back out of the header. */
function dropdownLinks(html, label) {
  const at = html.indexOf(`>${label}</a>`);
  if (at < 0) return [];
  const panelAt = html.indexOf('<div class="fbj-nav-dropdown', at);
  if (panelAt < 0) return [];
  const end = html.indexOf('</div>\n        </div>', panelAt);
  const panel = html.slice(panelAt, end < 0 ? panelAt + 6000 : end);
  return [...panel.matchAll(/<a href="([^"]+)" class="fbj-nav-dd-link"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text);
}

function mobileProductLinks(links) {
  return links.map((l) => {
    const thumb = thumbFor(l.href);
    return `          <a href="${l.href}" class="fbj-mobsec-link">${thumb || PIN}<span>${esc(l.text)}</span></a>`;
  }).join('\n');
}

function mobileCityLinks() {
  return locations.map((l) => `          <a href="/${l.slug}/" class="fbj-mobsec-link fbj-mobsec-link--city">`
    + `<span class="fbj-mobsec-city">${esc(l.city)}</span>`
    + `<span class="fbj-mobsec-county">${esc(l.county)}</span></a>`).join('\n')
    + `\n          <a href="/locations/" class="fbj-mobsec-link fbj-mobsec-link--cta">${ARROW}<span>All twenty Florida cities we serve</span></a>`;
}

const SHIRT = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 2h8l2 3v9H2V5l2-3z" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/></svg>';
const PEOPLE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="5" r="2.5" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M3 14v-3a5 5 0 0110 0v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/></svg>';
const MAP = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5c-2.5 0-4.5 2-4.5 4.5 0 3.6 4.5 8.5 4.5 8.5s4.5-4.9 4.5-8.5c0-2.5-2-4.5-4.5-4.5z" stroke="currentColor" stroke-width="1.4" fill="none"/><circle cx="8" cy="6" r="1.6" stroke="currentColor" stroke-width="1.3" fill="none"/></svg>';

export function rebuildMobileMenu(html) {
  const open = '<div class="fbj-hdr-mobile-inner">';
  const at = html.indexOf(open);
  if (at < 0) return html;
  // The CTA anchor is the last thing in the drawer and holds no divs, so the
  // next close tag after it is the inner wrapper's own. Cutting TO it — not
  // past it — keeps that tag, and `fbj-hdr-mobile` still closes after.
  const end = html.indexOf('</div>', html.indexOf('fbj-hdr-mob-cta', at));
  if (end < 0) return html;

  const old = html.slice(at + open.length, end);
  // Everything the captured drawer already offered, kept verbatim: the CTA and
  // the two contact rows are real links with real destinations.
  const keep = (needle) => {
    const i = old.indexOf(needle);
    if (i < 0) return '';
    const s = old.lastIndexOf('<a ', i);
    const e = old.indexOf('</a>', i);
    return s < 0 || e < 0 ? '' : old.slice(s, e + 4);
  };
  // "Contact Us" is deliberately not carried over — see DROP_FROM_HEADER.
  const phone = keep('tel:+12134493746');
  const cta = keep('fbj-hdr-mob-cta');

  const jerseys = dropdownLinks(html, 'Jerseys');
  const uniforms = dropdownLinks(html, 'Uniforms');

  const inner = `
      <a href="/" class="fbj-hdr-mob-link">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 8L8 2l6 6v7H10v-4H6v4H2z" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/></svg>
        Home
      </a>
${mobileSection('fbj-mobsec-jerseys', 'Jerseys', SHIRT, mobileProductLinks(jerseys))}${mobileSection('fbj-mobsec-uniforms', 'Uniforms', PEOPLE, mobileProductLinks(uniforms))}${mobileSection('fbj-mobsec-locations', 'Locations', MAP, mobileCityLinks())}      <a href="/product/" class="fbj-hdr-mob-link">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="1.5" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M5 3V2h6v1M2 7h12" stroke="currentColor" stroke-width="1.3"/></svg>
        Shop All Products
      </a>
      <a href="/design-your-jersey/" class="fbj-hdr-mob-link">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 13h3L14 5l-3-3-8 8v3z" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/></svg>
        Design Your Jersey
      </a>

      <div class="fbj-hdr-mob-divider"></div>

      ${phone}

      ${cta}

    `;
  return html.slice(0, at + open.length) + inner + html.slice(end);
}

/* ── The whole header pass ───────────────────────────────────────────────── */

/*
 * `role="menu"` / `role="menuitem"`, dropped.
 *
 * Those roles describe an application menu — the kind that takes arrow keys
 * and swallows Tab — and a screen reader announces the items as menu commands
 * rather than as links. These panels are lists of links to pages, and that is
 * what they should be announced as. The disclosure pattern the toggle button
 * implements (`aria-expanded` + `aria-controls`) is the correct one for a
 * navigation dropdown, and it is what the markup now carries.
 */
const stripMenuRoles = (html) => html.replace(/\s+role="menu(?:item)?"/g, '');

export function enhanceHeader(html) {
  if (!html) return html;
  // stripMenuRoles runs LAST. splitNavTriggers matches the captured trigger
  // including its `role="menu"`, so stripping the roles first left every
  // dropdown without a toggle button and back on hover-only — which built,
  // deployed and looked fine. scripts/check-build.mjs now counts the toggles.
  return assertGone(stripMenuRoles(dropNavItems(rebuildMobileMenu(addLocationsItem(
    splitNavTriggers(addNavThumbnails(html)))))));
}
