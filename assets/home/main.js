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
