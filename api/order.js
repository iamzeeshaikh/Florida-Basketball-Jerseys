/*
 * Placing an order.
 *
 * ── What was wrong ───────────────────────────────────────────────────────────
 * The migration replayed WooCommerce's checkout as a static snapshot, and the
 * live store had no payment gateway enabled, so /checkout/ ended at "There are
 * no payment methods available." Every Add to Cart on 42 product pages led to
 * that sentence. The cart worked, the tier pricing worked, and then nothing
 * happened.
 *
 * ── What this is ─────────────────────────────────────────────────────────────
 * The owner's decision, the same one taken on texasfootballuniforms.com: no
 * online payment gateway at all. An order is placed here and paid afterwards,
 * against a PayPal invoice the owner sends by hand **after the design proof has
 * been approved** — the one and only method since cash on delivery was
 * withdrawn on 2026-09-24. That ordering is
 * deliberate: these are custom-made goods, and money taken before the buyer
 * has signed off a proof is money that loses a dispute. So there is no PayPal
 * SDK, no client id, no button and no redirect anywhere on this site.
 * **Nothing here ever asks for or stores a card number, a bank account or any
 * other payment credential**, which is also why this endpoint is a form
 * handler and not a payment integration.
 *
 * ── The one rule that matters ────────────────────────────────────────────────
 * Every price is recomputed here from api/_catalog.js. The browser posts what
 * it thinks the total is, and that figure is used for exactly one thing: a log
 * line when it disagrees with ours. A store that invoices the number the page
 * sent it is a store anyone can buy from at any price.
 */
import { parseMultipart, transport, fromHeader, recipients, isEmail, render, esc, SPAM_TAG, replyAddress, greetingName } from './_mail.js';
import { guardSubmission, fileSummary } from './_guard.js';
import { MINIMUM_QTY, CURRENCY, PRODUCTS, tierFor, tierPrice } from './_catalog.js';

export const config = { api: { bodyParser: false } };

const SITE = 'https://floridabasketballjerseys.com';

// One method, spelt out so the order email, the confirmation email and the
// buyer's own screen all say the same words. Cash on delivery was withdrawn by
// the owner on 2026-09-24: every payment is taken online, and this map having
// exactly one entry is what makes every other posted value a 400.
const PAYMENT_METHODS = {
  paypal: {
    label: 'PayPal',
    detail: 'We email you a PayPal invoice once you approve your design proof, and you pay it through PayPal.',
    banner: 'PayPal \u2014 invoice after proof approval',
  },
};

const money = (n) => `$${n.toFixed(2)}`;

/** FBJ-260919-4QK2 — short enough to read down a phone, unique enough to find. */
function reference(now = new Date()) {
  const yy = String(now.getUTCFullYear()).slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  // No I, O, 0 or 1: the reference gets read aloud and written down.
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 4; i += 1) {
    tail += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `FBJ-${yy}${mm}${dd}-${tail}`;
}

/**
 * Turn whatever the browser posted into priced lines, or explain why not.
 *
 * The client posts `items` as JSON — `[{"slug":"...","qty":48}]`. Only the slug
 * and the quantity are read; the name, the unit price and the tier are all
 * looked up here.
 */
function priceOrder(raw) {
  let items;
  try {
    items = JSON.parse(raw || '[]');
  } catch {
    return { error: 'Your cart could not be read. Please go back to the cart and try again.' };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { error: 'Your cart is empty.' };
  }
  if (items.length > 50) {
    return { error: 'That is more lines than we can take in one order. Please contact us.' };
  }

  const lines = [];
  for (const item of items) {
    const slug = String(item?.slug || '').trim();
    const product = PRODUCTS[slug];
    if (!product) return { error: 'One of the items in your cart is no longer available.' };

    const qty = Math.floor(Number(item?.qty));
    if (!Number.isFinite(qty) || qty < MINIMUM_QTY) {
      return { error: `The minimum order is ${MINIMUM_QTY} pieces per item. Please raise the quantity on ${product.name}.` };
    }
    if (qty > 9999) {
      return { error: `That is a larger run than this form can take. Please contact us about ${product.name}.` };
    }

    const tier = tierFor(qty);
    const unit = tierPrice(product.price, qty);
    lines.push({
      slug,
      name: product.name,
      url: `${SITE}${product.url}`,
      qty,
      base: product.price,
      unit,
      off: tier.off,
      total: Math.round(unit * 100 * qty) / 100,
    });
  }

  const subtotal = Math.round(lines.reduce((s, l) => s + l.total * 100, 0)) / 100;
  // Free US shipping is the only shipping this site offers, so the total is the
  // subtotal. It is written out anyway: a shipping line that silently is not
  // there is how a "free shipping" promise turns into a surprise later.
  return { lines, subtotal, shipping: 0, total: subtotal };
}

const REQUIRED = [
  ['name', 'your name'],
  ['email', 'your email address'],
  ['phone', 'a phone number'],
  ['address_1', 'a street address'],
  ['city', 'a city'],
  ['state', 'a state'],
  ['postcode', 'a ZIP code'],
];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'An error occurred.' });
  }

  let parsed;
  try {
    parsed = await parseMultipart(req);
  } catch {
    return res.status(400).json({ success: false, message: 'An error occurred.' });
  }
  const { fields, files } = parsed;

  // The honeypot, as on api/quote.js: a filled one is probably a bot, so the
  // subject says so. The order is still delivered -- nothing is ever dropped --
  // and the reply looks the same either way.
  let suspect = Boolean(fields.website);

  const get = (k) => String(fields[k] ?? '').trim();

  const priced = priceOrder(fields.items);
  if (priced.error) return res.status(400).json({ success: false, message: priced.error });

  for (const [key, what] of REQUIRED) {
    if (!get(key)) return res.status(400).json({ success: false, message: `Please enter ${what}.` });
  }
  // An unusable address never blocks the order: it reaches the owner marked,
  // shown as typed, and only the buyer's copy is skipped.
  const emailOk = isEmail(get('email'));
  if (!emailOk) suspect = true;

  /* Not a default. An unknown method means the page that posted it is stale or
   * somebody is bypassing the form, and quietly substituting the one method we
   * do take would invoice a buyer who asked for something else. */
  const method = PAYMENT_METHODS[get('payment_method')];
  if (!method) {
    return res.status(400).json({
      success: false,
      message: 'Every order is paid by the PayPal invoice we email you after your proof is approved. '
        + 'Please reload the checkout and place your order again.',
    });
  }

  // The form offers the United States only, because free shipping is quoted for
  // the United States only. A post from anywhere else is either a stale page or
  // somebody bypassing the form.
  const country = get('country') || 'US';
  if (country !== 'US') {
    return res.status(400).json({ success: false, message: 'We ship within the United States only. Please contact us for anywhere else.' });
  }

  // Not trusted, only compared. If these ever disagree the page and the invoice
  // were telling a customer two different numbers, and that needs to be visible.
  const clientTotal = Number(fields.client_total);
  if (Number.isFinite(clientTotal) && Math.abs(clientTotal - priced.total) >= 0.01) {
    console.error(`order: client total ${clientTotal.toFixed(2)} != server total ${priced.total.toFixed(2)} — using the server's`);
  }

  const ref = reference();
  const name = get('name');
  const email = get('email');
  const address = [
    get('address_1'),
    get('address_2'),
    `${get('city')}, ${get('state')} ${get('postcode')}`,
    'United States',
  ].filter(Boolean).join('\n');

  const lineText = priced.lines.map((l) =>
    `${l.qty} × ${l.name} @ ${money(l.unit)} each`
    + (l.off ? ` (${Math.round(l.off * 100)}% team discount, list ${money(l.base)})` : ' (list price)')
    + ` = ${money(l.total)}`).join('\n');

  const rows = [
    ['PAYMENT', method.banner],
    ['Order reference', ref],
    ['Order total', `${money(priced.total)} ${CURRENCY}`],
    ['Items', lineText],
    ['Subtotal', money(priced.subtotal)],
    ['Shipping', 'Free (United States)'],
    ['Total', money(priced.total)],
    ['Name', name],
    ['Email', email],
    ['Phone', get('phone')],
    ['Team / Organization', get('team')],
    ['Shipping address', address],
    ['Needed by', get('needed_by')],
    ['Order notes', get('notes')],
    ['Artwork', files.length ? files.map((f) => f.filename).join(', ') : 'None attached'],
    ['Placed from', get('page_url') || `${SITE}/checkout/`],
  ];

  // Flood guard (api/_guard.js): no buyer copy for a test/dead domain or during
  // a flood; flood + unusable address = nothing sent, submission logged.
  const guard = await guardSubmission(req, email, { form: 'Order', rows, files: fileSummary(files) }, 'floridabasketballjerseys.com');
  const subject = guard.tag(`${suspect ? SPAM_TAG : ''}New order ${ref} — ${money(priced.total)} — ${method.label} — Florida Basketball Jerseys`);
  const mail = transport();

  if (guard.sendOffice) try {
    await mail.sendMail({
      from: fromHeader(),
      to: recipients('ORDER_TO'),
      replyTo: replyAddress(name, email),
      subject,
      ...render(subject, rows),
      attachments: files.map((f) => ({ filename: f.filename, content: f.content, contentType: f.contentType })),
    });
  } catch (err) {
    console.error('order mail failed:', err && err.message);
    return res.status(500).json({ success: false, message: 'We could not place your order just now. Please call us or send it by WhatsApp and we will take it down.' });
  }

  // The buyer's copy. It is sent after the order is safely with us, and a
  // failure here is logged rather than returned: the order exists either way,
  // and telling somebody their order failed when it did not is the worse error.
  // It goes to one validated address and repeats only what this server knows
  // -- the reference, the priced lines, the payment terms -- never the text
  // the form was given, so nobody can use the checkout to send a message of
  // their choosing to an inbox of their choosing. A marked order gets none.
  if (!suspect && guard.sendBuyer) {
    try {
      await Promise.race([
        mail.sendMail({
        from: fromHeader(),
        to: email,
        subject: `Your order ${ref} — Florida Basketball Jerseys`,
        text: buyerText({ ref, name: greetingName(name), method, priced, lineText }),
        html: buyerHtml({ ref, name: greetingName(name), method, priced }),
      }),
        // A hanging copy must not keep the buyer waiting for an order we already have.
        new Promise((_, reject) => { setTimeout(() => reject(new Error('buyer copy timed out')), 8000).unref(); }),
      ]);
    } catch (err) {
      console.error('order confirmation to buyer failed:', err && err.message);
    }
  }

  return res.status(200).json({
    success: true,
    reference: ref,
    total: priced.total,
    currency: CURRENCY,
    payment: method.label,
    message: 'Order received.',
  });
}

/* ── What happens next ───────────────────────────────────────────────────────
 *
 * Said in the same order and the same words as /order-confirmed/ and the
 * checkout page, because a buyer who has just handed over an address and been
 * told nothing is charged yet needs the next five steps to be identical
 * wherever they read them.
 */
function nextSteps() {
  const steps = [
    'We email you a free design proof — no charge, and nothing is produced until you are happy with it.',
    'You approve the design.',
  ];
  // The invoice is sent by hand, from PayPal, once the proof is signed off —
  // which is why it sits here and not at the end. Putting it after production
  // would be a different promise from the one the checkout made. It is not
  // conditional: there is one method, and it is this one.
  steps.push('We email you a PayPal invoice for the order total. You pay it in your own time — there is no card field and no payment button on this website.');
  steps.push('Production takes 1 to 2 weeks after you approve the design.');
  steps.push('Free shipping to any address in the United States.');
  return steps;
}

function buyerText({ ref, name, method, priced, lineText }) {
  return `Hi${name ? ` ${name}` : ''},

Thank you — we have your order.

Order reference: ${ref}
Order total: ${money(priced.total)} ${CURRENCY}
Payment: ${method.label} — ${method.detail}

${lineText}

Subtotal: ${money(priced.subtotal)}
Shipping: Free (United States)
Total: ${money(priced.total)}
Shipping: free to the United States address you gave us.

What happens next
${nextSteps().map((s, i) => `${i + 1}. ${s}`).join('\n')}

Nothing has been charged and this website never takes a card payment.

Reply to this email with your team colors, logo and roster and we will start the
proof straight away. Quote ${ref} in anything you send us.

Florida Basketball Jerseys
${SITE}
`;
}

function buyerHtml({ ref, name, method, priced }) {
  const lines = priced.lines.map((l) =>
    `<tr><td style="padding:6px 12px 6px 0">${esc(l.name)}</td>` +
    `<td style="padding:6px 12px 6px 0;text-align:right">${l.qty}</td>` +
    `<td style="padding:6px 12px 6px 0;text-align:right">${money(l.unit)}</td>` +
    `<td style="padding:6px 0;text-align:right">${money(l.total)}</td></tr>`).join('');
  const steps = nextSteps()
    .map((s) => `<li style="margin:0 0 6px">${esc(s)}</li>`).join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1A2B3C">
<p>Hi${name ? ` ${esc(name)}` : ''},</p>
<p>Thank you — we have your order.</p>
<p style="font-size:18px;margin:0 0 4px"><strong>Order reference: ${esc(ref)}</strong></p>
<p style="margin:0 0 16px">Payment: <strong>${esc(method.label)}</strong> — ${esc(method.detail)}</p>
<table style="border-collapse:collapse;font-size:14px">
<thead><tr>
<th style="text-align:left;padding:0 12px 6px 0;border-bottom:1px solid #DDE3EA">Item</th>
<th style="text-align:right;padding:0 12px 6px 0;border-bottom:1px solid #DDE3EA">Qty</th>
<th style="text-align:right;padding:0 12px 6px 0;border-bottom:1px solid #DDE3EA">Each</th>
<th style="text-align:right;padding:0 0 6px;border-bottom:1px solid #DDE3EA">Total</th>
</tr></thead>
<tbody>${lines}</tbody>
<tfoot>
<tr><td colspan="3" style="padding:8px 12px 0 0;text-align:right">Subtotal</td><td style="padding:8px 0 0;text-align:right">${money(priced.subtotal)}</td></tr>
<tr><td colspan="3" style="padding:2px 12px 0 0;text-align:right">Shipping</td><td style="padding:2px 0 0;text-align:right">Free</td></tr>
<tr><td colspan="3" style="padding:2px 12px 0 0;text-align:right"><strong>Total</strong></td><td style="padding:2px 0 0;text-align:right"><strong>${money(priced.total)}</strong></td></tr>
</tfoot>
</table>
<p style="margin:16px 0 16px">Shipping is free to the United States address you gave us.</p>
<p style="margin:0 0 4px"><strong>What happens next</strong></p>
<ol style="margin:0 0 16px;padding-left:20px">${steps}</ol>
<p>Nothing has been charged, and this website never takes a card payment.</p>
<p>Reply to this email with your team colors, logo and roster and we will start the proof
straight away. Quote <strong>${esc(ref)}</strong> in anything you send us.</p>
<p style="color:#46586B">Florida Basketball Jerseys<br><a href="${SITE}">${SITE}</a></p>
</div>`;
}
