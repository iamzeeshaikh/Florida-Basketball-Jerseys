// What a city page gains beyond its own research (2026-09-24, owner): the
// photographs of the jerseys it recommends, and four more questions.
//
// The same two rules the baseball site's location pages follow:
//
//   1. **The photographs are the ones the page already argues for.** Each city
//      names four products in its "what teams order most" block with a reason
//      for each; the photo and the price come from that product, so a picture
//      always belongs to the sentence beside it. Nothing decorative is added.
//   2. **The new questions come from the city's own record** — its county, its
//      climate paragraph, its top pick, the schools it names — and any topic
//      the city already answers is dropped, so nothing is asked twice and two
//      neighbouring cities do not end up with the same list.
import pages from '../data/pages.json';
import { priceOf, money, MINIMUM_PIECES } from './prices.js';

const strip = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/* --------------------------------------------------------------- photos */

const GALLERY = new Map();

/** The first gallery photo of a product, with the size list it shipped. */
export function photoFor(slug) {
  if (GALLERY.has(slug)) return GALLERY.get(slug);
  const page = pages[`product__${slug}`];
  let out = null;
  if (page?.content) {
    const img = /<img[^>]*class="wp-post-image"[^>]*>/.exec(page.content)?.[0];
    if (img) {
      const src = /\bsrc="([^"]+)"/.exec(img)?.[1];
      const srcset = /\bsrcset="([^"]+)"/.exec(img)?.[1];
      const alt = /\balt="([^"]*)"/.exec(img)?.[1];
      if (src) out = { src, srcset: srcset || null, alt: alt || '' };
    }
  }
  GALLERY.set(slug, out);
  return out;
}

export function picksWithPhotos(block) {
  return (block.picks || []).map((p) => {
    const photo = photoFor(p.slug);
    const price = priceOf(p.slug);
    return {
      ...p,
      href: `/product/${p.slug}/`,
      price: price ? money(price) : null,
      img: photo?.src ?? null,
      srcset: photo?.srcset ?? null,
      alt: photo?.alt || p.name,
    };
  });
}

/* ------------------------------------------------------------ the questions */

const pick3 = (n, arr) => arr[n % arr.length];

/** A sentence this city already makes about its own conditions. */
function climateLine(loc) {
  const pool = [];
  for (const key of loc.sections || []) {
    const b = (loc.blocks || {})[key] || {};
    if (Array.isArray(b.prose)) pool.push(...b.prose.map(strip));
    if (Array.isArray(b.cards)) pool.push(...b.cards.map((c) => strip(c.p ?? c.body)));
  }
  const hit = pool.find((p) => /humid|heat|air condition|outdoor|coastal|sun|storm|gym/i.test(p) && p.length > 70);
  if (!hit) return null;
  const first = hit.split(/(?<=[.!?])\s+/)[0];
  return first.length > 210 ? `${first.slice(0, 207)}…` : first;
}

export function extraFaqs(loc) {
  const city = loc.city;
  const n = hash(loc.slug);
  const picksBlock = (loc.blocks || {})[(loc.sections || []).find((k) => (loc.blocks || {})[k]?.picks)] || {};
  const picks = picksBlock.picks || [];
  const top = picks[0];
  const topPrice = top ? priceOf(top.slug) : null;
  const climate = climateLine(loc);
  const near = (loc.nearby || []).map((s) => s.replace('basketball-jerseys-', '').replace(/-fl$/, '').replace(/-/g, ' '))
    .map((s) => s.replace(/\b\w/g, (c) => c.toUpperCase())).slice(0, 2);
  const pool = [];

  if (top && topPrice) {
    pool.push({ w: 10, q: `How much do custom basketball jerseys cost in ${city}?`,
      a: pick3(n, [
        `${esc(top.name)} start at ${money(topPrice)} a piece at the ${MINIMUM_PIECES}-piece minimum, and the team discount begins at 12.`,
        `From ${money(topPrice)} each for ${esc(top.name.toLowerCase())} at the ${MINIMUM_PIECES}-piece minimum, with the discount starting at 12 pieces.`,
        `The ${esc(top.name.toLowerCase())} most ${city} teams order are ${money(topPrice)} at the ${MINIMUM_PIECES}-piece minimum; 12 pieces takes the first discount.`,
      ]) + ` Design and the proof are free, and shipping to ${city} costs nothing — the number you are quoted is the number you pay.` });
  }

  pool.push({ w: 9, q: `How long does an order take to reach ${city}?`,
    a: pick3(n, [
      `Two to three weeks from the day you approve the proof, and the proof itself usually takes a day or two.`,
      `Budget two to three weeks of production after proof approval, plus a day or two for the proof round.`,
      `Production runs two to three weeks once the proof is signed off; the proof normally comes back the next working day.`,
    ]) + ` Shipping to ${city} is free and does not add to that window. If a season opener or a tournament fixes your date, say so on the form and we will tell you plainly whether it can be met. We do take rush orders as well — give us the date and we will confirm what is possible before you order.` });

  if (climate) {
    pool.push({ w: 10, q: `Which fabric holds up best in ${city}?`,
      a: `${climate} ${pick3(n, [
        'That is the reason fabric is the first question we ask and color is the second.',
        'Which is why the weave matters more here than the color palette does.',
        'So the cloth, not the design, is the decision worth spending time on.',
      ])} An open-weave mesh moves the most air and dries fastest between games, a mid-weight knit holds its shape better across a long season, and a reversible is two jerseys in one for programs that practise as often as they play.` });
  }

  pool.push({ w: 7, q: `Do you work with ${loc.county} schools and clubs?`,
    a: `Yes — school programs, travel clubs, church and rec leagues across ${loc.county} order on the same terms: ${MINIMUM_PIECES} pieces minimum, free design, free shipping, and an invoice that can be made out to a school or a booster club where a purchase order is needed. Send the PO requirements with your roster and we will work to them rather than around them.` });

  pool.push({ w: 6, q: `Can we mix sizes across a ${city} roster?`,
    a: pick3(n, [
      `Yes. Youth and adult sizes count together toward the ${MINIMUM_PIECES}-piece minimum, at the same price per piece.`,
      `Yes — a roster that spans youth and adult sizes is normal, and every piece counts toward the same minimum and the same price.`,
      `Yes: sizes are mixed freely inside one order, and the ${MINIMUM_PIECES}-piece minimum counts the order rather than each size.`,
    ]) + ` Send the roster with a size beside each name; where a player is between sizes we will say which way to go rather than guess.`
      + (near.length ? ` ${near.join(' and ')} teams order on the same terms.` : '') });

  pool.push({ w: 5, q: `Can we reorder mid-season for ${city} players who join late?`,
    a: `Yes, and it matches: the approved artwork, the exact colors and the size run stay on file, so a late addition comes off the same file as the original run rather than being rebuilt from a photograph. The ${MINIMUM_PIECES}-piece minimum applies to a reorder as it does to a first order, which is why most ${city} programs add two or three spares in common sizes to the first run.` });

  pool.push({ w: 4, q: `What do you need from us to start?`,
    a: `Your colors, the number of pieces, and a rough date. Artwork helps but is not required — a photograph of last season's jersey, a school crest or a description is enough for a designer to draw the first proof, and revisions are free until it is right.` });

  // Nothing the city already answers is asked twice.
  const asked = (loc.faqs || []).map((f) => String(f.q).toLowerCase());
  const TOPICS = [
    [/cost|how much/, /cost|how much|price|budget/],
    [/how long|reach/, /how long|turnaround|lead time|when|deadline|rush/],
    [/fabric|holds up/, /fabric|mesh|material|humidity|heat|weave/],
    [/schools and clubs|county/, /school|district|club|league|booster|purchase order/],
    [/mix sizes/, /size|sizes|sizing|roster/],
    [/reorder/, /reorder|replace|late|add/],
    [/to start/, /start|need from us|artwork|design|logo|proof/],
  ];
  const clashes = (q) => TOPICS.some(([mine, theirs]) => mine.test(q.toLowerCase()) && asked.some((a) => theirs.test(a)));

  const ranked = pool.sort((a, b) => b.w - a.w);
  const fresh = ranked.filter((x) => !clashes(x.q));
  const chosen = [];
  const take = (arr) => { for (const x of arr) if (chosen.length < 4 && !chosen.includes(x)) chosen.push(x); };
  take(fresh.slice(n % Math.max(1, fresh.length)));
  take(fresh);
  take(ranked);
  return chosen.slice(0, 4).map(({ q, a }) => ({ q, a }));
}
