// Admin → Murabbi → Alumni: every cawangan of the "Alumni Back to School" sheet (same data as the portal's /alumni),
// read only. Figures follow the sheet's own columns: a dropdown column becomes a chart, a tick column a count.
// The SPM year comes from the "Alumni Sekolah" part of the Legality school tabs (UNIT_VIEWS.legality.alumni).
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAW = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA" };
  var ALL = "*", SHOW = 30;
  var state = { data: {}, errors: {}, waiting: 0, started: false };
  var branch = ALL, search = "", draw = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function widget(cls, title, meta) {
    var w = el("section", "w " + cls), h = el("div", "w-head");
    h.appendChild(el("h2", "w-title", title));
    if (meta) h.appendChild(el("span", "w-meta", meta));
    w.appendChild(h);
    return w;
  }
  function stat(label, value, note, lead) {
    var w = el("section", "w w-1 stat" + (lead ? " stat-lead" : ""));
    w.appendChild(el("h2", "stat-label", label));
    w.appendChild(el("p", "stat-value", String(value)));
    w.appendChild(el("p", "stat-note", note));
    return w;
  }
  function hbars(list, total) {
    var box = el("div", "hbars"), max = Math.max.apply(null, list.map(function (o) { return o.n; }).concat([1]));
    list.forEach(function (o) {
      var row = el("div", "hbar"), track = el("span", "hbar-track");
      row.appendChild(el("span", "hbar-label", o.k));
      track.appendChild(el("span", "hbar-fill")).style.width = Math.round((o.n / max) * 100) + "%";
      row.appendChild(track);
      row.appendChild(el("span", "hbar-value", String(o.n)));
      row.appendChild(el("span", "hbar-extra", pct(o.n, total) + "%"));
      box.appendChild(row);
    });
    return box;
  }
  function countBy(list, get) {
    var n = {};
    list.forEach(function (x) { var k = get(x) || "Belum diisi"; n[k] = (n[k] || 0) + 1; });
    return Object.keys(n).map(function (k) { return { k: k, n: n[k] }; }).sort(function (a, b) { return b.n - a.n || a.k.localeCompare(b.k); });
  }
  function table(heads, rows) {
    var wrap = el("div", "tbl-wrap"), t = el("table", "mtable mtd-table"), th = el("thead"), hr = el("tr"), tb = el("tbody");
    heads.forEach(function (h) { hr.appendChild(el("th", null, h)); });
    th.appendChild(hr); t.appendChild(th);
    rows.forEach(function (cells) {
      var r = el("tr");
      cells.forEach(function (c) { r.appendChild(el("td", c === "" ? "muted" : null, c === "" ? "–" : String(c))); });
      tb.appendChild(r);
    });
    t.appendChild(tb); wrap.appendChild(t);
    return wrap;
  }
  function key(label) { return String(label).toUpperCase().replace(/[^A-Z]+/g, " ").trim(); }

  // One person: { caw, nama, sekolah, pic, v: { "COLUMN LABEL": value } }
  function people(b) {
    var out = [];
    CAW.forEach(function (c) {
      var d = state.data[c];
      if (!d || (b !== ALL && b !== c)) return;
      var keys = d.columns.map(function (col) { return key(col.label); });
      d.rows.forEach(function (r) {
        var v = {};
        keys.forEach(function (k, i) { v[k] = r.v[i]; });
        if (!v.NAMA) return;
        var pic = keys.filter(function (k) { return /^PIC/.test(k); })[0];
        out.push({ caw: c, nama: v.NAMA, sekolah: v.SEKOLAH || "", pic: (pic && v[pic]) || "", hasPic: !!pic, v: v });
      });
    });
    return out;
  }
  // Columns of the sheet other than names, in sheet order (the same label in several cawangan counts once)
  function columns(b) {
    var seen = {}, out = [];
    CAW.forEach(function (c) {
      if (!state.data[c] || (b !== ALL && b !== c)) return;
      state.data[c].columns.forEach(function (col) {
        var k = key(col.label);
        if (seen[k]) return;
        seen[k] = 1; out.push({ key: k, label: col.label, kind: col.kind });
      });
    });
    return out;
  }

  function load() {
    state.errors = {}; state.waiting = CAW.length;
    CAW.forEach(function (c) {
      Api.fresh({ action: "alumni", cawangan: c }, function (d) { state.data[c] = d; if (draw) draw(); })
        .catch(function (e) { state.errors[c] = YoshErr(e); })
        .then(function () { state.waiting--; if (draw) draw(); });
    });
  }

  function listWidget(list, cols) {
    var w = widget("w-4", "Senarai Alumni", "");
    var meta = el("span", "w-meta");
    w.firstChild.appendChild(meta);
    var input = el("input", "alm-search");
    input.type = "search"; input.placeholder = "Cari nama, sekolah atau PIC"; input.value = search;
    input.setAttribute("aria-label", "Cari alumni");
    w.appendChild(input);
    var box = el("div");
    w.appendChild(box);
    var extra = cols.filter(function (c) { return /^(PROGRAM|PROGRESS|REPORTING)/.test(c.key); });
    var all = false;
    function rows() {
      var q = search.trim().toLowerCase();
      var hit = list.filter(function (p) { return !q || (p.nama + " " + p.sekolah + " " + p.pic).toLowerCase().indexOf(q) > -1; });
      meta.textContent = hit.length + " alumni";
      box.textContent = "";
      if (!hit.length) { box.appendChild(el("p", "w-empty", "Tiada alumni ditemui.")); return; }
      box.appendChild(table(["Nama", "Cawangan", "Sekolah", "PIC"].concat(extra.map(function (c) { return c.label; })),
        (all ? hit : hit.slice(0, SHOW)).map(function (p) {
          return [p.nama, CAW_NAME[p.caw], p.sekolah, p.pic].concat(extra.map(function (c) {
            var v = p.v[c.key];
            return v === true ? "✓" : v === false || v == null ? "" : v;
          }));
        })));
      if (!all && hit.length > SHOW) {
        var more = el("button", "link-btn mtd-more", "Tunjuk semua " + hit.length);
        more.type = "button";
        more.addEventListener("click", function () { all = true; rows(); });
        box.appendChild(more);
      }
    }
    input.addEventListener("input", function () { search = input.value; rows(); });
    rows();
    return w;
  }

  function render(host) {
    var top = el("div", "report-bar"), meta = el("p", "report-meta"), pick = el("label", "month-pick"), select = el("select");
    top.appendChild(meta);
    pick.appendChild(el("span", null, "Cawangan"));
    [ALL].concat(CAW).forEach(function (c) {
      var o = el("option", null, c === ALL ? "Semua cawangan" : CAW_NAME[c]);
      o.value = c;
      select.appendChild(o);
    });
    select.value = branch;
    select.addEventListener("change", function () { branch = select.value; draw(); });
    pick.appendChild(select);
    top.appendChild(pick);
    host.appendChild(top);
    var body = el("div");
    host.appendChild(body);

    draw = function () {
      if (!body.isConnected && body.parentNode !== host) return;
      if (body.contains(document.activeElement) && document.activeElement.type === "search") return;   // someone is typing: not redrawn
      body.textContent = "";
      var list = people(branch), cols = columns(branch), n = list.length;
      meta.textContent = (state.waiting ? "Memuatkan " + (CAW.length - state.waiting) + "/" + CAW.length + " cawangan… · " : "") + n + " alumni";
      var bad = CAW.filter(function (c) { return state.errors[c] && !state.data[c]; });
      if (bad.length) {
        body.appendChild(el("p", "report-warning", "Tidak dapat dibaca: " + bad.map(function (c) { return CAW_NAME[c] + " (" + state.errors[c] + ")"; }).join(" · ")));
        if (!state.waiting) {
          var again = el("button", "link-btn", "Cuba lagi");
          again.type = "button";
          again.addEventListener("click", load);
          body.appendChild(again);
        }
      }
      if (!Object.keys(state.data).length) return;

      var grid = el("div", "dash-grid mtd-grid");
      var schools = {};
      list.forEach(function (p) { if (p.sekolah) schools[p.caw + "|" + p.sekolah.toLowerCase()] = 1; });
      var noPic = list.filter(function (p) { return p.hasPic && !p.pic; }).length;
      grid.appendChild(stat("Alumni", n, "Alumni Back to School", true));
      grid.appendChild(stat("Sekolah", Object.keys(schools).length, "Ada sekurang-kurangnya seorang alumni"));
      grid.appendChild(stat("Tanpa PIC", noPic, noPic ? pct(noPic, n) + "% alumni" : "Semua ada PIC"));
      var spm = (window.UNIT_VIEWS.legality && window.UNIT_VIEWS.legality.alumni ? window.UNIT_VIEWS.legality.alumni() : [])
        .filter(function (a) { return branch === ALL || a.caw === branch; });
      grid.appendChild(stat("Alumni Sekolah", spm.length, "Nama dalam sheet Checklist Legality"));

      if (branch === ALL) {
        var cw = widget("w-2", "Ikut Cawangan", "");
        cw.appendChild(hbars(CAW.filter(function (c) { return state.data[c]; }).map(function (c) {
          return { k: CAW_NAME[c], n: list.filter(function (p) { return p.caw === c; }).length };
        }), n));
        grid.appendChild(cw);
      }
      var years = countBy(spm.filter(function (a) { return a.tahun; }), function (a) { return "SPM " + a.tahun; })
        .sort(function (a, b) { return b.k.localeCompare(a.k); });
      var yw = widget("w-2", "Ikut Tahun SPM", "Checklist Legality");
      if (years.length) {
        yw.appendChild(hbars(years.slice(0, 10), spm.length));
        var none = spm.filter(function (a) { return !a.tahun; }).length;
        if (none) yw.appendChild(el("p", "mtd-note", none + " alumni tiada tahun SPM."));
      } else yw.appendChild(el("p", "w-empty", "Belum ada tahun SPM diisi."));
      grid.appendChild(yw);

      cols.filter(function (c) { return c.kind === "list" && !/^(NAMA|SEKOLAH|PIC)/.test(c.key) && !(branch !== ALL && /^CAWANGAN/.test(c.key)); })
        .forEach(function (c) {
          var by = countBy(list, function (p) { return p.v[c.key]; });
          if (!n) return;
          var w = widget("w-2", c.label, by.length > 8 ? "8 teratas" : "");
          w.appendChild(hbars(by.slice(0, 8), n));
          grid.appendChild(w);
        });
      var ticks = cols.filter(function (c) { return c.kind === "check"; });
      if (ticks.length && n) {
        var tw = widget("w-2", "Sudah Ditanda", "Daripada " + n + " alumni");
        tw.appendChild(hbars(ticks.map(function (c) { return { k: c.label, n: list.filter(function (p) { return p.v[c.key] === true; }).length }; }), n));
        grid.appendChild(tw);
      }
      grid.appendChild(listWidget(list, cols));
      body.appendChild(grid);
    };
    draw();
    if (!state.started && Api && Api.configured) {
      state.started = true;
      if (window.YoshGate) window.YoshGate.ready(load); else load();   // the page may be drawn before the login
    }
  }

  window.addEventListener("yosh:unitdata", function () { if (draw) draw(); });   // SPM years come with the Legality data
  window.YoshAlumniAdmin = { render: render };
})();
