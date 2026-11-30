import chrome from '../data/chrome.json';
import { rewrite, dropFontImports, trailingSlashLinks } from './site.js';
import { enhanceImages } from './images.js';
import { enhanceHeader } from './nav.js';
import { trustSeals } from './trust-seals.js';

// The header and footer each inlined a <style> block — 10,024 and 8,950 bytes —
// into all 76 pages. They now live in /assets/fbj-chrome.css, requested once and
// cached across the whole site, so they are removed from the markup here.
const CHROME_STYLE = /<style[^>]*>[\s\S]*?<\/style>/g;
const stripChromeStyles = (html) => (html ? html.replace(CHROME_STYLE, '') : html);

/*
 * The footer's "Cities We Serve" column: removed, 2026-09-19.
 *
 * It was added here because the twenty city pages were orphans — reachable
 * from the sitemap and from nowhere a reader walks — and one footer column
 * fixed that for all twenty at once. The owner has asked for the list to go:
 * a single column of twenty city names is the longest thing in the footer and
 * it reads as a directory dump rather than as navigation.
 *
 * Deleting it alone would put those pages straight back where they were, so it
 * does not ship alone. src/lib/nav.js puts a Locations menu in the header —
 * site-wide, on every page, carrying every city in locations.json — and the
 * home page block in city-links.js still lists all twenty. The inbound-link
 * floor in scripts/check-build.mjs is what proves the replacement is at least
 * as good as what it replaced.
 */

const COMPANY_COL = '<div class="fbj-ftr-col">\n        <div class="fbj-ftr-col-title">Company</div>';

/**
 * A link to the jersey designer, in the footer's Company column.
 *
 * Same reasoning as the cities column: a page nothing links to is reachable
 * only from the sitemap, which is not somewhere a reader walks.
 */
function addDesigner(html) {
  if (!html || html.includes('/design-your-jersey/')) return html;
  const anchor = '<a href="/how-it-works" class="fbj-ftr-col-link">How It Works</a>';
  const i = html.indexOf(anchor);
  if (i < 0) return html;
  return html.slice(0, i)
    + '<a href="/design-your-jersey/" class="fbj-ftr-col-link">Design Your Jersey</a>\n          '
    + html.slice(i);
}


/**
 * A link to our Trustpilot profile, in the footer's Company column, so a
 * customer who wants to leave a review can find where (owner, 30 Nov 2026).
 * A plain link: no rating or count is shown, because the profile is new.
 */
function addTrustpilot(html) {
  if (!html || html.includes('trustpilot.com/review/')) return html;
  const anchor = '<a href="/how-it-works" class="fbj-ftr-col-link">How It Works</a>';
  const i = html.indexOf(anchor);
  if (i < 0) return html;
  const at = i + anchor.length;
  return html.slice(0, at)
    + '\n          <a href="https://www.trustpilot.com/review/floridabasketballjerseys.com" class="fbj-ftr-col-link" target="_blank" rel="noopener">Review us on Trustpilot</a>'
    + html.slice(at);
}

/**
 * Remove the opening-hours line from the footer's contact column.
 *
 * "Mon - Fri: 9am - 6pm EST / Sat: 10am - 3pm EST" was the one claim in the
 * footer that commits the business to something it does not want to be held
 * to, and the site says what it actually promises -- a reply within one
 * business day -- in several better places.
 *
 * Matched on the text and cut back to its own wrapper, so it takes the clock
 * icon with it rather than leaving an icon next to nothing.
 */
function dropHours(html) {
  if (!html) return html;
  const at = html.indexOf('Mon &ndash; Fri') >= 0 ? html.indexOf('Mon &ndash; Fri') : html.indexOf('Mon – Fri');
  if (at < 0) return html;
  const start = html.lastIndexOf('<div class="fbj-ftr-contact-item">', at);
  if (start < 0) return html;

  // Depth-count to the wrapper's own closing tag: it holds an icon div and a
  // span, so a non-greedy match would stop inside it and orphan the rest.
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = tag.exec(html)) !== null) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(0, start) + html.slice(m.index + m[0].length);
  }
  return html;
}

/**
 * The footer's bottom bar carried four pills — Free Design, Free Florida
 * Shipping, SSL Secured, Florida Focused. From 2026-10-16 (owner) every page
 * carries the trust seals instead, and the same promise is not to be printed
 * twice, so the pill bar is replaced by the dark seals block in place.
 * Depth-counted to the wrapper's own closing tag, as dropHours() does.
 */
function sealsInFooter(html) {
  if (!html) return html;
  const start = html.indexOf('<div class="fbj-ftr-bottom-badges">');
  if (start < 0) return html;
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = tag.exec(html)) !== null) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(0, start) + trustSeals('dark') + html.slice(m.index + m[0].length);
  }
  return html;
}

const TAG_SPLIT = /(<[^>]+>)/;
const tokens = {
  header: chrome.header.split(TAG_SPLIT),
  footer: chrome.footer.split(TAG_SPLIT),
};

/**
 * Rebuild a chrome region for one page. The header and footer are byte-
 * identical across every page on this site, so `chromeDiff` is normally empty;
 * it is kept so a future page that does differ still reproduces exactly.
 */
/* The header pass runs BEFORE enhanceImages so the product thumbnails it adds
 * are offered as WebP and lazy-loaded like every other image on the site. */
const forRegion = (name) => (name === 'header' ? enhanceHeader : (x) => x);

export function region(name, page) {
  const diff = page.chromeDiff?.[name];
  const finish = (html) => trailingSlashLinks(enhanceImages(forRegion(name)(
    sealsInFooter(dropHours(addTrustpilot(addDesigner(stripChromeStyles(dropFontImports(rewrite(html))))))))));
  if (!diff) return finish(chrome[name]);
  const out = tokens[name].slice();
  for (const [i, tag] of Object.entries(diff)) out[i] = tag;
  return finish(out.join(''));
}
