// Live counts from the cached summaries (Cloudflare /api/stats). Text only, never markup.
(function () {
  var el = document.getElementById('live');
  fetch('/api/stats').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    var rows = (d && d.setups) || [], hw = {}, runs = 0, ver = 0;
    rows.forEach(function (x) { hw[x.hardware_id] = 1; runs += Number(x.runs) || 0; if (x.verified) ver++; });
    var n = Object.keys(hw).length;
    el.textContent = '';
    var add = function (t, b) { var s = document.createElement(b ? 'b' : 'span'); s.textContent = t; el.appendChild(s); };
    add('Live: '); add(String(rows.length), 1); add(' setups measured from '); add(String(runs), 1);
    add(' shared runs on '); add(String(n), 1); add(n === 1 ? ' machine type' : ' machine types');
    add(' · '); add(String(ver), 1); add(' Verified');
  }).catch(function () { el.textContent = 'Live counts appear on the live site.'; });
})();
