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
  // Same look as the Menu list below: one row per item (icon, title, then its control).
  var PERANAN = ["Ahli biasa", "Ketua / Bos"];
  var KEYS = ["peranan", "alumniCawangan", "alumniSekolah", "murabbiCawangan", "murabbiSekolah"];
  function memberCard(u, role) {
    var Api = window.LegalityApi;
    var sec = el("section", "pf-group");
    sec.appendChild(el("h2", "pf-group-title", "Maklumat ahli"));
    var list = el("div", "pf-list");
    sec.appendChild(list);
    if (!u.email) {
      list.appendChild(row({ icon: "profil", title: "Akaun Google diperlukan", sub: role === "admin"
        ? "Anda log masuk dengan kod admin. Maklumat ahli hanya untuk akaun Google @yoshleader.com."
        : "Log masuk dengan Google @yoshleader.com untuk mengisi maklumat ahli." }));
      return sec;
    }
    var st = {}, saved = null;
    KEYS.forEach(function (k) { st[k] = ""; });

    // A row whose control sits under the title
    function fieldRow(ic, title, sub) {
      var r = el("div", "pf-row is-field");
      var i = el("span", "pf-row-icon"); i.appendChild(icon(ic)); r.appendChild(i);
      var t = el("div", "pf-row-text");
      t.appendChild(el("span", "pf-row-title", title));
      if (sub) t.appendChild(el("span", "pf-row-sub", sub));
      var ctl = el("div", "pf-field");
      t.appendChild(ctl);
      r.appendChild(t);
      list.appendChild(r);
      return ctl;
    }

    // Peranan
    var chips = el("div", "yc-chips pf-chips");
    chips.setAttribute("role", "radiogroup");
    chips.setAttribute("aria-label", "Peranan");
    PERANAN.forEach(function (p) {
      var b = el("button", "yc-chip", p);
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.value = p;
      b.addEventListener("click", function () { st.peranan = st.peranan === p ? "" : p; paint(); });
      chips.appendChild(b);
    });
    fieldRow("cikgu", "Peranan").appendChild(chips);

    // Cawangan (dropdown) + sekolah (typed), for alumni and for murabbi
    var inputs = {};
    function place(ic, title, sub, cawKey, schKey, placeholder) {
      var ctl = fieldRow(ic, title, sub);
      var two = el("div", "pf-two");
      var sel = el("select", "pf-select");
      sel.setAttribute("aria-label", title + ": cawangan");
      sel.appendChild(new Option("Cawangan…", ""));
      CAWANGAN.forEach(function (c) { sel.appendChild(new Option(CAW_NAME[c] || c, c)); });
      sel.addEventListener("change", function () { st[cawKey] = sel.value; paint(); });
      var inp = el("input", "pf-input");
      inp.type = "text";
      inp.placeholder = placeholder;
      inp.maxLength = 120;
      inp.setAttribute("aria-label", title + ": nama sekolah");
      inp.addEventListener("input", function () { st[schKey] = inp.value.trim(); paint(); });
      two.appendChild(sel);
      two.appendChild(inp);
      ctl.appendChild(two);
      inputs[cawKey] = sel;
      inputs[schKey] = inp;
    }
    place("alumni", "Alumni sekolah", "Sekolah tempat anda belajar dulu", "alumniCawangan", "alumniSekolah", "Nama sekolah, cth. SMKA Kerian");
    place("sekolah", "Murabbi sekolah", "Sekolah tempat anda menjadi murabbi", "murabbiCawangan", "murabbiSekolah", "Nama sekolah");

    // Save row
    var foot = el("div", "pf-row pf-save-row");
    var msg = el("p", "pf-msg");
    var save = el("button", "pf-save", "Simpan");
    save.type = "button";
    foot.appendChild(msg);
    foot.appendChild(save);
    list.appendChild(foot);

    function dirty() { return saved && KEYS.some(function (k) { return st[k] !== saved[k]; }); }
    function paint() {
      Array.prototype.forEach.call(chips.children, function (b) {
        var on = b.dataset.value === st.peranan;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
      });
      save.disabled = !dirty();
    }
    function apply(d) {
      saved = {};
      KEYS.forEach(function (k) { saved[k] = String(d[k] || ""); st[k] = saved[k]; });
      Object.keys(inputs).forEach(function (k) { inputs[k].value = st[k]; });
      paint();
    }
    function setBusy(on) { Object.keys(inputs).forEach(function (k) { inputs[k].disabled = on; }); }
    save.addEventListener("click", function () {
      save.disabled = true; save.textContent = "Menyimpan…"; msg.textContent = ""; msg.className = "pf-msg";
      var body = { action: "saveProfile", nama: u.name || "" };
      KEYS.forEach(function (k) { body[k] = st[k]; });
      Api.post(body)
        .then(function (d) { apply(d); msg.textContent = "Disimpan."; msg.className = "pf-msg is-ok"; })
        .catch(function (e) { msg.textContent = (e && e.message) || String(e); msg.className = "pf-msg is-bad"; })
        .then(function () { save.textContent = "Simpan"; paint(); });
    });
    // start blank and locked, filled once the server answers
    setBusy(true); paint();
    msg.textContent = "Memuatkan…";
    Api.get({ action: "profile" })
      .then(function (d) { setBusy(false); msg.textContent = ""; apply(d); })
      .catch(function (e) {
        setBusy(false);
        msg.textContent = "Tidak dapat memuatkan profil: " + ((e && e.message) || e); msg.className = "pf-msg is-bad";
        apply({});
      });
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
