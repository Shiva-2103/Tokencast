/* Share images: draws a 1200x630 PNG of a forecast (night card) or of an owner's own run
   (blue "I measured this" card). Everything is drawn here in the browser, so no server is
   needed and nothing leaves the page until the visitor shares it. */
(function (TC) {
  var W = 1200, H = 630, PAD = 72;
  var C = { night: '#07090b', moss: '#2d4a28', text: '#e8efe6', mute: '#a3b39f', line: '#233325',
    mari: '#f2a516', mari2: '#f7c65e', good: '#3fb06d', bad: '#ff7a6e', cloud: '#dfe6ec',
    cobalt: '#1c3fa6', cobaltD: '#10286f', cream: '#f2e7c9' };
  var SANS = '"Inter Tight", system-ui, sans-serif', SERIF = '"Instrument Serif", Georgia, serif', MONO = '"JetBrains Mono", ui-monospace, monospace';

  var logo = null;
  function loadLogo() {
    if (logo) return logo;
    logo = new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = 'assets/logo.svg'; });
    return logo;
  }
  function fonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('600 34px "Inter Tight"'), document.fonts.load('400 30px "Inter Tight"'),
      document.fonts.load('italic 44px "Instrument Serif"'), document.fonts.load('500 150px "JetBrains Mono"')
    ]).catch(function () {});
  }

  // text that shrinks until it fits its width
  function fit(g, txt, font, size, maxW) {
    var s = size; do { g.font = font.replace('{s}', s); if (g.measureText(txt).width <= maxW) break; s -= 2; } while (s > 14);
    return s;
  }
  function pill(g, x, y, txt, bg, fg, right) {
    g.font = '600 24px ' + SANS;
    var w = g.measureText(txt).width + 40, h = 46, left = right ? x - w : x;
    g.fillStyle = bg; rr(g, left, y, w, h, 23); g.fill();
    g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(txt, left + 20, y + h / 2 + 1); g.textBaseline = 'alphabetic';
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  // the three weather icons, drawn the same way as the site's SVGs (60x60 box, scaled)
  function wx(g, state, x, y, s) {
    g.save(); g.translate(x, y); g.scale(s / 60, s / 60);
    if (state === 'clear') {
      g.fillStyle = C.mari; g.beginPath(); g.arc(30, 30, 12, 0, 7); g.fill();
      g.strokeStyle = C.mari; g.lineWidth = 3.2; g.lineCap = 'round';
      for (var a = 0; a < 360; a += 45) { var r = a * Math.PI / 180; g.beginPath(); g.moveTo(30 + 18 * Math.cos(r), 30 + 18 * Math.sin(r)); g.lineTo(30 + 25 * Math.cos(r), 30 + 25 * Math.sin(r)); g.stroke(); }
    } else if (state === 'cloud') {
      g.fillStyle = C.mari; g.beginPath(); g.arc(22, 22, 10, 0, 7); g.fill();
      g.fillStyle = C.cloud; g.beginPath(); g.ellipse(34, 38, 20, 11, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(27, 31, 11, 10, 0, 0, 7); g.fill();
    } else {
      g.fillStyle = '#56616c'; g.beginPath(); g.ellipse(30, 22, 22, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(22, 18, 11, 10, 0, 0, 7); g.fill();
      g.fillStyle = C.mari; g.beginPath(); [[31, 28], [22, 44], [30, 42], [25, 56], [41, 36], [32, 38], [37, 28]].forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); g.fill();
    }
    g.restore();
  }
  // memory dots: what the model needs against what the machine has (same rule as the site)
  function memDots(g, need, usable, x, y, w) {
    var n = 30, per = Math.max(need, usable) / n, fitN = Math.round(Math.min(need, usable) / per), cap = Math.round(usable / per), all = Math.round(Math.max(need, usable) / per);
    var step = w / n, r = Math.min(9, step * 0.34);
    for (var k = 0; k < all; k++) {
      g.fillStyle = k < fitN ? C.mari : k < cap ? '#2b3a2d' : C.bad;
      g.beginPath(); g.arc(x + step * k + step / 2, y, r, 0, 7); g.fill();
    }
  }
  function head(g, img, ink) {
    if (img) g.drawImage(img, PAD, 56, 56, 56);
    g.fillStyle = ink; g.font = '600 34px ' + SANS; g.fillText('Tokencast', PAD + (img ? 72 : 0), 96);
  }
  function canvas() { var c = document.createElement('canvas'); c.width = W; c.height = H; return c; }
  function blob(c) { return new Promise(function (ok, no) { try { c.toBlob(function (b) { b ? ok(b) : no(new Error('no image')); }, 'image/png'); } catch (e) { no(e); } }); }

  /* d: { hw, model, bits, state, tps, need, usable, badge: 'Measured'|'Verified'|'Estimate', note, price } */
  function forecast(d) {
    return Promise.all([fonts(), loadLogo()]).then(function (a) {
      var c = canvas(), g = c.getContext('2d');
      g.fillStyle = C.night; g.fillRect(0, 0, W, H);
      var glow = g.createRadialGradient(W - 120, 40, 20, W - 120, 40, 700); glow.addColorStop(0, 'rgba(45,74,40,.75)'); glow.addColorStop(1, 'rgba(45,74,40,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, H);
      head(g, a[1], C.text);
      var storm = d.state === 'storm';
      pill(g, W - PAD, 61, storm ? "Won't load" : d.badge, storm ? 'rgba(255,122,110,.18)' : d.badge === 'Estimate' ? '#1c261d' : 'rgba(63,176,109,.2)', storm ? C.bad : d.badge === 'Estimate' ? C.mute : '#8fe0b0', true);

      wx(g, d.state, PAD - 6, 150, 76);
      g.fillStyle = storm ? C.bad : d.state === 'cloud' ? C.cloud : C.mari2; g.font = 'italic 52px ' + SERIF; g.fillText(TC.WEATHER[d.state].title, PAD + 88, 196);
      var tw = g.measureText(TC.WEATHER[d.state].title).width;
      g.fillStyle = C.mute; g.font = '400 26px ' + SANS; g.fillText(storm ? 'The model is bigger than this machine can hold.' : TC.WEATHER[d.state].line, PAD + 88 + tw + 22, 194);

      if (storm) {
        g.fillStyle = C.text; g.font = 'italic 140px ' + SERIF; g.fillText("Won't load", PAD - 4, 370);
      } else {
        g.fillStyle = C.text; g.font = '500 156px ' + MONO; var sp = TC.fmt(d.tps); g.fillText(sp, PAD - 6, 372);
        var sw = g.measureText(sp).width;
        g.fillStyle = C.mute; g.font = '400 30px ' + SANS; g.fillText('tokens / second', PAD + sw + 18, 336);
        if (d.note) { g.font = '400 24px ' + SANS; g.fillText(d.note, PAD + sw + 18, 370); }
      }
      var line = d.model + ' · ' + d.bits + '-bit · on ' + d.hw;
      fit(g, line, '500 {s}px ' + SANS, 36, W - PAD * 2); g.fillStyle = C.text; g.fillText(line, PAD, 436);

      memDots(g, d.need, d.usable, PAD, 488, W - PAD * 2);
      g.fillStyle = C.mute; g.font = '400 24px ' + SANS;
      var mem = 'Needs ' + gb(d.need) + ' · has ' + gb(d.usable) + (d.price ? ' · ' + d.price : '');
      g.fillText(mem, PAD, 536);

      g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(PAD, 566); g.lineTo(W - PAD, 566); g.stroke();
      g.fillStyle = C.mute; g.font = '400 24px ' + SANS; g.fillText('Will it run? How fast? Check before you buy.', PAD, 604);
      g.fillStyle = C.mari; g.font = '600 30px ' + SANS; g.textAlign = 'right'; g.fillText('tokencast.fyi', W - PAD, 606); g.textAlign = 'left';
      return blob(c);
    });
  }

  /* d: { hw, model, bits, tps, forecast } — an owner's own measured run */
  function mine(d) {
    return Promise.all([fonts(), loadLogo()]).then(function (a) {
      var c = canvas(), g = c.getContext('2d');
      var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, C.cobalt); bg.addColorStop(1, C.cobaltD);
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(242,231,201,.07)';
      for (var y = 30; y < H; y += 36) for (var x = 30 + (y / 36 % 2) * 18; x < W; x += 36) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
      head(g, a[1], C.cream);
      pill(g, W - PAD, 61, 'I measured this', C.cream, C.cobalt, true);

      var who = 'My ' + d.hw + ' ran ' + d.model + ' · ' + d.bits + '-bit';
      fit(g, who, '500 {s}px ' + SANS, 38, W - PAD * 2); g.fillStyle = C.cream; g.fillText(who, PAD, 200);

      g.font = '500 170px ' + MONO; var sp = TC.fmt(d.tps); g.fillText(sp, PAD - 6, 380);
      var sw = g.measureText(sp).width;
      g.font = '400 32px ' + SANS; g.fillStyle = 'rgba(242,231,201,.8)'; g.fillText('tokens / second', PAD + sw + 20, 342);

      if (d.forecast > 0) {
        var off = (d.tps - d.forecast) / d.forecast, pct = Math.round(Math.abs(off) * 100);
        var vs = 'Forecast said ' + TC.fmt(d.forecast) + ' · ', tail = pct <= 2 ? 'spot on' : pct + '% ' + (off >= 0 ? 'faster' : 'slower');
        g.font = '400 30px ' + SANS; g.fillStyle = C.cream; g.fillText(vs, PAD, 448);
        var vw = g.measureText(vs).width;
        g.fillStyle = C.mari2; g.font = '600 30px ' + SANS; g.fillText(tail, PAD + vw, 448);
      }
      g.strokeStyle = 'rgba(242,231,201,.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(PAD, 538); g.lineTo(W - PAD, 538); g.stroke();
      g.fillStyle = C.cream; g.font = '400 24px ' + SANS; g.fillText('Measure yours:', PAD, 590);
      var mw = g.measureText('Measure yours: ').width;
      g.font = '500 26px ' + MONO; g.fillStyle = C.mari2; g.fillText('npx tokencast bench', PAD + mw, 591);
      g.fillStyle = C.cream; g.font = '600 30px ' + SANS; g.textAlign = 'right'; g.fillText('tokencast.fyi', W - PAD, 592); g.textAlign = 'left';
      return blob(c);
    });
  }
  function gb(n) { return n >= 100 ? Math.round(n) + ' GB' : n.toFixed(n < 10 ? 1 : 0) + ' GB'; }

  TC.card = { forecast: forecast, mine: mine };
})(window.TC);
