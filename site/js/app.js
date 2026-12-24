/* Tokencast app: scroll-driven film + forecast UI. */
(function () {
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = x => x * x * (3 - 2 * x);
  const gb = n => n >= 100 ? Math.round(n) + ' GB' : n.toFixed(n < 10 ? 1 : 0) + ' GB';
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // "just now", "5 minutes ago", "2 hours ago", "3 days ago", then a date
  const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 90) return 'just now'; if (s < 3600) return plural(Math.round(s / 60), 'minute') + ' ago';
    if (s < 86400) return plural(Math.round(s / 3600), 'hour') + ' ago'; if (s < 86400 * 30) return plural(Math.round(s / 86400), 'day') + ' ago';
    return 'on ' + new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
  // A machine is "measured" once any owner run for it is live. Listed machines show always;
  // the rest appear the day someone shares a run from one.
  const measuredHw = id => !!(TC.live && TC.live.rows && TC.live.rows.some(x => x.hardware_id === id));
  const shownHw = cat => TC.HW.filter(h => (h.listed || measuredHw(h.id)) && (!cat || h.cat === cat))
    .sort((x, y) => measuredHw(y.id) - measuredHw(x.id));
  const hwOpt = (h, mem, tag = true) => `<option value="${h.id}">${esc(h.name)}${mem ? ` · ${h.mem} GB` : ''}${tag && measuredHw(h.id) ? ' · measured' : ''}</option>`;
  const hwGroups = (mem, tag = true) => Object.keys(TC.CAT_LABEL).map(c => { const l = shownHw(c); return l.length ? `<optgroup label="${esc(TC.CAT_LABEL[c])}">${l.map(h => hwOpt(h, mem, tag)).join('')}</optgroup>` : ''; }).join('');

  /* ---------- weather icons ---------- */
  const rays = [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const r = a * Math.PI / 180; return `<line x1="${(30 + 18 * Math.cos(r)).toFixed(1)}" y1="${(30 + 18 * Math.sin(r)).toFixed(1)}" x2="${(30 + 25 * Math.cos(r)).toFixed(1)}" y2="${(30 + 25 * Math.sin(r)).toFixed(1)}"/>`; }).join('');
  const ICON = {
    clear: `<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="12" fill="#f2a516"/><g stroke="#f2a516" stroke-width="3.2" stroke-linecap="round">${rays}</g></svg>`,
    cloud: `<svg viewBox="0 0 60 60"><circle cx="22" cy="22" r="10" fill="#f2a516"/><ellipse cx="34" cy="38" rx="20" ry="11" fill="#dfe6ec" stroke="#8a9fb2" stroke-width="1.5"/><ellipse cx="27" cy="31" rx="11" ry="10" fill="#dfe6ec" stroke="#8a9fb2" stroke-width="1.5"/><ellipse cx="34" cy="38" rx="18.5" ry="9.5" fill="#dfe6ec"/></svg>`,
    storm: `<svg viewBox="0 0 60 60"><ellipse cx="30" cy="22" rx="22" ry="12" fill="#56616c"/><ellipse cx="22" cy="18" rx="11" ry="10" fill="#56616c"/><polygon points="31,28 22,44 30,42 25,56 41,36 32,38 37,28" fill="#f2a516"/><g stroke="#8fb4d8" stroke-width="2" stroke-linecap="round"><line x1="14" y1="38" x2="11" y2="45"/><line x1="46" y1="38" x2="43" y2="45"/></g></svg>`
  };
  const icon = (el, st) => { if (el) el.innerHTML = ICON[st]; };
  $$('[data-wx]').forEach(el => icon(el, el.dataset.wx));

  /* ---------- dots: the one chart style ---------- */
  // speed: each lit dot is `per` tokens per second
  const speedDots = (tps, n = 40, per = 5) => { const on = Math.min(n, Math.round((tps || 0) / per)); let h = ''; for (let k = 0; k < n; k++) h += `<i class="${k < on ? 'on' : ''}" style="--d:${on ? Math.round(k / on * 700) : 0}ms"></i>`; return h; };
  // memory: ink = model that fits, pale = free room, coral = spill; a bar marks the machine's limit
  const memDots = (need, usable, n = 30) => {
    const per = Math.max(need, usable) / n, fit = Math.round(Math.min(need, usable) / per), cap = Math.round(usable / per), all = Math.round(Math.max(need, usable) / per);
    let h = ''; for (let k = 0; k < all; k++) { h += `<i class="${k < fit ? 'fit' : k < cap ? 'free' : 'over'}"></i>`; if (k === cap - 1 && need > usable) h += '<b class="cap"></b>'; }
    return h; };

  /* ---------- palettes & keyframes (one per section, in order) ---------- */
  const PAL = {
    day:      { top: '#4f9fdc', bot: '#dcefff', fog: '#cfe6f6', sun: '#fff1c4', sunI: .9,  sunH: .6,  hemi: '#eaf6ff', ground: '#4f6b3a', amb: .95, cloud: '#ffffff', grass: 1,   night: 0 },
    overcast: { top: '#8a9fb2', bot: '#d5dde4', fog: '#c3cdd6', sun: '#e8eef4', sunI: .25, sunH: .5,  hemi: '#dfe6ec', ground: '#4a5e3c', amb: .85, cloud: '#e3e8ec', grass: .85, night: 0 },
    storm:    { top: '#252e38', bot: '#56616c', fog: '#4a545e', sun: '#9aa6b2', sunI: .05, sunH: .4,  hemi: '#9aa6b2', ground: '#2a3426', amb: .55, cloud: '#5b6670', grass: .55, night: 0 },
    dusk:     { top: '#2b2f5c', bot: '#f29a6b', fog: '#b27c78', sun: '#ffb27a', sunI: .8,  sunH: .02, hemi: '#f7c9b0', ground: '#3a3326', amb: .75, cloud: '#f3bfa2', grass: .7,  night: .15 },
    night:    { top: '#04060a', bot: '#122016', fog: '#0b130d', sun: '#cfe0ff', sunI: .12, sunH: .7,  hemi: '#6d8aa8', ground: '#14200f', amb: .42, cloud: '#1c2622', grass: .45, night: 1 },
    dawn:     { top: '#5aa6e0', bot: '#ffe8c4', fog: '#f0dcc4', sun: '#ffd9a0', sunI: .95, sunH: .2,  hemi: '#fff0dc', ground: '#5a6b3a', amb: .95, cloud: '#fff4e8', grass: 1,   night: 0 }
  };
  // one keyframe per <section class="scene">, in page order
  const K = [
    { cam: [0, 4.2, 12.5],   look: [0, 2.8, 0], pal: 'day',      wx: 'clear', hero: 1 },
    { cam: [3.5, 3.4, 10.5], look: [0, 3.5, 0], pal: 'day',      wx: 'clear', side: 1, feat: 1, featSize: .5 },
    { cam: [-4, 3.6, 11],    look: [0, 3.8, 0], pal: 'overcast', wx: 'cloud', side: 1, feat: 1, featSize: .95, rain: .2 },
    { cam: [0, 3.8, 12.5],   look: [0, 4.0, 0], pal: 'storm',    wx: 'storm', side: 1, feat: 1, featSize: 1.5, rain: 1 },
    { cam: [3.4, 5.6, 6.8],  look: [0, 3.1, 0], pal: 'dusk',     wx: 'clear', side: 1, exW: 1, lanes: 1, dark: 1 },
    { cam: [0, 3.4, 12.5],   look: [0, 2.6, 0], pal: 'night',    wx: 'clear', wsX: 2.3, gpX: -2.4, gpS: .85, dark: 1, bare: 1 },
    { cam: [3, 3.4, 11],     look: [-1, 2.6, 0], pal: 'night',   wx: 'clear', tok: .7, dark: 1, bare: 1 },
    { cam: [0, 4.4, 12.5],   look: [0, 4.2, 0], pal: 'dawn',     wx: 'clear', hero: 1 }
  ];
  const DEF = { wsX: 0, wsS: 1, gpX: 9, gpS: 0, featSize: .6 };
  const palC = {};
  if (window.THREE) for (const k in PAL) { palC[k] = {}; for (const f in PAL[k]) palC[k][f] = typeof PAL[k][f] === 'string' ? new THREE.Color(PAL[k][f]) : PAL[k][f]; }
  const blendPal = (a, b, f) => { const o = {}; for (const k in a) o[k] = a[k] instanceof THREE.Color ? a[k].clone().lerp(b[k], f) : a[k] + (b[k] - a[k]) * f; return o; };

  /* ---------- scroll → film position ---------- */
  const scenes = $$('.scene');
  let mids = [];
  const measure = () => { mids = scenes.map(s => { const r = s.getBoundingClientRect(); return r.top + scrollY + Math.min(r.height, innerHeight * 1.2) / 2; }); };
  addEventListener('resize', measure); addEventListener('load', measure); requestAnimationFrame(measure); setTimeout(measure, 800);
  function targetK() {
    const y = scrollY + innerHeight / 2;
    if (!mids.length || y <= mids[0]) return 0;
    for (let i = 0; i < mids.length - 1; i++) if (y < mids[i + 1]) return i + (y - mids[i]) / (mids[i + 1] - mids[i]);
    return mids.length - 1;
  }
  const rail = $('#rail');
  rail.innerHTML = scenes.map(s => `<a href="#${s.id}"><span>${esc(s.dataset.name)}</span><i></i></a>`).join('');
  const railLinks = $$('#rail a');

  const top = $('#top'), prog = $('#progress'), badge = $('#wxbadge');
  let cur = 0, last = performance.now(), introStart = null, quantNow = 1, quantTarget = 1;
  const W = TC.world;
  const tv1 = window.THREE ? new THREE.Vector3() : null, tv2 = window.THREE ? new THREE.Vector3() : null;

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    cur += (targetK() - cur) * (reduce ? 1 : Math.min(1, dt * 2.6));
    const i = clamp(Math.floor(cur), 0, K.length - 1), j = Math.min(K.length - 1, i + 1);
    const f = smooth(clamp(cur - i, 0, 1));
    const a = K[i], b = K[j], L = p => { const d = DEF[p] ?? 0; return (a[p] ?? d) + ((b[p] ?? d) - (a[p] ?? d)) * f; };
    const portrait = innerWidth / innerHeight < .8, wide = innerWidth >= 900;
    if (W && W.S && window.THREE) {
      const S = W.S;
      const cam = a.cam.map((v, n) => v + (b.cam[n] - v) * f), look = a.look.map((v, n) => v + (b.look[n] - v) * f);
      const side = L('side'), hero = L('hero');
      if (portrait) { cam[0] *= 1.2; cam[2] *= 1.28; cam[1] += .5; }
      S.shiftX = wide ? side * .2 : 0;
      S.shiftY = portrait ? (hero * -.08 + (1 - hero) * .15) : wide ? hero * -.1 : (1 - hero) * .1;
      const ease = reduce ? 1 : Math.min(1, dt * 4);
      tv1.set(cam[0], cam[1], cam[2]); tv2.set(look[0], look[1], look[2]);
      if (!S._init) { S.cam.copy(tv1); S.look.copy(tv2); S._init = 1; } else { S.cam.lerp(tv1, ease); S.look.lerp(tv2, ease); }
      S.pal = blendPal(palC[a.pal], palC[b.pal], f); S.night = S.pal.night;
      const bare = wide ? 0 : L('bare');
      ['rain', 'tok', 'lanes', 'wsX', 'wsS', 'gpX', 'gpS', 'exW', 'exG', 'feat', 'featSize'].forEach(p => {
        let v = L(p); if (p === 'wsS' || p === 'gpS') v *= 1 - bare;
        S[p] = (S[p] === undefined || isNaN(S[p])) ? v : S[p] + (v - S[p]) * ease; });
      quantNow += (quantTarget - quantNow) * Math.min(1, dt * 4); S.quant = quantNow;
      if (introStart !== null) { const p = clamp((now - introStart) / 2600, 0, 1); S.intro = 1 - smooth(p); } else S.intro = reduce ? 0 : 1;
    }
    const k = Math.round(cur), dark = !!K[k].dark;
    top.classList.toggle('dark', dark); rail.classList.toggle('dark', dark);
    top.classList.toggle('scrolled', scrollY > 40);
    railLinks.forEach((l, n) => l.classList.toggle('on', n === k));
    const h = document.documentElement.scrollHeight - innerHeight;
    prog.style.width = (h > 0 ? scrollY / h * 100 : 0) + '%';
    const wx = K[k].wx;
    if (badge.dataset.wx !== wx) { badge.dataset.wx = wx; icon($('#wxbadgeIcon'), wx); $('#wxbadgeText').textContent = TC.WEATHER[wx].title; }
    badge.classList.toggle('hide', k === 0 || k >= 4);
  }
  requestAnimationFrame(tick);

  const curtain = $('#curtain');
  if (reduce) { curtain.classList.add('gone'); introStart = performance.now() - 5000; }
  else setTimeout(() => { curtain.classList.add('gone'); introStart = performance.now(); }, 1300);

  /* ---------- exploded-view labels with leader lines ---------- */
  const labs = $$('.lab'), leaders = $('#leaders');
  // the reading panels and cards of every section: labels must never sit on top of them
  const blockers = $$('main section > .panel, main section > .card, main section > div > .card, main section > div > .panel, main .duel-wrap, main .fc-grid > *');
  const hits = (a, b) => a.x < b.right && a.x + a.w > b.left && a.y < b.bottom && a.y + a.hgt > b.top;
  if (W) W.onLabels = (pos, exW, exG) => {
    const wide = innerWidth >= 900, small = innerWidth < 600, off = wide ? 130 : 46, sc = wide ? 1 : .6;
    let svg = ''; const placed = [];
    labs.forEach(el => {
      const key = el.dataset.a, p = pos[key], isW = key[0] === 'w';
      const show = (isW ? exW : exG) > .8 && p && p.z < 1 && !(small && el.classList.contains('lab-x'));
      el.style.opacity = show ? 1 : 0;
      if (!show) return;
      const side = +el.dataset.side, w = el.offsetWidth, hgt = el.offsetHeight;
      let x = side > 0 ? p.x + off : p.x - off - w;
      let y = p.y + (+el.dataset.dy) * sc - hgt / 2;
      x = clamp(x, 8, innerWidth - w - 8); y = clamp(y, 72, innerHeight - hgt - 8);
      placed.push({ el, p, side, x, y, w, hgt });
    });
    // keep labels from stacking on each other (per side), and above the story panel on phones
    const maxY = small ? innerHeight * .5 : innerHeight - 8;
    [-1, 1].forEach(sd => { const g = placed.filter(o => o.side === sd).sort((u, v) => u.y - v.y);
      for (let n = 1; n < g.length; n++) g[n].y = Math.max(g[n].y, g[n - 1].y + g[n - 1].hgt + 8);
      const over = g.length ? g[g.length - 1].y + g[g.length - 1].hgt - maxY : 0;
      if (over > 0) g.forEach(o => o.y = Math.max(72, o.y - over)); });
    // fast scrolling brings the next panel up under the labels: hide any label that would cover one
    const rects = placed.length ? blockers.map(b => b.getBoundingClientRect()).filter(r => r.bottom > 0 && r.top < innerHeight && r.width > 0) : [];
    placed.forEach(({ el, p, side, x, y, w, hgt }) => {
      if (rects.some(r => hits({ x, y, w, hgt }, r))) { el.style.opacity = 0; return; }
      el.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
      const ex = side > 0 ? x : x + w, ey = y + hgt / 2;
      svg += `<line x1="${p.x.toFixed(0)}" y1="${p.y.toFixed(0)}" x2="${ex.toFixed(0)}" y2="${ey.toFixed(0)}"/><circle cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" r="3.5"/>`;
    });
    leaders.innerHTML = svg;
  };

  // weather examples: name, speed, and memory dots
  $$('.example').forEach(el => {
    const [hid, mid, q] = el.dataset.ex.split(','); const h = TC.hw(hid), m = TC.model(mid), r = TC.estimate(h, m, +q, 8192);
    el.innerHTML = `<div class="memdots ${r.state}">${memDots(r.need, r.usable)}</div>
      <div class="ex-row"><span>${esc(m.name)} · ${esc(h.name)}</span>${r.state === 'storm' ? '<b class="storm">won\'t load</b>' : `<b>${TC.fmt(r.tps)} tok/s</b>`}</div>
      <small>Needs ${gb(r.need)}, has ${gb(r.usable)}</small>`;
  });

  /* ---------- token streams ---------- */
  const toks = TC.STREAM_TEXT.match(/\S{1,6}\s?|\s/g);
  function Stream(el, rate) { this.el = el; this.rate = rate; this.acc = 0; this.i = 0; this.out = ''; }
  Stream.prototype.step = function (dt) {
    if (this.rate <= 0) return;
    if (reduce) { if (!this.out) { this.out = TC.STREAM_TEXT; this.paint(); } return; }
    this.acc += this.rate * dt; let n = Math.floor(this.acc); if (n <= 0) return; this.acc -= n;
    while (n--) { this.out += toks[this.i % toks.length]; this.i++; }
    if (this.out.length > 600) this.out = this.out.slice(-420);
    this.paint();
  };
  Stream.prototype.paint = function () { this.el.innerHTML = `<div>${esc(this.out)}<i class="cur"></i></div>`; };
  Stream.prototype.reset = function (rate) { this.rate = rate; this.out = ''; this.i = 0; this.acc = 0; this.paint(); };
  const feel = [];
  const fcStream = new Stream($('#fcStream'), 0), heroStream = new Stream($('#hStream'), 0);
  const visible = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)), { rootMargin: '100px' });
  io.observe(fcStream.el); io.observe(heroStream.el);
  let sl = performance.now();
  (function streamLoop(now) { requestAnimationFrame(streamLoop); const dt = Math.min(.1, (now - sl) / 1000); sl = now; [fcStream, heroStream].forEach(s => { if (visible.has(s.el)) s.step(dt); }); })(sl);

  /* ---------- hero mini forecast ---------- */
  const hHw = $('#hHw'), hMd = $('#hMd');
  const fillHeroHw = () => { const v = hHw.value; hHw.innerHTML = hwGroups(false, false); if (v) hHw.value = v; };
  fillHeroHw();
  hMd.innerHTML = TC.MODELS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  hHw.value = 'l5060'; hMd.value = 'l8';
  function renderHero() {
    const h = TC.hw(hHw.value), m = TC.model(hMd.value), r = TC.estimate(h, m, 4, 4096);
    const meas = r.state !== 'storm' && TC.live ? TC.live.get(h.id, m.id, 4, 4096) : null;
    const tps = meas ? meas.median_tps : r.tps;
    icon($('#hIcon'), r.state);
    $('#hHero').dataset.state = r.state;
    $('#hSpeed').innerHTML = r.state === 'storm' ? `<span class="h-no">Won't load</span>` : `${TC.fmt(tps)} <small>tok/s</small>`;
    $('#hLine').innerHTML = r.state === 'storm' ? esc(`Needs ${gb(r.need)}, has ${gb(r.usable)}`)
      : meas ? `<span class="h-src ${meas.verified ? 'ver' : 'meas'}">${meas.verified ? 'Verified' : 'Measured'}</span> on ${plural(meas.devices, 'machine')} · 4K · forecast ${TC.fmt(r.tps)}`
      : esc(TC.WEATHER[r.state].title + ' · ' + (r.state === 'clear' ? 'fits, runs fast' : 'spills over, slow'));
    $('#hDots').innerHTML = speedDots(r.state === 'storm' ? 0 : tps);
    icon($('#hBarIcon'), r.state);
    $('#hBarT').textContent = `${h.name} · ${m.name}`;
    $('#hBarS').textContent = r.state === 'storm' ? "won't load" : TC.fmt(tps) + ' tok/s';
    heroStream.reset(r.state === 'storm' ? 0 : tps);
    if (r.state === 'storm') $('#hStream').innerHTML = '<div>Try a smaller model or a bigger machine.</div>';
  }
  $('#hBar').addEventListener('click', () => { const c = $('#hHero'), open = c.classList.toggle('folded') === false; $('#hBar').setAttribute('aria-expanded', open); });
  hHw.addEventListener('change', renderHero); hMd.addEventListener('change', renderHero); renderHero();
  $('#hGo').addEventListener('click', () => { st.hw = hHw.value; st.cat = TC.hw(st.hw).cat; st.md = hMd.value; fillHw(); render(); });

  /* ---------- why: tap a machine to open it ---------- */
  const WHY = {
    ws: { cam: [3.4, 5.6, 6.8], look: [0, 3.1, 0], exW: 1, exG: 0, wsX: 0, wsS: 1, gpX: 9, gpS: 0 },
    gpu: { cam: [-2.6, 6.2, 6.6], look: [0, 3.0, 0], exW: 0, exG: 1, wsX: -9, wsS: 0, gpX: 0, gpS: 1 }
  };
  $$('.mtab').forEach(b => b.addEventListener('click', () => {
    Object.assign(K[4], WHY[b.dataset.m]);
    $$('.mtab').forEach(x => x.setAttribute('aria-pressed', x === b));
  }));
  $$('.mtab .room').forEach(el => { const n = +getComputedStyle(el).getPropertyValue('--n') || +el.style.getPropertyValue('--n'); el.innerHTML = '<i class="on"></i>'.repeat(n); });

  /* ---------- forecast ---------- */
  // 4K by default: the length owners' runs are measured at, so measured speeds show as-is
  const st = { cat: 'laptop', hw: 'l5060', md: 'l8', q: 4, ctx: 1 };
  try { const saved = JSON.parse(localStorage.getItem('tc-forecast') || 'null'); if (saved && TC.hw(saved.hw) && TC.model(saved.md)) Object.assign(st, saved); } catch (e) {}
  const hwSel = $('#hwSel'), mdSel = $('#mdSel'), ctxSel = $('#ctxSel');
  mdSel.innerHTML = TC.MODELS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  function fillHw() {
    const list = shownHw(st.cat), cur = TC.hw(st.hw);
    if (cur && cur.cat === st.cat && !list.includes(cur)) list.push(cur);     // a deep link to an unlisted machine
    const meas = list.filter(h => measuredHw(h.id)), est = list.filter(h => !measuredHw(h.id));
    hwSel.innerHTML = meas.length
      ? `<optgroup label="Measured by owners">${meas.map(h => hwOpt(h, true, false)).join('')}</optgroup>` + (est.length ? `<optgroup label="Estimate only">${est.map(h => hwOpt(h, true, false)).join('')}</optgroup>` : '')
      : est.map(h => hwOpt(h, true, false)).join('');
    if (!list.find(h => h.id === st.hw)) st.hw = list[0].id;
    hwSel.value = st.hw;
  }
  // suggestions that turn a storm (or clouds) into a forecast that works
  function fixes(h, m, r, ctx) {
    const out = [];
    [8, 4].filter(q => q < st.q).forEach(q => { const rr = TC.estimate(h, m, q, ctx); if (rr.state !== 'storm' && (r.state === 'storm' || rr.state === 'clear')) out.push({ act: `q:${q}`, wx: rr.state, t: `Use ${q}-bit`, s: `${TC.fmt(rr.tps)} tok/s` }); });
    if (r.state === 'storm') {
      const fit = TC.MODELS.filter(mm => TC.estimate(h, mm, st.q, ctx).state === 'clear').sort((x, y) => y.total - x.total)[0];
      if (fit) out.push({ act: `md:${fit.id}`, wx: 'clear', t: `Largest that fits: ${fit.name}`, s: `${TC.fmt(TC.estimate(h, fit, st.q, ctx).tps)} tok/s` });
      const mach = shownHw().map(hh => ({ hh, rr: TC.estimate(hh, m, st.q, ctx) })).filter(o => o.rr.state === 'clear').sort((x, y) => x.hh.mem - y.hh.mem || y.rr.tps - x.rr.tps)[0];
      if (mach) out.push({ act: `hw:${mach.hh.id}`, wx: 'clear', t: `Runs on ${mach.hh.name}`, s: `${TC.fmt(mach.rr.tps)} tok/s` });
    }
    return out.slice(0, 3);
  }
  function runTps(h, mm, rr) {
    const ctx = TC.CTX[st.ctx];
    const x = TC.live && TC.live.get(h.id, mm.id, st.q, ctx);
    if (x) return `<b class="meas" title="Measured by owners at ${ctx / 1024}K">${TC.fmt(x.median_tps)} t/s</b>`;
    const y = TC.live && TC.live.getReported(h.id, mm.id, st.q, ctx);
    return y ? `<b class="rep" title="Reported by owners">${TC.fmt(y.median_tps)} t/s</b>` : `<b class="est" title="Estimate from the formula">≈ ${TC.fmt(rr.tps)} t/s</b>`;
  }
  // "range 26.8–38.8" once machines disagree; "76% on GPU" when part of the model sat in RAM
  function measExtra(x) {
    let t = '';
    if (x.devices > 1 && x.min_tps > 0 && x.max_tps / x.min_tps > 1.05) t += ` · range ${TC.fmt(x.min_tps)}–${TC.fmt(x.max_tps)}`;
    if (x.min_vram_share != null && x.min_vram_share < 0.98) t += ` · ${Math.round(x.min_vram_share * 100)}% on GPU`;
    return t;
  }
  function priceRow(h) {
    const p = TC.PRICES && TC.PRICES[h.id];
    if (h.cat === 'cloud') return `<span>Price</span><b>Free<small>Kaggle notebooks · about 30 GPU hours a week</small></b>`;
    if (!p) return `<span>Rough price</span><b>${esc(h.price)}<small>rough guide</small></b>`;
    const d = p.checked ? `${Number(p.checked.slice(8))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p.checked.slice(5, 7)) - 1]}` : '';
    return `<span>Price in India</span><b>from ${TC.inr(p.low)}<small>typical ${TC.inr(p.typical)} · ${p.listings} listings · ${esc(d)}</small></b>`;
  }
  // a search box over the model list, once the list is long enough to need one
  const SEARCH_AT = 20, mdSearch = $('#mdSearch');
  mdSearch.hidden = TC.MODELS.length < SEARCH_AT;
  function filterRuns() {
    const q = mdSearch.hidden ? '' : mdSearch.value.trim().toLowerCase(), list = $('#runList');
    let shown = 0;
    $$('#runList li[data-md]').forEach(li => { const mm = TC.model(li.dataset.md);
      const hit = !q || q.split(/\s+/).every(w => `${mm.name} ${mm.use} ${mm.total}b ${mm.id}`.toLowerCase().includes(w));
      li.hidden = !hit; if (hit) shown++; });
    const none = list.querySelector('.nomatch'); if (none) none.remove();
    if (q && !shown) list.insertAdjacentHTML('beforeend', '<li class="nomatch">No model matches that</li>');
    if (q) list.classList.remove('clip');                         // searching shows every match
    else if ($('#runMore').getAttribute('aria-expanded') !== 'true') list.classList.add('clip');
    $('#runMore').hidden = !!q;
  }
  mdSearch.addEventListener('input', filterRuns);
  let onRendered = null;   // set by the share section: keeps the share picture fresh
  function render() {
    const h = TC.hw(st.hw), m = TC.model(st.md), ctx = TC.CTX[st.ctx], r = TC.estimate(h, m, st.q, ctx);
    // measured speeds count only at the conversation length they were measured at
    const meas = r.state !== 'storm' && TC.live ? TC.live.get(h.id, m.id, st.q, ctx) : null;
    const rep = !meas && r.state !== 'storm' && TC.live ? TC.live.getReported(h.id, m.id, st.q, ctx) : null;
    const elsewhere = !meas && !rep && r.state !== 'storm' && TC.live ? (TC.live.get(h.id, m.id, st.q, null) || TC.live.getReported(h.id, m.id, st.q, null)) : null;
    const best = meas || rep, kLabel = n => (n / 1024) + 'K';
    $$('#catSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === st.cat));
    $$('#qSeg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.q === st.q));
    mdSel.value = st.md; ctxSel.value = st.ctx; hwSel.value = st.hw;
    $('#ctxv').textContent = (ctx / 1024) + 'K tokens';
    icon($('#fcIcon'), r.state);
    $('#fcWx').textContent = TC.WEATHER[r.state].title;
    $('#fcLine').textContent = r.state === 'storm' ? 'The model is bigger than this machine can hold.' : TC.WEATHER[r.state].line;
    const res = $('#fcResult'); res.dataset.state = r.state;
    if (r.state === 'storm') {
      const short = r.need - r.usable;
      $('#fcSpeed').innerHTML = `<div class="nogo"><span class="nogo-t">Won't load</span><span class="nogo-s">${esc(m.name)} needs <b>${gb(r.need)}</b>. ${esc(h.name)} has <b>${gb(r.usable)}</b>, so it's <b>${gb(short)}</b> short.</span></div>`;
    } else {
      $('#fcSpeed').innerHTML = `<b class="mono">${TC.fmt(best ? best.median_tps : r.tps)}</b><span>tokens / second${meas ? '<br>measured by owners' : rep ? '<br>reported by owners' : r.state === 'cloud' ? '<br>slowed by spilling into RAM' : ''}</span>`;
    }
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const addLink = r.state === 'storm' ? '' : `<a class="addrun" href="#contribute">Own one? Add your run</a>`;
    $('#fcSrc').innerHTML = meas
      ? `<span class="src ${meas.verified ? 'ver' : 'meas'}">${meas.verified ? 'Verified' : 'Measured'}</span><span>median of ${plural(meas.runs, 'run')} on ${plural(meas.devices, 'machine')}${measExtra(meas)} · ${esc(meas.engine)} · ${st.q}-bit · ${kLabel(ctx)} conversation · forecast ${TC.fmt(r.tps)}${h.cat === 'cloud' ? ' · cloud GPUs stay at Measured: each session is a new machine' : ''}</span>`
      : rep
        ? `<span class="src rep">Reported</span><span>median of ${plural(rep.runs, 'reported run')}, not yet measured with the CLI · ${kLabel(ctx)} conversation · forecast ${TC.fmt(r.tps)}</span>${addLink}`
        : elsewhere
          ? `<span class="src">Estimate</span><span>from the formula for a ${kLabel(ctx)} conversation · owners measured ${TC.fmt(elsewhere.median_tps)} tok/s at ${kLabel(TC.live.depthOf(elsewhere))} (${esc(elsewhere.engine)}), and speed changes with length</span>${addLink}`
          : `<span class="src">Estimate</span><span>from the formula${TC.live && TC.live.status === 'ok' ? ', no owner runs yet' : ''}</span>${addLink}`;
    const fx = fixes(h, m, r, ctx);
    $('#fcFix').innerHTML = fx.length ? `<div class="lbl" style="margin:0 0 8px">${r.state === 'storm' ? 'What would work' : 'Clear the skies'}</div>` + fx.map(o => `<button class="fix" data-act="${o.act}"><span class="wxicon">${ICON[o.wx]}</span><span>${esc(o.t)}</span><b>${esc(o.s)}</b></button>`).join('') : '';
    $('#fcDots').innerHTML = r.state === 'storm' ? '' : speedDots(best ? best.median_tps : r.tps, 50, 5);
    $('#fcMem').innerHTML = memDots(r.need, r.usable); $('#fcMem').className = 'memdots dk ' + r.state;
    icon($('#fcBarIcon'), r.state); $('#fcBarT').textContent = `${h.name} · ${m.name}`; $('#fcBarS').textContent = r.state === 'storm' ? "won't load" : TC.fmt(best ? best.median_tps : r.tps) + ' tok/s';
    $('#fcNeed').textContent = `Needs ${gb(r.need)}`; $('#fcHave').textContent = `${gb(r.usable)} available`;
    const ttft = r.state === 'storm' ? 'never starts' : r.ttft < 1 ? Math.round(r.ttft * 1000) + ' ms' : r.ttft.toFixed(1) + ' s';
    $('#fcKv').innerHTML = `<span>Model weights</span><b>${gb(r.weights)}</b><span>Conversation memory</span><b>${r.kv.toFixed(2)} GB</b><span>Memory road</span><b>${h.bw.toLocaleString('en-IN')} GB/s</b><span>Wait for first word</span><b>${ttft}</b>${priceRow(h)}`;
    fcStream.reset(r.state === 'storm' ? 0 : best ? best.median_tps : r.tps);
    const rows = TC.MODELS.map(mm => ({ mm, rr: TC.estimate(h, mm, st.q, ctx) })).sort((x, y) => (y.rr.state !== 'storm') - (x.rr.state !== 'storm') || x.mm.total - y.mm.total);
    $('#runList').innerHTML = rows.map(({ mm, rr }) => `<li data-md="${mm.id}" class="${mm.id === st.md ? 'on' : ''}"><span class="wxicon">${ICON[rr.state]}</span><span>${esc(mm.name)}<small>${esc(mm.use)}</small></span>${rr.state === 'storm' ? '<b class="no">won\'t load</b>' : runTps(h, mm, rr)}</li>`).join('');
    filterRuns();
    try { localStorage.setItem('tc-forecast', JSON.stringify(st)); } catch (e) {}
    if (onRendered) onRendered();
  }
  // phones: five models first, the rest one tap away
  // the open list keeps its "Show fewer" button pinned to the bottom of the screen; closing it
  // brings the list's top back into view so nobody has to scroll back up
  $('#runMore').addEventListener('click', () => {
    const l = $('#runList'), open = l.classList.toggle('clip') === false;
    $('#runMore').setAttribute('aria-expanded', open);
    $('#runMore').textContent = open ? 'Show fewer' : `Show all ${TC.MODELS.length} models`;
    if (!open) $('.fc-list').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });
  $('#runMore').textContent = `Show all ${TC.MODELS.length} models`;
  $('#catSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.cat = b.dataset.cat; fillHw(); if (st.cat === 'workstation' && st.md === 'l8') st.md = 'o120'; render(); });
  $('#qSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.q = +b.dataset.q; render(); });
  $('#fcFix').addEventListener('click', e => { const b = e.target.closest('.fix'); if (!b) return; const [k, v] = b.dataset.act.split(':');
    if (k === 'q') st.q = +v; if (k === 'md') st.md = v; if (k === 'hw') { st.hw = v; st.cat = TC.hw(v).cat; fillHw(); } render(); });
  hwSel.addEventListener('change', () => { st.hw = hwSel.value; render(); });
  mdSel.addEventListener('change', () => { st.md = mdSel.value; render(); });
  ctxSel.addEventListener('input', () => { st.ctx = +ctxSel.value; render(); });
  $('#runList').addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; st.md = li.dataset.md; render(); $('#fcResult').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }); });
  // A shared link (?hw=l5060&md=l8&q=4&ctx=8192#forecast) opens on that forecast.
  { const qs = new URLSearchParams(location.search);
    const h = qs.get('hw') && TC.hw(qs.get('hw')), m = qs.get('md') && TC.model(qs.get('md'));
    if (h) { st.hw = h.id; st.cat = h.cat; }
    if (m) st.md = m.id;
    const q = +qs.get('q'); if ([4, 8, 16].includes(q)) st.q = q;
    const c = TC.CTX.indexOf(+qs.get('ctx')); if (c >= 0) st.ctx = c; }
  fillHw(); render();
  // machine types with real runs come first; Laptop stays first as the one most visitors want
  function orderCats() {
    const seg = $('#catSeg'), base = ['laptop', 'cloud', 'desktop', 'workstation'], n = {};
    (TC.live.rows || []).forEach(x => { const h = TC.hw(x.hardware_id); if (h) n[h.cat] = (n[h.cat] || 0) + 1; });
    const order = base.slice(1).sort((a, b) => (n[b] || 0) - (n[a] || 0) || base.indexOf(a) - base.indexOf(b));
    ['laptop', ...order].forEach(c => { const b = seg.querySelector(`[data-cat="${c}"]`); if (b) seg.appendChild(b); });
  }
  const onLive = () => {
    const l = TC.live; if (!l || l.status !== 'ok') return;
    orderCats(); fillHw(); fillHeroHw(); fillDuel(); render(); renderHero(); renderCompare();
    if (l.setups) {
      // how alive the data is: total runs and how long ago the newest one came in
      const runs = l.rows.reduce((n, x) => n + (Number(x.runs) || 0), 0);
      const last = Math.max(0, ...l.rows.map(x => Date.parse(x.last_run_at) || 0));
      $('#liveNote').innerHTML = `<span class="livedot" aria-hidden="true"></span><b>${plural(runs, 'run')}</b> from owners across <b>${l.setups}</b> setup${l.setups === 1 ? '' : 's'}${last ? ` · newest ${ago(last)}` : ''}. Everything else is an estimate. <a href="#contribute">Add yours</a>`;
    }
  };
  // visitor count from Cloudflare Web Analytics (real visits only), shown from 10 visits
  const MIN_VISITS = 10;
  let visits = null;
  const heroStat = () => {
    const el = $('#heroStat'), l = TC.live, runs = l && l.status === 'ok' ? l.rows.reduce((n, x) => n + (Number(x.runs) || 0), 0) : 0;
    const parts = [];
    if (visits) parts.push(`<b>${visits.toLocaleString('en-IN')}</b> visits in 30 days`);
    if (runs) parts.push(`<b>${runs.toLocaleString('en-IN')}</b> real runs`);
    el.hidden = !parts.length;
    el.innerHTML = '<span class="livedot" aria-hidden="true"></span>' + parts.join(' · ');
  };
  if (/^https?:$/.test(location.protocol)) fetch('/api/visits').then(r => r.ok ? r.json() : null).then(d => {
    if (d && d.visits >= MIN_VISITS) { visits = d.visits; $('#footVisits').textContent = `${d.visits.toLocaleString('en-IN')} visits in the last ${d.days} days · `; heroStat(); }
  }).catch(() => {});
  document.addEventListener('tc:live', heroStat);
  if (TC.live) TC.live.ready.then(heroStat);
  // live numbers didn't load: say so, instead of quietly showing only estimates
  const onLiveOff = () => { if (TC.live && TC.live.status === 'off') $('#liveNote').innerHTML = 'Live numbers are offline right now, so every speed here is an estimate from the formula. <a href="#contribute">Add your run</a>'; };
  if (TC.live) TC.live.ready.then(() => { onLive(); onLiveOff(); });
  document.addEventListener('tc:live', onLive);
  // phones: a slim result bar follows you while you change settings
  { let inSec = false, resVis = true; const bar = $('#fcBar');
    const upd = () => bar.classList.toggle('show', inSec && !resVis && innerWidth < 760);
    new IntersectionObserver(es => es.forEach(e => { inSec = e.isIntersecting; upd(); }), { rootMargin: '-80px 0px -40% 0px' }).observe($('.fc-grid'));
    new IntersectionObserver(es => es.forEach(e => { resVis = e.isIntersecting; upd(); }), { threshold: .15 }).observe($('#fcResult'));
    bar.addEventListener('click', () => $('#fcResult').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })); }

  /* ---------- share: the phone's share sheet, or X / WhatsApp / LinkedIn / copy on desktop ---------- */
  // A shared link opens the forecast on the same machine, model, precision and length.
  const shareUrl = () => {
    const u = new URL(location.href.split('#')[0].split('?')[0]);
    u.search = new URLSearchParams({ hw: st.hw, md: st.md, q: st.q, ctx: TC.CTX[st.ctx] }).toString();
    u.hash = 'forecast';
    return u.toString();
  };
  const shareText = () => {
    const h = TC.hw(st.hw), m = TC.model(st.md), r = TC.estimate(h, m, st.q, TC.CTX[st.ctx]);
    const meas = TC.live && TC.live.get(h.id, m.id, st.q, TC.CTX[st.ctx]);
    if (r.state === 'storm') return `${m.name} won't load on the ${h.name}. Tokencast checks before you spend:`;
    const speed = meas ? `${TC.fmt(meas.median_tps)} tokens/sec, measured by owners` : `about ${TC.fmt(r.tps)} tokens/sec`;
    const fit = r.state === 'clear' ? 'fits in memory' : 'spills into RAM';
    return `${h.name} runs ${m.name} (${st.q}-bit) at ${speed}, ${fit}. Forecast your machine before you buy:`;
  };
  /* The share sheet: a picture of the card, not just a link. Phones send the picture through
     the share sheet (X, LinkedIn and WhatsApp get an image). On a computer, X and LinkedIn only
     take links, so the sheet offers Copy image / Download image to add to the post. */
  const sheet = $('#shSheet'), shareBtn = $('#shareBtn'), phone = () => matchMedia('(pointer: coarse)').matches;
  const canFiles = f => !!(f && navigator.canShare && (() => { try { return navigator.canShare({ files: [f] }); } catch (e) { return false; } })());
  const canCopyImg = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
  let card = null;              // { file, url, text, link, name } for what the sheet shows
  let cardReady = null, cardFor = '';
  function forecastCard() {
    const h = TC.hw(st.hw), m = TC.model(st.md), r = TC.estimate(h, m, st.q, TC.CTX[st.ctx]);
    const meas = r.state !== 'storm' && TC.live ? TC.live.get(h.id, m.id, st.q, TC.CTX[st.ctx]) : null;
    const p = TC.PRICES && TC.PRICES[h.id];
    const d = { hw: h.name, model: m.name, bits: st.q, state: r.state, tps: meas ? meas.median_tps : r.tps, need: r.need, usable: r.usable,
      badge: meas ? (meas.verified ? 'Verified' : 'Measured') : 'Estimate',
      note: meas ? `median of ${plural(meas.devices, 'machine')}` : r.state === 'cloud' ? 'slowed by spilling into RAM' : `${TC.CTX[st.ctx] / 1024}K conversation`,
      price: h.cat === 'cloud' ? 'free on Kaggle' : p ? `from ${TC.inr(p.low)} in India` : '' };
    return { d, name: `tokencast-${h.id}-${m.id}-${st.q}bit.png`, text: shareText(), link: shareUrl(), title: 'Share this forecast' };
  }
  // keep a fresh picture of the current forecast ready, so a tap can share it at once
  function prepCard() {
    const c = forecastCard(), key = JSON.stringify(c.d);
    if (key === cardFor && cardReady) return cardReady;
    cardFor = key;
    cardReady = TC.card.forecast(c.d).then(b => ({ ...c, blob: b, file: new File([b], c.name, { type: 'image/png' }) })).catch(() => ({ ...c, blob: null, file: null }));
    return cardReady;
  }
  let prepT = 0; onRendered = () => { clearTimeout(prepT); prepT = setTimeout(prepCard, 400); };
  const shToast = msg => { const t = $('#shToast'); t.textContent = msg; clearTimeout(shToast.t); shToast.t = setTimeout(() => t.textContent = '', 3200); };
  function openSheet(c) {
    if (card && card.url) URL.revokeObjectURL(card.url);
    card = c; card.url = c.blob ? URL.createObjectURL(c.blob) : '';
    $('#shTitle').textContent = c.title;
    const img = $('#shImg'); img.hidden = !card.url; if (card.url) { img.src = card.url; img.alt = c.text; }
    const files = canFiles(c.file);
    $('#shFile').hidden = !files;
    $('#shCopyImg').hidden = !canCopyImg || !c.blob;
    const dl = $('#shDl'); dl.hidden = !c.blob; if (c.blob) { dl.href = card.url; dl.download = c.name; }
    $('#shHint').textContent = !c.blob ? 'The picture could not be drawn here. You can still post the link.'
      : files ? 'Share the picture to any app, or post the link on X or LinkedIn.'
      : canCopyImg ? 'Post on X or LinkedIn copies the picture too: press Ctrl+V in the post to add it.'
      : 'X and LinkedIn posts get the link. For the picture, download it here and attach it.';
    $('#shX').href = 'https://twitter.com/intent/tweet?' + new URLSearchParams({ text: c.text, url: c.link });
    $('#shLi').href = 'https://www.linkedin.com/sharing/share-offsite/?' + new URLSearchParams({ url: c.link });
    if (typeof sheet.showModal === 'function') { if (!sheet.open) sheet.showModal(); } else sheet.setAttribute('open', '');
  }
  const closeSheet = () => { if (sheet.open) { if (sheet.close) sheet.close(); else sheet.removeAttribute('open'); } };
  async function shareFile(c) {
    try { await navigator.share({ files: [c.file], text: `${c.text} ${c.link}` }); return true; }
    catch (e) { return !!(e && e.name === 'AbortError'); }
  }
  shareBtn.addEventListener('click', async () => {
    const c = await prepCard();
    // phones: straight to the share sheet with the picture attached
    if (phone() && canFiles(c.file) && await shareFile(c)) return;
    openSheet(c);
  });
  $('#shFile').addEventListener('click', async () => { if (card && await shareFile(card)) closeSheet(); });
  $('#shCopyImg').addEventListener('click', async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })]); shToast('Image copied. Paste it into your post with Ctrl+V.'); }
    catch (e) { shToast('Copy failed. Use Download image instead.'); }
  });
  // On a computer, X and LinkedIn can't receive a picture from a link, so the picture goes to
  // the clipboard first and the post opens with the text and link: Ctrl+V adds the picture.
  ['#shX', '#shLi'].forEach(sel => $(sel).addEventListener('click', async e => {
    if (phone() || !canCopyImg || !card || !card.blob) return;          // the normal link
    e.preventDefault();
    const href = e.currentTarget.href;
    let copied = false;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })]); copied = true; } catch (err) {}
    const w = window.open(href, '_blank'); if (w) w.opener = null; else location.href = href;
    shToast(copied ? 'Picture copied. Press Ctrl+V in the post to add it.' : 'Download the picture with the icon above and attach it to your post.');
  }));
  $('#shClose').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });   // tap outside the panel

  // An owner's own run, opened from the link the CLI prints after sharing:
  //   /?hw=l5060&md=l8&q=4&me=51.54&fc=43.8#mine
  { const qs = new URLSearchParams(location.search), me = +qs.get('me'), fc = +qs.get('fc');
    const h = TC.hw(qs.get('hw') || ''), m = TC.model(qs.get('md') || ''), q = +qs.get('q');
    if (h && m && me > 0 && me < 10000 && [4, 8, 16].includes(q)) {
      const forecastTps = fc > 0 ? fc : TC.estimate(h, m, q, 4096).tps;
      const text = `I measured ${TC.fmt(me)} tokens/sec running ${m.name} on my ${h.name}. Add your machine to the open data:`;
      const link = (() => { const u = new URL(location.href.split('#')[0].split('?')[0]); u.search = new URLSearchParams({ hw: h.id, md: m.id, q, ctx: 4096 }).toString(); u.hash = 'forecast'; return u.toString(); })();
      const d = { hw: h.name, model: m.name, bits: q, tps: me, forecast: forecastTps };
      TC.card.mine(d).then(b => ({ blob: b, file: new File([b], `tokencast-my-${h.id}-${m.id}.png`, { type: 'image/png' }) })).catch(() => ({ blob: null, file: null }))
        .then(x => { $('#fcResult').scrollIntoView({ block: 'center' }); openSheet({ ...x, name: `tokencast-my-${h.id}-${m.id}.png`, text, link, title: 'Thanks for adding your run' }); });
    }
  }

  /* ---------- compare: token grid (+ watch it write) ---------- */
  const cmp = { a: 'l5060', b: 't4', model: 'l8' };
  const dA = $('#duelA'), dB = $('#duelB'), cmpModel = $('#cmpModel');
  const fillDuel = () => { dA.innerHTML = dB.innerHTML = hwGroups(false, false); dA.value = cmp.a; dB.value = cmp.b; };
  fillDuel();
  cmpModel.innerHTML = TC.MODELS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  // one side of the match: the measured median when owners shared runs, else the 4K estimate
  function side(k) {
    const h = TC.hw(cmp[k]), m = TC.model(cmp.model), r = TC.estimate(h, m, 4, 4096);
    const meas = r.state !== 'storm' && TC.live ? TC.live.get(h.id, m.id, 4, 4096) : null;
    return { k, h, r, meas, tps: r.state === 'storm' ? 0 : meas ? meas.median_tps : r.tps };
  }
  function renderCompare() {
    dA.value = cmp.a; dB.value = cmp.b; cmpModel.value = cmp.model;
    const m = TC.model(cmp.model), cols = [side('a'), side('b')], top = Math.max(...cols.map(c => c.tps), 1);
    $('#hhBars').innerHTML = cols.map(c => {
      const tag = c.meas ? `<span class="hh-src meas">${c.meas.verified ? 'Verified' : 'Measured'}</span>` : c.r.state === 'storm' ? '' : '<span class="hh-src">Estimate</span>';
      const num = c.r.state === 'storm' ? `<b class="hh-no">Won't load</b>` : `<b class="mono">${c.meas ? '' : '≈ '}${TC.fmt(c.tps)}</b><small>tok/s</small>`;
      const note = c.r.state === 'storm' ? `Needs ${gb(c.r.need)}, has ${gb(c.r.usable)}` : c.r.state === 'cloud' ? 'Part of it spills into RAM' : '';
      return `<div class="hh-row ${c.k}" data-state="${c.r.state}"><div class="hh-top"><span class="dot"></span><span class="hh-name">${esc(c.h.name)}</span>${tag}<span class="hh-num">${num}</span></div>
        <div class="hh-track"><i style="width:${c.r.state === 'storm' ? 0 : Math.max(2, c.tps / top * 100)}%"></i></div>${note ? `<div class="hh-note">${esc(note)}</div>` : ''}</div>`;
    }).join('');
    const [x, y] = cols; let v;
    if (x.r.state === 'storm' && y.r.state === 'storm') v = `Neither machine can run ${esc(m.name)}.`;
    else if (x.r.state === 'storm' || y.r.state === 'storm') { const w = x.r.state === 'storm' ? y : x; v = `Only <b>${esc(w.h.name)}</b> can run ${esc(m.name)}.`; }
    else { const [f, s2] = x.tps >= y.tps ? [x, y] : [y, x], q = f.tps / s2.tps; v = q < 1.08 ? `About <b>equally fast</b> on ${esc(m.name)}.` : `<b>${esc(f.h.name)}</b> is <b>${q.toFixed(1)}× faster</b> on ${esc(m.name)}.`; }
    const n = cols.filter(c => c.meas).length, live = cols.filter(c => c.r.state !== 'storm').length;
    const src = !live ? '' : n === live ? (n === 2 ? 'Both measured by owners' : 'Measured by owners') : n ? `${esc(cols.find(c => c.meas).h.name)} measured, the other an estimate` : live === 2 ? 'Both from the formula: no owner runs yet' : 'From the formula: no owner runs yet';
    $('#duelVerdict').innerHTML = `${v}${src ? `<small>${src}</small>` : ''}`;
    if (!$('#raceBox').hidden) setupRace();
  }
  // view A: race — both machines write the same 250-token answer at their forecast speed
  const ANSWER = 250;
  let race = null;
  function setupRace() {
    const m = TC.model(cmp.model);
    const lanes = ['a', 'b'].map(s => { const c = side(s), r = { ...c.r, tps: c.tps }; return { s, h: c.h, r, done: r.state === 'storm' ? Infinity : r.ttft * .1 + ANSWER / r.tps }; });
    $('#race').innerHTML = lanes.map(l => `<div class="lane ${l.s}" data-state="${l.r.state}"><div class="lane-head"><span class="dot"></span><b>${esc(l.h.name)}</b><span class="wxicon">${ICON[l.r.state]}</span><span class="lane-t mono">${l.r.state === 'storm' ? '' : '0.0 s'}</span></div>${l.r.state === 'storm' ? `<div class="lane-storm">Won't load. ${esc(m.name)} needs ${gb(l.r.need)}, this machine has ${gb(l.r.usable)}.</div>` : `<div class="track"><i></i><span class="finish"></span></div><div class="lane-text mono"></div>`}</div>`).join('');
    race = { lanes, start: performance.now(), ended: false };
    const [x, y] = lanes, name = l => esc(l.h.name);
    let msg;
    if (x.done === Infinity && y.done === Infinity) msg = `Neither machine can run ${esc(m.name)}.`;
    else if (x.done === Infinity || y.done === Infinity) { const w = x.done === Infinity ? y : x; msg = `Only <b>${name(w)}</b> can run ${esc(m.name)}. It writes the answer in <b>${w.done.toFixed(1)} s</b>.`; }
    else { const [f, s] = x.done <= y.done ? [x, y] : [y, x]; msg = `<b>${name(f)}</b> writes the ${ANSWER}-token answer in <b>${f.done.toFixed(1)} s</b>. ${name(s)} needs ${s.done.toFixed(1)} s${s.done / f.done >= 1.1 ? `, ${(s.done / f.done).toFixed(1)}× longer` : ''}.`; }
    $('#raceResult').innerHTML = msg;
  }
  const raceEls = () => $$('#race .lane');
  let raceVisible = false;
  new IntersectionObserver(es => es.forEach(e => { raceVisible = e.isIntersecting; }), { threshold: .3 }).observe($('#raceBox'));
  (function raceLoop(now) {
    requestAnimationFrame(raceLoop);
    if (!race || race.ended || !raceVisible || $('#raceBox').hidden) return;
    if (!race.started) { race.start = now; race.started = true; }
    const t = reduce ? 999 : (now - race.start) / 1000, els = raceEls();
    let all = true;
    race.lanes.forEach((l, n) => {
      if (l.r.state === 'storm') return;
      const el = els[n]; if (!el) return;
      const count = Math.min(ANSWER, Math.max(0, (t - l.r.ttft * .1) * l.r.tps)), fin = count >= ANSWER;
      el.querySelector('.track i').style.width = (count / ANSWER * 100) + '%';
      const slow = !fin && t > 15;
      el.querySelector('.lane-t').textContent = fin ? l.done.toFixed(1) + ' s ✓' : slow ? `still writing · ~${Math.round(l.done)} s` : t.toFixed(1) + ' s';
      let txt = ''; for (let k = 0; k < Math.floor(count); k++) txt += toks[k % toks.length];
      el.querySelector('.lane-text').textContent = txt.slice(-150);
      el.classList.toggle('fin', fin);
      if (!fin && !slow) all = false;
    });
    if (all) race.ended = true;
  })(performance.now());
  $('#raceAgain').addEventListener('click', () => setupRace());
  $('#watchBtn').addEventListener('click', () => { const box = $('#raceBox'), open = box.hidden; box.hidden = !open; $('#watchBtn').setAttribute('aria-expanded', open); $('#watchBtn').textContent = open ? 'Hide the race' : 'Watch them write'; if (open) setupRace(); });
  cmpModel.addEventListener('change', () => { cmp.model = cmpModel.value; renderCompare(); });
  dA.addEventListener('change', () => { cmp.a = dA.value; renderCompare(); });
  dB.addEventListener('change', () => { cmp.b = dB.value; renderCompare(); });
  $('#swapBtn').addEventListener('click', () => { [cmp.a, cmp.b] = [cmp.b, cmp.a]; renderCompare(); });
  renderCompare();
  // replay the dot fill the first time Compare comes into view
  { let seen = false; new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !seen) { seen = true; renderCompare(); } }), { threshold: .3 }).observe($('#hhBars')); }
})();
