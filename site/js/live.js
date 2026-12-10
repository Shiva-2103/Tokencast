/* Live numbers shared by owners. Reads only the public summaries (never raw runs):
     setup_stats    measured with the CLI (Measured, Verified)
     reported_stats pasted on the website (Reported)
   through the cached /api/stats on the live site, or straight from Supabase when that
   isn't there. The publishable key is meant to be public: it can only read summaries. */
(function (TC) {
  var SUPABASE_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';
  var PUBLISHABLE_KEY = 'sb_publishable_3kqs_Q7SEGhC083oXe3UWw_NJFd1iYs';
  var SETUP_COLS = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at,min_tps,max_tps,min_vram_share,cloud';
  var SETUP_COLS_OLD = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at';
  var REPORTED_COLS = 'hardware_id,model_id,bits,median_tps,runs,devices,last_run_at';

  var byKey = {}, repByKey = {};
  var live = TC.live = { status: 'loading', setups: 0, machines: 0, reported: 0, rows: [] };
  var key = function (hw, md, bits) { return hw + '|' + md + '|' + bits; };

  // Best measured row for a setup: the engine measured on the most machines, then the most runs.
  live.get = function (hw, md, bits) { return byKey[key(hw, md, bits)] || null; };
  live.getReported = function (hw, md, bits) { return repByKey[key(hw, md, bits)] || null; };

  var num = function (x, f) { x[f] = Number(x[f]); };
  function ingest(setups, reported) {
    var machines = {};
    (setups || []).forEach(function (x) {
      num(x, 'median_tps'); num(x, 'runs'); num(x, 'devices');
      if (x.min_tps != null) { num(x, 'min_tps'); num(x, 'max_tps'); }
      if (x.min_vram_share != null) num(x, 'min_vram_share');
      if (!(x.median_tps > 0)) return;
      var k = key(x.hardware_id, x.model_id, x.bits), cur = byKey[k];
      if (!cur || x.devices > cur.devices || (x.devices === cur.devices && x.runs > cur.runs)) byKey[k] = x;
      machines[x.hardware_id] = 1;
    });
    (reported || []).forEach(function (x) {
      num(x, 'median_tps'); num(x, 'runs'); num(x, 'devices');
      if (x.median_tps > 0) { repByKey[key(x.hardware_id, x.model_id, x.bits)] = x; machines[x.hardware_id] = 1; }
    });
    live.rows = setups || [];
    live.setups = Object.keys(byKey).length;
    live.reported = Object.keys(repByKey).length;
    live.machines = Object.keys(machines).length;
    live.status = 'ok';
    return live;
  }

  function load() {
    if (!window.fetch) { live.status = 'off'; return Promise.resolve(live); }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    var signal = ctl ? ctl.signal : undefined;
    var rest = function (view, cols) {
      return fetch(SUPABASE_URL + '/rest/v1/' + view + '?select=' + cols, {
        headers: { apikey: PUBLISHABLE_KEY, Accept: 'application/json' }, signal: signal
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    };
    var direct = function () {
      return Promise.all([rest('setup_stats', SETUP_COLS).catch(function () { return rest('setup_stats', SETUP_COLS_OLD); }),
                          rest('reported_stats', REPORTED_COLS).catch(function () { return []; })])
        .then(function (a) { return { setups: a[0], reported: a[1] }; });
    };
    // On the live site /api/stats is a cached copy (Cloudflare Pages Function).
    var cached = /^https?:$/.test(location.protocol)
      ? fetch('/api/stats', { signal: signal }).then(function (r) {
          var t = r.headers.get('content-type') || '';
          if (!r.ok || t.indexOf('json') < 0) throw new Error('no cache');
          return r.json();
        })
      : Promise.reject(new Error('no cache'));
    return cached.catch(direct).then(function (d) {
      clearTimeout(timer);
      if (Array.isArray(d)) d = { setups: d, reported: [] };    // older /api/stats shape
      if (!d || !Array.isArray(d.setups)) throw new Error('bad data');
      byKey = {}; repByKey = {};
      return ingest(d.setups, d.reported);
    }).catch(function () { clearTimeout(timer); live.status = 'off'; return live; });
  }
  live.ready = load();
  live.reload = function () { live.ready = load(); return live.ready; };

})(window.TC);
