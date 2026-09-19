import chrome from '../data/chrome.json';
import locations from '../data/locations.json';
import { rewrite, dropFontImports, trailingSlashLinks } from './site.js';
import { enhanceImages } from './images.js';

// The header and footer each inlined a <style> block — 10,024 and 8,950 bytes —
// into all 76 pages. They now live in /assets/fbj-chrome.css, requested once and
// cached across the whole site, so they are removed from the markup here.
const CHROME_STYLE = /<style[^>]*>[\s\S]*?<\/style>/g;
const stripChromeStyles = (html) => (html ? html.replace(CHROME_STYLE, '') : html);

/**
 * A "Cities We Serve" column in the footer.
 *
 * The city pages exist and link to each other, but nothing on the rest of the
 * site linked to any of them — which makes them orphans: reachable from the
 * sitemap and from nowhere a reader or a crawler would actually walk. One
 * footer column fixes that for all twenty at once.
 *
 * Injected here rather than edited into chrome.json, which is the captured
 * WordPress footer and is better left as the migration artifact. This way the
 * list also stays generated from locations.json, so adding a city adds its
 * link without anyone remembering to.
 *
 * It listed the first EIGHT cities, which left the other twelve with between
 * three and six inbound links each on a 110-page site while those eight had
 * 110. Search Console reported all twenty as "Discovered — currently not
 * indexed". The column now carries every city in locations.json: a footer link
 * is the cheapest inbound link there is, and the cost of twelve more is a
 * slightly taller column.
 */
function citiesColumn() {
  const links = locations
    .map((l) => `<a href="/${l.slug}/" class="fbj-ftr-col-link">${l.city} Basketball Jerseys</a>`)
    .join('\n          ');
  return `<div class="fbj-ftr-col fbj-ftr-col--cities">
        <div class="fbj-ftr-col-title">Cities We Serve</div>
        <div class="fbj-ftr-col-links fbj-ftr-col-links--cities">
          ${links}
          <a href="/locations/" class="fbj-ftr-col-link">All Florida cities</a>
        </div>
      </div>`;
}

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

function addCities(html) {
  if (!html || html.includes('Cities We Serve')) return html;
  const i = html.indexOf(COMPANY_COL);
  if (i < 0) return html;                      // footer changed shape: leave it alone
  return html.slice(0, i) + citiesColumn() + '\n      ' + html.slice(i);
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
export function region(name, page) {
  const diff = page.chromeDiff?.[name];
  if (!diff) return trailingSlashLinks(enhanceImages(dropHours(addDesigner(addCities(stripChromeStyles(dropFontImports(rewrite(chrome[name]))))))));
  const out = tokens[name].slice();
  for (const [i, tag] of Object.entries(diff)) out[i] = tag;
  return trailingSlashLinks(enhanceImages(dropHours(addDesigner(addCities(stripChromeStyles(dropFontImports(rewrite(out.join('')))))))));
}
