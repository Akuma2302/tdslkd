// Kalendar, Hari jadi and Direktori ahli (info.html), opened from Profil → Menu. Read only.
//   #/kalendar    programmes to come (GET upcoming) and the Planning Halaqah weeks of my schools (GET planning)
//   #/hari-jadi   birthdays of the cikgu in my schools' CRM, month by month (GET home: schools[].bdays)
//   #/direktori   who is PR Officer and Murabbi of each school (GET directory; names only)
(function () {
  "use strict";

  var root = document.getElementById("root"), Api = window.LegalityApi, cawName = window.YoshCaw;
  var icon = window.YOSH_ICON;
  var BULAN = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
  var HARI = ["Isn", "Sel", "Rab", "Kha", "Jum", "Sab", "Aha"];
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, text, onClick) {
    var b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function pad(n) { return ("0" + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function email() { try { return (JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}).email || ""; } catch (e) { return ""; } }
  function note(text) { return el("p", "in-empty", text); }
  function header(title, lead) {
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", title));
    root.appendChild(el("p", "app-lead", lead));
  }
  // one line of a list: a date box or icon, a title, a small line, and where it opens (if anywhere)
  function row(o) {
    var r = el(o.href ? "a" : "div", "app-row in-row");
    if (o.href) r.href = o.href;
    if (o.day) {
      var d = el("span", "in-day" + (o.tone ? " is-" + o.tone : ""));
      d.appendChild(el("b", null, o.day));
      d.appendChild(el("small", null, o.month));
      r.appendChild(d);
    }
    var t = el("span", "app-row-text");
    t.appendChild(el("span", "app-row-title", o.title));
    (o.subs || []).filter(Boolean).forEach(function (s) { t.appendChild(el("span", "app-row-sub", s)); });
    r.appendChild(t);
    if (o.tag) r.appendChild(el("span", "app-row-tag", o.tag));
    if (o.href) { var go = el("span", "app-row-go"); go.appendChild(icon("chevron")); r.appendChild(go); }
    return r;
  }
  // ‹ Disember 2026 ›
  function monthNav(label, step) {
    var n = el("div", "in-nav");
    var p = button("in-nav-btn", "‹", function () { step(-1); }), x = button("in-nav-btn", "›", function () { step(1); });
    p.setAttribute("aria-label", "Bulan sebelum"); x.setAttribute("aria-label", "Bulan seterusnya");
    n.appendChild(p); n.appendChild(el("h2", "in-nav-title", label)); n.appendChild(x);
    return n;
  }

  // ---------- data (each part arrives on its own; draw() is called after each) ----------
  var data = { programs: null, home: null, planning: {}, directory: null }, failed = {};
  function get(key, q, put) {
    Api.fresh(q, function (d) { failed[key] = false; put(d); draw(); })
      .catch(function (e) { if (e && e.kod && window.YoshGate) { window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula."); window.YoshGate.ready(start); return; }
        failed[key] = true; draw(); });
  }
  function loadHome(then) {
    if (!email()) { data.home = { schools: [] }; draw(); return; }
    get("home", { action: "home", email: email() }, function (d) { data.home = d; if (then) then(); });
  }
  function mySchools() {
    var seen = {};
    return ((data.home && data.home.schools) || []).filter(function (s) {
      var k = s.cawangan + "|" + s.sekolah;
      return seen[k] ? false : (seen[k] = true);
    });
  }

  // ---------- Kalendar ----------
  var now = new Date(), calMonth = new Date(now.getFullYear(), now.getMonth(), 1), calDay = "", show = { program: true, planning: true };
  function events() {
    var out = [];
    if (show.program) (data.programs || []).forEach(function (p) {
      out.push({ kind: "program", from: p.mula, to: p.tamat || p.mula, title: p.nama,
                 subs: [[p.sekolah, cawName(p.cawangan)].filter(Boolean).join(" · "), [p.jenis, p.masa].filter(Boolean).join(" · ")] });
    });
    if (show.planning) mySchools().forEach(function (s) {
      (data.planning[s.cawangan] || []).forEach(function (w) {
        if (w.sekolah !== s.sekolah || !w.tarikh) return;
        out.push({ kind: "planning", from: w.tarikh, to: w.tarikh, title: "Week " + w.week + (w.tema ? " · " + w.tema : ""),
                   subs: [s.sekolah, [w.pic && "PIC: " + w.pic, w.pengisi && "Pengisi: " + w.pengisi].filter(Boolean).join(" · ")],
                   href: "/planning#/" + encodeURIComponent(s.cawangan) + "/" + encodeURIComponent(s.sekolah) });
      });
    });
    return out.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
  }
  function drawKalendar() {
    header("Kalendar", "Program akan datang dan Planning Halaqah sekolah anda");
    var y = calMonth.getFullYear(), m = calMonth.getMonth(), all = events(), today = ymd(new Date());
    root.appendChild(monthNav(BULAN[m] + " " + y, function (n) { calMonth = new Date(y, m + n, 1); calDay = ""; draw(); }));

    var grid = el("div", "in-cal");
    HARI.forEach(function (h) { grid.appendChild(el("span", "in-cal-head", h)); });
    var first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
    for (var i = 0; i < first; i++) grid.appendChild(el("span"));
    var on = function (d) { return function (e) { return e.from <= d && e.to >= d; }; };
    for (var k = 1; k <= days; k++) (function (n) {
      var d = y + "-" + pad(m + 1) + "-" + pad(n), ev = all.filter(on(d));
      var b = button("in-cal-day" + (d === today ? " is-today" : "") + (d === calDay ? " is-on" : ""), null, function () { calDay = calDay === d ? "" : d; draw(); });
      b.appendChild(el("span", null, String(n)));
      var dots = el("span", "in-dots");
      ["program", "planning"].forEach(function (t) { if (ev.some(function (e) { return e.kind === t; })) dots.appendChild(el("i", "is-" + t)); });
      b.appendChild(dots);
      b.setAttribute("aria-label", n + " " + BULAN[m] + ", " + ev.length + " aktiviti");
      b.setAttribute("aria-pressed", d === calDay ? "true" : "false");
      grid.appendChild(b);
    })(k);
    root.appendChild(grid);

    // both the legend and what is shown
    var keys = el("div", "in-keys");
    [["program", "Program"], ["planning", "Planning Halaqah"]].forEach(function (t) {
      var b = button("in-key" + (show[t[0]] ? " is-on" : ""), null, function () { show[t[0]] = !show[t[0]]; draw(); });
      b.setAttribute("aria-pressed", show[t[0]] ? "true" : "false");
      b.appendChild(el("i", "is-" + t[0])); b.appendChild(document.createTextNode(t[1]));
      keys.appendChild(b);
    });
    root.appendChild(keys);

    var a = y + "-" + pad(m + 1) + "-01", z = y + "-" + pad(m + 1) + "-" + pad(days);
    var list = all.filter(calDay ? on(calDay) : function (e) { return e.from <= z && e.to >= a; });
    root.appendChild(el("h2", "in-title", calDay ? +calDay.slice(8) + " " + BULAN[m] : "Bulan ini · " + list.length + " aktiviti"));
    if (calDay === "" && (y !== now.getFullYear() || m !== now.getMonth())) root.lastChild.textContent = BULAN[m] + " · " + list.length + " aktiviti";
    var bad = failed.programs || failed.home || Object.keys(failed).some(function (k) { return /^planning/.test(k) && failed[k]; });
    var waiting = !bad && (!data.programs || !data.home || mySchools().some(function (s) { return !data.planning[s.cawangan]; }));
    if (bad) root.appendChild(note("Sebahagian kalendar tidak dapat dimuatkan. Cuba muat semula halaman."));
    if (list.length) {
      var box = el("div", "app-list");
      list.forEach(function (e) {
        var t = e.to !== e.from ? +e.from.slice(8) + " " + BULAN[+e.from.slice(5, 7) - 1] + " hingga " + +e.to.slice(8) + " " + BULAN[+e.to.slice(5, 7) - 1] : "";
        box.appendChild(row({ day: String(+e.from.slice(8)), month: BULAN[+e.from.slice(5, 7) - 1].slice(0, 3), tone: e.kind, title: e.title, subs: e.subs.concat(t), href: e.href }));
      });
      root.appendChild(box);
    } else if (waiting) root.appendChild(note("Memuatkan…"));
    else if (!bad) root.appendChild(note(calDay ? "Tiada aktiviti pada hari ini." : "Tiada aktiviti bulan ini."));
    root.appendChild(el("p", "in-hint", "Program yang sudah tamat tidak dipaparkan."));
  }

  // ---------- Hari jadi ----------
  var bMonth = now.getMonth();
  function drawHariJadi() {
    header("Hari jadi", "Cikgu dalam CRM sekolah anda");
    root.appendChild(monthNav(BULAN[bMonth], function (n) { bMonth = (bMonth + n + 12) % 12; draw(); }));
    if (!data.home) { root.appendChild(note(failed.home ? "Tidak dapat dimuatkan. Cuba muat semula halaman." : "Memuatkan…")); return; }
    var sch = mySchools();
    if (!sch.length) {
      root.appendChild(note("Tandakan sekolah anda di Profil dahulu, supaya hari jadi cikgunya keluar di sini."));
      var a = el("a", "link-btn", "Buka Profil"); a.href = "/profil"; root.appendChild(a);
      return;
    }
    var list = [], total = 0, bad = sch.filter(function (s) { return s.error; });
    sch.forEach(function (s) { (s.bdays || []).forEach(function (b) { total++; if (+b.md.slice(0, 2) === bMonth + 1) list.push({ s: s, b: b }); }); });
    list.sort(function (x, y) { return x.b.md < y.b.md ? -1 : x.b.md > y.b.md ? 1 : 0; });
    if (bad.length) root.appendChild(note("Tidak dapat membaca: " + bad.map(function (s) { return s.sekolah; }).join(", ") + "."));
    if (!list.length) root.appendChild(note(total ? "Tiada hari jadi pada bulan " + BULAN[bMonth] + "." : "Belum ada Tarikh Lahir cikgu dalam CRM sekolah anda."));
    else {
      var box = el("div", "app-list"), today = ymd(new Date()).slice(5);
      list.forEach(function (x) {
        box.appendChild(row({ day: String(+x.b.md.slice(3)), month: BULAN[bMonth].slice(0, 3), title: x.b.nama, subs: [[x.s.sekolah, x.b.entiti].filter(Boolean).join(" · ")],
          tag: x.b.md === today ? "Hari ini" : "", href: "/legality/database#/" + encodeURIComponent(x.s.cawangan) + "/" + encodeURIComponent(x.s.sekolah) + "/crm" }));
      });
      root.appendChild(box);
    }
    root.appendChild(el("p", "in-hint", "Diambil daripada Tarikh Lahir dalam CRM cikgu."));
  }

  // ---------- Direktori ahli ----------
  var q = "", caw = "";
  function drawDirektori() {
    header("Direktori ahli", "PR Officer dan Murabbi setiap sekolah");
    var bar = el("div", "in-find"), wrap = el("label", "app-search"), input = el("input");
    wrap.appendChild(icon("cari"));
    input.type = "search"; input.placeholder = "Cari nama atau sekolah"; input.autocomplete = "off"; input.value = q;
    input.setAttribute("aria-label", input.placeholder);
    wrap.appendChild(input); bar.appendChild(wrap);
    var sel = el("select", "pf-select");
    sel.setAttribute("aria-label", "Cawangan");
    sel.appendChild(new Option("Semua cawangan", ""));
    CAWANGAN.forEach(function (c) { sel.appendChild(new Option(cawName(c), c)); });
    sel.value = caw;
    bar.appendChild(sel);
    root.appendChild(bar);
    var out = el("div");
    root.appendChild(out);
    root.appendChild(el("p", "in-hint", "Senarai ini ikut apa yang setiap ahli tanda di Profil."));
    function paint() {
      out.textContent = "";
      if (!data.directory) { out.appendChild(note(failed.directory ? "Tidak dapat dimuatkan. Cuba muat semula halaman." : "Memuatkan…")); return; }
      var s = q.trim().toLowerCase();
      var list = data.directory.filter(function (x) {
        return (!caw || x.cawangan === caw) && (!s || [x.sekolah].concat(x.pr, x.murabbi).join("\n").toLowerCase().indexOf(s) > -1);
      });
      out.appendChild(el("p", "app-label", list.length + " sekolah"));
      if (!list.length) { out.appendChild(note(s || caw ? "Tiada padanan." : "Belum ada ahli yang menanda sekolah di Profil.")); return; }
      var box = el("div", "app-list");
      list.forEach(function (x) {
        box.appendChild(row({ title: x.sekolah, tag: cawName(x.cawangan), subs: ["PR Officer: " + (x.pr.join(", ") || "Belum ada"), "Murabbi: " + (x.murabbi.join(", ") || "Belum ada")] }));
      });
      out.appendChild(box);
    }
    input.addEventListener("input", function () { q = input.value; paint(); });
    sel.addEventListener("change", function () { caw = sel.value; paint(); });
    paint();
    drawDirektori.paint = paint;
  }

  // ---------- which one ----------
  var VIEWS = {
    kalendar: { title: "Kalendar", draw: drawKalendar, load: function () {
      get("programs", { action: "upcoming" }, function (d) { data.programs = d.programs || []; });
      loadHome(function () {
        var c = {};
        mySchools().forEach(function (s) { c[s.cawangan] = 1; });
        Object.keys(c).forEach(function (k) { get("planning" + k, { action: "planning", cawangan: k }, function (d) { data.planning[k] = d.rows || []; }); });
      });
    } },
    "hari-jadi": { title: "Hari jadi", draw: drawHariJadi, load: function () { loadHome(); } },
    direktori: { title: "Direktori ahli", draw: drawDirektori, load: function () {
      get("directory", { action: "directory" }, function (d) { data.directory = d.sekolah || []; });
    } }
  };
  function name() { var n = location.hash.replace(/^#\/?/, ""); return VIEWS[n] ? n : "kalendar"; }
  var drawn = "";
  function draw() {
    var n = name();
    if (n === "direktori" && drawn === n) { drawDirektori.paint(); return; }   // keeps what is being typed
    drawn = n;
    VIEWS[n].draw();
  }
  function start() {
    var v = VIEWS[name()];
    drawn = "";
    document.title = v.title + " — Portal Ahli Yosh Junior";
    if (window.YoshShell) window.YoshShell.setTitle(v.title, "/profil");
    window.scrollTo(0, 0);
    draw();
    v.load();
  }
  window.addEventListener("hashchange", start);
  if (window.YoshGate) window.YoshGate.ready(start); else start();
})();
