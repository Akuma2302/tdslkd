// Planning (user portal): one weekly plan per school — week, tarikh, PIC, tema, pengisi, tanam pancang, game, CTA
// and whether it is updated. Shared by everyone, like the other school data; also opened from the school's page
// (portal/legality.js). The admin reads all of them under Unit Murabbi → Planning Murabbi (features/murabbi/planning-admin.js).
// Data: GET "planning" (one cawangan) · POST "savePlanning" / "deletePlanning" (tab PLANNING SEKOLAH). Nothing is
// saved until Simpan is pressed; closing the form with changes asks first.
// Routes: #/ (my schools + cawangan) · #/CAW (its schools) · #/CAW/SEKOLAH (the weeks)
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var root = document.getElementById("root"), toastEl = document.getElementById("toast");
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  var HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
  var BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"];
  var KEYS = ["pic", "pengisi", "tema", "game", "pancang", "cta"];
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA (EG/JO)" };
  var state = { cawangan: null, sekolah: "", rows: null, schools: null, murabbi: null }, shown = {}, ticks = null, toastTimer;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, label, onClick) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function toast(msg, tone) {
    toastEl.textContent = msg;
    toastEl.className = "lg-toast" + (tone ? " " + tone : "");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3500);
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dayText(s) {
    var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s || "Tiada tarikh";
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear();
  }
  // Tanam pancang and CTA are one item per line in the sheet: "1. Ukhuwah", "- Mentoring", and "✓ Mentoring" for a CTA
  // that is done. listOf gives [{ t, done }]; listText writes them back the same way.
  function listOf(s) {
    return String(s || "").split(/\n/).map(function (l) {
      return { t: l.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*✓]\s*)/, "").trim(), done: /^\s*✓/.test(l) };
    }).filter(function (x) { return x.t; });
  }
  function listText(key, list) {
    return list.filter(function (x) { return x.t.trim(); }).map(function (x, i) {
      return (key === "pancang" ? (i + 1) + ". " : x.done ? "✓ " : "- ") + x.t.trim();
    }).join("\n");
  }
  function shortDay(s) { var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? +m[3] + " " + BULAN[+m[2] - 1] : "Tiada tarikh"; }
  function howFar(s) {
    var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return "";
    var d = new Date(), n = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    return n === 0 ? "Hari ini" : n === 1 ? "Esok" : n === -1 ? "Semalam" : n > 0 ? "Lagi " + n + " hari" : -n + " hari lepas";
  }
  function byDate(a, b) { return a.tarikh.localeCompare(b.tarikh) || a.week - b.week; }

  // ---------- Routing ----------

  function parse() {
    var p = location.hash.replace(/^#\/?/, "").split("/").map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    var c = CAWANGAN.indexOf(p[0]) > -1 ? p[0] : "";
    return { cawangan: c, sekolah: c && p[1] ? p[1] : "" };
  }
  function hashOf(c, s) { return "#/" + encodeURIComponent(c) + (s ? "/" + encodeURIComponent(s) : ""); }
  function cawName(c) { return CAW_NAME[c] || c; }
  function shell(title, back) {
    if (window.YoshShell) window.YoshShell.setTitle(title, back ? function () { location.hash = back; } : null);
  }
  function memoKey() { return { action: "planning", cawangan: state.cawangan }; }
  function rowsOf(s) { return state.rows.filter(function (r) { return r.sekolah === s; }); }
  function formOpen() { return !!document.querySelector("dialog.ym[open]"); }

  // CTA ticks wait for Simpan: moving to another week or page with some unsaved asks first
  var at = null;   // the address being shown
  function leaveTicks(go) {
    if (!ticks) { go(); return; }
    window.YoshModal.confirm({ title: "Tinggalkan tanpa simpan?", text: "Tanda CTA yang belum disimpan akan hilang.",
                               ok: "Tinggalkan", cancel: "Teruskan", danger: true })
      .then(function (yes) { if (yes) { ticks = null; go(); } });
  }
  window.addEventListener("beforeunload", function (e) { if (ticks) { e.preventDefault(); e.returnValue = ""; } });
  function route() {
    if (ticks && at !== null && location.hash !== at) {
      var to = location.hash;
      history.replaceState(null, "", at || location.pathname);
      leaveTicks(function () { location.hash = to; });
      return;
    }
    at = location.hash;
    var r = parse();
    if (r.cawangan !== state.cawangan) { state.rows = null; state.schools = null; state.murabbi = null; }
    state.cawangan = r.cawangan; state.sekolah = r.sekolah;
    window.scrollTo(0, 0);
    if (!r.cawangan) return showStart();
    if (state.rows && state.schools) return draw();
    load();
  }
  window.addEventListener("hashchange", route);

  function fail(e) {
    root.textContent = "";
    if (e && e.kod && window.YoshGate) { window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula."); window.YoshGate.ready(route); return; }
    var box = el("div", "borang-card borang-message warn");
    box.appendChild(el("h2", "borang-message-title", "Tidak dapat dimuatkan"));
    box.appendChild(el("p", null, YoshErr(e)));
    box.appendChild(button("link-btn", "Cuba lagi", route));
    root.appendChild(box);
  }
  function load() {
    var caw = state.cawangan;
    shell(state.sekolah || cawName(caw), state.sekolah ? hashOf(caw) : "#/");
    root.textContent = "";
    root.appendChild(el("p", "borang-status", "Memuatkan planning " + cawName(caw) + "…"));
    var failed = false;
    function ready() { if (!failed && state.cawangan === caw && state.rows && state.schools && !formOpen() && !ticks) draw(); }   // not under someone filling in the form or ticking
    function bad(e) { if (state.cawangan === caw && !failed) { failed = true; fail(e); } }
    Api.fresh(memoKey(), function (d) { if (state.cawangan === caw) { state.rows = d.rows || []; ready(); } }).catch(bad);
    Api.fresh({ action: "schoolList", cawangan: caw }, function (d) {
      if (state.cawangan === caw) { state.schools = { names: d.schools || [], penuh: d.penuh || {} }; ready(); }
    }).catch(bad);
    // names for the PIC list; without them (or before they arrive) PIC can still be typed
    Api.fresh({ action: "murabbiList", cawangan: caw }, function (d) {
      if (state.cawangan === caw) { state.murabbi = d.murabbi || []; if (picFill) picFill(); }
    }).catch(function () {});
  }

  // ---------- Step 1: my schools, or a cawangan ----------

  function row(title, sub, hash, iconName) {
    var a = el("a", "app-row");
    a.href = hash;
    if (iconName) { var ic = el("span", "app-row-icon"); ic.appendChild(icon(iconName)); a.appendChild(ic); }
    var t = el("span", "app-row-text");
    t.appendChild(el("span", "app-row-title", title));
    if (sub) t.appendChild(el("span", "app-row-sub", sub));
    a.appendChild(t);
    var go = el("span", "app-row-go"); go.appendChild(icon("chevron")); a.appendChild(go);
    return a;
  }
  function showStart() {
    shell(null);
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Planning Halaqah"));
    root.appendChild(el("p", "app-lead", "Planning mingguan ikut sekolah"));
    var mine = el("div");
    root.appendChild(mine);
    root.appendChild(el("h2", "pn-group", "Cawangan"));
    var list = el("div", "app-list");
    CAWANGAN.forEach(function (c) { list.appendChild(row(cawName(c), "", hashOf(c))); });
    root.appendChild(list);
    var me = {};
    try { me = JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) {}
    if (!me.email) return;
    Api.fresh({ action: "profile", email: me.email }, function (p) {   // the schools in their Profil come first
      var own = (p.sekolah || []).filter(function (s) { return s.singkatan && CAWANGAN.indexOf(s.cawangan) > -1; }), seen = {};
      mine.textContent = "";
      if (!own.length) return;
      mine.appendChild(el("h2", "pn-group", "Sekolah saya"));
      var l = el("div", "app-list");
      own.forEach(function (s) {
        var h = hashOf(s.cawangan, s.singkatan);
        if (seen[h]) return;
        seen[h] = 1;
        l.appendChild(row(s.singkatan, [s.penuh, cawName(s.cawangan)].filter(Boolean).join(" · "), h, "sekolah"));
      });
      mine.appendChild(l);
    }).catch(function () {});   // the cawangan list still works
  }

  // ---------- Step 2: the schools of a cawangan · Step 3: one school's weeks ----------

  function draw() { if (state.sekolah) showSchool(); else showSchools(); }
  function showSchools() {
    var caw = state.cawangan;
    shell(cawName(caw), "#/");
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Planning Halaqah"));
    root.appendChild(el("p", "app-lead", cawName(caw) + " · pilih sekolah"));
    var search = el("input", "borang-input lg-search pn-find"), list = el("div", "app-list");
    search.type = "search"; search.placeholder = "Cari sekolah"; search.setAttribute("aria-label", "Cari sekolah");
    var empty = el("p", "lg-empty");
    root.appendChild(search); root.appendChild(list); root.appendChild(empty);
    function fill() {
      var q = search.value.trim().toLowerCase(), today = isoOf(new Date());
      list.textContent = "";
      var shown = state.schools.names.filter(function (n) { return !q || (n + " " + (state.schools.penuh[n] || "")).toLowerCase().indexOf(q) > -1; })
        .sort(function (a, b) { return a.localeCompare(b); });
      shown.forEach(function (n) {
        var rs = rowsOf(n), next = rs.filter(function (r) { return r.tarikh >= today; }).sort(byDate)[0];
        list.appendChild(row(n, !rs.length ? "Belum ada planning" : rs.length + " week" + (next ? " · seterusnya " + dayText(next.tarikh) : ""), hashOf(caw, n), "sekolah"));
      });
      list.hidden = !shown.length;
      empty.hidden = !!shown.length;
      empty.textContent = q ? "Tiada sekolah sepadan." : "Belum ada sekolah dalam cawangan ini.";
    }
    search.addEventListener("input", fill);
    fill();
  }
  function showSchool() {
    var caw = state.cawangan, name = state.sekolah, rows = rowsOf(name);
    shell(name, hashOf(caw));
    root.textContent = "";
    var head = el("div", "pn-head"), txt = el("div");
    txt.appendChild(el("h1", "app-h1", "Planning Halaqah"));
    txt.appendChild(el("p", "app-lead", [name, cawName(caw)].join(" · ")));
    head.appendChild(txt);
    root.appendChild(head);
    if (state.schools.names.indexOf(name) < 0) {
      root.appendChild(el("p", "lg-empty", "Sekolah ini tiada dalam senarai " + cawName(caw) + "."));
      return;
    }
    if (rows.length) {
      rows.sort(byDate);
      var today = isoOf(new Date()), key = caw + "|" + name;
      var pick = function () { return rows.filter(function (r) { return r.id === shown[key]; })[0]; };
      // first the week chosen before, else the coming one, else the latest
      var cur = pick() || rows.filter(function (r) { return r.tarikh >= today; })[0] || rows[rows.length - 1];
      shown[key] = cur.id;
      root.appendChild(strip(rows, cur, function (r) { leaveTicks(function () { shown[key] = r.id; draw(); }); }));
      root.appendChild(week(cur));
    } else {
      var empty = el("div", "lg-empty pj-empty-cta");
      empty.appendChild(el("p", null, "Belum ada planning untuk " + name + ". Mulakan dengan week pertama."));
      empty.appendChild(button("lg-add-btn", "+ Tambah week", function () { openForm(null); }));
      root.appendChild(empty);
    }
    var to = el("a", "pj-act pn-school", "Buka halaman " + name);
    to.href = "/legality/database" + hashOf(caw, name);
    root.appendChild(to);
  }

  // Week 1 · Week 2 · … · + Tambah
  function strip(rows, cur, onPick) {
    var nav = el("div", "pn-strip"), on = null;
    nav.setAttribute("role", "group");
    nav.setAttribute("aria-label", "Pilih week");
    rows.forEach(function (r) {
      var blank = !KEYS.some(function (k) { return r[k]; });
      var b = button("pn-chip" + (r === cur ? " is-on" : ""), null, function () { if (r !== cur) onPick(r); });
      b.setAttribute("aria-pressed", r === cur ? "true" : "false");
      b.appendChild(el("span", "pn-chip-no", "Week " + r.week));
      b.appendChild(el("span", "pn-chip-sub" + (r.done ? " is-done" : ""), r.done ? "✓ Update" : blank ? "Belum isi" : shortDay(r.tarikh)));
      if (r === cur) on = b;
      nav.appendChild(b);
    });
    var add = button("pn-chip is-add", null, function () { leaveTicks(function () { draw(); openForm(null); }); });
    add.appendChild(el("span", "pn-chip-no", "+"));
    add.appendChild(el("span", "pn-chip-sub", "Tambah"));
    add.setAttribute("aria-label", "Tambah week");
    nav.appendChild(add);
    setTimeout(function () { if (on && nav.isConnected) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2; });
    return nav;
  }
  function box(title, extra) {
    var s = el("section", "pn-box"), h = el("div", "pn-box-head");
    h.appendChild(el("h2", "pn-box-title", title));
    if (extra) h.appendChild(extra);
    s.appendChild(h);
    return s;
  }
  function week(r) {
    var host = el("div", "pn-view"), top = el("section", "pn-box pn-top"), line = el("div", "pn-top-line");
    line.appendChild(el("span", "pn-far", ["Week " + r.week, howFar(r.tarikh)].filter(Boolean).join(" · ")));
    if (r.done) {
      var ok = el("span", "pn-done");
      ok.appendChild(icon("simpan"));
      ok.appendChild(el("span", null, "Sudah update"));
      line.appendChild(ok);
    }
    top.appendChild(line);
    top.appendChild(el("h2", "pn-day", dayText(r.tarikh)));
    var facts = el("dl", "pn-facts");
    [["PIC", r.pic], ["Pengisi", r.pengisi], ["Tema", r.tema], ["Game", r.game]].forEach(function (f) {
      if (!f[1]) return;
      var d = el("div");
      d.appendChild(el("dt", null, f[0]));
      d.appendChild(el("dd", null, f[1]));
      facts.appendChild(d);
    });
    if (facts.children.length) top.appendChild(facts);
    host.appendChild(top);

    var grid = el("div", "pn-two"), pancang = listOf(r.pancang);
    if (pancang.length) {
      var p = box("Tanam pancang"), ol = el("ol", "pn-ol");
      pancang.forEach(function (x) { ol.appendChild(el("li", null, x.t)); });
      p.appendChild(ol);
      grid.appendChild(p);
    }
    if (listOf(r.cta).length) grid.appendChild(ctaBox(r));
    if (grid.children.length) host.appendChild(grid);

    var none = [["PIC", r.pic], ["Pengisi", r.pengisi], ["Tema", r.tema], ["Game", r.game], ["Tanam pancang", r.pancang], ["CTA", r.cta]]
      .filter(function (f) { return !f[1]; }).map(function (f) { return f[0]; });
    if (none.length) host.appendChild(el("p", "pn-none", "Belum diisi: " + none.join(", ")));
    host.appendChild(button("pj-act pn-edit", "Edit week " + r.week, function () { leaveTicks(function () { draw(); openForm(r); }); }));
    return host;
  }
  // CTA as a checklist; Simpan appears once a tick differs from what is saved
  function ctaBox(r) {
    var n = el("span", "pn-count"), s = box("CTA", n), list = listOf(r.cta), was = listText("cta", list);
    var foot = el("div", "pn-cta-foot"), busy = false;
    var save = button("pn-save", "Simpan tanda", function () {
      if (busy) return;
      busy = true; save.textContent = "Menyimpan…"; lock(true);
      var body = { action: "savePlanning", cawangan: r.cawangan, sekolah: r.sekolah, id: r.id, at: r.at, week: r.week, tarikh: r.tarikh, done: r.done };
      KEYS.forEach(function (k) { body[k] = r[k]; });
      body.cta = listText("cta", list);
      Api.post(body).then(function (d) { ticks = null; stored(r.cawangan, d); toast("Tanda disimpan."); })
        .catch(function (e) {
          busy = false; save.textContent = "Simpan tanda"; lock(false);
          toast("Belum disimpan. " + YoshErr(e), "warn");
          if (e && e.kod && window.YoshGate) window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula.");
        });
    });
    function lock(on) { s.querySelectorAll("input").forEach(function (i) { i.disabled = on; }); }
    function paint() {
      n.textContent = list.filter(function (x) { return x.done; }).length + "/" + list.length + " siap";
      ticks = listText("cta", list) !== was ? { id: r.id } : null;
      foot.hidden = !ticks;
    }
    list.forEach(function (x) {
      var l = el("label", "pn-check"), i = el("input");
      i.type = "checkbox"; i.checked = x.done;
      i.addEventListener("change", function () { x.done = i.checked; paint(); });
      l.appendChild(i); l.appendChild(el("span", null, x.t));
      s.appendChild(l);
    });
    foot.appendChild(save);
    s.appendChild(foot);
    paint();
    return s;
  }
  // The server's answer after a save: kept for the next visit and shown
  function stored(caw, d) {
    Api.memoPut({ action: "planning", cawangan: caw }, d);
    if (state.cawangan !== caw) return;
    state.rows = d.rows || [];
    if (state.schools) draw();
  }

  // ---------- Form ----------

  // PIC: the members who are Murabbi Sekolah — this school's first, then the rest of the cawangan — or a typed name.
  // A saved name that is not in the list stays as it is, under "Lain".
  var picFill = null;   // redraws the open form's list when the names arrive late
  function picField(w, school, onChange) {
    var box = el("div", "lg-field"), lab = el("label", "lg-label", "PIC"), sel = el("select", "pf-select"), txt = el("input", "borang-input pn-pic-other");
    sel.id = "pn-pic"; lab.htmlFor = sel.id;
    txt.type = "text"; txt.placeholder = "Taip nama PIC"; txt.setAttribute("aria-label", "Nama PIC lain");
    var typing = false;
    function short(m) { return m.singkatan || m.nama; }
    function fill() {
      var list = state.murabbi || [], mine = list.filter(function (m) { return m.sekolah.indexOf(school) > -1; });
      var norm = function (s) { return String(s || "").trim().toLowerCase(); };
      var hit = list.filter(function (m) { return norm(w.pic) && (norm(m.singkatan) === norm(w.pic) || norm(m.nama) === norm(w.pic)); })[0];
      sel.textContent = "";
      sel.appendChild(new Option("Pilih murabbi", ""));
      [["Murabbi " + school, mine], ["Lain-lain dalam " + cawName(state.cawangan), list.filter(function (m) { return mine.indexOf(m) < 0; })]].forEach(function (g) {
        if (!g[1].length) return;
        var og = document.createElement("optgroup");
        og.label = g[0];
        g[1].forEach(function (m) { var o = new Option(short(m), short(m)); o.title = m.nama; og.appendChild(o); });
        sel.appendChild(og);
      });
      sel.appendChild(new Option("Lain (taip nama)…", "__other"));
      var other = typing || (!!w.pic && !hit);
      sel.value = other ? "__other" : hit ? short(hit) : "";
      txt.hidden = !other;
      if (other && document.activeElement !== txt) txt.value = w.pic;
    }
    sel.addEventListener("change", function () {
      typing = sel.value === "__other";
      w.pic = typing ? "" : sel.value;
      txt.hidden = !typing;
      if (typing) { txt.value = ""; txt.focus(); }
      onChange();
    });
    txt.addEventListener("input", function () { typing = true; w.pic = txt.value; onChange(); });
    fill();
    picFill = function () { if (box.isConnected) fill(); };
    var hint = el("p", "pn-pic-hint", "Nama tiada? Murabbi perlu kemas kini Profil.");
    [lab, sel, txt, hint].forEach(function (n) { box.appendChild(n); });
    return box;
  }

  // One line per item, each in its own box: Enter adds the next one, pasted lines are split up
  function listField(w, key, label, addLabel, onChange) {
    var host = el("div", "lg-field is-wide pn-list"), rows = el("div"), list = listOf(w[key]);
    if (!list.length) list.push({ t: "", done: false });
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", label);
    host.appendChild(el("span", "lg-label", label));
    host.appendChild(rows);
    function sync() { w[key] = listText(key, list); onChange(); }
    function draw(focus) {
      rows.textContent = "";
      list.forEach(function (x, i) {
        var row = el("div", "pn-line"), inp = el("input", "borang-input"), mark;
        if (key === "cta") {
          mark = el("input"); mark.type = "checkbox"; mark.checked = x.done;
          mark.setAttribute("aria-label", "Siap: " + label + " " + (i + 1));
          mark.addEventListener("change", function () { x.done = mark.checked; sync(); });
        } else mark = el("span", "pn-line-no", String(i + 1));
        inp.type = "text"; inp.value = x.t;
        inp.setAttribute("aria-label", label + " " + (i + 1));
        inp.addEventListener("input", function () { x.t = inp.value; sync(); });
        inp.addEventListener("keydown", function (e) {
          if (e.key !== "Enter" || e.isComposing) return;
          e.preventDefault();
          if (x.t.trim()) { list.splice(i + 1, 0, { t: "", done: false }); draw(i + 1); }
        });
        inp.addEventListener("paste", function (e) {
          var got = listOf((e.clipboardData || window.clipboardData).getData("text"));
          if (got.length < 2) return;
          e.preventDefault();
          list.splice.apply(list, [i, x.t.trim() ? 0 : 1].concat(got));
          if (x.t.trim()) { list.splice(list.indexOf(x), 1); list.splice(i, 0, x); }
          sync(); draw(i + got.length - (x.t.trim() ? 0 : 1));
        });
        var del = button("pn-line-x", "×", function () {
          list.splice(i, 1);
          if (!list.length) list.push({ t: "", done: false });
          sync(); draw(Math.min(i, list.length - 1));
        });
        del.setAttribute("aria-label", "Buang " + label + " " + (i + 1));
        [mark, inp, del].forEach(function (n) { row.appendChild(n); });
        rows.appendChild(row);
        if (i === focus) inp.focus();
      });
    }
    draw();
    host.appendChild(button("pn-line-add", addLabel, function () {
      var last = list[list.length - 1];
      if (last.t.trim()) list.push({ t: "", done: false });
      draw(list.length - 1);
    }));
    return host;
  }

  function openForm(r) {
    var caw = state.cawangan, school = state.sekolah, all = rowsOf(school).sort(byDate), last = all[all.length - 1];
    var w = { week: r ? r.week : last ? last.week + 1 : 1, tarikh: r ? r.tarikh : "", done: r ? r.done : false };
    KEYS.forEach(function (k) { w[k] = r ? r[k] : ""; });
    ["pancang", "cta"].forEach(function (k) { w[k] = listText(k, listOf(w[k])); });
    var was = JSON.stringify(w), busy = false, modal, wk, dt;
    var form = el("div", "ym-form"), fields = el("div"), err = el("p", "borang-error-summary");
    err.setAttribute("role", "alert");
    err.hidden = true;
    function changed() { err.hidden = true; }
    function field(grid, key, label, type) {
      var b = el("div", "lg-field"), lab = el("label", "lg-label", label), i = el("input", "borang-input");
      i.type = type; i.id = "pn-" + key; lab.htmlFor = i.id;
      i.value = w[key];
      i.addEventListener("input", function () { w[key] = key === "week" ? +i.value : i.value; changed(); });
      b.appendChild(lab); b.appendChild(i);
      grid.appendChild(b);
      return i;
    }
    function build() {
      fields.textContent = "";
      var g = el("div", "lg-fields pn-form-top");
      wk = field(g, "week", "Week", "number");
      wk.min = 1; wk.max = 99; wk.inputMode = "numeric";
      dt = field(g, "tarikh", "Tarikh", "date");
      g.appendChild(picField(w, school, changed));
      field(g, "pengisi", "Pengisi", "text");
      g.appendChild(listField(w, "pancang", "Tanam pancang", "+ Tambah perkara", changed));
      g.appendChild(listField(w, "cta", "CTA", "+ Tambah tindakan", changed));
      fields.appendChild(g);
      var more = el("details", "pn-more"), g2 = el("div", "lg-fields");
      more.open = !!(w.tema || w.game);
      more.appendChild(el("summary", null, "Tema dan Game"));
      field(g2, "tema", "Tema", "text"); field(g2, "game", "Game", "text");
      more.appendChild(g2);
      fields.appendChild(more);
    }
    // Copy what the week before this one had (not its number, date or ticks)
    var before = r ? all[all.indexOf(r) - 1] : last;
    if (before) {
      form.appendChild(button("pn-copy", "Salin dari week " + before.week, function () {
        var copy = function () {
          KEYS.forEach(function (k) { w[k] = before[k]; });
          w.pancang = listText("pancang", listOf(before.pancang));
          w.cta = listText("cta", listOf(before.cta).map(function (x) { return { t: x.t, done: false }; }));
          build(); changed();
          toast("Disalin dari week " + before.week + ". Semak, kemudian tekan Simpan.");
        };
        if (!KEYS.some(function (k) { return w[k]; })) return copy();
        window.YoshModal.confirm({ title: "Ganti isi sekarang?", text: "PIC, Pengisi, Tanam pancang, CTA, Tema dan Game diganti dengan isi week " + before.week + ".",
                                   ok: "Ganti", cancel: "Batal" }).then(function (yes) { if (yes) copy(); });
      }));
    }
    build();
    form.appendChild(fields);
    var tick = el("label", "pn-tick"), tb = el("input");
    tb.type = "checkbox"; tb.checked = w.done;
    tb.addEventListener("change", function () { w.done = tb.checked; });
    tick.appendChild(tb);
    tick.appendChild(el("span", null, "Sudah update"));
    form.appendChild(tick);
    form.appendChild(err);
    if (r) form.appendChild(button("link-btn lg-remove", "Padam week ini", function () {
      window.YoshModal.confirm({ title: "Padam week " + r.week + "?", text: "Planning " + dayText(r.tarikh) + " dibuang terus dan tidak boleh dipulihkan.",
                                 ok: "Padam", cancel: "Batal", danger: true })
        .then(function (yes) { if (yes) send({ action: "deletePlanning", id: r.id, at: r.at }, "Week dipadam."); });
    }));

    function bad(msg, input) { err.textContent = msg; err.hidden = false; if (input) input.focus(); }
    function send(body, done) {
      if (busy) return;
      busy = true;
      body.cawangan = caw; body.sekolah = school;
      var b = modal.el.querySelector(".ym-btn.is-primary");
      b.disabled = true; b.textContent = "Menyimpan…";
      Api.post(body).then(function (d) {
        // a new week is the one shown next
        var known = {};
        all.forEach(function (x) { known[x.id] = 1; });
        if (!r) (d.rows || []).forEach(function (x) { if (x.sekolah === school && !known[x.id]) shown[caw + "|" + school] = x.id; });
        was = JSON.stringify(w); busy = false;
        modal.close();
        stored(caw, d);
        toast(done);
      }).catch(function (e) {
        busy = false;
        b.disabled = false; b.textContent = "Simpan";
        bad("Belum disimpan. " + YoshErr(e));
        if (e && e.kod && window.YoshGate) window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula.");
      });
    }
    modal = window.YoshModal.open({
      title: r ? "Edit week " + r.week : "Week baru", subtitle: [r ? dayText(r.tarikh) : "Planning mingguan", school].join(" · "), body: form,
      actions: [{ label: "Simpan", primary: true, onClick: function () {
        if (!(w.week >= 1 && w.week <= 99) || w.week % 1) return bad("Week mesti nombor 1 hingga 99.", wk);
        if (!w.tarikh) return bad("Pilih tarikh untuk week ini.", dt);
        var body = { action: "savePlanning", id: r ? r.id : "", at: r ? r.at : "" };
        Object.keys(w).forEach(function (k) { body[k] = w[k]; });
        send(body, "Planning disimpan.");
      } }],
      canClose: function () {
        if (busy) return false;
        if (JSON.stringify(w) === was) return true;
        window.YoshModal.confirm({ title: "Tutup tanpa simpan?", text: "Apa yang anda isi belum disimpan dan akan hilang.",
                                   ok: "Buang perubahan", cancel: "Teruskan isi", danger: true })
          .then(function (yes) { if (yes) modal.close(); });
        return false;
      }
    });
  }

  if (!Api || !Api.configured) root.appendChild(el("p", "borang-status", "Pautan Apps Script belum dimasukkan dalam src/config/config.js."));
  else if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
