// Utama (user portal home, app style), two views on one page:
//   ·  (no hash)   greeting with today's date, two big actions (Hantar program, Cari sekolah), the next 3
//                  programmes ("Program akan datang") with "Lihat semua", and the units as a list
//   ·  #program    every programme still to come, grouped by month, with a filter:
//                  Semua · Hari ini · Minggu ini · Bulan ini · Tahun ini
// Programmes come from the Program sheet (backend upcomingPrograms, GET action "upcoming"); the last copy is
// kept in this browser and shown at once. The units come from window.PORTAL_TABS (layout/appShell.js).
(function () {
  "use strict";

  // Old links like /#/TENGAH/SAS pointed at the legality form when it lived at the root.
  if (/^#\//.test(location.hash)) { location.replace("/legality/database" + location.hash); return; }

  var root = document.getElementById("homeRoot");
  if (!root) return;
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  var SHOW_ON_HOME = 3;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function link(cls, href) { var a = el("a", cls); a.href = href; return a; }

  // ---------- Formatting ----------
  // "PROGRAM KEPIMPINAN pelajar" → "Program kepimpinan pelajar"
  function sentence(s) {
    s = String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  // "NEGERI SEMBILAN" → "Negeri Sembilan"
  function titleCase(s) { return sentence(s).replace(/(^|\s)(\S)/g, function (m, a, c) { return a + c.toUpperCase(); }); }
  var BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
  var BULAN_PENUH = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
  var HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
  function dateOf(ymd) { var p = String(ymd).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function ymdOf(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dayText(a, b) {
    var x = dateOf(a), y = dateOf(b || a);
    if (!b || a === b) return HARI[x.getDay()] + ", " + x.getDate() + " " + BULAN[x.getMonth()] + " " + x.getFullYear();
    if (x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth()) return x.getDate() + "–" + y.getDate() + " " + BULAN[x.getMonth()] + " " + x.getFullYear();
    return x.getDate() + " " + BULAN[x.getMonth()] + " – " + y.getDate() + " " + BULAN[y.getMonth()] + " " + y.getFullYear();
  }
  function startOfToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function whenTag(p) {
    var now = startOfToday();
    var d = Math.round((dateOf(p.mula) - now) / 86400000);
    if (d < 0) return { text: "Sedang berjalan", hot: true };
    if (d === 0) return { text: "Hari ini", hot: true };
    if (d === 1) return { text: "Esok", hot: true };
    if (d < 7) return { text: "Dalam " + d + " hari", hot: false };
    return null;
  }
  function placeText(p) {
    return [String(p.sekolah || "").trim(), p.negeri ? titleCase(p.negeri) : ""].filter(String).join(", ");
  }

  // One programme card
  function card(p) {
    var x = dateOf(p.mula);
    var row = el("article", "hm-prog");
    var cal = el("div", "hm-prog-date");
    cal.appendChild(el("span", "hm-prog-day", String(x.getDate())));
    cal.appendChild(el("span", "hm-prog-mon", BULAN[x.getMonth()]));
    row.appendChild(cal);
    var body = el("div", "hm-prog-body");
    var top = el("div", "hm-prog-top");
    top.appendChild(el("h3", "hm-prog-name", sentence(p.nama)));
    var tag = whenTag(p);
    if (tag) top.appendChild(el("span", "hm-prog-tag" + (tag.hot ? " is-hot" : ""), tag.text));
    body.appendChild(top);
    var meta = el("dl", "hm-prog-meta");
    [["Tarikh", dayText(p.mula, p.tamat)], ["Masa", p.masa || "—"], ["Tempat", placeText(p) || "—"]].forEach(function (m) {
      var line = el("div", "hm-prog-line");
      line.appendChild(el("dt", null, m[0]));
      line.appendChild(el("dd", null, m[1]));
      meta.appendChild(line);
    });
    body.appendChild(meta);
    var foot = el("div", "hm-prog-foot");
    if (p.jenis) foot.appendChild(el("span", "hm-prog-chip", p.jenis));
    if (p.cawangan) foot.appendChild(el("span", "hm-prog-chip", p.cawangan));
    if (foot.children.length) body.appendChild(foot);
    row.appendChild(body);
    return row;
  }

  // ---------- Data ----------
  var MEMO = "legality:memo:upcoming";
  var data = null, loadFailed = false;
  try { data = JSON.parse(localStorage.getItem(MEMO) || "null"); } catch (e) {}
  function programs() { return (data && data.programs) || []; }
  function loadData() {
    var Api = window.LegalityApi;
    if (!Api || !Api.configured) return;
    Api.get({ action: "upcoming" }).then(function (d) {
      data = d; loadFailed = false;
      try { localStorage.setItem(MEMO, JSON.stringify(d)); } catch (e) {}
      draw();
    }).catch(function () { loadFailed = true; draw(); });
  }

  // Number of schools in every cawangan (light "schoolList" calls, kept in this browser), for Ringkasan aktiviti
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var STATS = "hm:schools";
  var schools = null;
  try { schools = JSON.parse(localStorage.getItem(STATS) || "null"); } catch (e) {}
  function loadSchools() {
    var Api = window.LegalityApi;
    if (!Api || !Api.configured) return;
    Promise.all(CAWANGAN.map(function (c) {
      return Api.get({ action: "schoolList", cawangan: c }).then(function (d) { return (d.schools || []).length; }).catch(function () { return null; });
    })).then(function (n) {
      if (n.every(function (x) { return x == null; })) return;
      schools = {};
      CAWANGAN.forEach(function (c, i) { if (n[i] != null) schools[c] = n[i]; });
      try { localStorage.setItem(STATS, JSON.stringify(schools)); } catch (e) {}
      if (location.hash !== "#program") draw();
    });
  }
  function me() { try { return JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) { return {}; } }

  // The member's own work (GET home, from their Profil): Sekolah saya, Tugas minggu ini, Mutarobbi saya.
  // Shown from this session's copy at once, refreshed quietly. Only for Google sign-in (an email to look up).
  var mine = null, mineFailed = false;
  function loadMine() {
    var Api = window.LegalityApi, u = me();
    if (!Api || !Api.configured || !Api.fresh || !u.email) return;
    Api.fresh({ action: "home", email: u.email }, function (d) {
      mine = d; mineFailed = false;
      if (location.hash !== "#program") draw();
    }).catch(function () { mineFailed = true; if (!mine && location.hash !== "#program") draw(); });
  }
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };
  var TODO_ICON = { semasa: "panduan", mingguan: "minggu", planning: "rancangan", peluang: "pin", pic: "profil" };
  function schoolHref(s, part) {
    return "/legality/database#/" + encodeURIComponent(s.cawangan) + "/" + encodeURIComponent(s.sekolah) + (part ? "/" + encodeURIComponent(part) : "");
  }
  function sectionHead(title, moreText, moreHref) {
    var h = el("div", "hm-board-head");
    h.appendChild(el("h2", "hm-board-title", title));
    if (moreText) { var a = link("hm-board-more", moreHref); a.textContent = moreText; h.appendChild(a); }
    return h;
  }
  function drawMine() {
    var u = me();
    if (!u.email) return;   // code login: no profile to go by
    if (!mine) {
      if (mineFailed) return;
      var wait = el("section", "hm-mine");
      wait.appendChild(sectionHead("Sekolah saya"));
      wait.appendChild(el("p", "hm-board-empty", "Memuatkan…"));
      root.appendChild(wait);
      return;
    }
    // 1. Sekolah saya
    var sec = el("section", "hm-mine");
    sec.appendChild(sectionHead("Sekolah saya", mine.schools.length ? "Profil →" : "", "/profil"));
    if (!mine.schools.length) {
      var cta = link("hm-mine-cta", "/profil");
      var ic0 = el("span", "hm-mine-cta-ic"); ic0.appendChild(icon("sekolah")); cta.appendChild(ic0);
      var ct = el("span", "hm-mine-cta-text");
      ct.appendChild(el("span", "hm-mine-cta-title", "Belum ada sekolah yang diamanahkan"));
      ct.appendChild(el("span", "hm-mine-cta-sub", "Isi di Profil → Sekolah yang diamanahkan (Murabbi Sekolah / PR Officer)."));
      cta.appendChild(ct);
      cta.appendChild(icon("chevron"));
      sec.appendChild(cta);
      root.appendChild(sec);
      return;
    }
    var list = el("div", "hm-mine-list");
    mine.schools.forEach(function (s) {
      var a = link("hm-school", schoolHref(s));
      a.appendChild(el("span", "hm-school-mark", String(s.sekolah || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase()));
      var t = el("span", "hm-school-text");
      t.appendChild(el("span", "hm-school-name", s.sekolah));
      t.appendChild(el("span", "hm-school-sub", [s.penuh, CAW_NAME[s.cawangan] || s.cawangan].filter(Boolean).join(" · ")));
      var tags = el("span", "hm-school-tags");
      tags.appendChild(el("span", "hm-chip is-role", s.tugas === "Murabbi Sekolah" ? "Murabbi" + (s.peranan ? " · " + s.peranan : "") : s.tugas || "—"));
      if (s.fasa != null) tags.appendChild(el("span", "hm-chip", "Fasa " + s.fasa + "/" + s.fasaMax));
      if (s.status) tags.appendChild(el("span", "hm-chip" + (/^Legal/.test(s.status) ? " is-ok" : " is-no"), s.status));
      t.appendChild(tags);
      a.appendChild(t);
      var n = (s.todo || []).length;
      if (n) a.appendChild(el("span", "hm-school-n", String(n)));
      a.appendChild(icon("chevron"));
      list.appendChild(a);
    });
    sec.appendChild(list);
    root.appendChild(sec);

    // 2. Tugas minggu ini (PR Officer schools)
    var prs = mine.schools.filter(function (s) { return s.tugas === "PR Officer" && !s.error; });
    if (prs.length) {
      var tasks = [];
      prs.forEach(function (s) { (s.todo || []).forEach(function (t) { tasks.push({ s: s, t: t }); }); });
      var ts = el("section", "hm-mine");
      ts.appendChild(sectionHead("Tugas minggu ini"));
      if (!tasks.length) ts.appendChild(el("p", "hm-mine-done", "✓ Semua tugas PR Officer anda selesai."));
      var tl = el("div", "hm-task-list");
      var MAX = 6;
      tasks.slice(0, MAX).forEach(function (x) {
        var a = link("hm-task", schoolHref(x.s, x.t.key));
        var ic = el("span", "hm-task-ic"); ic.appendChild(icon(TODO_ICON[x.t.key] || "panduan")); a.appendChild(ic);
        var tt = el("span", "hm-task-text");
        tt.appendChild(el("span", "hm-task-school", x.s.sekolah));
        tt.appendChild(el("span", "hm-task-main", x.t.text));
        a.appendChild(tt);
        a.appendChild(icon("chevron"));
        tl.appendChild(a);
      });
      ts.appendChild(tl);
      if (tasks.length > MAX) ts.appendChild(el("p", "hm-task-more", "+" + (tasks.length - MAX) + " lagi dalam halaman sekolah masing-masing"));
      root.appendChild(ts);
    }

    // 3. Mutarobbi saya (Murabbi Sekolah)
    var mt = mine.mutarobbi;
    var firstM = mine.schools.filter(function (s) { return s.tugas === "Murabbi Sekolah"; })[0];
    if (mt && firstM) {
      var ms = el("section", "hm-mine");
      ms.appendChild(sectionHead("Mutarobbi saya", "Pentajmikan →", "/pentajmikan#/" + encodeURIComponent(firstM.cawangan)));
      var box = el("div", "hm-mt");
      var top = el("div", "hm-mt-top");
      var num = el("div", "hm-mt-num");
      num.appendChild(el("span", "hm-mt-n", String(mt.total)));
      num.appendChild(el("span", "hm-mt-label", "mutarobbi"));
      top.appendChild(num);
      var chips = el("div", "hm-mt-chips");
      Object.keys(mt.endUp).sort(function (a, b) { return mt.endUp[b] - mt.endUp[a]; }).forEach(function (k) {
        chips.appendChild(el("span", "hm-chip" + (k === "Aktif" ? " is-ok" : ""), k + " · " + mt.endUp[k]));
      });
      top.appendChild(chips);
      box.appendChild(top);
      var bs = Object.keys(mt.bySchool);
      if (bs.length) {
        var sl = el("div", "hm-mt-schools");
        bs.sort(function (a, b) { return mt.bySchool[b] - mt.bySchool[a]; }).forEach(function (k) {
          var row = el("div", "hm-mt-school");
          row.appendChild(el("span", null, k));
          row.appendChild(el("strong", null, String(mt.bySchool[k])));
          sl.appendChild(row);
        });
        box.appendChild(sl);
      }
      var notes = [];
      if (!mt.total) notes.push("Belum ada mutarobbi dengan nama anda sebagai murabbi.");
      if (mt.noPhone) notes.push(mt.noPhone + " mutarobbi belum ada nombor telefon.");
      if (mt.noTouch) notes.push(mt.noTouch + " mutarobbi belum ada Personal touch.");
      notes.forEach(function (n) { box.appendChild(el("p", "hm-mt-note", n)); });
      var add = link("hm-mt-add", "/pentajmikan#/" + encodeURIComponent(firstM.cawangan) + "/s/" + encodeURIComponent(firstM.sekolah));
      add.textContent = "+ Tambah mutarobbi · " + firstM.sekolah;
      box.appendChild(add);
      ms.appendChild(box);
      root.appendChild(ms);
    }
  }

  // ---------- View 1: Utama ----------
  function drawHome() {
    if (window.YoshShell) window.YoshShell.setTitle(null);
    root.textContent = "";
    var u = me();
    var first = String(u.name || "").trim().split(/\s+/)[0] || "";
    var head = el("header", "hm-head");
    var htxt = el("div", "hm-head-text");
    htxt.appendChild(el("h1", "hm-hello", "Assalamualaikum" + (first ? ", " + first : "") + " 👋"));
    htxt.appendChild(el("p", "hm-sub", "Teruskan usaha, dakwah kita bersama."));
    head.appendChild(htxt);
    var av = link("hm-avatar", "/profil");
    av.setAttribute("aria-label", "Profil saya");
    var nm = String(u.name || u.email || "").replace(/@.*/, "").replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (u.picture) { var im = el("img"); im.src = u.picture; im.alt = ""; im.referrerPolicy = "no-referrer"; av.appendChild(im); }
    else av.textContent = nm.length ? (nm[0].charAt(0) + (nm.length > 1 ? nm[nm.length - 1].charAt(0) : "")).toUpperCase() : "";
    if (!av.textContent && !u.picture) av.appendChild(icon("profil"));
    head.appendChild(av);
    root.appendChild(head);

    // Banner
    var hero = el("section", "hm-hero");
    hero.appendChild(el("span", "hm-hero-tag", "Yosh Junior"));
    hero.appendChild(el("p", "hm-hero-title", "Bersama Membina Generasi"));
    hero.appendChild(el("p", "hm-hero-date", new Date().toLocaleDateString("ms-MY", { weekday: "long", day: "numeric", month: "long", year: "numeric" })));
    root.appendChild(hero);

    var actions = el("div", "hm-actions");
    [
      { label: "Hantar", hint: "Program", href: "/legality/program", icon: "hantar", main: true },
      { label: "Cari", hint: "Sekolah", href: "/legality/database#/cari", icon: "cari" }
    ].forEach(function (q) {
      var a = link("hm-action" + (q.main ? " is-main" : ""), q.href);
      var ic = el("span", "hm-action-icon");
      ic.appendChild(icon(q.icon));
      a.appendChild(ic);
      var t = el("span", "hm-action-text");
      t.appendChild(el("span", "hm-action-label", q.label));
      var hint = el("span", "hm-action-hint", q.hint + " ");
      hint.appendChild(document.createTextNode("→"));
      t.appendChild(hint);
      a.appendChild(t);
      actions.appendChild(a);
    });
    root.appendChild(actions);

    // Sekolah saya · Tugas minggu ini · Mutarobbi saya (from the member's Profil)
    drawMine();

    // Ringkasan aktiviti
    var all = programs();
    var week = all.filter(function (p) { return inPeriod(p, "minggu"); }).length;
    var nSchools = schools ? Object.keys(schools).reduce(function (t, c) { return t + schools[c]; }, 0) : null;
    var sum = el("section", "hm-stats");
    var sh = el("div", "hm-board-head");
    sh.appendChild(el("h2", "hm-board-title", "Ringkasan aktiviti"));
    var more = link("hm-board-more", "/legality/database");
    more.textContent = "Lihat semua →";
    sh.appendChild(more);
    sum.appendChild(sh);
    var grid = el("div", "hm-stats-grid");
    [
      { n: nSchools == null ? "…" : String(nSchools), label: "Sekolah", icon: "sekolah", href: "/legality/database" },
      { n: data ? String(all.length) : "…", label: "Program", icon: "minggu", href: "#program" },
      { n: data ? String(week) : "…", label: "Minggu ini", icon: "rancangan", href: "#program" },
      { n: String(CAWANGAN.length), label: "Cawangan", icon: "cikgu", href: "/legality/database" }
    ].forEach(function (s) {
      var a = link("hm-stat", s.href);
      var ic = el("span", "hm-stat-icon"); ic.appendChild(icon(s.icon)); a.appendChild(ic);
      a.appendChild(el("span", "hm-stat-n", s.n));
      a.appendChild(el("span", "hm-stat-label", s.label));
      grid.appendChild(a);
    });
    sum.appendChild(grid);
    root.appendChild(sum);

    // Program akan datang: the next 3, then "Lihat semua"
    var board = el("section", "hm-board");
    var bh = el("div", "hm-board-head");
    bh.appendChild(el("h2", "hm-board-title", "Program akan datang"));
    if (all.length > SHOW_ON_HOME) {
      var lm = link("hm-board-more", "#program");
      lm.textContent = "Lihat semua →";
      bh.appendChild(lm);
    } else if (all.length) bh.appendChild(el("span", "hm-board-count", all.length + " program"));
    board.appendChild(bh);
    var list = el("div", "hm-board-list");
    if (!data) list.appendChild(el("p", "hm-board-empty", loadFailed ? "Tidak dapat memuatkan program. Cuba muat semula halaman." : "Memuatkan…"));
    else if (!all.length) list.appendChild(el("p", "hm-board-empty", "Tiada program akan datang buat masa ini."));
    all.slice(0, SHOW_ON_HOME).forEach(function (p) { list.appendChild(card(p)); });
    board.appendChild(list);
    if (all.length > SHOW_ON_HOME) {
      var full = link("hm-board-all", "#program");
      full.appendChild(el("span", null, "Lihat semua program (" + all.length + ")"));
      full.appendChild(icon("chevron"));
      board.appendChild(full);
    }
    root.appendChild(board);

    // Units (Legality, Alumni, Pentajmikan, Pembinaan) as compact tiles
    root.appendChild(el("p", "app-label", "Unit"));
    var units = el("div", "hm-units");
    var ICONS = { legality: "sekolah", alumni: "alumni", pentajmikan: "cikgu", pembinaan: "panduan" };
    (window.PORTAL_TABS || []).filter(function (t) { return !t.home; }).forEach(function (t) {
      var ready = t.status === "Aktif";
      var a = link("hm-unit" + (ready ? "" : " is-soon"), t.href);
      var ic = el("span", "hm-unit-icon"); ic.appendChild(icon(ICONS[t.id] || "panduan")); a.appendChild(ic);
      a.appendChild(el("span", "hm-unit-title", t.label));
      a.appendChild(el("span", "hm-unit-sub", ready ? "Aktif" : "Akan datang"));
      units.appendChild(a);
    });
    root.appendChild(units);
  }

  // ---------- View 2: every programme, with a period filter ----------
  // A programme is in a period when its days (mula–tamat) overlap the period.
  var FILTERS = [
    { id: "semua", label: "Semua" },
    { id: "hari", label: "Hari ini" },
    { id: "minggu", label: "Minggu ini" },
    { id: "bulan", label: "Bulan ini" },
    { id: "tahun", label: "Tahun ini" }
  ];
  var filter = "semua";
  try { filter = sessionStorage.getItem("hm:filter") || "semua"; } catch (e) {}
  function period(id) {
    var t = startOfToday(), a = new Date(t), b = new Date(t);
    if (id === "minggu") { var dow = (t.getDay() + 6) % 7; a.setDate(t.getDate() - dow); b = new Date(a); b.setDate(a.getDate() + 6); }   // Isnin–Ahad
    else if (id === "bulan") { a = new Date(t.getFullYear(), t.getMonth(), 1); b = new Date(t.getFullYear(), t.getMonth() + 1, 0); }
    else if (id === "tahun") { a = new Date(t.getFullYear(), 0, 1); b = new Date(t.getFullYear(), 11, 31); }
    else if (id === "semua") return null;
    return [ymdOf(a), ymdOf(b)];
  }
  function inPeriod(p, id) {
    var r = period(id);
    return !r || (p.mula <= r[1] && (p.tamat || p.mula) >= r[0]);
  }
  function drawAll() {
    if (window.YoshShell) window.YoshShell.setTitle("Program akan datang", function () { location.hash = ""; });
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Program akan datang"));
    var all = programs();
    var lead = el("p", "app-lead");
    root.appendChild(lead);

    var chips = el("div", "hm-filter");
    chips.setAttribute("role", "tablist");
    chips.setAttribute("aria-label", "Tapis ikut tempoh");
    FILTERS.forEach(function (f) {
      var n = all.filter(function (p) { return inPeriod(p, f.id); }).length;
      var b = el("button", "hm-filter-chip" + (f.id === filter ? " is-on" : ""));
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", f.id === filter ? "true" : "false");
      b.appendChild(document.createTextNode(f.label));
      b.appendChild(el("span", "hm-filter-n", String(n)));
      b.addEventListener("click", function () {
        filter = f.id;
        try { sessionStorage.setItem("hm:filter", filter); } catch (e) {}
        drawAll();
      });
      chips.appendChild(b);
    });
    root.appendChild(chips);

    var shown = all.filter(function (p) { return inPeriod(p, filter); });
    var r = period(filter);
    lead.textContent = shown.length + " program" + (r ? " · " + (r[0] === r[1] ? dayText(r[0]) : dayText(r[0], r[1])) : "");

    if (!data) { root.appendChild(el("p", "hm-board-empty", loadFailed ? "Tidak dapat memuatkan program. Cuba muat semula halaman." : "Memuatkan…")); return; }
    if (!shown.length) { root.appendChild(el("p", "hm-board-empty", "Tiada program untuk tempoh ini.")); return; }
    // Grouped by the month the programme starts in
    var lastKey = "";
    var list = null;
    shown.forEach(function (p) {
      var x = dateOf(p.mula), key = x.getFullYear() + "-" + x.getMonth();
      if (key !== lastKey) {
        lastKey = key;
        root.appendChild(el("p", "app-label hm-month", BULAN_PENUH[x.getMonth()] + " " + x.getFullYear()));
        list = el("div", "hm-board-list");
        root.appendChild(list);
      }
      list.appendChild(card(p));
    });
  }

  function draw() {
    if (location.hash === "#program") drawAll(); else drawHome();
  }
  window.addEventListener("hashchange", function () { draw(); window.scrollTo(0, 0); });
  draw();
  // Muat awal: once per browser session, after Utama has its own data, quietly fetch what the member usually
  // opens next for their cawangan (the last one they used), one request at a time, so those pages open at once.
  // Each answer is kept the same way the page itself keeps it (Api.fresh copies; legality.js's school list).
  function prefetch() {
    var Api = window.LegalityApi;
    if (!Api || !Api.configured || !Api.fresh) return;
    try { if (sessionStorage.getItem("yosh:prefetched")) return; sessionStorage.setItem("yosh:prefetched", "1"); } catch (e) { return; }
    var caw = "";
    try { caw = localStorage.getItem("legality:cawangan") || ""; } catch (e) {}
    var jobs = [];
    if (caw) {
      jobs.push(function () {   // Sekolah tab: the school list, in the form pages/portal/legality.js keeps it
        return Api.get({ action: "schools", cawangan: caw }).then(function (d) {
          try { localStorage.setItem("legality:memo:schools:" + caw + ":", JSON.stringify(d)); } catch (e) {}
        });
      });
      jobs.push(function () { return Api.fresh({ action: "alumni", cawangan: caw }, function () {}); });
      jobs.push(function () { return Api.fresh({ action: "pentajmikan", cawangan: caw }, function () {}); });
    }
    var u = me();
    if (u.email) jobs.push(function () { return Api.fresh({ action: "profile", email: u.email }, function () {}); });
    var i = 0;
    (function next() {
      if (i >= jobs.length) return;
      var job = jobs[i++];
      job().catch(function () {}).then(function () { setTimeout(next, 300); });
    })();
  }
  function loadAll() { loadData(); loadMine(); loadSchools(); setTimeout(prefetch, 2500); }
  if (window.YoshGate) window.YoshGate.ready(loadAll); else loadAll();
})();
