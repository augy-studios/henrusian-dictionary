// First-visit page tours (docs/page-tour-spec.md). The page dims, one thing on it is lit and a
// chalk arrow runs to it from a line saying what it does. Next moves on, Skip ends it. One tour
// per page: the dictionary (also the welcome) and the Sync with Telegram page. The edge tray's
// "Show me around" button (#tourBtn) replays the tour for the page you are on.
// Plain script, no modules: publishes window.startTour(pageId).
(function () {
  'use strict';

  var KEY_PREFIX = 'henrusian.tour.';
  var PAD = 8;
  var M = 12;
  var EDGE = 20;
  var GAP_MIN = 36;
  var GAP_MAX = 70;
  var CARD_MIN = 220;
  var WAIT_MAX = 8000;

  // tray: true marks a step whose element lives in the edge tray, so the tray is opened for it
  // and put away again for the others.
  var TOURS = {
    home: {
      steps: [
        { el: '.search-wrapper, #searchInput', text: 'Type here to search words, idioms and names.' },
        { el: '.tab-nav', text: 'Switch between Words, Idioms and Names.' },
        { el: '.entry-card', text: 'Tap a card to read it in full, or tap its star to save it.' },
        { el: '#favsBtn', tray: true, text: 'Everything you have starred lives in your favourites.' },
        { el: '#tourBtn', tray: true, text: 'Show me around plays this again. The theme and Telegram sync are in here too.' }
      ]
    },
    link: {
      steps: [
        { el: '#startCard h2, #linkedCard h2', text: 'Pair this browser with Telegram and your favourites follow you to both.' },
        { el: '#startBtn', text: 'Tap here, then press Start in Telegram. That is the whole pairing.' },
        { el: '#homeLink', tray: true, text: 'Back to the dictionary whenever you like.' },
        { el: '#tourBtn', tray: true, text: 'Show me around plays this again. The theme is in here too.' }
      ]
    }
  };

  /* ---- page and seen state ---- */

  function pageId() {
    return /\/link(\.html)?$/.test(location.pathname) ? 'link' : 'home';
  }
  function modalOpen() {
    return !!document.querySelector('.modal-backdrop:not(.hidden)');
  }
  function seen(id) {
    try {
      return localStorage.getItem(KEY_PREFIX + id) === 'done';
    } catch (e) {
      // Broken storage counts every tour as seen, rather than showing one on every visit.
      return true;
    }
  }
  function markSeen(id) {
    try {
      localStorage.setItem(KEY_PREFIX + id, 'done');
    } catch (e) {
      /* shown again next time */
    }
  }

  /* ---- the tray ---- */

  function trayTab() {
    return document.getElementById('trayTab');
  }
  function trayIsOpen() {
    var t = trayTab();
    return !!t && t.getAttribute('aria-expanded') === 'true';
  }
  function setTray(open) {
    var t = trayTab();
    if (!t || trayIsOpen() === open) return;
    if (open && typeof window.setTrayOpen === 'function') return window.setTrayOpen(true);
    if (open && typeof window.openTray === 'function') return window.openTray();
    if (!open && typeof window.setTrayOpen === 'function') return window.setTrayOpen(false);
    if (!open && typeof window.closeTray === 'function') return window.closeTray();
    t.click();
  }

  /* ---- layer ---- */

  var steps = [];
  var at = 0;
  var root = null;
  var page = null;
  var replay = false;
  var trayWasOpen = false;
  var waiting = null;

  function visible(el) {
    if (!el || el.closest('[hidden]') || el.closest('[inert]') || el.closest('.hidden')) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    if (r.right <= 0 || r.left >= innerWidth) return false;
    return getComputedStyle(el).visibility !== 'hidden';
  }
  function find(sel) {
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) if (visible(list[i])) return list[i];
    return null;
  }

  function build() {
    root = document.createElement('div');
    root.className = 'tour';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'tourText');
    root.innerHTML =
      '<div class="tour-hole"></div>' +
      '<svg class="tour-arrow" aria-hidden="true"><defs><filter id="tourChalk"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>' +
      '<path class="tour-line" filter="url(#tourChalk)"/><path class="tour-head" filter="url(#tourChalk)"/></svg>' +
      '<button class="tour-skip" type="button">Skip</button>' +
      '<div class="tour-card"><p id="tourText" class="tour-text" aria-live="polite"></p>' +
      '<div class="tour-foot"><span class="tour-dots" aria-hidden="true"></span><button class="tour-next" type="button">Next</button></div></div>';
    document.body.appendChild(root);
    root.querySelector('.tour-skip').addEventListener('click', end);
    root.querySelector('.tour-next').addEventListener('click', next);
    root.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Escape') end();
      if (e.key === 'ArrowRight') next();
    });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
  }

  function show(i) {
    at = i;
    var s = steps[i];
    setTray(!!s.tray);
    var el = s.target;
    var tall = el.getBoundingClientRect().height > innerHeight * 0.6;
    if (!s.tray) el.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'instant' });
    root.querySelector('.tour-text').textContent = s.text;
    root.querySelector('.tour-dots').innerHTML = steps
      .map(function (_, n) { return '<span' + (n === i ? ' class="on"' : '') + '></span>'; })
      .join('');
    root.querySelector('.tour-next').textContent = i === steps.length - 1 ? 'Done' : 'Next';
    // Placed again for a moment after: the page can still be settling (a font, a tray sliding).
    var until = performance.now() + 700;
    (function follow() {
      place();
      if (root && performance.now() < until) requestAnimationFrame(follow);
    })();
    root.querySelector('.tour-next').focus({ preventScroll: true });
  }

  // Skip sits top right. If that covers the lit element, the card or the
  // title, it tries left of the tray, then the bottom corners, and takes the
  // first spot that is clear. The last resort is top right.
  function placeSkip() {
    if (!root) return;
    var skip = root.querySelector('.tour-skip');
    var hole = root.querySelector('.tour-hole').getBoundingClientRect();
    var card = root.querySelector('.tour-card').getBoundingClientRect();
    var title = document.querySelector('.brand-title');
    var avoid = [hole, card];
    if (title) avoid.push(title.getBoundingClientRect());
    var tray = document.getElementById('tray');
    var trayLeft = tray ? tray.getBoundingClientRect().left : innerWidth;
    var spots = [
      {},
      { right: innerWidth - trayLeft + 4 + 'px' },
      { top: 'auto', bottom: 'max(16px, calc(env(safe-area-inset-bottom) + 12px))' },
      { top: 'auto', bottom: 'max(16px, calc(env(safe-area-inset-bottom) + 12px))', right: 'auto', left: '16px' },
    ];
    function hits(a, b) { return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
    for (var i = 0; i < spots.length; i++) {
      skip.style.top = spots[i].top || '';
      skip.style.bottom = spots[i].bottom || '';
      skip.style.right = spots[i].right || '';
      skip.style.left = spots[i].left || '';
      var sr = skip.getBoundingClientRect();
      if (!avoid.some(function (b) { return hits(sr, b); })) return;
    }
    skip.style.top = skip.style.bottom = skip.style.right = skip.style.left = '';
  }

  function clamp(lo, v, hi) { return Math.max(lo, Math.min(v, Math.max(lo, hi))); }

  function place() {
    placeCard();
    placeSkip();
  }

  function placeCard() {
    if (!root) return;
    var s = steps[at];
    var el = s && s.target;
    if (!el || !el.isConnected) return;
    var r = el.getBoundingClientRect();
    var vw = innerWidth;
    var vh = innerHeight;
    var hole = root.querySelector('.tour-hole').style;
    hole.left = r.left - PAD + 'px';
    hole.top = r.top - PAD + 'px';
    hole.width = r.width + PAD * 2 + 'px';
    hole.height = r.height + PAD * 2 + 'px';
    var v = { left: Math.max(r.left, 0), right: Math.min(r.right, vw), top: Math.max(r.top, 0), bottom: Math.min(r.bottom, vh) };
    var card = root.querySelector('.tour-card');
    card.classList.remove('solid');
    card.style.width = '';
    var cw = card.offsetWidth;
    var ch = card.offsetHeight;
    var room = { below: vh - v.bottom - PAD - M, above: v.top - PAD - M, right: vw - v.right - PAD - M, left: v.left - PAD - M };
    var side = null;
    if (Math.max(room.below, room.above) >= ch + GAP_MIN) side = room.below >= room.above ? 'below' : 'above';
    else {
      var sd = room.right >= room.left ? 'right' : 'left';
      var fit = room[sd] - GAP_MIN;
      if (fit >= Math.min(cw, CARD_MIN)) {
        if (fit < cw) {
          card.style.width = fit + 'px';
          cw = card.offsetWidth;
          ch = card.offsetHeight;
        }
        if (ch <= vh - M * 2) side = sd;
        else card.style.width = '';
      }
    }
    var line = root.querySelector('.tour-line');
    var head = root.querySelector('.tour-head');
    var left, top, sx, sy, tx, ty;
    if (!side) {
      card.classList.add('solid');
      cw = card.offsetWidth;
      ch = card.offsetHeight;
      left = (vw - cw) / 2;
      top = (v.top + v.bottom) / 2 > vh / 2 ? M : vh - ch - M;
      card.style.left = left + 'px';
      card.style.top = top + 'px';
      line.setAttribute('d', '');
      head.setAttribute('d', '');
      return;
    }
    var midX = (v.left + v.right) / 2;
    var midY = (v.top + v.bottom) / 2;
    if (side === 'below' || side === 'above') {
      var gap = clamp(GAP_MIN, room[side] - ch, GAP_MAX);
      left = clamp(M, midX - cw / 2, vw - cw - M);
      top = side === 'below' ? v.bottom + PAD + gap : v.top - PAD - gap - ch;
      top = clamp(M, top, vh - ch - M);
      tx = clamp(v.left + 12, midX, v.right - 12);
      ty = side === 'below' ? v.bottom + PAD + 4 : v.top - PAD - 4;
      sx = clamp(left + 24, tx, left + cw - 24);
      sy = side === 'below' ? top - 6 : top + ch + 6;
    } else {
      var gapS = clamp(GAP_MIN, room[side] - cw, GAP_MAX);
      left = side === 'right' ? v.right + PAD + gapS : v.left - PAD - gapS - cw;
      left = clamp(M, left, vw - cw - M);
      top = clamp(M, midY - ch / 2, vh - ch - M);
      tx = side === 'right' ? v.right + PAD + 4 : v.left - PAD - 4;
      ty = clamp(v.top + 12, midY, v.bottom - 12);
      sx = side === 'right' ? left - 6 : left + cw + 6;
      sy = clamp(top + 16, ty, top + ch - 16);
    }
    card.style.left = left + 'px';
    card.style.top = top + 'px';
    var inX = function (x) { return clamp(EDGE, x, vw - EDGE); };
    var inY = function (y) { return clamp(EDGE, y, vh - EDGE); };
    tx = inX(tx); ty = inY(ty); sx = inX(sx); sy = inY(sy);
    var dx = tx - sx;
    var dy = ty - sy;
    var mx = inX((sx + tx) / 2 - dy * 0.2);
    var my = inY((sy + ty) / 2 + dx * 0.2);
    root.querySelector('.tour-arrow').setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    line.setAttribute('d', 'M' + sx + ',' + sy + ' Q' + mx + ',' + my + ' ' + tx + ',' + ty);
    line.style.setProperty('--len', Math.ceil(line.getTotalLength()) + 10);
    var ang = Math.atan2(ty - my, tx - mx);
    var a1 = ang + Math.PI * 0.8;
    var a2 = ang - Math.PI * 0.8;
    var len = 14;
    head.setAttribute('d', 'M' + (tx + Math.cos(a1) * len) + ',' + (ty + Math.sin(a1) * len) + ' L' + tx + ',' + ty + ' L' + (tx + Math.cos(a2) * len) + ',' + (ty + Math.sin(a2) * len));
  }

  function next() {
    if (at < steps.length - 1) show(at + 1);
    else end();
  }

  function end() {
    if (page && !replay) markSeen(page);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    if (root) root.remove();
    root = null;
    page = null;
    document.body.classList.remove('touring');
    setTray(trayWasOpen);
    var trigger = document.getElementById('tourBtn');
    if (replay && trigger && trigger.offsetParent !== null) trigger.focus({ preventScroll: true });
  }

  function begin(id, isReplay) {
    var def = TOURS[id];
    if (root || !def || modalOpen()) return;
    trayWasOpen = trayIsOpen();
    var needsTray = def.steps.some(function (s) { return s.tray; });
    if (needsTray) setTray(true);
    // Let the tray slide out before measuring what is in it.
    setTimeout(function () {
      if (root || modalOpen()) { setTray(trayWasOpen); return; }
      steps = [];
      def.steps.forEach(function (s) {
        var t = find(s.el);
        if (t) steps.push({ el: s.el, tray: s.tray, text: s.text, target: t });
      });
      if (!steps.length) {
        setTray(trayWasOpen);
        if (!isReplay) markSeen(id);
        return;
      }
      page = id;
      replay = !!isReplay;
      document.body.classList.add('touring');
      build();
      show(0);
    }, needsTray && !trayWasOpen ? 450 : 50);
  }

  function contentReady(id) {
    if (id === 'home') return !!document.querySelector('.entry-card');
    return !!document.querySelector('.sync-card:not([hidden]):not(#loadingCard)');
  }

  function startTour(id) {
    id = id || pageId();
    if (!TOURS[id] || root) return;
    if (id !== pageId()) {
      if (id === 'home') location.href = '/';
      else if (id === 'link') location.href = '/link.html';
      return;
    }
    begin(id, true);
  }
  window.startTour = startTour;

  /* The page's tour the first time, once its content has drawn. */
  function auto() {
    var id = pageId();
    if (seen(id) || !TOURS[id]) return;
    var t0 = Date.now();
    clearInterval(waiting);
    waiting = setInterval(function () {
      if (root) return clearInterval(waiting);
      var ready = contentReady(id);
      var timedOut = Date.now() - t0 > WAIT_MAX;
      if (!ready && !timedOut) return;
      // A dialog is open: wait for it to close rather than lighting something under it.
      if (modalOpen()) {
        if (Date.now() - t0 > 60000) clearInterval(waiting);
        return;
      }
      clearInterval(waiting);
      setTimeout(function () { begin(id, false); }, 500);
    }, 250);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#tourBtn');
    if (!btn || root) return;
    var id = pageId();
    // Give the tray a moment to put itself away first.
    setTimeout(function () { begin(id, true); }, 350);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
