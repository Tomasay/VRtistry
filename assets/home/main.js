// VRtistry home page: hero video controls, the phone clip, and the logo that draws itself in.
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function whenVisible(el, options, onChange) {
    if (!('IntersectionObserver' in window)) { onChange(true); return; }
    new IntersectionObserver(function (entries) {
      onChange(entries[entries.length - 1].isIntersecting);
    }, options).observe(el);
  }

  // ── Hero video ────────────────────────────────────────
  var hero = document.querySelector('.hero__video');
  var videoToggle = document.querySelector('[data-video-toggle]');
  var soundToggle = document.querySelector('[data-sound-toggle]');

  if (hero) {
    var userPaused = reduceMotion;   // reduced motion: start on the poster, play is one tap away
    var heroInView = true;

    var syncHero = function () {
      var shouldPlay = heroInView && !userPaused && !document.hidden;
      if (shouldPlay) {
        var p = hero.play();
        if (p && p.catch) p.catch(function () {});
      } else {
        hero.pause();
      }
    };

    var showPaused = function () {
      videoToggle.setAttribute('aria-pressed', String(userPaused));
      videoToggle.setAttribute('aria-label', userPaused ? 'Play video' : 'Pause video');
    };

    videoToggle.addEventListener('click', function () {
      userPaused = !userPaused;
      showPaused();
      syncHero();
    });

    soundToggle.addEventListener('click', function () {
      hero.muted = !hero.muted;
      if (!hero.muted && userPaused) { userPaused = false; showPaused(); }
      syncHero();
      soundToggle.setAttribute('aria-pressed', String(!hero.muted));
      soundToggle.setAttribute('aria-label', hero.muted ? 'Turn sound on' : 'Turn sound off');
    });

    // Don't play (or make noise) for a hero nobody is looking at.
    whenVisible(hero, { threshold: 0.15 }, function (visible) {
      heroInView = visible;
      syncHero();
    });
    document.addEventListener('visibilitychange', syncHero);

    showPaused();
    syncHero();
  }

  // ── Tilt to look around (phones) ──────────────────────
  // On a portrait phone the footage is cropped to about a third of its width. Tilting the
  // phone left or right slides the crop the same way, like turning a viewfinder.
  (function () {
    if (!hero || reduceMotion || !('DeviceOrientationEvent' in window)) return;
    if (!window.matchMedia('(pointer: coarse)').matches) return;

    var REST = 0.36;       // where the crop sits untilted; matches object-position in the CSS
    var REACH = 0.16;      // how far a full tilt moves it each way, as a share of the hidden width
    var FULL_TILT = 18;    // degrees of tilt that reach the end of the travel
    var EASE_MS = 140;     // the crop eases after the phone; it never snaps to a reading

    var box = hero.parentElement;
    var askChip = document.querySelector('[data-tilt-ask]');
    var hidden = 0;        // px of video off screen
    var panning = false;
    var zero = null;       // the tilt the phone was held at when the first reading arrived
    var target = 0, current = 0, raf = 0, last = 0;

    var place = function () {
      hero.style.transform = 'translate3d(' + (-(REST + current * REACH) * hidden).toFixed(1) + 'px,0,0)';
    };

    var layout = function () {
      var w = box.clientWidth, h = box.clientHeight;
      var videoW = Math.round(h * 16 / 9);
      hidden = Math.max(0, videoW - w);
      panning = zero !== null && hidden > 0 && w < h;   // portrait only: gamma is left-right there
      hero.classList.toggle('hero__video--pan', panning);
      hero.style.width = panning ? videoW + 'px' : '';
      if (panning) place(); else hero.style.transform = '';
    };

    var step = function (now) {
      raf = 0;
      var dt = Math.min(64, now - last);
      last = now;
      current += (target - current) * (1 - Math.exp(-dt / EASE_MS));
      if (Math.abs(target - current) < 0.002) current = target;
      place();
      if (current !== target && panning && heroInView) raf = requestAnimationFrame(step);
    };

    var onTilt = function (e) {
      if (e.gamma === null || e.gamma === undefined) return;
      if (zero === null) {
        zero = e.gamma;
        if (askChip) askChip.hidden = true;
        layout();
      }
      if (!panning) return;
      // Right edge away from you looks left, so the picture travels right.
      target = -Math.max(-1, Math.min(1, (e.gamma - zero) / FULL_TILT));
      if (!raf && heroInView) {
        last = performance.now();
        raf = requestAnimationFrame(step);
      }
    };

    window.addEventListener('deviceorientation', onTilt);
    window.addEventListener('resize', layout);

    // Android reports tilt straight away. iOS reports nothing until the visitor allows it,
    // and will only ask from a tap. Chrome has requestPermission too and grants it unasked,
    // so the test for "must ask" is that asking now, with no tap, is refused.
    if (typeof DeviceOrientationEvent.requestPermission !== 'function') return;

    var asking = false;
    var ask = function () {
      if (asking) return;
      asking = true;
      DeviceOrientationEvent.requestPermission().then(function () {
        // granted: readings start and the first one hides the button. Denied: stop offering.
        if (askChip) askChip.hidden = true;
      }).catch(function () { asking = false; });
    };

    var offer = function () {
      if (zero !== null) return;
      if (askChip) {
        askChip.hidden = false;
        askChip.addEventListener('click', ask);
      }
      box.addEventListener('click', function (e) {
        if (!e.target.closest('a, button')) ask();
      });
    };

    DeviceOrientationEvent.requestPermission().then(function (state) {
      if (state !== 'granted') offer();
    }, offer);
  })();

  // ── Clips that play only while on screen ──────────────
  Array.prototype.forEach.call(document.querySelectorAll('video[data-autoplay]'), function (clip) {
    if (reduceMotion) { clip.controls = true; return; }
    whenVisible(clip, { threshold: 0.25 }, function (visible) {
      if (visible) {
        var p = clip.play();
        if (p && p.catch) p.catch(function () {});
      } else {
        clip.pause();
      }
    });
  });

  // ── Logo: draws itself in once, then idles ────────────
  // logo-sheet.webp is a 6-column grid of 640x389 cells: frames 0-24 are the draw-in,
  // 24-28 the idle loop, both authored at 12 fps.
  var canvas = document.querySelector('canvas.logo');
  if (canvas) {
    var ctx = canvas.getContext('2d');
    var CELL_W = 640, CELL_H = 389, COLS = 6;
    var LAST = 28, IDLE_FROM = 24, FRAME_MS = 1000 / 12;
    var sheet = null, ready = false, visible = false;
    var frame = 0, lastTime = 0, raf = 0;

    var draw = function (i) {
      ctx.clearRect(0, 0, CELL_W, CELL_H);
      ctx.drawImage(sheet, (i % COLS) * CELL_W, Math.floor(i / COLS) * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    };

    var tick = function (now) {
      raf = 0;
      if (!visible) return;
      if (now - lastTime >= FRAME_MS) {
        lastTime = now;
        draw(frame);
        frame = frame < LAST ? frame + 1 : IDLE_FROM;
      }
      raf = requestAnimationFrame(tick);
    };

    var run = function () {
      if (!ready || !visible) return;
      if (reduceMotion) { draw(LAST); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    };

    // Fetch the sheet shortly before the section arrives, not with the page.
    whenVisible(canvas, { rootMargin: '800px 0px' }, function (near) {
      if (!near || sheet) return;
      sheet = new Image();
      sheet.onload = function () { ready = true; run(); };
      sheet.src = 'img/logo-sheet.webp';
    });

    whenVisible(canvas, { threshold: 0.6 }, function (v) {
      visible = v;
      run();
    });
  }
})();
