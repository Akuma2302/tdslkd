// Pentajmikan (user portal): cawangan → that cawangan's schools (from its Senarai Sekolah) → the mutarobbi of one
// school → a mutarobbi's profile, with an Edit pop-up. Data: each cawangan's own sheet ("Pentajmikan <CAW>", tab
// DATA). Backend: Legality.gs readPentajmikan / savePentajmikan, schoolList (schools), murabbiList (the "Nama
// murabbi" choices: members who chose Murabbi Sekolah in their Profil).
// Routes: #/ · #/CAW · #/CAW/s/<SEKOLAH> · #/CAW/s/<SEKOLAH>/<ID>   (SEKOLAH "_semua" = all, "_lain" = not matched)
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };
  var ALL = "_semua", OTHER = "_lain";
  var root = document.getElementById("root");
  var crumbs = document.getElementById("crumbs");
  var toastEl = document.getElementById("toast");
  var state = { cawangan: null, school: null, id: null, data: null, rows: [], dirty: false, endUp: "",
                schools: null, murabbi: null };

  // Parts of the profile and the Edit pop-up, by column title (anything not listed goes to "Lain-lain").
  var PARTS = [
    { key: "asas", title: "Maklumat asas", icon: "mutarobbi", open: true, cols: ["NAMA MT", "NAMA M", "FORM", "GENDER", "NO TELEFON", "TIMEFRAME"] },
    { key: "sekolah", title: "Sekolah", icon: "sekolah", cols: ["NAMA SEKOLAH", "JENIS SEKOLAH", "JENIS PENTAJMIKAN"] },
    { key: "pelajar", title: "Maklumat pelajar", icon: "pin", cols: ["NEGERI", "DAERAH", "JAWATAN"] },
    { key: "libat", title: "Penglibatan", icon: "alumni", cols: ["PENGLIBATAN DALAM SEKOLAH"] },
    { key: "keluarga", title: "Keluarga (ibu bapa)", icon: "profil", cols: ["NAMA IBU", "NAMA BAPA", "NO IBU", "NO BAPA", "PEKERJAAN IBU", "PEKERJAAN BAPA"], secret: true },
    { key: "catatan", title: "Personal touch", icon: "panduan", cols: ["PERSONAL TOUCH ('JAMAIE)", "PERSONAL TOUCH (PERSONAL)"] },
    { key: "endup", title: "End Up", icon: "simpan", open: true, cols: ["END UP"] }
  ];
  var WIDE = ["NAMA MT", "NAMA M", "NAMA SEKOLAH", "END UP"];
  var HALF = ["FORM", "GENDER"];   // side by side as one row of chips
  // multi-choice columns shown in labelled rows (values as norm() gives them; anything else goes under "Lain-lain")
  var MULTI_GROUPS = {
    "PENGLIBATAN DALAM SEKOLAH": [
      { title: "Sukan", items: ["RAGBI", "BASKETNETBALL", "BOLASEPAK", "FUTSAL", "HOKI"] },
      { title: "Aktiviti", items: ["KAWAD", "DEBAT", "PIDATO", "OLYMPIAD", "PKBM", "POLIS", "KRS", "ROKET"] },
      { title: "Peringkat", items: ["SEKOLAH", "ZON", "KEBANGSAAN", "ANTARABANGSA"] },
      { title: "Status", items: ["TIADA", "BELUMTANYA"] }
    ]
  };
  var ALONE = ["TIADA", "BELUMTANYA"];   // picking one of these clears the others
  var ACRONYM = /^(KRS|PKBM|SBP|SBPI|SBT|MRSM|SMK|SMKA|SAM|SMA|IKH|AKH)$/;
  // "BOLA SEPAK" → "Bola sepak", keeping acronyms such as PKBM (the sheet still gets the value as it is)
  function chipText(v) {
    var s = String(v);
    if (s !== s.toUpperCase()) return s;
    return s.split(/(\s+|\/)/).map(function (w, i) {
      if (ACRONYM.test(w)) return w;
      var lw = w.toLowerCase();
      return i === 0 ? lw.charAt(0).toUpperCase() + lw.slice(1) : lw;
    }).join("");
  }
  var NICE = { "NAMA MT": "Nama", "NAMA M": "Nama murabbi", "NO TELEFON": "No. telefon", "TIMEFRAME": "Tarikh mula dibina",
               "PENGLIBATAN DALAM SEKOLAH": "Penglibatan", "PERSONAL TOUCH ('JAMAIE)": "Personal touch (jama'ie)",
               "PERSONAL TOUCH (PERSONAL)": "Personal touch (personal)", "NO IBU": "No. ibu", "NO BAPA": "No. bapa" };
  function nice(label) {
    if (NICE[label]) return NICE[label];
    return label.charAt(0) + label.slice(1).toLowerCase();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, label, onClick) {
    var b = el("button", cls, label);
    b.type = "button";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }
  var shellIcon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  // the app's icons, plus a chat bubble for WhatsApp
  var CHAT = "M4 20l1.3-3.9A8 8 0 1 1 8 19.2L4 20ZM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z";
  function icon(name) {
    if (name !== "chat") return shellIcon(name);
    var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ab-icon");
    p.setAttribute("d", CHAT); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.8"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    svg.appendChild(p);
    return svg;
  }
  function withIcon(node, name) { var i = el("span", "pj-ic"); i.appendChild(icon(name)); node.insertBefore(i, node.firstChild); return node; }
  var toastTimer;
  function toast(msg, tone) {
    toastEl.textContent = msg;
    toastEl.className = "lg-toast" + (tone ? " " + tone : "");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3500);
  }
  function message(title, body, tone) {
    root.textContent = "";
    var box = el("div", "borang-card borang-message" + (tone ? " " + tone : ""));
    box.appendChild(el("h2", "borang-message-title", title));
    if (body) box.appendChild(el("p", null, body));
    root.appendChild(box);
    return box;
  }
  function fail(e) {
    if (e && e.kod && window.YoshGate) { root.textContent = ""; window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula."); window.YoshGate.ready(route); return; }
    var box = message("Tidak dapat dimuatkan", YoshErr(e), "warn");
    box.appendChild(button("link-btn", "Cuba lagi", route));
  }
  function cawName(c) { return CAW_NAME[c] || c; }
  function norm(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  // ---------- Routing ----------

  function parse() {
    var p = location.hash.replace(/^#\/?/, "").split("/").map(function (x) { return decodeURIComponent(x); });
    var c = CAWANGAN.indexOf(p[0]) > -1 ? p[0] : null;
    return { cawangan: c, school: c && p[1] === "s" && p[2] ? p[2] : null, id: c && p[1] === "s" && p[3] ? p[3] : null };
  }
  function hashOf(c, school, id) {
    return "#/" + encodeURIComponent(c) + (school ? "/s/" + encodeURIComponent(school) + (id ? "/" + encodeURIComponent(id) : "") : "");
  }
  // Opening the Mutarobbi tab (no #… yet) goes straight to the member's own work: the school they are Murabbi of
  // (from their Profil, as kept in this browser session), else the cawangan they used last. Only on page open,
  // so "Cawangan" in the crumbs still lists every cawangan.
  var firstRoute = true;
  function ownStart() {
    var me = {};
    try { me = JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) {}
    var prof = me.email && Api.memoGet ? (Api.memoGet({ action: "profile", email: me.email }) || Api.memoGet({ action: "home", email: me.email })) : null;
    var list = (prof && (prof.sekolah || prof.schools)) || [];
    var m = list.filter(function (s) { return s.tugas === "Murabbi Sekolah" && CAWANGAN.indexOf(s.cawangan) > -1; })[0];
    if (m) return hashOf(m.cawangan, m.singkatan || m.sekolah);
    var last = "";
    try { last = localStorage.getItem("pentajmikan:cawangan") || ""; } catch (e) {}
    return CAWANGAN.indexOf(last) > -1 ? hashOf(last) : "";
  }
  function route() {
    if (firstRoute) {
      firstRoute = false;
      if (!location.hash.replace(/^#\/?/, "")) {
        var to = ownStart();
        if (to) { location.replace(to); return; }   // the hashchange that follows draws it
      }
    }
    var r = parse();
    var cawChanged = r.cawangan !== state.cawangan;
    state.cawangan = r.cawangan; state.school = r.school; state.id = r.id;
    if (cawChanged) { state.data = null; state.rows = []; state.schools = null; state.murabbi = null; state.dirty = false; state.endUp = ""; }
    renderCrumbs();
    if (!Api || !Api.configured) return message("Belum disambungkan", "Pautan Apps Script belum dimasukkan dalam src/config/config.js.", "warn");
    if (!state.cawangan) return showCawangan();
    if (cawChanged || !state.data) return load();
    draw();
  }
  function leaveAsk() {
    return window.YoshModal.confirm({ title: "Tinggalkan tanpa simpan?", text: "Ada perubahan yang belum disimpan. Ia akan hilang jika anda keluar.",
                                      ok: "Tinggalkan", cancel: "Teruskan edit", danger: true });
  }
  function go(hash) {
    if (state.dirty) {
      leaveAsk().then(function (yes) { if (yes) { state.dirty = false; location.hash = hash; } });
      return;
    }
    location.hash = hash;
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("beforeunload", function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

  function renderCrumbs() {
    crumbs.textContent = "";
    function crumb(text, hash, current) {
      if (crumbs.children.length) crumbs.appendChild(el("span", "lg-crumb-sep", "›"));
      var a = el(current ? "span" : "a", "lg-crumb" + (current ? " is-current" : ""), text);
      if (!current) { a.href = hash; a.addEventListener("click", function (e) { e.preventDefault(); go(hash); }); }
      crumbs.appendChild(a);
    }
    crumb("Cawangan", "#/", !state.cawangan);
    if (!state.cawangan) return;
    crumb(cawName(state.cawangan), hashOf(state.cawangan), !state.school);
    if (!state.school) return;
    crumb(schoolTitle(state.school), hashOf(state.cawangan, state.school), !state.id);
    if (state.id) crumb("Profil", "", true);
  }
  function shell(title, back) {
    if (window.YoshShell) window.YoshShell.setTitle(title, back ? function () { go(back); } : null);
  }

  // ---------- Step 1: cawangan ----------

  function showCawangan() {
    shell(null);
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Pentajmikan"));
    root.appendChild(el("p", "app-lead", "Database mutarobbi. Pilih cawangan, kemudian sekolah."));
    root.appendChild(el("p", "app-label", "Cawangan"));
    var list = el("div", "app-list");
    var last = "";
    try { last = localStorage.getItem("pentajmikan:cawangan") || ""; } catch (e) {}
    CAWANGAN.forEach(function (c) {
      var r = button("app-row" + (c === last ? " is-last" : ""), null, function () {
        try { localStorage.setItem("pentajmikan:cawangan", c); } catch (e) {}
        go(hashOf(c));
      });
      var txt = el("span", "app-row-text");
      txt.appendChild(el("span", "app-row-title", cawName(c)));
      r.appendChild(txt);
      var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch);
      list.appendChild(r);
    });
    root.appendChild(list);
  }

  // ---------- Data ----------

  function keep(rows) { return rows.map(function (r) { return { r: r.r, v: r.v.slice(), w: r.v.slice() }; }); }
  function cols() { return state.data.columns; }
  function hasContent(vals) {
    var cs = cols();
    return vals.some(function (v, j) { return cs[j].kind !== "id" && cs[j].kind !== "stamp" && String(v || "").trim() !== ""; });
  }
  function colIndex(label) {
    var cs = cols();
    for (var j = 0; j < cs.length; j++) if (cs[j].label === label) return j;
    return -1;
  }
  function val(row, label) { var j = colIndex(label); return j < 0 ? "" : String(row.w[j] || ""); }
  function idOf(row) {
    var j = -1;
    cols().forEach(function (c, k) { if (c.kind === "id") j = k; });
    return j > -1 && row.v[j] ? String(row.v[j]) : row.r != null ? "r" + row.r : "";
  }
  function busy() { return state.dirty || !!document.querySelector("dialog.ym[open]"); }

  // The mutarobbi list, the cawangan's schools and its murabbi, each shown from this session's copy at once.
  function load() {
    var caw = state.cawangan;
    root.textContent = "";
    root.appendChild(el("p", "borang-status", "Memuatkan " + cawName(caw) + "…"));
    var ready = function () { if (state.cawangan === caw && state.data && state.schools) draw(); };
    Api.fresh({ action: "pentajmikan", cawangan: caw }, function (d, isCopy) {
      if (state.cawangan !== caw) return;
      if (!isCopy && state.data && busy()) return;   // not under someone who is editing
      state.data = d; state.rows = keep(d.rows);
      ready();
    }).catch(fail);
    Api.fresh({ action: "schoolList", cawangan: caw }, function (d, isCopy) {
      if (state.cawangan !== caw) return;
      state.schools = { names: d.schools || [], penuh: d.penuh || {} };
      if (!isCopy && state.data && busy()) return;
      ready();
    }).catch(function () { if (state.cawangan === caw && !state.schools) { state.schools = { names: [], penuh: {} }; ready(); } });
    Api.fresh({ action: "murabbiList", cawangan: caw }, function (d) {
      if (state.cawangan === caw) state.murabbi = d.murabbi || [];
    }).catch(function () { if (state.cawangan === caw && !state.murabbi) state.murabbi = []; });
  }

  // Which school of the list a mutarobbi belongs to (NAMA SEKOLAH matched to the singkatan or the nama penuh)
  function schoolOf(row) {
    var v = norm(val(row, "NAMA SEKOLAH"));
    if (!v || !state.schools) return "";
    var names = state.schools.names;
    for (var i = 0; i < names.length; i++) {
      if (norm(names[i]) === v || norm(state.schools.penuh[names[i]]) === v) return names[i];
    }
    return "";
  }
  function schoolTitle(key) {
    if (key === ALL) return "Semua mutarobbi";
    if (key === OTHER) return "Sekolah lain";
    return key;
  }
  function rowsOf(key) {
    return state.rows.filter(function (row) {
      if (row.r == null) return row.school === key || key === ALL;
      if (key === ALL) return true;
      var s = schoolOf(row);
      return key === OTHER ? !s : s === key;
    });
  }

  function draw() {
    if (!state.data || !state.schools) return;
    renderCrumbs();
    if (state.id) return showProfile();
    if (state.school) return showSchool();
    showSchools();
  }

  // ---------- Step 2: schools of the cawangan ----------

  function showSchools() {
    var caw = state.cawangan;
    shell("Pentajmikan · " + cawName(caw), "#/");
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", cawName(caw)));
    root.appendChild(el("p", "app-lead", "Pilih sekolah untuk lihat dan tambah mutarobbi."));
    var saved = state.rows.filter(function (r) { return r.r != null; });
    var counts = {}, other = 0;
    saved.forEach(function (row) { var s = schoolOf(row); if (s) counts[s] = (counts[s] || 0) + 1; else other++; });

    var search = el("input", "borang-input lg-search pj-school-search");
    search.type = "search";
    search.placeholder = "Cari sekolah";
    search.setAttribute("aria-label", "Cari sekolah");
    root.appendChild(search);

    var list = el("div", "app-list pj-schools");
    root.appendChild(list);
    function row(key, title, sub, n) {
      var r = button("app-row", null, function () { go(hashOf(caw, key)); });
      var ic = el("span", "app-row-icon"); ic.appendChild(icon(key === ALL ? "cikgu" : "sekolah")); r.appendChild(ic);
      var txt = el("span", "app-row-text");
      txt.appendChild(el("span", "app-row-title", title));
      if (sub) txt.appendChild(el("span", "app-row-sub", sub));
      r.appendChild(txt);
      r.appendChild(el("span", "pj-n" + (n ? "" : " is-zero"), String(n)));
      var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch);
      r.dataset.q = (title + " " + (sub || "")).toLowerCase();
      return r;
    }
    function fill() {
      list.textContent = "";
      var q = search.value.trim().toLowerCase();
      if (!q) list.appendChild(row(ALL, "Semua mutarobbi", cawName(caw), saved.length));
      var names = state.schools.names.slice().sort(function (a, b) { return a.localeCompare(b); });
      var shown = 0;
      names.forEach(function (n) {
        var r = row(n, n, state.schools.penuh[n] || "", counts[n] || 0);
        if (q && r.dataset.q.indexOf(q) < 0) return;
        list.appendChild(r); shown++;
      });
      if (other && !q) list.appendChild(row(OTHER, "Sekolah lain", "Nama sekolah tiada dalam senarai " + cawName(caw), other));
      if (!names.length) {
        // no school yet: point to where schools are added
        var none = el("div", "lg-empty pj-empty-cta");
        none.appendChild(el("p", null, "Belum ada sekolah untuk " + cawName(caw) + ". Tambah sekolah di tab Sekolah dahulu."));
        var toSch = el("a", "lg-add-btn", "+ Tambah sekolah");
        toSch.href = "/legality/database#/" + encodeURIComponent(caw);
        none.appendChild(toSch);
        list.appendChild(none);
      }
      else if (q && !shown) list.appendChild(el("p", "lg-empty", "Tiada sekolah sepadan."));
    }
    search.addEventListener("input", fill);
    fill();
  }

  // ---------- Step 3: mutarobbi of one school ----------

  function summaryOf(row) {
    var nm = val(row, "NAMA MT");
    return {
      name: nm || (row.r == null ? "Mutarobbi baru" : "Tanpa nama"),
      empty: !nm,
      meta: [state.school === ALL || state.school === OTHER ? val(row, "NAMA SEKOLAH") : "", val(row, "FORM"),
             val(row, "NAMA M") && "Murabbi: " + val(row, "NAMA M")].filter(Boolean).join(" · ")
    };
  }

  function showSchool() {
    var caw = state.cawangan, key = state.school;
    shell(schoolTitle(key), hashOf(caw));
    root.textContent = "";
    var head = el("div", "pj-school-head");
    head.appendChild(el("h1", "app-h1", schoolTitle(key)));
    if (key !== ALL && key !== OTHER && state.schools.penuh[key]) head.appendChild(el("p", "app-lead", state.schools.penuh[key]));
    root.appendChild(head);

    var card = el("section", "borang-card lg-section al-card");
    var tools = el("div", "lg-tools al-tools");
    var search = el("input", "borang-input lg-search");
    search.type = "search";
    search.placeholder = "Cari nama atau murabbi";
    search.setAttribute("aria-label", "Cari mutarobbi");
    var addBtn = button("lg-add-btn", "+ Tambah mutarobbi");
    var searchRow = el("div", "lg-search-row");
    searchRow.appendChild(search);
    searchRow.appendChild(addBtn);
    tools.appendChild(searchRow);
    var filters = el("div", "hm-filter pj-filter");
    tools.appendChild(filters);
    var count = el("span", "al-count");
    tools.appendChild(count);
    card.appendChild(tools);
    var list = el("div", "al-list");
    card.appendChild(list);
    root.appendChild(card);

    function drawFilters() {
      filters.textContent = "";
      var j = colIndex("END UP");
      var saved = rowsOf(key).filter(function (r) { return r.r != null; });
      if (j < 0 || !saved.length) { filters.hidden = true; return; }
      var counts = {};
      saved.forEach(function (r) { var v = r.w[j] || "Belum"; counts[v] = (counts[v] || 0) + 1; });
      var names = cols()[j].options.filter(function (o) { return counts[o]; });
      Object.keys(counts).forEach(function (k) { if (names.indexOf(k) < 0) names.push(k); });
      if (names.length < 2) { filters.hidden = true; return; }
      filters.hidden = false;
      [["", "Semua", saved.length]].concat(names.map(function (n) { return [n, n, counts[n]]; })).forEach(function (f) {
        var b = button("hm-filter-chip" + (state.endUp === f[0] ? " is-on" : ""), null, function () { state.endUp = f[0]; drawFilters(); drawList(); });
        b.appendChild(el("span", null, f[1]));
        b.appendChild(el("span", "hm-filter-n", String(f[2])));
        filters.appendChild(b);
      });
    }
    function rowCard(row, n) {
      var sm = summaryOf(row);
      var b = button("lg-person lg-person-btn" + (row.r == null ? " is-new" : ""), null, function () {
        if (row.r == null) openEditor(row, true); else go(hashOf(caw, key, idOf(row)));
      });
      b.appendChild(el("span", "al-num", String(n)));
      var left = el("span", "lg-person-left");
      left.appendChild(el("span", "lg-person-name" + (sm.empty ? " is-empty" : ""), sm.name));
      left.appendChild(el("span", "lg-person-meta", sm.meta));
      b.appendChild(left);
      var eu = val(row, "END UP");
      if (eu) b.appendChild(el("span", "pj-endup", eu));
      b.appendChild(el("span", "lg-person-go", "›"));
      return b;
    }
    function drawList() {
      list.textContent = "";
      var q = search.value.trim().toLowerCase();
      var j = colIndex("END UP");
      var mine = rowsOf(key);
      var shown = mine.filter(function (row) {
        if (row.r == null) return true;
        if (state.endUp && j > -1 && (row.w[j] || "Belum") !== state.endUp) return false;
        return !q || row.w.some(function (v) { return typeof v === "string" && v.toLowerCase().indexOf(q) > -1; });
      });
      shown.filter(function (row) { return row.r == null; }).reverse().forEach(function (row) { list.appendChild(rowCard(row, "Baru")); });
      var saved = mine.filter(function (row) { return row.r != null; });
      shown.filter(function (row) { return row.r != null; }).forEach(function (row) { list.appendChild(rowCard(row, saved.indexOf(row) + 1)); });
      if (!shown.length) list.appendChild(el("p", "lg-empty", saved.length ? "Tiada mutarobbi sepadan." : "Belum ada mutarobbi untuk " + schoolTitle(key) + ". Tekan + Tambah mutarobbi."));
      count.textContent = saved.length + " mutarobbi";
    }
    search.addEventListener("input", drawList);
    drawFilters();
    drawList();

    addBtn.addEventListener("click", function () {
      var blank = cols().map(function () { return ""; });
      var row = { r: null, v: blank.slice(), w: blank, school: key };
      // the school is filled in already (and stays editable in the pop-up)
      var sj = colIndex("NAMA SEKOLAH");
      if (sj > -1 && key !== ALL && key !== OTHER) row.w[sj] = key;
      state.rows.push(row);
      search.value = ""; state.endUp = "";
      drawFilters(); drawList();
      openEditor(row, true);
    });
  }

  // ---------- Step 4: profile of one mutarobbi ----------

  function phoneLink(p) {
    var d = String(p || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.charAt(0) === "0") d = "6" + d;   // Malaysian numbers: 012… → 6012…
    return "https://wa.me/" + d;
  }
  function initials(name) {
    var parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || "?").charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : "")).toUpperCase();
  }
  function shownValue(j, v) {
    if (!v) return "";
    if (cols()[j].kind === "date") {
      var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return +m[3] + "/" + +m[2] + "/" + m[1];
    }
    return String(v);
  }

  function showProfile() {
    var caw = state.cawangan, key = state.school;
    var row = state.rows.filter(function (r) { return r.r != null && idOf(r) === state.id; })[0];
    shell("Profil Mutarobbi", hashOf(caw, key));
    root.textContent = "";
    if (!row) {
      var box = message("Mutarobbi tidak dijumpai", "Mungkin sudah dipadam atau dipindah. Kembali ke senarai sekolah.", "warn");
      box.appendChild(button("link-btn", "Kembali", function () { go(hashOf(caw, key)); }));
      return;
    }
    var name = val(row, "NAMA MT") || "Tanpa nama";

    // Header card: avatar, name, End Up, Form · Gender
    var hero = el("section", "pj-hero");
    hero.appendChild(el("div", "pj-avatar", initials(name)));
    var ht = el("div", "pj-hero-text");
    ht.appendChild(el("h1", "pj-hero-name", name));
    var eu = val(row, "END UP");
    if (eu) ht.appendChild(el("span", "pj-hero-badge", eu));
    var meta = el("div", "pj-hero-meta");
    [["alumni", val(row, "FORM")], ["profil", val(row, "GENDER")], ["sekolah", val(row, "NAMA SEKOLAH")]].forEach(function (m) {
      if (!m[1]) return;
      meta.appendChild(withIcon(el("span", "pj-hero-chip", m[1]), m[0]));
    });
    ht.appendChild(meta);
    hero.appendChild(ht);
    root.appendChild(hero);

    // Edit · WhatsApp
    var acts = el("div", "pj-acts");
    acts.appendChild(withIcon(button("pj-act is-main", "Edit", function () { openEditor(row, false); }), "panduan"));
    var wa = phoneLink(val(row, "NO TELEFON"));
    if (wa) {
      var a = el("a", "pj-act", "WhatsApp");
      a.href = wa; a.target = "_blank"; a.rel = "noopener";
      acts.appendChild(withIcon(a, "chat"));
    }
    // Pembinaan: the KPI page of this mutarobbi
    var pb = el("a", "pj-act", "Pembinaan");
    pb.href = "/pembinaan#/" + encodeURIComponent(caw) + "/" + encodeURIComponent(idOf(row));
    acts.appendChild(withIcon(pb, "rancangan"));
    root.appendChild(acts);

    // Sections
    var used = {};
    PARTS.forEach(function (p) {
      var idx = p.cols.map(colIndex).filter(function (j) { return j > -1; });
      idx.forEach(function (j) { used[j] = true; });
      if (!idx.length) return;
      if (p.key === "endup") return;   // shown in the header
      var filled = idx.filter(function (j) { return String(row.w[j] || "").trim(); });
      if (p.secret) {
        var det = el("details", "pj-sec is-secret");
        var sum = el("summary", "pj-sec-head");
        sum.appendChild(withIcon(el("span", "pj-sec-title", p.title), p.icon));
        sum.appendChild(el("span", "pj-lock", "Sulit"));
        sum.appendChild(el("span", "pj-count", filled.length ? filled.length + "/" + idx.length + " diisi" : "Belum diisi"));
        det.appendChild(sum);
        det.appendChild(pairs(row, idx));
        root.appendChild(det);
        return;
      }
      if (p.key === "libat") {
        var lj = idx[0], items = String(row.w[lj] || "").split(/\s*,\s*/).filter(Boolean);
        var sec = section(p);
        var chips = el("div", "pj-tags");
        if (items.length) items.forEach(function (t) { chips.appendChild(el("span", "pj-tag", t)); });
        else chips.appendChild(el("p", "pj-none", "Belum diisi"));
        sec.body.appendChild(chips);
        return;
      }
      if (p.key === "catatan" && !filled.length) return;
      section(p).body.appendChild(pairs(row, idx));
    });
    var rest = [];
    cols().forEach(function (c, j) { if (!used[j] && c.kind !== "id" && c.kind !== "stamp" && String(row.w[j] || "").trim()) rest.push(j); });
    if (rest.length) section({ title: "Lain-lain", icon: "lagi" }).body.appendChild(pairs(row, rest));

    root.appendChild(withIcon(button("pj-edit-big", "Edit Maklumat", function () { openEditor(row, false); }), "panduan"));
  }
  function section(p) {
    var det = el("details", "pj-sec");
    det.open = true;
    var sum = el("summary", "pj-sec-head");
    sum.appendChild(withIcon(el("span", "pj-sec-title", p.title), p.icon));
    det.appendChild(sum);
    var body = el("div", "pj-sec-body");
    det.appendChild(body);
    root.appendChild(det);
    return { el: det, body: body };
  }
  function pairs(row, idx) {
    var dl = el("dl", "pj-pairs");
    idx.forEach(function (j) {
      var label = cols()[j].label;
      if (label === "NAMA MT") return;   // it is the page title
      dl.appendChild(el("dt", null, nice(label)));
      var v = shownValue(j, row.w[j]);
      dl.appendChild(el("dd", v ? null : "is-empty", v || "–"));
    });
    return dl;
  }

  // ---------- Edit pop-up ----------

  function markDirty() {
    state.dirty = state.rows.some(function (row) {
      if (row.r == null) return hasContent(row.w);
      return row.w.some(function (v, i) { return v !== row.v[i]; });
    });
  }

  // "Nama murabbi": a list of the members who chose Murabbi Sekolah — this school's first — or typed by hand
  function murabbiField(row, j, ch) {
    var wrap = el("div", "pj-murabbi");
    var sel = el("select", "pf-select");
    var txt = el("input", "borang-input");
    txt.type = "text"; txt.placeholder = "Taip nama murabbi";
    var school = schoolOf(row) || (row.school !== ALL && row.school !== OTHER ? row.school : "");
    var list = state.murabbi || [];
    var mine = list.filter(function (m) { return school && m.sekolah.indexOf(school) > -1; });
    var others = list.filter(function (m) { return mine.indexOf(m) < 0; });
    var cur = String(row.w[j] || "");
    sel.appendChild(new Option(list.length ? "Pilih murabbi" : "Tiada murabbi dalam Profil — taip di bawah", ""));
    function group(label, items) {
      if (!items.length) return;
      var g = document.createElement("optgroup");
      g.label = label;
      items.forEach(function (m) {
        // the short name keeps the closed box readable on a phone; the full name stays in the tooltip
        var o = new Option(m.singkatan || m.nama, m.nama);
        o.title = m.nama;
        g.appendChild(o);
      });
      sel.appendChild(g);
    }
    group(school ? "Murabbi " + school : "Murabbi", mine);
    group(mine.length ? "Lain-lain dalam " + cawName(state.cawangan) : "Murabbi " + cawName(state.cawangan), others);
    sel.appendChild(new Option("Lain (taip nama)…", "__typed"));
    // a saved value may be the nama penuh or the nama singkatan of someone in the list
    var hit = list.filter(function (m) { return norm(m.nama) === norm(cur) || (m.singkatan && norm(m.singkatan) === norm(cur)); })[0];
    var typed = cur && !hit;
    // a new mutarobbi where only one murabbi fits: pick them already
    var only = mine.length === 1 ? mine[0] : list.length === 1 ? list[0] : null;
    if (!cur && row.r == null && only) { hit = only; row.w[j] = only.nama; }
    sel.value = typed ? "__typed" : hit ? hit.nama : "";
    txt.value = typed ? cur : "";
    txt.hidden = !typed;
    sel.addEventListener("change", function () {
      if (sel.value === "__typed") { txt.hidden = false; row.w[j] = txt.value; txt.focus(); }
      else { txt.hidden = true; row.w[j] = sel.value; }
      ch();
    });
    txt.addEventListener("input", function () { row.w[j] = txt.value; ch(); });
    wrap.appendChild(sel);
    wrap.appendChild(txt);
    return wrap;
  }
  // "Nama sekolah": the cawangan's school list (the singkatan is saved), plus whatever was there before
  function schoolField(row, j, ch) {
    var sel = el("select", "pf-select");
    var cur = String(row.w[j] || "");
    var names = state.schools.names.slice().sort(function (a, b) { return a.localeCompare(b); });
    var match = schoolOf(row);
    sel.appendChild(new Option("Pilih sekolah", ""));
    if (cur && !match) sel.appendChild(new Option(cur + " (tiada dalam senarai)", cur));
    names.forEach(function (n) {
      var f = state.schools.penuh[n];
      sel.appendChild(new Option(f ? n + " · " + f : n, n));
    });
    sel.value = match || cur;
    sel.addEventListener("change", function () { row.w[j] = sel.value; ch(); });
    // opened from inside this school: the pop-up header already names it, so show it as text with "Tukar"
    var here = state.school && state.school !== ALL && state.school !== OTHER ? state.school : "";
    if (!here || (match || cur) !== here) return sel;
    var ro = el("div", "pj-school-ro");
    var f = state.schools.penuh[here];
    ro.appendChild(el("span", "pj-school-ro-name", f ? here + " · " + f : here));
    ro.appendChild(button("link-btn pj-school-ro-btn", "Tukar", function () {
      sel.id = ro.id;
      ro.replaceWith(sel);
      sel.focus();
    }));
    return ro;
  }

  function field(row, j, ch) {
    var col = cols()[j];
    var wide = HALF.indexOf(col.label) < 0 && (col.kind === "long" || col.kind === "multi" || WIDE.indexOf(col.label) > -1 ||
               (col.kind === "list" && col.options.length > 2 && col.options.length <= 6));
    var box = el("div", "lg-field" + (wide ? " is-wide" : "") + (col.kind === "list" ? " borang-field" : "") +
                   (HALF.indexOf(col.label) > -1 ? " pj-half-chips" : ""));
    var id = "pj-f" + j;
    var label = el("label", "lg-label", nice(col.label));
    label.htmlFor = id;
    if (!MULTI_GROUPS[col.label]) box.appendChild(label);   // grouped chips: the part's title already names it
    var input;
    if (col.label === "NAMA M") {
      input = murabbiField(row, j, ch);
      input.querySelector("select").id = id;
      box.appendChild(input);
      return box;
    }
    if (col.label === "NAMA SEKOLAH" && state.schools && state.schools.names.length) {
      input = schoolField(row, j, ch);
    } else if (col.kind === "list") {
      input = el("select");
      var opts = col.options.slice();
      if (row.w[j] && opts.indexOf(row.w[j]) < 0) opts.unshift(row.w[j]);
      input.appendChild(new Option("Pilih…", ""));
      opts.forEach(function (o) { input.appendChild(new Option(o, o)); });
      input.value = row.w[j] || "";
      input.addEventListener("change", function () { row.w[j] = input.value; ch(); });
    } else if (col.kind === "multi") {
      // several choices, kept in the sheet as "A, B"
      // Penglibatan is split into small labelled rows; "Tiada" / "Belum tanya" stand alone and clear the rest
      input = el("div", "pj-multi-groups");
      input.setAttribute("role", "group");
      input.setAttribute("aria-label", nice(col.label));
      var picked = String(row.w[j] || "").split(/\s*,\s*/).filter(Boolean);
      var all = col.options.slice();
      picked.forEach(function (p) { if (all.indexOf(p) < 0) all.push(p); });
      var groups = MULTI_GROUPS[col.label] || [];
      var chipOf = {};
      function paint() {
        all.forEach(function (o) {
          var on = picked.indexOf(o) > -1;
          chipOf[o].classList.toggle("is-on", on);
          chipOf[o].setAttribute("aria-pressed", on ? "true" : "false");
        });
      }
      function chip(o) {
        var c = button("yc-chip", chipText(o), function () {
          var at = picked.indexOf(o);
          if (at > -1) picked.splice(at, 1);
          else if (ALONE.indexOf(norm(o)) > -1) picked = [o];
          else { picked = picked.filter(function (p) { return ALONE.indexOf(norm(p)) < 0; }); picked.push(o); }
          paint();
          row.w[j] = all.filter(function (x) { return picked.indexOf(x) > -1; }).join(", ");
          ch();
        });
        chipOf[o] = c;
        return c;
      }
      var placed = {};
      groups.concat([{ title: groups.length ? "Lain-lain" : "", items: null }]).forEach(function (g) {
        var items = all.filter(function (o) {
          if (placed[o]) return false;
          return !g.items || g.items.indexOf(norm(o)) > -1;
        });
        if (!items.length) return;
        var row1 = el("div", "pj-multi-group");
        if (g.title) row1.appendChild(el("span", "pj-multi-title", g.title));
        var box1 = el("div", "yc-chips pj-multi");
        items.forEach(function (o) { placed[o] = true; box1.appendChild(chip(o)); });
        row1.appendChild(box1);
        input.appendChild(row1);
      });
      paint();
    } else if (col.kind === "long") {
      input = el("textarea", "borang-input");
      input.rows = 3;
      input.value = row.w[j] || "";
      input.addEventListener("input", function () { row.w[j] = input.value; ch(); });
    } else {
      input = el("input", "borang-input");
      input.type = col.kind === "date" ? "date" : col.kind === "phone" ? "tel" : "text";
      if (col.kind === "phone") input.inputMode = "tel";
      input.value = row.w[j] || "";
      input.addEventListener("input", function () { row.w[j] = input.value; ch(); });
    }
    input.id = id;
    if (col.kind === "phone") {
      // a format hint, and a WhatsApp button at the end once there is a number
      input.placeholder = "01X-XXX XXXX";
      var ph = el("div", "pj-phone");
      var wa = el("a", "pj-phone-wa");
      wa.target = "_blank"; wa.rel = "noopener";
      wa.setAttribute("aria-label", "WhatsApp " + nice(col.label));
      wa.appendChild(icon("chat"));
      var upd = function () { var h = phoneLink(input.value); wa.hidden = !h; ph.classList.toggle("has-wa", !!h); if (h) wa.href = h; };
      input.addEventListener("input", upd);
      upd();
      ph.appendChild(input);
      ph.appendChild(wa);
      box.appendChild(ph);
      return box;
    }
    box.appendChild(input);
    if (input.tagName === "SELECT" && !input.classList.contains("pf-select") && window.YoshChips) window.YoshChips(input);
    return box;
  }

  function openEditor(row, isNew, focusPart) {
    var modal, saveBtn = null, focusEl = null, counts = [];
    function countText(idx) {
      var n = idx.filter(function (j) { return String(row.w[j] || "").trim(); }).length;
      return n ? n + "/" + idx.length + " diisi" : "Belum diisi";
    }
    function ch() {
      var nm = val(row, "NAMA MT");
      modal.setTitle(nm || (isNew ? "Mutarobbi baru" : "Edit mutarobbi"), !nm && isNew);
      markDirty();
      if (saveBtn) saveBtn.disabled = !state.dirty;
      counts.forEach(function (c) { c.span.textContent = countText(c.idx); });
    }
    var form = el("div", "ym-form pj-edit");
    var used = {};
    // Asas and End Up open; the other parts folded with how much is filled in, so the form fits on a phone
    function part(title, iconName, idx, grid, opts) {
      if (opts.open) {
        var head = withIcon(el("h3", "ym-sec pj-edit-sec", title), iconName);
        form.appendChild(head);
        form.appendChild(grid);
        return head;
      }
      var det = el("details", "pj-private");
      var sum = el("summary", "ym-sec pj-edit-sec");
      withIcon(sum, iconName);
      sum.appendChild(el("span", null, title));
      if (opts.secret) sum.appendChild(el("span", "pj-lock", "Sulit"));
      var cnt = el("span", "pj-count", countText(idx));
      counts.push({ span: cnt, idx: idx });
      sum.appendChild(cnt);
      det.appendChild(sum);
      det.appendChild(grid);
      if (opts.unfold) det.open = true;
      form.appendChild(det);
      return det;
    }
    PARTS.forEach(function (p) {
      var idx = p.cols.map(colIndex).filter(function (j) { return j > -1; });
      if (!idx.length) return;
      idx.forEach(function (j) { used[j] = true; });
      var grid = el("div", "lg-fields");
      idx.forEach(function (j) { grid.appendChild(field(row, j, ch)); });
      var node = part(p.title, p.icon, idx, grid, { open: p.open, secret: p.secret, unfold: p.key === focusPart });
      if (p.key === focusPart) focusEl = node;
    });
    var rest = el("div", "lg-fields"), restIdx = [];
    cols().forEach(function (c, j) {
      if (used[j] || c.kind === "id" || c.kind === "stamp") return;
      restIdx.push(j);
      rest.appendChild(field(row, j, ch));
    });
    if (restIdx.length) part("Lain-lain", "lagi", restIdx, rest, {});

    if (row.r == null) {
      form.appendChild(button("link-btn lg-remove", "Buang mutarobbi baru ini", function () {
        state.rows.splice(state.rows.indexOf(row), 1);
        markDirty();
        modal.close();
      }));
    } else {
      form.appendChild(button("link-btn lg-remove", "Padam mutarobbi ini", function () {
        var who = val(row, "NAMA MT") || "mutarobbi ini";
        window.YoshModal.confirm({ title: "Padam " + who + "?", text: "Rekod ini dibuang terus dan tidak boleh dipulihkan.",
                                   ok: "Padam", cancel: "Batal", danger: true }).then(function (yes) {
          if (!yes) return;
          var idJ = -1;
          cols().forEach(function (c, j) { if (c.kind === "id") idJ = j; });
          modal.close();
          send({ del: [{ r: row.r, id: idJ > -1 ? row.v[idJ] : "" }] }, "Mutarobbi dipadam.", true);
        });
      }));
    }
    var nm = val(row, "NAMA MT");
    modal = window.YoshModal.open({
      title: nm || (isNew ? "Mutarobbi baru" : "Edit mutarobbi"), titleEmpty: !nm && isNew,
      subtitle: [isNew ? "Mutarobbi baru" : "Edit mutarobbi", schoolTitle(state.school)].join(" · "),
      body: form, focusFirst: isNew,
      actions: [{ label: "Simpan", primary: true, onClick: function (m) { m.close(); } }],
      onClose: function () {
        if (state.dirty) save();
        else { if (row.r == null && !hasContent(row.w)) state.rows.splice(state.rows.indexOf(row), 1); draw(); }
      }   // saved automatically when closed
    });
    modal.el.classList.add("pj-modal");
    // Simpan stays grey until something changes (closing still saves, as before)
    saveBtn = modal.el.querySelector(".ym-btn.is-primary");
    markDirty();
    if (saveBtn) saveBtn.disabled = !state.dirty;
    if (focusEl) setTimeout(function () { focusEl.scrollIntoView({ block: "start" }); }, 60);
  }

  // ---------- Saving ----------

  function send(extra, okMsg, deleted) {
    var body = { action: "savePentajmikan", cawangan: state.cawangan, edits: [], adds: [], del: [] };
    Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    var caw = state.cawangan;
    toast("Menyimpan…");
    return Api.post(body)
      .then(function (d) {
        if (state.cawangan !== caw) return;
        state.rows = keep(d.rows);
        state.data = Object.assign({}, state.data, d);
        Api.memoPut({ action: "pentajmikan", cawangan: caw }, state.data);   // next visit shows this at once
        state.dirty = false;
        if (deleted && state.id) { location.hash = hashOf(caw, state.school); return toast(okMsg, "ok"); }
        draw();
        toast(okMsg || "Disimpan.", "ok");
      })
      .catch(function (e) {
        if (e.kod) return fail(e);
        toast("Belum disimpan. " + YoshErr(e), "warn");
        draw();
      });
  }
  function save() {
    var edits = [], adds = [];
    state.rows.forEach(function (row) {
      if (row.r == null) { if (hasContent(row.w)) adds.push(row.w); return; }
      row.w.forEach(function (v, j) { if (v !== row.v[j]) edits.push({ r: row.r, c: cols()[j].c, old: row.v[j], val: v }); });
    });
    if (!edits.length && !adds.length) { draw(); return; }
    send({ edits: edits, adds: adds }, "Mutarobbi disimpan.");
  }

  if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
