/* W. Shao Laboratory — page effects, layered on top of the content rendered by partials.js and render-*.js.
   This script never rewrites wording. It only:
   - adds the page transition, scroll reveals, scroll-linked motion and canvas effects (assets/js/fx.js),
   - arranges the home page's existing title block and tagline into a full-screen first section,
   - plays the particle-spiral intro once per session on the home page.
   Needs assets/js/fx.js loaded first; styles live in assets/css/effects.css. */
(function () {
  const SECTIONS = ['/home/', '/about/', '/news/', '/research/', '/publications/', '/facility/', '/hiring/', '/fun/', '/widget/unit_conversion/'];
  const page = location.pathname.split('/')[1] || 'home';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = FX.reduce;

  /* ---------- page transition: diamond tiles cover, navigate, then clear on the next page ---------- */
  const wipe = document.createElement('canvas'); wipe.id = 'fx-wipe'; document.body.appendChild(wipe);
  function tiles(progressOf, dur, done) {
    const g = wipe.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    wipe.width = W * dpr; wipe.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(), a = 64;
    const cols = Math.ceil(W / a) + 2, rows = Math.ceil(H / (a / 2)) + 2, span = cols + rows / 2, t0 = performance.now();
    const frame = now => {
      const p = Math.min(1, (now - t0) / dur); g.clearRect(0, 0, W, H); g.fillStyle = paper;
      for (let j = -1; j < rows; j++) for (let i = -1; i < cols; i++) {
        const s = progressOf(p, (i + j / 2) / span); if (s <= 0) continue;
        const cx = i * a + (j % 2 ? a / 2 : 0), cy = j * a / 2, r = a * .52 * s;
        g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); g.fill();
      }
      if (p < 1) requestAnimationFrame(frame); else done && done();
    };
    requestAnimationFrame(frame);
  }
  const cover = (p, o) => FX.ease((p - o * .5) / .5), uncover = (p, o) => 1 - FX.ease((p - o * .5) / .5);
  try { if (sessionStorage.getItem('fx-wipe') === '1') { sessionStorage.removeItem('fx-wipe'); if (!reduce) tiles(uncover, 520, () => wipe.getContext('2d').clearRect(0, 0, wipe.width, wipe.height)); } } catch (e) {}
  // a page restored from the back/forward cache must not come back still covered by the transition
  addEventListener('pageshow', e => { if (e.persisted) wipe.getContext('2d').clearRect(0, 0, wipe.width, wipe.height); });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    // only between this site's own pages (not downloads, external sites or other apps on the same domain)
    if (url.origin !== location.origin || !SECTIONS.some(p => url.pathname.startsWith(p)) || /\.(pdf|png|jpe?g|zip)$/i.test(url.pathname) || (url.pathname === location.pathname && url.hash)) return;
    if (reduce) return;
    e.preventDefault(); try { sessionStorage.setItem('fx-wipe', '1'); } catch (err) {}
    tiles(cover, 420, () => { location.href = url.href; });
  });

  /* ---------- scroll reveal, only for content that starts below the first screen ---------- */
  const REVEAL = '.person-card, .alumni-list > li, .pub-highlight, .pub-list > li, .hiring-list > li, .people-grid > *, .featured-grid > *, .facility-links > li';
  const settle = el => { el.classList.remove('fx-rv', 'in'); el.style.transitionDelay = ''; };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const el = e.target; el.classList.add('in'); io.unobserve(el);
    let left = 2; el.addEventListener('transitionend', function te(ev) { if (ev.target !== el) return; if (--left <= 0) { el.removeEventListener('transitionend', te); settle(el); } });
    setTimeout(() => settle(el), 1500); } }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  let stagger = 0;
  const tag = () => {
    $$(REVEAL).forEach(el => {
      if (el.dataset.fxr || el.closest('.news-card, .media-roller')) return; el.dataset.fxr = '1';
      if (reduce || el.getBoundingClientRect().top < innerHeight * .92) return;    // already on screen: leave it alone
      el.classList.add('fx-rv'); el.style.transitionDelay = (stagger++ % 4) * 70 + 'ms'; io.observe(el);
    });
  };

  /* ---------- watch the DOM: renderers and partials fill content in after load ---------- */
  let queued = false;
  const onDom = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; tag(); }); };
  new MutationObserver(onDom).observe(document.body, { childList: true, subtree: true }); onDom();
  document.addEventListener('click', e => { if (e.target.closest('#theme-toggle')) setTimeout(FX.readColors, 30); });

  /* ---------- scroll-scrubbed motion ----------
     Each registered element gets a target progress from its position in the viewport; the shown value
     eases toward it every frame, so motion trails the scroll a little (the 'weight' you feel).
     Only the CSS 'translate', 'scale', 'opacity' and 'clip-path' properties are written, so the
     elements' own hover 'transform' rules keep working. */
  const scrubs = [];
  const scrub = (el, apply, opts = {}) => { if (!el || el.dataset.fxs || reduce) return; el.dataset.fxs = '1'; scrubs.push({ el, apply, v: 0, range: opts.range || .45, offset: opts.offset || 0, prog: opts.prog }); };
  let lastT = performance.now(), awake = 30;                       // frames to keep running after the last scroll/resize
  const wake = () => { awake = 30; }; addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(64, now - lastT); lastT = now; if (awake <= 0) return;
    const k = 1 - Math.exp(-dt / 160), vh = innerHeight, atBottom = scrollY >= document.documentElement.scrollHeight - vh - 2;
    let moving = false;
    for (const s of scrubs) {
      const r = s.el.getBoundingClientRect(); if (r.bottom < -vh || r.top > vh * 2) continue;
      let target = s.prog ? s.prog(r, vh) : FX.clamp((vh - r.top - s.offset) / (vh * s.range), 0, 1);
      if (!s.prog && (atBottom || r.bottom < vh * .98)) target = 1;   // fully on screen (or page end): finish the entrance
      s.v += (target - s.v) * k; if (Math.abs(target - s.v) < .001) s.v = target; else moving = true;
      s.apply(s.el, s.v, r);
    }
    awake = moving ? 30 : awake - 1;
  })(lastT);
  // standard rise: slides up, grows a touch and fades in as it enters
  const rise = (dist = 70) => (el, v) => { const e = FX.ease(v);
    if (e >= .999) { if (el.style.opacity !== '') { el.style.translate = ''; el.style.scale = ''; el.style.opacity = ''; } return; }
    el.style.translate = `0 ${(1 - e) * dist}px`; el.style.scale = String(.94 + .06 * e); el.style.opacity = String(e); };
  // section titles slide up from behind a mask
  const headline = (el, v) => { const e = FX.ease(v); el.style.clipPath = `inset(0 0 ${(1 - e) * 100}% 0)`; el.style.translate = `0 ${(1 - e) * 28}px`; if (e >= .999) { el.style.clipPath = ''; el.style.translate = ''; } };
  const when = (sel, fn, tries = 60) => { const els = $$(sel); if (els.length) fn(els); else if (tries) setTimeout(() => when(sel, fn, tries - 1), 120); };

  /* ---------- canvas helpers ---------- */
  const main = $('main');
  const bandCanvas = (height) => {
    const c = document.createElement('canvas'); c.className = 'fx-band';
    Object.assign(c.style, { left: '0', top: '0', width: '100%', height: height + 'px' });
    main.prepend(c); return c;
  };
  const textIn = (bottom) => $$('main h1, main h2, main h3, main p, main a, main img, main ul, main .btn, main form').filter(el => { const r = el.getBoundingClientRect(); return r.height && r.top - main.getBoundingClientRect().top < bottom; }).map(textBox);
  // right edge of the actual text (not the block box, which spans the whole container)
  const textRight = els => els.reduce((m, el) => { const r = document.createRange(); r.selectNodeContents(el); return Math.max(m, ...[...r.getClientRects()].map(x => x.right)); }, 0);
  // a stand-in element whose box is the actual text area, so 'quiet zones' do not swallow the empty space beside short lines
  const textBox = el => ({ getBoundingClientRect() { const r = document.createRange(); r.selectNodeContents(el); const rs = [...r.getClientRects()].filter(x => x.width && x.height);
    if (!rs.length || el.tagName === 'IMG') return el.getBoundingClientRect();
    const l = Math.min(...rs.map(x => x.left)), t = Math.min(...rs.map(x => x.top)), ri = Math.max(...rs.map(x => x.right)), b = Math.max(...rs.map(x => x.bottom)); return { left: l, top: t, right: ri, bottom: b }; } });
  const after = (sel, fn, tries = 40) => { const el = $(sel); if (el) fn(el); else if (tries) setTimeout(() => after(sel, fn, tries - 1), 100); };

  /* ---------- per-page effects ---------- */
  if (page === 'home') home();
  if (page === 'news') when('.news-feed__item', newsMotion);
  if (page === 'research') after('.research-intro', researchScroll);
  if (page === 'facility') after('#facility-mosaic', facilityScroll);
  if (page === 'hiring') after('main h1', () => setTimeout(() => {
    const h = Math.max(main.offsetHeight, innerHeight * .8), c = bandCanvas(h);
    const right = textRight($$('main li, main p, main h1'));
    const lat = new FX.Lattice(c, { quiet: textIn(h), a: 44, x0: right - main.getBoundingClientRect().left + 40, y0: 0 }).start();
    requestAnimationFrame(() => requestAnimationFrame(() => { lat.vacancy = [Math.round((lat.W * .8) / lat.a), 1]; }));
  }, 200));
  const BANDS = { research: FX.PolField, publications: FX.Glow, about: FX.Lattice, news: FX.PolField, facility: FX.Glow, fun: FX.PolField };
  if (BANDS[page]) after('main h1', h1 => setTimeout(() => {
    const top = main.getBoundingClientRect().top, hb = h1.getBoundingClientRect().bottom - top;
    const next = $$('main *').map(el => el.getBoundingClientRect()).filter(r => r.height && r.top - top > hb + 4).map(r => r.top - top);
    const band = Math.max(hb + 30, Math.min(...next, hb + 160));                      // just the empty strip around the page title
    const c = bandCanvas(band);
    const opts = { quiet: textIn(band) };
    if (BANDS[page] === FX.Lattice) Object.assign(opts, { x0: h1.getBoundingClientRect().right - main.getBoundingClientRect().left + 80, y0: 0, y1: band, a: 34 });
    new BANDS[page](c, opts).start();
  }, 350));

  /* ---------- home ---------- */
  function home() {
    after('.home-title', title => {
      const tagline = $('.home-intro__hero');
      // first screen: the existing title block and tagline, moved (not changed) into one full-height hero
      const hero = document.createElement('section'); hero.className = 'fx-hero';
      const copy = document.createElement('div'); copy.className = 'container fx-hero__copy';
      main.prepend(hero); hero.appendChild(copy); copy.appendChild(title); if (tagline) copy.appendChild(tagline);
      title.classList.remove('container');
      const c = document.createElement('canvas'); c.className = 'fx-hero__fx'; hero.prepend(c);
      const fit = () => { const n = $('.site-nav'); hero.style.minHeight = `calc(100svh - ${n ? n.offsetHeight : 73}px)`; }; fit(); addEventListener('resize', fit); setTimeout(fit, 400);
      const textEls = () => [...$$('.fx-hero__copy h1, .fx-hero__copy p, .fx-hero__copy .tagline-line')];
      new FX.ImageField(c, {
        src: '/assets/img/publications/2024-science-nanowire.jpg', cropAspect: .9, noDrift: true, quiet: [...textEls().map(textBox), $('.site-nav')],
        box: (W, H) => { if (W < 820) return { l: 12, r: W - 12, t: 12, b: H * .45 }; const l = Math.max(textRight(textEls()) + 60, W * .5); return { l, r: W - 20, t: 16, b: H - 16 }; }
      }).start();
      // leaving the hero: the copy drifts up and fades, the particle field grows and dims
      scrub(hero, (el, v) => { const p = FX.ease(v); copy.style.translate = `0 ${-p * 90}px`; copy.style.opacity = String(1 - p * 1.1); c.style.scale = String(1 + p * .22); c.style.opacity = String(1 - p * .85); },
        { prog: r => FX.clamp(-r.top / (r.height * .9), 0, 1) });
    });
    // latest news, then the gallery: headings unmask, cards rise with a stagger, tiles drift at different speeds
    when('.home-news .section-header h2', hs => hs.forEach(h => scrub(h, headline, { range: .3 })));
    when('.news-featured, .news-more .news-list > li', () => { scrub($('.news-featured'), rise(90)); $$('.news-more .news-list > li').forEach((el, i) => scrub(el, rise(70), { offset: i * 45 })); });
    when('.gallery-mosaic .tile', tiles => {
      $$('main > section .section-header h2').forEach(h => scrub(h, headline, { range: .3 }));
      tiles.forEach((el, i) => { const sp = [0, 40, -25][i % 3];
        scrub(el, (t, v, r) => { const e = FX.ease(FX.clamp(v * 1.6, 0, 1)); const mid = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
          t.style.translate = `0 ${(1 - e) * 80 + mid * sp}px`; t.style.opacity = String(e); t.style.scale = String(.95 + .05 * e); }, { range: .9, offset: (i % 3) * 30 }); });
    });
    smoothScroll();
    intro();
  }

  /* ---------- news: feed items rise in and their photos open as they scroll into view (sidebar unchanged) ---------- */
  function newsMotion(items) {
    // links like /news/#news-5 land before the photos above have loaded, so the story drifts as they arrive.
    // Keep it pinned while the feed is still changing size, until the visitor scrolls or 4 s have passed.
    const target = location.hash && document.getElementById(location.hash.slice(1));
    if (target && target.closest('.news-feed')) {
      const pin = () => target.scrollIntoView({ block: 'start' });
      const ro = new ResizeObserver(pin), stop = () => { ro.disconnect(); ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(e => removeEventListener(e, stop)); };
      ro.observe(target.closest('.news-feed')); pin();
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(e => addEventListener(e, stop, { passive: true }));
      setTimeout(stop, 4000);
    }
    items.forEach(el => {
      const body = el.querySelector('.news-feed__body'), media = el.querySelector('.news-feed__media');
      if (body) scrub(body, rise(50), { range: .35 });
      if (media) scrub(media, (m, v) => { const e = FX.ease(v); m.style.clipPath = `inset(${(1 - e) * 14}% 0 ${(1 - e) * 14}% 0)`; const im = m.querySelector('img'); if (im) im.style.scale = String(1.12 - .12 * e); if (e >= .999) m.style.clipPath = ''; }, { range: .45 });
    });
  }

  /* ---------- research: headings unmask, overview figure settles, project cards rise and their images un-zoom ---------- */
  function researchScroll() {
    $$('main h2.section-heading, .research-intro__subtitle').forEach(h => scrub(h, headline, { range: .3 }));
    $$('.research-intro__layout > div > p').forEach((p, i) => scrub(p, rise(40), { offset: i * 30 }));
    const img = $('.research-intro__img'); if (img) scrub(img, (el, v, r) => { const e = FX.ease(v); const mid = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; el.style.scale = String(.9 + .1 * e); el.style.opacity = String(.2 + .8 * e); el.style.translate = `0 ${mid * -30}px`; }, { range: .6 });
    when('.project-card', cards => cards.forEach((el, i) => { scrub(el, rise(80), { offset: (i % 2) * 60 }); const im = el.querySelector('.project-card__img'); if (im) scrub(im, (m, v) => { m.style.scale = String(1.15 - .15 * FX.ease(v)); }, { range: .7 }); }));
    smoothScroll();
  }

  /* ---------- facility: tiles are revealed by a scanning line, like a microscope raster scan ---------- */
  function facilityScroll() {
    $$('main h2.section-heading').forEach(h => scrub(h, headline, { range: .3 }));
    if (reduce) return; // no scan animation with reduced motion, so no cover: the photos show directly
    when('#facility-mosaic .tile', tiles => tiles.forEach((el, i) => {
      const cover = document.createElement('div'); cover.className = 'fx-scan'; el.appendChild(cover);
      scrub(el, (t, v, r) => { const e = FX.ease(v); cover.style.scale = `1 ${1 - e}`; cover.style.opacity = String(Math.min(1, (1 - e) * 10)); const mid = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; t.style.translate = `0 ${mid * [0, 24, -16][i % 3]}px`; }, { range: .55, offset: (i % 3) * 50 });
    }));
    smoothScroll();
  }

  /* damped wheel scrolling (home, research, facility): each wheel step moves a little less and eases in */
  function smoothScroll() {
    if (reduce || matchMedia('(hover: none)').matches || smoothScroll.on) return; smoothScroll.on = true;
    let target = scrollY, cur = scrollY, raf = 0, last = 0, expect = NaN;
    const max = () => document.documentElement.scrollHeight - innerHeight;
    const scrollable = el => { for (; el instanceof Element && el !== document.body; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return true; } return false; };
    addEventListener('wheel', e => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.target !== document.body && e.target !== document.documentElement && scrollable(e.target)) || $('#fx-intro') || $('.modal-overlay[style*="flex"]') || $('.image-lightbox')) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
      target = FX.clamp(target + FX.clamp(e.deltaY * unit, -innerHeight * .8, innerHeight * .8) * .85, 0, max());
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    }, { passive: false });
    const step = now => {
      const dt = Math.min(64, now - last); last = now; target = Math.min(target, max());
      cur += (target - cur) * (1 - Math.exp(-dt / 120)); if (Math.abs(target - cur) < .5) cur = target;
      expect = Math.round(cur); scrollTo(0, cur);
      raf = cur === target ? 0 : requestAnimationFrame(step);
      if (!raf) setTimeout(() => { if (!raf) expect = NaN; }, 100);
    };
    addEventListener('scroll', () => { if (Math.abs(scrollY - expect) <= 2) return; cancelAnimationFrame(raf); raf = 0; target = cur = scrollY; }, { passive: true });
  }

  /* particle-spiral intro with the exact logo; the two lines are the original splash page's wording */
  async function intro() {
    let seen = false;
    try { seen = sessionStorage.getItem('fx-intro') === '1'; } catch (e) {}
    if (new URLSearchParams(location.search).has('intro')) seen = false;
    if (seen || reduce) return;
    try { sessionStorage.setItem('fx-intro', '1'); } catch (e) {}
    const box = document.createElement('div'); box.id = 'fx-intro';
    box.innerHTML = '<canvas></canvas><div class="fx-lines"><div>W. Shao Laboratory &copy;2026</div><div>where Chemistry meets Light</div></div>';
    document.body.appendChild(box);
    const lines = box.querySelector('.fx-lines');
    let done = false, big = null, spiral = null;
    const navLogo = () => $$('.site-nav__logo').find(el => el.offsetParent !== null);
    const kill = () => { box.remove(); $$('.site-nav__logo').forEach(el => el.style.opacity = ''); };
    const hardStop = setTimeout(() => { done = true; cleanup(); kill(); }, 4800);
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    const skip = e => { if (e && e.cancelable) e.preventDefault(); if (big) big.strokes.forEach(s => { s.style.transition = 'none'; s.style.strokeDashoffset = '0'; }); finish(); spiral && spiral.skip(); };
    function cleanup() { evs.forEach(e => removeEventListener(e, skip, { passive: false })); removeEventListener('resize', skip); }
    evs.forEach(e => addEventListener(e, skip, { passive: false })); addEventListener('resize', skip);
    function finish() {
      if (done) return; done = true; cleanup(); lines.classList.add('hide');
      if (!spiral || !big) { kill(); clearTimeout(hardStop); return; }
      spiral.open();
      const target = navLogo();
      if (target) {
        const to = target.getBoundingClientRect(), from = big.getBoundingClientRect();
        const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2), s = to.width / from.width;
        big.style.transition = 'transform .8s cubic-bezier(.7,0,.2,1)'; big.style.transform = `translate(${dx}px,${dy}px) scale(${s})`;
      }
      setTimeout(() => { FX.finishLogo(big); big.remove(); $$('.site-nav__logo').forEach(el => el.style.opacity = ''); }, 820);
      setTimeout(() => { kill(); clearTimeout(hardStop); }, 1000);
    }
    try {
      spiral = FX.spiralIntro(box.querySelector('canvas'));
      big = await FX.makeLogo('intro-logo'); if (done) return;
      box.appendChild(big);
      Object.assign(big.style, { position: 'fixed', left: '50%', top: '50%', width: '84px', height: '84px', marginLeft: '-42px', marginTop: '-42px', color: 'var(--color-text)', transformOrigin: '50% 50%', display: 'block', zIndex: 2 });
      const hideNav = () => $$('.site-nav__logo').forEach(el => el.style.opacity = '0'); hideNav(); setTimeout(hideNav, 300);
      setTimeout(() => !done && FX.drawLogo(big, 900), 200);
      setTimeout(() => !done && lines.classList.add('show'), 650);
      setTimeout(finish, 1900);
    } catch (e) { done = true; cleanup(); kill(); clearTimeout(hardStop); }
  }
})();
