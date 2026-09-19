/*
 * The product hero's behaviour: gallery, lightbox, quantity stepper and the
 * live line total that names the tier the quantity has reached.
 *
 * The tier table is the one in src/lib/prices.js and it is duplicated here
 * because this half runs in the browser. scripts/check-build.mjs asserts the
 * two agree on every product and at every tier boundary — a discount shown on
 * the page that the cart does not honour is worse than no discount at all.
 *
 * No framework, no dependencies, and every control is a real button or input
 * so the keyboard reaches all of it.
 */
(function () {
  'use strict';

  var TIERS = [
    { min: 10, max: 11, off: 0 },
    { min: 12, max: 23, off: 0.05 },
    { min: 24, max: 47, off: 0.10 },
    { min: 48, max: 99, off: 0.15 },
    { min: 100, max: null, off: 0.20 }
  ];
  var MIN = 10;

  function tierFor(qty) {
    var q = Math.max(MIN, Math.floor(Number(qty) || MIN));
    for (var i = 0; i < TIERS.length; i++) {
      if (q >= TIERS[i].min && (TIERS[i].max === null || q <= TIERS[i].max)) return TIERS[i];
    }
    return TIERS[0];
  }

  function tierPrice(base, qty) {
    return Math.round(base * 100 * (1 - tierFor(qty).off)) / 100;
  }

  function money(n) { return '$' + n.toFixed(2); }

  var root = document.querySelector('.fbj-ph');
  if (!root) return;

  /* ── gallery ─────────────────────────────────────────────────────────── */
  var gal = root.querySelector('[data-fbj-gallery]');
  if (gal) {
    var slides = [].slice.call(gal.querySelectorAll('.fbj-gal__slide'));
    var thumbs = [].slice.call(gal.querySelectorAll('.fbj-gal__thumb'));
    var index = 0;

    function show(i) {
      if (!slides.length) return;
      index = (i + slides.length) % slides.length;
      slides.forEach(function (s, n) { s.classList.toggle('is-active', n === index); });
      thumbs.forEach(function (t, n) {
        t.classList.toggle('is-active', n === index);
        if (n === index) t.setAttribute('aria-current', 'true');
        else t.removeAttribute('aria-current');
      });
      if (lbOpen()) paintLightbox();
    }

    thumbs.forEach(function (t) {
      t.addEventListener('click', function () { show(Number(t.dataset.index)); });
    });
    var prev = gal.querySelector('.fbj-gal__nav--prev');
    var next = gal.querySelector('.fbj-gal__nav--next');
    if (prev) prev.addEventListener('click', function () { show(index - 1); });
    if (next) next.addEventListener('click', function () { show(index + 1); });

    // Left/right move the gallery whenever focus is inside it.
    gal.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    });

    /* ── lightbox ──────────────────────────────────────────────────────── */
    var lb = root.querySelector('[data-fbj-lightbox]');
    var lbImg = lb && lb.querySelector('.fbj-lb__img');
    var opener = null;

    function lbOpen() { return lb && !lb.hasAttribute('hidden'); }
    function paintLightbox() {
      if (!lbImg) return;
      var img = slides[index] && slides[index].querySelector('img');
      if (img) lbImg.src = img.getAttribute('data-large') || img.currentSrc || img.src;
    }
    function openLb(from) {
      if (!lb) return;
      opener = from || null;
      paintLightbox();
      lb.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
      var close = lb.querySelector('.fbj-lb__close');
      if (close) close.focus();
    }
    function closeLb() {
      if (!lb) return;
      lb.setAttribute('hidden', '');
      document.body.style.overflow = '';
      if (opener) opener.focus();
    }

    var zoom = gal.querySelector('.fbj-gal__zoom');
    if (zoom) zoom.addEventListener('click', function () { openLb(zoom); });
    if (lb) {
      lb.addEventListener('click', function (e) {
        if (e.target === lb) return closeLb();
        if (e.target.closest('.fbj-lb__close')) return closeLb();
        if (e.target.closest('.fbj-lb__nav--prev')) return show(index - 1);
        if (e.target.closest('.fbj-lb__nav--next')) return show(index + 1);
      });
      document.addEventListener('keydown', function (e) {
        if (!lbOpen()) return;
        if (e.key === 'Escape') closeLb();
        else if (e.key === 'ArrowLeft') show(index - 1);
        else if (e.key === 'ArrowRight') show(index + 1);
      });
    }
  }

  /* ── quantity, live total and the tier it lands in ───────────────────── */
  var form = root.querySelector('[data-fbj-add-form]');
  var live = root.querySelector('[data-fbj-total]');
  var tierList = root.querySelector('.fbj-buy__tiers');
  if (!form || !live) return;

  var input = form.querySelector('.fbj-qty__input');
  var addLink = form.querySelector('[data-fbj-add]');
  var base = parseFloat(live.getAttribute('data-base') || root.getAttribute('data-price') || '0');
  var unit = live.getAttribute('data-unit') || 'pieces';
  var one = live.getAttribute('data-one') || 'piece';

  function qty() {
    var v = parseInt(input.value, 10);
    if (!v || v < MIN) v = MIN;
    if (v > 9999) v = 9999;
    return v;
  }

  function paint() {
    var q = qty();
    var t = tierFor(q);
    var each = tierPrice(base, q);
    var total = Math.round(each * 100 * q) / 100;

    var html = q + ' ' + (q === 1 ? one : unit) + ' &times; ';
    if (t.off > 0) html += '<del>' + money(base) + '</del> ';
    html += money(each) + ' = <strong>' + money(total) + '</strong>';
    if (t.off > 0) {
      html += ' <span class="fbj-buy__tierlabel">&middot; ' + Math.round(t.off * 100)
        + '% team discount applied</span>';
    } else {
      html += ' <span class="fbj-buy__tierlabel">&middot; save 5% from 12 ' + unit + '</span>';
    }
    live.innerHTML = html;

    if (tierList) {
      [].slice.call(tierList.children).forEach(function (li, i) {
        li.classList.toggle('is-current', TIERS[i] === t);
      });
    }

    var minus = form.querySelector('[data-step="-1"]');
    if (minus) minus.disabled = q <= MIN;

    // cart.js owns adding to the cart. It reads data-quantity off the link and
    // then follows e-redirect, so keeping the attribute in step is the whole
    // integration — a second add() here would run alongside its listener and
    // put the quantity in the cart twice.
    if (addLink) {
      addLink.setAttribute('data-quantity', String(q));
      addLink.setAttribute('href', addLink.getAttribute('href')
        .replace(/quantity=\d+/, 'quantity=' + q));
    }
  }

  [].slice.call(form.querySelectorAll('.fbj-qty__btn')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      input.value = String(Math.max(MIN, qty() + Number(btn.dataset.step)));
      paint();
    });
  });
  input.addEventListener('input', paint);
  input.addEventListener('change', function () { input.value = String(qty()); paint(); });

  /* ── description clamp ───────────────────────────────────────────────── */
  var desc = root.querySelector('[data-fbj-clamp]');
  if (desc) {
    var more = desc.querySelector('.fbj-buy__more');
    var text = desc.querySelector('.fbj-buy__desc-text');
    if (more && text && text.scrollHeight <= text.clientHeight + 4) {
      more.hidden = true;
      desc.classList.add('is-open');
    } else if (more) {
      more.addEventListener('click', function () {
        var open = desc.classList.toggle('is-open');
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
        more.textContent = open ? 'Read less' : 'Read more';
      });
    }
  }

  paint();
})();
