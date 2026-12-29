// App shell for members, shared by every user page (index.html, legality/database.html, alumni.html…):
//   · a small top bar: logo (or ← back + page title inside a page), and on wide screens the same links as the tabs
//   · on phones a bottom tab bar: Sekolah · Mutarobbi · Utama (raised, in the middle) · Planning · Profil
//     (profil.html: account, Pentajmikan, Pembinaan, Panduan, Log keluar). A page can swap the tabs for its own
//     (the school page uses Minggu ini · Cikgu · Rancangan).
// The same list (PORTAL_TABS) also feeds the Utama page (pages/home/home.js).
//
// Page API (window.YoshShell):
//   setTitle(title, back)        back: a URL / hash, or a function; null = logo again
//   setTabs(items, active)       items: [{ id, label, icon, onClick }]; null = the app tabs again
//   setActive(id) · setDot(id, tone)   tone: "bad" | "warn" | "" — a small dot on a tab
//
// To add a page: add it to TABS / APP below (or to the Profil menu) and create the page with <body data-tab="id">
// and <header class="site-nav" id="siteNav"></header>.
(function () {
  "use strict";

  var TABS = [
    { id: "utama", label: "Utama", href: "/", home: true },
    {
      id: "legality", label: "Legality", status: "Aktif",
      title: "Legality", href: "/legality/database",
      short: "CRM cikgu, progress legality dan program sekolah ikut cawangan.",
      desc: "Checklist legality setiap sekolah mengikut cawangan: CRM cikgu dan KPI hubungan, progress legality " +
            "(meeting, pembentangan, surat kerjasama, tarikh mentoring, survey), program, analisa dan perancangan.",
      source: "Sheet Checklist Legality setiap cawangan",
      menu: [
        { id: "legality", label: "Database Legality", href: "/legality/database", hint: "CRM, KPI dan progress sekolah ikut cawangan" },
        { id: "program", label: "Program Sekolah", href: "/legality/program", hint: "Hantar maklumat program ke group Telegram cawangan" },
        { id: "legality-panduan", label: "Panduan Legality", href: "/legality/panduan", hint: "Level CRM cikgu dan fasa sekolah" }
      ]
    },
    {
      id: "alumni", label: "Alumni", status: "Aktif",
      title: "Alumni Back to School", href: "/alumni",
      short: "Alumni yang turun ke sekolah, program dibawa dan status reporting.",
      desc: "Senarai alumni yang turun ke sekolah: sekolah dan PIC yang dihubungi, program yang dibawa, " +
            "progress (PM cikgu hingga reporting) dan status reporting, mengikut cawangan.",
      source: "Sheet Alumni Back to School",
      menu: [
        { id: "alumni", label: "Database Alumni", href: "/alumni", hint: "Alumni Back to School ikut cawangan" },
        { label: "Panduan Alumni", soon: true, hint: "Cara susun program Alumni Back to School" }
      ]
    },
    {
      id: "pentajmikan", label: "Pentajmikan", status: "Aktif",
      title: "Pentajmikan", href: "/pentajmikan",
      short: "Database mutarobbi setiap cawangan.",
      desc: "Senarai mutarobbi setiap cawangan: sekolah, jawatan, penglibatan, jenis pentajmikan, maklumat ibu bapa " +
            "dan End Up. Setiap cawangan ada sheet sendiri.",
      source: "Sheet Pentajmikan setiap cawangan",
      menu: [
        { id: "pentajmikan", label: "Database Pentajmikan", href: "/pentajmikan", hint: "Mutarobbi setiap cawangan" },
        { label: "Panduan Pentajmikan", soon: true, hint: "Sedang disediakan" }
      ]
    },
    {
      id: "pembinaan", label: "Pembinaan", status: "Aktif",
      title: "Pembinaan", href: "/pembinaan",
      short: "KPI tarbiyah setiap mutarobbi.",
      desc: "35 KPI dalam 4 level. Murabbi tanda tindakan yang dibuat; markah dan level naik sendiri.",
      source: "Tab PEMBINAAN dalam sheet Pentajmikan setiap cawangan",
      menu: [
        { id: "pembinaan", label: "Database Pembinaan", href: "/pembinaan", hint: "KPI mutarobbi setiap cawangan" },
        { label: "Panduan Pembinaan", soon: true, hint: "Sedang disediakan" }
      ]
    },
    {
      id: "planning", label: "Planning Halaqah", status: "Aktif",
      title: "Planning Halaqah", href: "/planning",
      short: "Planning mingguan setiap sekolah.",
      desc: "Planning mingguan ikut sekolah: tarikh, PIC, pengisi, tema, tanam pancang, game dan CTA setiap week.",
      source: "Tab PLANNING SEKOLAH dalam sheet Database Profil Pengguna",
      menu: [{ id: "planning", label: "Planning sekolah", href: "/planning", hint: "Planning mingguan setiap sekolah" }]
    }
  ];
  window.PORTAL_TABS = TABS;

  // ---------- Icons (24×24 outline, stroke = currentColor) ----------
  var P = {
    home: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
    sekolah: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-5h6v5M10 10h4",
    hantar: "M12 5v14M5 12h14",
    alumni: "M2 9l10-5 10 5-10 5L2 9Zm4 2.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5",
    lagi: "M5 12h.01M12 12h.01M19 12h.01",
    profil: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.6-6 8-6s8 2 8 6",
    pin: "M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
    kalendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01",
    hadiah: "M5 12h14v8H5zM3 8h18v4H3zM12 8v12M12 8C9 8 7.5 6.800 7.500 5.300 7.500 3 11 3 12 8c1-5 4.500-5 4.500-2.700C16.500 6.800 15 8 12 8",
    minggu: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3",
    mutarobbi: "M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 20c0-3.5 3-5.5 7-5.5 1.3 0 2.5.2 3.5.6M18 14v6M15 17h6",
    cikgu: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20c0-3 2.7-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M18 15c2 .5 3 2 3 5",
    rancangan: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15",
    pr: "M4 10v4h3l7 4V6l-7 4H4ZM17.5 9a4 4 0 0 1 0 6M7 14l1.5 5H11l-1-4.5",   // megaphone: PR Officer
    back: "M15 5l-7 7 7 7",
    keluar: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
    panduan: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 8h6M9 12h4",
    chevron: "M9 6l6 6-6 6",
    cari: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
    tambah: "M12 5v14M5 12h14",
    simpan: "M5 13l4 4 10-10",
    chat: "M4 20l1.3-3.9A8 8 0 1 1 8 19.2L4 20ZM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z",
    telefon: "M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z"
  };
  function icon(name, cls) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("class", "ab-icon" + (cls ? " " + cls : ""));
    var p = document.createElementNS(ns, "path");
    p.setAttribute("d", P[name] || P.lagi);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", name === "lagi" ? "3.2" : "1.8");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    return s;
  }
  window.YOSH_ICON = icon;

  // Chips for a short <select> (up to 6 choices): the select stays (hidden) and keeps the value, so the page's
  // own "change" handler does the saving. Tapping the chosen chip again clears it ("—").
  window.YoshChips = function (select, max) {
    var opts = Array.prototype.filter.call(select.options, function (o) { return o.value !== ""; });
    if (!opts.length || opts.length > (max || 6)) return null;
    var group = document.createElement("div");
    group.className = "yc-chips";
    group.setAttribute("role", "radiogroup");
    var lab = select.parentNode && select.parentNode.querySelector("label");
    if (lab) group.setAttribute("aria-label", lab.textContent);
    function paint() {
      Array.prototype.forEach.call(group.children, function (b) {
        var on = b.dataset.value === select.value;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
      });
    }
    opts.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "yc-chip";
      b.setAttribute("role", "radio");
      b.dataset.value = o.value;
      b.textContent = o.textContent;
      b.addEventListener("click", function () {
        select.value = select.value === o.value ? "" : o.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        paint();
      });
      group.appendChild(b);
    });
    select.classList.add("yc-hidden");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    select.parentNode.insertBefore(group, select.nextSibling);
    select.addEventListener("change", paint);
    paint();
    return group;
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var host = document.getElementById("siteNav");
  if (!host) return;
  var current = document.body.getAttribute("data-tab");

  // The app tabs, and which page each one is "home" for
  // Since 2026-12-28: Sekolah · Mutarobbi · Utama (raised, in the middle) · Planning · Profil.
  // Planning took the place of Program: programmes to come (/#program) and Hantar program open from Utama.
  var APP = [
    { id: "sekolah", label: "Sekolah", icon: "sekolah", href: "/legality/database", pages: ["legality", "program"] },
    { id: "mutarobbi", label: "Mutarobbi", icon: "cikgu", href: "/pentajmikan", pages: ["pentajmikan", "pembinaan"] },
    { id: "utama", label: "Utama", icon: "home", href: "/", pages: ["utama"], center: true },
    { id: "planning", label: "Planning Halaqah", icon: "minggu", href: "/planning", pages: ["planning"] },
    // Profil also holds Alumni, Pembinaan, Panduan Legality and Log keluar
    { id: "profil", label: "Profil", icon: "profil", href: "/profil", pages: ["profil", "alumni", "legality-panduan", "info"] }
  ];
  function appActive() {
    var t = APP.filter(function (a) { return a.pages.indexOf(current) > -1; })[0];
    return t ? t.id : "";
  }

  document.body.classList.add("app-shell");

  // ---------- Top bar ----------
  var bar = el("div", "ab-bar");
  var back = el("button", "ab-back");
  back.type = "button";
  back.setAttribute("aria-label", "Kembali");
  back.appendChild(icon("back"));
  back.hidden = true;
  bar.appendChild(back);

  var brand = el("a", "ab-brand");
  brand.href = "/";
  brand.setAttribute("aria-label", "Yosh Junior — Utama");
  var logo = el("img");
  logo.src = "/assets/images/logo.png";
  logo.alt = "Yosh Junior";
  brand.appendChild(logo);
  bar.appendChild(brand);
  var title = el("span", "ab-title");
  title.hidden = true;
  bar.appendChild(title);

  // Wide screens: the same destinations as links in the bar
  var links = el("nav", "ab-links");
  links.setAttribute("aria-label", "Menu utama");
  bar.appendChild(links);

  var out = el("button", "ab-logout", "Log keluar");
  out.type = "button";
  out.setAttribute("data-logout", "");
  bar.appendChild(out);
  host.appendChild(bar);

  // ---------- Bottom tab bar (phones) ----------
  var tabbar = el("nav", "ab-tabbar");
  tabbar.setAttribute("aria-label", "Navigasi");
  document.body.appendChild(tabbar);

  // ---------- Drawing the tabs ----------
  var custom = null, activeId = appActive(), dots = {};
  function drawTabs() {
    tabbar.textContent = "";
    links.textContent = "";
    var items = custom || APP;
    tabbar.classList.toggle("is-custom", !!custom);
    items.forEach(function (t) {
      var on = t.id === activeId;
      var center = !custom && t.center;
      var b = el(t.href && !custom ? "a" : "button", "ab-tab" + (on ? " is-on" : "") + (center ? " is-center" : ""));
      if (b.tagName === "A") b.href = t.href; else b.type = "button";
      if (on) b.setAttribute("aria-current", "page");
      if (center) b.setAttribute("aria-label", t.label);
      var ic = el("span", "ab-tab-icon");
      ic.appendChild(icon(t.icon));
      if (dots[t.id]) ic.appendChild(el("i", "ab-dot " + dots[t.id]));
      b.appendChild(ic);
      if (!center) b.appendChild(el("span", "ab-tab-label", t.label));
      b.addEventListener("click", function (e) {
        if (t.onClick) { e.preventDefault(); t.onClick(); }
      });
      tabbar.appendChild(b);
    });
    // Wide-screen links are always the app destinations
    APP.forEach(function (t) {
      var a = el("a", "ab-link" + (appActive() === t.id ? " is-on" : ""), t.wide || t.label);
      a.href = t.href;
      links.appendChild(a);
    });
  }
  drawTabs();

  var backTo = null;
  back.addEventListener("click", function () {
    if (typeof backTo === "function") backTo();
    else if (backTo) location.href = backTo;
  });

  window.YoshShell = {
    setTitle: function (text, to) {
      backTo = to || null;
      back.hidden = !to;
      title.hidden = !text;
      title.textContent = text || "";
      brand.hidden = !!text;
      host.classList.toggle("has-title", !!text);
    },
    setTabs: function (items, active) {
      custom = items || null;
      dots = {};
      activeId = custom ? (active || (items[0] && items[0].id)) : appActive();
      drawTabs();
    },
    setActive: function (id) { activeId = id; drawTabs(); },
    setDot: function (id, tone) {
      if ((dots[id] || "") === (tone || "")) return;
      if (tone) dots[id] = tone; else delete dots[id];
      drawTabs();
    },
    icon: icon
  };

  window.addEventListener("scroll", function () { host.classList.toggle("is-scrolled", window.scrollY > 8); }, { passive: true });
})();
