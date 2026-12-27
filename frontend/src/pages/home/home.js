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
  var SHOW_ON_HOME = 2;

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
  // Borang Laporan Usaha Murabbi: which month is open (public action=config of the Murabbi script),
  // kept for this session so Utama does not ask every time.
  var borang = null;
  function loadBorang() {
    var api = String((window.YOSH_CONFIG || {}).murabbiApi || "").trim();
    if (!api) return;
    try { borang = JSON.parse(sessionStorage.getItem("hm:borang") || "null"); } catch (e) {}
    if (borang) return;
    fetch(api + (api.indexOf("?") < 0 ? "?" : "&") + "action=config")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.error) return;
        borang = { open: !!d.open, month: d.month || "", monthLabel: d.monthLabel || "" };
        try { sessionStorage.setItem("hm:borang", JSON.stringify(borang)); } catch (e) {}
        if (location.hash !== "#program") draw();
      })
      .catch(function () {});
  }
  // A card for members who are Murabbi Sekolah while the form is open; quieter once this browser has sent it.
  function drawBorang() {
    if (!me().email || !mine || !borang || !borang.open) return;
    var mS = (mine.schools || []).filter(function (s) { return s.tugas === "Murabbi Sekolah"; })[0];
    if (!mS) return;
    var sent = false;
    try { sent = !!localStorage.getItem("borangMurabbi:sent:" + borang.month); } catch (e) {}
    var a = link("hm-send hm-borang" + (sent ? " is-done" : ""), "/borang?cawangan=" + encodeURIComponent(mS.cawangan));
    var ic = el("span", "hm-send-ic"); ic.appendChild(icon(sent ? "simpan" : "panduan")); a.appendChild(ic);
    var t = el("span", "hm-send-text");
    t.appendChild(el("span", "hm-send-title", "Laporan Usaha Murabbi · " + borang.monthLabel));
    t.appendChild(el("span", "hm-send-sub", sent ? "Dah dihantar. Tekan untuk hantar semula jika perlu." : "Belum dihantar. Isi laporan bulan ini."));
    a.appendChild(t);
    a.appendChild(icon("chevron"));
    root.appendChild(a);
  }
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };
  var TODO_ICON = { semasa: "panduan", mingguan: "minggu", planning: "rancangan", peluang: "pin", pic: "pr" };
  // the server's task text, in the portal's current wording (the sheet's own section names stay as they are)
  function taskText(t) {
    return String(t || "").replace(/Planning Legality/g, "Perancangan Legality")
      .replace(/Peluang Lain Tahun Depan/g, "Peluang lain tahun depan").replace(/\bPIC\b(?! CRM)/g, "PR Officer");
  }
  function schoolHref(s, part) {
    return "/legality/database#/" + encodeURIComponent(s.cawangan) + "/" + encodeURIComponent(s.sekolah) + (part ? "/" + encodeURIComponent(part) : "");
  }
  function sectionHead(title, moreText, moreHref) {
    var h = el("div", "hm-board-head");
    h.appendChild(el("h2", "hm-board-title", title));
    if (moreText) { var a = link("hm-board-more", moreHref); a.textContent = moreText; h.appendChild(a); }
    return h;
  }
  var showAllTasks = false, mtOpen = false;
  var HARI_PENDEK = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"];
  // A school where the member is both PR Officer and Murabbi comes as two rows: here it is one, with both roles
  // (the PR row is kept, it has the to-dos), so it is not shown or counted twice.
  function schoolsOnce(list) {
    var out = [], at = {};
    list.forEach(function (s) {
      var k = s.cawangan + "|" + s.sekolah, i = at[k];
      if (i === undefined) { at[k] = out.length; out.push({ s: s, roles: [s] }); return; }
      out[i].roles.push(s);
      if (s.tugas === "PR Officer") out[i].s = s;
    });
    return out;
  }
  // Dashboard on Utama: Tugas · Hari progress · CRM · Mutarobbi, then this week's cikgu birthdays
  function drawDash() {
    if (!me().email || !mine || !mine.schools.length) return;
    var sch = mine.schools.filter(function (s) { return !s.error; });
    var prs = sch.filter(function (s) { return s.tugas === "PR Officer"; });
    var tasks = prs.reduce(function (t, s) { return t + (s.todo || []).length; }, 0);
    // the PR school that went longest without a Progress semasa (never written counts as the longest)
    // (a reply from an older server has no progressDays: the card then shows "–")
    var stale = prs.filter(function (s) { return typeof s.progressDays === "number"; }).sort(function (a, b) {
      var x = a.progressDays < 0 ? 1e9 : a.progressDays, y = b.progressDays < 0 ? 1e9 : b.progressDays;
      return y - x;
    })[0];
    var once = schoolsOnce(sch).map(function (x) { return x.s; });
    var crmP = once.reduce(function (t, s) { return t + ((s.crm && s.crm.people) || 0); }, 0);
    var crmA = once.reduce(function (t, s) { return t + ((s.crm && s.crm.aktif) || 0); }, 0);
    var mt = mine.mutarobbi;
    var firstM = sch.filter(function (s) { return s.tugas === "Murabbi Sekolah"; })[0];
    var cards = [
      { label: "Tugas", n: prs.length ? String(tasks) : "–", sub: prs.length ? (tasks ? "minggu ini" : "semua selesai") : "tiada sekolah PR",
        tone: prs.length ? (tasks ? "bad" : "ok") : "", icon: "simpan", href: "#hm-tasks" },
      { label: "Progress", n: !stale ? "–" : stale.progressDays < 0 ? "Belum" : String(stale.progressDays),
        sub: stale ? (stale.progressDays < 0 ? "ditulis · " : "hari lepas · ") + stale.sekolah : "tiada sekolah PR",
        tone: !stale ? "" : stale.progressDays < 0 || stale.progressDays >= 7 ? "bad" : "ok", icon: "panduan",
        href: stale ? schoolHref(stale, "semasa") : "/legality/database" },
      { label: "CRM", n: String(crmP), sub: crmA + " aktif", tone: "", icon: "cikgu",
        href: sch.length === 1 ? schoolHref(sch[0], "crm") : "#hm-schools" },
      { label: "Mutarobbi", n: !mt ? "–" : mt.total ? String(mt.total) : "Belum ada",
        sub: !mt ? "bukan murabbi" : mt.total ? "Aktif " + (mt.endUp.Aktif || 0) : "Tambah →", tone: "", icon: "mutarobbi",
        href: firstM ? "/pentajmikan#/" + encodeURIComponent(firstM.cawangan) + "/s/" + encodeURIComponent(firstM.sekolah) : "/pentajmikan" }
    ];
    var grid = el("section", "hm-dash");
    grid.setAttribute("aria-label", "Ringkasan saya");
    cards.forEach(function (c) {
      var a = link("hm-kpi" + (c.tone ? " is-" + c.tone : ""), c.href);
      if (c.href.charAt(0) === "#") {   // a part of this page: scroll to it (a hash change would redraw Utama)
        a.addEventListener("click", function (e) {
          var t = document.getElementById(c.href.slice(1));
          if (!t) return;
          e.preventDefault();
          t.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      var top = el("span", "hm-kpi-top");
      top.appendChild(el("span", "hm-kpi-label", c.label));
      var ic = el("span", "hm-kpi-ic"); ic.appendChild(icon(c.icon)); top.appendChild(ic);
      a.appendChild(top);
      a.appendChild(el("span", "hm-kpi-n", c.n));
      a.appendChild(el("span", "hm-kpi-sub", c.sub));
      grid.appendChild(a);
    });
    root.appendChild(grid);

    // 🎂 cikgu in my schools' CRM with a birthday this week
    var bd = [];
    once.forEach(function (s) { (s.birthdays || []).forEach(function (b) { bd.push({ s: s, b: b }); }); });
    if (bd.length) {
      bd.sort(function (x, y) { return x.b.day - y.b.day; });
      var today = (new Date().getDay() + 6) % 7;
      var strip = el("section", "hm-bday");
      strip.appendChild(el("p", "hm-bday-title", "🎂 Hari jadi cikgu minggu ini"));
      bd.forEach(function (x) {
        var a = link("hm-bday-row" + (x.b.day === today ? " is-today" : ""), schoolHref(x.s, "crm"));
        a.appendChild(el("span", "hm-bday-day", x.b.day === today ? "Hari ini" : HARI_PENDEK[x.b.day]));
        var t = el("span", "hm-bday-text");
        t.appendChild(el("span", "hm-bday-name", x.b.nama));
        t.appendChild(el("span", "hm-bday-sub", [x.b.entiti, x.s.sekolah].filter(Boolean).join(" · ")));
        a.appendChild(t);
        a.appendChild(icon("chevron"));
        strip.appendChild(a);
      });
      root.appendChild(strip);
    }
  }
  // Order on Utama: Tugas minggu ini (what to do now) · Sekolah saya (cards to swipe) · Mutarobbi saya (one card)
  function drawMine() {
    var u = me();
    if (!u.email) return;   // code login: no profile to go by
    if (!mine) {
      if (!mineFailed) root.appendChild(el("p", "hm-board-empty hm-mine-wait", "Memuatkan tugas dan sekolah anda…"));
      return;
    }
    if (!mine.schools.length) {
      var cta = link("hm-mine-cta", "/profil");
      var ic0 = el("span", "hm-mine-cta-ic"); ic0.appendChild(icon("sekolah")); cta.appendChild(ic0);
      var ct = el("span", "hm-mine-cta-text");
      ct.appendChild(el("span", "hm-mine-cta-title", "Belum ada sekolah yang diamanahkan"));
      ct.appendChild(el("span", "hm-mine-cta-sub", "Isi di Profil → Sekolah yang diamanahkan (Murabbi Sekolah / PR Officer)."));
      cta.appendChild(ct);
      cta.appendChild(icon("chevron"));
      var wrap = el("section", "hm-mine");
      wrap.appendChild(cta);
      root.appendChild(wrap);
      return;
    }

    // 1. Tugas minggu ini (PR Officer schools): 3 first, the rest behind "Lihat semua"
    var prs = mine.schools.filter(function (s) { return s.tugas === "PR Officer" && !s.error; });
    if (prs.length) {
      var tasks = [];
      prs.forEach(function (s) { (s.todo || []).forEach(function (t) { tasks.push({ s: s, t: t }); }); });
      var ts = el("section", "hm-mine");
      ts.id = "hm-tasks";
      if (!tasks.length) {
        ts.appendChild(el("p", "hm-mine-done", "✓ Semua tugas PR Officer anda minggu ini selesai"));
      } else {
        var th = el("div", "hm-board-head");
        var tt = el("h2", "hm-board-title", "Tugas minggu ini ");
        tt.appendChild(el("span", "hm-task-count", String(tasks.length)));
        th.appendChild(tt);
        ts.appendChild(th);
        var tl = el("div", "hm-task-list");
        (showAllTasks ? tasks : tasks.slice(0, 3)).forEach(function (x) {
          var a = link("hm-task", schoolHref(x.s, x.t.key));
          var ic = el("span", "hm-task-ic"); ic.appendChild(icon(TODO_ICON[x.t.key] || "panduan")); a.appendChild(ic);
          var tx = el("span", "hm-task-text");
          tx.appendChild(el("span", "hm-task-school", x.s.sekolah));
          tx.appendChild(el("span", "hm-task-main", taskText(x.t.text)));
          a.appendChild(tx);
          a.appendChild(icon("chevron"));
          tl.appendChild(a);
        });
        ts.appendChild(tl);
        if (tasks.length > 3) {
          var more = el("button", "hm-task-more", showAllTasks ? "Tunjuk 3 sahaja" : "Lihat semua (" + tasks.length + ")");
          more.type = "button";
          more.addEventListener("click", function () { showAllTasks = !showAllTasks; draw(); });
          ts.appendChild(more);
        }
      }
      root.appendChild(ts);
    }

    // 2. Sekolah saya: cards that scroll sideways
    var sec = el("section", "hm-mine");
    sec.id = "hm-schools";
    sec.appendChild(sectionHead("Sekolah saya", "Semua →", "/legality/database"));
    var row = el("div", "hm-school-row");
    schoolsOnce(mine.schools).forEach(function (one) {
      var s = one.s;
      var a = link("hm-scard", schoolHref(s));
      var top = el("span", "hm-scard-top");
      top.appendChild(el("span", "hm-school-mark", String(s.sekolah || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase()));
      var n = (s.todo || []).length;
      if (n) top.appendChild(el("span", "hm-school-n", String(n)));
      a.appendChild(top);
      a.appendChild(el("span", "hm-school-name", s.sekolah));
      a.appendChild(el("span", "hm-school-sub", s.penuh || CAW_NAME[s.cawangan] || s.cawangan));
      var tags = el("span", "hm-school-tags");
      one.roles.forEach(function (x) {
        tags.appendChild(el("span", "hm-chip is-role", x.tugas === "Murabbi Sekolah" ? "Murabbi" + (x.peranan ? " · " + x.peranan : "") : x.tugas || "—"));
      });
      if (s.fasa != null) tags.appendChild(el("span", "hm-chip", "Fasa " + s.fasa + "/" + s.fasaMax));
      if (s.status) tags.appendChild(el("span", "hm-chip" + (/^Legal/.test(s.status) ? " is-ok" : " is-no"), s.status));
      a.appendChild(tags);
      row.appendChild(a);
    });
    sec.appendChild(row);
    root.appendChild(sec);

    // 3. Mutarobbi saya: one card; the breakdown opens on tap
    var mt = mine.mutarobbi;
    var firstM = mine.schools.filter(function (s) { return s.tugas === "Murabbi Sekolah"; })[0];
    if (mt && firstM) {
      var ms = el("section", "hm-mine");
      ms.appendChild(sectionHead("Mutarobbi saya", "Pentajmikan →", "/pentajmikan#/" + encodeURIComponent(firstM.cawangan)));
      var box = el("div", "hm-mt" + (mtOpen ? " is-open" : ""));
      if (!mt.total) {   // nothing to open: an invitation instead of an empty card that unfolds
        box.appendChild(el("p", "hm-mt-empty", "Belum ada mutarobbi dengan nama anda sebagai murabbi."));
        var add0 = link("hm-mt-add", "/pentajmikan#/" + encodeURIComponent(firstM.cawangan) + "/s/" + encodeURIComponent(firstM.sekolah));
        add0.textContent = "+ Tambah mutarobbi pertama · " + firstM.sekolah;
        box.appendChild(add0);
        ms.appendChild(box);
        root.appendChild(ms);
        return;
      }
      var top2 = el("button", "hm-mt-top");
      top2.type = "button";
      top2.setAttribute("aria-expanded", mtOpen ? "true" : "false");
      var num = el("span", "hm-mt-num");
      num.appendChild(el("span", "hm-mt-n", String(mt.total)));
      num.appendChild(el("span", "hm-mt-label", "mutarobbi"));
      top2.appendChild(num);
      var chips = el("span", "hm-mt-chips");
      Object.keys(mt.endUp).sort(function (a, b) { return mt.endUp[b] - mt.endUp[a]; }).forEach(function (k) {
        chips.appendChild(el("span", "hm-chip" + (k === "Aktif" ? " is-ok" : ""), k + " · " + mt.endUp[k]));
      });
      top2.appendChild(chips);
      var warn = (mt.noPhone ? 1 : 0) + (mt.noTouch ? 1 : 0);
      if (warn) top2.appendChild(el("span", "hm-mt-warn", "!"));
      top2.appendChild(el("span", "hm-mt-chev"));
      top2.addEventListener("click", function () { mtOpen = !mtOpen; draw(); });
      box.appendChild(top2);
      var more2 = el("div", "hm-mt-more");
      var bs = Object.keys(mt.bySchool);
      if (bs.length) {
        var sl = el("div", "hm-mt-schools");
        bs.sort(function (a, b) { return mt.bySchool[b] - mt.bySchool[a]; }).forEach(function (k) {
          var r = el("div", "hm-mt-school");
          r.appendChild(el("span", null, k));
          r.appendChild(el("strong", null, String(mt.bySchool[k])));
          sl.appendChild(r);
        });
        more2.appendChild(sl);
      }
      if (!mt.total) more2.appendChild(el("p", "hm-mt-note", "Belum ada mutarobbi dengan nama anda sebagai murabbi."));
      if (mt.noPhone) more2.appendChild(el("p", "hm-mt-note", mt.noPhone + " mutarobbi belum ada nombor telefon."));
      if (mt.noTouch) more2.appendChild(el("p", "hm-mt-note", mt.noTouch + " mutarobbi belum ada Personal touch."));
      box.appendChild(more2);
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
    htxt.appendChild(el("p", "hm-sub", new Date().toLocaleDateString("ms-MY", { weekday: "long", day: "numeric", month: "long", year: "numeric" })));
    head.appendChild(htxt);
    var av = link("hm-avatar", "/profil");
    av.setAttribute("aria-label", "Profil saya");
    var nm = String(u.name || u.email || "").replace(/@.*/, "").replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (u.picture) { var im = el("img"); im.src = u.picture; im.alt = ""; im.referrerPolicy = "no-referrer"; av.appendChild(im); }
    else av.textContent = nm.length ? (nm[0].charAt(0) + (nm.length > 1 ? nm[nm.length - 1].charAt(0) : "")).toUpperCase() : "";
    if (!av.textContent && !u.picture) av.appendChild(icon("profil"));
    head.appendChild(av);
    root.appendChild(head);

    // Search box (opens the school search; Hantar program is the yellow + in the bottom bar)
    var search = link("hm-search", "/legality/database#/cari");
    search.appendChild(icon("cari"));
    search.appendChild(el("span", null, "Cari sekolah"));
    root.appendChild(search);

    // Ringkasan saya: four numbers (Tugas · Hari progress · CRM · Mutarobbi)
    drawDash();
    drawBorang();

    // Tindakan pantas (what the old yellow + did, and more): each goes straight to the member's own school when
    // their Profil says which one; otherwise to the list to choose from.
    var sch = (mine && mine.schools) || [];
    var prS = sch.filter(function (s) { return s.tugas === "PR Officer"; })[0];
    var mS = sch.filter(function (s) { return s.tugas === "Murabbi Sekolah"; })[0];
    var lastCaw = "";
    try { lastCaw = localStorage.getItem("legality:cawangan") || ""; } catch (e) {}
    var quick = el("nav", "hm-quick");
    quick.setAttribute("aria-label", "Tindakan pantas");
    [
      { label: "Hantar program", icon: "hantar", href: "/legality/program" },
      { label: "Tambah mutarobbi", icon: "mutarobbi",
        href: mS ? "/pentajmikan#/" + encodeURIComponent(mS.cawangan) + "/s/" + encodeURIComponent(mS.sekolah) : "/pentajmikan" },
      // (Progress semasa is already the Hari progress card and the first task: CRM instead)
      { label: "Tambah CRM", icon: "cikgu",
        href: prS && sch.filter(function (s) { return s.tugas === "PR Officer"; }).length === 1 ? schoolHref(prS, "crm") : "/legality/database" },
      { label: "Tambah alumni", icon: "alumni",
        href: (prS || mS) ? "/alumni#/" + encodeURIComponent((prS || mS).cawangan) + "/tambah" : lastCaw ? "/alumni#/" + encodeURIComponent(lastCaw) + "/tambah" : "/alumni" }
    ].forEach(function (q) {
      var a = link("hm-quick-btn", q.href);
      var ic = el("span", "hm-quick-ic"); ic.appendChild(icon(q.icon)); a.appendChild(ic);
      a.appendChild(el("span", "hm-quick-label", q.label));
      quick.appendChild(a);
    });
    root.appendChild(quick);

    // Tugas minggu ini · Sekolah saya · Mutarobbi saya (from the member's Profil)
    drawMine();
    var all = programs();

    // Program akan datang: the next 2, then "Lihat semua". With none to come, the box is left out
    // (Hantar program is in Tindakan pantas); while loading or on an error it stays.
    if (data && !all.length) return;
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
    if (window.YoshShell) window.YoshShell.setTitle("Program");   // a tab of its own now: no back arrow
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Program akan datang"));
    // Send a new programme from here (it used to be the yellow + in the bar)
    var send = link("hm-send", "/legality/program");
    var si = el("span", "hm-send-ic"); si.appendChild(icon("hantar")); send.appendChild(si);
    var st = el("span", "hm-send-text");
    st.appendChild(el("span", "hm-send-title", "Hantar program"));
    st.appendChild(el("span", "hm-send-sub", "Isi borang program baru untuk sekolah anda"));
    send.appendChild(st);
    send.appendChild(icon("chevron"));
    root.appendChild(send);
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
    if (!shown.length) {
      // say why it is empty; when a period filter hides everything, offer to show all (Hantar program is the card above)
      var empty = el("div", "hm-board-empty");
      empty.appendChild(el("p", null, all.length ? "Tiada program untuk tempoh ini." : "Belum ada program akan datang."));
      if (all.length) {
        var seeAll = el("button", "lg-add-btn", "Lihat semua program");
        seeAll.type = "button";
        seeAll.addEventListener("click", function () {
          filter = "semua";
          try { sessionStorage.setItem("hm:filter", filter); } catch (e) {}
          drawAll();
        });
        empty.appendChild(seeAll);
      }
      root.appendChild(empty);
      return;
    }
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
  function loadAll() { loadData(); loadMine(); loadBorang(); setTimeout(prefetch, 2500); }
  if (window.YoshGate) window.YoshGate.ready(loadAll); else loadAll();
})();
