// Alumni (user portal): pick a cawangan, then view, add and update the "Alumni Back to School"
// entries in that cawangan's tab of the Alumni sheet. Backend: backend/apps-script/legality/Legality.gs (readAlumni / saveAlumni).
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var root = document.getElementById("root");
  var crumbs = document.getElementById("crumbs");
  var toastEl = document.getElementById("toast");
  var state = { cawangan: null, data: null, rows: [], dirty: false };
  var newUid = 0;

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
    if (e && e.kod && window.YoshGate) { root.textContent = ""; window.YoshGate.show("Kod akses telah ditukar. Masukkan kod baru."); window.YoshGate.ready(route); return; }
    var box = message("Tidak dapat dimuatkan", YoshErr(e), "warn");
    box.appendChild(button("link-btn", "Cuba lagi", route));
  }

  // ---------- Routing: #/ · #/CAWANGAN ----------

  function route() {
    var parts = location.hash.replace(/^#\/?/, "").split("/");
    var c = decodeURIComponent(parts[0] || "");
    state.cawangan = CAWANGAN.indexOf(c) > -1 ? c : null;
    state.addNow = parts[1] === "tambah";   // #/CAW/tambah: open the add popup once the list is in
    state.dirty = false;
    renderCrumbs();
    if (!Api || !Api.configured) return message("Belum disambungkan", "Pautan Apps Script belum dimasukkan dalam src/config/config.js.", "warn");
    if (!state.cawangan) return showCawangan();
    showList();
  }
  function leaveAsk() {
    return window.YoshModal.confirm({ title: "Tinggalkan tanpa simpan?", text: "Ada perubahan yang belum disimpan. Ia akan hilang jika anda keluar.",
                                      ok: "Tinggalkan", cancel: "Teruskan edit", danger: true });
  }
  function go(hash) {
    if (state.dirty) {
      leaveAsk().then(function (yes) { if (yes) { state.dirty = false; location.hash = hash; } });
      return;
    }
    location.hash = hash;
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("beforeunload", function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

  function renderCrumbs() {
    crumbs.textContent = "";
    var a = el("a", "lg-crumb" + (state.cawangan ? "" : " is-current"), "Cawangan");
    a.href = "#/";
    a.addEventListener("click", function (e) { e.preventDefault(); go("#/"); });
    crumbs.appendChild(a);
    if (state.cawangan) {
      crumbs.appendChild(el("span", "lg-crumb-sep", "›"));
      crumbs.appendChild(el("span", "lg-crumb is-current", window.YoshCaw(state.cawangan)));
    }
  }

  // ---------- Step 1: cawangan ----------

  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  function shell(title, back) {
    if (window.YoshShell) window.YoshShell.setTitle(title, back ? function () { go(back); } : null);
  }

  function showCawangan() {
    shell(null);
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Alumni"));
    root.appendChild(el("p", "app-lead", "Alumni Back to School, terus melangkah."));
    // Main action: register a new alumni in the cawangan used last (or pick one first)
    var last = "";
    try { last = localStorage.getItem("alumni:cawangan") || ""; } catch (e) {}
    var cta = button("al-cta", null, function () {
      if (CAWANGAN.indexOf(last) > -1) go("#/" + encodeURIComponent(last) + "/tambah");
      else { toast("Pilih cawangan dahulu, kemudian tekan + Tambah alumni."); list.scrollIntoView({ behavior: "smooth", block: "center" }); }
    });
    var plus = el("span", "al-cta-icon"); plus.appendChild(icon("tambah")); cta.appendChild(plus);
    cta.appendChild(el("span", null, "Daftar alumni baru" + (CAWANGAN.indexOf(last) > -1 ? " · " + window.YoshCaw(last) : "")));
    root.appendChild(cta);
    root.appendChild(el("p", "app-label", "Cawangan"));
    var list = el("div", "app-list");
    CAWANGAN.forEach(function (c) {
      var r = button("app-row", null, function () {
        try { localStorage.setItem("alumni:cawangan", c); } catch (e) {}
        go("#/" + encodeURIComponent(c));
      });
      var pin = el("span", "app-row-icon"); pin.appendChild(icon("pin")); r.appendChild(pin);
      var txt = el("span", "app-row-text");
      txt.appendChild(el("span", "app-row-title", window.YoshCaw(c)));
      r.appendChild(txt);
      var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch);
      list.appendChild(r);
    });
    root.appendChild(list);
  }

  // ---------- Step 2: alumni list ----------

  function hasContent(vals) { return vals.some(function (v) { return v !== "" && v !== false; }); }

  function showList() {
    shell("Alumni · " + window.YoshCaw(state.cawangan), "#/");
    root.textContent = "";
    root.appendChild(el("p", "borang-status", "Memuatkan alumni " + window.YoshCaw(state.cawangan) + "…"));
    // the copy from this session is drawn at once; the server's answer replaces it unless something is being edited
    var caw = state.cawangan;
    Api.fresh({ action: "alumni", cawangan: caw }, function (d, isCopy) {
      if (state.cawangan !== caw) return;
      if (!isCopy && state.data && (state.dirty || document.querySelector("dialog.ym[open]"))) return;
      take(d);
      draw();
    }).catch(fail);
  }
  function take(d) {
    state.data = d;
    state.rows = d.rows.filter(function (r) { return hasContent(r.v); })
      .map(function (r) { return { r: r.r, v: r.v.slice(), w: r.v.slice() }; });
  }

  function draw() {
    var cols = state.data.columns;
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", window.YoshCaw(state.cawangan)));
    var card = el("section", "borang-card lg-section al-card");
    var head = el("div", "lg-section-head");
    head.appendChild(el("h2", "borang-section", "Alumni Back to School"));
    var badge = el("span", "lg-unsaved", "Belum disimpan");
    badge.hidden = true;
    head.appendChild(badge);
    card.appendChild(head);

    var tools = el("div", "lg-tools al-tools");
    var search = el("input", "borang-input lg-search");
    search.type = "search";
    search.placeholder = "Cari nama, sekolah atau program";
    search.setAttribute("aria-label", "Cari alumni");
    var count = el("span", "al-count");
    var addBtn = button("lg-add-btn", "+ Tambah alumni");
    var searchRow = el("div", "lg-search-row");
    searchRow.appendChild(search);
    searchRow.appendChild(addBtn);
    tools.appendChild(searchRow);
    tools.appendChild(count);
    card.appendChild(tools);

    var list = el("div", "al-list");
    card.appendChild(list);

    function markDirty() {
      state.dirty = state.rows.some(function (row) {
        if (row.r == null) return hasContent(row.w);
        return row.w.some(function (v, i) { return v !== row.v[i]; });
      });
      badge.hidden = !state.dirty;
    }

    function summaryOf(row) {
      return {
        name: row.w[0] || (row.r == null ? "Alumni baru" : "Tanpa nama"),
        empty: !row.w[0],
        meta: [row.w[1], row.w[6]].filter(String).join(" · ")
      };
    }

    // One line per alumni in the list; tapping it opens the popup with all the details.
    function rowCard(row, n) {
      var sm = summaryOf(row);
      var card = button("lg-person lg-person-btn" + (row.r == null ? " is-new" : ""), null, function () { openRow(row, false); });
      card.appendChild(el("span", "al-num", String(n)));
      var left = el("span", "lg-person-left");
      left.appendChild(el("span", "lg-person-name" + (sm.empty ? " is-empty" : ""), sm.name));
      left.appendChild(el("span", "lg-person-meta", sm.meta));
      card.appendChild(left);
      card.appendChild(el("span", "lg-person-go", "›"));
      return card;
    }

    function openRow(row, isNew) {
      var modal, was = row.w.slice(), touched = false, kept = false;
      function ch() {
        touched = true;
        var sm = summaryOf(row);
        modal.setTitle(sm.name, sm.empty);
        modal.setSubtitle(sm.meta);
        markDirty();
      }
      var form = el("div", "ym-form");
      var grid = el("div", "lg-fields");
      var checks = el("div", "lg-checklist");
      cols.forEach(function (col, j) {
        if (col.kind === "check") {
          var lab = el("label", "lg-check");
          var cb = el("input");
          cb.type = "checkbox";
          cb.checked = row.w[j] === true;
          cb.addEventListener("change", function () { row.w[j] = cb.checked; ch(); });
          lab.appendChild(cb);
          lab.appendChild(el("span", null, col.label));
          checks.appendChild(lab);
          return;
        }
        var box = el("div", "lg-field" + (j === 0 ? " is-wide" : "") + (col.kind === "list" ? " borang-field" : ""));
        var id = "al-f" + j;
        var label = el("label", "lg-label", col.label);
        label.htmlFor = id;
        var input;
        if (col.kind === "list") {
          input = el("select");
          var opts = col.options.slice();
          if (row.w[j] && opts.indexOf(row.w[j]) < 0) opts.unshift(row.w[j]);
          input.appendChild(new Option("—", ""));
          opts.forEach(function (o) { input.appendChild(new Option(o, o)); });
          input.value = row.w[j] || "";
          input.addEventListener("change", function () { row.w[j] = input.value; ch(); });
        } else {
          input = el("input", "borang-input");
          input.value = row.w[j] || "";
          input.addEventListener("input", function () { row.w[j] = input.value; ch(); });
        }
        input.id = id;
        box.appendChild(label);
        box.appendChild(input);
        if (input.tagName === "SELECT" && window.YoshChips) window.YoshChips(input);
        grid.appendChild(box);
      });
      form.appendChild(el("h3", "ym-sec", "Maklumat"));
      form.appendChild(grid);
      if (checks.children.length) {
        form.appendChild(el("h3", "ym-sec", "Progress"));
        form.appendChild(checks);
      }
      if (row.r == null) {
        form.appendChild(button("link-btn lg-remove", "Buang alumni baru ini", function () {
          state.rows.splice(state.rows.indexOf(row), 1);
          markDirty();
          modal.close();
        }));
      }
      var sm = summaryOf(row);
      modal = window.YoshModal.open({
        title: sm.name, titleEmpty: sm.empty, subtitle: sm.meta,
        body: form, focusFirst: isNew,
        actions: [{ label: "Simpan", primary: true, onClick: function (m) { kept = true; m.close(); save.click(); } }],
        // like CRM: closing the form any other way keeps nothing
        canClose: function () {
          if (!touched) return true;
          window.YoshModal.confirm({ title: "Tutup tanpa simpan?", text: "Apa yang anda isi belum disimpan dan akan hilang.",
                                     ok: "Buang perubahan", cancel: "Teruskan isi", danger: true })
            .then(function (yes) { if (yes) modal.close(); });
          return false;
        },
        onClose: function () {
          if (!kept) row.w = was;
          if (row.r == null && !hasContent(row.w)) state.rows = state.rows.filter(function (x) { return x !== row; });
          markDirty();
          drawList();
        }
      });
    }

    function drawList() {
      list.textContent = "";
      var q = search.value.trim().toLowerCase();
      var shown = state.rows.filter(function (row) {
        return !q || row.r == null || row.w.some(function (v) { return typeof v === "string" && v.toLowerCase().indexOf(q) > -1; });
      });
      // New (unsaved) alumni first, so the one just added is right under the search bar.
      var fresh = shown.filter(function (row) { return row.r == null; }).reverse();
      fresh.forEach(function (row) { list.appendChild(rowCard(row, "Baru")); });
      var saved = state.rows.filter(function (row) { return row.r != null; });
      shown.filter(function (row) { return row.r != null; })
        .forEach(function (row) { list.appendChild(rowCard(row, saved.indexOf(row) + 1)); });
      if (!shown.length) list.appendChild(el("p", "lg-empty", state.rows.length ? "Tiada alumni sepadan." : "Belum ada alumni untuk cawangan ini."));
      count.textContent = state.rows.filter(function (r) { return r.r != null; }).length + " alumni";
    }
    search.addEventListener("input", drawList);
    drawList();
    if (state.addNow) {
      state.addNow = false;
      history.replaceState(null, "", "#/" + encodeURIComponent(state.cawangan));
      setTimeout(function () { addBtn.click(); });
    }

    addBtn.addEventListener("click", function () {
      var blank = cols.map(function (c) { return c.kind === "check" ? false : ""; });
      state.rows.push({ r: null, v: blank.slice(), w: blank });
      search.value = "";
      drawList();
      openRow(state.rows[state.rows.length - 1], true);
    });

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    var save = button("borang-submit lg-btn-sm", "Simpan", function () {
      var edits = [], adds = [];
      state.rows.forEach(function (row) {
        if (row.r == null) { if (hasContent(row.w)) adds.push(row.w); return; }
        row.w.forEach(function (v, j) { if (v !== row.v[j]) edits.push({ r: row.r, c: cols[j].c, old: row.v[j], val: v }); });
      });
      if (!edits.length && !adds.length) { toast("Tiada perubahan untuk disimpan."); return; }
      status.hidden = true;
      save.disabled = true; save.textContent = "Menyimpan…";
      Api.post({ action: "saveAlumni", cawangan: state.cawangan, edits: edits, adds: adds })
        .then(function (d) {
          state.rows = d.rows.filter(function (r) { return hasContent(r.v); })
            .map(function (r) { return { r: r.r, v: r.v.slice(), w: r.v.slice() }; });
          state.data = Object.assign({}, state.data, d);
          Api.memoPut({ action: "alumni", cawangan: state.cawangan }, state.data);   // next visit shows this at once
          state.dirty = false;
          draw();
          toast("Alumni disimpan.", "ok");
        })
        .catch(function (e) {
          if (e.kod) return fail(e);
          status.hidden = false;
          status.textContent = "Belum disimpan. " + YoshErr(e);
          save.disabled = false; save.textContent = "Cuba simpan semula";
          save.hidden = false;
        });
    });
    save.hidden = true;   // pressed by the form's Simpan; shown only when a save has failed
    var actions = el("div", "lg-actions");
    actions.appendChild(status);
    actions.appendChild(save);
    card.appendChild(actions);
    root.appendChild(card);
  }

  if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
