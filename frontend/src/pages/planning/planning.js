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
  var FIELDS = [
    { key: "pic", label: "PIC" }, { key: "pengisi", label: "Pengisi" }, { key: "tema", label: "Tema" }, { key: "game", label: "Game" },
    { key: "pancang", label: "Tanam pancang", list: "ol", hint: "Satu perkara satu baris" },
    { key: "cta", label: "CTA", list: "ul", hint: "Satu tindakan satu baris" }
  ];
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA (EG/JO)" };
  var state = { cawangan: null, sekolah: "", rows: null, schools: null, murabbi: null }, opened = {}, toastTimer;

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
  // "1. Ukhuwah" / "- Mentoring" → the text only: the page draws its own numbers and bullets
  function lines(s) {
    return String(s || "").split(/\n/).map(function (l) { return l.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*]\s*)/, "").trim(); }).filter(Boolean);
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

  function route() {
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
    function ready() { if (!failed && state.cawangan === caw && state.rows && state.schools && !formOpen()) draw(); }   // not under someone filling in the form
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
    root.appendChild(el("h1", "app-h1", "Planning"));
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
    root.appendChild(el("h1", "app-h1", "Planning"));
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
    txt.appendChild(el("h1", "app-h1", "Planning"));
    txt.appendChild(el("p", "app-lead", [name, cawName(caw)].join(" · ")));
    head.appendChild(txt);
    root.appendChild(head);
    if (state.schools.names.indexOf(name) < 0) {
      root.appendChild(el("p", "lg-empty", "Sekolah ini tiada dalam senarai " + cawName(caw) + "."));
      return;
    }
    if (rows.length) {
      head.appendChild(button("lg-add-btn", "+ Tambah week", function () { openForm(null); }));
      var today = isoOf(new Date());
      var next = rows.filter(function (r) { return r.tarikh >= today; }).sort(byDate);
      var past = rows.filter(function (r) { return !(r.tarikh >= today); }).sort(byDate).reverse();
      var first = (next[0] || past[0]).id;   // the coming week (else the latest one) starts open
      [["Akan datang", next], ["Sudah lepas", past]].forEach(function (g) {
        if (!g[1].length) return;
        root.appendChild(el("h2", "pn-group", g[0]));
        g[1].forEach(function (r) { root.appendChild(card(r, r.id === first)); });
      });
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

  function card(r, first) {
    var det = el("details", "pj-sec pn-week");
    det.open = opened[r.id] === undefined ? first : opened[r.id];
    det.addEventListener("toggle", function () { opened[r.id] = det.open; });
    var sum = el("summary", "pj-sec-head");
    sum.appendChild(el("span", "pn-no", "Week " + r.week));
    var mid = el("span", "pn-mid");
    mid.appendChild(el("span", "pn-date", dayText(r.tarikh)));
    var who = [r.pic && "PIC: " + r.pic, r.pengisi && "Pengisi: " + r.pengisi].filter(Boolean).join(" · ");
    if (who) mid.appendChild(el("span", "pn-who", who));
    sum.appendChild(mid);
    if (r.done) {
      var ok = el("span", "pn-done");
      ok.appendChild(icon("simpan"));
      ok.appendChild(el("span", null, "Update"));
      sum.appendChild(ok);
    }
    det.appendChild(sum);
    var body = el("div", "pj-sec-body"), dl = el("dl", "pj-pairs pn-pairs");
    FIELDS.forEach(function (f) {
      dl.appendChild(el("dt", null, f.label));
      var v = r[f.key], dd = el("dd", v ? null : "is-empty", v && f.list ? null : v || "–");
      if (v && f.list) {
        var l = el(f.list);
        lines(v).forEach(function (x) { l.appendChild(el("li", null, x)); });
        dd.appendChild(l);
      }
      dl.appendChild(dd);
    });
    body.appendChild(dl);
    body.appendChild(button("pj-act pn-edit", "Edit week " + r.week, function () { openForm(r); }));
    det.appendChild(body);
    return det;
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
    [lab, sel, txt].forEach(function (n) { box.appendChild(n); });
    return box;
  }

  function openForm(r) {
    var caw = state.cawangan, school = state.sekolah, last = rowsOf(school).sort(byDate).pop();
    var w = { week: r ? r.week : last ? last.week + 1 : 1, tarikh: r ? r.tarikh : "", done: r ? r.done : false };
    FIELDS.forEach(function (f) { w[f.key] = r ? r[f.key] : ""; });
    var was = JSON.stringify(w), busy = false, modal;
    var form = el("div", "ym-form"), grid = el("div", "lg-fields"), err = el("p", "borang-error-summary");
    err.setAttribute("role", "alert");
    err.hidden = true;
    function field(key, label, type, wide, hint) {
      var box = el("div", "lg-field" + (wide ? " is-wide" : "")), lab = el("label", "lg-label", label);
      var i = el(type === "textarea" ? "textarea" : "input", "borang-input");
      if (type === "textarea") i.rows = 4; else i.type = type;
      i.id = "pn-" + key;
      lab.htmlFor = i.id;
      if (hint) i.placeholder = hint;
      i.value = w[key];
      i.addEventListener("input", function () { w[key] = key === "week" ? +i.value : i.value; err.hidden = true; });
      box.appendChild(lab); box.appendChild(i);
      grid.appendChild(box);
      return i;
    }
    var wk = field("week", "Week", "number");
    wk.min = 1; wk.max = 99; wk.inputMode = "numeric";
    var dt = field("tarikh", "Tarikh", "date");
    FIELDS.forEach(function (f) {
      if (f.key === "pic") { grid.appendChild(picField(w, school, function () { err.hidden = true; })); return; }
      field(f.key, f.label, f.list ? "textarea" : "text", !!f.list, f.hint);
    });
    form.appendChild(grid);
    var tick = el("label", "pn-tick"), box = el("input");
    box.type = "checkbox"; box.checked = w.done;
    box.addEventListener("change", function () { w.done = box.checked; });
    tick.appendChild(box);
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
        Api.memoPut({ action: "planning", cawangan: caw }, d);
        if (state.cawangan === caw) state.rows = d.rows || [];
        was = JSON.stringify(w); busy = false;
        modal.close();
        if (state.cawangan === caw && state.schools) draw();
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
