/* Live owner runs. Reads only the public setup_stats summary, through the cached
   /api/stats on the live site, or straight from Supabase when that isn't there.
   The summary is the median per machine + model + precision + engine. The publishable key is
   meant to be public: the database only lets it read that summary. */
(function (TC) {
  var SUPABASE_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';
  var PUBLISHABLE_KEY = 'sb_publishable_3kqs_Q7SEGhC083oXe3UWw_NJFd1iYs';
  var COLS = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at';

  var byKey = {};
  var live = TC.live = { status: 'loading', setups: 0, machines: 0, rows: [] };
  var key = function (hw, md, bits) { return hw + '|' + md + '|' + bits; };

  // Best row for a setup: the engine measured on the most machines, then the most runs.
  live.get = function (hw, md, bits) { return byKey[key(hw, md, bits)] || null; };

  live.ready = (function () {
    if (!window.fetch) { live.status = 'off'; return Promise.resolve(live); }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    var opts = { signal: ctl ? ctl.signal : undefined };
    var direct = function () {
      return fetch(SUPABASE_URL + '/rest/v1/setup_stats?select=' + COLS, {
        headers: { apikey: PUBLISHABLE_KEY, Accept: 'application/json' }, signal: opts.signal
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    };
    // On the live site /api/stats is a cached copy (Cloudflare Pages Function).
    // Locally it doesn't exist, so fall back to Supabase directly.
    var cached = /^https?:$/.test(location.protocol)
      ? fetch('/api/stats', opts).then(function (r) {
          var t = r.headers.get('content-type') || '';
          if (!r.ok || t.indexOf('json') < 0) throw new Error('no cache');
          return r.json();
        })
      : Promise.reject(new Error('no cache'));
    return cached.catch(direct).then(function (rows) {
      if (!Array.isArray(rows)) throw new Error('bad data');
      clearTimeout(timer);
      var devices = {};
      rows.forEach(function (x) {
        x.median_tps = Number(x.median_tps); x.runs = Number(x.runs); x.devices = Number(x.devices);
        if (!(x.median_tps > 0)) return;
        var k = key(x.hardware_id, x.model_id, x.bits), cur = byKey[k];
        if (!cur || x.devices > cur.devices || (x.devices === cur.devices && x.runs > cur.runs)) byKey[k] = x;
        devices[x.hardware_id] = 1;
      });
      live.rows = rows;
      live.setups = Object.keys(byKey).length;
      live.machines = Object.keys(devices).length;
      live.status = 'ok';
      return live;
    }).catch(function () { clearTimeout(timer); live.status = 'off'; return live; });
  })();
})(window.TC);
