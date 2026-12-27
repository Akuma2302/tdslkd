// Borang Unit Murabbi: asks this month's questions (from the Soalan tab of the Google Sheet)
// and saves the answers there through the Apps Script set in config.js.
(function () {
  "use strict";

  var API = ((window.YOSH_CONFIG || {}).murabbiApi || "").trim();
  var root = document.getElementById("formRoot");
  var monthEl = document.getElementById("formMonth");
  var cfg = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function message(titleText, body, tone) {
    root.textContent = "";
    var box = el("div", "borang-card borang-message" + (tone ? " " + tone : ""));
    box.appendChild(el("h2", "borang-message-title", titleText));
    if (body) box.appendChild(el("p", null, body));
    root.appendChild(box);
    return box;
  }

  // Unsent answers are kept in this browser so a refresh doesn't lose them.
  function draftKey() { return "borangMurabbi:" + cfg.month; }
  function loadDraft() { try { return JSON.parse(localStorage.getItem(draftKey()) || "{}"); } catch (e) { return {}; } }
  function saveDraft(d) { try { localStorage.setItem(draftKey(), JSON.stringify(d)); } catch (e) {} }
  function clearDraft() { try { localStorage.removeItem(draftKey()); } catch (e) {} }

  // Turn a failed request into plain Malay: no English or technical text reaches the murabbi.
  // Malay messages from the backend (e.g. "Nama tidak dijumpai") pass through.
  var TECH = /fetch|network|load failed|unexpected token|json|exception|undefined|null|cannot|typeerror|timed? ?out|service|lock|exceeded|script|internal|http|\b5\d\d\b/i;
  function friendly(e) {
    var m = String(e && typeof e === "object" ? (e.message || "") : (e || "")).trim();
    if (window.console && console.warn) console.warn("[Borang]", e);
    if (navigator.onLine === false || /fetch|network|load failed/i.test(m)) return "Sambungan internet terputus.";
    if (!m || TECH.test(m)) return "Pelayan sibuk sebentar.";
    return /[.!?]$/.test(m) ? m : m + ".";
  }

  if (!API) {
    // setup note for whoever deploys: set murabbiApi in config.js (see backend/apps-script/murabbi/README.md)
    message("Borang belum sedia", "Hubungi pentadbir Unit Murabbi.", "warn");
    return;
  }

  fetch(API + (API.indexOf("?") < 0 ? "?" : "&") + "action=config")
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d.error) throw new Error(d.error);
      cfg = d;
      monthEl.textContent = d.monthLabel ? "Laporan bulan " + d.monthLabel : "";
      if (!d.open) {
        message("Borang ditutup", "Borang laporan belum dibuka atau telah ditutup. Hubungi pentadbir Unit Murabbi.");
        return;
      }
      if (!d.questions.length) {
        message("Belum ada soalan", "Soalan untuk " + d.monthLabel + " belum dimasukkan. Hubungi pentadbir Unit Murabbi.");
        return;
      }
      return whoAmI().then(function (me) { if (me) build(me); });
    })
    .catch(function (e) {
      message("Borang tidak dapat dimuatkan", friendly(e) + " Semak internet, kemudian muat semula halaman.", "warn");
    });

  // Who is filling: the member signed in to the portal (no list of names here). Cawangan = the school they
  // are Murabbi Sekolah of in Profil; name = Nama singkatan, else Nama penuh. Resolves to null after showing
  // a message when there is no login, no Murabbi Sekolah school or no name yet.
  function whoAmI() {
    var Api = window.LegalityApi, me = {};
    try { me = JSON.parse(sessionStorage.getItem("yosh:me") || "{}") || {}; } catch (e) {}
    if (!Api || !Api.getKod || !Api.getKod() || !Api.fresh || !me.email) {
      var box = message("Log masuk dahulu", "Borang ini diisi melalui portal ahli Yosh Junior. Log masuk dengan akaun @" +
        ((window.YOSH_CONFIG || {}).googleDomain || "yoshleader.com") + ", kemudian tekan kad Laporan Usaha Murabbi di Utama.");
      box.appendChild(linkBtn("Log masuk ke portal", "/"));
      return Promise.resolve(null);
    }
    return new Promise(function (resolve, reject) {
      var done = false;
      Api.fresh({ action: "profile", email: me.email }, function (d) {
        if (done || !d) return;
        done = true;
        var caws = (d.sekolah || d.schools || []).filter(function (s) { return s.tugas === "Murabbi Sekolah"; })
          .map(function (s) { return String(s.cawangan || "").toUpperCase(); })
          .filter(function (c, i, a) { return c && a.indexOf(c) === i; });
        var nama = String(d.namaSingkatan || d.namaPenuh || "").trim();
        if (!caws.length) {
          var b1 = message("Anda belum ditanda sebagai murabbi", "Tandakan Murabbi Sekolah di Profil → Sekolah yang diamanahkan, kemudian buka borang ini semula.");
          b1.appendChild(linkBtn("Buka Profil", "/profil"));
          return resolve(null);
        }
        if (!nama) {
          var b2 = message("Nama anda belum diisi", "Isi Nama di Profil dahulu, supaya laporan direkod dengan nama anda.");
          b2.appendChild(linkBtn("Buka Profil", "/profil"));
          return resolve(null);
        }
        var want = (new URLSearchParams(location.search).get("cawangan") || "").toUpperCase();
        resolve({ nama: nama, cawangan: caws.indexOf(want) > -1 ? want : caws[0], caws: caws, email: me.email });
      }).catch(function (e) { if (!done) { done = true; reject(e); } });
    });
  }
  function linkBtn(text, href) {
    var a = el("a", "link-btn", text);
    a.href = href;
    return a;
  }

  function build(me) {
    var draft = loadDraft();
    root.textContent = "";
    var form = el("form", "borang-form");
    form.noValidate = true;

    // ---- Who is filling (from the portal login) ----
    var who = el("section", "borang-card");
    who.appendChild(el("h2", "borang-section", "Maklumat murabbi"));
    var line = el("div", "borang-field borang-me");
    var nameP = el("p", "borang-me-name", me.nama + " · " + window.YoshCaw(me.cawangan));
    line.appendChild(nameP);
    if (me.caws.length > 1) {   // murabbi in more than one cawangan: choose which this report is for
      if (me.caws.indexOf(draft.cawangan) > -1) me.cawangan = draft.cawangan;
      var pick = el("select");
      pick.id = "f-cawangan";
      pick.setAttribute("aria-label", "Cawangan");
      me.caws.forEach(function (c) { pick.appendChild(option(c, window.YoshCaw(c))); });
      pick.value = me.cawangan;
      pick.addEventListener("change", function () { me.cawangan = pick.value; nameP.textContent = me.nama + " · " + window.YoshCaw(me.cawangan); });
      nameP.textContent = me.nama + " · " + window.YoshCaw(me.cawangan);
      line.appendChild(pick);
    }
    var note = el("p", "borang-hint", "Daripada akaun Yosh Junior anda (" + me.email + "). Nama atau cawangan salah? ");
    var fix = el("a", null, "Betulkan di Profil");
    fix.href = "/profil";
    note.appendChild(fix);
    line.appendChild(note);
    who.appendChild(line);
    form.appendChild(who);

    // ---- Questions ----
    var qCard = el("section", "borang-card");
    qCard.appendChild(el("h2", "borang-section", "Laporan " + cfg.monthLabel));
    var inputs = {};
    cfg.questions.forEach(function (q, i) {
      var f = field((i + 1) + ". " + q.text, q.required);
      var control = makeControl(q, draft.answers && draft.answers[q.code]);
      inputs[q.code] = { q: q, control: control, error: f.error };
      if (control.input) f.label.htmlFor = control.input.id;
      f.box.appendChild(control.node);
      f.box.appendChild(f.error);
      qCard.appendChild(f.box);
    });
    form.appendChild(qCard);

    var status = el("p", "borang-error-summary");
    status.hidden = true;
    var submit = el("button", "borang-submit", "Hantar laporan");
    submit.type = "submit";
    var actions = el("div", "borang-actions");
    actions.appendChild(status);
    actions.appendChild(submit);
    actions.appendChild(el("p", "borang-hint", "Jika anda menghantar lebih sekali, hanya laporan terkini digunakan."));
    form.appendChild(actions);
    root.appendChild(form);

    form.addEventListener("input", changed);
    form.addEventListener("change", changed);

    function collect() {
      var answers = {};
      Object.keys(inputs).forEach(function (code) { answers[code] = inputs[code].control.get(); });
      return { cawangan: me.cawangan, nama: me.nama, email: me.email, answers: answers };
    }

    function changed(e) {
      saveDraft(collect());
      // Clear an error as soon as its field is edited.
      if (e && e.target) {
        var box = e.target.closest(".borang-field");
        if (box && box.classList.contains("has-error")) {
          box.classList.remove("has-error");
          box.querySelector(".borang-error").textContent = "";
        }
      }
    }

    function check() {
      var bad = [];
      function fail(f, msg) {
        f.box.classList.add("has-error");
        f.error.textContent = msg;
        bad.push(f.box);
      }
      Object.keys(inputs).forEach(function (code) {
        var it = inputs[code], v = it.control.get(), box = it.error.parentNode;
        box.classList.remove("has-error");
        it.error.textContent = "";
        if (it.q.required && v === "") fail({ box: box, error: it.error }, "Soalan ini wajib dijawab.");
        else if (it.q.type === "number" && v !== "" && !/^\d+$/.test(v)) fail({ box: box, error: it.error }, "Masukkan nombor bulat sahaja, contoh 3.");
      });
      return bad;
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var bad = check();
      if (bad.length) {
        status.hidden = false;
        status.textContent = bad.length + " soalan perlu dibetulkan sebelum dihantar.";
        bad[0].scrollIntoView({ behavior: "smooth", block: "center" });
        var focusable = bad[0].querySelector("select, input, textarea");
        if (focusable) focusable.focus({ preventScroll: true });
        return;
      }
      status.hidden = true;
      submit.disabled = true;
      submit.textContent = "Menghantar…";
      var payload = collect();
      payload.month = cfg.month;
      // text/plain keeps this a "simple" request, which Apps Script accepts from another site.
      fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.error) throw new Error(d.error);
          clearDraft();
          done(d);
        })
        .catch(function (err) {
          status.hidden = false;
          status.textContent = "Laporan belum dihantar. " + friendly(err) + " Jawapan anda masih ada, cuba hantar semula.";
          submit.disabled = false;
          submit.textContent = "Hantar laporan";
        });
    });
  }

  function done(d) {
    // lets the portal's Utama card show "Dah dihantar" for this month on this browser
    try { localStorage.setItem("borangMurabbi:sent:" + cfg.month, "1"); } catch (e) {}
    var box = message("Terima kasih, " + d.nama, "Laporan " + d.monthLabel + " telah diterima.", "ok");
    box.appendChild(linkBtn("Kembali ke Utama", "/"));
    window.scrollTo(0, 0);
  }

  function option(value, label) {
    var o = el("option", null, label);
    o.value = value;
    return o;
  }

  var uid = 0;
  function field(labelText, required) {
    var box = el("div", "borang-field");
    var label = el("label", "borang-label", labelText);
    if (required) {
      var star = el("span", "borang-req", " *");
      star.setAttribute("aria-label", "wajib");
      label.appendChild(star);
    }
    box.appendChild(label);
    var error = el("p", "borang-error");
    error.id = "err-" + (++uid);
    return { box: box, label: label, error: error };
  }

  // One control per question type; each returns { node, input?, get() }.
  function makeControl(q, saved) {
    var id = "q-" + q.code;
    saved = saved == null ? "" : String(saved);
    if (q.type === "yesno" || q.type === "choice") {
      var opts = q.type === "yesno" ? ["Ya", "Tidak"] : q.options;
      var group = el("div", "borang-choices");
      group.setAttribute("role", "radiogroup");
      opts.forEach(function (o, i) {
        var lab = el("label", "borang-choice");
        var r = el("input");
        r.type = "radio";
        r.name = id;
        r.value = o;
        r.id = id + "-" + i;
        if (saved === o) r.checked = true;
        lab.appendChild(r);
        lab.appendChild(el("span", null, o));
        group.appendChild(lab);
      });
      return {
        node: group,
        get: function () { var c = group.querySelector("input:checked"); return c ? c.value : ""; }
      };
    }
    var input;
    if (q.type === "longtext") {
      input = el("textarea", "borang-input");
      input.rows = 4;
    } else {
      input = el("input", "borang-input");
      input.type = "text";
      if (q.type === "number") {
        input.inputMode = "numeric";
        input.pattern = "[0-9]*";
        input.placeholder = "0";
        input.classList.add("is-number");
      }
    }
    input.id = id;
    input.value = saved;
    return { node: input, input: input, get: function () { return input.value.trim(); } };
  }
})();
