// A photo grid of the jerseys we actually make, for the home page.
//
// The page had no product photography at all above the design tool (owner,
// 2026-09-24: "aik bh image show nahi ho rahi") — every section was type on a
// dark panel. This is the catalogue in pictures: twelve styles, each with its
// own photograph, its starting price and a link to its page. The photos and
// the prices come from the same two sources the product pages read, so the
// grid cannot drift from them.
import { photoFor } from './city-extras.js';
import { priceOf, money, MINIMUM_PIECES } from './prices.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Twelve, in the order a coach thinks about them: the full kit first, then the
// jersey styles, then the pieces that go with them.
const STYLES = [
  ['men-basketball-uniforms', 'Team uniforms', 'Jersey and shorts, one order'],
  ['mesh-basketball-jerseys', 'Mesh jerseys', 'Open weave for unconditioned gyms'],
  ['reversible-basketball-jerseys', 'Reversible jerseys', 'Two colors, one jersey'],
  ['youth-basketball-uniforms', 'Youth uniforms', 'Cut for younger players'],
  ['women-basketball-uniforms', 'Women’s uniforms', 'Women’s fit, same fabrics'],
  ['basketball-practice-jerseys', 'Practice jerseys', 'Daily training kit'],
  ['long-sleeve-basketball-jerseys', 'Long sleeve jerseys', 'Shooting and warm-up layer'],
  ['sublimated-basketball-jerseys', 'Sublimated jerseys', 'Full-color print, nothing to peel'],
  ['blank-basketball-jerseys', 'Blank jerseys', 'Decorate them yourself'],
  ['basketball-game-shorts', 'Game shorts', 'Matched to your jersey'],
  ['basketball-warm-up-jerseys', 'Warm-up jerseys', 'Pre-game and sideline'],
  ['camo-basketball-jerseys', 'Camo jerseys', 'For the one-off game'],
];

export function homeStyleGrid() {
  const cards = STYLES.map(([slug, name, line]) => {
    const photo = photoFor(slug);
    const price = priceOf(slug);
    if (!photo) return '';
    return `
      <a class="fbj-sg__card" href="/product/${slug}/">
        <span class="fbj-sg__img">
          <img src="${photo.src}"${photo.srcset ? ` srcset="${photo.srcset}"` : ''} sizes="(max-width: 700px) 45vw, 260px"
               width="416" height="416" alt="${esc(photo.alt || name)}" loading="lazy" decoding="async" />
        </span>
        <span class="fbj-sg__body">
          <span class="fbj-sg__name">${esc(name)}</span>
          <span class="fbj-sg__line">${esc(line)}</span>
          ${price ? `<span class="fbj-sg__price">from ${money(price)}</span>` : ''}
        </span>
      </a>`;
  }).join('');

  return `
<section class="fbj-sg" aria-labelledby="fbj-sg-title">
  <div class="fbj-sg__in">
    <div class="fbj-sg__head">
      <span class="fbj-sg__eyebrow">What we make</span>
      <h2 class="fbj-sg__h2" id="fbj-sg-title">Every Jersey <span>Florida Teams Order</span></h2>
      <p class="fbj-sg__sub">Photographed, priced and ready to customize — minimum ${MINIMUM_PIECES} pieces, free design, free shipping to every address in all 50 US states.</p>
    </div>
    <div class="fbj-sg__grid">${cards}</div>
    <a class="fbj-sg__all" href="/shop/">See all 42 products &rarr;</a>
  </div>
</section>`;
}
