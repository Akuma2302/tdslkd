// Checklist Legality (user side): pick a cawangan, pick a school, then view and update each part of
// that school's tab in the cawangan's Google Sheet, through src/services/legalityApi.js.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var API = Api.configured;
  var root = document.getElementById("root");
  var crumbs = document.getElementById("crumbs");
  var toastEl = document.getElementById("toast");

  // Column order of each section, matching SECTIONS in backend/apps-script/legality/Legality.gs.
  var COLS = {
    crm: [2, 3, 4, 5, 6, 7].concat(seq(8, 33), [34, 35]),   // B..G, H..AG (KPI + 20 ticks), AH Tarikh Lahir, AI 6 Sigma
    alumni: [2],
    program: [1, 2, 3, 4, 7],
    analisa: [1],
    planning: [1, 2],
    modul: [1, 2, 3, 4],
    peluang: [1, 2, 3]
  };
  // CRM value positions.
  // check..lahir-1 = the 20 checklist ticks (N..AG), lahir = Tarikh Lahir (AH, migration 008), sigma = 6 Sigma (AI, migration 009).
  var C = { entiti: 0, ada: 1, nama: 2, tel: 3, perm: 4, pic: 5, kat: 6, phase: 7, level: 8, tarikh: 9, nota: 10, video: 11, check: 12, lahir: 32, sigma: 33 };
  var SIGMA_HINT = "Siapa networking cikgu ini dan apa background mereka";
  function ticksOf(row) { return row.w.slice(C.check, C.lahir); }
  // Level CRM comes from the checklist ("[TEMPLATE] SEKOLAH_PIC", migration 007): the 20 ticks in order belong to
  // L1 = 1–4, L2 = 5–7, L3 = 8–12, L4 = 13–16, L5 = 17–20. A person is at level N once every tick of L1..N is
  // done. BLACKLIST is set by hand and is never replaced. Same rule in features/legality/legality-admin.js.
  // A sheet not yet moved to 20 ticks keeps the old 17 (2, 3, 5, 2, 5).
  var CRM_LEVELS_20 = [
    { n: 1, name: "Cikgu kenal kita", count: 4 },
    { n: 2, name: "Cikgu mula faham objektif yang kita bawakan", count: 3 },
    { n: 3, name: "Cikgu sokong program & selesa berinteraksi dengan kita", count: 5 },
    { n: 4, name: "Cikgu mula promosi program kita", count: 4 },
    { n: 5, name: "Cikgu bantu membuka peluang-peluang baru untuk kita", count: 4 }
  ];
  var CRM_LEVELS_17 = [
    { n: 1, name: "Cikgu kenal kita", count: 2 },
    { n: 2, name: "Cikgu mula faham objektif kita", count: 3 },
    { n: 3, name: "Cikgu sokong program dan selesa berinteraksi", count: 5 },
    { n: 4, name: "Cikgu mula promosi program kita", count: 2 },
    { n: 5, name: "Cikgu bantu buka peluang baru", count: 5 }
  ];
  // "Cara" (what the PIC does) from the same template: L1 per item, L2–L5 for the whole level.
  var CRM_HOW = {
    1: [
      ["Sudah ada nombor telefon", ["Calling pejabat untuk dapatkan nombor/email; pastikan reconfirm tentang program sekolah",
        "Dapatkan nombor daripada alumni/kenalan/mad’u sekolah tersebut dan save nombor terus",
        "Buat analisa personaliti (Choleric, Melancholic, Sanguine / Phlegmatic) dan sesuaikan PM mengikut personaliti"]],
      ["Sudah mula CRM (PM/Call)", ["PM, position-kan diri sebagai wakil Yosh (nama, course, universiti, dapat contact dari mana)",
        "Tanya khabar cikgu", "Beritahu tujuan PM",
        "Call dan maklumkan guru untuk kunjungan hormat: maklumkan pelaksanaan program kepimpinan dan akademik",
        "Email sekolah dan follow up tarikh meeting", "Keluarkan template untuk tarikh meeting",
        "Confirm dengan pihak sekolah tentang tarikh meeting (sekurang-kurangnya sehari sebelum)"]],
      ["Memperkenalkan wajihah amal", ["Jumpa cikgu dan bawa buah tangan (merchandise), cth. sejadah",
        "Kenalkan diri: course apa, belajar di mana, pencapaian (background)", "Borak tentang minat cikgu/sekolah (situasi semasa)",
        "Ceritakan program kita bersifat Youth Development “From Youth to Youth”: bimbing pelajar untuk kembali berbakti kepada masyarakat, terutamanya sekolah (Yosh & MyFundAction)",
        "Pastikan cikgu save nombor sebelum balik"]],
      ["Sudah add Facebook", ["Dapatkan Facebook cikgu dan add friend", "Buat virality di socmed & tag cikgu dan sekolah"]]
    ],
    2: ["Reply status/comment di posting cikgu", "Hantar quotes atau video TikTok/FB (motivasi / ilmu yang menarik)",
        "Hantar report program kepada cikgu secara informal (gambar, output, mohon doa)",
        "Maklum kepada cikgu yang di-CRM untuk kita beramah mesra dengan admin sekolah", "Bawa PGGP bantu tsiqohkan"],
    3: ["Bertanya soalan personal/keluarga secara offline (background family)", "Borak berkenaan pelajar & update cerita mad’u pada cikgu",
        "Hantar report program kepada cikgu secara informal (gambar, output, mohon doa)", "Beri hadiah semasa ziarah",
        "Ceritakan projek dakwah (QC4U, FSP, AGM)", "Dapatkan feedback cikgu & komen program"],
    4: ["Share impact program sekolah di status/posting FB", "Rakam feedback guru program sewaktu program",
        "Ceritakan program mega TDS untuk libatkan guru lain (cth. seminar SPM & LYF)", "Share video feedback program YOSH Junior (compile)"],
    5: ["Ceritakan projek dakwah (QC4U, FSP, AGM)", "Borak dan bertanya dengan sekolah tentang PIBG/Muafakat",
        "CRM cikgu seminggu sekali bersama cikgu program dan admin", "Wish hari perayaan"]
  };
  // The checklist titles of the open school (row 2 of its tab), without empty columns at the end.
  function crmChecks() {
    var h = ((state.school && state.school.kpi && state.school.kpi.headers) || []).slice(C.check - 6);
    while (h.length && !String(h[h.length - 1] || "").trim()) h.pop();
    return h;
  }
  function crmLevels() { return crmChecks().length === 17 ? CRM_LEVELS_17 : CRM_LEVELS_20; }
  function crmLevelOf(ticks) {
    var i = 0, level = 0, LV = crmLevels();
    for (var k = 0; k < LV.length; k++) {
      var L = LV[k], all = true;
      for (var j = 0; j < L.count; j++) if (ticks[i + j] !== true) all = false;
      i += L.count;
      if (!all) break;
      level = L.n;
    }
    return level;
  }
  // The value written to the Level CRM column ("L2"), or "" before L1; BLACKLIST stays.
  function crmLevelValue(row) {
    if (/blacklist/i.test(row.w[C.level] || "")) return row.w[C.level];
    var n = crmLevelOf(ticksOf(row));
    if (!n) return "";
    // use the sheet's own wording for that level ("L2", "Level 2"…) so its dropdown accepts it
    var opts = (state.school && state.school.kpi && state.school.kpi.level) || [];
    var re = new RegExp("^\\s*(l|level)\\s*" + n + "\\b", "i");
    return opts.filter(function (o) { return re.test(o); })[0] || "L" + n;
  }
  var SECTION_INFO = [
    { key: "crm", title: "CRM sekolah", short: "CRM" },
    { key: "alumni", title: "Alumni sekolah", short: "Alumni" },
    { key: "program", title: "Program yang telah berjalan", short: "Program" },
    { key: "analisa", title: "Analisis situasi semasa", short: "Analisis" },
    { key: "planning", title: "Perancangan Legality", short: "Perancangan" },
    { key: "modul", title: "Modul program tahun depan", short: "Modul" },
    { key: "peluang", title: "Peluang lain tahun depan", short: "Peluang" }
  ];

  // Shown in the top zone, in this order, under the progress cards; the rest stay under "Data sekolah".
  var TOP_SECTIONS = ["planning", "analisa"];
  function sectionInfo(key) { return SECTION_INFO.filter(function (s) { return s.key === key; })[0]; }

  var state = { cawangan: null, sekolah: null, school: null, dirty: {} };

  function seq(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }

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

  function message(title, body, tone) {
    root.textContent = "";
    var box = el("div", "borang-card borang-message" + (tone ? " " + tone : ""));
    box.appendChild(el("h2", "borang-message-title", title));
    if (body) box.appendChild(el("p", null, body));
    root.appendChild(box);
    return box;
  }

  var toastTimer;
  function toast(msg, tone) {
    toastEl.textContent = msg;
    toastEl.className = "lg-toast" + (tone ? " " + tone : "");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3500);
  }

  // ---------- API (src/services/legalityApi.js) ----------

  var getKod = Api.getKod, setKod = Api.setKod, get = Api.get, post = Api.post;

  // ---------- Show the last copy at once, then refresh quietly ----------
  // Each school list / school page is kept in this browser. On the next visit it is drawn straight away and
  // replaced when the fresh copy arrives (unless the person has started editing).
  function memoKey(q) { return "legality:memo:" + q.action + ":" + (q.cawangan || "") + ":" + (q.sekolah || ""); }
  function memoGet(q) {
    try { var s = localStorage.getItem(memoKey(q)); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function memoPut(q, d) {
    try { localStorage.setItem(memoKey(q), JSON.stringify(d)); } catch (e) {}
  }
  // ---------- Saving without waiting ----------
  // Progress semasa, PIC and Fasa are shown as saved at once and sent in the background; if the server refuses,
  // undo() puts the edit back as unsaved and the reason is shown. After every save the copy kept in this browser
  // is updated, and a few seconds later the school is read once quietly so the server cache is warm again.
  var pendingSaves = 0, warmTimer = 0;
  function schoolQ() { return { action: "school", cawangan: state.cawangan, sekolah: state.sekolah }; }
  function saved(q, school) {
    if (school) memoPut(q, school);
    clearTimeout(warmTimer);
    warmTimer = setTimeout(function () {
      if (pendingSaves) return;
      get(q).then(function (d) { memoPut(q, d); }).catch(function () {});
    }, 4000);
  }
  function bgSave(body, onOk, undo) {
    var q = schoolQ(), school = state.school;
    pendingSaves++;
    return post(body)
      .then(function (d) { if (onOk) onOk(d); saved(q, school); })
      .catch(function (e) {
        if (undo) undo(e);   // back to "Belum disimpan", whatever the reason
        if (e && e.kod) { relogin(); return; }
        toast("Belum disimpan. " + YoshErr(e), "warn");
      })
      .then(function () { pendingSaves--; });
  }
  // The access code was refused while saving (changed by admin, or this browser lost it): ask for it again over
  // the page, keeping everything typed; afterwards the person presses Simpan again.
  function relogin() {
    if (!window.YoshGate) { toast("Kod akses tidak sah. Muat semula halaman dan masukkan kod.", "warn"); return; }
    window.YoshGate.show("Sesi tamat. Masukkan kod akses semula — apa yang anda isi tidak hilang.");
    window.YoshGate.ready(function () {
      toast("Anda sudah log masuk semula. Tekan Simpan sekali lagi untuk bahagian yang bertanda Belum disimpan.", "ok");
    });
  }

  // ---------- Pre-load the school pages ----------
  // When a cawangan's school list is shown, every school page of it is fetched quietly (two at a time) and kept in
  // this browser, so opening any school is instant. At most once an hour per cawangan on this device; skipped when
  // the browser asks to save data. The server answers these from its warm cache (warmCache trigger).
  var PREFETCH_EVERY = 60 * 60 * 1000, prefetching = {};
  function prefetchSchools(cawangan, names) {
    var key = "legality:prefetch:" + cawangan, last = 0;
    try { last = +(localStorage.getItem(key) || 0); } catch (e) {}
    if (prefetching[cawangan] || Date.now() - last < PREFETCH_EVERY) return;
    if (navigator.connection && navigator.connection.saveData) return;
    prefetching[cawangan] = true;
    var queue = names.slice(), running = 0, ok = 0;
    function next() {
      if (!queue.length) {
        if (!running) {
          prefetching[cawangan] = false;
          if (ok) { try { localStorage.setItem(key, String(Date.now())); } catch (e) {} }
        }
        return;
      }
      var q = { action: "school", cawangan: cawangan, sekolah: queue.shift() };
      running++;
      get(q).then(function (d) { memoPut(q, d); ok++; }).catch(function () {})
        .then(function () { running--; next(); });
    }
    next(); next();
  }

  var refreshPill = null;
  function refreshing(on) {
    if (on && !refreshPill) {
      refreshPill = el("div", "lg-refreshing", "Mengemas kini…");
      refreshPill.setAttribute("role", "status");
      document.body.appendChild(refreshPill);
    } else if (!on && refreshPill) { refreshPill.remove(); refreshPill = null; }
  }
  // draw(d, fromMemo) renders the page; returns nothing. The fresh copy is drawn only if it differs from what is
  // shown, the person is still on the same page, and nothing has been edited yet.
  function load(q, statusText, draw) {
    var here = location.hash;
    var memo = memoGet(q);
    refreshing(false);
    if (memo) { draw(memo, true); refreshing(true); }
    else { root.textContent = ""; root.appendChild(el("p", "borang-status", statusText)); }
    get(q).then(function (d) {
      if (location.hash !== here) return;
      refreshing(false);
      memoPut(q, d);
      if (memo && JSON.stringify(memo) === JSON.stringify(d)) return;
      if (pendingSaves) return;   // a save of this page is still on its way; its own result is what counts
      if (memo && anyDirty()) { toast("Sekolah ini baru dikemas kini di tempat lain. Simpan perubahan anda, kemudian muat semula halaman.", "warn"); return; }
      var typing = document.activeElement;
      if (memo && typing && root.contains(typing) && /^(INPUT|TEXTAREA|SELECT)$/.test(typing.tagName) && typing.value) return;   // do not wipe what is being typed
      var y = window.scrollY;
      draw(d, false);
      if (memo) window.scrollTo(0, y);
    }).catch(function (e) {
      refreshing(false);
      if (location.hash !== here) return;
      if (memo && !(e && e.kod)) { toast("Tidak dapat mengemas kini. Data yang dipaparkan mungkin lama.", "warn"); return; }
      fail(e);
    });
  }

  function askKod(wrong) {
    // The login screen (components/gate.js) handles the code; fall back to an inline box without it.
    if (window.YoshGate) { root.textContent = ""; window.YoshGate.show(wrong ? "Kod akses telah ditukar. Masukkan kod baru." : ""); window.YoshGate.ready(route); return; }
    root.textContent = "";
    var card = el("section", "borang-card");
    card.appendChild(el("h2", "borang-section", "Kod akses"));
    card.appendChild(el("p", "lg-lead", "Masukkan kod akses Unit Legality. Anda hanya perlu memasukkannya sekali pada peranti ini."));
    var f = el("div", "borang-field");
    var input = el("input", "borang-input");
    input.id = "kodAkses";
    input.autocomplete = "off";
    input.autocapitalize = "characters";
    input.spellcheck = false;
    var lab = el("label", "borang-label", "Kod akses");
    lab.htmlFor = input.id;
    var err = el("p", "borang-error", wrong ? "Kod tidak sah. Semak dengan pentadbir Unit Legality." : "");
    f.appendChild(lab); f.appendChild(input); f.appendChild(err);
    card.appendChild(f);
    var go = button("borang-submit lg-btn-sm", "Masuk", submit);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    function submit() {
      var k = input.value.trim().toUpperCase();
      if (!k) { err.textContent = "Masukkan kod akses."; return; }
      setKod(k);
      route();
    }
    var actions = el("div", "lg-actions");
    actions.appendChild(go);
    card.appendChild(actions);
    root.appendChild(card);
    // Wait for the intro to close before taking keyboard focus.
    if (document.body.classList.contains("locked")) window.addEventListener("yosh:introclosed", function () { input.focus(); }, { once: true });
    else input.focus();
  }

  // ---------- Routing: #/ · #/CAWANGAN · #/CAWANGAN/SEKOLAH ----------

  function hashParts() {
    var parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent).filter(String);
    return parts[0] === "cari" ? [] : parts;   // #/cari: the first screen with the search box focused
  }
  // The school in the address is the one already on screen (only the part changed): no reload needed
  function sameSchoolShown() {
    var p = hashParts();
    return !!(state.school && p[0] && p[1] && p[0] === state.cawangan && p[1] === state.sekolah && document.getElementById("sc-head"));
  }
  function route() {
    var parts = hashParts();
    state.person = parts[2] === "crm" && parts[3] ? parts[3] : null;   // #/CAW/SEKOLAH/crm/<row>: profile of one cikgu
    if (sameSchoolShown()) { state.part = parts[2] || null; return showView(); }
    state.cawangan = parts[0] || null;
    if ((parts[1] || null) !== state.sekolah) state.todoOpen = false;   // a new school shows the first three of Perlu tindakan
    state.sekolah = parts[1] || null;
    state.part = parts[2] || null;
    renderCrumbs();
    if (!API) {
      message("Borang belum disambungkan", "Pentadbir perlu memasukkan pautan Apps Script Legality dalam src/config/config.js. Lihat backend/apps-script/legality/README.md.", "warn");
      return;
    }
    if (!getKod()) return askKod(false);
    if (!state.cawangan) return showCawangan();
    if (!state.sekolah) return showSchools();
    return showSchool();
  }

  function leaveAsk() {
    return window.YoshModal.confirm({ title: "Tinggalkan tanpa simpan?", text: "Ada perubahan yang belum disimpan. Ia akan hilang jika anda keluar.",
                                      ok: "Tinggalkan", cancel: "Teruskan edit", danger: true });
  }
  function go(hash) {
    // within the same school (menu ↔ a part) nothing is left behind: just move
    var t = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent).filter(String);
    if (state.school && t[0] === state.cawangan && t[1] === state.sekolah && document.getElementById("sc-head")) { location.hash = hash; return; }
    if (anyDirty()) {
      leaveAsk().then(function (yes) { if (yes) { state.dirty = {}; location.hash = hash; } });
      return;
    }
    location.hash = hash;
  }

  // moving between a school's menu and its parts keeps what was typed; leaving the school does not
  window.addEventListener("hashchange", function () {
    if (!sameSchoolShown()) {
      if (anyDirty() && document.getElementById("sc-head")) {   // e.g. the browser's Back: ask first
        var to = location.hash;
        history.replaceState(null, "", schoolHash(state.part));
        leaveAsk().then(function (yes) { if (yes) { state.dirty = {}; location.hash = to; } });
        return;
      }
      state.dirty = {};
    }
    route();
  });
  window.addEventListener("beforeunload", function (e) {
    if (anyDirty() || pendingSaves) { e.preventDefault(); e.returnValue = ""; }   // edits, or a save still being sent
  });

  function anyDirty() { return Object.keys(state.dirty).some(function (k) { return state.dirty[k]; }); }

  function renderCrumbs() {
    crumbs.textContent = "";
    var items = [["Cawangan", "#/"]];
    if (state.cawangan) items.push([window.YoshCaw(state.cawangan), "#/" + encodeURIComponent(state.cawangan)]);
    if (state.sekolah) items.push([state.sekolah, state.part ? schoolHash() : null]);
    if (state.sekolah && state.part) items.push([partLabel(state.part), state.person ? schoolHash("crm") : null]);
    if (state.person) items.push(["Profil Cikgu", null]);
    items.forEach(function (it, i) {
      if (i) crumbs.appendChild(el("span", "lg-crumb-sep", "›"));
      if (it[1] && i < items.length - 1) {
        var a = el("a", "lg-crumb", it[0]);
        a.href = it[1];
        a.addEventListener("click", function (e) { e.preventDefault(); go(it[1]); });
        crumbs.appendChild(a);
      } else {
        crumbs.appendChild(el("span", "lg-crumb is-current", it[0]));
      }
    });
  }

  // ---------- Step 1: cawangan ----------

  // ---------- App-style pieces (rows, search) shared by the list screens ----------
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  function shell(titleText, back) {
    if (!window.YoshShell) return;
    window.YoshShell.setTabs(null);
    window.YoshShell.setTitle(titleText, back ? function () { go(back); } : null);
  }
  function appRow(titleText, sub, onClick, opts) {
    opts = opts || {};
    var r = button("app-row" + (opts.disabled ? " is-soon" : ""), null, opts.disabled ? null : onClick);
    if (opts.disabled) r.disabled = true;
    var txt = el("span", "app-row-text");
    txt.appendChild(el("span", "app-row-title", titleText));
    if (sub) txt.appendChild(el("span", "app-row-sub", sub));
    r.appendChild(txt);
    if (opts.tag) r.appendChild(el("span", "app-row-tag", opts.tag));
    if (!opts.disabled) { var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch); }
    return r;
  }
  function searchBox(placeholder) {
    var wrap = el("label", "app-search");
    wrap.appendChild(icon("cari"));
    var input = el("input");
    input.type = "search";
    input.placeholder = placeholder;
    input.setAttribute("aria-label", placeholder);
    input.autocomplete = "off";
    wrap.appendChild(input);
    wrap.input = input;
    return wrap;
  }
  function openSchool(cawangan, name) {
    try { localStorage.setItem("legality:cawangan", cawangan); } catch (e) {}
    go("#/" + encodeURIComponent(cawangan) + "/" + encodeURIComponent(name));
  }

  // Every school of every ready cawangan, for the search on the first screen (names only, cached on the server).
  var allSchools = null;
  function loadAllSchools(cawangan) {
    if (allSchools) return allSchools;
    allSchools = Promise.all(cawangan.filter(function (c) { return c.ready; }).map(function (c) {
      var q = { action: "schoolList", cawangan: c.id };
      var memo = memoGet(q);
      var fresh = get(q).then(function (d) { memoPut(q, d); return d; });
      return (memo ? Promise.resolve(memo) : fresh).then(function (d) {
        return (d.schools || []).map(function (n) { return { cawangan: c.id, name: n }; });
      }).catch(function () { return []; });
    })).then(function (lists) { return [].concat.apply([], lists); });
    allSchools.catch(function () { allSchools = null; });
    return allSchools;
  }

  function showCawangan() {
    shell(null);
    load({ action: "cawangan" }, "Memuatkan…", function (d) {
      root.textContent = "";
      root.appendChild(el("h1", "app-h1", "Sekolah"));
      root.appendChild(el("p", "app-lead", "Urus dan pantau sekolah dengan lebih mudah."));

      // Search across all cawangan
      var box = searchBox("Cari sekolah, contoh: SAS");
      root.appendChild(box);
      var results = el("div", "app-list app-results");
      results.hidden = true;
      root.appendChild(results);
      function find() {
        var q = box.input.value.trim().toLowerCase();
        results.hidden = !q;
        list.hidden = !!q;
        label.hidden = !!q;
        stats.hidden = !!q;
        if (!q) return;
        results.textContent = "";
        results.appendChild(el("p", "app-empty", "Mencari…"));
        loadAllSchools(d.cawangan).then(function (all) {
          if (box.input.value.trim().toLowerCase() !== q) return;
          results.textContent = "";
          var hits = all.filter(function (s) { return s.name.toLowerCase().indexOf(q) > -1; }).slice(0, 30);
          hits.forEach(function (s) { results.appendChild(appRow(s.name, null, function () { openSchool(s.cawangan, s.name); }, { tag: window.YoshCaw(s.cawangan) })); });
          if (!hits.length) results.appendChild(el("p", "app-empty", "Tiada sekolah sepadan. Pilih cawangan di bawah untuk menambah sekolah."));
        });
      }
      box.input.addEventListener("input", find);
      box.input.addEventListener("focus", function () { loadAllSchools(d.cawangan); }, { once: true });

      // Stat cards: schools in all cawangan, and cawangan ready (numbers fill in once the school lists are in)
      var stats = el("div", "sk-stats");
      function statCard(cls, ic, label) {
        var c = el("div", "sk-stat " + cls);
        var i = el("span", "sk-stat-icon"); i.appendChild(icon(ic)); c.appendChild(i);
        var t = el("span", "sk-stat-text");
        var n = el("span", "sk-stat-n", "…");
        t.appendChild(n);
        t.appendChild(el("span", "sk-stat-label", label));
        c.appendChild(t);
        stats.appendChild(c);
        return n;
      }
      var nAll = statCard("", "sekolah", "Jumlah sekolah");
      var nCaw = statCard("is-alt", "rancangan", "Cawangan aktif");
      nCaw.textContent = String(d.cawangan.filter(function (c) { return c.ready; }).length);
      root.appendChild(stats);

      var label = el("p", "app-label", "Senarai cawangan");
      root.appendChild(label);
      var list = el("div", "app-list sk-cawangan");
      var pills = {};
      d.cawangan.forEach(function (c) {
        var r = appRow(window.YoshCaw(c.id), c.ready ? null : "Belum disediakan", function () {
          try { localStorage.setItem("legality:cawangan", c.id); } catch (e) {}
          go("#/" + encodeURIComponent(c.id));
        }, { disabled: !c.ready });
        var pin = el("span", "app-row-icon sk-pin"); pin.appendChild(icon("pin"));
        r.insertBefore(pin, r.firstChild);
        if (c.ready) {
          var pill = el("span", "sk-count", "…");
          r.insertBefore(pill, r.querySelector(".app-row-go"));
          pills[c.id] = pill;
        }
        list.appendChild(r);
      });
      root.appendChild(list);
      loadAllSchools(d.cawangan).then(function (all) {
        var per = {};
        all.forEach(function (s) { per[s.cawangan] = (per[s.cawangan] || 0) + 1; });
        nAll.textContent = String(all.length);
        Object.keys(pills).forEach(function (k) { pills[k].textContent = (per[k] || 0) + " sekolah"; });
      });
      if (location.hash === "#/cari") setTimeout(function () { box.input.focus(); }, 50);
    });
  }

  // ---------- Step 2: schools ----------

  function showSchools() {
    if (saveBar) { saveBar.remove(); saveBar = null; document.body.classList.remove("has-savebar"); }
    shell(window.YoshCaw(state.cawangan), "#/");
    load({ action: "schools", cawangan: state.cawangan }, "Memuatkan sekolah " + window.YoshCaw(state.cawangan) + "…", function (d) {
      root.textContent = "";
      root.appendChild(el("h1", "app-h1", window.YoshCaw(d.cawangan)));
      root.appendChild(el("p", "app-lead", d.schools.length + " sekolah"));

      var box = searchBox("Cari sekolah di " + window.YoshCaw(d.cawangan));
      var search = box.input;
      root.appendChild(box);
      // The add-school form opens at the end of the list ("+ Tambah sekolah").
      var addCard = addSchoolCard(d.cawangan, d.schools);
      addCard.hidden = true;
      var addBtn = button("app-row app-row-add", null, function () {
        addCard.hidden = !addCard.hidden;
        if (!addCard.hidden) { addCard.querySelector("input").focus(); addCard.scrollIntoView({ behavior: "smooth", block: "center" }); }
      });
      var plus = el("span", "app-row-icon"); plus.appendChild(icon("tambah"));
      addBtn.appendChild(plus);
      addBtn.appendChild(el("span", "app-row-title", "Tambah sekolah"));

      var grid = el("div", "app-list");
      function draw() {
        grid.textContent = "";
        var q = search.value.trim().toLowerCase();
        var shown = d.schools.filter(function (s) { return !q || s.name.toLowerCase().indexOf(q) > -1; });
        shown.forEach(function (s) {
          grid.appendChild(appRow(s.name, (d.fasaMax ? "Fasa " + (s.fasa || 0) + " · " : "") + (s.people ? s.people + " orang CRM" : "Belum ada CRM"),
            function () { go("#/" + encodeURIComponent(d.cawangan) + "/" + encodeURIComponent(s.name)); }));
        });
        if (!shown.length) grid.appendChild(el("p", "app-empty", d.schools.length ? "Tiada sekolah sepadan." : "Belum ada sekolah untuk cawangan ini."));
        grid.appendChild(addBtn);
      }
      search.addEventListener("input", draw);
      draw();
      root.appendChild(grid);
      root.appendChild(addCard);
      // Opened from the Program form's "+ Tambah sekolah": open the add form, with the typed name if any.
      var want = new URLSearchParams(location.search).get("tambah");
      if (want !== null) {
        history.replaceState(null, "", location.pathname + location.hash);
        addBtn.click();
        if (want && want !== "1") addCard.querySelector("input").value = want.toUpperCase().slice(0, 40);
        addCard.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      prefetchSchools(d.cawangan, d.schools.map(function (s) { return s.name; }));
    });
  }

  function addSchoolCard(cawangan, schools) {
    var card = el("div", "lg-addbox");
    var f = el("div", "borang-field");
    var lab = el("label", "borang-label", "Nama ringkas sekolah (contoh: SMKA JB)");
    var input = el("input", "borang-input");
    input.id = "newSchool";
    input.maxLength = 40;
    lab.htmlFor = input.id;
    var err = el("p", "borang-error");
    f.appendChild(lab); f.appendChild(input); f.appendChild(err);
    f.appendChild(el("p", "borang-hint", "Tab baru dibuat dalam sheet " + window.YoshCaw(cawangan) + " daripada template, dan terus muncul dalam CRM & Program."));
    card.appendChild(f);
    var add = button("borang-submit lg-btn-sm", "Tambah sekolah", function () {
      var name = input.value.trim().toUpperCase();
      err.textContent = "";
      if (!name) { err.textContent = "Masukkan nama sekolah."; input.focus(); return; }
      if (schools.some(function (s) { return s.name === name; })) { err.textContent = "Sekolah ini sudah ada."; return; }
      add.disabled = true; add.textContent = "Menambah…";
      post({ action: "addSchool", cawangan: cawangan, sekolah: name }).then(function (d) {
        toast("Sekolah " + d.sekolah + " ditambah.", "ok");
        go("#/" + encodeURIComponent(cawangan) + "/" + encodeURIComponent(d.sekolah));
      }).catch(function (e) {
        err.textContent = YoshErr(e);
        add.disabled = false; add.textContent = "Tambah sekolah";
      });
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); add.click(); } });
    var actions = el("div", "lg-actions");
    actions.appendChild(add);
    card.appendChild(actions);
    return card;
  }

  // ---------- Step 3: one school ----------

  function showSchool() {
    load({ action: "school", cawangan: state.cawangan, sekolah: state.sekolah }, "Memuatkan " + state.sekolah + "…", function (d) {
      state.school = d;
      state.dirty = {};
      root.textContent = "";
      shell(window.YoshCaw(d.cawangan), "#/" + encodeURIComponent(d.cawangan));

      // School menu (#/CAW/SEKOLAH): header card (school mark, name, nama penuh, Fasa / Status, PIC), action
      // buttons, Progress keseluruhan, Perlu tindakan and a grid of tiles, one per part. A tile opens that part on
      // its own screen (#/CAW/SEKOLAH/<part>). Everything is built once; moving between the menu and the parts only
      // shows / hides, so nothing typed is lost (since 2026-12-02).
      var head = el("header", "sc-head");
      head.id = "sc-head";
      root.appendChild(head);
      var stats = el("div", "sc-stats");
      stats.id = "sc-stats";
      root.appendChild(stats);
      var summary = el("section", "sc-todo");
      summary.id = "sec-ringkasan";
      root.appendChild(summary);
      var cards = el("div", "sc-cards");
      cards.id = "sc-cards";
      root.appendChild(cards);
      var tiles = el("section", "sc-tiles");
      tiles.id = "sc-tiles";
      root.appendChild(tiles);
      var partNav = el("nav", "sc-partnav");
      partNav.id = "sc-partnav";
      partNav.setAttribute("aria-label", "Bahagian lain");
      root.appendChild(partNav);
      var secs = el("div", "sc-secs");
      root.appendChild(secs);
      var person = el("div", "crm-profile");
      person.id = "sc-person";
      person.hidden = true;
      root.appendChild(person);
      function add(card, key) { secs.appendChild(foldable(card, key)); }

      if (d.progress) add(noteCard(d.progress.note || { text: "", updated: "" }), "semasa");
      if (d.weekly) add(weeklyCard(d.weekly), "mingguan");
      if (d.fasa) add(fasaCard(d.fasa), "progress");
      add(picCard(d.pic || []), "pic");
      add(sectionCard(sectionInfo("crm")), "crm");
      add(sectionCard(sectionInfo("alumni")), "alumni");
      ["planning", "analisa", "program", "modul", "peluang"].forEach(function (k) { add(sectionCard(sectionInfo(k)), k); });

      var sn = schoolNav();
      sn.id = "sc-schoolnav";
      root.appendChild(sn);

      buildTiles();
      buildNav();
      buildSaveBar();
      schoolChanged();
      showView();
      loadMurabbi();
      loadHalaqah();
    });
  }

  // ---------- School menu (tiles) and one part per screen ----------
  // Grouped by who fills them in and when: [who, when, parts]. The order is fixed (so a tile is always in the same
  // place); what is late is marked red on its tile.
  var PART_GROUPS = [
    ["Murabbi isi", "Planning setiap week, Alumni bila ada maklumat baru.", [["halaqah", "Planning Halaqah"], ["alumni", "Alumni"]]],
    ["PR Officer isi setiap minggu", "Kemas kini sebelum hujung minggu.", [["semasa", "Progress"], ["mingguan", "Mingguan"], ["crm", "CRM"]]],
    ["PR Officer isi bila ada perubahan", "PIC dikemas kini oleh ahli sendiri dalam Profil.", [["progress", "Fasa"], ["planning", "Perancangan"], ["program", "Program"],
      ["peluang", "Peluang"], ["analisa", "Analisis"], ["modul", "Modul"], ["pic", "PIC"]]]
  ];
  var PARTS = PART_GROUPS.reduce(function (all, g) { return all.concat(g[2]); }, []).filter(function (p) { return p[0] !== "halaqah"; });
  function partsHere() { return PARTS.filter(function (p) { return document.getElementById("sec-" + p[0]); }); }
  function partLabel(key) { var p = PARTS.filter(function (x) { return x[0] === key; })[0]; return p ? p[1] : key; }
  function schoolHash(part) {
    return "#/" + encodeURIComponent(state.cawangan) + "/" + encodeURIComponent(state.sekolah) + (part ? "/" + encodeURIComponent(part) : "");
  }
  // Short line under a tile
  function tileSub(key) {
    var d = state.school;
    switch (key) {
      case "semasa": var ni = noteInfo(); return ni.has ? agoText(ni.note.updated) : "Belum ditulis";
      case "mingguan": var w = d.weekly; return w ? w.items.filter(function (it) { return it.done; }).length + "/" + w.items.length + " ditanda" : "";
      case "progress": return d.fasa ? fasaLevel(d.fasa.phases, d.fasa.values) + "/" + d.fasa.phases.length : "";
      case "pic": var n = prPeople().length, nm = schoolMurabbi();
        return (n ? n + " PR" : "Tiada PR") + (nm ? " · " + (nm.length ? nm.length + " murabbi" : "tiada murabbi") : "");
      case "crm": return crmCounts().people + " orang";
      case "alumni": var na = rowsOf("alumni").length ? parseAlumni(rowsOf("alumni")[0].v[0]).length : 0; return na ? na + " alumni" : "Tiada";
      case "planning": return planningFilled() ? countRows("planning", 0) + " perkara" : "Kosong";
      case "peluang": return peluangFilled() ? countRows("peluang", 0) + " peluang" : "Kosong";
      default: var c = countRows(key, 0); return c ? c + (key === "program" ? " program" : " baris") : "Kosong";
    }
  }
  function buildTiles() {
    var box = document.getElementById("sc-tiles");
    if (!box) return;
    box.textContent = "";
    box.appendChild(el("p", "sc-tiles-title", "Bahagian sekolah"));
    function tile(p) {
      if (p[0] === "halaqah") return halaqahTile();
      var t = button("sc-tile", null, function () { location.hash = schoolHash(p[0]); });
      t.dataset.key = p[0];
      var ic = el("span", "sc-tile-ic");
      ic.appendChild(icon(SEC_ICON[p[0]] || "panduan"));
      t.appendChild(ic);
      t.appendChild(el("span", "sc-tile-label", p[1]));
      t.appendChild(el("span", "sc-tile-sub"));
      t.appendChild(el("span", "sc-tile-flag", "!"));   // needs action: not shown by colour alone
      return t;
    }
    // Planning mingguan of this school: a page of its own (/planning), not a part of this one
    function halaqahTile() {
      var pl = el("a", "sc-tile is-link"), pic = el("span", "sc-tile-ic");
      pl.href = "/planning" + schoolHash();
      pic.appendChild(icon("minggu"));
      pl.appendChild(pic);
      pl.appendChild(el("span", "sc-tile-label", "Planning Halaqah"));
      pl.appendChild(el("span", "sc-tile-sub", "Ikut week"));
      return pl;
    }
    var here = partsHere();
    PART_GROUPS.forEach(function (g) {
      var list = g[2].filter(function (p) { return p[0] === "halaqah" || here.indexOf(PARTS.filter(function (x) { return x[0] === p[0]; })[0]) > -1; });
      if (!list.length) return;
      box.appendChild(el("p", "sc-tiles-group", g[0]));
      box.appendChild(el("p", "sc-tiles-when", g[1]));
      var grid = el("div", "sc-tile-grid");
      list.forEach(function (p) { grid.appendChild(tile(p)); });
      box.appendChild(grid);
    });
    paintTiles();
  }
  function paintTiles() {
    root.querySelectorAll(".sc-tile:not(.is-link)").forEach(function (t) {
      var k = t.dataset.key;
      var st = sectionStatus(k);
      // Fasa is "to do" until 10/10: not a warning on the menu (only when edited and not yet saved)
      if (k === "progress" && st === "warn" && !state.dirty.progress) st = "";
      t.className = "sc-tile " + st;
      t.querySelector(".sc-tile-sub").textContent = tileSub(k);
      t.setAttribute("aria-label", partLabel(k) + ": " + tileSub(k) + (st === "bad" ? " (perlu tindakan)" : st === "warn" ? " (belum lengkap)" : ""));
    });
  }
  // The open cikgu profile, drawn by the CRM part (RENDER.crm) from its own rows, unsaved changes included
  function paintPerson() {
    var host = document.getElementById("sc-person");
    if (host && state.person && state.crmProfile) state.crmProfile(host, state.person);
  }
  var shownPart = null, listY = 0;
  // Shows the school menu, or one part (state.part) with links to the parts before and after it
  function showView() {
    if (!document.getElementById("sc-head")) return;
    var part = state.part && document.getElementById("sec-" + state.part) ? state.part : null;
    var person = part === "crm" ? state.person : null, back = !person && !document.getElementById("sc-person").hidden && part === "crm";
    if (person && shownPart === "crm") listY = window.scrollY;   // so "back" returns to the same place in the list
    shownPart = part;
    ["sc-head", "sc-stats", "sec-ringkasan", "sc-cards", "sc-tiles", "sc-schoolnav"].forEach(function (id) {
      var n = document.getElementById(id); if (n) n.hidden = !!part;
    });
    var secs = root.querySelector(".sc-secs");
    secs.classList.toggle("is-single", !!part);
    secs.hidden = !part || !!person;
    var host = document.getElementById("sc-person");
    host.hidden = !person;
    if (person) paintPerson(); else host.textContent = "";
    secs.querySelectorAll(":scope > .borang-card").forEach(function (c) {
      var on = part && c.id === "sec-" + part;
      c.hidden = !on;
      if (on && c.openFold) c.openFold();
    });
    var nav = document.getElementById("sc-partnav");
    nav.textContent = "";
    nav.hidden = !part;
    if (person) {
      var toList = el("a", "sc-partnav-menu", "‹ Senarai CRM");
      toList.href = schoolHash("crm");
      nav.appendChild(toList);
      shell("Profil Cikgu", schoolHash("crm"));
    } else if (part) {
      var list = partsHere(), i = list.map(function (p) { return p[0]; }).indexOf(part);
      var menu = el("a", "sc-partnav-menu", "‹ Menu");
      menu.appendChild(el("span", "sc-partnav-school", state.sekolah));   // hidden on phones: it is in the title above
      menu.href = schoolHash();
      nav.appendChild(menu);
      var pn = el("div", "sc-partnav-pn");
      if (i > 0) { var a = el("a", "sc-partnav-link", "‹ " + list[i - 1][1]); a.href = schoolHash(list[i - 1][0]); pn.appendChild(a); }
      if (i < list.length - 1) { var b = el("a", "sc-partnav-link", list[i + 1][1] + " ›"); b.href = schoolHash(list[i + 1][0]); pn.appendChild(b); }
      nav.appendChild(pn);
      shell(partLabel(part) + " · " + state.sekolah, schoolHash());
    } else {
      shell(window.YoshCaw(state.cawangan), "#/" + encodeURIComponent(state.cawangan));
      paintTiles();
    }
    renderCrumbs();
    window.scrollTo(0, back ? listY : 0);
  }

  // ---------- School page parts (folding cards, one icon each) ----------
  var SEC_ICON = { semasa: "panduan", mingguan: "minggu", progress: "simpan", pic: "pr", crm: "cikgu", alumni: "alumni",
                   planning: "rancangan", analisa: "cari", program: "hantar", modul: "panduan", peluang: "pin" };

  // ---------- Floating save bar: shown while any part has unsaved changes ----------
  // Nothing is saved by itself. Lists (CRM, Alumni, Perancangan, Program, Modul, Peluang) are saved with Simpan in the
  // entry's own form; Progress, Fasa and Analisis with this bar. Each part's own Simpan button is not shown (style.css):
  // the bar and the forms press it.
  var SAVE_LABELS = { semasa: "Progress semasa", progress: "Fasa", pic: "PR Officer", crm: "CRM", alumni: "Alumni",
                      program: "Program", analisa: "Analisis", planning: "Perancangan", modul: "Modul", peluang: "Peluang" };
  var saveBar = null;
  function dirtyKeys() { return Object.keys(state.dirty).filter(function (k) { return state.dirty[k]; }); }
  function buildSaveBar() {
    if (saveBar) saveBar.remove();
    saveBar = el("div", "lg-savebar");
    saveBar.setAttribute("role", "region");
    saveBar.setAttribute("aria-label", "Perubahan belum disimpan");
    var text = el("span", "lg-savebar-text");
    var undo = button("lg-savebar-undo", "Buang", function () {
      var keys = dirtyKeys();
      if (!keys.length) return;
      window.YoshModal.confirm({ title: "Buang perubahan?",
        text: "Perubahan yang belum disimpan dalam " + keys.map(function (k) { return SAVE_LABELS[k] || k; }).join(", ") + " akan hilang.",
        ok: "Buang perubahan", cancel: "Teruskan edit", danger: true }).then(function (yes) {
        if (!yes) return;
        state.dirty = {};
        showSchool();
      });
    });
    var all = button("lg-savebar-save", "Simpan semua", function () {
      dirtyKeys().forEach(function (k) {
        var b = document.querySelector("#sec-" + k + " .lg-actions .borang-submit");
        if (b && !b.disabled) b.click();
      });
    });
    var btns = el("div", "lg-savebar-btns");
    btns.appendChild(undo);
    btns.appendChild(all);
    saveBar.appendChild(text);
    saveBar.appendChild(btns);
    saveBar.paint = function () {
      // a part whose save is on its way is not "belum disimpan"
      var keys = dirtyKeys().filter(function (k) { var c = document.getElementById("sec-" + k); return !c || !c.classList.contains("is-saving"); });
      saveBar.classList.toggle("is-on", keys.length > 0);
      document.body.classList.toggle("has-savebar", keys.length > 0);
      all.textContent = keys.length > 1 ? "Simpan semua" : "Simpan";
      text.textContent = keys.length + " bahagian belum disimpan · " + keys.map(function (k) { return SAVE_LABELS[k] || k; }).join(", ");
    };
    document.body.appendChild(saveBar);
    saveBar.paint();
  }
  function paintSaveBar() { if (saveBar && document.body.contains(saveBar)) saveBar.paint(); }
  document.addEventListener("input", function () { setTimeout(paintSaveBar); });
  document.addEventListener("change", function () { setTimeout(paintSaveBar); });
  document.addEventListener("click", function () { setTimeout(paintSaveBar, 50); });

  // Bottom of the school page: back to the list, and the previous / next school of the same cawangan.
  function schoolNav() {
    var nav = el("nav", "lg-schoolnav");
    nav.setAttribute("aria-label", "Sekolah lain");
    var back = el("a", "lg-schoolnav-back", "← Semua sekolah " + window.YoshCaw(state.cawangan));
    back.href = "#/" + encodeURIComponent(state.cawangan);
    nav.appendChild(back);
    var pn = el("div", "lg-schoolnav-pn");
    nav.appendChild(pn);
    var here = state.sekolah, cw = state.cawangan;
    get({ action: "schoolList", cawangan: cw }).then(function (d) {
      if (state.sekolah !== here) return;
      var list = d.schools || [];
      var i = list.indexOf(here);
      if (i < 0 || list.length < 2) return;
      [[list[(i - 1 + list.length) % list.length], "‹ ", ""], [list[(i + 1) % list.length], "", " ›"]].forEach(function (x) {
        var a = el("a", "lg-schoolnav-link", x[1] + x[0] + x[2]);
        a.href = "#/" + encodeURIComponent(cw) + "/" + encodeURIComponent(x[0]);
        a.addEventListener("click", function () { window.scrollTo(0, 0); });
        pn.appendChild(a);
      });
    }).catch(function () {});
    return nav;
  }

  function zoneLabel(title, hint) {
    var z = el("div", "lg-zone");
    z.appendChild(el("span", "lg-zone-title", title));
    z.appendChild(el("span", "lg-zone-hint", hint));
    return z;
  }

  // ---------- School overview: what the PIC needs to know and do, at a glance ----------

  function filled(v) { var t = String(v == null ? "" : v).trim(); return t !== "" && v !== false && !/^\*?\s*(tulis|isi)\b/i.test(t); }
  function rowsOf(key) { return (state.school.sections[key] || { rows: [] }).rows; }
  function countRows(key, col) { return rowsOf(key).filter(function (r) { return filled(r.v[col]); }).length; }
  function crmCounts() {
    var people = 0, aktif = 0;
    rowsOf("crm").forEach(function (r) {
      if (!filled(r.v[C.nama]) && r.v[C.ada] !== true) return;
      people++;
      if (filled(r.v[C.nama])) aktif++;   // CRM aktif = name filled in (no separate Ada tick any more)
    });
    return { people: people, aktif: aktif };
  }
  // Same rules as the Legality bot (backend sectionFilled): Planning needs a Perkara written;
  // Peluang needs its first column written.
  function planningFilled() { return countRows("planning", 0) > 0; }
  function peluangFilled() { return rowsOf("peluang").some(function (r) { return filled(r.v[0]); }); }
  function daysSince(iso) { return iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : -1; }
  function agoText(iso) {
    var min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    return min < 60 ? "baru tadi" : min < 1440 ? Math.floor(min / 60) + " jam lepas" : Math.floor(min / 1440) + " hari lepas";
  }
  function noteInfo() {
    var n = (state.school.progress && state.school.progress.note) || {};
    var has = !!(n.text && n.updated);
    var days = has ? daysSince(n.updated) : -1;
    return { note: n, has: has, days: days, stale: !has || days >= 7 };
  }
  function weeklyDone() {
    var w = state.school.weekly;
    return !w || w.items.every(function (it) { return it.done; });
  }

  // Murabbi Sekolah of the open school (from members' Profil); null until the list has arrived
  function schoolMurabbi() {
    var m = state.murabbi;
    if (!m || m.cawangan !== state.cawangan) return null;
    return m.list.filter(function (p) { return p.sekolah.indexOf(state.sekolah) > -1; });
  }
  function loadMurabbi() {
    var caw = state.cawangan;
    Api.fresh({ action: "murabbiList", cawangan: caw }, function (d) {
      state.murabbi = { cawangan: caw, list: d.murabbi || [] };
      if (state.cawangan !== caw || !document.getElementById("sc-tiles")) return;
      renderSummary();
      paintTiles();
      if (paintMurabbi) paintMurabbi();
    }).catch(function () { if (paintMurabbi) paintMurabbi(true); });
  }
  function prPeople() { return ((state.school && state.school.pic) || []).filter(function (p) { return p.nama || p.username; }); }
  // Things the PIC should do now: [{ text, key, label }]
  function todoList() {
    var out = [];
    var ni = noteInfo();
    if (ni.stale) out.push({ key: "semasa", label: "Kemas kini",
      text: ni.has ? "Progress semasa tidak dikemas kini " + ni.days + " hari" : "Progress semasa belum pernah ditulis" });
    var w = state.school.weekly;
    if (w) w.items.forEach(function (it) {
      if (!it.done) out.push({ key: "mingguan", label: "Muat naik", text: it.label + " minggu ini belum ditanda" + (w.week.lastDay ? " (hari terakhir)" : "") });
    });
    if (!planningFilled()) out.push({ key: "planning", label: "Isi", text: "Perancangan Legality masih kosong" });
    if (!peluangFilled()) out.push({ key: "peluang", label: "Isi", text: "Peluang lain tahun depan masih kosong" });
    if (!prPeople().length) out.push({ key: "pic", label: "Cara tambah", text: "PR Officer belum ditetapkan" });
    return out;
  }

  // Status dot of each chip: "ok" (done), "warn" (to do / not saved), "bad" (needs action), "" (empty, optional)
  function sectionStatus(key) {
    if (state.dirty[key]) return "warn";
    switch (key) {
      case "ringkasan": return todoList().length ? "bad" : "ok";
      case "mingguan": return weeklyDone() ? "ok" : (state.school.weekly.week.lastDay ? "bad" : "warn");
      case "semasa": return noteInfo().stale ? "bad" : "ok";
      case "progress": return state.school.fasa && fasaLevel(state.school.fasa.phases, state.school.fasa.values) === state.school.fasa.phases.length ? "ok" : "warn";
      case "pic": return prPeople().length ? "ok" : "bad";
      case "crm": return crmCounts().people ? "ok" : "warn";
      case "planning": return planningFilled() ? "ok" : "bad";
      case "peluang": return peluangFilled() ? "ok" : "bad";
      default: return countRows(key, 0) ? "ok" : "";
    }
  }
  // One-line summary shown on a folded section
  function sectionMeta(key) {
    switch (key) {
      case "semasa":
        var ni = noteInfo();
        return ni.has ? "Dikemas kini " + agoText(ni.note.updated) : "Belum ditulis";
      case "mingguan":
        var w = state.school.weekly, done = w ? w.items.filter(function (it) { return it.done; }).length : 0;
        return w ? done + "/" + w.items.length + " ditanda · Minggu " + w.week.label : "";
      case "progress":
        var fz = state.school.fasa;
        return fz ? "Fasa " + fasaLevel(fz.phases, fz.values) + "/" + fz.phases.length : "";
      case "pic":
        var u = (state.school.pic || []).filter(function (p) { return p.username; }).map(function (p) { return "@" + p.username; });
        return u.length ? u.join(" ") : "Belum ditetapkan";
      case "crm": var c = crmCounts(); return c.people ? c.people + " orang · " + c.aktif + " aktif" : "Belum ada orang";
      case "alumni": var na = rowsOf("alumni").length ? parseAlumni(rowsOf("alumni")[0].v[0]).length : 0;
        return na ? na + " alumni" : "Tiada alumni";
      case "program": return countRows("program", 0) + " program";
      case "planning": return planningFilled() ? countRows("planning", 0) + " perkara" : "Kosong · bot akan ingatkan PR Officer";
      case "peluang": return peluangFilled() ? countRows("peluang", 0) + " peluang" : "Kosong · bot akan ingatkan PR Officer";
      default: var n = countRows(key, 0); return n ? n + " baris" : "Kosong";
    }
  }

  // Opens one part of the school on its own screen
  function goTo(key) {
    if (!document.getElementById("sec-" + key)) return;
    location.hash = schoolHash(key);
  }

  // Planning Halaqah of the open cawangan (the /planning page's data), for the card with the coming week
  function loadHalaqah() {
    var caw = state.cawangan, sek = state.sekolah;
    function paint(rows) {
      state.halaqah = { cawangan: caw, rows: rows };
      if (state.cawangan === caw && state.sekolah === sek) paintCards();
    }
    Api.fresh({ action: "planning", cawangan: caw }, function (d) { paint(d.rows || []); })
      .catch(function () { if (!state.halaqah || state.halaqah.cawangan !== caw) paint(null); });
  }
  function halaqahCard() {
    var a = el("a", "sc-card sc-hq");
    a.href = "/planning" + schoolHash();
    a.appendChild(el("span", "sc-card-title", "Planning Halaqah"));
    var h = state.halaqah && state.halaqah.cawangan === state.cawangan ? state.halaqah : null;
    if (!h || !h.rows) {
      a.appendChild(el("span", "sc-card-sub", h ? "Tidak dapat dimuatkan." : "Memuatkan…"));
      a.appendChild(el("span", "sc-card-go", "Buka planning ›"));
      return a;
    }
    var now = new Date(), two = function (n) { return (n < 10 ? "0" : "") + n; };
    var today = now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate());
    var rows = h.rows.filter(function (r) { return r.sekolah === state.sekolah; })
      .sort(function (x, y) { return x.tarikh.localeCompare(y.tarikh) || x.week - y.week; });
    // the coming week, else the latest: the same one the Planning page opens on
    var next = rows.filter(function (r) { return r.tarikh >= today; })[0], r = next || rows[rows.length - 1];
    if (!r) {
      a.appendChild(el("span", "sc-card-main", "Belum ada planning"));
      a.appendChild(el("span", "sc-card-go", "Tambah week pertama ›"));
      return a;
    }
    var m = r.tarikh.match(/^(\d{4})-(\d{2})-(\d{2})$/), day = m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
    var left = day ? Math.round((day - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000) : 0;
    a.appendChild(el("span", "sc-card-sub", "Week " + r.week + " · " + (!next ? "sudah lepas" : left === 0 ? "hari ini" : left === 1 ? "esok" : "lagi " + left + " hari")));
    a.appendChild(el("span", "sc-card-main", !day ? "Tiada tarikh" : ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"][day.getDay()] + ", " + day.getDate() + " " +
      ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"][day.getMonth()]));
    var cta = String(r.cta || "").split(/\n/).filter(function (l) { return l.trim(); });
    a.appendChild(el("span", "sc-card-sub", [r.pic ? "PIC " + r.pic : "PIC belum diisi",
      cta.length ? "CTA " + cta.filter(function (l) { return /^\s*✓/.test(l); }).length + "/" + cta.length + " siap" : ""].filter(Boolean).join(" · ")));
    a.appendChild(el("span", "sc-card-go", next ? "Buka week " + r.week + " ›" : "Tambah week seterusnya ›"));
    return a;
  }
  // How many cikgu stand at each CRM level (blacklisted ones are counted apart)
  function crmCard() {
    var c = button("sc-card sc-lv", null, function () { goTo("crm"); });
    c.appendChild(el("span", "sc-card-title", "Tahap CRM cikgu"));
    var at = {}, black = 0, total = 0;
    rowsOf("crm").forEach(function (r) {
      if (!filled(r.v[C.nama])) return;
      if (/blacklist/i.test(r.v[C.level] || "")) { black++; return; }
      var n = crmLevelOf(ticksOf({ w: r.v, v: r.v }));
      at[n] = (at[n] || 0) + 1; total++;
    });
    if (!total && !black) {
      c.appendChild(el("span", "sc-card-main", "Belum ada cikgu"));
      c.appendChild(el("span", "sc-card-go", "Tambah cikgu ›"));
      return c;
    }
    [{ n: 0 }].concat(crmLevels()).forEach(function (L) {
      var k = at[L.n] || 0, row = el("span", "sc-lv-row" + (k ? "" : " is-zero"));
      row.appendChild(el("span", "sc-lv-name", L.n ? "L" + L.n : "Belum L1"));
      var bar = el("span", "sc-lv-bar"), fill = el("i");
      fill.style.width = (total ? k / total * 100 : 0) + "%";
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(el("span", "sc-lv-n", String(k)));
      c.appendChild(row);
    });
    if (black) c.appendChild(el("span", "sc-card-sub", black + " blacklist tidak dikira"));
    return c;
  }
  function paintCards() {
    var box = document.getElementById("sc-cards");
    if (!box || !state.school) return;
    box.textContent = "";
    box.appendChild(halaqahCard());
    if (document.getElementById("sec-crm")) box.appendChild(crmCard());
  }

  // The school's dashboard: header (name, status, who holds it), four numbers, what to do now, and the two cards.
  function renderSummary() {
    var d = state.school;
    var head = document.getElementById("sc-head");
    var fz = d.fasa || { phases: [], values: [] };
    var level = fasaLevel(fz.phases, fz.values);
    if (head) {
      head.textContent = "";
      head.className = "sc-head pj-hero sc-hero";
      var ht = el("div", "pj-hero-text sc-hero-text");
      head.appendChild(ht);
      ht.appendChild(el("h1", "sc-name", d.sekolah));
      // Nama penuh (the tab name above is the nama singkatan); filled in by the PIC
      var full = button("sc-fullname" + (d.namaPenuh ? "" : " is-empty"), d.namaPenuh || "+ Tambah nama penuh sekolah", editFullName);
      full.title = d.namaPenuh ? "Nama penuh sekolah · tekan untuk ubah" : "Nama penuh sekolah belum diisi";
      ht.appendChild(full);
      var tags = el("div", "sc-tags");
      tags.appendChild(el("span", "sc-sub", "Cawangan " + window.YoshCaw(d.cawangan)));
      var n = (d.progress && d.progress.note) || {};
      var st = n.status || "";
      var stTag = el("span", "sc-tag " + (st === "Legal with B&W" ? "is-ok" : st === "Legal w/o B&W" ? "is-mid" : st === "Tidak Legal" ? "is-no" : "is-empty"),
        (n.jenis ? "Jenis " + n.jenis + " · " : "") + (st || "Status belum ditetapkan"));
      stTag.title = "Jenis dan Status Legality ditetapkan oleh admin";
      stTag.insertBefore(el("span", "sc-lock", "🔒"), stTag.firstChild);
      tags.appendChild(stTag);
      ht.appendChild(tags);
      // who holds the school: PR Officer (opens Telegram) and Murabbi
      var who = el("div", "sc-who");
      var line = function (label, iconName, nodes, none) {
        var box = el("div", "sc-who-line" + (nodes.length ? "" : " is-none")), av = el("span", "sc-who-ic"), l = el("div", "sc-who-text");
        av.appendChild(icon(iconName));
        box.appendChild(av);
        box.appendChild(l);
        l.appendChild(el("span", "sc-who-label", label));
        var v = el("span", "sc-who-names");
        // more than three: the first two and "+3 lagi", which opens the full list
        var show = nodes.length > 3 ? nodes.slice(0, 2) : nodes;
        if (nodes.length) show.forEach(function (x, i) { if (i) v.appendChild(document.createTextNode(", ")); v.appendChild(x); });
        else v.appendChild(button("sc-who-none", none, function () { goTo("pic"); }));
        l.appendChild(v);
        if (show.length < nodes.length) l.appendChild(button("sc-who-more", "+" + (nodes.length - show.length) + " lagi", function () { goTo("pic"); }));
        who.appendChild(box);
      };
      line("PR Officer", "pr", prPeople().map(function (p) {
        if (!p.username) return el("span", null, p.nama);
        var a = el("a", null, p.nama || "@" + p.username);
        a.href = "https://t.me/" + encodeURIComponent(p.username); a.target = "_blank"; a.rel = "noopener";
        a.title = "@" + p.username + " · Buka Telegram";
        return a;
      }), "Belum ada");
      var mus = schoolMurabbi();
      line("Murabbi", "mutarobbi", mus ? mus.map(function (p) { return el("span", null, p.singkatan || p.nama); }) : [el("span", null, "…")], "Belum ada");
      head.appendChild(who);
    }


    // Four numbers, each opening its part
    var stats = document.getElementById("sc-stats");
    if (stats) {
      stats.textContent = "";
      var stat = function (key, label, value, sub, tone) {
        if (!document.getElementById("sec-" + key)) return;
        var b = button("sc-stat" + (tone ? " " + tone : ""), null, function () { goTo(key); });
        b.appendChild(el("span", "sc-stat-label", label));
        b.appendChild(el("span", "sc-stat-n", value));
        b.appendChild(el("span", "sc-stat-sub", sub));
        stats.appendChild(b);
        return b;
      };
      var fb = stat("progress", "Fasa", level + "/" + fz.phases.length, "dicapai", "is-accent");
      if (fb && level) fb.title = "Fasa " + level + " · " + fz.phases[level - 1].name;
      var ni = noteInfo();
      stat("semasa", "Progress", !ni.has ? "–" : ni.days < 1 ? "Baru" : String(ni.days), !ni.has ? "belum ditulis" : ni.days < 1 ? "hari ini" : "hari lepas", ni.stale ? "is-bad" : "");
      var wk = d.weekly;
      if (wk) stat("mingguan", "Mingguan", wk.items.filter(function (it) { return it.done; }).length + "/" + wk.items.length, "ditanda", weeklyDone() ? "is-ok" : "");
      stat("crm", "CRM", String(crmCounts().people), "orang");
    }
    paintCards();

    var box = document.getElementById("sec-ringkasan");
    if (!box) return;
    box.textContent = "";
    var todo = todoList();
    box.className = "sc-todo" + (todo.length ? "" : " is-clear");
    if (!todo.length) {
      box.appendChild(el("p", "sc-todo-title", "✓ Semua tugasan minggu ini selesai"));
      return;
    }
    var th = el("p", "sc-todo-title sc-todo-head");
    th.appendChild(el("span", "sc-todo-bang", "!"));
    th.appendChild(el("span", "sc-todo-label", "Perlu tindakan"));
    th.appendChild(el("span", "sc-todo-n", String(todo.length)));
    box.appendChild(th);
    var list = el("div", "sc-todo-list");
    // the first three; the rest behind "Lihat semua" (stays open while on this school)
    (state.todoOpen ? todo : todo.slice(0, 3)).forEach(function (t) {
      var row = button("sc-todo-row", null, function () { goTo(t.key); });
      var ic = el("span", "sc-todo-ic");
      ic.appendChild(icon(SEC_ICON[t.key] || "panduan"));
      row.appendChild(ic);
      var txt = el("span", "sc-todo-text");
      txt.appendChild(el("span", "sc-todo-main", t.text));
      txt.appendChild(el("span", "sc-todo-go", t.label));
      row.appendChild(txt);
      var go = el("span", "sc-todo-arrow"); go.appendChild(icon("chevron")); row.appendChild(go);
      list.appendChild(row);
    });
    box.appendChild(list);
    if (todo.length > 3) box.appendChild(button("sc-todo-more", state.todoOpen ? "Tunjuk kurang" : "Lihat semua (" + todo.length + ")", function () {
      state.todoOpen = !state.todoOpen;
      renderSummary();
    }));
  }

  // The one-line summary of every folded part (and the save bar), refreshed every second and after saves.
  var navTimer = 0;
  function buildNav() {
    clearInterval(navTimer);
    navTimer = setInterval(paintNav, 1000);
  }
  function paintNav() {
    if (!state.school || !document.getElementById("sc-head")) return;
    root.querySelectorAll(".lg-fold").forEach(function (c) { if (c.paintFold) c.paintFold(); });
    paintTiles();
    paintSaveBar();
  }
  // Called after anything is saved on this page, so the summary, chips and folded lines stay current.
  function schoolChanged() { renderSummary(); paintNav(); }

  // Pop-up to fill in / change the school's nama penuh (column "Nama penuh" of Senarai Sekolah)
  function editFullName() {
    if (!window.YoshModal || !state.school) return;
    var d = state.school;
    var form = el("div", "ym-form");
    var box = el("div", "lg-field is-wide");
    var lab = el("label", "lg-label", "Nama penuh sekolah");
    lab.htmlFor = "sc-full-in";
    var inp = el("input", "borang-input");
    inp.id = "sc-full-in"; inp.type = "text"; inp.maxLength = 150;
    inp.value = d.namaPenuh || "";
    inp.placeholder = "cth. Sekolah Menengah Kebangsaan Seri Bintang";
    box.appendChild(lab); box.appendChild(inp);
    var grid = el("div", "lg-fields"); grid.appendChild(box);
    form.appendChild(grid);
    form.appendChild(el("p", "sc-full-hint", "Nama singkatan: " + d.sekolah + " (nama tab dalam Google Sheet, tidak berubah)."));
    window.YoshModal.open({
      title: "Nama penuh sekolah", subtitle: d.sekolah + " · " + window.YoshCaw(d.cawangan), body: form, focusFirst: true,
      actions: [{ label: "Simpan", primary: true, onClick: function (m) {
        var before = d.namaPenuh || "", now = inp.value.replace(/\s+/g, " ").trim();
        m.close();
        if (now === before) return;
        d.namaPenuh = now;
        schoolChanged();
        bgSave({ action: "saveNamaPenuh", cawangan: state.cawangan, sekolah: state.sekolah, namaPenuh: now }, function (r) {
          d.namaPenuh = r.namaPenuh; schoolChanged(); toast("Nama penuh disimpan.", "ok");
        }, function () { d.namaPenuh = before; schoolChanged(); });
      } }]
    });
  }

  // Folds a section card to its head plus a one-line summary; tapping the head opens it.
  function foldable(card, key) {
    var head = card.querySelector(".lg-section-head");
    if (!head) return card;
    card.classList.add("lg-fold");
    var body = el("div", "lg-fold-body");
    while (head.nextSibling) body.appendChild(head.nextSibling);
    card.appendChild(body);
    var meta = el("span", "lg-fold-meta");
    var chev = el("span", "lg-fold-chev", "›");
    var tools = head.querySelector(".lg-section-tools");
    head.insertBefore(meta, tools || null);
    head.appendChild(chev);
    head.classList.add("lg-fold-head");
    head.setAttribute("role", "button");
    head.tabIndex = 0;
    var h2 = head.querySelector(".borang-section");
    if (h2 && SEC_ICON[key]) {
      var ic = el("span", "pj-ic sc-sec-ic");
      ic.appendChild(icon(SEC_ICON[key]));
      h2.insertBefore(ic, h2.firstChild);
    }
    function set(open) {
      card.classList.toggle("is-open", open);
      head.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && card.paintFold) card.paintFold();
    }
    card.openFold = function () { set(true); };
    card.paintFold = function () {
      var st = sectionStatus(key);
      meta.textContent = sectionMeta(key);
      meta.className = "lg-fold-meta " + st;
    };
    head.addEventListener("click", function (e) {
      if (e.target.closest("button, a, input, select, textarea")) return;
      if (card.closest(".sc-secs.is-single")) return;   // a part on its own screen stays open
      set(!card.classList.contains("is-open"));
    });
    head.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target === head) { e.preventDefault(); set(!card.classList.contains("is-open")); }
    });
    set(false);
    return card;
  }

  function fail(e) {
    if (e && e.kod) return askKod(true);
    message("Tidak dapat dimuatkan", YoshErr(e), "warn");
    var again = button("link-btn", "Cuba lagi", route);
    root.firstChild.appendChild(again);
  }

  // Builds the card for one section, with its own Simpan button.
  function sectionCard(info) {
    var card = el("section", "borang-card lg-section");
    card.id = "sec-" + info.key;
    var head = el("div", "lg-section-head");
    var titleWrap = el("div", "lg-section-title");
    titleWrap.appendChild(el("h2", "borang-section", info.title));
    var badge = el("span", "lg-unsaved", "Belum disimpan");
    badge.hidden = true;
    titleWrap.appendChild(badge);
    head.appendChild(titleWrap);
    var headTools = el("div", "lg-section-tools");   // "+ Tambah …" sits here, top right of the section
    head.appendChild(headTools);
    card.appendChild(head);

    var body = el("div", "lg-section-body");
    card.appendChild(body);

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    var save = button("borang-submit lg-btn-sm", "Simpan " + info.short);
    var actions = el("div", "lg-actions");
    actions.appendChild(status);
    actions.appendChild(save);
    card.appendChild(actions);

    var model = makeModel(info.key, state.school.sections[info.key].rows);
    function markDirty() {
      var d = isDirty(model);
      state.dirty[info.key] = d;
      badge.hidden = !d;
    }
    function draw() {
      body.textContent = "";
      headTools.textContent = "";
      RENDER[info.key](body, model, markDirty, draw, function () { save.click(); });
      // Move the section's "+ Tambah …" button up beside the title.
      var add = body.querySelector(":scope > .lg-add");
      if (add) {
        add.className = "lg-add-btn";
        headTools.appendChild(add);
      }
      markDirty();
    }
    draw();

    save.addEventListener("click", function () {
      var payload = diff(info.key, model);
      if (!payload.edits.length && !payload.adds.length) { toast("Tiada perubahan untuk disimpan."); return; }
      status.hidden = true;
      save.disabled = true; save.textContent = "Menyimpan…";
      card.classList.add("is-saving");
      paintSaveBar();
      post({ action: "save", cawangan: state.cawangan, sekolah: state.sekolah, section: info.key,
             edits: payload.edits, adds: payload.adds })
        .then(function (d) {
          model = makeModel(info.key, d.data.rows);
          state.school.sections[info.key].rows = d.data.rows;
          draw();
          schoolChanged();
          saved(schoolQ(), state.school);
          toast(info.short + " disimpan.", "ok");
        })
        .catch(function (e) {
          status.hidden = false;
          status.textContent = "Belum disimpan. " + YoshErr(e);
          if (state.person) toast(status.textContent, "warn");   // the profile page hides this card and its message
          if (e && e.kod) relogin();
        })
        .then(function () { card.classList.remove("is-saving"); save.disabled = false; save.textContent = "Simpan " + info.short; paintSaveBar(); });
    });
    return card;
  }

  // PIC: the two duties at a school, which are not the same. PR Officer (= PIC Legality, the "PIC Legality" tab) looks
  // after its Legality; Murabbi Sekolah leads its halaqah. Both are set only by the member in their Profil (Sekolah yang
  // diamanahkan → Tugas), so here they are lists to read, with where to change them.
  var paintMurabbi = null;
  function picCard(saved) {
    var card = el("section", "borang-card lg-section");
    card.id = "sec-pic";
    var head = el("div", "lg-section-head");
    var titleWrap = el("div", "lg-section-title");
    titleWrap.appendChild(el("h2", "borang-section", "PIC sekolah"));
    head.appendChild(titleWrap);
    card.appendChild(head);
    function group(title, what) {
      card.appendChild(el("h3", "lg-pr-group", title));
      card.appendChild(el("p", "lg-pr-what", what));
      var list = el("div", "lg-pr-list");
      card.appendChild(list);
      return list;
    }
    function person(iconName, name, sub) {
      var row = el("div", "lg-pr-row"), av = el("span", "lg-pr-av"), txt = el("span", "lg-pr-text");
      av.appendChild(icon(iconName));
      row.appendChild(av);
      txt.appendChild(el("span", "lg-pr-name", name));
      if (sub) txt.appendChild(el("span", "lg-pr-sub", sub));
      row.appendChild(txt);
      return row;
    }
    var prs = group("PR Officer", "Urus Legality dan CRM cikgu sekolah ini.");
    var people = (saved || []).filter(function (p) { return p.nama || p.username; });
    if (!people.length) prs.appendChild(el("p", "lg-empty", "Belum ada PR Officer untuk sekolah ini."));
    people.forEach(function (p) {
      var row = person("pr", p.nama || "@" + p.username, p.username ? "@" + p.username : "Username Telegram belum diisi dalam Profil");
      if (p.username) {
        var tg = el("a", "lg-pr-tg", "Telegram");
        tg.href = "https://t.me/" + encodeURIComponent(p.username); tg.target = "_blank"; tg.rel = "noopener";
        row.appendChild(tg);
      }
      prs.appendChild(row);
    });
    var mus = group("Murabbi", "Bawa halaqah dan mutarobbi sekolah ini.");
    paintMurabbi = function (failed) {
      var list = schoolMurabbi();
      mus.textContent = "";
      if (!list) mus.appendChild(el("p", "lg-empty", failed ? "Senarai murabbi tidak dapat dimuatkan." : "Memuatkan senarai murabbi…"));
      else if (!list.length) mus.appendChild(el("p", "lg-empty", "Belum ada Murabbi untuk sekolah ini."));
      else list.forEach(function (p) { mus.appendChild(person("mutarobbi", p.nama, "")); });
    };
    paintMurabbi();
    var how = el("div", "lg-pr-how");
    how.appendChild(el("p", "lg-pr-how-title", "Nama anda tiada? Kemas kini amanah di Profil"));
    how.appendChild(el("p", "lg-pr-how-text", "Buka Profil → Sekolah yang diamanahkan → tambah " + state.sekolah + " (" + window.YoshCaw(state.cawangan) +
      "), kemudian pilih Tugas: PR Officer atau Murabbi Sekolah. Kalau pegang kedua-duanya, pilih dua-dua. PR Officer perlu isi Username Telegram juga."));
    var go = el("a", "lg-add-btn lg-pr-go", "Buka Profil");
    go.href = "/profil";
    how.appendChild(go);
    card.appendChild(how);
    return card;
  }

  // Progress dan Status Legality Semasa: Jenis Legality (A/B/C), Status Legality and a short note on where things
  // stand with the school, with how long ago it was last updated.
  function fmtWhen(isoStr) {
    if (!isoStr) return "";
    return new Date(isoStr).toLocaleString("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  }
  function noteCard(note) {
    var card = el("section", "borang-card lg-section");
    card.id = "sec-semasa";
    var head = el("div", "lg-section-head");
    var titleWrap = el("div", "lg-section-title");
    titleWrap.appendChild(el("h2", "borang-section", "Progress dan Status Legality Semasa"));
    var badge = el("span", "lg-unsaved", "Belum disimpan");
    badge.hidden = true;
    titleWrap.appendChild(badge);
    head.appendChild(titleWrap);
    card.appendChild(head);
    card.appendChild(el("p", "lg-lead", "Tulis progress terkini urusan legality sekolah ini (contoh: sudah jumpa PK HEM, menunggu kelulusan pengetua). Jenis dan Status Legality ditetapkan oleh admin."));

    var orig = { text: note.text || "" };

    // Jenis and Status Legality are set by admin (dashboard admin); shown here only.
    function shown(labelText, value, tone) {
      var f = el("div", "lg-field");
      f.appendChild(el("span", "lg-label", labelText));
      f.appendChild(el("span", "lg-status-val" + (value ? " " + tone : " is-empty"), value || "Belum ditetapkan"));
      return f;
    }
    var st = note.status || "";
    var row = el("div", "lg-status-row");
    row.appendChild(shown("Jenis Legality", note.jenis || "", "is-jenis"));
    row.appendChild(shown("Status Legality", st,
      st === "Legal with B&W" ? "is-ok" : st === "Legal w/o B&W" ? "is-mid" : st === "Tidak Legal" ? "is-no" : ""));
    card.appendChild(row);
    card.appendChild(el("p", "lg-status-note", "🔒 Hanya admin boleh menukar Jenis dan Status Legality."));

    var box = el("div", "lg-field is-wide");
    var label = el("label", "lg-label", "Progress semasa");
    label.htmlFor = "semasaNote";
    var ta = el("textarea", "borang-input lg-note");
    ta.id = "semasaNote";
    ta.rows = 4;
    ta.maxLength = 3000;
    ta.placeholder = "Belum ada catatan progress.";
    ta.value = orig.text;
    box.appendChild(label);
    box.appendChild(ta);
    card.appendChild(box);
    var when = el("p", "lg-note-when");
    // How long ago, e.g. "Dikemas kini 3 hari lepas"; 7+ days gets a warning (bot PICO reminds the PIC then).
    function showWhen(iso) {
      if (!iso) { when.textContent = "Belum pernah dikemas kini."; when.className = "lg-note-when is-stale"; return; }
      var min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
      var days = Math.floor(min / 1440);
      when.textContent = (days >= 7 ? "⚠️ " : "") + "Dikemas kini " +
        (min < 60 ? "baru tadi" : min < 1440 ? Math.floor(min / 60) + " jam lepas" : days + " hari lepas") +
        (days >= 7 ? " — sila kemas kini (bot akan ingatkan PR Officer)." : "");
      when.title = fmtWhen(iso);
      when.className = "lg-note-when" + (days >= 7 ? " is-stale" : "");
    }
    showWhen(note.updated);
    card.appendChild(when);

    function markDirty() {
      var d = ta.value.trim() !== orig.text.trim();
      state.dirty.semasa = d;
      badge.hidden = !d;
    }
    ta.addEventListener("input", markDirty);

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    var save = button("borang-submit lg-btn-sm", "Simpan progress", function () {
      if (!state.dirty.semasa) { toast("Tiada perubahan untuk disimpan."); return; }
      status.hidden = true;
      // One save at a time (the server checks "old" against what it has): typed during a save → sent right after.
      if (sending) { again = true; return; }
      sending = true;
      var sent = ta.value, before = orig;
      // Shown as saved at once; the server's reply only fills in the time.
      orig = { text: sent.trim() };
      state.dirty.semasa = false; badge.hidden = true;
      showWhen(new Date().toISOString());
      if (state.school.progress) state.school.progress.note = { text: sent.trim(), updated: new Date().toISOString(),
        jenis: (note.jenis || ""), status: (note.status || "") };
      schoolChanged();
      toast("Progress semasa disimpan.", "ok");
      bgSave({ action: "saveProgressNote", cawangan: state.cawangan, sekolah: state.sekolah, note: sent, old: before.text }, function (d) {
        orig = { text: d.note.text };
        if (state.school.progress) state.school.progress.note = d.note;
        if (ta.value === sent) { ta.value = orig.text; showWhen(d.note.updated); }
        markDirty();
      }, function (e) {
        orig = before;
        if (state.school.progress) state.school.progress.note = note;
        markDirty();
        status.hidden = false; status.textContent = "Belum disimpan. " + YoshErr(e);
        schoolChanged();
        again = false;
      }).then(function () {
        sending = false;
        if (again) { again = false; markDirty(); if (state.dirty.semasa) save.click(); }
      });
    });
    var sending = false, again = false;
    var actions = el("div", "lg-actions");
    actions.appendChild(status);
    actions.appendChild(save);
    card.appendChild(actions);
    return card;
  }

  // Checklist Mingguan: this week's items (Isnin–Ahad, empty again every Monday). An item is ticked by uploading a
  // screenshot as proof; bot PICO (Netlify function pico) then posts it to the Program Tengah group, reminds the
  // PIC every weekday at 8 pagi while it is not done, and posts the week's summary on Saturday.
  function sendPico() {
    return fetch("/.netlify/functions/pico", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kod: getKod() })
    }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .catch(function () { return { ok: false }; });
  }

  function weeklyCard(wk) {
    var card = el("section", "borang-card lg-section");
    card.id = "sec-mingguan";
    var head = el("div", "lg-section-head");
    var titleWrap = el("div", "lg-section-title");
    titleWrap.appendChild(el("h2", "borang-section", "Checklist mingguan"));
    head.appendChild(titleWrap);
    head.appendChild(el("span", "lg-wk-week", "Minggu " + wk.week.label));
    card.appendChild(head);
    card.appendChild(el("p", "lg-lead", "Selesaikan sebelum Jumaat 11:59 malam. Muat naik screenshot sebagai bukti; bot PICO akan menghantarnya ke group Program Tengah."));
    var list = el("div", "lg-wk-list");
    card.appendChild(list);

    function draw(items) {
      list.textContent = "";
      items.forEach(function (it) { list.appendChild(itemEl(it, items)); });
    }

    function itemEl(it, items) {
      var row = el("div", "lg-wk-item" + (it.done ? " is-done" : ""));
      row.appendChild(el("span", "lg-wk-box", it.done ? "✓" : ""));
      var main = el("div", "lg-wk-main");
      main.appendChild(el("span", "lg-wk-label", it.label));
      main.appendChild(el("span", "lg-wk-meta", it.done
        ? "Selesai " + fmtWhen(it.at) + (it.pic ? " · " + it.pic : "") + (it.posted ? " · dihantar ke group" : "")
        : (wk.week.lastDay ? "Belum · hari terakhir hari ini (Jumaat)" : "Belum · perlu screenshot sebagai bukti")));
      row.appendChild(main);

      if (it.done) {
        if (it.shot) {
          var a = el("a", "lg-wk-shot");
          a.href = it.shot.url; a.target = "_blank"; a.rel = "noopener";
          a.setAttribute("aria-label", "Lihat screenshot " + it.label);
          var img = el("img");
          img.src = it.shot.thumb; img.alt = ""; img.loading = "lazy";
          a.appendChild(img);
          row.appendChild(a);
        }
        row.appendChild(el("span", "lg-wk-state", "Selesai"));
        return row;
      }

      var input = el("input");
      input.type = "file"; input.accept = "image/*"; input.hidden = true;
      var up = button("lg-wk-up", "📷 Muat naik screenshot", function () { input.click(); });
      input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        input.value = "";
        if (!f) return;
        up.disabled = true; up.textContent = "Memuat naik…";
        shrinkImage(f)
          .then(function (img) {
            return post({ action: "saveWeekly", cawangan: state.cawangan, sekolah: state.sekolah, item: it.key,
                          mime: img.mime, data: img.data, name: img.name });
          })
          .then(function (d) {
            var now = d.weekly.items;
            draw(now);
            state.school.weekly = d.weekly;
            schoolChanged();
            saved(schoolQ(), state.school);
            toast(it.label + " ditanda selesai. Menghantar ke group…", "ok");
            return sendPico().then(function (r) {
              if (r.ok && r.dryRun) { toast("Ditanda selesai. (Ujian: mesej tidak dihantar.)", "ok"); return; }
              if (!r.ok) { toast("Ditanda selesai, tetapi Telegram gagal. Bot akan cuba lagi dalam seminit.", "warn"); return; }
              now.forEach(function (x) { if (x.key === it.key) x.posted = true; });
              draw(now);
              toast("Ditanda selesai dan screenshot dihantar ke group.", "ok");
            });
          })
          .catch(function (e) {
            up.disabled = false; up.textContent = "📷 Muat naik screenshot";
            if (e && e.kod) { relogin(); return; }
            toast("Belum ditanda. " + YoshErr(e), "warn");
          });
      });
      row.appendChild(input);
      row.appendChild(up);
      return row;
    }

    draw(wk.items);
    return card;
  }

  // Fasa level: the highest fasa with at least one action ticked; the PIC need not finish every action (same rule as fasaLevel in Legality.gs).
  function fasaLevel(phases, vals) {
    var i = 0, level = 0;
    for (var k = 0; k < phases.length; k++) {
      var f = phases[k];
      var any = f.items.some(function (_, j) { return vals[i + j] === true; });
      i += f.items.length;
      if (any) level = f.n;
    }
    return level;
  }

  // Checklist Fasa Legality: 10 fasa, each with its actions. One tick in a fasa moves the school up to it.
  function fasaCard(fz) {
    var phases = fz.phases;
    var card = el("section", "borang-card lg-section");
    card.id = "sec-progress";
    var head = el("div", "lg-section-head");
    head.appendChild(el("h2", "borang-section", "Checklist fasa Legality"));
    var badge = el("span", "lg-unsaved", "Belum disimpan");
    badge.hidden = true;
    head.appendChild(badge);
    card.appendChild(head);
    card.appendChild(el("p", "lg-lead", "Tandakan tindakan yang sudah dibuat. Sebaik sahaja satu tindakan dalam sesuatu fasa ditanda, sekolah naik ke fasa itu secara automatik."));

    var orig = fz.values.slice(), work = fz.values.slice();
    var now = el("div", "lg-fasa-now");
    var bar = el("div", "lg-fasa-bar");
    bar.setAttribute("aria-hidden", "true");
    phases.forEach(function (f) { var s = el("span"); s.title = "Fasa " + f.n + " · " + f.name; bar.appendChild(s); });
    card.appendChild(now);
    card.appendChild(bar);

    var groups = el("div", "lg-fasa-groups");
    var start = 0, parts = [];
    phases.forEach(function (f) {
      var from = start;
      start += f.items.length;
      var d = el("details", "lg-fasa");
      var sum = el("summary");
      sum.appendChild(el("span", "lg-fasa-n", String(f.n)));
      var t = el("span", "lg-fasa-title");
      t.appendChild(el("strong", null, "Fasa " + f.n));
      t.appendChild(el("span", null, f.name));
      sum.appendChild(t);
      var cnt = el("span", "lg-fasa-count");
      sum.appendChild(cnt);
      d.appendChild(sum);
      var list = el("ul", "lg-fasa-items");
      f.items.forEach(function (label, j) {
        var k = from + j;
        var li = el("li");
        var lab = el("label", "lg-check lg-fasa-item");
        var cb = el("input");
        cb.type = "checkbox";
        cb.checked = work[k];
        cb.addEventListener("change", function () { work[k] = cb.checked; refresh(); });
        lab.appendChild(cb);
        lab.appendChild(el("span", null, label));
        li.appendChild(lab);
        list.appendChild(li);
        parts.push({ cb: cb, k: k });
      });
      d.appendChild(list);
      groups.appendChild(d);
      parts.push({ group: d, from: from, to: start, cnt: cnt, f: f });
    });
    card.appendChild(groups);

    var opened = false;
    function refresh() {
      var level = fasaLevel(phases, work);
      var cur = phases[level - 1], next = phases[level];
      now.textContent = "";
      now.appendChild(el("span", "lg-fasa-label", "Fasa semasa"));
      now.appendChild(el("strong", "lg-fasa-level", level ? "Fasa " + level + " · " + cur.name : "Fasa 0 · Belum bermula"));
      if (next) {
        var from = 0;
        for (var q = 0; q < level; q++) from += phases[q].items.length;
        var doneN = work.slice(from, from + next.items.length).filter(Boolean).length;
        now.appendChild(el("span", "lg-fasa-next", "Seterusnya: Fasa " + next.n + " · " + next.name + " (" + doneN + "/" + next.items.length + ")"));
      } else now.appendChild(el("span", "lg-fasa-next is-all", "✓ Semua fasa selesai"));
      Array.prototype.forEach.call(bar.children, function (s, i) { s.className = i < level ? "is-done" : i === level ? "is-next" : ""; });
      parts.forEach(function (p) {
        if (!p.group) return;
        var n = work.slice(p.from, p.to).filter(Boolean).length, tot = p.to - p.from;
        p.cnt.textContent = n + "/" + tot;
        p.group.classList.toggle("is-done", n === tot);
        p.group.classList.toggle("is-current", p.f.n === level + 1);
        if (!opened && p.f.n === level + 1) p.group.open = true;   // open the fasa being worked on, once
      });
      opened = true;
      var dirty = work.some(function (v, i) { return v !== orig[i]; });
      state.dirty.progress = dirty;
      badge.hidden = !dirty;
    }

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    var save = button("borang-submit lg-btn-sm", "Simpan Fasa", function () {
      if (!state.dirty.progress) { toast("Tiada perubahan untuk disimpan."); return; }
      status.hidden = true;
      // One save at a time (the server checks "old"); shown as saved at once.
      if (fSending) { toast("Simpanan sebelum ini masih dihantar. Cuba sebentar lagi.", "warn"); return; }
      fSending = true;
      var before = fasaLevel(phases, orig), prev = orig.slice(), sent = work.slice();
      orig = sent.slice();
      state.school.fasa.values = sent.slice();
      setTimeout(schoolChanged);
      refresh();
      var lvl = fasaLevel(phases, sent);
      toast(lvl > before ? "Disimpan. Sekolah naik ke Fasa " + lvl + "." : "Checklist fasa disimpan.", "ok");
      bgSave({ action: "saveFasa", cawangan: state.cawangan, sekolah: state.sekolah, values: sent, old: prev }, function (d) {
        orig = d.values.slice();
        state.school.fasa.values = d.values.slice();
        if (JSON.stringify(work) === JSON.stringify(sent)) {
          work = d.values.slice();
          parts.forEach(function (p) { if (p.cb) p.cb.checked = work[p.k]; });
        }
        refresh();
        setTimeout(schoolChanged);
      }, function (e) {
        orig = prev;
        state.school.fasa.values = prev.slice();
        refresh();
        status.hidden = false; status.textContent = "Belum disimpan. " + YoshErr(e);
        setTimeout(schoolChanged);
      }).then(function () { fSending = false; });
    });
    var fSending = false;
    var actions = el("div", "lg-actions");
    actions.appendChild(status);
    actions.appendChild(save);
    card.appendChild(actions);
    refresh();
    return card;
  }

  // A model row: { r, v: original values, w: working values, lock, group } — new rows have r = null.
  function makeModel(key, rows) {
    return {
      key: key,
      rows: rows.map(function (row) {
        return { r: row.r, v: row.v.slice(), w: row.v.slice(), lock: row.lock || [], group: row.group };
      })
    };
  }

  function blankRow(key) {
    var w = COLS[key].map(function (c, i) {
      if (key === "crm" && (i === C.ada || (i >= C.check && i < C.lahir))) return false;
      if (key === "program" && i === 4) return false;
      return "";
    });
    return { r: null, v: w.slice(), w: w, lock: [], isNew: true };
  }

  function hasContent(vals, key) {
    return vals.some(function (v, i) { return v !== "" && v !== false && !(key === "crm" && i === C.entiti); });
  }

  function isDirty(model) {
    return model.rows.some(function (row) {
      if (row.r == null) return hasContent(row.w, model.key) || (model.key === "crm" && row.w[C.entiti] !== "");
      return row.w.some(function (v, i) { return v !== row.v[i]; });
    });
  }

  function diff(key, model) {
    var edits = [], adds = [];
    model.rows.forEach(function (row) {
      if (row.r == null) {
        if (hasContent(row.w, key) || (key === "crm" && row.w[C.entiti] !== "")) adds.push(row.w);
        return;
      }
      row.w.forEach(function (val, i) {
        if (val !== row.v[i] && !row.lock[i]) edits.push({ r: row.r, c: COLS[key][i], old: row.v[i], val: val });
      });
    });
    return { edits: edits, adds: adds };
  }

  // ---------- Small field builders ----------

  var uid = 0;
  // "1980-05-12", "12/5/1980", "12-05-1980", "12.5.1980" → "1980-05-12"; anything else → ""
  function isoDate(s) {
    s = String(s || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return "";
    return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  }

  function textField(label, row, i, opts, onChange) {
    opts = opts || {};
    var box = el("div", "lg-field" + (opts.wide ? " is-wide" : ""));
    var id = "f" + (++uid);
    var lab = el("label", "lg-label", label);
    lab.htmlFor = id;
    var input;
    if (opts.long) { input = el("textarea", "borang-input"); input.rows = opts.rows || 3; }
    else {
      input = el("input", "borang-input");
      input.type = opts.type || "text";
      // A date typed by hand in the sheet ("20 Nov") would show as blank in a date box: keep it as text.
      // forceDate (Tarikh lahir): always the calendar; "12/5/1980" is read as a date, anything else is shown
      // in the tooltip and stays in the sheet until a date is picked.
      if (input.type === "date" && !opts.forceDate && row.w[i] && !/^\d{4}-\d{2}-\d{2}$/.test(row.w[i])) input.type = "text";
    }
    input.id = id;
    input.value = row.w[i] == null ? "" : row.w[i];
    if (opts.forceDate) {
      var raw = String(row.w[i] == null ? "" : row.w[i]).trim(), iso = isoDate(raw);
      input.value = iso;
      if (raw && !iso) input.title = "Dalam sheet: " + raw + ". Pilih tarikh untuk menggantikannya.";
    }
    if (row.lock[i]) { input.disabled = true; input.title = "Sel ini sebahagian sel bercantum dalam sheet."; }
    input.addEventListener("input", function () { row.w[i] = input.value; onChange(); });
    box.appendChild(lab);
    box.appendChild(input);
    return box;
  }

  // A labelled input not tied to a sheet cell (the alumni Nama / Tahun SPM pairs).
  function plainField(label, value, attrs, onInput) {
    var box = el("div", "lg-field");
    var id = "f" + (++uid);
    var lab = el("label", "lg-label", label);
    lab.htmlFor = id;
    var input = el("input", "borang-input");
    input.type = "text"; input.id = id; input.value = value || "";
    Object.keys(attrs).forEach(function (k) { input.setAttribute(k, attrs[k]); });
    // Number-only boxes refuse other characters as they are typed or pasted.
    if (attrs.inputmode === "numeric") input.addEventListener("beforeinput", function (e) { if (e.data && /\D/.test(e.data)) e.preventDefault(); });
    input.addEventListener("input", function () { onInput(input.value); });
    box.appendChild(lab);
    box.appendChild(input);
    return box;
  }

  // "1. Adam Harith (SPM 2019)\n2. Wazif" <-> [{ nama, tahun }]. Older free text ("1. Afifah. 2. Alimi") is split too.
  function parseAlumni(t) {
    t = String(t || "").trim();
    if (!t || /^(tiada|tak ?ada|takde|belum ada|-+|—|nil|none|n\/?a)\.?$/i.test(t)) return [];
    return t.split(/\n|\s+(?=\d+\.\s)/).map(function (line) {
      line = line.replace(/^\s*(\d+[.)]|[-–•*])\s*/, "").trim();
      var tahun = "";
      var m = line.match(/\s*\(\s*SPM\s*(\d{1,4})\s*\)\s*$/i) || line.match(/[\s,(–-]*\(?\s*(?:SPM\s*)?((?:19|20)\d{2})\s*\)?\s*$/i);
      if (m) { tahun = m[1]; line = line.slice(0, m.index); }
      return { nama: line.replace(/[\s.,;–-]+$/, "").trim(), tahun: tahun };
    }).filter(function (a) { return a.nama || a.tahun; });
  }
  function alumniText(list) {
    return list.filter(function (a) { return a.nama.trim() || a.tahun; }).map(function (a, n) {
      return (n + 1) + ". " + a.nama.trim() + (a.tahun ? " (SPM " + a.tahun + ")" : "");
    }).join("\n");
  }


  // Entiti: a real dropdown with the sheet's choices; "Lain-lain" opens a box to type one that is not listed
  var OTHER = "\u0000lain";
  function entitiField(row, options, onChange) {
    var box = el("div", "lg-field"), s = el("select", "pf-select"), other = el("input", "borang-input lg-entiti-other");
    var lab = el("label", "lg-label", "Entiti");
    s.id = "f" + (++uid);
    lab.htmlFor = s.id;
    var now = String(row.w[C.entiti] || ""), all = options.slice();
    if (now && all.indexOf(now) < 0) all.unshift(now);   // written in the sheet but not one of its choices
    s.appendChild(new Option("Pilih entiti", ""));
    all.forEach(function (o) { s.appendChild(new Option(o, o)); });
    s.appendChild(new Option("Lain-lain (taip sendiri)", OTHER));
    s.value = now;
    other.type = "text"; other.placeholder = "Taip entiti"; other.hidden = true;
    other.setAttribute("aria-label", "Entiti lain");
    if (row.lock[C.entiti]) { s.disabled = true; s.title = "Sel ini sebahagian sel bercantum dalam sheet."; }
    s.addEventListener("change", function () {
      var typed = s.value === OTHER;
      other.hidden = !typed;
      row.w[C.entiti] = typed ? other.value.trim() : s.value;
      if (typed) other.focus();
      onChange();
    });
    other.addEventListener("input", function () { row.w[C.entiti] = other.value.trim(); onChange(); });
    box.appendChild(lab); box.appendChild(s); box.appendChild(other);
    return box;
  }

  function checkField(label, row, i, onChange, cls) {
    var lab = el("label", "lg-check" + (cls ? " " + cls : ""));
    var cb = el("input");
    cb.type = "checkbox";
    cb.checked = row.w[i] === true;
    cb.addEventListener("change", function () { row.w[i] = cb.checked; onChange(); });
    lab.appendChild(cb);
    lab.appendChild(el("span", null, label));
    return lab;
  }

  // ---------- Section renderers ----------

  var RENDER = {
    crm: function (body, model, changed, redraw, saveNow) {
      var kpi = state.school.kpi;
      var checks = crmChecks();

      // Slots that are completely blank are hidden; "Tambah orang" fills them.
      var visible = model.rows.filter(function (row) {
        return row.r == null || row.w[C.entiti] !== "" || hasContent(row.w, "crm");
      });

      // Search by name / entiti / PIC, and filter by Ada (CRM aktif). Filtering hides rows without redrawing,
      // so typing in the search box keeps its focus.
      var crmF = state.crmFilter = state.crmFilter || { q: "", f: "all" };
      var tools = el("div", "lg-crm-tools");
      var search = el("input", "borang-input lg-crm-search");
      search.type = "search"; search.placeholder = "Cari nama, entiti atau PIC CRM";
      search.setAttribute("aria-label", "Cari orang CRM");
      search.value = crmF.q;
      var chips = el("div", "lg-crm-filter");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Tapis CRM");
      [["all", "Semua"], ["ada", "Aktif"], ["tiada", "Belum diisi"]].forEach(function (f) {
        var b = button("lg-crm-chip" + (crmF.f === f[0] ? " is-on" : ""), null, function () {
          crmF.f = f[0];
          chips.querySelectorAll(".lg-crm-chip").forEach(function (x) { x.classList.toggle("is-on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
          applyFilter();
        });
        b.setAttribute("aria-pressed", crmF.f === f[0] ? "true" : "false");
        b.appendChild(el("span", null, f[1]));
        b.appendChild(el("span", "lg-crm-n", String(visible.filter(function (row) {
          return f[0] === "all" || (f[0] === "ada") === filled(row.w[C.nama]);
        }).length)));
        chips.appendChild(b);
      });
      var searchBox = el("div", "lg-crm-searchbox");
      searchBox.appendChild(icon("cari"));
      searchBox.appendChild(search);
      tools.appendChild(searchBox);
      tools.appendChild(chips);
      body.appendChild(tools);
      var countEl = el("p", "lg-crm-count");
      body.appendChild(countEl);
      search.addEventListener("input", function () { crmF.q = search.value; applyFilter(); });
      function applyFilter() {
        var q = crmF.q.trim().toLowerCase(), shownN = 0, total = 0;
        body.querySelectorAll(".lg-person-row").forEach(function (rowEl) {
          total++;
          var ok = (!q || rowEl.dataset.search.indexOf(q) > -1) &&
                   (crmF.f === "all" || (crmF.f === "ada") === (rowEl.dataset.ada === "1") || rowEl.dataset.isnew === "1");
          rowEl.hidden = !ok;
          if (ok) shownN++;
        });
        body.querySelectorAll(".lg-group").forEach(function (h) {
          h.hidden = !h.nextElementSibling.querySelector(".lg-person-row:not([hidden])");
          h.nextElementSibling.hidden = h.hidden;
        });
        countEl.textContent = shownN ? shownN + " daripada " + total + " orang" : "Tiada orang CRM yang sepadan.";
        countEl.hidden = !q && shownN > 0;   // the filter buttons carry the numbers
      }
      var groups = [["High", "High Priority"], ["Low", "Low Priority"], ["", "Baru"]];
      groups.forEach(function (g) {
        var rows = visible.filter(function (row) {
          return g[0] ? row.group === g[0] && row.r != null : row.r == null || (row.group !== "High" && row.group !== "Low");
        });
        if (!rows.length) return;
        body.appendChild(el("h3", "lg-group", g[1]));
        var grid = el("div", "crm-grid");
        rows.forEach(function (row) { grid.appendChild(personCard(row)); });
        body.appendChild(grid);
      });
      setTimeout(applyFilter);

      var add = button("lg-add", "+ Tambah", function () {
        var row = blankRow("crm");
        model.rows.push(row);
        redraw();
        openPerson(row, true);
      });
      add.setAttribute("aria-label", "Tambah orang CRM");
      body.appendChild(add);

      function summaryOf(row) {
        var n = ticksOf(row).filter(function (v) { return v === true; }).length;
        return {
          name: row.w[C.nama] || (row.r == null ? "Orang baru" : "Belum diisi"),
          empty: !row.w[C.nama],
          meta: [row.w[C.entiti], crmLevelValue(row)].filter(String).join(" · "),
          done: n
        };
      }

      // WhatsApp link from a Malaysian phone number ("012-345 6789" -> 60123456789)
      function waLink(tel) {
        var d = String(tel || "").replace(/\D/g, "");
        if (d.length < 9) return "";
        if (d.charAt(0) === "0") d = "6" + d;
        return "https://wa.me/" + d;
      }

      function initials(name) {
        var p = String(name || "").replace(/^\s*(cikgu|cg|ustazah|ustaz|encik|puan|tuan|en|pn|dr|hj|hjh)\b\.?\s*/i, "").trim().split(/\s+/).filter(Boolean);
        return ((p[0] || "?").charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase();
      }
      // One icon per person: initials inside a ring that shows the checklist so far. A named person opens their
      // profile page (#/CAW/SEKOLAH/crm/<row>); an empty slot opens the form straight away.
      function personCard(row) {
        var sm = summaryOf(row), level = crmLevelValue(row);
        var b = button("lg-person-row crm-tile" + (sm.empty ? " is-empty" : "") + (/blacklist/i.test(level) ? " is-black" : ""), null, function () {
          if (sm.empty || row.r == null) openPerson(row, row.r == null); else location.hash = schoolHash("crm") + "/" + row.r;
        });
        b.dataset.search = [row.w[C.nama], row.w[C.entiti], row.w[C.pic], level].join(" ").toLowerCase();
        b.dataset.ada = filled(row.w[C.nama]) ? "1" : "0";
        b.dataset.isnew = row.r == null ? "1" : "0";
        var ring = el("span", "crm-ring");
        ring.style.setProperty("--p", (checks.length ? Math.round(sm.done / checks.length * 100) : 0) + "%");
        var face = el("span", "crm-face", sm.empty ? null : initials(row.w[C.nama]));
        if (sm.empty) face.appendChild(icon("tambah"));
        ring.appendChild(face);
        if (level) ring.appendChild(el("span", "crm-level", /blacklist/i.test(level) ? "!" : level));
        b.appendChild(ring);
        b.appendChild(el("span", "crm-name", sm.empty ? row.w[C.entiti] || sm.name : sm.name));
        b.appendChild(el("span", "crm-sub", sm.empty ? "Belum diisi" : row.w[C.entiti] || "–"));
        b.setAttribute("aria-label", [sm.name, row.w[C.entiti], level, sm.done + " daripada " + checks.length + " checklist"].filter(String).join(", "));
        return b;
      }

      // Profile page of one cikgu, laid out like Profil Mutarobbi (.pj-* styles). Read only: Edit opens the form.
      state.crmProfile = function (host, r) {
        host.textContent = "";
        var row = model.rows.filter(function (x) { return x.r != null && String(x.r) === String(r); })[0];
        if (!row || !hasContent(row.w, "crm")) {
          host.appendChild(el("p", "lg-empty", "Cikgu ini tidak dijumpai. Mungkin sudah dipadam dalam sheet."));
          return;
        }
        var sm = summaryOf(row), ticks = ticksOf(row), level = crmLevelOf(ticks), black = /blacklist/i.test(row.w[C.level] || "");
        function ic(node, name) { var i = el("span", "pj-ic"); i.appendChild(icon(name)); node.insertBefore(i, node.firstChild); return node; }
        function edit() { openPerson(row, false); }

        var hero = el("section", "pj-hero");
        hero.appendChild(el("div", "pj-avatar", sm.empty ? "?" : initials(sm.name)));
        var ht = el("div", "pj-hero-text");
        ht.appendChild(el("h1", "pj-hero-name", sm.name));
        ht.appendChild(el("span", "pj-hero-badge" + (black ? " is-black" : ""), black ? "BLACKLIST" : level ? "Level " + level : "Belum L1"));
        var meta = el("div", "pj-hero-meta");
        [["cikgu", row.w[C.entiti]], ["sekolah", state.sekolah], ["profil", row.w[C.pic] && "PIC " + row.w[C.pic]]].forEach(function (m) {
          if (m[1]) meta.appendChild(ic(el("span", "pj-hero-chip", m[1]), m[0]));
        });
        ht.appendChild(meta);
        hero.appendChild(ht);
        host.appendChild(hero);

        host.appendChild(ic(button("pj-edit-big", "Edit Maklumat", edit), "panduan"));
        var acts = el("div", "pj-acts");
        var wa = waLink(row.w[C.tel]);
        if (wa) {
          var a = el("a", "pj-act", "WhatsApp");
          a.href = wa; a.target = "_blank"; a.rel = "noopener";
          acts.appendChild(ic(a, "chat"));
          var tel = el("a", "pj-act", "Telefon");
          tel.href = "tel:" + String(row.w[C.tel]).replace(/[^\d+]/g, "");
          acts.appendChild(ic(tel, "telefon"));
        }
        if (acts.firstChild) host.appendChild(acts);   // no phone number: nothing to show

        function section(title, iconName, count) {
          var det = el("details", "pj-sec"), sum = el("summary", "pj-sec-head"), body = el("div", "pj-sec-body");
          det.open = true;
          sum.appendChild(ic(el("span", "pj-sec-title", title), iconName));
          if (count) sum.appendChild(el("span", "pj-count", count));
          det.appendChild(sum); det.appendChild(body);
          host.appendChild(det);
          return body;
        }
        var born = isoDate(row.w[C.lahir]).split("-");
        var dl = el("dl", "pj-pairs");
        [["Nombor telefon", row.w[C.tel]], ["Tarikh lahir", born.length === 3 ? +born[2] + "/" + +born[1] + "/" + born[0] : row.w[C.lahir]],
         ["PIC CRM", row.w[C.pic]], ["Nota", row.w[C.nota]]]
          // no longer asked: shown only where the sheet has an old value
          .concat(filled(row.w[C.perm]) ? [["Pemanfaatan", row.w[C.perm]]] : [])
          .forEach(function (p) {
          var v = String(p[1] == null ? "" : p[1]).trim(), dd = el("dd", v ? null : "is-empty", v || "–");
          if (/^https?:\/\/\S+$/i.test(v)) {
            var link = el("a", null, "Buka pautan ↗");
            link.href = v; link.target = "_blank"; link.rel = "noopener";
            dd.textContent = ""; dd.appendChild(link);
          }
          dl.appendChild(el("dt", null, p[0]));
          dl.appendChild(dd);
        });
        section("Maklumat", "profil").appendChild(dl);

        if (kpi.sigma) {   // the sheet has the 6 Sigma column (migration 009)
          var sg = section("6 Sigma", "mutarobbi"), net = String(row.w[C.sigma] || "").trim();
          sg.classList.add("crm-sigma");
          sg.appendChild(el("p", "crm-hint", SIGMA_HINT + "."));
          sg.appendChild(el("p", net ? "crm-sigma-text" : "pj-none", net || "Belum diisi"));
        }

        var cl = section("Checklist hubungan", "simpan", sm.done + "/" + checks.length);
        var at = 0;
        crmLevels().forEach(function (L) {
          var g = el("div", "lg-crmgroup"), gh = el("div", "lg-crmgroup-head"), ul = el("ul", "crm-ticks"), got = 0;
          for (var j = 0; j < L.count && at < checks.length; j++, at++) {
            var on = ticks[at] === true;
            if (on) got++;
            var li = el("li", on ? "is-on" : "", checks[at]);
            li.insertBefore(el("span", "crm-tick", on ? "✓" : ""), li.firstChild);
            li.appendChild(el("span", "sr-only", on ? " (selesai)" : " (belum)"));
            ul.appendChild(li);
          }
          gh.appendChild(el("span", "lg-crmgroup-l", "L" + L.n));
          gh.appendChild(el("span", "lg-crmgroup-name", L.name));
          gh.appendChild(el("span", "lg-crmlevel-n", got + "/" + L.count));
          g.classList.toggle("is-done", got === L.count);
          g.appendChild(gh); g.appendChild(ul);
          cl.appendChild(g);
        });
      };
      if (state.person) paintPerson();   // the rows were redrawn (edited or saved) while a profile is open

      // Nothing is kept until Simpan CRM is pressed: closing the form any other way puts the person back as they were.
      function openPerson(row, isNew) {
        var modal, was = row.w.slice(), touched = false, keep = false, drop = false;
        function ch() {
          touched = true;
          var sm = summaryOf(row);
          modal.setTitle(sm.name, sm.empty);
          modal.setSubtitle([sm.meta, sm.done + "/" + checks.length + " checklist"].filter(String).join(" · "));
          paintTabs();
          changed();
        }
        // One icon per part of the form (Maklumat, 6 Sigma, Checklist): tapping it shows that part only.
        // Every part stays in the page, so Simpan CRM saves them all.
        var inner = el("div", "ym-form crm-form"), nav = el("nav", "crm-tabs"), tabs = [], pane;
        nav.setAttribute("aria-label", "Bahagian borang");
        inner.appendChild(nav);
        function part(label, iconName, sub) {
          var box = el("section", "crm-pane"), b = button("crm-tab", null, function () { showPart(b); });
          var ic = el("span", "sc-tile-ic");
          ic.appendChild(icon(iconName));
          b.appendChild(ic);
          b.appendChild(el("span", "crm-tab-label", label));
          b.appendChild(el("span", "crm-tab-sub"));
          box.setAttribute("aria-label", label);
          nav.appendChild(b);
          inner.appendChild(box);
          tabs.push({ b: b, box: box, sub: sub });
          return box;
        }
        function showPart(b) {
          tabs.forEach(function (x) {
            var on = x.b === b;
            x.box.hidden = !on;
            x.b.classList.toggle("is-on", on);
            x.b.setAttribute("aria-pressed", on ? "true" : "false");
          });
          var scroller = inner.closest(".ym-body");
          if (scroller) scroller.scrollTop = 0;
        }
        function paintTabs() { tabs.forEach(function (x) { x.b.querySelector(".crm-tab-sub").textContent = x.sub(); }); }
        function filledOf(idx) { return idx.filter(function (n) { return filled(row.w[n]); }).length + "/" + idx.length; }
        // a small icon in front of a field's label
        function withIc(box, name) {
          var lab = box.querySelector(".lg-label"), s = el("span", "pj-ic");
          s.appendChild(icon(name));
          lab.insertBefore(s, lab.firstChild);
          return box;
        }

        var basicCols = [C.entiti, C.nama, C.tel, C.pic, C.nota];
        pane = part("Maklumat", "profil", function () { return filledOf(basicCols); });
        var basic = el("div", "lg-fields");
        basic.appendChild(withIc(entitiField(row, kpi.entiti || [], ch), "cikgu"));
        // CRM aktif (the Ada / Tiada column) follows the name: filled in = aktif. No tick to remember.
        function syncAda() { row.w[C.ada] = filled(row.w[C.nama]); }
        syncAda();
        basic.appendChild(withIc(textField("Nama", row, C.nama, {}, function () { syncAda(); ch(); }), "profil"));
        basic.appendChild(withIc(textField("Nombor telefon", row, C.tel, { type: "tel" }, ch), "telefon"));
        // Tarikh Lahir (AH) only once the server sends that column (Apps Script v21 and migration 008)
        var srv = (state.school && state.school.sections && state.school.sections.crm && state.school.sections.crm.rows) || [];
        if (srv.some(function (x) { return x.v && x.v.length > C.lahir; })) {
          basicCols.push(C.lahir);
          basic.appendChild(withIc(textField("Tarikh lahir", row, C.lahir, { type: "date", forceDate: true }, ch), "minggu"));
        }
        basic.appendChild(withIc(textField("PIC CRM", row, C.pic, {}, ch), "pr"));
        // Nota (L) took the place of Pemanfaatan (F), which is no longer asked; old values stay in the sheet
        basic.appendChild(withIc(textField("Nota (suka apa dan sebagainya)", row, C.nota, {}, ch), "panduan"));
        pane.appendChild(basic);

        // Kategori Cikgu, Phase, Plan Tarikh Kelas Tambahan and Collect Video Feedback are no longer asked (their sheet columns are left as they are).

        if (kpi.sigma) {
          pane = part("6 Sigma", "mutarobbi", function () { return filled(row.w[C.sigma]) ? "Diisi" : "Kosong"; });
          var sigmaBox = el("div", "lg-fields");
          var sigma = textField(SIGMA_HINT, row, C.sigma, { long: true, rows: 4, wide: true }, ch);
          sigma.querySelector("textarea").placeholder = "Cth: Rapat dengan YDP PIBG (usahawan, alumni sekolah ini) dan pegawai PPD (bekas guru besar)";
          sigmaBox.appendChild(sigma);
          pane.appendChild(sigmaBox);
        }

        pane = part("Checklist", "simpan", function () { return summaryOf(row).done + "/" + checks.length; });
        // Level CRM: worked out from the checklist below, never typed in
        var levelBox = el("div", "lg-crmlevel");
        pane.appendChild(levelBox);
        var black = el("label", "lg-check lg-crmlevel-black");
        var blackCb = el("input"); blackCb.type = "checkbox";
        black.appendChild(blackCb);
        black.appendChild(el("span", null, "BLACKLIST (tanda sendiri)"));
        blackCb.addEventListener("change", function () {
          row.w[C.level] = blackCb.checked ? "BLACKLIST" : "";
          syncLevel();
          ch();
        });
        // Writes the level for the ticks into the row, and shows it with how far each level is
        function syncLevel() {
          var isBlack = /blacklist/i.test(row.w[C.level] || "");
          blackCb.checked = isBlack;
          if (!isBlack) row.w[C.level] = crmLevelValue(row);
          var ticks = ticksOf(row), n = crmLevelOf(ticks);
          levelBox.textContent = "";
          var top = el("div", "lg-crmlevel-top");
          top.appendChild(el("span", "lg-crmlevel-label", kpi.headers[2] || "Level CRM"));
          top.appendChild(el("strong", "lg-crmlevel-val" + (isBlack ? " is-black" : n ? "" : " is-none"),
            isBlack ? "BLACKLIST" : n ? "L" + n + " · " + crmLevels()[n - 1].name : "Belum L1"));
          levelBox.appendChild(top);
          var bar = el("div", "lg-crmlevel-steps");
          crmLevels().forEach(function (L) { bar.appendChild(el("i", L.n <= n ? "is-done" : L.n === n + 1 ? "is-next" : "")); });
          levelBox.appendChild(bar);
          levelBox.appendChild(el("p", "lg-crmlevel-hint", isBlack ? "Level dikunci sebagai BLACKLIST."
            : "Dikira automatik: tick semua checklist satu level untuk naik ke level seterusnya."));
          levelBox.appendChild(black);
          // per-level counters on the group headings
          var i = 0;
          crmLevels().forEach(function (L) {
            var got = ticks.slice(i, i + L.count).filter(function (v) { return v === true; }).length;
            i += L.count;
            var h = inner.querySelector('[data-crm-level="' + L.n + '"] .lg-crmlevel-n');
            if (h) h.textContent = got + "/" + L.count;
            var g = inner.querySelector('[data-crm-level="' + L.n + '"]');
            if (g) g.classList.toggle("is-done", got === L.count);
          });
        }

        // Ticks grouped by the level they belong to
        var at = 0;
        crmLevels().forEach(function (L) {
          var g = el("div", "lg-crmgroup");
          g.dataset.crmLevel = L.n;
          var gh = el("div", "lg-crmgroup-head");
          gh.appendChild(el("span", "lg-crmgroup-l", "L" + L.n));
          gh.appendChild(el("span", "lg-crmgroup-name", L.name));
          gh.appendChild(el("span", "lg-crmlevel-n"));
          g.appendChild(gh);
          var list = el("div", "lg-checklist");
          for (var j = 0; j < L.count && at < checks.length; j++, at++) {
            list.appendChild(checkField(checks[at], row, C.check + at, function () { syncLevel(); ch(); }));
          }
          g.appendChild(list);
          var how = checks.length === 17 ? null : CRM_HOW[L.n];
          if (how) {
            var det = el("details", "lg-crmhow");
            det.appendChild(el("summary", null, "Cara capai L" + L.n));
            if (L.n === 1) {
              how.forEach(function (part) {
                det.appendChild(el("p", "lg-crmhow-item", part[0]));
                var ol = el("ol");
                part[1].forEach(function (t) { ol.appendChild(el("li", null, t)); });
                det.appendChild(ol);
              });
            } else {
              var ol = el("ol");
              how.forEach(function (t) { ol.appendChild(el("li", null, t)); });
              det.appendChild(ol);
            }
            g.appendChild(det);
          }
          pane.appendChild(g);
        });
        if (at < checks.length) {   // a sheet with more ticks than the levels know about: show them too
          var rest = el("div", "lg-checklist");
          for (; at < checks.length; at++) rest.appendChild(checkField(checks[at], row, C.check + at, function () { syncLevel(); ch(); }));
          pane.appendChild(rest);
        }
        syncLevel();
        paintTabs();
        showPart(tabs[0].b);

        if (row.r == null) {
          inner.appendChild(button("link-btn lg-remove", "Buang orang baru ini", function () {
            drop = true;
            modal.close();
          }));
        }

        var sm = summaryOf(row);
        modal = window.YoshModal.open({
          title: sm.name, titleEmpty: sm.empty,
          subtitle: [sm.meta, sm.done + "/" + checks.length + " checklist"].filter(String).join(" · "),
          body: inner,
          focusFirst: isNew,
          actions: [{ label: "Simpan CRM", primary: true, onClick: function (m) { keep = true; m.close(); saveNow(); } }],
          canClose: function () {
            if (!touched) return true;
            window.YoshModal.confirm({ title: "Tutup tanpa simpan?", text: "Apa yang anda isi belum disimpan dan akan hilang.",
                                       ok: "Buang perubahan", cancel: "Teruskan isi", danger: true })
              .then(function (yes) { if (yes) modal.close(); });
            return false;
          },
          onClose: function () {
            if (!keep) row.w = was;
            // a new person with nothing in it (or removed) leaves the list; one whose save failed stays
            if (row.r == null && (drop || (!row.w[C.entiti] && !hasContent(row.w, "crm")))) model.rows = model.rows.filter(function (x) { return x !== row; });
            redraw();
            paintSaveBar();
          }
        });
      }
    },

    // One cell in the sheet holds every alumni, one per line: "1. Adam Harith (SPM 2019)".
    // The form edits them as Nama + Tahun SPM pairs and writes the lines back.
    alumni: function (body, model, changed, redraw, saveNow) {
      var row = model.rows[0];
      if (!row) return body.appendChild(el("p", "lg-empty", "Bahagian ini tiada dalam tab sekolah."));
      if (row.lock[0]) return body.appendChild(el("p", "lg-empty", "Sel alumni bercantum dalam sheet — kemas kini terus di sheet."));
      if (!model.alumni || alumniText(model.alumni) !== String(row.w[0] || "")) model.alumni = parseAlumni(row.w[0]);
      var list = model.alumni;
      function sync() { row.w[0] = alumniText(list); changed(); }
      function open(a, isNew) {
        var e = { nama: a.nama, tahun: a.tahun };
        itemForm({
          title: isNew ? "Alumni baru" : a.nama || "Alumni", isNew: isNew,
          build: function (f, ch) {
            f.appendChild(plainField("Nama", e.nama, {}, function (v) { e.nama = v; ch(); }));
            f.appendChild(plainField("Tahun SPM", e.tahun, { inputmode: "numeric", maxlength: 4, placeholder: "cth. 2019" },
              function (v) { e.tahun = v.replace(/\D/g, ""); ch(); }));
          },
          problem: function () { return e.nama.trim() ? "" : "Isi nama alumni dahulu."; },
          keep: function () { a.nama = e.nama; a.tahun = e.tahun; if (isNew) list.push(a); sync(); },
          remove: isNew ? null : function () { list.splice(list.indexOf(a), 1); sync(); },
          redraw: redraw, save: saveNow
        });
      }
      var items = el("div", "lg-items");
      list.forEach(function (a) { items.appendChild(appRow(a.nama || "Tanpa nama", a.tahun ? "SPM " + a.tahun : "", function () { open(a, false); })); });
      if (list.length) body.appendChild(items);
      else body.appendChild(el("p", "lg-empty", "Belum ada alumni direkodkan."));
      body.appendChild(button("lg-add", "+ Tambah alumni", function () { open({ nama: "", tahun: "" }, true); }));
    },

    analisa: function (body, model, changed) {
      var row = model.rows[0];
      if (!row) return body.appendChild(el("p", "lg-empty", "Bahagian ini tiada dalam tab sekolah."));
      body.appendChild(textField("Analisis situasi semasa sekolah", row, 0, { long: true, rows: 6, wide: true }, changed));
    },

    planning: tableSection([
      { i: 0, label: "Tindakan yang dirancang", long: true, wide: true },
      { i: 1, label: "Tarikh", type: "date" }
    ], "+ Tambah perkara", "Belum ada perkara dirancang.", { removable: true }),

    program: tableSection([
      { i: 0, label: "Nama program" }, { i: 1, label: "Tarikh" }, { i: 2, label: "Niche" },
      { i: 3, label: "Penglibatan", long: true, wide: true }, { i: 4, label: "Reporting", check: true }
    ], "+ Tambah program", "Belum ada program direkodkan."),

    modul: tableSection([
      { i: 0, label: "Nama program" }, { i: 1, label: "Tarikh" }, { i: 2, label: "Niche" },
      { i: 3, label: "Ringkasan pelaksanaan", long: true, wide: true }
    ], "+ Tambah modul", "Belum ada modul untuk tahun depan."),

    peluang: tableSection([
      { i: 0, label: "Peluang" }, { i: 1, label: "Tarikh" },
      { i: 2, label: "Pemanfaatan", long: true, wide: true }
    ], "+ Tambah peluang", "Belum ada peluang direkodkan.")
  };

  // ---------- Images ----------
  // Shrinks a photo to at most 1600px and turns it into JPEG, so phone photos upload quickly.
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      if (file.type === "image/gif") {
        var fr = new FileReader();
        fr.onload = function () { resolve({ mime: file.type, data: String(fr.result).split(",")[1], name: file.name }); };
        fr.onerror = function () { reject(new Error("Gambar tidak dapat dibaca.")); };
        return fr.readAsDataURL(file);
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight;
        var k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        var g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
        resolve({ mime: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1], name: name });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Fail ini bukan gambar yang boleh dibaca.")); };
      img.src = url;
    });
  }

  // Rows with content are shown as editable cards; empty rows stay hidden until "Tambah" is used.
  // opts.removable: saved rows get "Buang" too; it empties the row in the sheet on Simpan (the empty row is
  // then reused by the next "Tambah").
  // The pop-up form of one entry in a list. Like CRM: nothing is kept until Simpan is pressed.
  // o: title, isNew, build(grid, changed), problem() → text or "", keep(), cancel(), remove (or null), redraw, save
  function itemForm(o) {
    var modal, touched = false, kept = false;
    var inner = el("div", "ym-form"), grid = el("div", "lg-fields"), err = el("p", "borang-error-summary");
    err.setAttribute("role", "alert");
    err.hidden = true;
    o.build(grid, function () { touched = true; err.hidden = true; });
    inner.appendChild(grid);
    inner.appendChild(err);
    function finish(act) { kept = true; act(); modal.close(); o.save(); }
    if (o.remove) inner.appendChild(button("link-btn lg-remove", "Buang", function () {
      window.YoshModal.confirm({ title: "Buang " + o.title + "?", text: "Ia dibuang daripada senarai sekolah ini.",
                                 ok: "Buang", cancel: "Batal", danger: true })
        .then(function (yes) { if (yes) finish(o.remove); });
    }));
    modal = window.YoshModal.open({
      title: o.title, subtitle: state.sekolah, body: inner, focusFirst: o.isNew,
      actions: [{ label: "Simpan", primary: true, onClick: function () {
        var p = o.problem();
        if (p) { err.textContent = p; err.hidden = false; return; }
        finish(o.keep);
      } }],
      canClose: function () {
        if (!touched) return true;
        window.YoshModal.confirm({ title: "Tutup tanpa simpan?", text: "Apa yang anda isi belum disimpan dan akan hilang.",
                                   ok: "Buang perubahan", cancel: "Teruskan isi", danger: true })
          .then(function (yes) { if (yes) modal.close(); });
        return false;
      },
      onClose: function () {
        if (!kept && o.cancel) o.cancel();
        o.redraw();
        paintSaveBar();
      }
    });
  }

  // A list of entries (one sheet row each): a line per entry, tapped to open its form
  function tableSection(fields, addLabel, emptyText, opts) {
    opts = opts || {};
    return function (body, model, changed, redraw, saveNow) {
      var key = model.key;
      var rows = model.rows.filter(function (row) {
        return !row.removed && (row.r == null || row.shown || hasContent(row.v, key));
      });
      function open(row, isNew) {
        var was = row.w.slice();
        itemForm({
          title: isNew ? addLabel.replace(/^\+ Tambah (.)(.*)$/, function (m, a, b) { return a.toUpperCase() + b + " baru"; }) : String(row.w[0] || "").trim() || "Tanpa nama",
          isNew: isNew,
          build: function (f, ch) {
            fields.forEach(function (fd) {
              if (fd.check) f.appendChild(checkField(fd.label, row, fd.i, ch, "is-solo"));
              else f.appendChild(textField(fd.label, row, fd.i, { long: fd.long, wide: fd.wide, rows: 3, type: fd.type }, ch));
            });
          },
          problem: function () { return isNew && !hasContent(row.w, key) ? "Isi sekurang-kurangnya satu ruangan dahulu." : ""; },
          keep: function () {
            if (isNew && row.r == null) model.rows.push(row);
            if (isNew) row.shown = true;
            changed();
          },
          cancel: function () { row.w = was; },
          remove: !isNew && (row.r == null || (opts.removable && !row.lock.some(Boolean))) ? function () {
            if (row.r == null) model.rows.splice(model.rows.indexOf(row), 1);
            else {
              row.w = row.w.map(function (v) { return v === true || v === false ? false : ""; });
              row.removed = true; row.shown = false;
            }
            changed();
          } : null,
          redraw: redraw, save: saveNow
        });
      }
      var items = el("div", "lg-items");
      rows.forEach(function (row) {
        var sub = fields.filter(function (fd) { return fd.i && !fd.long && !fd.check && filled(row.w[fd.i]); }).map(function (fd) {
          var d = fd.type === "date" && String(row.w[fd.i]).match(/^(\d{4})-(\d{2})-(\d{2})$/);
          return d ? +d[3] + "/" + +d[2] + "/" + d[1] : row.w[fd.i];
        }).join(" · ");
        var tick = fields.filter(function (fd) { return fd.check && row.w[fd.i] === true; })[0];
        items.appendChild(appRow(String(row.w[0] || "").trim() || "Tanpa nama", sub, function () { open(row, false); }, { tag: tick ? tick.label + " ✓" : "" }));
      });
      if (rows.length) body.appendChild(items);
      else body.appendChild(el("p", "lg-empty", emptyText));
      body.appendChild(button("lg-add", addLabel, function () {
        // Reuse an empty row of the sheet first so the tab doesn't grow needlessly.
        var spare = model.rows.filter(function (row) {
          return row.r != null && !row.shown && !hasContent(row.v, key) && !row.lock.some(Boolean);
        })[0];
        open(spare || blankRow(key), true);
      }));
    };
  }

  // Start once the visitor has logged in (components/gate.js).
  if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
