// Pentajmikan (user portal): pick a cawangan, then view, add, update and remove the mutarobbi in that cawangan's
// own sheet ("Pentajmikan <CAW>", tab DATA). Backend: Legality.gs readPentajmikan / savePentajmikan.
// Same look as the Alumni page: a list of people, and a popup with the details grouped in parts.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
  var CAW_NAME = { PT: "Pantai Timur", MEA: "MEA (EG/JO)" };
  var root = document.getElementById("root");
  var crumbs = document.getElementById("crumbs");
  var toastEl = document.getElementById("toast");
  var state = { cawangan: null, data: null, rows: [], dirty: false, endUp: "" };

  // Parts of the popup, by column title (anything not listed goes to "Lain-lain").
  var PARTS = [
    ["Mutarobbi", ["NAMA MT", "NAMA M", "NO TELEFON", "FORM", "GENDER", "TIMEFRAME"]],
    ["Sekolah", ["NAMA SEKOLAH", "JENIS SEKOLAH", "NEGERI", "DAERAH", "JAWATAN", "JENIS PENTAJMIKAN", "PENGLIBATAN DALAM SEKOLAH"]],
    ["Keluarga", ["NAMA IBU", "NAMA BAPA", "NO IBU", "NO BAPA", "PEKERJAAN IBU", "PEKERJAAN BAPA"]],
    ["Personal touch", ["PERSONAL TOUCH ('JAMAIE)", "PERSONAL TOUCH (PERSONAL)"]],
    ["End Up", ["END UP"]]
  ];
  var WIDE = ["NAMA MT", "NAMA SEKOLAH", "END UP"];
  var NICE = { "NAMA MT": "Nama mutarobbi", "NAMA M": "Nama murabbi", "NO TELEFON": "No telefon", "TIMEFRAME": "Timeframe",
               "PERSONAL TOUCH ('JAMAIE)": "Personal touch (jama'ie)", "PERSONAL TOUCH (PERSONAL)": "Personal touch (personal)" };
  function nice(label) {
    if (NICE[label]) return NICE[label];
    return label.charAt(0) + label.slice(1).toLowerCase();
  }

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
    if (e && e.kod && window.YoshGate) { root.textContent = ""; window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula."); window.YoshGate.ready(route); return; }
    var box = message("Tidak dapat dimuatkan", (e && e.message) || String(e), "warn");
    box.appendChild(button("link-btn", "Cuba lagi", route));
  }

  // ---------- Routing: #/ · #/CAWANGAN ----------

  function route() {
    var c = decodeURIComponent(location.hash.replace(/^#\/?/, "").split("/")[0] || "");
    state.cawangan = CAWANGAN.indexOf(c) > -1 ? c : null;
    state.dirty = false;
    state.endUp = "";
    renderCrumbs();
    if (!Api || !Api.configured) return message("Belum disambungkan", "Pautan Apps Script belum dimasukkan dalam src/config/config.js.", "warn");
    if (!state.cawangan) return showCawangan();
    showList();
  }
  function go(hash) {
    if (state.dirty && !confirm("Ada perubahan yang belum disimpan. Tinggalkan halaman ini?")) return;
    state.dirty = false;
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
      crumbs.appendChild(el("span", "lg-crumb is-current", CAW_NAME[state.cawangan] || state.cawangan));
    }
  }

  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  function shell(title, back) {
    if (window.YoshShell) window.YoshShell.setTitle(title, back ? function () { go(back); } : null);
  }

  // ---------- Step 1: cawangan ----------

  function showCawangan() {
    shell(null);
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", "Pentajmikan"));
    root.appendChild(el("p", "app-lead", "Database mutarobbi. Setiap cawangan ada sheet sendiri."));
    root.appendChild(el("p", "app-label", "Cawangan"));
    var list = el("div", "app-list");
    var last = "";
    try { last = localStorage.getItem("pentajmikan:cawangan") || ""; } catch (e) {}
    CAWANGAN.forEach(function (c) {
      var r = button("app-row" + (c === last ? " is-last" : ""), null, function () {
        try { localStorage.setItem("pentajmikan:cawangan", c); } catch (e) {}
        go("#/" + encodeURIComponent(c));
      });
      var txt = el("span", "app-row-text");
      txt.appendChild(el("span", "app-row-title", CAW_NAME[c] || c));
      r.appendChild(txt);
      var ch = el("span", "app-row-go"); ch.appendChild(icon("chevron")); r.appendChild(ch);
      list.appendChild(r);
    });
    root.appendChild(list);
  }

  // ---------- Step 2: the cawangan's mutarobbi ----------

  function keep(rows) { return rows.map(function (r) { return { r: r.r, v: r.v.slice(), w: r.v.slice() }; }); }
  function hasContent(vals, cols) {
    return vals.some(function (v, j) { return cols[j].kind !== "id" && cols[j].kind !== "stamp" && String(v || "").trim() !== ""; });
  }
  function colIndex(label) {
    var cols = state.data.columns;
    for (var j = 0; j < cols.length; j++) if (cols[j].label === label) return j;
    return -1;
  }
  function val(row, label) { var j = colIndex(label); return j < 0 ? "" : String(row.w[j] || ""); }

  function showList() {
    var name = CAW_NAME[state.cawangan] || state.cawangan;
    shell("Pentajmikan · " + name, "#/");
    root.textContent = "";
    root.appendChild(el("p", "borang-status", "Memuatkan mutarobbi " + name + "…"));
    // the copy from this session is drawn at once; the server's answer replaces it unless something is being edited
    var caw = state.cawangan;
    Api.fresh({ action: "pentajmikan", cawangan: caw }, function (d, isCopy) {
      if (state.cawangan !== caw) return;
      if (!isCopy && state.data && (state.dirty || document.querySelector("dialog.ym[open]"))) return;
      state.data = d;
      state.rows = keep(d.rows);
      draw();
    }).catch(fail);
  }

  function draw() {
    var cols = state.data.columns;
    root.textContent = "";
    root.appendChild(el("h1", "app-h1", CAW_NAME[state.cawangan] || state.cawangan));

    var card = el("section", "borang-card lg-section al-card");
    var top = el("div", "lg-section-head");
    top.appendChild(el("h2", "borang-section", "Mutarobbi"));
    var badge = el("span", "lg-unsaved", "Belum disimpan");
    badge.hidden = true;
    top.appendChild(badge);
    card.appendChild(top);

    var tools = el("div", "lg-tools al-tools");
    var search = el("input", "borang-input lg-search");
    search.type = "search";
    search.placeholder = "Cari nama, murabbi atau sekolah";
    search.setAttribute("aria-label", "Cari mutarobbi");
    var addBtn = button("lg-add-btn", "+ Tambah mutarobbi");
    var searchRow = el("div", "lg-search-row");
    searchRow.appendChild(search);
    searchRow.appendChild(addBtn);
    tools.appendChild(searchRow);
    var filters = el("div", "hm-filter pj-filter");
    tools.appendChild(filters);
    var count = el("span", "al-count");
    tools.appendChild(count);
    card.appendChild(tools);

    var list = el("div", "al-list");
    card.appendChild(list);

    function markDirty() {
      state.dirty = state.rows.some(function (row) {
        if (row.r == null) return hasContent(row.w, cols);
        return row.w.some(function (v, i) { return v !== row.v[i]; });
      });
      badge.hidden = !state.dirty;
    }

    function summaryOf(row) {
      var nm = val(row, "NAMA MT");
      return {
        name: nm || (row.r == null ? "Mutarobbi baru" : "Tanpa nama"),
        empty: !nm,
        meta: [val(row, "NAMA SEKOLAH"), val(row, "FORM"), val(row, "NAMA M") && "Murabbi: " + val(row, "NAMA M")].filter(Boolean).join(" · ")
      };
    }

    function rowCard(row, n) {
      var sm = summaryOf(row);
      var b = button("lg-person lg-person-btn" + (row.r == null ? " is-new" : ""), null, function () { openRow(row, false); });
      b.appendChild(el("span", "al-num", String(n)));
      var left = el("span", "lg-person-left");
      left.appendChild(el("span", "lg-person-name" + (sm.empty ? " is-empty" : ""), sm.name));
      left.appendChild(el("span", "lg-person-meta", sm.meta));
      b.appendChild(left);
      var eu = val(row, "END UP");
      if (eu) b.appendChild(el("span", "pj-endup", eu));
      b.appendChild(el("span", "lg-person-go", "›"));
      return b;
    }

    // One field of the popup
    function field(row, j, ch) {
      var col = cols[j];
      // full width: names, long text, the multi-choice and lists shown as many chips
      var wide = col.kind === "long" || col.kind === "multi" || WIDE.indexOf(col.label) > -1 ||
                 (col.kind === "list" && col.options.length > 2 && col.options.length <= 6);
      var box = el("div", "lg-field" + (wide ? " is-wide" : "") +
                     (col.kind === "list" ? " borang-field" : ""));
      var id = "pj-f" + j;
      var label = el("label", "lg-label", nice(col.label));
      label.htmlFor = id;
      box.appendChild(label);
      var input;
      if (col.kind === "list") {
        input = el("select");
        var opts = col.options.slice();
        if (row.w[j] && opts.indexOf(row.w[j]) < 0) opts.unshift(row.w[j]);
        input.appendChild(new Option("Pilih…", ""));
        opts.forEach(function (o) { input.appendChild(new Option(o, o)); });
        input.value = row.w[j] || "";
        input.addEventListener("change", function () { row.w[j] = input.value; ch(); });
      } else if (col.kind === "multi") {
        // several choices, kept in the sheet as "A, B"
        input = el("div", "yc-chips pj-multi");
        input.setAttribute("role", "group");
        input.setAttribute("aria-label", nice(col.label));
        var picked = String(row.w[j] || "").split(/\s*,\s*/).filter(Boolean);
        var all = col.options.slice();
        picked.forEach(function (p) { if (all.indexOf(p) < 0) all.push(p); });
        all.forEach(function (o) {
          var c = button("yc-chip" + (picked.indexOf(o) > -1 ? " is-on" : ""), o, function () {
            var at = picked.indexOf(o);
            if (at > -1) picked.splice(at, 1); else picked.push(o);
            c.classList.toggle("is-on", at < 0);
            c.setAttribute("aria-pressed", at < 0 ? "true" : "false");
            row.w[j] = all.filter(function (x) { return picked.indexOf(x) > -1; }).join(", ");
            ch();
          });
          c.setAttribute("aria-pressed", picked.indexOf(o) > -1 ? "true" : "false");
          input.appendChild(c);
        });
      } else if (col.kind === "long") {
        input = el("textarea", "borang-input");
        input.rows = 3;
        input.value = row.w[j] || "";
        input.addEventListener("input", function () { row.w[j] = input.value; ch(); });
      } else {
        input = el("input", "borang-input");
        input.type = col.kind === "date" ? "date" : col.kind === "phone" ? "tel" : "text";
        input.value = row.w[j] || "";
        input.addEventListener("input", function () { row.w[j] = input.value; ch(); });
      }
      input.id = id;
      box.appendChild(input);
      if (input.tagName === "SELECT" && window.YoshChips) window.YoshChips(input);
      return box;
    }

    function openRow(row, isNew) {
      var modal;
      function ch() {
        var sm = summaryOf(row);
        modal.setTitle(sm.name, sm.empty);
        modal.setSubtitle(sm.meta);
        markDirty();
      }
      var form = el("div", "ym-form");
      var used = {};
      PARTS.forEach(function (p) {
        var idx = p[1].map(colIndex).filter(function (j) { return j > -1; });
        if (!idx.length) return;
        idx.forEach(function (j) { used[j] = true; });
        var grid = el("div", "lg-fields");
        idx.forEach(function (j) { grid.appendChild(field(row, j, ch)); });
        if (p[0] === "Keluarga") {
          // parents' details: private, folded away until needed
          var det = el("details", "pj-private");
          var sum = el("summary", "ym-sec");
          sum.appendChild(el("span", null, "Keluarga (ibu bapa)"));
          sum.appendChild(el("span", "pj-lock", "Sulit"));
          // how many of the six are filled, so it shows something is there without opening
          var filledN = idx.filter(function (j) { return String(row.w[j] || "").trim(); }).length;
          sum.appendChild(el("span", "pj-count", filledN ? filledN + "/" + idx.length + " diisi" : "Tekan untuk isi"));
          det.appendChild(sum);
          det.appendChild(grid);
          form.appendChild(det);
        } else {
          form.appendChild(el("h3", "ym-sec", p[0]));
          form.appendChild(grid);
        }
      });
      var rest = el("div", "lg-fields");
      cols.forEach(function (c, j) { if (!used[j] && c.kind !== "id" && c.kind !== "stamp") rest.appendChild(field(row, j, ch)); });
      if (rest.children.length) { form.appendChild(el("h3", "ym-sec", "Lain-lain")); form.appendChild(rest); }

      // who updated it last
      var whoJ = -1, whenJ = -1;
      cols.forEach(function (c, j) { if (c.kind === "stamp") { if (/oleh/i.test(c.label)) whoJ = j; else whenJ = j; } });
      if (row.r != null && (row.v[whoJ] || row.v[whenJ])) {
        var when = row.v[whenJ] ? new Date(row.v[whenJ]) : null;
        form.appendChild(el("p", "pj-stamp", "Dikemas kini" + (row.v[whoJ] ? " oleh " + row.v[whoJ] : "") +
          (when && !isNaN(when) ? " · " + when.toLocaleString("ms-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "")));
      }
      if (row.r == null) {
        form.appendChild(button("link-btn lg-remove", "Buang mutarobbi baru ini", function () {
          state.rows.splice(state.rows.indexOf(row), 1);
          markDirty();
          modal.close();
        }));
      } else {
        form.appendChild(button("link-btn lg-remove", "Padam mutarobbi ini", function () {
          if (!confirm("Padam " + (val(row, "NAMA MT") || "mutarobbi ini") + " dari sheet " + state.cawangan + "? Ini tidak boleh dibatalkan.")) return;
          var idJ = -1;
          cols.forEach(function (c, j) { if (c.kind === "id") idJ = j; });
          modal.close();
          send({ del: [{ r: row.r, id: idJ > -1 ? row.v[idJ] : "" }] }, "Mutarobbi dipadam.");
        }));
      }
      var sm = summaryOf(row);
      modal = window.YoshModal.open({
        title: sm.name, titleEmpty: sm.empty, subtitle: sm.meta,
        body: form, focusFirst: isNew,
        actions: [{ label: "Simpan", primary: true, onClick: function (m) { m.close(); } }],
        onClose: function () { drawList(); if (state.dirty) save(); }   // saved automatically when closed
      });
    }

    function drawFilters() {
      filters.textContent = "";
      var j = colIndex("END UP");
      if (j < 0) { filters.hidden = true; return; }
      var saved = state.rows.filter(function (r) { return r.r != null; });
      var counts = {};
      saved.forEach(function (r) { var v = r.w[j] || "Belum"; counts[v] = (counts[v] || 0) + 1; });
      var names = cols[j].options.filter(function (o) { return counts[o]; });
      Object.keys(counts).forEach(function (k) { if (names.indexOf(k) < 0) names.push(k); });
      if (!names.length) { filters.hidden = true; return; }
      filters.hidden = false;
      [["", "Semua", saved.length]].concat(names.map(function (n) { return [n, n, counts[n]]; })).forEach(function (f) {
        var b = button("hm-filter-chip" + (state.endUp === f[0] ? " is-on" : ""), null, function () { state.endUp = f[0]; drawFilters(); drawList(); });
        b.appendChild(el("span", null, f[1]));
        b.appendChild(el("span", "hm-filter-n", String(f[2])));
        filters.appendChild(b);
      });
    }

    function drawList() {
      list.textContent = "";
      var q = search.value.trim().toLowerCase();
      var j = colIndex("END UP");
      var shown = state.rows.filter(function (row) {
        if (row.r == null) return true;
        if (state.endUp && j > -1 && (row.w[j] || "Belum") !== state.endUp) return false;
        return !q || row.w.some(function (v) { return typeof v === "string" && v.toLowerCase().indexOf(q) > -1; });
      });
      shown.filter(function (row) { return row.r == null; }).reverse().forEach(function (row) { list.appendChild(rowCard(row, "Baru")); });
      var saved = state.rows.filter(function (row) { return row.r != null; });
      shown.filter(function (row) { return row.r != null; }).forEach(function (row) { list.appendChild(rowCard(row, saved.indexOf(row) + 1)); });
      if (!shown.length) list.appendChild(el("p", "lg-empty", saved.length ? "Tiada mutarobbi sepadan." : "Belum ada mutarobbi untuk cawangan ini."));
      count.textContent = saved.length + " mutarobbi";
    }
    search.addEventListener("input", drawList);
    drawFilters();
    drawList();

    addBtn.addEventListener("click", function () {
      var blank = cols.map(function () { return ""; });
      state.rows.push({ r: null, v: blank.slice(), w: blank });
      search.value = "";
      state.endUp = "";
      drawFilters();
      drawList();
      openRow(state.rows[state.rows.length - 1], true);
    });

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    function send(extra, okMsg) {
      var body = { action: "savePentajmikan", cawangan: state.cawangan, edits: [], adds: [], del: [] };
      Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
      status.hidden = true;
      saveBtn.disabled = true; saveBtn.textContent = "Menyimpan…";
      return Api.post(body)
        .then(function (d) {
          state.rows = keep(d.rows);
          state.data = Object.assign({}, state.data, d);
          Api.memoPut({ action: "pentajmikan", cawangan: state.cawangan }, state.data);   // next visit shows this at once
          state.dirty = false;
          draw();
          toast(okMsg || "Disimpan.", "ok");
        })
        .catch(function (e) {
          if (e.kod) return fail(e);
          status.hidden = false;
          status.textContent = "Belum disimpan: " + (e.message || e);
          saveBtn.disabled = false; saveBtn.textContent = "Simpan";
        });
    }
    function save() {
      var edits = [], adds = [];
      state.rows.forEach(function (row) {
        if (row.r == null) { if (hasContent(row.w, cols)) adds.push(row.w); return; }
        row.w.forEach(function (v, j) { if (v !== row.v[j]) edits.push({ r: row.r, c: cols[j].c, old: row.v[j], val: v }); });
      });
      if (!edits.length && !adds.length) { toast("Tiada perubahan untuk disimpan."); return; }
      send({ edits: edits, adds: adds }, "Mutarobbi disimpan.");
    }
    var saveBtn = button("borang-submit lg-btn-sm", "Simpan", save);
    var actions = el("div", "lg-actions");
    actions.appendChild(status);
    actions.appendChild(el("span", "lg-autosave-hint", "Disimpan automatik bila pop-up ditutup"));
    actions.appendChild(saveBtn);
    card.appendChild(actions);
    root.appendChild(card);
  }

  if (window.YoshGate) window.YoshGate.ready(route); else route();
})();
