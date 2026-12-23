// Unit Mutarabbi dashboard (admin): every cawangan's Pentajmikan (who the mutarobbi are) and Pembinaan (their
// KPI level), from GET "mutarabbiSummary" (Legality API, admin code only). One light row per mutarobbi — no phone
// numbers or parents' details — and everything here is counted from those rows.
// Sub-tabs: Ringkasan · Pembinaan (KPI) · Murabbi · Perlu Tindakan · Sekolah.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var ALL = "*";
  var LEVELS = ["New", "Level 1", "Level 2", "Level 3", "Level 4", "Level Final"];
  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA" };
  var STALE_DAYS = 30;
  var SUBS = [
    { id: "ringkasan", label: "Ringkasan" }, { id: "kpi", label: "Pembinaan" }, { id: "murabbi", label: "Murabbi" },
    { id: "tindakan", label: "Perlu Tindakan" }, { id: "sekolah", label: "Sekolah" }
  ];
  var Q = { action: "mutarabbiSummary" };
  var state = { data: null, loading: false, error: "", needKod: false };
  var redraws = [];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function store(key, value) {
    try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch (e) {}
    return null;
  }
  function changed() {
    redraws.forEach(function (f) { f(); });
    drawSide();
    window.dispatchEvent(new Event("yosh:unitdata"));
  }
  function load() {
    if (!Api || !Api.configured) return;
    if (!Api.getKod()) { state.needKod = true; changed(); return; }
    state.loading = true; state.error = ""; state.needKod = false;
    Api.fresh(Q, function (d) { state.data = d; changed(); })
      .catch(function (e) {
        if (e.kod) state.needKod = true;
        state.error = YoshErr(e);
      })
      .then(function () { state.loading = false; changed(); });
  }

  // ---------- Helpers ----------

  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function cawName(c) { return CAW_NAME[c] || c; }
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
  function hbar(label, value, max, extra) {
    var row = el("div", "hbar");
    row.appendChild(el("span", "hbar-label", label)).title = label;
    var track = el("span", "hbar-track");
    track.appendChild(el("span", "hbar-fill")).style.width = (max ? Math.min(100, Math.round((value / max) * 100)) : 0) + "%";
    row.appendChild(track);
    row.appendChild(el("span", "hbar-value", String(value)));
    if (extra != null) row.appendChild(el("span", "hbar-extra", extra));
    return row;
  }
  function empty(w, text) { w.appendChild(el("p", "w-empty", text)); return w; }
  function table(heads, rows) {
    var wrap = el("div", "tbl-wrap");
    var t = el("table", "mtable mtd-table");
    var hr = el("tr");
    heads.forEach(function (h) { hr.appendChild(el("th", null, h)); });
    var th = el("thead"); th.appendChild(hr); t.appendChild(th);
    var tb = el("tbody");
    rows.forEach(function (cells) {
      var r = el("tr");
      cells.forEach(function (c) {
        var td = el("td");
        if (c instanceof Node) td.appendChild(c); else td.textContent = c == null || c === "" ? "–" : String(c);
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    return wrap;
  }
  function norm(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function daysAgo(iso) { var t = Date.parse(iso); return isNaN(t) ? null : Math.floor((Date.now() - t) / 86400000); }
  function agoText(iso) {
    var d = daysAgo(iso);
    return d == null ? "–" : d <= 0 ? "Hari ini" : d === 1 ? "Semalam" : d + " hari lalu";
  }
  function inPb(p) { return !!p.level; }
  // END UP blank or "Aktif…" = still active; anything else written there means they have ended
  function active(p) { return !p.gone && (!p.endUp || /aktif/i.test(p.endUp) && !/tidak|tak\s/i.test(p.endUp)); }
  function lastTouch(p) {
    var a = Date.parse(p.pbAt || ""), b = Date.parse(p.kemaskini || "");
    var t = Math.max(isNaN(a) ? 0 : a, isNaN(b) ? 0 : b);
    return t ? new Date(t).toISOString() : "";
  }
  function openLink(caw, p) {
    var a = el("a", "lgd-act-go", inPb(p) ? "Buka KPI ↗" : "Buka ↗");
    a.href = inPb(p) || p.gone ? "/pembinaan#/" + encodeURIComponent(caw) + "/" + encodeURIComponent(p.id)
                              : "/pentajmikan#/" + encodeURIComponent(caw);
    a.target = "_blank"; a.rel = "noopener";
    return a;
  }

  // Everyone in the chosen view, each with their cawangan
  function peopleFor(branch) {
    var out = [];
    (state.data.cawangan || []).forEach(function (c) {
      if (branch !== ALL && c.id !== branch) return;
      c.people.forEach(function (p) { out.push({ caw: c.id, p: p }); });
    });
    return out;
  }
  function levelCounts(list) {
    var n = {};
    LEVELS.forEach(function (l) { n[l] = 0; });
    list.forEach(function (x) { if (inPb(x.p) && n[x.p.level] != null) n[x.p.level]++; });
    return n;
  }
  function countBy(list, key) {
    var o = {};
    list.forEach(function (x) { var k = key(x) || "(tiada)"; o[k] = (o[k] || 0) + 1; });
    return Object.keys(o).map(function (k) { return { k: k, n: o[k] }; }).sort(function (a, b) { return b.n - a.n || a.k.localeCompare(b.k); });
  }

  // ---------- Ringkasan ----------

  // Levels as a pyramid: New at the wide base, Level Final at the top. The shape is fixed; the numbers carry the values.
  function pyramid(lc, total) {
    var box = el("ol", "pyr"), n = LEVELS.length;
    LEVELS.slice().reverse().forEach(function (l, i) {
      var row = el("li", "pyr-row"), shape = el("span", "pyr-shape");
      var a = 50 * i / n, b = 50 * (i + 1) / n;   // half widths (%) of this layer's top and bottom edge
      shape.style.clipPath = "polygon(" + (50 - a) + "% 0," + (50 + a) + "% 0," + (50 + b) + "% 100%," + (50 - b) + "% 100%)";
      shape.style.opacity = String(1 - i * 0.14);
      shape.setAttribute("aria-hidden", "true");
      row.appendChild(shape);
      row.appendChild(el("span", "pyr-label", l));
      row.appendChild(el("strong", "pyr-n", String(lc[l])));
      row.appendChild(el("span", "pyr-pct", pct(lc[l], total) + "%"));
      box.appendChild(row);
    });
    return box;
  }

  function ringkasan(grid, list, branch) {
    var all = list.filter(function (x) { return !x.p.gone; });
    var act = all.filter(function (x) { return active(x.p); });
    var pbl = list.filter(function (x) { return inPb(x.p); });
    var lc = levelCounts(list);
    grid.appendChild(stat("Mutarobbi", String(all.length), "Dalam Pentajmikan", true));
    grid.appendChild(stat("Aktif", String(act.length), pct(act.length, all.length) + "% · END UP kosong atau Aktif"));
    grid.appendChild(stat("Dalam Pembinaan", String(pbl.length), pct(pbl.length, all.length) + "% daripada mutarobbi"));
    grid.appendChild(stat("Level Final", String(lc["Level Final"]), "Lulus semua 4 level"));

    var funnel = widget("w-4", "Piramid Pembinaan", pbl.length + " dalam Pembinaan");
    funnel.appendChild(pyramid(lc, pbl.length));
    funnel.appendChild(el("p", "mtd-note", all.filter(function (x) { return !inPb(x.p); }).length + " mutarobbi belum masuk Pembinaan. " +
      "Level naik sendiri bila markah melepasi had setiap level (lebih 6 · 10 · 7 · 11)."));
    grid.appendChild(funnel);

    var end = widget("w-4", "END UP", "Status mutarobbi dalam Pentajmikan");
    var eb = el("div", "hbars"), ec = countBy(all, function (x) { return x.p.endUp; });
    ec.slice(0, 8).forEach(function (o) { eb.appendChild(hbar(o.k === "(tiada)" ? "Belum diisi" : o.k, o.n, ec[0].n, pct(o.n, all.length) + "%")); });
    if (!ec.length) empty(end, "Belum ada data."); else end.appendChild(eb);
    grid.appendChild(end);

    if (branch === ALL) {
      var cw = widget("w-4", "Ikut Cawangan", (state.data.cawangan || []).length + " cawangan");
      var rows = (state.data.cawangan || []).map(function (c) {
        var l = list.filter(function (x) { return x.caw === c.id; });
        var mt = l.filter(function (x) { return !x.p.gone; }), pb = l.filter(function (x) { return inPb(x.p); });
        var k = levelCounts(l);
        return [cawName(c.id), mt.length, mt.filter(function (x) { return active(x.p); }).length,
                pb.length + " (" + pct(pb.length, mt.length) + "%)",
                LEVELS.slice(1, 5).map(function (lv, i) { return "L" + (i + 1) + " " + k[lv]; }).join(" · "), k["Level Final"]];
      });
      cw.appendChild(table(["Cawangan", "Mutarobbi", "Aktif", "Pembinaan", "Level 1–4", "Final"], rows));
      grid.appendChild(cw);
    }

    // new mutarobbi per month, from TIMEFRAME (the last 6 months)
    var months = [], now = new Date();
    for (var i = 5; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2),
                    label: d.toLocaleDateString("ms-MY", { month: "short", year: "numeric" }), n: 0 });
    }
    all.forEach(function (x) {
      var m = String(x.p.sejak || "").slice(0, 7);
      months.forEach(function (o) { if (o.key === m) o.n++; });
    });
    var nm = widget("w-2", "Mutarobbi Baru", "Ikut TIMEFRAME · 6 bulan");
    var mb = el("div", "hbars"), mmax = Math.max.apply(null, months.map(function (o) { return o.n; }).concat([1]));
    months.forEach(function (o) { mb.appendChild(hbar(o.label, o.n, mmax)); });
    nm.appendChild(mb);
    grid.appendChild(nm);

    var fm = widget("w-2", "Ikut Form", "");
    var fb = el("div", "hbars"), fc = countBy(all, function (x) { return x.p.form; });
    fc.slice(0, 8).forEach(function (o) { fb.appendChild(hbar(o.k === "(tiada)" ? "Belum diisi" : o.k, o.n, fc[0].n)); });
    if (!fc.length) empty(fm, "Belum ada data."); else fm.appendChild(fb);
    grid.appendChild(fm);
  }

  // ---------- Pembinaan (KPI) ----------

  function kpiTab(grid, list) {
    var d = state.data, pbl = list.filter(function (x) { return inPb(x.p); });
    if (!pbl.length) { grid.appendChild(empty(widget("w-4", "KPI Pembinaan"), "Belum ada mutarobbi dalam Pembinaan.")); return; }
    var hits = d.kpi.map(function (k, i) {
      return { k: k, i: i, n: pbl.filter(function (x) { return (x.p.kpi || "").charAt(i) === "1"; }).length };
    });
    // the KPI that only a few have reached, among those working on that level or above
    var weak = hits.map(function (h) {
      var base = pbl.filter(function (x) { return LEVELS.indexOf(x.p.level) >= h.k.level; }).length;
      return { h: h, base: base, p: base ? h.n / base : 1 };
    }).filter(function (o) { return o.base; }).sort(function (a, b) { return a.p - b.p; }).slice(0, 5);
    var ww = widget("w-2 mtd-weak", "KPI Paling Lemah", "Perlu perhatian dalam latihan murabbi");
    if (!weak.length) empty(ww, "Belum cukup data.");
    weak.forEach(function (o) {
      ww.appendChild(hbar("L" + o.h.k.level + " · " + o.h.k.title, o.h.n, o.base, Math.round(o.p * 100) + "%"));
    });
    ww.appendChild(el("p", "mtd-note", "Peratus = mutarobbi yang sudah capai KPI itu, daripada mereka yang sudah sampai level tersebut."));
    grid.appendChild(ww);

    var avg = widget("w-2", "Purata Markah", pbl.length + " mutarobbi");
    var ab = el("div", "hbars");
    [1, 2, 3, 4].forEach(function (lv) {
      var max = d.kpi.filter(function (k) { return k.level === lv; }).reduce(function (a, k) { return a + k.options.length; }, 0);
      var s = pbl.reduce(function (a, x) { return a + ((x.p.scores || [])[lv - 1] || 0); }, 0) / pbl.length;
      ab.appendChild(hbar("Level " + lv, Math.round(s * 10) / 10, max, "lulus > " + d.pass[lv - 1]));
    });
    avg.appendChild(ab);
    grid.appendChild(avg);

    [1, 2, 3, 4].forEach(function (lv) {
      var w = widget("w-2", "Level " + lv, "Mutarobbi yang capai setiap KPI");
      var b = el("div", "hbars");
      hits.filter(function (h) { return h.k.level === lv; }).forEach(function (h) {
        b.appendChild(hbar(h.k.title, h.n, pbl.length, pct(h.n, pbl.length) + "%"));
      });
      w.appendChild(b);
      grid.appendChild(w);
    });
  }

  // ---------- Murabbi ----------

  function murabbiTab(grid, list, branch) {
    var by = {};
    list.forEach(function (x) {
      var key = norm(x.p.murabbi) || "_";
      var m = by[key] || (by[key] = { nama: x.p.murabbi || "(Tiada nama murabbi)", caw: {}, n: 0, act: 0, pb: 0, lv: {}, last: "" });
      m.caw[x.caw] = 1;
      if (!x.p.gone) { m.n++; if (active(x.p)) m.act++; }
      if (inPb(x.p)) { m.pb++; m.lv[x.p.level] = (m.lv[x.p.level] || 0) + 1; }
      var t = lastTouch(x.p);
      if (t > m.last) m.last = t;
    });
    var ms = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || a.nama.localeCompare(b.nama); });
    var w = widget("w-4", "Ikut Murabbi", ms.length + " murabbi");
    if (!ms.length) { grid.appendChild(empty(w, "Belum ada data.")); return; }
    var heads = ["Murabbi"].concat(branch === ALL ? ["Cawangan"] : []).concat(["Mutarobbi", "Aktif", "Pembinaan", "Level", "Kemas kini terakhir"]);
    w.appendChild(table(heads, ms.map(function (m) {
      var lv = LEVELS.filter(function (l) { return m.lv[l]; }).map(function (l) { return l.replace("Level ", "L") + "×" + m.lv[l]; }).join(" ");
      var stale = m.last && daysAgo(m.last) >= STALE_DAYS;
      var when = el("span", stale ? "mtd-stale" : null, m.last ? agoText(m.last) : "–");
      return [m.nama].concat(branch === ALL ? [Object.keys(m.caw).map(cawName).join(", ")] : [])
        .concat([m.n, m.act, m.pb + (m.n ? " (" + pct(m.pb, m.n) + "%)" : ""), lv, when]);
    })));
    w.appendChild(el("p", "mtd-note", "Nama murabbi diambil daripada lajur NAMA M dalam Pentajmikan. Merah = tiada kemas kini lebih " + STALE_DAYS + " hari."));
    grid.appendChild(w);
  }

  // ---------- Perlu Tindakan ----------

  var ACT = [
    { id: "belum", label: "Belum masuk Pembinaan", hint: "Mutarobbi aktif dalam Pentajmikan" },
    { id: "lama", label: "Pembinaan tidak dikemas kini", hint: "Lebih " + STALE_DAYS + " hari" },
    { id: "tiadam", label: "Tiada nama murabbi", hint: "Tidak akan keluar dalam \"Mutarobbi saya\"" },
    { id: "hilang", label: "Tiada lagi dalam Pentajmikan", hint: "Baris Pembinaan tanpa mutarobbi" }
  ];
  function actionItems(list) {
    var out = [];
    list.forEach(function (x) {
      var p = x.p;
      if (p.gone) { out.push({ g: "hilang", x: x }); return; }
      if (!inPb(p) && active(p)) out.push({ g: "belum", x: x });
      if (inPb(p) && p.level !== "Level Final" && daysAgo(p.pbAt) >= STALE_DAYS) out.push({ g: "lama", x: x, d: daysAgo(p.pbAt) });
      if (!p.murabbi) out.push({ g: "tiadam", x: x });
    });
    return out;
  }
  function tindakanTab(grid, list, branch) {
    var items = actionItems(list);
    var w = widget("w-4 lgd-act", "Perlu Tindakan", items.length ? items.length + " perkara" : "");
    if (!items.length) { w.appendChild(el("p", "lgd-act-clear", "✓ Tiada tindakan tertunggak.")); grid.appendChild(w); return; }
    ACT.forEach(function (g) {
      var mine = items.filter(function (it) { return it.g === g.id; });
      if (!mine.length) return;
      var box = el("section", "lgd-act-group");
      var h = el("h3", "lgd-act-h");
      h.appendChild(el("span", null, g.label));
      h.appendChild(el("span", "lgd-act-n", String(mine.length)));
      h.appendChild(el("small", null, g.hint));
      box.appendChild(h);
      var more = null;
      mine.forEach(function (it, i) {
        var p = it.x.p, row = el("div", "lgd-act-row");
        if (i >= 15) { row.hidden = true; }
        var who = el("span", "lgd-act-school", p.nama);
        if (branch === ALL) who.appendChild(el("small", null, it.x.caw));
        row.appendChild(who);
        row.appendChild(el("span", "lgd-act-text", [p.sekolah, p.murabbi ? "Murabbi: " + p.murabbi : "", it.d != null ? it.d + " hari" : ""].filter(Boolean).join(" · ")));
        row.appendChild(openLink(it.x.caw, p));
        box.appendChild(row);
      });
      if (mine.length > 15) {
        more = el("button", "link-btn mtd-more", "Tunjuk semua " + mine.length);
        more.type = "button";
        more.addEventListener("click", function () {
          Array.prototype.forEach.call(box.querySelectorAll(".lgd-act-row[hidden]"), function (r) { r.hidden = false; });
          more.remove();
        });
        box.appendChild(more);
      }
      w.appendChild(box);
    });
    grid.appendChild(w);
  }

  // ---------- Sekolah ----------

  function sekolahTab(grid, list, branch) {
    var by = {};
    list.forEach(function (x) {
      if (x.p.gone) return;
      var key = x.caw + "|" + norm(x.p.sekolah);
      var s = by[key] || (by[key] = { nama: x.p.sekolah || "(Tiada sekolah)", caw: x.caw, n: 0, pb: 0, sum: 0, murabbi: {} });
      s.n++;
      if (x.p.murabbi) s.murabbi[norm(x.p.murabbi)] = 1;
      if (inPb(x.p)) { s.pb++; s.sum += LEVELS.indexOf(x.p.level); }
    });
    var ss = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || a.nama.localeCompare(b.nama); });
    var w = widget("w-4", "Ikut Sekolah", ss.length + " sekolah");
    if (!ss.length) { grid.appendChild(empty(w, "Belum ada data.")); return; }
    w.appendChild(table(["Sekolah"].concat(branch === ALL ? ["Cawangan"] : []).concat(["Mutarobbi", "Murabbi", "Pembinaan", "Purata level"]),
      ss.map(function (s) {
        var avg = s.pb ? s.sum / s.pb : null;
        return [s.nama].concat(branch === ALL ? [cawName(s.caw)] : [])
          .concat([s.n, Object.keys(s.murabbi).length, s.pb + " (" + pct(s.pb, s.n) + "%)",
                   avg == null ? "–" : avg >= 4.5 ? "Final" : avg < 0.5 ? "New" : "L" + (Math.round(avg * 10) / 10)]);
      })));
    w.appendChild(el("p", "mtd-note", "Purata level: New = 0, Level 1–4 = 1–4, Final = 5. Sekolah ramai mutarobbi tetapi Pembinaan rendah perlu perhatian."));
    grid.appendChild(w);
  }

  // ---------- Page ----------

  function render(panel) {
    panel.classList.add("dash");
    var host = el("div");
    panel.appendChild(host);

    function build() {
      host.textContent = "";
      var bar = el("div", "report-bar");
      var meta = el("p", "report-meta");
      bar.appendChild(meta);
      host.appendChild(bar);
      if (!Api || !Api.configured) { meta.textContent = "Pautan Apps Script belum dimasukkan dalam config.js."; return; }
      if (state.needKod) { host.appendChild(el("p", "report-warning", "Sesi tamat. Log masuk semula sebagai admin.")); return; }
      if (!state.data) {
        meta.textContent = state.loading ? "Mengumpul Pentajmikan dan Pembinaan semua cawangan…" : "";
        if (state.error) {
          host.appendChild(el("p", "report-warning", "Tidak dapat memuatkan data mutarobbi. " + state.error));
          var again = el("button", "link-btn", "Cuba lagi");
          again.type = "button";
          again.addEventListener("click", load);
          host.appendChild(again);
        }
        return;
      }
      var d = state.data;
      var cs = d.cawangan || [];
      var branch = store("mtdBranch") || ALL;
      if (branch !== ALL && !cs.some(function (c) { return c.id === branch; })) branch = ALL;
      var sub = store("mtdSub") || "ringkasan";
      if (!SUBS.some(function (s) { return s.id === sub; })) sub = "ringkasan";
      var list = peopleFor(branch);

      meta.textContent = (state.loading ? "Mengemas kini… · " : "") +
        (branch === ALL ? "Semua cawangan · " + cs.length + " cawangan" : "Cawangan " + cawName(branch)) +
        " · " + list.filter(function (x) { return !x.p.gone; }).length + " mutarobbi";

      var label = el("label", "month-pick");
      label.appendChild(el("span", null, "Cawangan"));
      var select = el("select");
      [{ id: ALL, t: "Semua cawangan" }].concat(cs.map(function (c) {
        return { id: c.id, t: cawName(c.id) + " · " + c.people.filter(function (p) { return !p.gone; }).length };
      })).forEach(function (o) {
        var opt = el("option", null, o.t); opt.value = o.id;
        if (o.id === branch) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener("change", function () { store("mtdBranch", select.value); changed(); });
      label.appendChild(select);
      bar.appendChild(label);

      if ((d.errors || []).length) host.appendChild(el("p", "report-warning", "Sebahagian cawangan tidak dapat dibaca: " + d.errors.join(" · ")));

      var counts = { tindakan: actionItems(list).length };
      var nav = el("div", "lgd-subtabs");
      nav.setAttribute("role", "tablist");
      nav.setAttribute("aria-label", "Bahagian Mutarabbi");
      SUBS.forEach(function (s) {
        var b = el("button", "lgd-subtab");
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", s.id === sub ? "true" : "false");
        b.appendChild(el("span", null, s.label));
        if (counts[s.id]) b.appendChild(el("span", "lgd-subtab-n is-bad", String(counts[s.id])));
        b.addEventListener("click", function () { store("mtdSub", s.id); changed(); });
        nav.appendChild(b);
      });
      host.appendChild(nav);

      var grid = el("div", "dash-grid mtd-grid");
      if (sub === "ringkasan") ringkasan(grid, list, branch);
      else if (sub === "kpi") kpiTab(grid, list);
      else if (sub === "murabbi") murabbiTab(grid, list, branch);
      else if (sub === "tindakan") tindakanTab(grid, list, branch);
      else sekolahTab(grid, list, branch);
      host.appendChild(grid);
    }
    redraws.push(build);
    build();
  }

  // ---------- Sidebar (wide screens; phones use the sub-tab row) ----------
  var SUB_ICONS = {
    ringkasan: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
    kpi: "M3 3v18h18M7 15l4-4 3 3 5-6",
    murabbi: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
    tindakan: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0",
    sekolah: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6M12 10h.01"
  };
  var sideHost = null;
  function drawSide() {
    if (!sideHost) return;
    sideHost.textContent = "";
    var sub = store("mtdSub") || "ringkasan";
    var n = 0;
    if (state.data) {
      var b0 = store("mtdBranch") || ALL;
      if (b0 !== ALL && !(state.data.cawangan || []).some(function (c) { return c.id === b0; })) b0 = ALL;
      n = actionItems(peopleFor(b0)).length;
    }
    SUBS.forEach(function (s) {
      var b = el("button", "tab-child");
      b.type = "button";
      b.dataset.sub = s.id;   // app.js leaves the highlight of data-sub items to the unit view
      if (s.id === sub) b.setAttribute("aria-current", "page");
      if (window.SIDE_ICON) b.appendChild(window.SIDE_ICON(SUB_ICONS[s.id]));
      b.appendChild(el("span", "tab-name", s.label));
      if (s.id === "tindakan" && n) b.appendChild(el("span", "lgd-subtab-n is-bad", String(n)));
      b.addEventListener("click", function () {
        store("mtdSub", s.id);
        var tab = document.getElementById("tab-mutarabbi");
        if (tab && tab.getAttribute("aria-selected") !== "true") tab.click();
        changed();
        window.scrollTo(0, 0);
      });
      sideHost.appendChild(b);
    });
  }
  function sidebar(host) { sideHost = host; drawSide(); }

  function total() {
    if (!state.data) return { mt: 0, pb: 0 };
    var l = peopleFor(ALL);
    return { mt: l.filter(function (x) { return !x.p.gone; }).length, pb: l.filter(function (x) { return inPb(x.p); }).length };
  }
  // Figures for the Overall tab (src/features/overall/overall-admin.js), counted the same way as Ringkasan
  function overview() {
    var d = state.data, errs = (d && d.errors) || [];
    var out = { ready: !!d, loading: state.loading, caw: {}, act: [],
                error: state.error || (errs.length ? "Sebahagian cawangan tidak dapat dibaca: " + errs.join(" · ") : "") };
    if (!d) return out;
    (d.cawangan || []).forEach(function (c) {
      var mt = c.people.filter(function (p) { return !p.gone; });
      out.caw[c.id] = { mt: mt.length, aktif: mt.filter(active).length, pb: mt.filter(inPb).length };
    });
    var items = actionItems(peopleFor(ALL));
    ACT.forEach(function (g) {
      var by = {}, n = 0;
      items.forEach(function (it) { if (it.g === g.id) { n++; by[it.x.caw] = (by[it.x.caw] || 0) + 1; } });
      if (n) out.act.push({ label: g.label, n: n, caw: by });
    });
    return out;
  }

  window.UNIT_VIEWS = window.UNIT_VIEWS || {};
  window.UNIT_VIEWS.mutarabbi = {
    render: render,
    sidebar: sidebar,
    overview: overview,
    open: function (sub) { store("mtdBranch", ALL); store("mtdSub", sub); changed(); },
    count: function () { return total().mt; },
    describe: function () { var t = total(); return t.mt + " mutarobbi · " + t.pb + " dalam Pembinaan"; }
  };

  if (window.YoshGate) window.YoshGate.ready(load); else load();
})();
