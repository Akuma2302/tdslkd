// Planning (user portal): the member's own weekly plan — week, tarikh, PIC, tema, pengisi, tanam pancang, game,
// CTA and whether it is updated. Every murabbi has a plan of their own; the admin reads them all under
// Unit Murabbi → Planning Murabbi (features/murabbi/planning-admin.js).
// Data: GET "planning" · POST "savePlanning" / "deletePlanning" (tab PLANNING MURABBI). Nothing is saved until
// Simpan is pressed; closing the form with changes asks first.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var root = document.getElementById("root"), toastEl = document.getElementById("toast");
  var icon = window.YOSH_ICON || function () { return document.createTextNode(""); };
  var HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
  var BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"];
  var FIELDS = [
    { key: "pic", label: "PIC" }, { key: "pengisi", label: "Pengisi" }, { key: "tema", label: "Tema" }, { key: "game", label: "Game" },
    { key: "pancang", label: "Tanam pancang", list: "ol", hint: "Satu perkara satu baris" },
    { key: "cta", label: "CTA", list: "ul", hint: "Satu tindakan satu baris" }
  ];
  var state = { rows: null, login: true }, opened = {}, toastTimer;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, label, onClick) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function toast(msg, tone) {
    toastEl.textContent = msg;
    toastEl.className = "lg-toast" + (tone ? " " + tone : "");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3500);
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dayText(s) {
    var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s || "Tiada tarikh";
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear();
  }
  // "1. Ukhuwah" / "- Mentoring" → the text only: the page draws its own numbers and bullets
  function lines(s) {
    return String(s || "").split(/\n/).map(function (l) { return l.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*]\s*)/, "").trim(); }).filter(Boolean);
  }
  function byDate(a, b) { return a.tarikh.localeCompare(b.tarikh) || a.week - b.week; }

  // ---------- Page ----------

  function memoKey() {
    var me = {};
    try { me = JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) {}
    return { action: "planning", email: me.email || "" };
  }
  function take(d) { state.rows = d.rows || []; state.login = d.login !== false; }
  function load() {
    if (!state.rows) {
      root.textContent = "";
      root.appendChild(el("p", "borang-status", "Memuatkan planning…"));
    }
    Api.fresh(memoKey(), function (d) {
      take(d);
      if (!document.querySelector("dialog.ym[open]")) draw();   // not under someone who is filling in the form
    }).catch(function (e) {
      root.textContent = "";
      if (e && e.kod && window.YoshGate) { window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula."); window.YoshGate.ready(load); return; }
      var box = el("div", "borang-card borang-message warn");
      box.appendChild(el("h2", "borang-message-title", "Tidak dapat dimuatkan"));
      box.appendChild(el("p", null, YoshErr(e)));
      box.appendChild(button("link-btn", "Cuba lagi", load));
      root.appendChild(box);
    });
  }

  function draw() {
    root.textContent = "";
    var head = el("div", "pn-head"), txt = el("div");
    txt.appendChild(el("h1", "app-h1", "Planning"));
    txt.appendChild(el("p", "app-lead", "Planning mingguan anda"));
    head.appendChild(txt);
    root.appendChild(head);
    if (!state.login) {
      var no = el("div", "lg-empty pj-empty-cta");
      no.appendChild(el("p", null, "Planning disimpan ikut akaun anda. Log masuk dengan Google @yoshleader.com untuk mengisinya."));
      root.appendChild(no);
      return;
    }
    if (!state.rows.length) {
      var empty = el("div", "lg-empty pj-empty-cta");
      empty.appendChild(el("p", null, "Belum ada planning. Mulakan dengan week pertama."));
      empty.appendChild(button("lg-add-btn", "+ Tambah week", function () { openForm(null); }));
      root.appendChild(empty);
      return;
    }
    head.appendChild(button("lg-add-btn", "+ Tambah week", function () { openForm(null); }));
    var today = isoOf(new Date());
    var next = state.rows.filter(function (r) { return r.tarikh >= today; }).sort(byDate);
    var past = state.rows.filter(function (r) { return !(r.tarikh >= today); }).sort(byDate).reverse();
    var first = (next[0] || past[0]).id;   // the coming week (else the latest one) starts open
    [["Akan datang", next], ["Sudah lepas", past]].forEach(function (g) {
      if (!g[1].length) return;
      root.appendChild(el("h2", "pn-group", g[0]));
      g[1].forEach(function (r) { root.appendChild(card(r, r.id === first)); });
    });
  }

  function card(r, first) {
    var det = el("details", "pj-sec pn-week");
    det.open = opened[r.id] === undefined ? first : opened[r.id];
    det.addEventListener("toggle", function () { opened[r.id] = det.open; });
    var sum = el("summary", "pj-sec-head");
    sum.appendChild(el("span", "pn-no", "Week " + r.week));
    var mid = el("span", "pn-mid");
    mid.appendChild(el("span", "pn-date", dayText(r.tarikh)));
    var who = [r.pic && "PIC: " + r.pic, r.pengisi && "Pengisi: " + r.pengisi].filter(Boolean).join(" · ");
    if (who) mid.appendChild(el("span", "pn-who", who));
    sum.appendChild(mid);
    if (r.done) {
      var ok = el("span", "pn-done");
      ok.appendChild(icon("simpan"));
      ok.appendChild(el("span", null, "Update"));
      sum.appendChild(ok);
    }
    det.appendChild(sum);
    var body = el("div", "pj-sec-body"), dl = el("dl", "pj-pairs pn-pairs");
    FIELDS.forEach(function (f) {
      dl.appendChild(el("dt", null, f.label));
      var v = r[f.key], dd = el("dd", v ? null : "is-empty", v && f.list ? null : v || "–");
      if (v && f.list) {
        var l = el(f.list);
        lines(v).forEach(function (x) { l.appendChild(el("li", null, x)); });
        dd.appendChild(l);
      }
      dl.appendChild(dd);
    });
    body.appendChild(dl);
    body.appendChild(button("pj-act pn-edit", "Edit week " + r.week, function () { openForm(r); }));
    det.appendChild(body);
    return det;
  }

  // ---------- Form ----------

  function openForm(r) {
    var last = state.rows.slice().sort(byDate).pop();
    var w = { week: r ? r.week : last ? last.week + 1 : 1, tarikh: r ? r.tarikh : "", done: r ? r.done : false };
    FIELDS.forEach(function (f) { w[f.key] = r ? r[f.key] : ""; });
    var was = JSON.stringify(w), busy = false, modal;
    var form = el("div", "ym-form"), grid = el("div", "lg-fields"), err = el("p", "borang-error-summary");
    err.setAttribute("role", "alert");
    err.hidden = true;
    function field(key, label, type, wide, hint) {
      var box = el("div", "lg-field" + (wide ? " is-wide" : "")), lab = el("label", "lg-label", label);
      var i = el(type === "textarea" ? "textarea" : "input", "borang-input");
      if (type === "textarea") i.rows = 4; else i.type = type;
      i.id = "pn-" + key;
      lab.htmlFor = i.id;
      if (hint) i.placeholder = hint;
      i.value = w[key];
      i.addEventListener("input", function () { w[key] = key === "week" ? +i.value : i.value; err.hidden = true; });
      box.appendChild(lab); box.appendChild(i);
      grid.appendChild(box);
      return i;
    }
    var wk = field("week", "Week", "number");
    wk.min = 1; wk.max = 99; wk.inputMode = "numeric";
    var dt = field("tarikh", "Tarikh", "date");
    FIELDS.forEach(function (f) { field(f.key, f.label, f.list ? "textarea" : "text", !!f.list, f.hint); });
    form.appendChild(grid);
    var tick = el("label", "pn-tick"), box = el("input");
    box.type = "checkbox"; box.checked = w.done;
    box.addEventListener("change", function () { w.done = box.checked; });
    tick.appendChild(box);
    tick.appendChild(el("span", null, "Sudah update"));
    form.appendChild(tick);
    form.appendChild(err);
    if (r) form.appendChild(button("link-btn lg-remove", "Padam week ini", function () {
      window.YoshModal.confirm({ title: "Padam week " + r.week + "?", text: "Planning " + dayText(r.tarikh) + " dibuang terus dan tidak boleh dipulihkan.",
                                 ok: "Padam", cancel: "Batal", danger: true })
        .then(function (yes) { if (yes) send({ action: "deletePlanning", id: r.id, at: r.at }, "Week dipadam."); });
    }));

    function bad(msg, input) { err.textContent = msg; err.hidden = false; if (input) input.focus(); }
    function send(body, done) {
      if (busy) return;
      busy = true;
      var b = modal.el.querySelector(".ym-btn.is-primary");
      b.disabled = true; b.textContent = "Menyimpan…";
      Api.post(body).then(function (d) {
        take(d);
        Api.memoPut(memoKey(), d);
        was = JSON.stringify(w); busy = false;
        modal.close();
        draw();
        toast(done);
      }).catch(function (e) {
        busy = false;
        b.disabled = false; b.textContent = "Simpan";
        bad("Belum disimpan. " + YoshErr(e));
        if (e && e.kod && window.YoshGate) window.YoshGate.show("Sesi anda sudah tamat. Log masuk semula.");
      });
    }
    modal = window.YoshModal.open({
      title: r ? "Edit week " + r.week : "Week baru", subtitle: r ? dayText(r.tarikh) : "Planning mingguan", body: form,
      actions: [{ label: "Simpan", primary: true, onClick: function () {
        if (!(w.week >= 1 && w.week <= 99) || w.week % 1) return bad("Week mesti nombor 1 hingga 99.", wk);
        if (!w.tarikh) return bad("Pilih tarikh untuk week ini.", dt);
        var body = { action: "savePlanning", id: r ? r.id : "", at: r ? r.at : "" };
        Object.keys(w).forEach(function (k) { body[k] = w[k]; });
        send(body, "Planning disimpan.");
      } }],
      canClose: function () {
        if (busy) return false;
        if (JSON.stringify(w) === was) return true;
        window.YoshModal.confirm({ title: "Tutup tanpa simpan?", text: "Apa yang anda isi belum disimpan dan akan hilang.",
                                   ok: "Buang perubahan", cancel: "Teruskan isi", danger: true })
          .then(function (yes) { if (yes) modal.close(); });
        return false;
      }
    });
  }

  if (!Api || !Api.configured) root.appendChild(el("p", "borang-status", "Pautan Apps Script belum dimasukkan dalam src/config/config.js."));
  else if (window.YoshGate) window.YoshGate.ready(load); else load();
})();
