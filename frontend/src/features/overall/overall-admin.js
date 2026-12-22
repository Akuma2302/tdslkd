// Overall tab (admin): one screen over every unit. It loads nothing itself: each unit view that has figures gives
// them through overview(), and the tab is drawn again whenever a unit's data arrives ("yosh:unitdata").
//   overview() → { ready, loading, error, caw: { TENGAH: {…figures} }, act: [{ label, hint, n, caw: {TENGAH: n} }] }
//   open(sub)  → prepares that unit on one of its sub-tabs, all cawangan
// Used here: UNIT_VIEWS.legality (sekolah, status legal, program) and UNIT_VIEWS.mutarabbi (mutarobbi, Pembinaan).
(function () {
  "use strict";

  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA" };
  var CAW = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var UNITS = [{ id: "legality", name: "Legality" }, { id: "mutarabbi", name: "Mutarabbi" }];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function widget(cls, title, meta) {
    var w = el("section", "w " + cls);
    var h = el("div", "w-head");
    h.appendChild(el("h2", "w-title", title));
    if (meta) h.appendChild(el("span", "w-meta", meta));
    w.appendChild(h);
    return w;
  }
  function stat(label, value, note, lead) {
    var w = el("section", "w w-1 stat" + (lead ? " stat-lead" : ""));
    w.appendChild(el("h2", "stat-label", label));
    w.appendChild(el("p", "stat-value", value));
    w.appendChild(el("p", "stat-note", note));
    return w;
  }
  // The total of one figure; null while it is not known for any cawangan
  function total(caw, key) {
    var t = null;
    Object.keys(caw).forEach(function (c) { if (caw[c][key] != null) t = (t || 0) + caw[c][key]; });
    return t;
  }
  function show(v) { return v == null ? "–" : String(v); }
  function share(a, b) { return a == null || b == null ? "–" : a + "/" + b + (b ? " (" + pct(a, b) + "%)" : ""); }
  function shortDate(iso) {
    var p = iso.split("-");
    return new Date(+p[0], p[1] - 1, +p[2]).toLocaleDateString("ms-MY", { day: "numeric", month: "short" });
  }
  function openUnit(unit, sub) {
    window.UNIT_VIEWS[unit].open(sub);
    location.hash = "#" + unit;
  }
  function openButton(unit, sub, text) {
    var b = el("button", "lgd-act-go", text);
    b.type = "button";
    b.addEventListener("click", function () { openUnit(unit, sub); });
    return b;
  }

  function cawTable(L, M) {
    var ids = CAW.filter(function (c) { return L.caw[c] || M.caw[c]; });
    var w = widget("w-4", "Ikut Cawangan", ids.length ? ids.length + " cawangan" : "");
    if (!ids.length) { w.appendChild(el("p", "w-empty", L.error && M.error ? "Tidak dapat dimuatkan." : L.ready && M.ready ? "Belum ada data." : "Memuatkan…")); return w; }
    var wrap = el("div", "tbl-wrap"), t = el("table", "mtable mtd-table"), hr = el("tr");
    ["Cawangan", "Sekolah legal", "Mutarobbi", "Aktif", "Dalam Pembinaan", "Program bulan ini"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
    var th = el("thead"); th.appendChild(hr); t.appendChild(th);
    var tb = el("tbody");
    ids.forEach(function (c) {
      var l = L.caw[c] || {}, m = M.caw[c] || {}, r = el("tr");
      [CAW_NAME[c], share(l.legal, l.schools), show(m.mt), show(m.aktif), share(m.pb, m.mt), show(l.month)]
        .forEach(function (v) { r.appendChild(el("td", v === "–" ? "muted" : null, v)); });
      tb.appendChild(r);
    });
    t.appendChild(tb); wrap.appendChild(t); w.appendChild(wrap);
    return w;
  }

  function actWidget(data) {
    var all = [];
    UNITS.forEach(function (u) { data[u.id].act.forEach(function (a) { all.push({ u: u, a: a }); }); });
    all.sort(function (x, y) { return y.a.n - x.a.n; });
    var n = all.reduce(function (s, x) { return s + x.a.n; }, 0);
    var waiting = UNITS.filter(function (u) { return !data[u.id].ready; });
    var w = widget("w-2 lgd-act", "Perlu Tindakan", n ? n + " perkara" : "");
    all.forEach(function (x) {
      var row = el("div", "ov-act");
      row.appendChild(el("span", "ov-act-n", String(x.a.n)));
      var txt = el("span", "ov-act-text", x.a.label);
      var where = CAW.filter(function (c) { return x.a.caw[c]; }).sort(function (a, b) { return x.a.caw[b] - x.a.caw[a]; })
        .map(function (c) { return CAW_NAME[c] + " " + x.a.caw[c]; }).join(" · ");
      txt.appendChild(el("small", null, x.u.name + " · " + where));
      row.appendChild(txt);
      var b = openButton(x.u.id, "tindakan", "Lihat");
      b.setAttribute("aria-label", "Lihat " + x.a.label + " (" + x.u.name + ")");
      row.appendChild(b);
      w.appendChild(row);
    });
    if (!all.length && !waiting.length) w.appendChild(el("p", "lgd-act-clear", "✓ Tiada tindakan tertunggak."));
    else if (waiting.length) w.appendChild(el("p", "w-empty", "Belum termasuk " + waiting.map(function (u) { return u.name; }).join(" dan ") + "."));
    return w;
  }

  function soonWidget(L) {
    var list = L.soon;
    var w = widget("w-2", "Program Akan Datang", "14 hari");
    if (!list) { w.appendChild(el("p", "w-empty", L.progError ? "Tidak dapat memuatkan program. " + L.progError : "Memuatkan…")); return w; }
    if (!list.length) w.appendChild(el("p", "w-empty", "Tiada program dalam 14 hari akan datang."));
    list.slice(0, 6).forEach(function (p) {
      var row = el("div", "ov-prog");
      row.appendChild(el("span", "ov-prog-date", shortDate(p.mula)));
      var txt = el("span", "ov-act-text", p.nama || "(Tiada nama)");
      txt.appendChild(el("small", null, [p.sekolah, CAW_NAME[p.cawangan] || p.cawangan].filter(Boolean).join(" · ")));
      row.appendChild(txt);
      w.appendChild(row);
    });
    var b = openButton("legality", "program", list.length > 6 ? "Semua " + list.length + " program" : "Buka Program");
    b.classList.add("ov-more");
    w.appendChild(b);
    return w;
  }

  function render(panel) {
    panel.classList.add("dash");
    var host = el("div");
    panel.appendChild(host);
    function build() {
      var V = window.UNIT_VIEWS, data = { legality: V.legality.overview(), mutarabbi: V.mutarabbi.overview() };
      var L = data.legality, M = data.mutarabbi;
      host.textContent = "";
      UNITS.forEach(function (u) {
        if (data[u.id].error) host.appendChild(el("p", "report-warning", u.name + ": " + data[u.id].error));
      });
      var grid = el("div", "dash-grid");
      var wait = function (d) { return d.error && !d.ready ? "Tidak dapat dimuatkan" : "Memuatkan…"; };
      var schools = total(L.caw, "schools"), legal = total(L.caw, "legal"), month = total(L.caw, "month");
      var mt = total(M.caw, "mt"), aktif = total(M.caw, "aktif"), pb = total(M.caw, "pb");
      grid.appendChild(stat("Sekolah Legal", legal == null ? "–" : legal + "/" + schools, L.ready ? pct(legal, schools) + "% sekolah" : wait(L), true));
      grid.appendChild(stat("Mutarobbi Aktif", show(aktif), M.ready ? "Daripada " + (mt || 0) + " mutarobbi" : wait(M)));
      grid.appendChild(stat("Dalam Pembinaan", show(pb), M.ready ? pct(pb, mt) + "% daripada mutarobbi" : wait(M)));
      grid.appendChild(stat("Program Bulan Ini", show(month), L.soon ? "Semua cawangan" : L.progError ? "Tidak dapat dimuatkan" : "Memuatkan…"));
      grid.appendChild(cawTable(L, M));
      grid.appendChild(actWidget(data));
      grid.appendChild(soonWidget(L));
      host.appendChild(grid);
    }
    window.addEventListener("yosh:unitdata", build);
    build();
  }

  window.UNIT_VIEWS = window.UNIT_VIEWS || {};
  window.UNIT_VIEWS.overall = { render: render };
})();
