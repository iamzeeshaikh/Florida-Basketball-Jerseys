/*
 * The shopping cart, moved off WordPress.
 *
 * WooCommerce kept the cart in a PHP session and rendered /cart/ and /checkout/
 * from the Store API. Neither exists on a static host, so the cart lives in
 * localStorage and the panels are re-rendered from the markup captured off the
 * live site (assets/cart-templates.json): add to cart from a product page or a
 * product grid, change quantities, remove lines, open the coupon panel, go to
 * checkout.
 *
 * ── The checkout used to be a dead end ──────────────────────────────────────
 * The captured markup ended at "There are no payment methods available. Please
 * contact us for help placing your order.", because the live WordPress store
 * had no gateway enabled. Every Add to Cart button on the site led there.
 *
 * The owner's decision is that there is no online gateway and never will be:
 * an order is placed here and paid afterwards, in cash on delivery or by bank
 * transfer against an invoice we email. So "Place Order" now posts the cart to
 * /api/order/, which re-prices every line server-side, emails the order and the
 * buyer's confirmation, and hands back a reference. No card field exists
 * anywhere in this file, and none ever should.
 */
(function () {
  'use strict';

  var KEY = 'fbj_cart';
  var REF_KEY = 'fbj_last_order';
  var money = function (n) { return '$' + n.toFixed(2); };

  /* ── GA4 ─────────────────────────────────────────────────────────────────
   *
   * /ga4-events.js handles the site's link and form events, but it has no way
   * to know what a cart is worth: it reads attributes off the element that was
   * clicked. The three ecommerce events carry a value, so they are sent from
   * here, where the number is already computed.
   *
   * add_to_cart and begin_checkout are GA4's own recommended names and mean
   * exactly what GA4 says they mean. The third one is NOT called `purchase`.
   * Nothing is charged when an order is placed here: the buyer still has to
   * approve a design proof, and only then is cash collected on delivery or a
   * PayPal invoice sent. A `purchase` event would put unpaid money into GA4's
   * revenue reports and into any Ads conversion built on it, weeks before it
   * exists and including the orders that never get approved. `place_order`
   * carries the same transaction_id, value and items, so the number is still
   * there to report on -- it just is not labelled as revenue.
   */
  function ga(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params);
    } catch (e) {}
  }
  function gaItems(ls) {
    return ls.map(function (l) {
      return {
        item_id: l.p.sku || String(l.p.id), item_name: l.p.name,
        price: l.each, quantity: l.qty, currency: 'USD'
      };
    });
  }

  /* ── Quantity tiers ─────────────────────────────────────────────────────
   *
   * The owner set the minimum at 10 pieces and a team discount above it:
   * 5% from 12, 10% from 24, 15% from 48, 20% from 100. The product page
   * prints this table, so the cart has to charge it — a discount shown on a
   * page and dropped at the cart is worse than no discount at all.
   *
   * These are the same five rows and the same whole-cent rounding as
   * src/lib/prices.js, which is what renders the table; scripts/check-build.mjs
   * asserts the two agree at every boundary. The tier is decided per LINE, on
   * that line's own quantity, exactly as the page's live total promises.
   */
  var MIN_QTY = 10;
  var TIERS = [
    { min: 10, max: 11, off: 0 },
    { min: 12, max: 23, off: 0.05 },
    { min: 24, max: 47, off: 0.10 },
    { min: 48, max: 99, off: 0.15 },
    { min: 100, max: null, off: 0.20 }
  ];
  function tierFor(qty) {
    var q = Math.max(MIN_QTY, Math.floor(Number(qty) || MIN_QTY));
    for (var i = 0; i < TIERS.length; i++) {
      if (q >= TIERS[i].min && (TIERS[i].max === null || q <= TIERS[i].max)) return TIERS[i];
    }
    return TIERS[0];
  }
  function tierPrice(base, qty) {
    return Math.round(base * 100 * (1 - tierFor(qty).off)) / 100;
  }

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter(function (i) { return i && i.id && i.qty > 0; }) : [];
    } catch (e) { return []; }
  }
  function write(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {}
  }
  function add(id, qty, from) {
    var items = read();
    var hit = items.filter(function (i) { return i.id === id; })[0];
    if (hit) hit.qty += qty; else items.push({ id: id, qty: Math.max(MIN_QTY, qty) });
    write(items);
    reportAdd(id, Math.max(MIN_QTY, qty), from);
  }

  /* The catalogue is only fetched on /cart/ and /checkout/, so on a product
   * page or a listing the name and price for the GA4 event have to come from
   * the page itself. The rebuilt product hero states the list price on its
   * root; a Blocks grid tile carries data-price; a classic archive tile prints
   * the amount in WooCommerce's own span. If none of them is there the event
   * still goes, without a value -- a missing number is better than a wrong one.
   */
  function reportAdd(id, qty, from) {
    var name = '', base = 0;
    var hero = document.querySelector('.fbj-ph[data-price]');
    var tile = from && from.closest ? from.closest('li, .product, .fbj-ph') : null;
    if (from && from.getAttribute && from.getAttribute('data-price')) {
      base = parseFloat(from.getAttribute('data-price'));
    } else if (tile && tile.getAttribute('data-price')) {
      base = parseFloat(tile.getAttribute('data-price'));
    } else if (tile) {
      var amt = tile.querySelector('.woocommerce-Price-amount');
      if (amt) base = parseFloat((amt.textContent || '').replace(/[^\d.]/g, ''));
    }
    if (!base && hero) base = parseFloat(hero.getAttribute('data-price'));

    var h1 = tile && tile.querySelector('.woocommerce-loop-product__title');
    if (h1) name = (h1.textContent || '').trim();
    if (!name) {
      var title = document.querySelector('.fbj-buy__title');
      if (title) name = (title.textContent || '').trim();
    }

    var each = base ? tierPrice(base, qty) : 0;
    var params = { currency: 'USD', items: [{ item_id: String(id), item_name: name, quantity: qty }] };
    if (each) {
      params.value = Math.round(each * 100 * qty) / 100;
      params.items[0].price = each;
    }
    ga('add_to_cart', params);
  }

  var catalogue = null, templates = null;
  // the build stamp this script was served with, so its data files are read
  // from the same generation rather than a cached older one
  var VERSION = (document.currentScript ||
    document.querySelector('script[src^="/assets/cart.js"]') || {}).dataset?.v || '';
  function load(url) {
    return fetch(url + (VERSION ? '?v=' + VERSION : ''), { credentials: 'same-origin' })
      .then(function (r) { return r.json(); });
  }
  function product(id) {
    for (var i = 0; i < catalogue.length; i++) if (catalogue[i].id === id) return catalogue[i];
    return null;
  }
  function lines() {
    return read().map(function (i) {
      var p = product(i.id);
      if (!p) return null;
      var base = parseFloat(p.price || '0');
      var qty = Math.max(MIN_QTY, i.qty);
      var each = tierPrice(base, qty);
      return {
        p: p, qty: qty, base: base, each: each, tier: tierFor(qty),
        total: Math.round(each * 100 * qty) / 100
      };
    }).filter(Boolean);
  }
  function total() {
    return lines().reduce(function (s, l) { return s + l.total; }, 0);
  }

  // ------------------------------------------------------------- add to cart
  function idFromHref(href) {
    var m = /[?&]add-to-cart=(\d+)/.exec(href || '');
    return m ? parseInt(m[1], 10) : 0;
  }

  // Product grids used WooCommerce's AJAX add-to-cart: the button gains an
  // `added` class and a "View cart" link is appended after it.
  function bindLoopButtons() {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href*="add-to-cart="]');
      if (!a) return;
      var id = idFromHref(a.getAttribute('href'));
      if (!id) return;
      e.preventDefault();
      add(id, Math.max(MIN_QTY, parseInt(a.getAttribute('data-quantity') || '0', 10) || MIN_QTY), a);
      if (a.classList.contains('ajax_add_to_cart') || a.classList.contains('add_to_cart_button')) {
        a.classList.add('added');
        if (!a.nextElementSibling || !a.nextElementSibling.classList.contains('added_to_cart')) {
          var view = document.createElement('a');
          view.href = '/cart/';
          view.className = 'added_to_cart wc-forward';
          view.title = 'View cart';
          view.textContent = 'View cart';
          a.parentNode.insertBefore(view, a.nextSibling);
        }
        return;
      }
      // the product page's Add To Cart button carries WordPress's own
      // e-redirect target; follow it exactly as the live site does
      var redirect = /[?&]e-redirect=([^&]+)/.exec(a.getAttribute('href'));
      location.href = redirect ? decodeURIComponent(redirect[1]) : location.pathname;
    });
  }

  // A visitor can also arrive on a URL that already carries ?add-to-cart=
  function consumeQuery() {
    var id = idFromHref(location.search);
    if (!id) return;
    var q = /[?&]quantity=(\d+)/.exec(location.search);
    add(id, Math.max(MIN_QTY, q ? parseInt(q[1], 10) : MIN_QTY));
    var url = new URL(location.href);
    url.searchParams.delete('add-to-cart');
    url.searchParams.delete('quantity');
    url.searchParams.delete('e-redirect');
    history.replaceState(null, '', url.pathname + (url.search === '?' ? '' : url.search));
  }

  // ------------------------------------------------------------------- cart
  function rowTemplate() {
    var wrap = document.createElement('div');
    wrap.innerHTML = templates.filled;
    return wrap.querySelector('tr.wc-block-cart-items__row');
  }

  function renderCart(host) {
    var ls = lines();
    if (!ls.length) {
      host.outerHTML = templates.empty;
      return;
    }
    var wrap = document.createElement('div');
    wrap.innerHTML = templates.filled;
    var panel = wrap.firstElementChild;
    var tpl = panel.querySelector('tr.wc-block-cart-items__row');
    var tbody = tpl.parentNode;
    tbody.innerHTML = '';
    ls.forEach(function (l) {
      var row = tpl.cloneNode(true);
      fillCartRow(row, l);
      tbody.appendChild(row);
    });
    setText(panel, '.wc-block-components-totals-footer-item .wc-block-components-formatted-money-amount',
            money(total()));
    announce(panel, ls);
    host.parentNode.replaceChild(panel, host);
    bindCart(panel);
  }

  /* Quantity changes repaint the panel silently, so a screen reader following
   * a plus button hears nothing change. One polite live region per panel says
   * what the cart now holds and what it now costs. */
  function announce(panel, ls) {
    var pieces = ls.reduce(function (s, l) { return s + l.qty; }, 0);
    var live = panel.querySelector('[data-fbj-live]');
    if (!live) {
      live = document.createElement('p');
      live.setAttribute('data-fbj-live', '');
      live.className = 'fbj-cart-live';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      panel.insertBefore(live, panel.firstChild);
    }
    live.textContent = ls.length
      ? pieces + (pieces === 1 ? ' piece' : ' pieces') + ' across ' + ls.length
        + (ls.length === 1 ? ' product' : ' products') + '. Order total ' + money(total()) + '.'
      : 'Your cart is empty.';
  }

  function setText(root, sel, text) {
    var el = root.querySelector(sel);
    if (el) el.textContent = text;
  }

  function fillCartRow(row, l) {
    var p = l.p;
    row.setAttribute('data-cart-item-key', 'fbj-' + p.id);
    var img = row.querySelector('.wc-block-cart-item__image img');
    if (img) { img.src = p.imgSrc; img.srcset = p.imgSrcset; img.alt = p.imgAlt; }
    var imgLink = row.querySelector('.wc-block-cart-item__image a');
    if (imgLink) imgLink.href = p.url;
    var head = row.querySelector('.wc-block-cart-item__product');
    if (head) head.setAttribute('aria-label', p.name);
    var name = row.querySelector('a.wc-block-components-product-name');
    if (name) { name.href = p.url; name.textContent = p.name; }
    setText(row, '.wc-block-cart-item__prices .wc-block-components-product-price__value',
            money(l.each));
    // Say why the unit price is below the list price, where the change happens.
    var prices = row.querySelector('.wc-block-cart-item__prices');
    if (prices) {
      var note = prices.querySelector('.fbj-cart-tier');
      if (!note) {
        note = document.createElement('div');
        note.className = 'fbj-cart-tier';
        note.style.cssText = 'font-size:12px;color:#1E9E62;font-weight:600;margin-top:2px';
        prices.appendChild(note);
      }
      note.textContent = l.tier.off
        ? Math.round(l.tier.off * 100) + '% team discount (was ' + money(l.base) + ')'
        : 'Minimum ' + MIN_QTY + ' \u2014 save 5% from 12';
    }
    var desc = row.querySelector('.wc-block-components-product-metadata__description');
    if (desc) desc.innerHTML = '<p>' + escapeHtml(p.excerpt) + '</p>\n';
    var input = row.querySelector('.wc-block-components-quantity-selector__input');
    if (input) {
      input.value = String(l.qty);
      input.setAttribute('aria-label', 'Quantity of ' + p.name + ' in your cart.');
    }
    var minus = row.querySelector('.wc-block-components-quantity-selector__button--minus');
    if (minus) { minus.setAttribute('aria-label', 'Reduce quantity of ' + p.name); minus.disabled = l.qty <= MIN_QTY; }
    var plus = row.querySelector('.wc-block-components-quantity-selector__button--plus');
    if (plus) plus.setAttribute('aria-label', 'Increase quantity of ' + p.name);
    var rm = row.querySelector('.wc-block-cart-item__remove-link');
    if (rm) rm.setAttribute('aria-label', 'Remove ' + p.name + ' from cart');
    setText(row, '.wc-block-cart-item__total .wc-block-components-product-price__value', money(l.total));
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // A line is either removed or holds at least the minimum: the store cannot
  // produce a run of three, so a cart that shows one is a promise it will break.
  function setQty(id, qty) {
    var items = read();
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        if (qty <= 0) items.splice(i, 1); else items[i].qty = Math.max(MIN_QTY, qty);
        break;
      }
    }
    write(items);
  }

  function bindCart(panel) {
    panel.addEventListener('click', function (e) {
      var row = e.target.closest && e.target.closest('tr.wc-block-cart-items__row');
      if (row) {
        // the row carries no extra attribute of ours: the product is read back
        // off its own link, exactly as it appears in the live markup
        var id = productIdFromRow(row);
        if (e.target.closest('.wc-block-components-quantity-selector__button--plus')) {
          setQty(id, currentQty(id) + 1); return reRender();
        }
        if (e.target.closest('.wc-block-components-quantity-selector__button--minus')) {
          setQty(id, currentQty(id) - 1); return reRender();
        }
        if (e.target.closest('.wc-block-cart-item__remove-link')) {
          setQty(id, 0); return reRender();
        }
      }
      var coupon = e.target.closest && e.target.closest('.wc-block-components-panel__button');
      if (coupon) togglePanel(coupon);
    });
    panel.addEventListener('change', function (e) {
      var input = e.target.closest && e.target.closest('.wc-block-components-quantity-selector__input');
      if (!input) return;
      var row = input.closest('tr.wc-block-cart-items__row');
      setQty(productIdFromRow(row), Math.max(0, parseInt(input.value, 10) || 0));
      reRender();
    });
  }

  function productIdFromRow(row) {
    var a = row.querySelector('a.wc-block-components-product-name');
    var slug = a ? (a.getAttribute('href') || '').replace(/\/$/, '').split('/').pop() : '';
    for (var i = 0; i < catalogue.length; i++) if (catalogue[i].slug === slug) return catalogue[i].id;
    return 0;
  }

  function currentQty(id) {
    var hit = read().filter(function (i) { return i.id === id; })[0];
    return hit ? hit.qty : 0;
  }

  function reRender() {
    var host = document.querySelector('.wp-block-woocommerce-cart');
    if (host) renderCart(host);
  }

  // The coupon panel is the one piece of Blocks interactivity the cart keeps.
  function togglePanel(button) {
    var open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', open ? 'false' : 'true');
    var panel = button.parentNode;
    panel.classList.toggle('is-open', !open);
    var body = panel.querySelector('.wc-block-components-panel__content');
    if (!open && !body) {
      body = document.createElement('div');
      body.className = 'wc-block-components-panel__content';
      body.innerHTML =
        '<div class="wc-block-components-totals-coupon__content">' +
        '<form class="wc-block-components-totals-coupon__form" id="wc-block-components-totals-coupon__form">' +
        '<div class="wc-block-components-text-input wc-block-components-totals-coupon__input">' +
        '<input type="text" id="wc-block-components-totals-coupon__input-coupon" value="" aria-label="Enter code">' +
        '<label for="wc-block-components-totals-coupon__input-coupon">Enter code</label></div>' +
        '<button class="wc-block-components-button wp-element-button wc-block-components-totals-coupon__button contained" type="submit">' +
        '<div class="wc-block-components-button__text">Apply</div></button></form></div>';
      panel.appendChild(body);
      body.querySelector('form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        showCouponError(body);
      });
    } else if (body) {
      body.hidden = open;
    }
  }

  function showCouponError(body) {
    var input = body.querySelector('input');
    var code = (input.value || '').trim();
    var old = body.querySelector('.wc-block-components-validation-error');
    if (old) old.remove();
    var err = document.createElement('div');
    err.className = 'wc-block-components-validation-error';
    err.setAttribute('role', 'alert');
    err.innerHTML = '<p>' + (code
      ? '"' + escapeHtml(code) + '" is not a valid coupon code.'
      : 'Please enter a coupon code.') + '</p>';
    body.querySelector('.wc-block-components-totals-coupon__input').appendChild(err);
  }

  // --------------------------------------------------------------- checkout
  function renderCheckout(host) {
    var ls = lines();
    if (!ls.length) { location.replace('/cart/'); return; }
    var wrap = document.createElement('div');
    wrap.innerHTML = templates.checkout;
    var panel = wrap.firstElementChild;
    var listHost = panel.querySelector('.wc-block-components-order-summary__content');
    var tpl = listHost.querySelector('.wc-block-components-order-summary-item');
    listHost.innerHTML = '';
    ls.forEach(function (l) {
      var item = tpl.cloneNode(true);
      fillSummaryItem(item, l);
      listHost.appendChild(item);
    });
    var t = money(total());
    setText(panel, '.wc-block-components-checkout-order-summary__title-price', t);
    setText(panel, '.wp-block-woocommerce-checkout-order-summary-subtotal-block .wc-block-components-totals-item__value', t);
    setText(panel, '.wc-block-components-totals-footer-item .wc-block-components-formatted-money-amount', t);
    announce(panel, ls);
    host.parentNode.replaceChild(panel, host);
    bindCheckout(panel);
    ga('begin_checkout', { currency: 'USD', value: total(), items: gaItems(ls) });
  }

  function fillSummaryItem(item, l) {
    var p = l.p;
    var qty = item.querySelector('.wc-block-components-order-summary-item__quantity');
    if (qty) qty.innerHTML = '<span aria-hidden="true">' + l.qty + '</span>' +
      '<span class="screen-reader-text">' + l.qty + ' item' + (l.qty === 1 ? '' : 's') + '</span>';
    var img = item.querySelector('img');
    if (img) { img.src = p.imgSrc; img.srcset = p.imgSrcset; img.alt = p.imgAlt; }
    setText(item, 'h3.wc-block-components-product-name', p.name);
    setText(item, '.wc-block-components-order-summary-item__individual-price', money(l.each));
    var desc = item.querySelector('.wc-block-components-product-metadata__description');
    if (desc) desc.innerHTML = '<p>' + escapeHtml(p.excerpt) + '</p>\n';
    var sr = item.querySelector(':scope > .screen-reader-text');
    if (sr) sr.textContent = 'Total price for ' + l.qty + ' ' + p.name + ' item' +
      (l.qty === 1 ? '' : 's') + ': ' + money(l.total);
    setText(item, '.wc-block-components-order-summary-item__total-price .wc-block-components-product-price__value',
            money(l.total));
  }

  function bindCheckout(panel) {
    var form = panel.querySelector('form.wc-block-checkout__form');
    // ga4-events.js fires lead_form_submit on every non-search form submit.
    // This form reports its own place_order event with a value, so it opts out
    // rather than counting the same order twice under two names.
    if (form) form.setAttribute('data-ga-skip', '');

    // The order note field only exists once somebody asks for it, exactly as
    // WooCommerce's checkbox promises.
    var noteToggle = panel.querySelector('#checkbox-control-1');
    var noteField = panel.querySelector('[data-fbj-note]');
    if (noteToggle && noteField) {
      noteToggle.addEventListener('change', function () {
        noteField.hidden = !noteToggle.checked;
        if (noteToggle.checked) noteField.querySelector('textarea').focus();
      });
    }

    // Woo paints the selected radio with a class rather than with :checked.
    panel.addEventListener('change', function (e) {
      var radio = e.target.closest && e.target.closest('[data-fbj-payment]');
      if (!radio) return;
      [].slice.call(panel.querySelectorAll('[data-fbj-payment]')).forEach(function (r) {
        var label = r.closest('label');
        if (!label) return;
        label.classList.toggle('wc-block-components-radio-control__option-checked', r.checked);
        label.classList.toggle(
          'wc-block-components-radio-control__option--checked-option-highlighted', r.checked);
      });
    });

    panel.addEventListener('click', function (e) {
      var coupon = e.target.closest && e.target.closest('.wc-block-components-panel__button');
      if (coupon) return togglePanel(coupon);
      var place = e.target.closest && e.target.closest('.wc-block-components-checkout-place-order-button');
      if (place) { e.preventDefault(); placeOrder(panel, place); }
    });
    // Enter inside a field is a submit, and a submit here means "place it".
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      placeOrder(panel, panel.querySelector('.wc-block-components-checkout-place-order-button'));
    });
  }

  function notice(panel, kind, message) {
    var notices = panel.querySelector('.wc-block-checkout__actions .wc-block-components-notices')
      || panel.querySelector('.wc-block-components-notices');
    if (!notices) return;
    notices.innerHTML =
      '<div class="wc-block-components-notice-banner is-' + kind + '" role="alert">' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">' +
      '<path d="M12 3.2c-4.8 0-8.8 3.9-8.8 8.8 0 4.8 3.9 8.8 8.8 8.8 4.8 0 8.8-3.9 8.8-8.8 0-4.8-4-8.8-8.8-8.8zm0 16c-4 0-7.2-3.3-7.2-7.2C4.8 8 8 4.8 12 4.8s7.2 3.3 7.2 7.2c0 4-3.2 7.2-7.2 7.2zM11 17h2v-2h-2v2zm0-4h2V7h-2v6z"></path></svg>' +
      '<div class="wc-block-components-notice-banner__content">' + escapeHtml(message) + '</div></div>';
    notices.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function val(panel, sel) {
    var el = panel.querySelector(sel);
    return el ? (el.value || '').trim() : '';
  }

  /* ── Placing the order ──────────────────────────────────────────────────
   *
   * Everything checked here is checked again by api/order.js, which re-prices
   * the whole cart from its own copy of the catalogue and ignores the total
   * this function posts. The pass below exists so that a missing ZIP code is a
   * message under the button rather than a round trip.
   */
  function placeOrder(panel, button) {
    var ls = lines();
    if (!ls.length) { location.replace('/cart/'); return; }

    var required = [
      ['#email', 'Please enter your email address — your design proof goes to it.'],
      ['#shipping-first_name', 'Please enter your first name.'],
      ['#shipping-last_name', 'Please enter your last name.'],
      ['#shipping-address_1', 'Please enter the street address we should ship to.'],
      ['#shipping-city', 'Please enter your city.'],
      ['#shipping-state', 'Please choose your state.'],
      ['#shipping-postcode', 'Please enter your ZIP code.'],
      ['#shipping-phone', 'Please enter a phone number — the driver needs it for delivery.']
    ];
    for (var i = 0; i < required.length; i++) {
      var field = panel.querySelector(required[i][0]);
      if (!field) continue;
      if (!val(panel, required[i][0])) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
        return notice(panel, 'error', required[i][1]);
      }
      field.setAttribute('aria-invalid', 'false');
    }
    var email = val(panel, '#email');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      panel.querySelector('#email').focus();
      return notice(panel, 'error', 'That email address does not look right — your design proof goes to it.');
    }

    // Belt and braces: the cart already floors every line, but a quantity this
    // store cannot produce must never reach the server.
    for (var j = 0; j < ls.length; j++) {
      if (ls[j].qty < MIN_QTY) {
        return notice(panel, 'error', 'The minimum is ' + MIN_QTY
          + ' pieces per product. Please raise the quantity on ' + ls[j].p.name + '.');
      }
    }

    var chosen = panel.querySelector('[data-fbj-payment]:checked');
    if (!chosen) return notice(panel, 'error', 'Please choose how you would like to pay.');

    var fd = new FormData();
    fd.append('items', JSON.stringify(ls.map(function (l) {
      return { slug: l.p.slug, qty: l.qty };
    })));
    fd.append('client_total', total().toFixed(2));
    fd.append('name', (val(panel, '#shipping-first_name') + ' ' + val(panel, '#shipping-last_name')).trim());
    fd.append('email', email);
    fd.append('phone', val(panel, '#shipping-phone'));
    fd.append('address_1', val(panel, '#shipping-address_1'));
    fd.append('address_2', val(panel, '#shipping-address_2'));
    fd.append('city', val(panel, '#shipping-city'));
    fd.append('state', val(panel, '#shipping-state'));
    fd.append('postcode', val(panel, '#shipping-postcode'));
    fd.append('country', val(panel, '#shipping-country') || 'US');
    fd.append('payment_method', chosen.value);
    fd.append('needed_by', val(panel, '#fbj-needed-by'));
    fd.append('notes', val(panel, '#fbj-order-note'));
    fd.append('website', val(panel, '#fbj-website'));
    fd.append('page_url', location.href);
    var file = panel.querySelector('#fbj-artwork');
    if (file && file.files && file.files[0]) {
      if (file.files[0].size > 8 * 1024 * 1024) {
        return notice(panel, 'error', 'That artwork file is over 8 MB. Place the order without it and email the file to us — we will attach it.');
      }
      fd.append('artwork', file.files[0]);
    }

    var label = button && button.querySelector('.wc-block-components-checkout-place-order-button__text');
    var was = label ? label.textContent : '';
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    if (label) label.textContent = 'Placing your order…';

    var value = total();
    var items = gaItems(ls);

    // The trailing slash matters: vercel.json sets trailingSlash, so
    // /api/order 308s to /api/order/ and the whole multipart body -- an
    // artwork file included -- is uploaded twice. public/assets/fbj.js
    // already posts to /api/quote/ for the same reason.
    fetch('/api/order/', { method: 'POST', body: fd })
      .then(function (r) {
        return r.json().catch(function () { return {}; })
          .then(function (j) { return { ok: r.ok, body: j }; });
      })
      .then(function (r) {
        if (!r.ok || !r.body || !r.body.success) {
          throw new Error((r.body && r.body.message)
            || 'We could not place your order just now. Please call us or send it by WhatsApp and we will take it down.');
        }
        ga('place_order', {
          transaction_id: r.body.reference,
          currency: r.body.currency || 'USD',
          value: typeof r.body.total === 'number' ? r.body.total : value,
          shipping: 0,
          tax: 0,
          items: items
        });
        try {
          sessionStorage.setItem(REF_KEY, JSON.stringify({
            reference: r.body.reference,
            total: r.body.total,
            payment: r.body.payment,
            at: Date.now()
          }));
        } catch (e) {}
        write([]);
        location.href = '/order-confirmed/';
      })
      .catch(function (err) {
        if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
        if (label) label.textContent = was;
        notice(panel, 'error', err.message);
      });
  }

  // ------------------------------------------------------------------- boot
  function boot() {
    consumeQuery();
    bindLoopButtons();
    var cartHost = document.querySelector('.wp-block-woocommerce-cart');
    var checkoutHost = document.querySelector('.wp-block-woocommerce-checkout');
    if (!cartHost && !checkoutHost) return;
    Promise.all([load('/assets/catalogue.json'), load('/assets/cart-templates.json')])
      .then(function (r) {
        catalogue = r[0];
        templates = r[1];
        if (cartHost) renderCart(cartHost);
        else if (checkoutHost) renderCheckout(checkoutHost);
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
