// Profil saya (profil.html): who is signed in (from Log masuk Google, kept for this browser session by gate.js
// as "yosh:me"), their usual cawangan, the shortcuts that used to sit under "Lagi", and Log keluar.
(function () {
  "use strict";

  var root = document.getElementById("root");
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];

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

  // ---------- Maklumat ahli ----------
  // Shown as plain rows like the Menu list below; tapping any of them opens a pop-up to update the profile.
  var TUGAS = ["Murabbi Sekolah", "PR Officer"];
  var PERANAN = ["Ahli biasa", "Mas'ul"];   // only asked when the Tugas is Murabbi Sekolah
  var MAX_SEKOLAH = 5;
  var cawName = window.YoshCaw;
  function join(parts) { return parts.filter(Boolean).join(" · "); }
  function blankSchool() { return { cawangan: "", penuh: "", singkatan: "", tugas: [], peranan: "" }; }
  // The profile keeps one row per school AND tugas. In the pop-up and the list a school is one card that can hold both
  // (tugas is an array there): grouped joins the rows, flat splits them again to be saved.
  function grouped(rows) {
    var out = [], at = {};
    rows.forEach(function (s) {
      var k = s.singkatan ? s.cawangan + "|" + s.singkatan : "", g = k && at[k];
      if (!g) {
        g = { cawangan: s.cawangan, penuh: s.penuh, singkatan: s.singkatan, tugas: [], peranan: "" };
        out.push(g);
        if (k) at[k] = g;
      }
      if (s.tugas && g.tugas.indexOf(s.tugas) < 0) g.tugas.push(s.tugas);
      if (s.peranan) g.peranan = s.peranan;
    });
    out.forEach(function (g) { g.tugas.sort(function (a, b) { return TUGAS.indexOf(a) - TUGAS.indexOf(b); }); });
    return out;
  }
  function flat(cards) {
    var out = [], seen = {};
    cards.forEach(function (g) {
      (g.tugas.length ? g.tugas : [""]).forEach(function (t) {
        var k = [g.cawangan, g.singkatan, t].join("|");
        if (g.singkatan && seen[k]) return;   // the same school picked on two cards
        seen[k] = true;
        out.push({ cawangan: g.cawangan, penuh: g.penuh, singkatan: g.singkatan, tugas: t, peranan: t === "Murabbi Sekolah" ? g.peranan : "" });
      });
    });
    return out;
  }
  function normalise(d) {
    d = d || {};
    var a = d.alumni || {};
    return {
      namaPenuh: String(d.namaPenuh || ""), namaSingkatan: String(d.namaSingkatan || ""), telegram: String(d.telegram || ""),
      alumni: { cawangan: String(a.cawangan || ""), penuh: String(a.penuh || ""), singkatan: String(a.singkatan || "") },
      sekolah: (d.sekolah || []).map(function (s) {
        return { cawangan: String(s.cawangan || ""), penuh: String(s.penuh || ""), singkatan: String(s.singkatan || ""),
                 tugas: String(s.tugas || ""), peranan: String(s.peranan || "") };
      }),
      telefon: String(d.telefon || ""), tarikhLahir: String(d.tarikhLahir || ""), murabbi: String(d.murabbi || ""),
      kemahiran: (d.kemahiran || []).map(String),
      // the choices come from the server; an older server has none and does not keep these four yet
      skills: (d.options && d.options.kemahiran) || null
    };
  }

  // ---------- The top card: roles, three numbers, how complete the profile is ----------
  function roleNames(d) {
    var out = TUGAS.filter(function (t) { return d.sekolah.some(function (s) { return s.tugas === t; }); });
    if (d.sekolah.some(function (s) { return s.peranan === "Mas'ul"; })) out.push("Mas'ul");
    return out;
  }
  // part = the pop-up that fills it in
  function checks(d) {
    return [
      { label: "Nama penuh", part: "nama", ok: !!d.namaPenuh },
      { label: "Nama singkatan", part: "nama", ok: !!d.namaSingkatan },
      { label: "Telegram", part: "nama", ok: !!d.telegram },
      { label: "Alumni sekolah", part: "alumni", ok: !!(d.alumni.penuh || d.alumni.singkatan) },
      { label: "Sekolah yang diamanahkan", part: "sekolah", ok: d.sekolah.some(function (s) { return s.singkatan && s.tugas; }) }
    ];
  }
  function schoolHref(s, name) { return "/legality/database#/" + encodeURIComponent(s.cawangan) + "/" + encodeURIComponent(name); }
  // d = the profile, home = GET home (as on Utama), null until it arrives, false when it could not be read
  function paintTop(box, d, home, openEditor) {
    box.textContent = "";
    var names = roleNames(d);
    if (names.length) {
      var roles = el("div", "pf-roles");
      names.forEach(function (n) { roles.appendChild(el("span", "pf-role", n)); });
      box.appendChild(roles);
    }

    var schools = grouped(d.sekolah).filter(function (s) { return s.singkatan; });
    if (schools.length) {
      var rows = (home && home.schools) || [];
      var prs = rows.filter(function (s) { return s.tugas === "PR Officer" && !s.error; });
      var tasks = prs.reduce(function (n, s) { return n + (s.todo || []).length; }, 0);
      var mt = home && home.mutarobbi;
      var firstM = d.sekolah.filter(function (s) { return s.tugas === "Murabbi Sekolah" && s.singkatan; })[0];
      var isPr = d.sekolah.some(function (s) { return s.tugas === "PR Officer"; });
      var wait = home === null ? "…" : "–";
      var stats = el("div", "pf-stats");
      [
        { n: String(schools.length), label: "Sekolah", href: schools.length === 1 ? schoolHref(schools[0], schools[0].singkatan) : "/legality/database" },
        { n: !firstM ? "–" : mt ? String(mt.total) : wait, label: "Mutarobbi",
          href: firstM ? "/pentajmikan#/" + encodeURIComponent(firstM.cawangan) + "/s/" + encodeURIComponent(firstM.singkatan) : "/pentajmikan" },
        { n: !isPr ? "–" : prs.length ? String(tasks) : wait, label: "Perlu tindakan", bad: tasks > 0,
          href: prs.length === 1 ? schoolHref(prs[0], prs[0].sekolah) : "/" }
      ].forEach(function (s) {
        var a = el("a", "pf-stat" + (s.bad ? " is-bad" : ""));
        a.href = s.href;
        a.appendChild(el("span", "pf-stat-n", s.n));
        a.appendChild(el("span", "pf-stat-label", s.label));
        stats.appendChild(a);
      });
      box.appendChild(stats);
    }

    var list = checks(d), missing = list.filter(function (c) { return !c.ok; });
    var pct = Math.round((list.length - missing.length) / list.length * 100);
    var bar = el(missing.length ? "button" : "div", "pf-full" + (missing.length ? "" : " is-ok"));
    var head = el("span", "pf-full-head");
    head.appendChild(el("span", "pf-full-title", missing.length ? "Profil " + pct + "% lengkap" : "Profil lengkap"));
    head.appendChild(el("span", "pf-full-go", missing.length ? "Lengkapkan ›" : "✓"));
    bar.appendChild(head);
    if (missing.length) {
      bar.type = "button";
      bar.addEventListener("click", function () { openEditor(missing[0].part); });
      var track = el("span", "pf-full-track"), fill = el("span", "pf-full-fill");
      fill.style.width = pct + "%";
      track.appendChild(fill);
      bar.appendChild(track);
      bar.appendChild(el("span", "pf-full-sub", "Belum diisi: " + missing.map(function (c) { return c.label; }).join(", ")));
    }
    box.appendChild(bar);
  }

  var BULAN = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
  function dateText(iso) {
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? +m[3] + " " + BULAN[+m[2] - 1] + " " + m[1] : iso;
  }

  function memberCard(u, role, top) {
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
    var data = null;
    var PROFILE_Q = { action: "profile", email: u.email };
    var home = null;
    function loadHome() {
      Api.fresh({ action: "home", email: u.email }, function (d) { home = d; if (data) paintTop(top, data, home, openEditor); })
        .catch(function () { if (!home) { home = false; if (data) paintTop(top, data, home, openEditor); } });
    }

    function addLines(r, lines) {
      var txt = r.querySelector(".pf-row-text");
      lines.forEach(function (l) { txt.appendChild(el("span", "pf-row-sub", l)); });
      return r;
    }
    function paintList(note) {
      list.textContent = "";
      if (!data) {
        list.appendChild(row({ icon: "profil", title: "Maklumat ahli", sub: note || "Memuatkan…" }));
        return;
      }
      var d = data, empty = "Belum diisi";
      paintTop(top, d, home, openEditor);
      // each row opens a pop-up with only its own part
      list.appendChild(row({ icon: "profil", title: "Nama", onClick: function () { openEditor("nama"); },
        sub: d.namaSingkatan || d.namaPenuh || d.telegram
          ? join([d.namaSingkatan, d.namaPenuh !== d.namaSingkatan ? d.namaPenuh : "", d.telegram ? "@" + d.telegram : ""]) : empty }));
      var a = d.alumni;
      list.appendChild(row({ icon: "alumni", title: "Alumni sekolah", onClick: function () { openEditor("alumni"); },
        sub: a.penuh || a.singkatan ? join([a.singkatan || a.penuh, cawName(a.cawangan)]) : empty }));
      var r = row({ icon: "sekolah", title: "Sekolah yang diamanahkan", onClick: function () { openEditor("sekolah"); },
        sub: d.sekolah.length ? null : empty });
      addLines(r, grouped(d.sekolah).map(function (s) {
        return join([s.singkatan || s.penuh, s.tugas.join(" + "), s.peranan, cawName(s.cawangan)]);
      }));
      list.appendChild(r);
      if (!d.skills) return;
      list.appendChild(row({ icon: "telefon", title: "Maklumat peribadi", onClick: function () { openEditor("peribadi"); },
        sub: join([d.telefon, d.tarikhLahir && dateText(d.tarikhLahir), d.murabbi && "Murabbi: " + d.murabbi]) || empty }));
      list.appendChild(row({ icon: "simpan", title: "Kemahiran", onClick: function () { openEditor("kemahiran"); },
        sub: d.kemahiran.join(", ") || empty }));
    }

    // ----- the pop-up -----
    function field(label, input, wide) {
      var box = el("div", "lg-field" + (wide ? " is-wide" : ""));
      var id = "pf-f" + (field.n = (field.n || 0) + 1);
      var lab = el("label", "lg-label", label);
      lab.htmlFor = id; input.id = id;
      box.appendChild(lab); box.appendChild(input);
      return box;
    }
    function textInput(obj, key, placeholder, max) {
      var i = el("input", "borang-input");
      i.type = "text"; i.value = obj[key]; i.placeholder = placeholder || ""; i.maxLength = max || 120;
      i.addEventListener("input", function () { obj[key] = i.value; });
      return i;
    }
    function cawSelect(obj) {
      var s = el("select", "pf-select");
      s.appendChild(new Option("Pilih cawangan", ""));
      CAWANGAN.forEach(function (c) { s.appendChild(new Option(cawName(c), c)); });
      s.value = obj.cawangan;
      s.addEventListener("change", function () { obj.cawangan = s.value; });
      return s;
    }
    // One choice, or several when obj[key] is an array
    function chips(obj, key, options, label, onPick) {
      var many = Array.isArray(obj[key]);
      function has(o) { return many ? obj[key].indexOf(o) > -1 : obj[key] === o; }
      var box = el("div", "lg-field is-wide");
      var lab = el("span", "lg-label", label);
      if (many) lab.appendChild(el("span", "pf-label-note", options.length > 2 ? " · boleh pilih lebih satu" : " · boleh pilih dua-dua"));
      box.appendChild(lab);
      var g = el("div", "yc-chips pf-chips" + (many ? " is-many" : ""));
      g.setAttribute("role", many ? "group" : "radiogroup");
      g.setAttribute("aria-label", label);
      function paint() {
        Array.prototype.forEach.call(g.children, function (b) {
          var on = has(b.dataset.value);
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-checked", on ? "true" : "false");
        });
      }
      options.forEach(function (o) {
        var b = el("button", "yc-chip", o);
        b.type = "button"; b.setAttribute("role", many ? "checkbox" : "radio"); b.dataset.value = o;
        b.addEventListener("click", function () {
          if (many) obj[key] = options.filter(function (x) { return x === o ? !has(o) : has(x); });
          else obj[key] = has(o) ? "" : o;
          paint(); if (onPick) onPick(); });
        g.appendChild(b);
      });
      paint();
      box.appendChild(g);
      return box;
    }

    // School list of a cawangan ({ schools: [singkatan…], penuh: { singkatan: nama penuh } }), fetched once per visit
    var lists = {};
    function schoolsOf(c) {
      if (!lists[c]) {
        var q = { action: "schoolList", cawangan: c };
        var shape = function (d) { return { schools: d.schools || [], penuh: d.penuh || {} }; };
        var copy = Api.memoGet(q);
        var live = Api.fresh(q, function () {}).then(shape);
        // a copy from this session answers at once (the fresh list replaces it for the next pick)
        lists[c] = copy ? Promise.resolve(shape(copy)) : live;
        live.then(function (l) { lists[c] = Promise.resolve(l); }, function () { if (!copy) delete lists[c]; });
      }
      return lists[c];
    }

    // part: "nama" | "alumni" | "sekolah" — the pop-up shows only that part (the rest is sent back unchanged)
    var TITLES = { nama: "Nama", alumni: "Alumni sekolah", sekolah: "Sekolah yang diamanahkan",
                   peribadi: "Maklumat peribadi", kemahiran: "Kemahiran" };
    function openEditor(part) {
      if (!data || !window.YoshModal) return;
      var draft = JSON.parse(JSON.stringify(data));
      draft.sekolah = grouped(draft.sekolah);
      var form = el("div", "ym-form pf-edit");

      if (part === "nama") {
        var g1 = el("div", "lg-fields");
        g1.appendChild(field("Nama penuh", textInput(draft, "namaPenuh", "cth. Muhammad Ali bin Abu"), true));
        g1.appendChild(field("Nama singkatan", textInput(draft, "namaSingkatan", "cth. Ali", 40), true));
        // Telegram: the bot tags PR Officers by it, so it goes into PIC Legality of their schools
        var tgIn = textInput(draft, "telegram", "cth. ali_abu (tanpa @)", 41);
        tgIn.autocapitalize = "none"; tgIn.spellcheck = false;
        tgIn.addEventListener("input", function () { draft.telegram = tgIn.value.replace(/^@+/, "").replace(/\s+/g, ""); });
        var tgBox = field("Username Telegram", tgIn, true);
        tgBox.appendChild(el("p", "pf-hint pf-school-full", "Untuk PR Officer: bot tag anda dalam group Telegram dengan username ini."));
        g1.appendChild(tgBox);
        form.appendChild(g1);
      }

      if (part === "alumni") {
        var g2 = el("div", "lg-fields");
        g2.appendChild(field("Cawangan", cawSelect(draft.alumni), true));
        g2.appendChild(field("Nama penuh sekolah", textInput(draft.alumni, "penuh", "cth. Sekolah Menengah Kebangsaan Agama Kerian"), true));
        g2.appendChild(field("Singkatan", textInput(draft.alumni, "singkatan", "cth. SMKA Kerian", 40), true));
        form.appendChild(g2);
      }

      if (part === "peribadi") {
        var g3 = el("div", "lg-fields");
        var tel = textInput(draft, "telefon", "cth. 0123456789", 20);
        tel.type = "tel"; tel.autocomplete = "tel";
        g3.appendChild(field("No. telefon", tel, true));
        var born = textInput(draft, "tarikhLahir", "", 10);
        born.type = "date"; born.value = draft.tarikhLahir;
        born.min = "1930-01-01"; born.max = new Date().toISOString().slice(0, 10);
        g3.appendChild(field("Tarikh lahir", born, true));
        g3.appendChild(field("Nama murabbi", textInput(draft, "murabbi", "cth. Ustaz Ali"), true));
        g3.appendChild(el("p", "pf-hint", "Nombor telefon dan tarikh lahir tidak dipaparkan kepada ahli lain. Hanya anda dan admin boleh lihat."));
        form.appendChild(g3);
      }

      if (part === "kemahiran") {
        var g4 = el("div", "pf-school-fields");
        // one from an older list is kept as a choice, so it is not lost on Simpan
        var all = draft.skills.concat(draft.kemahiran.filter(function (k) { return draft.skills.indexOf(k) < 0; }));
        g4.appendChild(chips(draft, "kemahiran", all, "Apa yang anda boleh bantu?"));
        form.appendChild(g4);
      }

      var schools = el("div", "pf-schools");
      // Each school is one line; one is open at a time. At first: the one still without a tugas, or the only one.
      var openAt = -1;
      draft.sekolah.forEach(function (s, i) { if (openAt < 0 && !s.tugas.length) openAt = i; });
      if (draft.sekolah.length === 1) openAt = 0;
      var add = el("button", "pf-add", "+ Tambah sekolah");
      add.type = "button";
      add.addEventListener("click", function () { draft.sekolah.push(blankSchool()); openAt = draft.sekolah.length - 1; drawSchools();
        schools.lastChild.scrollIntoView({ block: "nearest" }); });
      if (part === "sekolah") {
        form.appendChild(schools);
        form.appendChild(add);
      }
      function drawSchools() {
        schools.textContent = "";
        draft.sekolah.forEach(function (s, i) {
          var isOpen = i === openAt;
          var card = el("div", "pf-school" + (isOpen ? " is-open" : ""));
          var head = el("div", "pf-school-head");
          var tog = el("button", "pf-school-tog");
          tog.type = "button";
          tog.setAttribute("aria-expanded", isOpen ? "true" : "false");
          var name = el("span", "pf-school-no"), sub = el("span", "pf-school-sum");
          tog.appendChild(name); tog.appendChild(sub);
          var paintHead = function () {
            name.textContent = s.singkatan || "Sekolah baru";
            sub.textContent = !s.singkatan ? "Pilih cawangan dan sekolah" : !s.tugas.length ? "Tugas belum dipilih" : join([s.tugas.join(" + "), s.peranan, cawName(s.cawangan)]);
            sub.classList.toggle("is-todo", !s.singkatan || !s.tugas.length);
          };
          paintHead();
          tog.addEventListener("click", function () { openAt = isOpen ? -1 : i; drawSchools(); });
          head.appendChild(tog);
          var del = el("button", "pf-school-del", "Buang");
          del.type = "button";
          del.setAttribute("aria-label", "Buang " + (s.singkatan || "sekolah baru"));
          del.addEventListener("click", function () {
            draft.sekolah.splice(i, 1);
            openAt = openAt === i ? -1 : openAt > i ? openAt - 1 : openAt;
            drawSchools();
          });
          head.appendChild(del);
          card.appendChild(head);
          schools.appendChild(card);
          if (!isOpen) return;
          var g = el("div", "lg-fields pf-school-fields");
          // Cawangan, then a school from that cawangan's Senarai Sekolah (the list gives singkatan + nama penuh)
          var cs = cawSelect(s);
          var ss = el("select", "pf-select");
          var fullLine = el("p", "pf-hint pf-school-full");
          function fillSchools() {
            ss.textContent = "";
            fullLine.textContent = "";
            if (!s.cawangan) { ss.appendChild(new Option("Pilih cawangan dahulu", "")); ss.disabled = true; return; }
            ss.appendChild(new Option("Memuatkan sekolah…", "")); ss.disabled = true;
            var want = s.cawangan;
            schoolsOf(want).then(function (l) {
              if (s.cawangan !== want) return;
              ss.textContent = "";
              ss.appendChild(new Option(l.schools.length ? "Pilih sekolah" : "Tiada sekolah dalam cawangan ini", ""));
              var names = l.schools.slice();
              if (s.singkatan && names.indexOf(s.singkatan) < 0) names.unshift(s.singkatan);   // saved before, since renamed/removed
              names.forEach(function (n) {
                var f = (l.penuh || {})[n];
                ss.appendChild(new Option(f ? n + " · " + f : n, n));
              });
              ss.disabled = false;
              ss.value = s.singkatan;
              showFull(l);
            }, function (e) {
              if (s.cawangan !== want) return;
              ss.textContent = "";
              ss.appendChild(new Option("Tidak dapat memuatkan senarai sekolah", ""));
              fullLine.textContent = YoshErr(e);
            });
          }
          function showFull(l) {
            s.penuh = (l.penuh || {})[s.singkatan] || "";
            fullLine.textContent = s.singkatan ? s.penuh : "";
          }
          cs.addEventListener("change", function () { s.singkatan = ""; s.penuh = ""; fillSchools(); paintHead(); });
          ss.addEventListener("change", function () {
            s.singkatan = ss.value;
            paintHead();
            schoolsOf(s.cawangan).then(showFull, function () {});
          });
          g.appendChild(field("Cawangan", cs));
          var sbox = field("Sekolah", ss);
          sbox.appendChild(fullLine);
          g.appendChild(sbox);
          fillSchools();
          var per = chips(s, "peranan", PERANAN, "Peranan", function () { paintHead(); });
          // PR Officer = PIC Legality of that school (filled in automatically when saved)
          var prNote = el("p", "pf-hint pf-school-full pf-pr-note");
          var showPer = function () {
            per.hidden = s.tugas.indexOf("Murabbi Sekolah") < 0;
            if (per.hidden) s.peranan = "";
            prNote.textContent = s.tugas.indexOf("PR Officer") < 0 ? "" : draft.telegram
              ? "Anda akan disenaraikan sebagai PR Officer sekolah ini."
              : "Anda akan disenaraikan sebagai PR Officer sekolah ini. Isi Username Telegram di bahagian Nama supaya bot boleh tag anda.";
          };
          g.appendChild(chips(s, "tugas", TUGAS, "Tugas", function () {
            showPer();
            paintHead();
            Array.prototype.forEach.call(per.querySelectorAll(".yc-chip"), function (b) {
              var on = b.dataset.value === s.peranan;
              b.classList.toggle("is-on", on);
              b.setAttribute("aria-checked", on ? "true" : "false");
            });
          }));
          g.appendChild(per);
          g.appendChild(prNote);
          showPer();
          card.appendChild(g);
        });
        if (!draft.sekolah.length) schools.appendChild(el("p", "pf-hint", "Belum ada sekolah. Tekan Tambah sekolah."));
        add.hidden = draft.sekolah.length >= MAX_SEKOLAH;
      }
      if (part === "sekolah") drawSchools();

      var msg = el("p", "pf-msg");
      form.appendChild(msg);
      window.YoshModal.open({
        title: TITLES[part] || "Maklumat ahli", subtitle: u.email, body: form,
        actions: [{ label: "Simpan", primary: true, onClick: function (m, btn) {
          btn.disabled = true; btn.textContent = "Menyimpan…"; msg.textContent = ""; msg.className = "pf-msg";
          var body = { action: "saveProfile", nama: u.name || "", namaPenuh: draft.namaPenuh, namaSingkatan: draft.namaSingkatan, telegram: draft.telegram,
                       alumni: draft.alumni, sekolah: flat(draft.sekolah) };
          if (draft.skills) {
            body.telefon = draft.telefon; body.tarikhLahir = draft.tarikhLahir;
            body.murabbi = draft.murabbi; body.kemahiran = draft.kemahiran;
          }
          if (body.sekolah.length > MAX_SEKOLAH) {
            msg.textContent = "Maksimum " + MAX_SEKOLAH + " amanah. Sekolah dengan dua tugas dikira dua; anda ada " + body.sekolah.length + ".";
            msg.className = "pf-msg is-bad";
            btn.disabled = false; btn.textContent = "Simpan";
            return;
          }
          Api.post(body)
            .then(function (d) { Api.memoPut(PROFILE_Q, d); data = normalise(d); paintList(); m.close(); loadHome(); })
            .catch(function (e) {
              msg.textContent = YoshErr(e); msg.className = "pf-msg is-bad";
              btn.disabled = false; btn.textContent = "Simpan";
            });
        } }]
      });
    }

    // the copy from this session is shown at once (the email is only in the key, so another account never sees it)
    paintList();
    loadHome();
    Api.fresh(PROFILE_Q, function (d, isCopy) {
      if (!isCopy && document.querySelector("dialog.ym[open]")) return;   // not under someone who is typing
      data = normalise(d); paintList();
    }).catch(function (e) { if (!data) paintList("Tidak dapat memuatkan profil. " + YoshErr(e)); });
    return sec;
  }

  var HELP = [
    ["Utama", "Tugas minggu ini, sekolah anda, mutarobbi anda dan program akan datang."],
    ["Sekolah", "Pilih cawangan, kemudian sekolah. Progress, Mingguan, CRM cikgu dan bahagian lain ada di situ."],
    ["Mutarobbi", "Pentajmikan: maklumat setiap mutarobbi ikut sekolah."],
    ["Planning Halaqah", "Planning setiap minggu ikut sekolah: tarikh, PIC, pengisi, tanam pancang dan CTA."],
    ["Profil", "Tanda sekolah yang diamanahkan. Utama dan senarai PR Officer atau Murabbi ikut apa yang anda tanda."],
    ["Simpan", "Dalam borang, perubahan hanya disimpan selepas anda tekan Simpan."]
  ];
  function openHelp() {
    if (!window.YoshModal) return;
    var box = el("dl", "pf-help");
    HELP.forEach(function (h) { box.appendChild(el("dt", null, h[0])); box.appendChild(el("dd", null, h[1])); });
    window.YoshModal.open({ title: "Cara guna portal", body: box });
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
    var top = el("div", "pf-top");   // roles, numbers and completeness: filled in by memberCard
    card.appendChild(top);
    root.appendChild(card);

    // (the "Yosh Junior · Bersama Membina Generasi" banner was removed 2026-12-02 so Maklumat ahli sits right under the card)
    // Maklumat ahli: names, alumni school and the schools they are given (saved per Google email on the server)
    root.appendChild(memberCard(u, role, top));

    // What used to be under "Lagi"
    root.appendChild(group("Menu", [
      // (Pentajmikan is the Mutarobbi tab in the bottom bar since 2026-12-02; Alumni moved here)
      row({ icon: "alumni", title: "Alumni", sub: "Alumni Back to School ikut cawangan", href: "/alumni" }),
      row({ icon: "rancangan", title: "Pembinaan", sub: "KPI tarbiyah mutarobbi", href: "/pembinaan" })
    ]));
    root.appendChild(group("Bantuan", [
      row({ icon: "chat", title: "Cara guna portal", sub: "Apa ada di setiap halaman", onClick: openHelp }),
      row({ icon: "panduan", title: "Panduan Legality", sub: "Level CRM dan fasa sekolah", href: "/legality/panduan" })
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
