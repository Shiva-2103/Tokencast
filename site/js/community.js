/* Community page: totals, one dot per real run, machines wanted, setups close to Verified,
   the latest runs. Reads the same public summaries as the forecast (TC.live). Everything that
   comes from the data is written as text, never as markup. */
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
  var ago = function (t) {
    var s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 90) return 'just now'; if (s < 3600) return plural(Math.round(s / 60), 'minute') + ' ago';
    if (s < 86400) return plural(Math.round(s / 3600), 'hour') + ' ago'; if (s < 86400 * 30) return plural(Math.round(s / 86400), 'day') + ' ago';
    return 'on ' + new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };
  var MAX_DOTS = 300, NEED = 3;

  // copy buttons on the commands
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy'; }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(function () { done('Copied'); }, function () { done('Select it'); });
      else done('Select it');
    });
  });

  function totals(rows) {
    var runs = 0, hw = {}, ver = 0;
    rows.forEach(function (x) { runs += Number(x.runs) || 0; hw[x.hardware_id] = 1; if (x.verified) ver++; });
    $('#tRuns').textContent = runs.toLocaleString('en-IN');
    $('#tSetups').textContent = rows.length;
    $('#tMachines').textContent = Object.keys(hw).length;
    $('#tVer').textContent = ver;
    return runs;
  }

  // the tally: one dot per run, coloured by machine type (or one dot per few runs once there are many)
  function tally(rows, runs) {
    var box = $('#dots'); box.textContent = '';
    if (!runs) {
      for (var g = 0; g < 12; g++) box.appendChild(el('i', 'ghost'));
      $('#tallyNote').textContent = 'No runs yet. Yours could be the first dot.';
      return;
    }
    var per = Math.max(1, Math.ceil(runs / MAX_DOTS));
    box.style.setProperty('--d', (runs / per < 40 ? 24 : runs / per < 120 ? 18 : 14) + 'px');   // fewer runs, bigger dots
    var cats = ['laptop', 'desktop', 'cloud', 'workstation'];
    cats.forEach(function (c) {
      var n = 0;
      rows.forEach(function (x) { var h = TC.hw(x.hardware_id); if (h && h.cat === c) n += Number(x.runs) || 0; });
      for (var k = 0; k < Math.round(n / per); k++) box.appendChild(el('i', c));
    });
    $('#tallyNote').textContent = per === 1 ? plural(runs, 'run') + ' shared so far, each one a full bench: a warm-up and three answers.'
      : 'Each dot is ' + per + ' runs. ' + runs.toLocaleString('en-IN') + ' shared so far.';
  }

  function wanted(rows) {
    var have = {}; rows.forEach(function (x) { have[x.hardware_id] = 1; });
    var order = { laptop: 0, desktop: 1, cloud: 2, workstation: 3 };
    var list = TC.HW.filter(function (h) { return h.listed && !have[h.id]; }).sort(function (a, b) { return order[a.cat] - order[b.cat]; });
    var grid = $('#wantGrid'); grid.textContent = '';
    if (!list.length) { grid.appendChild(el('div', 'card empty', 'Every listed machine has at least one run. Thank you! Any other NVIDIA GPU shows up the day someone shares a run from it.')); return; }
    var md = TC.model('l8');
    list.forEach(function (h) {
      var c = el('div', 'card want');
      c.appendChild(el('span', 'tag', h.cat === 'cloud' ? 'Free cloud' : 'No runs yet'));
      c.appendChild(el('h3', null, h.name));
      var p = TC.PRICES && TC.PRICES[h.id];
      c.appendChild(el('div', 'spec', h.mem + ' GB · ' + (h.cat === 'cloud' ? 'free on Kaggle' : p ? 'from ' + TC.inr(p.low) + ' in India' : h.price)));
      if (md) {
        var r = TC.estimate(h, md, 4, 4096), f = el('div', 'fc');
        f.appendChild(document.createTextNode('Forecast for ' + md.name + ': '));
        f.appendChild(el('b', null, r.state === 'storm' ? "won't load" : '≈ ' + TC.fmt(r.tps) + ' tok/s'));
        c.appendChild(f);
        var a = el('a', 'first', h.cat === 'cloud' ? 'Run it free on Kaggle' : 'Own one? Add the first run');
        a.href = h.cat === 'cloud' ? 'https://www.kaggle.com/code/shivashanmugam21/tokencast-bench' : '#join';
        if (h.cat === 'cloud') a.rel = 'noopener';
        c.appendChild(a);
      }
      grid.appendChild(c);
    });
    // phones: four wanted machines first, the rest one tap away
    var more = $('#wantMore');
    grid.classList.toggle('clip', list.length > 4);
    more.hidden = list.length <= 4;
    more.textContent = 'Show all ' + list.length + ' machines';
  }
  $('#wantMore').addEventListener('click', function () { $('#wantGrid').classList.remove('clip'); this.hidden = true; });

  function near(rows) {
    var list = rows.filter(function (x) { return !x.cloud && !x.verified && TC.hw(x.hardware_id) && TC.model(x.model_id); })
      .sort(function (a, b) { return (b.agreeing_devices || b.devices) - (a.agreeing_devices || a.devices) || b.runs - a.runs; }).slice(0, 9);
    var grid = $('#nearGrid'); grid.textContent = '';
    if (!list.length) { grid.appendChild(el('div', 'card empty', 'No laptop or desktop setups waiting yet. The first run on a laptop or desktop card starts the count here.')); return; }
    list.forEach(function (x) {
      var h = TC.hw(x.hardware_id), m = TC.model(x.model_id), have = Math.min(NEED, Number(x.agreeing_devices || x.devices) || 1);
      var c = el('div', 'card near'), row = el('div', 'row');
      row.appendChild(el('h3', null, h.name));
      row.appendChild(el('span', 'tps', TC.fmt(Number(x.median_tps)) + ' tok/s'));
      c.appendChild(row);
      c.appendChild(el('div', 'sub', m.name + ' · ' + x.bits + '-bit · ' + x.engine));
      var meter = el('div', 'meter');
      for (var k = 0; k < NEED; k++) meter.appendChild(el('i', k < have ? 'on' : ''));
      meter.appendChild(el('span', null, 'needs ' + plural(NEED - have, 'more machine')));
      c.appendChild(meter);
      grid.appendChild(c);
    });
  }

  function latest(rows) {
    var list = rows.filter(function (x) { return TC.hw(x.hardware_id) && TC.model(x.model_id); })
      .sort(function (a, b) { return (Date.parse(b.last_run_at) || 0) - (Date.parse(a.last_run_at) || 0); }).slice(0, 8);
    var feed = $('#feed'); feed.textContent = '';
    if (!list.length) { var e = el('li'); e.appendChild(el('span', 'meta', 'No runs yet.')); feed.appendChild(e); return; }
    list.forEach(function (x) {
      var h = TC.hw(x.hardware_id), m = TC.model(x.model_id), li = el('li'), what = el('span', 'what', h.name);
      what.appendChild(el('small', null, ' · ' + m.name + ' · ' + x.bits + '-bit'));
      what.appendChild(el('span', 'badge' + (x.verified ? ' ver' : ''), x.verified ? 'Verified' : 'Measured'));
      li.appendChild(what);
      li.appendChild(el('span', 'tps', TC.fmt(Number(x.median_tps)) + ' tok/s'));
      var t = Date.parse(x.last_run_at);
      li.appendChild(el('span', 'meta', plural(Number(x.runs) || 0, 'run') + ' on ' + plural(Number(x.devices) || 1, 'machine') + ' · ' + x.engine + (t ? ' · newest ' + ago(t) : '')));
      feed.appendChild(li);
    });
  }

  // the card owners get after sharing, drawn from a real run when there is one
  function sample(rows) {
    if (!TC.card) return;
    var x = rows.filter(function (r) { return !r.cloud && TC.hw(r.hardware_id) && TC.model(r.model_id); })
      .sort(function (a, b) { return b.runs - a.runs; })[0];
    var h = x ? TC.hw(x.hardware_id) : TC.hw('l5060'), m = x ? TC.model(x.model_id) : TC.model('l8'), q = x ? Number(x.bits) : 4;
    var tps = x ? Number(x.median_tps) : 51.54, fc = TC.estimate(h, m, q, 4096).tps;
    TC.card.mine({ hw: h.name, model: m.name, bits: q, tps: tps, forecast: fc }).then(function (b) {
      var img = $('#sample'); img.src = URL.createObjectURL(b);
      img.alt = 'Example card: My ' + h.name + ' ran ' + m.name + ' at ' + TC.fmt(tps) + ' tokens per second';
    }).catch(function () {});
  }

  function draw() {
    var l = TC.live, rows = l && l.status === 'ok' ? l.rows.filter(function (x) { return Number(x.median_tps) > 0; }) : [];
    $('#liveOff').hidden = !(l && l.status === 'off');
    var runs = totals(rows);
    tally(rows, runs); wanted(rows); near(rows); latest(rows); sample(rows);
  }
  if (TC.live) TC.live.ready.then(draw); else draw();
})();
