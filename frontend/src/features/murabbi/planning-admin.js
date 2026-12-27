// Admin → Murabbi → Planning Murabbi: every school's weekly plan from the portal page /planning, read only.
// GET "planningSummary" → { rows: [week, …], murabbi: [{ cawangan, sekolah, nama }] }; the schools themselves come
// from "schoolList" of each cawangan, so a school with no plan yet is listed too.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAW = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA" };
  var BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"];
  var COLS = [["pic", "PIC"], ["tema", "Tema"], ["pengisi", "Pengisi"], ["pancang", "Tanam pancang"], ["game", "Game"], ["cta", "CTA"]];
  var ALL = "*";
  var state = { data: null, schools: {}, bad: {}, error: "", waiting: 0, started: false };
  var branch = ALL, show = "semua", search = "", open = {}, draw = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function stat(label, value, note, lead) {
    var w = el("section", "w w-1 stat" + (lead ? " stat-lead" : ""));
    w.appendChild(el("h2", "stat-label", label));
    w.appendChild(el("p", "stat-value", String(value)));
    w.appendChild(el("p", "stat-note", note));
    return w;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dayText(s) {
    var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? +m[3] + " " + BULAN[+m[2] - 1] + " " + m[1] : s || "–";
  }
  // Monday to Sunday of today
  function thisWeek() {
    var d = new Date(), a = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return [isoOf(a), isoOf(new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6))];
  }
  function load() {
    state.error = ""; state.waiting = CAW.length + 1;
    function end() { state.waiting--; if (draw) draw(); }
    Api.fresh({ action: "planningSummary" }, function (d) { state.data = d; if (draw) draw(); })
      .catch(function (e) { state.error = YoshErr(e); }).then(end);
    CAW.forEach(function (c) {
      Api.fresh({ action: "schoolList", cawangan: c }, function (d) { state.schools[c] = d; delete state.bad[c]; if (draw) draw(); })
        .catch(function (e) { state.bad[c] = YoshErr(e); }).then(end);
    });
  }
  // One entry per school: { caw, nama, penuh, murabbi: "A, B", rows }
  function schools() {
    var out = [], at = {};
    function add(c, n, penuh) {
      var k = c + "|" + n;
      if (!at[k]) { at[k] = { caw: c, nama: n, penuh: penuh || "", murabbi: [], rows: [] }; out.push(at[k]); }
      return at[k];
    }
    CAW.forEach(function (c) { var d = state.schools[c]; if (d) (d.schools || []).forEach(function (n) { add(c, n, (d.penuh || {})[n]); }); });
    state.data.rows.forEach(function (r) { add(r.cawangan, r.sekolah).rows.push(r); });
    state.data.murabbi.forEach(function (m) { var s = at[m.cawangan + "|" + m.sekolah]; if (s && s.murabbi.indexOf(m.nama) < 0) s.murabbi.push(m.nama); });
    return out.sort(function (a, b) { return CAW.indexOf(a.caw) - CAW.indexOf(b.caw) || a.nama.localeCompare(b.nama); });
  }

  function planTable(rows) {
    var wrap = el("div", "tbl-wrap"), t = el("table", "mtable pn-table"), th = el("thead"), hr = el("tr"), tb = el("tbody");
    ["Week", "Tarikh", "Update"].concat(COLS.map(function (c) { return c[1]; })).forEach(function (h) { hr.appendChild(el("th", null, h)); });
    th.appendChild(hr); t.appendChild(th);
    rows.slice().sort(function (a, b) { return b.tarikh.localeCompare(a.tarikh) || b.week - a.week; }).forEach(function (r) {
      var tr = el("tr");
      tr.appendChild(el("td", null, String(r.week)));
      tr.appendChild(el("td", "pn-nowrap", dayText(r.tarikh)));
      tr.appendChild(el("td", r.done ? "pn-yes" : "muted", r.done ? "✓ Sudah" : "Belum"));
      COLS.forEach(function (c) { tr.appendChild(el("td", r[c[0]] ? "pn-text" : "muted", r[c[0]] || "–")); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); wrap.appendChild(t);
    return wrap;
  }

  function person(p, wk) {
    var det = el("details", "pj-sec pn-person"), key = p.caw + "|" + p.nama;
    det.open = !!open[key];
    var sum = el("summary", "pj-sec-head"), mid = el("span", "pn-mid");
    mid.appendChild(el("span", "pn-date", p.nama));
    mid.appendChild(el("span", "pn-who", [CAW_NAME[p.caw] || p.caw, p.murabbi.length ? "Murabbi: " + p.murabbi.join(", ") : "Belum ada murabbi dalam Profil"].join(" · ")));
    sum.appendChild(mid);
    var now = p.rows.some(function (r) { return r.tarikh >= wk[0] && r.tarikh <= wk[1]; });
    sum.appendChild(el("span", "pn-count" + (p.rows.length ? now ? " is-now" : "" : " is-none"),
      !p.rows.length ? "Belum isi" : p.rows.length + " week" + (now ? " · ada minggu ini" : "")));
    det.appendChild(sum);
    var body = el("div", "pj-sec-body"), filled = false;
    det.appendChild(body);
    function fill() {
      if (filled) return;
      filled = true;
      body.appendChild(p.rows.length ? planTable(p.rows) : el("p", "w-empty", "Belum ada planning untuk sekolah ini."));
    }
    if (det.open) fill();
    det.addEventListener("toggle", function () { open[key] = det.open; if (det.open) fill(); });
    return det;
  }

  function picker(label, items, value, onPick) {
    var l = el("label", "month-pick"), s = el("select");
    l.appendChild(el("span", null, label));
    items.forEach(function (i) { var o = el("option", null, i[1]); o.value = i[0]; s.appendChild(o); });
    s.value = value;
    s.addEventListener("change", function () { onPick(s.value); draw(); });
    l.appendChild(s);
    return l;
  }

  function render(host) {
    var top = el("div", "report-bar"), meta = el("p", "report-meta"), tools = el("div", "report-tools");
    top.appendChild(meta);
    tools.appendChild(picker("Cawangan", [[ALL, "Semua cawangan"]].concat(CAW.map(function (c) { return [c, CAW_NAME[c]]; })), branch, function (v) { branch = v; }));
    tools.appendChild(picker("Paparan", [["semua", "Semua sekolah"], ["sudah", "Sudah isi"], ["belum", "Belum isi"], ["minggu", "Ada planning minggu ini"]], show, function (v) { show = v; }));
    top.appendChild(tools);
    host.appendChild(top);
    var figures = el("div", "dash-grid mtd-grid"), input = el("input", "alm-search pn-search"), note = el("div"), list = el("div");
    input.type = "search"; input.placeholder = "Cari sekolah atau murabbi"; input.value = search;
    input.setAttribute("aria-label", "Cari sekolah atau murabbi");
    input.addEventListener("input", function () { search = input.value; draw(); });
    [note, figures, input, list].forEach(function (n) { host.appendChild(n); });

    draw = function () {
      if (list.parentNode !== host) return;
      note.textContent = ""; figures.textContent = ""; list.textContent = "";
      var have = !!state.data;
      figures.hidden = input.hidden = !have;
      meta.textContent = state.waiting ? "Memuatkan planning…" : "";
      if (state.error) {
        note.appendChild(el("p", "report-warning", "Tidak dapat memuatkan planning. " + state.error));
        var again = el("button", "link-btn", "Cuba lagi");
        again.type = "button";
        again.addEventListener("click", load);
        note.appendChild(again);
      }
      if (!have) return;
      var bad = CAW.filter(function (c) { return state.bad[c] && !state.schools[c]; });
      if (bad.length) note.appendChild(el("p", "report-warning", "Senarai sekolah tidak dapat dibaca: " + bad.map(function (c) { return CAW_NAME[c]; }).join(", ") + ". Hanya sekolah yang ada planning ditunjukkan."));
      var wk = thisWeek();
      var inWeek = function (r) { return r.tarikh >= wk[0] && r.tarikh <= wk[1]; };
      var base = schools().filter(function (p) { return branch === ALL || p.caw === branch; });
      var filled = base.filter(function (p) { return p.rows.length; }), nowN = base.filter(function (p) { return p.rows.some(inWeek); }).length;
      var weeks = 0, done = 0;
      base.forEach(function (p) { p.rows.forEach(function (r) { weeks++; if (r.done) done++; }); });
      figures.appendChild(stat("Sekolah", base.length, branch === ALL ? "Semua cawangan" : CAW_NAME[branch], true));
      figures.appendChild(stat("Sudah isi planning", filled.length, base.length - filled.length + " belum isi"));
      figures.appendChild(stat("Ada planning minggu ini", nowN, dayText(wk[0]) + " – " + dayText(wk[1])));
      figures.appendChild(stat("Sudah update", done, "Daripada " + weeks + " week"));
      var q = search.trim().toLowerCase();
      var shown = base.filter(function (p) {
        if (show === "sudah" && !p.rows.length || show === "belum" && p.rows.length || show === "minggu" && !p.rows.some(inWeek)) return false;
        return !q || (p.nama + " " + p.penuh + " " + p.murabbi.join(" ")).toLowerCase().indexOf(q) > -1;
      });
      if (!state.waiting) meta.textContent = shown.length + " sekolah";
      if (!shown.length) list.appendChild(el("p", "w-empty", "Tiada sekolah ditemui."));
      shown.forEach(function (p) { list.appendChild(person(p, wk)); });
    };
    draw();
    if (!state.started && Api && Api.configured) {
      state.started = true;
      if (window.YoshGate) window.YoshGate.ready(load); else load();   // the page may be drawn before the login
    }
  }

  window.YoshPlanningAdmin = { render: render };
})();
