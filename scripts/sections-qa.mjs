/*
 * The seven sections shipped on 2026-09-19, in a real browser.
 *
 *   npx astro build && node scripts/sections-qa.mjs
 *
 * check-build.mjs proves the markup is there. This proves it behaves: that the
 * tab set answers arrow keys, that the size-chart dialog traps focus and gives
 * it back, that the header dropdowns open from a button and close on Escape,
 * that the design tool prices the tier the product page promised, that a
 * related card adds ten pieces rather than one, and that nothing on any of
 * these pages is wider than the phone it is read on.
 *
 * Two traps this harness had to learn, both of which produce confident-looking
 * nonsense if you do not know about them:
 *
 *   • Elementor's sticky effect CLONES the whole header into a hidden spacer,
 *     so every header selector matches twice and a strict locator throws. The
 *     visible copy is the first one.
 *   • The tool's radios and checkboxes are visually hidden by design — the
 *     tile, the swatch and the chip are the control a person clicks — so
 *     Playwright's check() cannot hit them even with force. A synthetic
 *     el.click() toggles them and fires `change` exactly as the label does.
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4399;
const BASE = `http://127.0.0.1:${PORT}`;
/* ── Start the QA server, and prove it is OURS ───────────────────────────────
 *
 * This used to spawn and sleep 900ms. Two ways that went wrong, and both read
 * as a broken page rather than a broken harness:
 *
 *   • under load the sleep expired before the server bound, and the first
 *     navigation died on ERR_CONNECTION_REFUSED;
 *   • a crashed earlier run leaves a server listening on 4399, the new spawn
 *     fails to bind, and the harness then tests whatever that stale process is
 *     serving — an older dist/, or nothing once it exits mid-run. That is how
 *     one flake cascades into a run of them.
 *
 * So: refuse to start if the port is already taken, then poll until the child
 * we spawned answers, and fail loudly if it exits instead.
 */
for (let i = 0; ; i++) {
  let taken = true;
  try { await fetch(`${BASE}/`); } catch { taken = false; }
  if (!taken) break;
  // A previous run's kill() is asynchronous, so back-to-back runs find the port
  // still held for a moment. Give it a few seconds before calling it a squatter.
  if (i >= 30) {
    console.error(`something is still listening on ${BASE} — kill it first `
      + '(pkill -f scripts/serve.mjs); this harness must test the server it starts');
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 100));
}

const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});
for (let i = 0; ; i++) {
  if (server.exitCode !== null) {
    console.error(`scripts/serve.mjs exited with ${server.exitCode} before answering`);
    process.exit(1);
  }
  try { await fetch(`${BASE}/`); break; } catch { /* not up yet */ }
  if (i >= 150) { console.error(`${BASE} never answered`); server.kill(); process.exit(1); }
  await new Promise((r) => setTimeout(r, 100));
}
// A crash below must not leave the port held for the next run.
for (const ev of ['uncaughtException', 'unhandledRejection']) {
  process.on(ev, (e) => { server.kill(); console.error(e); process.exit(1); });
}

const results = [];
const ok = (n, c, extra = '') => results.push([c ? 'PASS' : 'FAIL', n, extra]);

const browser = await chromium.launch();
/* The tool's radios and checkboxes are visually hidden by design — the tile,
   the swatch and the chip are the visible control. A synthetic click on the
   input toggles it and fires `change` exactly as clicking the label does. */
const pick = (page, sel) => page.$eval(sel, (el) => el.click());
const PRODUCT = '/product/sublimated-basketball-jerseys/';

async function widths(label, path) {
  for (const w of [360, 390, 430, 768, 1024, 1201, 1280, 1366, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(BASE + path, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(700);
    const scroll = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`${label} @${w} no horizontal page scroll`, scroll <= 1, `overflow ${scroll}px`);
    // Anything wider than the viewport that is not inside a scroll wrapper.
    const wide = await page.evaluate(() => {
      const bad = [];
      const vw = document.documentElement.clientWidth;
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width <= vw + 1) continue;
        let p = el.parentElement, scroller = false;
        while (p && p !== document.body) {
          const cs = getComputedStyle(p);
          if (/auto|scroll|hidden|clip/.test(cs.overflowX)) { scroller = true; break; }
          p = p.parentElement;
        }
        if (!scroller && getComputedStyle(el).position !== 'fixed') {
          bad.push(el.tagName + '.' + (el.className || '').toString().slice(0, 50) + ' ' + Math.round(r.width));
        }
      }
      return bad.slice(0, 4);
    });
    ok(`${label} @${w} nothing wider than the viewport outside a scroller`, wide.length === 0, wide.join(' | '));
    if (w === 390 || w === 1440) ok(`${label} @${w} clean console`, errs.length === 0, errs.slice(0, 2).join(' | '));
    await page.close();
  }
}

await widths('home', '/');
await widths('product', PRODUCT);
await widths('design', '/design-your-jersey/');
await widths('cart', '/cart/');
await widths('checkout', '/checkout/');

/* ── the tab set ── */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + PRODUCT, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(700);
  const tabs = page.locator('[data-fbj-tabs] [role="tab"]');
  ok('tabs: three tabs', (await tabs.count()) === 3);
  ok('tabs: one panel visible at rest',
    (await page.locator('[data-fbj-tabs] [role="tabpanel"]:not([hidden])').count()) === 1);
  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  ok('tabs: arrow key moves selection',
    await page.locator('#fbj-tabbtn-1').evaluate((e) => e.getAttribute('aria-selected') === 'true'
      && document.activeElement === e));
  await page.keyboard.press('End');
  ok('tabs: End reaches the last tab',
    await page.locator('#fbj-tabbtn-2').evaluate((e) => e.getAttribute('aria-selected') === 'true'));
  ok('tabs: the FAQ panel is the one showing',
    await page.locator('#tab-faqs_tab').evaluate((e) => !e.hidden));
  ok('tabs: a visible focus ring',
    await page.locator('#fbj-tabbtn-2').evaluate((e) => {
      e.focus();
      const cs = getComputedStyle(e, null);
      return cs.outlineStyle !== 'none' || cs.boxShadow !== 'none';
    }));
  const measure = await page.locator('#tab-description_tab .fbj-tabs__measure p').first()
    .evaluate((e) => e.getBoundingClientRect().width).catch(() => 0);
  await page.locator('#fbj-tabbtn-0').click({ force: true });
  const proseW = await page.locator('#tab-description_tab .fbj-tabs__measure p').first()
    .evaluate((e) => e.getBoundingClientRect().width);
  ok('tabs: prose measure is bounded', proseW > 200 && proseW < 760, `${Math.round(proseW)}px`);
  await page.close();
}

/* ── the size-chart dialog ── */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + PRODUCT, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(700);
  const trigger = page.locator('[data-fbj-sizechart]').first();
  await trigger.click({ force: true });
  ok('size chart: dialog opens',
    await page.locator('[data-fbj-sizechart-modal]').evaluate((e) => !e.hidden));
  ok('size chart: the table moved into it',
    (await page.locator('.fbj-sc__body .fbj-psg-table').count()) > 0);
  ok('size chart: only one copy of each table id',
    await page.evaluate(() => document.querySelectorAll('#fbj-psg-adult').length === 1));
  ok('size chart: background scroll is locked',
    await page.evaluate(() => document.body.style.overflow === 'hidden'));
  ok('size chart: the WhatsApp launcher is out of the way',
    await page.evaluate(() => {
      const b = document.querySelector('.zee-wa-btn');
      return !b || getComputedStyle(b).display === 'none';
    }));
  ok('size chart: focus is inside the dialog',
    await page.evaluate(() => !!document.activeElement.closest('.fbj-sc__dialog')));
  // its own tabs still switch
  const youth = page.locator('.fbj-sc__body .fbj-psg-tab').nth(1);
  if (await youth.count()) {
    await youth.click({ force: true });
    ok('size chart: its tabs still switch the tables',
      await page.evaluate(() => document.getElementById('fbj-psg-youth').style.display !== 'none'));
  }
  await page.keyboard.press('Escape');
  ok('size chart: Escape closes it',
    await page.locator('[data-fbj-sizechart-modal]').evaluate((e) => e.hidden));
  ok('size chart: focus returns to the trigger',
    await page.evaluate(() => document.activeElement.hasAttribute('data-fbj-sizechart')));
  ok('size chart: the section went back to the page',
    await page.evaluate(() => {
      const s = document.querySelector('.fbj-psg-wrap');
      return !!s && !s.closest('.fbj-sc');
    }));
  ok('size chart: scroll is unlocked again',
    await page.evaluate(() => document.body.style.overflow === ''));
  ok('size chart: the WhatsApp launcher comes back',
    await page.evaluate(() => {
      const b = document.querySelector('.zee-wa-btn');
      return !b || getComputedStyle(b).display !== 'none';
    }));
  await page.close();
}

/* ── the header dropdowns ── */
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(700);
  // Elementor's sticky effect clones the whole header into a hidden spacer, so
  // every header selector matches twice. The visible one is the first.
  const hdr = page.locator('.fbj-hdr-wrap').first();
  const btn = hdr.locator('[data-fbj-dd-btn]').first();
  await btn.click({ force: true });
  await page.waitForTimeout(400);           // the panel fades in
  ok('nav: click opens the Jerseys panel',
    await btn.evaluate((e) => e.getAttribute('aria-expanded') === 'true'));
  ok('nav: the panel is really visible',
    await hdr.locator('#fbj-dd-1-jerseys').evaluate((e) => getComputedStyle(e).opacity === '1'));
  ok('nav: it shows product thumbnails',
    (await hdr.locator('#fbj-dd-1-jerseys img.fbj-nav-dd-thumb').count()) === 5);
  ok('nav: thumbnails are 52px and loaded',
    await hdr.locator('#fbj-dd-1-jerseys img.fbj-nav-dd-thumb').first()
      .evaluate((e) => e.naturalWidth > 0 && Math.round(e.getBoundingClientRect().width) === 52));
  await page.keyboard.press('Escape');
  ok('nav: Escape closes and returns focus',
    await btn.evaluate((e) => e.getAttribute('aria-expanded') === 'false' && document.activeElement === e));

  const loc = hdr.locator('[aria-controls="fbj-dd-locations"]');
  await loc.click({ force: true });
  await page.waitForTimeout(400);
  ok('nav: the Locations panel lists twenty cities',
    (await hdr.locator('#fbj-dd-locations .fbj-nav-dd-link--city').count()) === 20);
  const box = await hdr.locator('#fbj-dd-locations').boundingBox();
  ok('nav: the Locations panel is fully on screen',
    box && box.x >= 0 && box.x + box.width <= 1440, JSON.stringify(box));
  await page.close();
}

/* ── the mobile drawer ── */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(700);
  const mhdr = page.locator('.fbj-hdr-wrap').first();
  await mhdr.locator('#fbj-burger').click({ force: true });
  await page.waitForTimeout(500);           // the drawer's max-height transition
  ok('drawer: opens', await mhdr.locator('#fbj-mobile-menu').evaluate((e) => e.classList.contains('fbj-open')));
  const sec = mhdr.locator('[data-fbj-mobsec-btn]');
  ok('drawer: three expandable sections', (await sec.count()) === 3);
  ok('drawer: panels start closed and out of the tab order',
    await mhdr.locator('#fbj-mobsec-jerseys').evaluate((e) => e.hidden));
  await sec.nth(2).click({ force: true });
  await page.waitForTimeout(250);
  ok('drawer: Locations expands',
    await mhdr.locator('#fbj-mobsec-locations').evaluate((e) => !e.hidden)
    && await sec.nth(2).evaluate((e) => e.getAttribute('aria-expanded') === 'true'));
  const drawerScroll = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok('drawer: no horizontal scroll with a section open', drawerScroll <= 1, `${drawerScroll}px`);
  await page.close();
}

/* ── the design tool ── */
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(BASE + '/design-your-jersey/', { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(900);
  const tiles = page.locator('.fbj-dt__tile');
  ok('design tool: fourteen picker tiles', (await tiles.count()) === 14);
  ok('design tool: every tile photo actually loaded',
    await page.evaluate(() => [...document.querySelectorAll('.fbj-dt__tile-img img')]
      .every((i) => i.complete && i.naturalWidth > 0)));
  ok('design tool: the word configurator is absent',
    !(await page.content()).match(/configurator/i));
  await pick(page, '[name="product"][value="sublimated-basketball-jerseys"]');
  await page.waitForTimeout(150);
  const bar = await page.locator('[data-fbj-dt-bar]').textContent();
  ok('design tool: the summary names the pick', /Sublimated/.test(bar), bar);
  const est1 = await page.locator('[data-fbj-dt-est] strong').textContent();
  ok('design tool: estimate at 12 applies the 5% tier', est1 === '$364.68', est1);
  await pick(page, '[name="qty_pick"][value="24"]');
  await page.waitForTimeout(120);
  const est2 = await page.locator('[data-fbj-dt-est] strong').textContent();
  ok('design tool: estimate at 24 applies the 10% tier', est2 === '$690.96', est2);
  const cartHref = await page.locator('[data-fbj-dt-cart]').getAttribute('href');
  ok('design tool: the cart link asks for the chosen quantity',
    /add-to-cart=\d+&quantity=24/.test(cartHref), cartHref);
  // swap garment: the <picture> source must move with the <img>
  await pick(page, '[name="product"][value="reversible-basketball-uniforms"]');
  await page.waitForTimeout(200);
  ok('design tool: the summary photo and its WebP source both move',
    await page.evaluate(() => {
      const img = document.querySelector('[data-fbj-dt-photo]');
      const src = img.parentNode.querySelector('source');
      return /Reversible/i.test(img.getAttribute('src'))
        && (!src || /Reversible/i.test(src.getAttribute('srcset')));
    }));
  const shown = await page.evaluate(() => {
    const img = document.querySelector('[data-fbj-dt-photo]');
    return img.currentSrc || img.src;
  });
  ok('design tool: the rendered photo is the new product', /Reversible/i.test(shown), shown);
  const est3 = await page.locator('[data-fbj-dt-est] strong').textContent();
  // 93.99 at the 10% tier rounds on whole cents: round(9399 x 0.9) = 8459.
  ok('design tool: reversible set prices at its own rate', est3 === '$2030.16', est3);
  // colors cap at three
  for (const c of ['Navy', 'Black', 'Red', 'Gold']) {
    await pick(page, `[name="colors"][value="${c}"]`).catch(() => {});
  }
  await page.waitForTimeout(120);
  ok('design tool: at most three colors',
    (await page.locator('[name="colors"]:checked').count()) === 3);
  // validation
  await page.$eval('[data-fbj-dt-send]', (el) => el.click());
  await page.waitForTimeout(250);
  ok('design tool: an incomplete form is refused with a reason',
    await page.locator('[data-fbj-dt-error]').evaluate((e) => !e.hidden && e.textContent.length > 10));
  await page.close();
}

/* ── related products + the city block ── */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + PRODUCT, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(900);
  ok('related: four cards', (await page.locator('.fbj-rp__card').count()) === 4);
  ok('related: every image has explicit dimensions and lazy loading',
    await page.evaluate(() => [...document.querySelectorAll('.fbj-rp__media img')]
      .every((i) => i.getAttribute('width') && i.getAttribute('height') && i.getAttribute('loading') === 'lazy')));
  await page.$eval('.fbj-rp__add', (el) => el.click());
  await page.waitForTimeout(250);
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('fbj_cart') || '[]'));
  ok('related: adding from a card adds ten, not one',
    cart.length === 1 && cart[0].qty === 10, JSON.stringify(cart));
  ok('related: it stays on the page and offers the cart',
    (await page.locator('.fbj-rp__body .added_to_cart').count()) === 1);

  const anchors = await page.evaluate(() => [...document.querySelectorAll('.fbj-citylinks--product .fbj-citylinks-link')]
    .map((a) => a.textContent.replace(/\s+/g, ' ').trim()));
  const words = anchors.map((t) => t.split(' ').length);
  ok('city block: anchors are 3-8 words',
    words.every((n) => n >= 3 && n <= 8), `${Math.min(...words)}-${Math.max(...words)}`);
  ok('city block: six cities', anchors.length === 6);
  await page.close();
}

await browser.close();
server.kill();

const fails = results.filter((r) => r[0] === 'FAIL');
for (const [s, n, x] of results) console.log(`${s}  ${n}${x ? '  — ' + x : ''}`);
console.log(fails.length ? `\n${fails.length} FAILURE(S)` : `\nall ${results.length} checks pass`);
process.exit(fails.length ? 1 : 0);
