/*
 * The whole order flow in a real browser: product page -> add to cart -> cart
 * -> checkout -> /order-confirmed/, at 390px and at 1440px, against dist/
 * served by scripts/serve.mjs with the api/ handlers wired to an SMTP sink.
 *
 *   npx astro build && node scripts/checkout-e2e.mjs
 *
 * It asserts the things a unit test cannot see: that the cart charges the tier
 * the product page promised, that no visible input is under 16px (iOS zooms
 * the viewport and the page then scrolls sideways), that the floating WhatsApp
 * button does not sit on top of Place Order, that no page scrolls
 * horizontally, and that the console stays clean from first paint to
 * confirmation.
 */
import net from 'node:net';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const OUT = process.env.OUT_DIR || 'scratch';
const mails = [];
const sink = net.createServer((sock) => {
  let buf = '', inData = false, msg = '';
  sock.write('220 sink ESMTP\r\n');
  sock.on('data', (c) => {
    buf += c.toString(); let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) { if (line === '.') { inData = false; mails.push(msg); msg = ''; sock.write('250 Ok\r\n'); } else msg += line + '\n'; continue; }
      const cmd = line.split(' ')[0].toUpperCase();
      if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250-sink\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (cmd === 'DATA') { inData = true; sock.write('354 go\r\n'); }
      else if (cmd === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
      else sock.write('250 Ok\r\n');
    }
  });
});
await new Promise((r) => sink.listen(0, '127.0.0.1', r));

const PORT = 4399;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), SMTP_HOST: '127.0.0.1', SMTP_PORT: String(sink.address().port),
         SMTP_SECURE: 'false', SMTP_USER: 'u', SMTP_PASS: 'p',
         MAIL_FROM_NAME: 'Florida Basketball Jerseys', MAIL_FROM_EMAIL: 'info@floridabasketballjerseys.com',
         ORDER_TO: 'dev@example.com,owner@example.com', QUOTE_TO: 'dev@example.com', CONTACT_TO: 'dev@example.com' },
  stdio: 'inherit',
});
await new Promise((r) => setTimeout(r, 1200));

let fail = 0;
const check = (n, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (c ? '' : '  <- ' + JSON.stringify(x))); if (!c) fail++; };
const BASE = `http://127.0.0.1:${PORT}`;
const browser = await chromium.launch();

for (const [label, width, height] of [['mobile-390', 390, 844], ['desktop-1440', 1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const noScroll = async (where) => {
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    check(`${label} ${where} — no horizontal page scroll`, r[0] <= r[1] + 1, r);
  };

  // 1. product page
  await page.goto(`${BASE}/product/blue-basketball-jersey/`, { waitUntil: 'networkidle' });
  await noScroll('/product/blue-basketball-jersey/');
  check(`${label} product page states 1–2 weeks`,
    (await page.locator('.fbj-buy__facts').innerText()).includes('1–2 weeks'));
  check(`${label} product page has no card logos`,
    (await page.locator('.fbj-buy__trust').innerHTML()).match(/payments\.png|payment-image|secure-icons/) === null);
  check(`${label} product page keeps the DMCA badge`,
    (await page.locator('.fbj-buy__trust img').count()) === 1
    && /dmca/i.test(await page.locator('.fbj-buy__trust img').first().getAttribute('src')));

  // 2. set a quantity that lands in a discount tier, then add to cart
  await page.fill('.fbj-qty__input', '48');
  await page.dispatchEvent('.fbj-qty__input', 'input');
  await page.click('[data-fbj-add]');
  await page.waitForURL('**/cart/', { timeout: 15000 });
  await page.waitForSelector('.wc-block-cart-items__row', { timeout: 15000 });
  await noScroll('/cart/');
  const cartTotal = await page.locator('.wc-block-components-totals-footer-item .wc-block-components-formatted-money-amount').innerText();
  check(`${label} cart charges the 15% tier (48 × $27.19)`, cartTotal.trim() === '$1,305.12' || cartTotal.trim() === '$1305.12', cartTotal);
  check(`${label} cart announces its contents`,
    (await page.locator('[data-fbj-live]').innerText()).includes('48 pieces'));

  // 3. checkout
  await page.goto(`${BASE}/checkout/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-fbj-payment]', { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await noScroll('/checkout/');
  check(`${label} checkout offers exactly two payment methods`,
    (await page.locator('[data-fbj-payment]').count()) === 2);
  check(`${label} checkout has no card field`,
    (await page.content()).match(/card[-_ ]?number|\bcvv\b|autocomplete="[^"]*cc-/i) === null);
  const countries = await page.locator('#shipping-country option').count();
  check(`${label} country list is the United States only`, countries === 1, countries);
  const fontSizes = await page.$$eval('.wc-block-checkout input, .wc-block-checkout select, .wc-block-checkout textarea',
    (els) => els.filter((e) => e.type !== 'hidden' && e.type !== 'radio' && e.type !== 'checkbox' && e.offsetParent !== null)
      .map((e) => parseFloat(getComputedStyle(e).fontSize)));
  check(`${label} every visible input is >= 16px (iOS will not zoom)`,
    fontSizes.length > 0 && fontSizes.every((f) => f >= 16), fontSizes.filter((f) => f < 16));

  if (label.startsWith('mobile')) {
    const place = await page.locator('.wc-block-components-checkout-place-order-button').boundingBox();
    const wa = await page.locator('.zee-wa-btn').boundingBox();
    const overlap = !(wa.x + wa.width <= place.x || place.x + place.width <= wa.x
                   || wa.y + wa.height <= place.y || place.y + place.height <= wa.y);
    check(`${label} the WhatsApp button does not cover Place Order`, !overlap, { place, wa });
  }

  await page.screenshot({ path: `${OUT}/checkout-${label}.png`, fullPage: false });

  // 4. refuse to submit an incomplete order
  await page.click('.wc-block-components-checkout-place-order-button');
  await page.waitForSelector('.wc-block-components-notice-banner.is-error', { timeout: 5000 });
  check(`${label} an empty form is refused`,
    (await page.locator('.wc-block-components-notice-banner.is-error').innerText()).length > 10);

  // 5. place a real order
  await page.fill('#email', 'qa-local@example.com');
  await page.fill('#shipping-first_name', 'QA');
  await page.fill('#shipping-last_name', 'Local');
  await page.fill('#shipping-address_1', '4820 S. Orange Ave');
  await page.fill('#shipping-city', 'Orlando');
  await page.selectOption('#shipping-state', 'FL');
  await page.fill('#shipping-postcode', '32806');
  await page.fill('#shipping-phone', '4075550100');
  await page.check('#checkbox-control-1');
  await page.fill('#fbj-order-note', 'Navy and orange. Roster to follow.');
  await page.check('#fbj-pay-bank-transfer');
  await page.click('.wc-block-components-checkout-place-order-button');
  await page.waitForURL('**/order-confirmed/', { timeout: 20000 });
  const ref = (await page.locator('[data-fbj-order-ref]').innerText()).trim();
  check(`${label} order placed, reference shown`, /^FBJ-\d{6}-[A-Z2-9]{4}$/.test(ref), ref);
  check(`${label} /order-confirmed/ is noindex`,
    (await page.locator('meta[name="robots"]').getAttribute('content') || '').includes('noindex'));
  check(`${label} the cart is emptied`,
    (await page.evaluate(() => localStorage.getItem('fbj_cart'))) === '[]');
  check(`${label} the bank-transfer wording is used`,
    (await page.locator('[data-fbj-pay-step]').innerText()).toLowerCase().includes('bank transfer'));
  await noScroll('/order-confirmed/');
  await page.screenshot({ path: `${OUT}/order-confirmed-${label}.png`, fullPage: false });

  check(`${label} no console errors anywhere in the flow`, errors.length === 0, errors.slice(0, 4));
  await ctx.close();
}

await browser.close();
server.kill();
sink.close();
check('two emails per order reached the sink', mails.length === 4, mails.length);
console.log(fail ? `\n${fail} FAILURE(S)` : '\nall browser checks pass');
process.exit(fail ? 1 : 0);
