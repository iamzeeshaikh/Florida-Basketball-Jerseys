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

/* ═══════════════════════════════════════════════════════════════════════════
   The tab set — src/lib/product-tabs.js

   WooCommerce's own tabs were anchors to page fragments with no ARIA and no
   keyboard handling. This is the pattern the WAI practices describe: one tab
   stop for the whole strip, arrow keys to move between tabs, Home and End to
   reach the ends, and `aria-selected` kept in step with what is showing.

   Switching also scrolls the top of the strip back into view. The three panels
   are very different heights, so without it the page appears to jump when a
   short panel replaces a long one — the scroll position stays where it was
   while the content under it changes size. `prefers-reduced-motion` turns the
   smooth scroll into an instant one rather than removing it: landing in the
   middle of a panel is a worse outcome than moving without animation.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var root = document.querySelector('[data-fbj-tabs]');
  if (!root) return;

  var tabs = [].slice.call(root.querySelectorAll('[role="tab"]'));
  if (!tabs.length) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function panelFor(tab) { return document.getElementById(tab.getAttribute('aria-controls')); }

  function select(tab, moveFocus, scroll) {
    tabs.forEach(function (t) {
      var on = t === tab;
      var panel = panelFor(t);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
      t.classList.toggle('is-active', on);
      if (!panel) return;
      panel.hidden = !on;
      panel.classList.toggle('is-active', on);
    });
    if (moveFocus) tab.focus();
    if (scroll) {
      var top = root.getBoundingClientRect().top + window.pageYOffset - 90;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { select(tab, false, true); });
    tab.addEventListener('keydown', function (e) {
      var go = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') go = tabs[0];
      else if (e.key === 'End') go = tabs[tabs.length - 1];
      if (!go) return;
      e.preventDefault();
      select(go, true, false);
    });
  });

  /* A link elsewhere on the page may point at a panel that is not showing.
     Open its tab rather than leaving the reader at a hidden element. */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#tab-"]');
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    var tab = tabs.filter(function (t) { return t.getAttribute('aria-controls') === id; })[0];
    if (!tab) return;
    e.preventDefault();
    select(tab, false, true);
  });
})();

/* ═══════════════════════════════════════════════════════════════════════════
   The size chart dialog — src/lib/product-hero.js

   The chart is not copied into the dialog, it is MOVED. Its tabs are switched
   by an inline handler that finds its panels with getElementById, so a second
   copy in the document would give two elements the same id and the dialog's
   tabs would quietly drive the tables behind it. A comment node marks where
   the section lives so it can be put back exactly where it was.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var trigger = document.querySelector('[data-fbj-sizechart]');
  var modal = document.querySelector('[data-fbj-sizechart-modal]');
  if (!trigger || !modal) return;

  var section = document.querySelector('.fbj-psg-wrap');
  if (!section) { trigger.hidden = true; return; }

  var body = modal.querySelector('[data-fbj-sc-body]');
  var dialog = modal.querySelector('.fbj-sc__dialog');
  var home = document.createComment('the size guide lives here when the dialog is closed');
  var returnTo = null;

  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), '
    + 'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function focusables() {
    return [].slice.call(dialog.querySelectorAll(FOCUSABLE))
      .filter(function (el) { return el.offsetParent !== null || el === dialog; });
  }

  function onKey(e) {
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    var list = focusables();
    if (!list.length) { e.preventDefault(); dialog.focus(); return; }
    var first = list[0];
    var last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  function open() {
    returnTo = document.activeElement;
    section.parentNode.insertBefore(home, section);
    body.appendChild(section);
    modal.hidden = false;
    // The page behind a dialog must not scroll under it, and the floating
    // WhatsApp launcher must not sit on top of it. That button is fixed at
    // z-index 2147483000 — deliberately above everything — so it cannot be
    // out-stacked; it is taken out of the way instead, and put back on close.
    document.body.style.overflow = 'hidden';
    document.documentElement.classList.add('fbj-modal-open');
    dialog.focus();
    document.addEventListener('keydown', onKey, true);
  }

  function close() {
    modal.hidden = true;
    document.documentElement.classList.remove('fbj-modal-open');
    if (home.parentNode) {
      home.parentNode.insertBefore(section, home);
      home.parentNode.removeChild(home);
    }
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey, true);
    if (returnTo && returnTo.focus) returnTo.focus();
  }

  trigger.addEventListener('click', open);
  [].slice.call(modal.querySelectorAll('[data-fbj-sc-close]')).forEach(function (el) {
    el.addEventListener('click', close);
  });
})();
