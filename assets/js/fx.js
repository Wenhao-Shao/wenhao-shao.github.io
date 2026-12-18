/* W. Shao Laboratory — canvas effects (particles, lattice, polarization field, intro spiral, logo reveal).
   Each effect is a small class with start(); assets/js/effects.js decides which page uses which.
   Rules shared by all effects:
   - effects fade out behind text ("quiet zones") so copy stays readable
   - animation pauses when the canvas is off screen or the tab is hidden
   - prefers-reduced-motion draws a single static frame
   - colours come from CSS variables (--fx, --fx-accent, --fx-accent-2, --paper) so both themes work */
(function () {
  const FX = {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none)').matches;
  const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  FX.reduce = reduce; FX.ease = ease; FX.clamp = clamp;

  /* ---------- theme colours ---------- */
  let COLORS = {};
  FX.readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    COLORS = { ink: cs.getPropertyValue('--fx').trim(), accent: cs.getPropertyValue('--fx-accent').trim(), accent2: cs.getPropertyValue('--fx-accent-2').trim() };
  };
  FX.readColors();
  /* additive blending makes points glow on the dark theme; on the light theme it would wash out, so it is skipped */
  const isDark = () => document.documentElement.dataset.theme !== 'light';
  const blend = g => { g.globalCompositeOperation = isDark() ? 'lighter' : 'source-over'; };
  const unblend = g => { g.globalCompositeOperation = 'source-over'; };

  /* ---------- shared pointer (client coordinates) ---------- */
  const pointer = { x: -1e4, y: -1e4, active: false };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; } }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.active = false; });

  /* ---------- base class: canvas sizing, visibility, quiet zones, cursor tracking ---------- */
  class Effect {
    constructor(canvas, opts = {}) {
      this.c = canvas; this.g = canvas.getContext('2d'); this.opts = opts;
      this.quietEls = opts.quiet || []; this.quiet = [];
      this.visible = true; this.t0 = performance.now(); this.raf = 0;
      this.mx = -1e4; this.my = -1e4; this.hover = 0;
      this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting; }, { rootMargin: '100px' });
    }
    start() {
      addEventListener('resize', () => this.resize()); this.io.observe(this.c); this.resize();
      if (reduce) { this.draw(performance.now(), 1e6); return this; }
      const loop = t => { this.raf = requestAnimationFrame(loop); if (!this.visible || document.hidden) return; this.tick(t); };
      this.raf = requestAnimationFrame(loop); return this;
    }
    resize() {
      const r = this.c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      if (r.width === this.W && Math.abs(r.height - this.H) < 120 && this.W) { this.cacheQuiet(); return; } // ignore mobile URL-bar jitter
      this.W = r.width; this.H = r.height; this.c.width = r.width * dpr; this.c.height = r.height * dpr;
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0); this.cacheQuiet(); if (this.init) this.init();
      if (reduce) this.draw(performance.now(), 1e6);
    }
    cacheQuiet() {
      const cr = this.c.getBoundingClientRect();
      this.quiet = this.quietEls.filter(Boolean).map(el => { const r = el.getBoundingClientRect(); return { l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top }; });
    }
    /* 0 inside a text block, rising to 1 about 120px away */
    q(x, y) {
      let m = 1;
      for (const z of this.quiet) {
        const dx = Math.max(z.l - 28 - x, 0, x - z.r - 28), dy = Math.max(z.t - 28 - y, 0, y - z.b - 28);
        m = Math.min(m, clamp(Math.hypot(dx, dy) / 120, 0, 1));
      }
      return m;
    }
    tick(t) {
      const cr = this.c.getBoundingClientRect();
      const tx = pointer.x - cr.left, ty = pointer.y - cr.top;
      const inside = pointer.active && tx > 0 && ty > 0 && tx < this.W && ty < this.H && this.q(tx, ty) > .2;
      this.hover += ((inside ? 1 : 0) - this.hover) * .06;
      if (this.mx < -1e3) { this.mx = tx; this.my = ty; }
      this.mx += (tx - this.mx) * .1; this.my += (ty - this.my) * .1;
      if (touch && !this.opts.noDrift) { // gentle autonomous drift instead of a cursor
        this.hover = .7; this.mx = this.W * (.7 + .15 * Math.sin(t * .00025)); this.my = this.H * (.45 + .2 * Math.sin(t * .00018));
      }
      this.draw(t, t - this.t0);
    }
  }

  /* ---------- Lattice: corner-sharing octahedra in n=2 Ruddlesden-Popper slabs ----------
     Octahedra are drawn through shared vertices, so tilting never breaks corner-sharing.
     Neighbouring octahedra tilt in opposite senses (out-of-phase rotation).
     Between slabs: an organic bilayer (two interdigitating chains), next slab shifted by a/2.
     opts: x0 (left edge of the lattice area), y0 / y1 (optional top / bottom), a (cell size), vacancy [column, layer]. */
  class Lattice extends Effect {
    constructor(c, o) { super(c, o); this.a = o.a || 38; this.vacancy = o.vacancy || null; }
    region(x, y) {
      const o = this.opts;
      return clamp((x - o.x0) / 160, 0, 1) * clamp((y - (o.y0 || 0)) / 50, 0, 1) * (o.y1 ? clamp((o.y1 - y) / 60, 0, 1) : 1);
    }
    draw(t, el) {
      const g = this.g, W = this.W, H = this.H, a = this.a, h = a / 2, ink = COLORS.ink, acc = COLORS.accent;
      g.clearRect(0, 0, W, H); blend(g);
      const rowsPer = 3, cols = Math.ceil(W / a) + 3, rows = Math.ceil(H / a) + 3, hov = this.hover;
      const amp = .42 * hov, sig2 = 2 * 105 * 105, mx = this.mx, my = this.my, still = reduce ? 0 : 1;
      const strain = (i, j) => amp * Math.exp(-((i * a - mx) ** 2 + (j * a - my) ** 2) / sig2); // cursor-driven part only
      const th = (i, j) => strain(i, j) + .035 * still * Math.sin(t * .0005 + i * .45 + j * .3);
      g.lineWidth = 1;
      for (let j = 0; j < rows; j++) {
        const L = Math.floor(j / rowsPer), slot = j % rowsPer, off = (L % 2) * h;
        const appear = ease((el - L * 170) / 520), drop = (1 - appear) * -14;
        if (appear <= 0) continue;
        if (slot === 2) { // organic bilayer
          for (let i = -1; i < cols; i++) {
            for (const side of [0, 1]) {
              // ammonium heads sit in the pocket between terminal halides, i.e. offset by a/2 from the apical vertex
              const x0 = i * a + h + (side ? ((L + 1) % 2) * h : off), y0 = side ? (j + 1) * a - h : j * a - h, dir = side ? -1 : 1;
              const al = .2 * appear * this.region(x0, y0 + dir * a * .3) * this.q(x0, y0 + dir * a * .3);
              if (al < .01) continue;
              g.strokeStyle = `rgba(${ink},${al})`; g.beginPath(); g.moveTo(x0, y0 + drop);
              for (let k = 1; k <= 4; k++) g.lineTo(x0 + (k % 2 ? 3.5 : -3.5), y0 + drop + dir * k * a * .14);
              g.stroke();
            }
          }
          continue;
        }
        for (let i = -1; i < cols; i++) {
          const cx = i * a + off, cy = j * a + drop;
          const al = this.region(cx, cy) * this.q(cx, cy) * appear;
          if (al < .01) continue;
          if (this.vacancy && L === this.vacancy[1] && slot === 0 && i === this.vacancy[0]) { this.drawVacancy(cx, cy, t, al); continue; }
          const s = ((i + j) % 2 === 0) ? 1 : -1;
          const rx = cx + h, ry = cy + s * h * Math.sin(th(i + .5, j));
          const lx = cx - h, ly = cy - s * h * Math.sin(th(i - .5, j));
          const tx = cx + s * h * Math.sin(th(i, j - .5)), ty = cy - h;
          const bx = cx - s * h * Math.sin(th(i, j + .5)), by = cy + h;
          const heat = clamp((strain(i, j) / .42 - .3) * 1.7, 0, 1); // octahedra near the cursor turn accent
          g.beginPath(); g.moveTo(tx, ty); g.lineTo(rx, ry); g.lineTo(bx, by); g.lineTo(lx, ly); g.closePath();
          if (heat > .05) { g.fillStyle = `rgba(${acc},${.13 * heat * al})`; g.fill(); }
          g.lineWidth = heat > .05 ? 1 + .6 * heat : 1;
          g.strokeStyle = heat > .05 ? `rgba(${acc},${(.4 + .5 * heat) * al})` : `rgba(${ink},${.36 * al})`; g.stroke(); g.lineWidth = 1;
          g.fillStyle = `rgba(${ink},${.45 * al})`; g.fillRect((tx + bx) / 2 - 1, (ly + ry) / 2 - 1, 2, 2);
          if (slot === 0) { // A-site cation in the cage between the two octahedral rows
            g.strokeStyle = `rgba(${ink},${.22 * al})`; g.beginPath(); g.arc(cx + h, cy + h, 2.4, 0, 6.283); g.stroke();
          }
        }
      }
      unblend(g);
    }
    drawVacancy(cx, cy, t, al) {
      const g = this.g, h = this.a / 2, k = reduce ? .6 : .5 + .5 * Math.sin(t * .0022);
      g.save(); g.setLineDash([3, 4]);
      g.strokeStyle = `rgba(${COLORS.accent},${(.35 + .5 * k) * al})`; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(cx, cy - h); g.lineTo(cx + h, cy); g.lineTo(cx, cy + h); g.lineTo(cx - h, cy); g.closePath(); g.stroke();
      g.restore(); g.lineWidth = 1;
    }
  }
  FX.Lattice = Lattice;

  /* ---------- Glow: molecules that light up as the cursor passes, then fade (afterglow) ----------
     Warm, low-saturation colours only. A few molecules also light up on their own so the field
     is alive without a cursor (touch screens, idle). The field stays out of the text area. */
  class Glow extends Effect {
    init() {
      const n = Math.min(1700, Math.floor(this.W * this.H / 760)); this.P = [];
      for (let i = 0; i < n; i++) this.P.push({ x: Math.random() * this.W, y: Math.random() * this.H, e: 0, ph: Math.random() * 6.283, h: Math.random() });
      this.streaks = []; this.last = 0;
    }
    region(x, y) {
      const W = this.W, H = this.H;
      if (W < 900) return clamp((H * .5 - y) / 90, 0, 1) * clamp((y - 80) / 40, 0, 1);
      return clamp((x - W * .42) / 220, 0, 1);
    }
    draw(t, el) {
      const g = this.g, W = this.W, H = this.H, dt = Math.min(50, t - (this.last || t) || 16); this.last = t;
      g.clearRect(0, 0, W, H); blend(g);
      const intro = ease(el / 1300), cx = W * .72, cy = H * .5, sweep = (el - 1000) / 1000 * W * 1.3;
      const c1 = COLORS.accent, c2 = COLORS.accent2, ink = COLORS.ink, hov = this.hover;
      if (!reduce && Math.random() < dt / 32) { const p = this.P[(Math.random() * this.P.length) | 0]; p.e = Math.max(p.e, .55); } // occasional blinking, frame-rate independent
      for (const p of this.P) {
        const x = cx + (p.x - cx) * intro + Math.sin(t * .0003 + p.ph) * 2.5, y = cy + (p.y - cy) * intro + Math.cos(t * .00035 + p.ph) * 2.5;
        const reg = this.region(x, y) * this.q(x, y); if (reg < .02) continue;
        if (hov > .3) { const d2 = (x - this.mx) ** 2 + (y - this.my) ** 2; if (d2 < 12100) p.e = Math.max(p.e, (1 - d2 / 12100) * hov); }
        if (!reduce && el > 1000 && el < 2300 && Math.abs(x - sweep) < 26) p.e = Math.max(p.e, .6);
        if (p.e > .02) {
          const col = p.h < .55 ? c1 : c2, a = p.e * reg;
          g.fillStyle = `rgba(${col},${a * .11})`; g.beginPath(); g.arc(x, y, 3 + 8 * p.e, 0, 6.283); g.fill();
          g.fillStyle = `rgba(${col},${a * .9})`; g.beginPath(); g.arc(x, y, 1 + 1.4 * p.e, 0, 6.283); g.fill();
          if (!reduce && p.e > .8 && Math.random() < .015 && this.streaks.length < 40) { const an = Math.random() * 6.283; this.streaks.push({ x, y, vx: Math.cos(an) * 2.2, vy: Math.sin(an) * 2.2, col, l: 1 }); }
          p.e *= Math.exp(-dt / 1100);
        } else { g.fillStyle = `rgba(${ink},${.3 * reg * intro})`; g.fillRect(x, y, 1.3, 1.3); }
      }
      g.lineWidth = 1;
      for (const s of this.streaks) { s.x += s.vx * dt / 16; s.y += s.vy * dt / 16; s.l -= .02 * dt / 16; const a = s.l * .35 * this.region(s.x, s.y) * this.q(s.x, s.y); g.strokeStyle = `rgba(${s.col},${a})`; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * 5, s.y - s.vy * 5); g.stroke(); }
      this.streaks = this.streaks.filter(s => s.l > 0);
      unblend(g);
    }
  }
  FX.Glow = Glow;

  /* ---------- ImageField: a real micrograph drawn in particles that react to the cursor ----------
     Particles sit on the bright features of the image (e.g. nanowires). The cursor pushes them
     aside and they light up; a spring pulls them home. On load they fly in from depth.
     opts: src, box(W, H) -> {l, r, t, b} area to fill, cropAspect (height/width of the image crop). */
  class ImageField extends Effect {
    constructor(c, o) { super(c, o); this.pts = []; this.ready = false; this.load(o.src); }
    load(src) {
      const img = new Image(); img.src = src;
      img.onload = () => {
        // crop the centre of the micrograph so individual wires are large enough to read as lines
        const sw = img.width * .62, sh = Math.min(img.height, sw * (this.opts.cropAspect || 1)), sx0 = (img.width - sw) / 2, sy0 = (img.height - sh) / 2;
        const w = 320, hgt = Math.round(w * sh / sw), cv = document.createElement('canvas');
        cv.width = w; cv.height = hgt; const x = cv.getContext('2d'); x.drawImage(img, sx0, sy0, sw, sh, 0, 0, w, hgt);
        const d = x.getImageData(0, 0, w, hgt).data, lum = new Float32Array(w * hgt);
        for (let i = 0; i < w * hgt; i++) lum[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2];
        const sorted = [...lum].sort((p, q) => q - p), cut = sorted[Math.floor(sorted.length * .16)], top = sorted[0] || 1, cand = [];
        for (let k = 0; k < lum.length; k++) if (lum[k] >= cut) cand.push([(k % w + Math.random()) / w - .5, ((Math.floor(k / w) + Math.random()) / hgt - .5) * hgt / w, lum[k] / top]);
        for (let i = 0; i < 5200 && cand.length; i++) {
          const p = cand[(Math.random() * cand.length) | 0];
          this.pts.push({ u: p[0], v: p[1], w: p[2], x: 0, y: 0, vx: 0, vy: 0, e: 0, sx: (Math.random() - .5) * 3, sy: (Math.random() - .5) * 3, sz: 300 + Math.random() * 2400, init: false });
        }
        this.ready = true; if (reduce) this.draw(performance.now(), 1e6);
      };
    }
    draw(t, el) {
      const g = this.g, W = this.W, H = this.H; g.clearRect(0, 0, W, H); if (!this.ready) return; blend(g);
      const b = this.opts.box(W, H), cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2, S = b.r - b.l, hw = (b.r - b.l) / 2, hh = (b.b - b.t) / 2;
      const intro = reduce ? 1 : ease(el / 1500), ink = COLORS.ink, acc = COLORS.accent;
      const R = 130, R2 = R * R, hov = this.hover, mx = this.mx, my = this.my, dark = isDark();
      for (const p of this.pts) {
        const hx = cx + p.u * S, hy = cy + p.v * S;
        if (!p.init) { p.x = hx; p.y = hy; p.init = true; }
        // spring toward home, pushed by the cursor
        let fx = (hx - p.x) * .045, fy = (hy - p.y) * .045;
        if (hov > .05) {
          const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
          if (d2 < R2) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * 5.5 * hov; fx += dx / d * f; fy += dy / d * f; p.e = Math.max(p.e, (1 - d / R) * hov); }
        }
        if (!reduce) { p.vx = (p.vx + fx) * .82; p.vy = (p.vy + fy) * .82; p.x += p.vx; p.y += p.vy; } else { p.x = hx; p.y = hy; }
        // fly in from depth during the intro
        const z = p.sz * (1 - intro), per = 700 / (700 + z);
        const X = cx + ((p.x - cx) + p.sx * W * (1 - intro)) * per, Y = cy + ((p.y - cy) + p.sy * H * (1 - intro)) * per;
        const edge = clamp((1 - Math.hypot((hx - cx) / hw, (hy - cy) / hh)) / .3, 0, 1); // elliptical vignette inside the box
        const al0 = edge * this.q(X, Y) * (.25 + .75 * intro); if (al0 < .01) continue;
        const base = (.32 + .55 * p.w) * al0;
        if (p.e > .03) {
          const a = p.e * al0;
          if (dark) { g.fillStyle = `rgba(${acc},${a * .12})`; g.beginPath(); g.arc(X, Y, 6 * p.e + 2, 0, 6.283); g.fill(); }
          g.fillStyle = `rgba(${acc},${Math.min(1, base + a * .7)})`; g.fillRect(X - .9, Y - .9, 2.1, 2.1);
          p.e *= .955;
        } else if (dark) { g.fillStyle = `rgba(${ink},${base})`; g.fillRect(X - .6, Y - .6, 1.4, 1.4); }
        else { g.fillStyle = `rgba(${ink},${Math.min(1, base * 1.3)})`; g.fillRect(X - .9, Y - .9, 1.8, 1.8); }
      }
      unblend(g);
    }
  }
  FX.ImageField = ImageField;

  /* ---------- PolField: a map of short dashes, like a polarization image ----------
     Angles follow a slow smooth field plus scroll; near the cursor they align around it (a vortex). */
  class PolField extends Effect {
    init() { this.cells = []; const s = 22; for (let y = s; y < this.H; y += s) for (let x = s; x < this.W; x += s) this.cells.push({ x: x + (Math.random() - .5) * 6, y: y + (Math.random() - .5) * 6, a: 0 }); }
    draw(t, el) {
      const g = this.g, W = this.W, H = this.H, ink = COLORS.ink, acc = COLORS.accent; g.clearRect(0, 0, W, H); blend(g);
      const sc = scrollY * .004, intro = ease(el / 1000), hov = this.hover; g.lineWidth = 1.1;
      for (const c of this.cells) {
        const reg = W < 900 ? clamp((H * .45 - c.y) / 60, 0, 1) : clamp((c.x - W * .5) / 160, 0, 1);
        const al0 = reg * this.q(c.x, c.y) * intro; if (al0 < .01) continue;
        let a = Math.sin(c.x * .006 + t * .00015) + Math.cos(c.y * .007 - t * .0001) + sc;
        const dx = c.x - this.mx, dy = c.y - this.my, d = Math.hypot(dx, dy), w = hov * Math.exp(-d * d / (2 * 140 * 140));
        // polarization orientation is pi-periodic: blend and ease along the shortest path mod pi
        const vort = Math.atan2(dy, dx) + Math.PI / 2, wrap = v => ((v % Math.PI) + 1.5 * Math.PI) % Math.PI - Math.PI / 2;
        a = a + wrap(vort - a) * w;
        c.a += wrap(a - c.a) * (reduce ? 1 : .15);
        const len = 6 + 3 * w;
        g.strokeStyle = w > .15 ? `rgba(${acc},${(.4 + .55 * w) * al0})` : `rgba(${ink},${.36 * al0})`;
        g.beginPath(); g.moveTo(c.x - Math.cos(c.a) * len, c.y - Math.sin(c.a) * len); g.lineTo(c.x + Math.cos(c.a) * len, c.y + Math.sin(c.a) * len); g.stroke();
      }
      unblend(g);
    }
  }
  FX.PolField = PolField;

  /* ---------- Logo: the exact lab logo path, loaded from the original SVG file ----------
     The visible shape is never redrawn. A mask of six strokes (one per logo stroke group) is
     animated so the original filled path appears piece by piece; at rest there is no mask at all. */
  const LOGO_SRC = '/assets/icons/SWH_logo.svg';
  const MASK_STROKES = [ // centre-lines in the SVG's root viewBox units, used only as a reveal mask
    'M7.98 13.7L7.98 109.5', 'M124.3 12.5L124.3 109.5', 'M7.98 58.2L124.3 58.2',
    'M7.98 109.5L66.15 59.3L124.3 109.5', 'M98.1 38.8L86.7 16.4L46.8 16.4L36.5 36.5L47.4 57.5', 'M37.6 85.5L47.9 107.2L88.96 107.2L98.1 87.8'
  ];
  let logoData = null, logoId = 0;
  const loadLogo = async () => {
    if (logoData) return logoData;
    const txt = await (await fetch(LOGO_SRC)).text(), doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
    const svg = doc.querySelector('svg'), path = doc.querySelector('path'), grp = path.closest('g');
    logoData = { viewBox: svg.getAttribute('viewBox'), d: path.getAttribute('d'), transform: grp ? grp.getAttribute('transform') : '' };
    return logoData;
  };
  FX.makeLogo = async (cls = '') => {
    const L = await loadLogo(), id = 'lm' + (logoId++);
    const wrap = document.createElement('span'); wrap.className = 'logo-svg ' + cls;
    wrap.innerHTML = `<svg viewBox="${L.viewBox}" aria-hidden="true"><defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-5" y="-5" width="145" height="145">${MASK_STROKES.map(d => `<path d="${d}" pathLength="1" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-dasharray="1 1" stroke-dashoffset="0"/>`).join('')}</mask></defs><g class="lg"><g transform="${L.transform}"><path d="${L.d}" fill="currentColor"/></g></g></svg>`;
    wrap.strokes = [...wrap.querySelectorAll('mask path')]; wrap.maskId = id; wrap.group = wrap.querySelector('.lg');
    return wrap;
  };
  /* reveal the logo stroke group by stroke group; the mask is removed when the reveal ends */
  FX.drawLogo = (wrap, dur = 1000) => {
    const step = dur / 7, total = 5 * step + step * 1.9;
    clearTimeout(wrap.unmask);
    wrap.strokes.forEach(s => { s.style.transition = 'none'; s.style.strokeDashoffset = '1'; });
    wrap.group.setAttribute('mask', `url(#${wrap.maskId})`);
    wrap.getBoundingClientRect();
    wrap.strokes.forEach((s, n) => { s.style.transition = `stroke-dashoffset ${step * 1.9}ms cubic-bezier(.6,0,.2,1) ${n * step}ms`; s.style.strokeDashoffset = '0'; });
    wrap.unmask = setTimeout(() => wrap.group.removeAttribute('mask'), total + 60);
  };
  FX.finishLogo = wrap => { clearTimeout(wrap.unmask); wrap.group.removeAttribute('mask'); };

  /* ---------- Spiral intro: a loose particle spiral (after the lab's original opening animation) ----------
     Particles scatter along a logarithmic spiral arm (r = r0 * e^(b*theta)) with uneven width, size and
     brightness, plus a faint second arm and stray dust; small accent clusters on the inner edge stand in
     for the organic molecules. The arm grows from the centre; open() sends the particles outward, each at
     its own speed, while a feathered hole opens from the centre to reveal the page. Returns { open(), skip() }. */
  FX.spiralIntro = canvas => {
    const g = canvas.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
    const W = innerWidth, H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    const cx = W / 2, cy = H / 2, diag = Math.hypot(W, H) / 2;
    const r0 = 62, b = .16, thMax = Math.log(diag * 1.05 / r0) / b;          // arm reaches just past the screen corner
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const P = [], n = Math.min(3600, Math.round(W * H / 290));
    for (let i = 0; i < n; i++) {
      const kind = Math.random(), u = Math.pow(Math.random(), .95);          // nearly even along the arm, so outer turns stay visible
      const arm = kind < .78 ? 0 : kind < .93 ? Math.PI : -1;                // main arm, faint second arm, loose dust
      const th = u * thMax, r = r0 * Math.exp(b * th);
      const spread = (arm === 0 ? .32 : .12) * r * (1 + .45 * Math.sin(th * 1.7)), off = gauss() * spread;
      const inner = arm === 0 && off < -spread * .4 && Math.random() < .7;    // inner edge: accent "molecules"
      P.push({
        u: arm === -1 ? Math.random() : u, th: arm === -1 ? Math.random() * 30 : th + arm + gauss() * .06,
        r: arm === -1 ? r0 + Math.random() * diag : r + off,
        s: arm === 0 ? .7 + Math.random() * 1.6 * (1 - Math.abs(off) / (spread * 2.2)) : .5 + Math.random() * .8,
        a: arm === 0 ? .45 + Math.random() * .55 : arm === -1 ? .15 + Math.random() * .25 : .2 + Math.random() * .35,
        acc: inner, ph: Math.random() * 6.283, k: 1.6 + Math.random() * 2.4, sp: 1.2 + Math.random() * 1.6
      });
      if (inner) { const q = P[P.length - 1]; q.a = Math.max(q.a, .75); q.s += .6;           // small bonded clusters of 2-3 atoms
        for (let k = 0, m = 1 + (Math.random() < .5); k < m; k++) P.push({ ...q, th: q.th + (k + 1) * 2.4 / q.r, r: q.r + gauss() * 3, s: q.s * .8 }); }
    }
    const t0 = performance.now(), cache = {}; let openAt = 0;
    const frame = now => {
      const t = now - t0, grow = ease(t / 1500), o = openAt ? clamp((now - openAt) / 900, 0, 1) : 0, oe = o * o * (3 - 2 * o);
      const ink = COLORS.ink, acc = COLORS.accent;
      g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
      g.fillStyle = paper; g.fillRect(0, 0, W, H);                          // the sheet over the page
      if (oe > 0) { // feathered hole: the sheet dissolves from the centre outward
        const R = oe * diag * 1.25, grd = g.createRadialGradient(cx, cy, Math.max(0, R - 180), cx, cy, R);
        grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = grd; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
      }
      blend(g);
      const spin = t * .0004;
      for (const p of P) {
        const show = clamp((grow * 1.15 - p.u) / .08, 0, 1); if (show <= 0) continue;
        const wob = Math.sin(t * .0012 + p.ph) * 2.2;
        const th = p.th + spin + oe * p.sp, r = (p.r + wob) * Math.exp(oe * p.k);
        if (r > diag * 1.5) continue;
        const x = cx + Math.cos(th) * r, y = cy + Math.sin(th) * r;
        const tw = .75 + .25 * Math.sin(t * .004 + p.ph * 3);               // gentle twinkle
        const al = p.a * show * tw * (1 - oe * .85);
        const lv = Math.round(al * 10); if (lv <= 0) continue; const key = (p.acc ? 'a' : 'i') + lv;
        g.fillStyle = cache[key] || (cache[key] = `rgba(${p.acc ? acc : ink},${lv / 10})`);
        const sz = p.s * (1 + oe * .8); g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
      unblend(g);
      if (o < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return {
      open() { if (!openAt) openAt = performance.now(); },
      skip() { if (!openAt) openAt = performance.now() - 600; else openAt -= 600; }
    };
  };

  window.FX = FX;
})();
