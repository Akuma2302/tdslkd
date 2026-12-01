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

  // ---------- Maklumat ahli (editable) ----------
  var PERANAN = ["Murobbi Sekolah", "PR Officer", "Both"];
  function memberCard(u, role) {
    var Api = window.LegalityApi;
    var sec = el("section", "pf-group");
    sec.appendChild(el("h2", "pf-group-title", "Maklumat ahli"));
    var box = el("div", "pf-form");
    sec.appendChild(box);
    if (!u.email) {
      box.appendChild(el("p", "pf-note", role === "admin"
        ? "Anda log masuk dengan kod admin. Maklumat ahli hanya untuk akaun Google @yoshleader.com."
        : "Log masuk dengan Google @yoshleader.com untuk mengisi peranan dan sekolah alumni anda."));
      return sec;
    }
    var st = { peranan: "", cawangan: "", sekolah: "" }, saved = null;

    // Peranan: three choices as chips
    box.appendChild(el("p", "pf-label", "Peranan"));
    var chips = el("div", "yc-chips pf-chips");
    chips.setAttribute("role", "radiogroup");
    chips.setAttribute("aria-label", "Peranan");
    PERANAN.forEach(function (p) {
      var b = el("button", "yc-chip", p);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.addEventListener("click", function () { st.peranan = st.peranan === p ? "" : p; paint(); });
      b.dataset.value = p;
      chips.appendChild(b);
    });
    box.appendChild(chips);

    // Alumni sekolah: cawangan, then a school from that cawangan's list
    box.appendChild(el("p", "pf-label", "Alumni sekolah"));
    var two = el("div", "pf-two");
    var cawSel = el("select", "pf-select");
    cawSel.setAttribute("aria-label", "Cawangan");
    cawSel.appendChild(new Option("Pilih cawangan…", ""));
    CAWANGAN.forEach(function (c) { cawSel.appendChild(new Option(CAW_NAME[c] || c, c)); });
    var schSel = el("select", "pf-select");
    schSel.setAttribute("aria-label", "Sekolah");
    two.appendChild(cawSel);
    two.appendChild(schSel);
    box.appendChild(two);

    var foot = el("div", "pf-form-foot");
    var msg = el("p", "pf-msg");
    var save = el("button", "pf-save", "Simpan");
    save.type = "button";
    foot.appendChild(msg);
    foot.appendChild(save);
    box.appendChild(foot);

    var lists = {};
    function loadSchools(c) {
      schSel.textContent = "";
      if (!c) { schSel.appendChild(new Option("Pilih cawangan dahulu", "")); schSel.disabled = true; return; }
      schSel.disabled = true;
      schSel.appendChild(new Option("Memuatkan sekolah…", ""));
      (lists[c] || (lists[c] = Api.get({ action: "schoolList", cawangan: c }).then(function (d) { return d.schools || []; })))
        .then(function (names) {
          if (cawSel.value !== c) return;
          schSel.textContent = "";
          schSel.appendChild(new Option(names.length ? "Pilih sekolah…" : "Tiada sekolah dalam senarai", ""));
          names.slice().sort().forEach(function (n) { schSel.appendChild(new Option(n, n)); });
          if (st.sekolah && names.indexOf(st.sekolah) < 0) schSel.appendChild(new Option(st.sekolah + " (tiada dalam senarai)", st.sekolah));
          schSel.value = st.sekolah || "";
          schSel.disabled = !names.length;
        })
        .catch(function () { lists[c] = null; schSel.textContent = ""; schSel.appendChild(new Option("Tidak dapat memuatkan sekolah", "")); });
    }
    function dirty() { return saved && (st.peranan !== saved.peranan || st.cawangan !== saved.cawangan || st.sekolah !== saved.sekolah); }
    function paint() {
      Array.prototype.forEach.call(chips.children, function (b) {
        var on = b.dataset.value === st.peranan;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
      });
      save.disabled = !dirty();
    }
    cawSel.addEventListener("change", function () { st.cawangan = cawSel.value; st.sekolah = ""; loadSchools(st.cawangan); paint(); });
    schSel.addEventListener("change", function () { st.sekolah = schSel.value; paint(); });
    save.addEventListener("click", function () {
      save.disabled = true; save.textContent = "Menyimpan…"; msg.textContent = "";
      Api.post({ action: "saveProfile", peranan: st.peranan, cawangan: st.cawangan, sekolah: st.sekolah, nama: u.name || "" })
        .then(function (d) { apply(d); msg.textContent = "Disimpan."; msg.className = "pf-msg is-ok"; })
        .catch(function (e) { msg.textContent = (e && e.message) || String(e); msg.className = "pf-msg is-bad"; })
        .then(function () { save.textContent = "Simpan"; paint(); });
    });
    function apply(d) {
      saved = { peranan: d.peranan || "", cawangan: d.cawangan || "", sekolah: d.sekolah || "" };
      st = { peranan: saved.peranan, cawangan: saved.cawangan, sekolah: saved.sekolah };
      cawSel.value = st.cawangan;
      loadSchools(st.cawangan);
      paint();
    }
    // start: blank form, filled once the server answers
    cawSel.disabled = true; loadSchools(""); paint();
    msg.textContent = "Memuatkan…";
    Api.get({ action: "profile" }).then(function (d) { cawSel.disabled = false; msg.textContent = ""; apply(d); })
      .catch(function (e) { cawSel.disabled = false; msg.textContent = "Tidak dapat memuatkan profil: " + ((e && e.message) || e); msg.className = "pf-msg is-bad"; saved = { peranan: "", cawangan: "", sekolah: "" }; paint(); });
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

    // Maklumat ahli: Peranan, and the school they are an alumni of (saved per Google email on the server)
    root.appendChild(memberCard(u, role));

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
