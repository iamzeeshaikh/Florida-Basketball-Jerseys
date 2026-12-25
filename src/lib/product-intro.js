// Heading, opening paragraph and extra FAQs for the product pages listed in
// src/data/product-intro.json.
//
// Runs on the FINISHED html, after the hero, the Quick Answers and the related
// grid have been built from the product's catalogue name. Only what a reader
// sees changes: the cart, the Product markup and the merchant feed keep using
// the catalogue name and description.

import intro from '../data/product-intro.json';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function swap(html, re, to, slug, what) {
  if (!re.test(html)) throw new Error(`productIntro: ${slug} — ${what} not found`);
  return html.replace(re, to);
}

export function applyProductIntro(html, slug) {
  const c = slug && intro[slug];
  if (!c) return html;
  let out = swap(html, /(<h1 class="fbj-buy__title">)[\s\S]*?(<\/h1>)/,
    (_, a, b) => `${a}${esc(c.h1)}${b}`, slug, 'heading');
  out = swap(out, /(<div class="fbj-buy__desc-text">)/,
    (_, a) => `${a}<p>${esc(c.lead)}</p>\n            `, slug, 'description');
  // extractFaqs reads this panel, so the FAQPage markup picks these up too.
  const extra = c.faqs.map(({ q, a }) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>\n`).join('');
  return swap(out, /(id="tab-faqs_tab"[\s\S]*?<div class="fbj-tabs__measure">\s*)/,
    (_, a) => a + extra, slug, 'FAQ panel');
}
