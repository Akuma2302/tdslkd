// Pembinaan (user portal): the tarbiyah checklist of each mutarobbi after Pentajmikan. 35 KPI in 4 levels (from
// KPI_LATEST of "TDS 25/26 PEMBINAAN PANTAI TIMUR"); each KPI lists the actions a murabbi can tick, several at
// once. Every action ticked = 1 point, and the level goes up by itself (more than 6 / 10 / 7 / 11 points in
// Level 1 / 2 / 3 / 4; the server's pbLevel_ is the same rule).
// Data: GET "pembinaan" (the KPI list and the ticks, tab PEMBINAAN of the cawangan's Pentajmikan sheet) and
// GET "pentajmikan" (the names); POST "savePembinaan". "+ Tambah" lists the member's own mutarobbi from
// Pentajmikan (NAMA M = their nama penuh or singkatan, from Profil).
// Routes: #/ · #/CAW · #/CAW/<ID>   (ID = the Pentajmikan ID, "r<row>" for a row that has none yet)
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };
  var LEVELS = ["Level 1", "Level 2", "Level 3", "Level 4"];
  var root = document.getElementById("root");
  var crumbs = document.getElementById("crumbs");
  var toastEl = document.getElementById("toast");
  var state = { cawangan: null, id: null, pb: null, pj: null, me: null, scope: "", dirty: false, work: null };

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
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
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
    box.appendChild(button("link-btn", "Cuba lagi", function () { state.pb = null; state.pj = null; route(); }));
  }
  function cawName(c) { return CAW_NAME[c] || c; }
  function norm(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function initials(name) {
    var parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || "?").charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : "")).toUpperCase();
  }

  // ---------- Points and level (same rule as the server) ----------

  function scoresOf(picks) {
    var s = [0, 0, 0, 0];
    state.pb.kpi.forEach(function (k, i) {
      (picks[i] || []).forEach(function (a) { if (k.options.indexOf(a) > -1) s[k.level - 1]++; });
    });
    return s;
  }
  function levelOf(s) {
    var p = state.pb.pass;
    if (!s[0]) return "New";
    for (var i = 0; i < 4; i++) if (s[i] <= p[i]) return LEVELS[i];
    return "Level Final";
  }
  function levelIndex(name) { return name === "Level Final" ? 4 : name === "New" ? -1 : LEVELS.indexOf(name); }
  function maxOf(level) {
    return state.pb.kpi.filter(function (k) { return k.level === level; }).reduce(function (a, k) { return a + k.options.length; }, 0);
  }

  // ---------- Routing ----------

  function parse() {
    var p = location.hash.replace(/^#\/?/, "").split("/").map(function (x) { return decodeURIComponent(x); });
    var c = CAWANGAN.indexOf(p[0]) > -1 ? p[0] : null;
    return { cawangan: c, id: c && p[1] ? p[1] : null };
  }
  function hashOf(c, id) { return "#/" + encodeURIComponent(c) + (id ? "/" + encodeURIComponent(id) : ""); }
  function meInfo() {
    var me = {};
    try { me = JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) {}
    return me;
  }
  // Opening Pembinaan with no #… goes to the cawangan the member is Murabbi Sekolah in, else the last one used
  var firstRoute = true;
  function ownStart() {
    var me = meInfo();
    var prof = me.email && Api.memoGet ? (Api.memoGet({ action: "profile", email: me.email }) || Api.memoGet({ action: "home", email: me.email })) : null;
    var list = (prof && (prof.sekolah || prof.schools)) || [];
    var m = list.filter(function (s) { return s.tugas === "Murabbi Sekolah" && CAWANGAN.indexOf(s.cawangan) > -1; })[0];
    if (m) return hashOf(m.cawangan);
    var last = "";
    try { last = localStorage.getItem("pembinaan:cawangan") || localStorage.getItem("pentajmikan:cawangan") || ""; } catch (e) {}
    return CAWANGAN.indexOf(last) > -1 ? hashOf(last) : "";
  }
  function route() {
    if (firstRoute) {
      firstRoute = false;
      if (!location.hash.replace(/^#\/?/, "")) {
        var to = ownStart();
        if (to) { location.replace(to); return; }
      }
    }
    var r = parse();
    var cawChanged = r.cawangan !== state.cawangan;
    state.cawangan = r.cawangan; state.id = r.id;
    if (cawChanged) { state.pb = null; state.pj = null; state.dirty = false; state.work = null; }
    if (state.work && state.work.id !== state.id) { state.work = null; state.dirty = false; }
    renderCrumbs();
    if (!Api || !Api.configured) return message("Belum disambungkan", "Pautan Apps Script belum dimasukkan dalam src/config/config.js.", "warn");
    if (!state.cawangan) return showCawangan();
    if (!state.pb || !state.pj) return load();
    draw();
  }
  function go(hash) {
    if (state.dirty) {
      window.YoshModal.confirm({ title: "Tinggalkan tanpa simpan?", text: "Tanda yang belum disimpan akan hilang.",
                                 ok: "Tinggalkan", cancel: "Teruskan", danger: true }).then(function (yes) {
        if (yes) { state.dirty = false; state.work = null; location.hash = hash; }
      });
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
    crumb(cawName(state.cawangan), hashOf(state.cawangan), !state.id);
    if (state.id) crumb("KPI", "", true);
  }
  function shell(title, back) {
    if (window.YoshShell) window.YoshShell.setTitle(title, back ? function () { go(back); } : null);
  }

  function showCawangan() {
    shell(null);
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Pembinaan"));
    root.appendChild(el("p", "app-lead", "KPI pembinaan mutarobbi. Pilih cawangan."));
    var list = el("div", "app-list");
    CAWANGAN.forEach(function (c) {
      var r = button("app-row", null, function () {
        try { localStorage.setItem("pembinaan:cawangan", c); } catch (e) {}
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

  function load() {
    var caw = state.cawangan;
    root.textContent = "";
    root.appendChild(el("p", "borang-status", "Memuatkan " + cawName(caw) + "…"));
    var ready = function () { if (state.cawangan === caw && state.pb && state.pj && state.me) draw(); };
    Api.fresh({ action: "pembinaan", cawangan: caw }, function (d, isCopy) {
      if (state.cawangan !== caw) return;
      if (!isCopy && state.pb && state.dirty) return;   // not under someone who is ticking
      state.pb = d; ready();
    }).catch(fail);
    Api.fresh({ action: "pentajmikan", cawangan: caw }, function (d) {
      if (state.cawangan !== caw) return;
      state.pj = d; ready();
    }).catch(fail);
    var me = meInfo();
    if (state.me) return;
    if (!me.email) { state.me = { names: [] }; return; }
    Api.fresh({ action: "profile", email: me.email }, function (p) {
      state.me = { names: [p.namaPenuh, p.namaSingkatan].map(norm).filter(Boolean) };
      ready();
    }).catch(function () { state.me = { names: [] }; ready(); });
  }

  // Pentajmikan rows as { id, nama, murabbi, sekolah, form, gender }
  function people() {
    var cs = state.pj.columns, at = {};
    cs.forEach(function (c, j) { at[c.label] = j; if (c.kind === "id") at.__id = j; });
    return state.pj.rows.map(function (row) {
      var g = function (l) { return at[l] == null ? "" : String(row.v[at[l]] || ""); };
      var id = at.__id != null && row.v[at.__id] ? String(row.v[at.__id]) : "r" + row.r;
      return { id: id, nama: g("NAMA MT"), murabbi: g("NAMA M"), sekolah: g("NAMA SEKOLAH"), form: g("FORM"), gender: g("GENDER") };
    }).filter(function (p) { return p.nama; });
  }
  function isMine(p) { return state.me.names.indexOf(norm(p.murabbi)) > -1; }
  function recordOf(id) { return state.pb.rows.filter(function (r) { return r.id === id; })[0] || null; }

  function draw() {
    if (!state.pb || !state.pj || !state.me) return;
    renderCrumbs();
    if (state.id) return showKpi();
    showList();
  }

  // ---------- Step 2: mutarobbi under Pembinaan ----------

  function levelBadge(name) {
    var i = levelIndex(name);
    return el("span", "pb-badge" + (i < 0 ? " is-new" : i === 4 ? " is-final" : ""), name);
  }
  function showList() {
    var caw = state.cawangan;
    shell("Pembinaan · " + cawName(caw), "#/");
    root.textContent = "";
    var all = people(), byId = {};
    all.forEach(function (p) { byId[p.id] = p; });
    // records joined to the current Pentajmikan names (the copy in PEMBINAAN is used if the row is gone)
    var recs = state.pb.rows.map(function (r) {
      var p = byId[r.id] || { id: r.id, nama: r.nama, murabbi: r.murabbi, sekolah: r.sekolah, form: r.form };
      return { p: p, r: r };
    });
    var mineRecs = recs.filter(function (x) { return isMine(x.p); });
    if (!state.scope) state.scope = state.me.names.length ? "saya" : "semua";

    root.appendChild(el("h1", "app-h1", "Pembinaan"));
    root.appendChild(el("p", "app-lead", cawName(caw) + " · KPI tarbiyah setiap mutarobbi"));

    var card = el("section", "borang-card lg-section al-card");
    var tools = el("div", "lg-tools al-tools");
    var search = el("input", "borang-input lg-search");
    search.type = "search"; search.placeholder = "Cari nama atau sekolah"; search.setAttribute("aria-label", "Cari mutarobbi");
    var addBtn = button("lg-add-btn", "+ Tambah", openPicker);
    var sr = el("div", "lg-search-row");
    sr.appendChild(search); sr.appendChild(addBtn);
    tools.appendChild(sr);
    var filters = el("div", "hm-filter pj-filter");
    tools.appendChild(filters);
    card.appendChild(tools);
    var list = el("div", "al-list");
    card.appendChild(list);
    root.appendChild(card);

    function drawFilters() {
      filters.textContent = "";
      [["saya", "Mutarobbi saya", mineRecs.length], ["semua", "Semua", recs.length]].forEach(function (f) {
        var b = button("hm-filter-chip" + (state.scope === f[0] ? " is-on" : ""), null, function () { state.scope = f[0]; drawFilters(); drawList(); });
        b.appendChild(el("span", null, f[1]));
        b.appendChild(el("span", "hm-filter-n", String(f[2])));
        filters.appendChild(b);
      });
    }
    function drawList() {
      list.textContent = "";
      var q = search.value.trim().toLowerCase();
      var base = state.scope === "saya" ? mineRecs : recs;
      var shown = base.filter(function (x) {
        return !q || [x.p.nama, x.p.sekolah, x.p.murabbi].join(" ").toLowerCase().indexOf(q) > -1;
      }).sort(function (a, b) { return a.p.nama.localeCompare(b.p.nama); });
      shown.forEach(function (x, n) {
        var b = button("lg-person lg-person-btn pb-person", null, function () { go(hashOf(caw, x.p.id)); });
        b.appendChild(el("span", "al-num", String(n + 1)));
        var left = el("span", "lg-person-left");
        left.appendChild(el("span", "lg-person-name", x.p.nama));
        left.appendChild(el("span", "lg-person-meta", [x.p.sekolah, x.p.form, state.scope === "semua" && x.p.murabbi ? "Murabbi: " + x.p.murabbi : ""].filter(Boolean).join(" · ")));
        var li = levelIndex(x.r.level), cur = Math.min(Math.max(li, 0), 3);
        var bar = el("span", "pb-mini");
        var fill = el("span", "pb-mini-fill");
        fill.style.width = Math.min(100, Math.round(x.r.scores[cur] / (state.pb.pass[cur] + 1) * 100)) + "%";
        bar.appendChild(fill);
        left.appendChild(bar);
        b.appendChild(left);
        b.appendChild(levelBadge(x.r.level));
        b.appendChild(el("span", "lg-person-go", "›"));
        list.appendChild(b);
      });
      if (!shown.length) {
        var empty = el("div", "lg-empty pj-empty-cta");
        empty.appendChild(el("p", null, q ? "Tiada mutarobbi sepadan." :
          state.scope === "saya" ? "Belum ada mutarobbi anda dalam Pembinaan. Tekan + Tambah untuk pilih daripada senarai Pentajmikan." :
          "Belum ada mutarobbi dalam Pembinaan " + cawName(caw) + "."));
        list.appendChild(empty);
      }
    }
    search.addEventListener("input", drawList);
    drawFilters();
    drawList();
  }

  // "+ Tambah": the member's own mutarobbi in Pentajmikan who are not in Pembinaan yet
  function openPicker() {
    var caw = state.cawangan;
    var have = {};
    state.pb.rows.forEach(function (r) { have[r.id] = true; });
    var all = people().filter(function (p) { return !have[p.id]; });
    var mine = all.filter(isMine);
    var showAll = !state.me.names.length;
    var body = el("div", "pb-pick");
    var note = el("p", "pb-pick-note");
    var search = el("input", "borang-input lg-search");
    search.type = "search"; search.placeholder = "Cari nama"; search.setAttribute("aria-label", "Cari nama");
    var list = el("div", "pb-pick-list");
    body.appendChild(note); body.appendChild(search); body.appendChild(list);
    var modal;
    function fill() {
      list.textContent = "";
      var base = showAll ? all : mine;
      note.textContent = showAll
        ? (state.me.names.length ? "Semua mutarobbi " + cawName(caw) + " dalam Pentajmikan." : "Nama anda belum diisi dalam Profil, jadi semua mutarobbi " + cawName(caw) + " ditunjukkan.")
        : "Mutarobbi anda dalam Pentajmikan (Nama murabbi = nama anda).";
      var q = search.value.trim().toLowerCase();
      var shown = base.filter(function (p) { return !q || (p.nama + " " + p.sekolah).toLowerCase().indexOf(q) > -1; })
        .sort(function (a, b) { return a.nama.localeCompare(b.nama); });
      shown.forEach(function (p) {
        var r = button("app-row pb-pick-row", null, function () { modal.close(); go(hashOf(caw, p.id)); });
        var txt = el("span", "app-row-text");
        txt.appendChild(el("span", "app-row-title", p.nama));
        txt.appendChild(el("span", "app-row-sub", [p.sekolah, p.form, showAll && p.murabbi ? "Murabbi: " + p.murabbi : ""].filter(Boolean).join(" · ")));
        r.appendChild(txt);
        var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch);
        list.appendChild(r);
      });
      if (!shown.length) {
        var none = el("div", "lg-empty pj-empty-cta");
        none.appendChild(el("p", null, q ? "Tiada nama sepadan." : base === mine && all.length
          ? "Semua mutarobbi anda sudah ada dalam Pembinaan."
          : "Tiada mutarobbi untuk ditambah. Tambah mutarobbi di Pentajmikan dahulu."));
        var toPj = el("a", "lg-add-btn", "Buka Pentajmikan");
        toPj.href = "/pentajmikan#/" + encodeURIComponent(caw);
        none.appendChild(toPj);
        list.appendChild(none);
      }
      if (!showAll && all.length > mine.length) {
        list.appendChild(button("link-btn pb-pick-all", "Tunjuk semua mutarobbi " + cawName(caw), function () { showAll = true; fill(); }));
      }
    }
    search.addEventListener("input", fill);
    modal = window.YoshModal.open({ title: "Tambah ke Pembinaan", subtitle: "Pilih mutarobbi daripada Pentajmikan", body: body });
    fill();
  }

  // ---------- Step 3: the KPI of one mutarobbi ----------

  function showKpi() {
    var caw = state.cawangan, id = state.id;
    var p = people().filter(function (x) { return x.id === id; })[0];
    var rec = recordOf(id);
    if (!p && rec) p = { id: id, nama: rec.nama, murabbi: rec.murabbi, sekolah: rec.sekolah, form: rec.form };
    shell("KPI Pembinaan", hashOf(caw));
    root.textContent = "";
    if (!p) {
      var box = message("Mutarobbi tidak dijumpai", "Mungkin sudah dipadam dalam Pentajmikan. Kembali ke senarai.", "warn");
      box.appendChild(button("link-btn", "Kembali", function () { go(hashOf(caw)); }));
      return;
    }
    if (!state.work || state.work.id !== id) {
      state.work = { id: id, at: rec ? rec.at : "", picks: state.pb.kpi.map(function (k, i) { return rec ? rec.picks[i].slice() : []; }) };
    }
    var w = state.work;

    // Header: who, school · form · murabbi, level
    var hero = el("section", "pj-hero pb-hero");
    hero.appendChild(el("div", "pj-avatar", initials(p.nama)));
    var ht = el("div", "pj-hero-text");
    ht.appendChild(el("h1", "pj-hero-name", p.nama));
    var badgeHost = el("span", "pb-hero-level");
    ht.appendChild(badgeHost);
    var meta = el("div", "pj-hero-meta");
    [["sekolah", p.sekolah], ["alumni", p.form], ["cikgu", p.murabbi && "Murabbi: " + p.murabbi]].forEach(function (m) {
      if (!m[1]) return;
      var chip = el("span", "pj-hero-chip");
      var ic = el("span", "pj-ic"); ic.appendChild(icon(m[0])); chip.appendChild(ic);
      chip.appendChild(document.createTextNode(m[1]));
      meta.appendChild(chip);
    });
    ht.appendChild(meta);
    hero.appendChild(ht);
    root.appendChild(hero);

    // Progress of the 4 levels
    var prog = el("section", "pb-levels");
    prog.setAttribute("aria-label", "Markah setiap level");
    root.appendChild(prog);

    // The 4 levels, each folded; the level being worked on is open
    var secs = [], counts = [];
    [1, 2, 3, 4].forEach(function (lv) {
      var det = el("details", "pj-sec pb-sec");
      var sum = el("summary", "pj-sec-head");
      sum.appendChild(el("span", "pb-sec-num", String(lv)));
      sum.appendChild(el("span", "pj-sec-title", "Level " + lv));
      var cnt = el("span", "pj-count");
      sum.appendChild(cnt);
      det.appendChild(sum);
      var body = el("div", "pj-sec-body pb-kpis");
      state.pb.kpi.forEach(function (k, i) {
        if (k.level !== lv) return;
        body.appendChild(kpiCard(k, i));
      });
      det.appendChild(body);
      root.appendChild(det);
      secs.push(det); counts.push(cnt);
    });

    var bar = el("div", "pb-savebar");
    bar.hidden = true;
    bar.appendChild(el("span", "pb-savebar-text", "Ada tanda belum disimpan"));
    bar.appendChild(button("link-btn pb-undo", "Batal", function () {
      state.work = null; state.dirty = false; draw();
    }));
    var saveBtn = button("pb-save", "Simpan", save);
    bar.appendChild(saveBtn);
    root.appendChild(bar);

    var pjLink = el("a", "link-btn pb-pj-link", "Lihat profil Pentajmikan ›");
    pjLink.href = "/pentajmikan#/" + encodeURIComponent(caw) + "/s/_semua/" + encodeURIComponent(id);
    root.appendChild(pjLink);

    function kpiCard(k, i) {
      var box = el("div", "pb-kpi");
      var head = el("div", "pb-kpi-head");
      head.appendChild(el("p", "pb-kpi-title", k.title));
      var n = el("span", "pb-kpi-n");
      head.appendChild(n);
      box.appendChild(head);
      var opts = el("div", "pb-opts");
      opts.setAttribute("role", "group");
      opts.setAttribute("aria-label", k.title);
      var extra = w.picks[i].filter(function (a) { return k.options.indexOf(a) < 0; });
      function paintN() {
        var got = w.picks[i].filter(function (a) { return k.options.indexOf(a) > -1; }).length;
        n.textContent = got + "/" + k.options.length;
        box.classList.toggle("is-done", got === k.options.length);
        box.classList.toggle("is-some", got > 0 && got < k.options.length);
      }
      k.options.forEach(function (o) {
        var b = button("pb-opt", null, function () {
          var at = w.picks[i].indexOf(o);
          if (at > -1) w.picks[i].splice(at, 1); else w.picks[i].push(o);
          var on = at < 0;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-checked", on ? "true" : "false");
          paintN();
          changed();
        });
        b.setAttribute("role", "checkbox");
        var on = w.picks[i].indexOf(o) > -1;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
        b.appendChild(el("span", "pb-opt-box"));
        b.appendChild(el("span", "pb-opt-text", o));
        opts.appendChild(b);
      });
      // typed straight into the sheet: shown, kept, no points
      extra.forEach(function (o) { opts.appendChild(el("p", "pb-opt-extra", o)); });
      box.appendChild(opts);
      paintN();
      return box;
    }

    function paintTop(first) {
      var s = scoresOf(w.picks), lvl = levelOf(s), li = levelIndex(lvl);
      badgeHost.textContent = "";
      badgeHost.appendChild(levelBadge(lvl));
      prog.textContent = "";
      [0, 1, 2, 3].forEach(function (i) {
        var max = maxOf(i + 1), need = state.pb.pass[i] + 1, passed = s[i] >= need;
        var row = el("div", "pb-lv" + (passed ? " is-pass" : "") + (i === Math.min(Math.max(li, 0), 3) && !passed ? " is-now" : ""));
        var top = el("div", "pb-lv-top");
        top.appendChild(el("span", "pb-lv-name", "Level " + (i + 1)));
        top.appendChild(el("span", "pb-lv-score", s[i] + "/" + max + (passed ? " · lulus" : " · perlu " + need)));
        row.appendChild(top);
        var track = el("div", "pb-track");
        var fill = el("div", "pb-fill");
        fill.style.width = Math.round(s[i] / max * 100) + "%";
        var mark = el("span", "pb-mark");
        mark.style.left = Math.round(need / max * 100) + "%";
        mark.title = "Lulus: " + need + " markah";
        track.appendChild(fill); track.appendChild(mark);
        row.appendChild(track);
        prog.appendChild(row);
        counts[i].textContent = s[i] + "/" + max + (passed ? " · lulus" : "");
        if (first) secs[i].open = i === Math.min(Math.max(li, 0), 3);
      });
    }
    function changed() {
      var before = rec ? rec.picks : state.pb.kpi.map(function () { return []; });
      state.dirty = w.picks.some(function (pk, i) {
        var a = pk.slice().sort().join("\n"), b = before[i].slice().sort().join("\n");
        return a !== b;
      });
      bar.hidden = !state.dirty;
      paintTop(false);
    }
    function save() {
      saveBtn.disabled = true;
      toast("Menyimpan…");
      Api.post({ action: "savePembinaan", cawangan: caw, id: id, picks: w.picks, at: w.at })
        .then(function (d) {
          if (state.cawangan !== caw) return;
          state.pb = d;
          Api.memoPut({ action: "pembinaan", cawangan: caw }, d);
          state.dirty = false; state.work = null;
          toast("Pembinaan disimpan.", "ok");
          if (d.id && d.id !== id) {
            // the Pentajmikan row got an ID: read Pentajmikan again so the names match it
            state.pj = null;
            location.replace(hashOf(caw, d.id));
            return;
          }
          draw();
        })
        .catch(function (e) {
          saveBtn.disabled = false;
          if (e.kod) return fail(e);
          toast("Belum disimpan. " + YoshErr(e), "warn");
        });
    }
    paintTop(true);
    bar.hidden = !state.dirty;
  }

  if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
