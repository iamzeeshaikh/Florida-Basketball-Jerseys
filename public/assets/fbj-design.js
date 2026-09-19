/*
 * "Design Your Jerseys" — the live half. See src/lib/design-tool.js for the
 * rules the markup follows.
 *
 * Three jobs:
 *   1. keep the summary card in step with the steps — photo, colors, rows;
 *   2. price the estimate with the SAME tier table the product page prints and
 *      the cart charges, so a number shown here is a number the order honours;
 *   3. send the finished specification to /api/quote/, the endpoint every other
 *      form on this site posts to, with the spec written into the message body
 *      so the person reading the email sees the whole brief in one place.
 *
 * The GA4 lead event is not fired here. /ga4-events.js listens for `submit` on
 * the document in the capture phase and sends `lead_form_submit` for every
 * non-search form on the site; firing a second event from here would count one
 * enquiry twice under two names.
 */
(function () {
  'use strict';

  /* The tiers, fourth copy. src/lib/prices.js renders them, fbj-product-hero.js
     recomputes them as the stepper moves, cart.js charges them, and this
     estimates them. scripts/check-build.mjs asserts all four agree. */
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

  function init() {
    var form = document.querySelector('[data-fbj-design]');
    if (!form) return;

    var data;
    try { data = JSON.parse(form.querySelector('[data-fbj-design-data]').textContent); }
    catch (e) { return; }
    var MOQ = data.moq || MIN_QTY;

    var $ = function (sel) { return form.querySelector(sel); };
    var photo = $('[data-fbj-dt-photo]');
    var empty = $('[data-fbj-dt-empty]');
    var bar = $('[data-fbj-dt-bar]');
    var rows = $('[data-fbj-dt-rows]');
    var est = $('[data-fbj-dt-est]');
    var colorBox = $('[data-fbj-dt-colors]');
    var chips = $('[data-fbj-dt-chips]');
    var cart = $('[data-fbj-dt-cart]');
    var err = $('[data-fbj-dt-error]');
    var urlField = $('[data-fbj-dt-url]');
    if (urlField) urlField.value = window.location.href;

    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
      });
    }
    function money(n) { return '$' + Number(n).toFixed(2); }
    function val(name) {
      var el = form.querySelector('[name="' + name + '"]:checked');
      return el ? el.value : '';
    }
    function vals(name) {
      return [].map.call(form.querySelectorAll('[name="' + name + '"]:checked'),
        function (x) { return x.value; });
    }
    function qty() {
      var custom = parseInt(form.qty_custom.value, 10);
      if (custom) return Math.max(MOQ, Math.min(9999, custom));
      return parseInt(val('qty_pick'), 10) || MOQ;
    }

    function spec() {
      var p = data.products[val('product')];
      var colors = vals('colors');
      var other = form.other_colors.value.trim();
      return [
        ['Garment', p ? p.name : ''],
        ['Team colors', colors.concat(other ? [other] : []).join(', ')],
        ['Decoration', val('method')],
        ['Names and logos', vals('personalize').join(', ')],
        ['Lettering', val('font')],
        ['Fabric', val('fabric')],
        ['Sizes and fit', val('fit')],
        ['Quantity', qty() + ' pieces'],
        ['Roster', form.roster.value.trim()],
        ['Needed by', form.needed_by.value],
        ['Extras', vals('extras').join(', ')],
        ['Team', form.team.value.trim()],
        ['Notes', form.notes.value.trim()]
      ];
    }

    /* The summary's rows are the spec minus the two long free-text fields,
       which belong in the email and not in a 380px card. */
    var SHOW_IN_CARD = ['Garment', 'Team colors', 'Decoration', 'Names and logos',
      'Lettering', 'Fabric', 'Sizes and fit', 'Quantity', 'Extras'];

    function render() {
      var slug = val('product');
      var p = data.products[slug];

      if (p) {
        if (photo.getAttribute('src') !== p.img) {
          // The build wraps the photo in a <picture> offering a WebP. That
          // <source> wins in every browser that can decode WebP, so changing
          // the <img src> alone would leave the first product's picture on
          // screen while the summary said it was showing another.
          var source = photo.parentNode && photo.parentNode.tagName === 'PICTURE'
            ? photo.parentNode.querySelector('source')
            : null;
          if (source) source.srcset = p.webp || p.img;
          photo.src = p.img;
          photo.alt = p.alt + ' — the garment you are designing';
        }
        photo.hidden = false;
        empty.hidden = true;
        bar.hidden = false;
        bar.textContent = p.label;
      }

      var picked = vals('colors');
      var other = form.other_colors.value.trim();
      colorBox.hidden = !picked.length && !other;
      chips.innerHTML = picked.map(function (n) {
        return '<span class="fbj-dt__pchip"><i style="background:'
          + (data.colors[n] || '#fff') + '"></i>' + esc(n) + '</span>';
      }).join('') + (other ? '<span class="fbj-dt__pchip">' + esc(other) + '</span>' : '');

      var map = {};
      spec().forEach(function (r) { map[r[0]] = r[1]; });
      rows.innerHTML = SHOW_IN_CARD.map(function (k) {
        var v = map[k];
        return '<div><dt>' + k + '</dt><dd' + (v ? '' : ' class="is-empty"') + '>'
          + (v ? esc(v) : 'Not chosen') + '</dd></div>';
      }).join('');

      var q = qty();
      if (p) {
        var unit = tierPrice(p.price, q);
        var off = Math.round(tierFor(q).off * 100);
        est.innerHTML = '<span>Estimate</span><strong>' + money(unit * q) + '</strong>'
          + '<small>' + q + ' &times; ' + money(unit)
          + (off ? ' (' + off + '% team discount)' : '')
          + ' · decoration, fabric and extras are confirmed in your written quote</small>';
        // cart.js owns adding to the cart: it listens for clicks on any link
        // carrying ?add-to-cart= and floors the quantity at the minimum.
        cart.hidden = false;
        cart.setAttribute('href', p.url + '?add-to-cart=' + p.id + '&quantity=' + q);
        cart.setAttribute('data-quantity', String(q));
        cart.setAttribute('data-price', p.price.toFixed(2));
        cart.textContent = 'Add ' + q + ' to cart';
      } else {
        est.innerHTML = '<span>Estimate</span><small>Pick a garment to see its starting price.</small>';
        cart.hidden = true;
      }
    }

    form.addEventListener('change', function (e) {
      // Three colors is a jersey; six is a swatch book. The fourth tick is
      // refused rather than silently ignored.
      if (e.target.name === 'colors' && vals('colors').length > 3) {
        e.target.checked = false;
        err.textContent = 'Three colors is the most we can work from here. Put anything else in the Pantone field.';
        err.hidden = false;
      }
      if (e.target.name === 'qty_pick') form.qty_custom.value = '';
      if (e.target.name === 'qty_custom' && e.target.value) {
        e.target.value = qty();
        [].forEach.call(form.querySelectorAll('[name="qty_pick"]'), function (x) { x.checked = false; });
      }
      render();
    });
    form.addEventListener('input', function (e) {
      if (['other_colors', 'roster', 'needed_by', 'team', 'notes'].indexOf(e.target.name) >= 0) render();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var missing = [];
      if (!val('product')) missing.push('pick a garment');
      if (!form.elements['form_fields[name]'].value.trim()) missing.push('your name');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.elements['form_fields[email]'].value.trim())) missing.push('a valid email');
      // The quote endpoint rejects a blank phone, so the form has to as well —
      // otherwise the only feedback is a generic failure after the upload.
      if (!form.elements['form_fields[field_f54cfcb]'].value.trim()) missing.push('a phone number');
      if (missing.length) {
        err.textContent = 'Please add ' + missing.join(', ') + '.';
        err.hidden = false;
        err.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      err.hidden = true;

      var lines = spec().filter(function (r) { return r[1]; });
      var p = data.products[val('product')];
      $('[data-fbj-dt-product]').value = p ? p.name : '';
      $('[data-fbj-dt-message]').value =
        'Sent from the Design Your Jerseys tool.\n\n'
        + lines.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n')
        + '\n\nColors above are the tool’s indicative swatches, not a matched value.';

      var btn = $('[data-fbj-dt-send]');
      var was = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Sending…';

      // The trailing slash matters: vercel.json sets trailingSlash, so
      // /api/quote 308s to /api/quote/ and a 308 on a POST re-sends the whole
      // multipart body, artwork file included.
      fetch('/api/quote/', { method: 'POST', body: new FormData(form) })
        .then(function (r) { return r.json().catch(function () { return { success: r.ok }; }); })
        .then(function (d) {
          if (!d || !d.success) throw new Error((d && d.message) || 'that did not go through');
          window.location.href = '/thank-you/';
        })
        .catch(function (x) {
          btn.disabled = false;
          btn.textContent = was;
          err.textContent = 'We could not send this (' + (x.message || 'network error')
            + '). Please try again, or call (213) 449-3746 and we will take the details down.';
          err.hidden = false;
        });
    });

    // /design-your-jersey/?product=<slug> opens on that garment, which is what
    // the product pages' "Design Your Jerseys" buttons link to.
    var want = new URLSearchParams(location.search).get('product');
    if (want) {
      var radio = form.querySelector('[name="product"][value="' + want.replace(/"/g, '') + '"]');
      if (radio) radio.checked = true;
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
