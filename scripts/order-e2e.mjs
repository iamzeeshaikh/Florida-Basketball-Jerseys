/*
 * api/order.js, end to end, against a throwaway SMTP sink.
 *
 *   node scripts/order-e2e.mjs
 *
 * The one thing worth asserting twice: the endpoint re-prices the cart from
 * api/_catalog.js and ignores the total the browser posted. The happy-path
 * case below posts a client_total of $9,999 and expects the server's own
 * $1,738.20 back. A store that invoices the number the page sent it is a store
 * anyone can buy from at any price.
 */
import net from 'node:net';
import { Readable } from 'node:stream';

const mails = [];
// nodemailer sends quoted-printable / base64 parts; decode enough to grep.
function decodeMail(raw) {
  const qp = raw.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < qp.length; i += 1) {
    const hex = qp[i] === '=' && /^[0-9A-F]{2}$/.test(qp.slice(i + 1, i + 3)) && qp.slice(i + 1, i + 3);
    if (hex) { bytes.push(parseInt(hex, 16)); i += 2; }
    else bytes.push(...Buffer.from(qp[i], 'utf8'));
  }
  let out = Buffer.from(bytes).toString('utf8');
  for (const m of raw.matchAll(/Content-Transfer-Encoding: base64\n\n([A-Za-z0-9+/=\n]+)/g)) {
    try { out += '\n' + Buffer.from(m[1].replace(/\n/g, ''), 'base64').toString('utf8'); } catch (e) {}
  }
  return out;
}
const server = net.createServer((sock) => {
  let buf = '', inData = false, msg = '';
  sock.write('220 sink ESMTP\r\n');
  sock.on('data', (c) => {
    buf += c.toString();
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) {
        if (line === '.') { inData = false; mails.push(decodeMail(msg)); msg = ''; sock.write('250 Ok\r\n'); }
        else msg += line + '\n';
        continue;
      }
      const cmd = line.split(' ')[0].toUpperCase();
      if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250-sink\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (cmd === 'AUTH') sock.write('235 ok\r\n');
      else if (cmd === 'MAIL' || cmd === 'RCPT') sock.write('250 Ok\r\n');
      else if (cmd === 'DATA') { inData = true; sock.write('354 go\r\n'); }
      else if (cmd === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
      else sock.write('250 Ok\r\n');
    }
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = String(port);
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'u';
process.env.SMTP_PASS = 'p';
process.env.MAIL_FROM_NAME = 'Florida Basketball Jerseys';
process.env.MAIL_FROM_EMAIL = 'info@floridabasketballjerseys.com';
process.env.ORDER_TO = 'dev@example.com,owner@example.com';

const { default: handler } = await import('../api/order.js');

function multipart(fields) {
  const b = '----fbjtest';
  let body = '';
  for (const [k, v] of Object.entries(fields)) {
    body += `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
  }
  body += `--${b}--\r\n`;
  const req = Readable.from([Buffer.from(body)]);
  req.method = 'POST';
  req.headers = { 'content-type': `multipart/form-data; boundary=${b}`, 'content-length': String(Buffer.byteLength(body)) };
  return req;
}
function mockRes() {
  const r = { code: 0, body: null, headers: {} };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
}
async function post(fields) {
  const res = mockRes();
  await handler(multipart(fields), res);
  return res;
}

const GOOD = {
  items: JSON.stringify([{ slug: 'blue-basketball-jersey', qty: 48 }, { slug: 'basketball-game-shorts', qty: 12 }]),
  client_total: '9999.00',
  name: 'Test Coach', email: 'coach@example.com', phone: '407-555-0100',
  address_1: '4820 S. Orange Ave', address_2: 'Suite 110', city: 'Orlando',
  state: 'FL', postcode: '32806', country: 'US',
  payment_method: 'paypal', needed_by: '2026-11-01', notes: 'Navy and orange, roster attached.',
  page_url: 'https://floridabasketballjerseys.com/checkout/',
};

let fail = 0;
const check = (name, cond, extra) => {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (cond ? '' : '  <- ' + JSON.stringify(extra)));
  if (!cond) fail++;
};

// 48 × 31.99 at -15% = 27.19 → 1305.12 ; 12 × 37.99 at -5% = 36.09 → 433.08
const EXPECTED = 1305.12 + 433.08;

let r = await post(GOOD);
check('happy path returns 200', r.code === 200, r.body);
check('server total ignores the client total', r.body?.total.toFixed(2) === EXPECTED.toFixed(2), r.body);
check('reference looks like FBJ-YYMMDD-XXXX', /^FBJ-\d{6}-[A-Z2-9]{4}$/.test(r.body?.reference || ''), r.body);
check('two emails sent (owner + buyer)', mails.length === 2, mails.length);
check('owner email carries the tier', /15% team discount/.test(mails[0] || ''), (mails[0]||'').slice(0,200));
check('owner email carries the total', /1,?738\.20|1738\.20/.test(mails[0] || ''));
check('buyer email carries the reference', mails[1]?.includes(r.body.reference));
check('buyer email states 1 to 2 weeks', /1 to 2 weeks after you approve the design/.test(mails[1] || ''));
check('buyer email never mentions a card charge', !/card is charged\b(?! at any point| on this site)/i.test(mails[1] || ''));

/* ── The order email has to lead with the payment method ────────────────────
 *
 * It is the line that decides what the office does next: raise a PayPal
 * invoice by hand once the proof comes back approved. Buried under the address
 * it gets missed, so it is the first row of the table and the first line of the
 * plain-text part.
 *
 * Cash on delivery was the OTHER method until 2026-09-24, when the owner moved
 * payment online and api/order.js dropped it. This harness still placed its
 * happy-path order as `payment_method: 'cod'`, so every run since then died on
 * "Please choose how you would like to pay" before reaching a single
 * assertion. The fixture is PayPal now, and the withdrawn method is guarded
 * the same way bank transfer is, in the rejection cases below.
 */
const pp = await post({ ...GOOD, payment_method: 'paypal' });
check('a PayPal order is accepted', pp.code === 200, pp.body);
check('the response names the method PayPal', pp.body?.payment === 'PayPal', pp.body);
const [ppOwner, ppBuyer] = mails.slice(2);
check('owner email leads with PAYMENT: PayPal — invoice after proof approval',
  /\n\nPAYMENT: PayPal \u2014 invoice after proof approval\n/.test(ppOwner || ''),
  (ppOwner || '').slice(0, 300));
/* The whole point of the owner's decision: the invoice is raised AFTER the
 * proof is signed off, not at checkout. If that step ever drifts below
 * production in the buyer's email, the email is promising the opposite. */
{
  const approve = (ppBuyer || '').indexOf('You approve the design.');
  const invoice = (ppBuyer || '').indexOf('We email you a PayPal invoice for the order total');
  const prod = (ppBuyer || '').indexOf('Production takes 1 to 2 weeks');
  check('PayPal: the invoice step sits between approval and production',
    approve > 0 && invoice > approve && prod > invoice, { approve, invoice, prod });
  check('PayPal orders never promise a driver collects cash',
    !/cash to the driver/i.test(ppBuyer || ''));
  check('no PayPal order email offers a bank transfer',
    !/bank transfer/i.test((ppOwner || '') + (ppBuyer || '')));
}

const cases = [
  ['a line under the minimum is rejected', { ...GOOD, items: JSON.stringify([{ slug: 'blue-basketball-jersey', qty: 9 }]) }, 400],
  ['an unknown slug is rejected', { ...GOOD, items: JSON.stringify([{ slug: 'not-a-product', qty: 10 }]) }, 400],
  ['an empty cart is rejected', { ...GOOD, items: '[]' }, 400],
  ['a bad email is rejected', { ...GOOD, email: 'nope' }, 400],
  ['a missing ZIP is rejected', { ...GOOD, postcode: '' }, 400],
  ['a missing phone is rejected', { ...GOOD, phone: '' }, 400],
  ['a made-up payment method is rejected', { ...GOOD, payment_method: 'bitcoin' }, 400],
  ['a non-US country is rejected', { ...GOOD, country: 'PT' }, 400],
  ['PayPal is accepted', { ...GOOD, payment_method: 'paypal' }, 200],
  // Bank transfer was one of the two methods until PayPal replaced it. The
  // owner never supplied bank details, so the option promised an invoice that
  // could not be sent; an old tab still holding the page must not place one.
  ['bank transfer is no longer a payment method', { ...GOOD, payment_method: 'bank-transfer' }, 400],
  ['a card is not a payment method', { ...GOOD, payment_method: 'card' }, 400],
  /* Cash on delivery was withdrawn on 2026-09-24 when payment moved online.
   * An old tab still holding the checkout must not be able to place one. */
  ['cash on delivery is no longer a payment method', { ...GOOD, payment_method: 'cod' }, 400],
];
for (const [name, fields, code] of cases) {
  const res = await post(fields);
  check(name, res.code === code, res.body);
}

const before = mails.length;
const hp = await post({ ...GOOD, website: 'http://spam.example' });
check('the honeypot returns 200 and sends nothing', hp.code === 200 && mails.length === before, mails.length - before);

const getRes = mockRes();
const getReq = Readable.from([]); getReq.method = 'GET'; getReq.headers = {};
await handler(getReq, getRes);
check('GET is 405', getRes.code === 405, getRes.body);

server.close();
console.log(fail ? `\n${fail} FAILURE(S)` : '\nall order-endpoint checks pass');
process.exit(fail ? 1 : 0);
