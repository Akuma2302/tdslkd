// Profil saya (profil.html): who is signed in (from Log masuk Google, kept for this browser session by gate.js
// as "yosh:me"), their usual cawangan, the shortcuts that used to sit under "Lagi", and Log keluar.
(function () {
  "use strict";

  var root = document.getElementById("root");
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function me() {
    try { return JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) { return {}; }
  }
  function initials(name, email) {
    var src = String(name || "").trim() || String(email || "").split("@")[0].replace(/[._-]+/g, " ");
    var parts = src.split(/\s+/).filter(Boolean);
    return ((parts[0] || "?").charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : "")).toUpperCase();
  }
  // A row of a list: icon, title, small line under it, and either a link or a value on the right
  function row(opts) {
    var r = el(opts.href ? "a" : opts.onClick ? "button" : "div", "pf-row" + (opts.danger ? " is-danger" : ""));
    if (opts.href) r.href = opts.href;
    if (opts.onClick) { r.type = "button"; r.addEventListener("click", opts.onClick); }
    var ic = el("span", "pf-row-icon");
    ic.appendChild(icon(opts.icon || "panduan"));
    r.appendChild(ic);
    var txt = el("span", "pf-row-text");
    txt.appendChild(el("span", "pf-row-title", opts.title));
    if (opts.sub) txt.appendChild(el("span", "pf-row-sub", opts.sub));
    r.appendChild(txt);
    if (opts.badge) r.appendChild(el("span", "pf-badge", opts.badge));
    if (opts.href || opts.onClick) { var go = el("span", "pf-row-go"); go.appendChild(icon("chevron")); r.appendChild(go); }
    return r;
  }
  function group(title, rows) {
    var sec = el("section", "pf-group");
    sec.appendChild(el("h2", "pf-group-title", title));
    var box = el("div", "pf-list");
    rows.forEach(function (r) { box.appendChild(r); });
    sec.appendChild(box);
    return sec;
  }

  function draw() {
    if (window.YoshShell) window.YoshShell.setTitle(null);
    var u = me();
    var role = (window.YoshGate && window.YoshGate.role) || "user";
    var caw = "";
    try { caw = localStorage.getItem("legality:cawangan") || ""; } catch (e) {}
    root.textContent = "";

    root.appendChild(el("h1", "app-h1 pf-h1", "Profil saya"));

    // Who
    var card = el("section", "pf-card");
    var av = el("div", "pf-avatar");
    if (u.picture) {
      var img = el("img");
      img.src = u.picture; img.alt = ""; img.referrerPolicy = "no-referrer";
      img.addEventListener("error", function () { img.remove(); av.textContent = initials(u.name, u.email); });
      av.appendChild(img);
    } else av.textContent = initials(u.name, u.email);
    card.appendChild(av);
    card.appendChild(el("p", "pf-name", u.name || (u.email ? u.email.split("@")[0] : "Ahli Yosh Junior")));
    card.appendChild(el("p", "pf-sub", u.email || "Log masuk dengan kod akses"));
    card.appendChild(el("span", "pf-status", u.email ? "Akaun @yoshleader aktif" : "Sesi aktif"));
    root.appendChild(card);

    // Banner
    var banner = el("section", "pf-banner");
    banner.appendChild(el("p", "pf-banner-tag", "Yosh Junior"));
    banner.appendChild(el("p", "pf-banner-title", "Bersama Membina Generasi"));
    root.appendChild(banner);

    // Account
    var cawRow = row({ icon: "sekolah", title: "Cawangan", sub: caw ? (CAW_NAME[caw] || caw) : "Belum dipilih", href: "/legality/database" + (caw ? "#/" + encodeURIComponent(caw) : "") });
    root.appendChild(group("Maklumat akaun", [
      row({ icon: "profil", title: "Email", sub: u.email || "—" }),
      cawRow,
      row({ icon: "cikgu", title: "Peranan", sub: role === "admin" ? "Admin" : "Ahli (pengguna portal)" })
    ]));

    // What used to be under "Lagi"
    root.appendChild(group("Menu", [
      row({ icon: "panduan", title: "Pentajmikan", sub: "Database mutarobbi setiap cawangan", href: "/pentajmikan" }),
      row({ icon: "panduan", title: "Panduan Legality", sub: "Level CRM dan fasa sekolah", href: "/legality/panduan" }),
      row({ icon: "panduan", title: "Pembinaan", sub: "Sedang disediakan", href: "/pembinaan", badge: "Akan datang" })
    ]));

    var out = el("button", "pf-logout");
    out.type = "button";
    out.setAttribute("data-logout", "");
    out.appendChild(icon("keluar"));
    out.appendChild(el("span", null, "Log keluar"));
    root.appendChild(out);
    root.appendChild(el("p", "pf-foot", "Portal Ahli Yosh Junior"));
  }

  if (window.YoshGate) window.YoshGate.ready(draw); else draw();
})();
