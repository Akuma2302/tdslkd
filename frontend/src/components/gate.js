// Login gate: a full-screen "Log masuk" screen shown right after the intro, on every page.
// One login for everyone — the code decides where they go:
//   user code → user portal (/) · admin code → admin dashboard (/admin) · Tengah code → MOM page (/tengah)
// <body data-gate="user"> on portal pages, "admin" on the admin page, "tengah" on /tengah.
// A code that worked is kept for this browser session only (via LegalityApi): reopening the app asks again.
// Any element with [data-logout] logs out and returns to the login screen.
// Page scripts start their work with YoshGate.ready(fn); YoshGate.show() asks for the code again
// (e.g. after the code was changed by the admin).
// Load this BEFORE components/intro.js so it hears the intro closing.
(function () {
  "use strict";

  var Api = window.LegalityApi;
  var role = document.body.getAttribute("data-gate") || "user";
  // Log masuk Google for the user portal (config.js googleClientId; empty = the access code as before)
  var CFG = window.YOSH_CONFIG || {};
  var GOOGLE_ID = String(CFG.googleClientId || "").trim();
  var GOOGLE_DOMAIN = String(CFG.googleDomain || "yoshleader.com").trim();
  // Name and photo for the Profil page, from the Google ID token (already checked by the server), this session only
  function rememberMe(idt, email) {
    var info = { email: email || "" };
    try {
      var part = String(idt || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      var json = decodeURIComponent(atob(part + "===".slice((part.length + 3) % 4)).split("").map(function (c) {
        return "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(""));
      var p = JSON.parse(json);
      info.name = p.name || "";
      info.picture = p.picture || "";
      if (!info.email) info.email = p.email || "";
    } catch (e) {}
    try { sessionStorage.setItem("yosh:me", JSON.stringify(info)); } catch (e) {}
  }
  function loadGoogle(cb) {
    // always async, so the card is on the page (and has its width) when the button is drawn
    if (window.google && window.google.accounts && window.google.accounts.id) { setTimeout(function () { cb(true); }); return; }
    var s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client?hl=ms";
    s.async = true;
    s.onload = function () { cb(!!(window.google && window.google.accounts)); };
    s.onerror = function () { cb(false); };
    document.head.appendChild(s);
  }
  var unlocked = false;
  var waiting = [];
  var gate = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function unlock() {
    unlocked = true;
    if (gate) { gate.remove(); gate = null; }
    document.body.classList.remove("gated");
    var fns = waiting; waiting = [];
    fns.forEach(function (fn) { try { fn(); } catch (e) { setTimeout(function () { throw e; }); } });
  }

  function show(message) {
    unlocked = false;
    Api.setKod("");
    if (gate) { gate.querySelector(".gate-error").textContent = message || ""; return; }
    document.body.classList.add("gated");

    gate = el("div", "gate");
    gate.setAttribute("role", "dialog");
    gate.setAttribute("aria-modal", "true");
    gate.setAttribute("aria-labelledby", "gateTitle");
    var card = el("form", "gate-card");
    card.noValidate = true;

    var logo = el("img", "gate-logo");
    logo.src = "/assets/images/logo.png";
    logo.alt = "Yosh Junior";
    card.appendChild(logo);
    var title = el("h1", "gate-title", "Log masuk");
    title.id = "gateTitle";
    card.appendChild(title);
    card.appendChild(el("p", "gate-text",
      "Masukkan kod akses yang diberi oleh pentadbir."));

    var input = el("input", "gate-input");
    input.type = "password";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Kod akses";
    input.setAttribute("aria-label", "Kod akses");
    var peek = el("button", "gate-peek", "Tunjuk");
    peek.type = "button";
    peek.addEventListener("click", function () {
      input.type = input.type === "password" ? "text" : "password";
      peek.textContent = input.type === "password" ? "Tunjuk" : "Sorok";
      input.focus();
    });
    var row = el("div", "gate-row");
    row.appendChild(input);
    row.appendChild(peek);
    card.appendChild(row);

    var error = el("p", "gate-error", message || "");
    error.setAttribute("role", "alert");
    card.appendChild(error);
    var go = el("button", "gate-go", "Masuk");
    go.type = "submit";
    card.appendChild(go);

    // User portal with Google sign-in set up: "Log masuk dengan Google" (@yoshleader.com) first; the code box
    // stays behind a link for admin and Tengah, whose codes also work here.
    if (GOOGLE_ID && role === "user") {
      card.querySelector(".gate-text").textContent = "Log masuk dengan akaun Google @" + GOOGLE_DOMAIN + ".";
      var gbox = el("div", "gate-google");
      var gwait = el("p", "gate-google-wait", "Memuatkan butang Google…");
      gbox.appendChild(gwait);
      card.insertBefore(gbox, row);
      var codeBits = [row, go];
      codeBits.forEach(function (n) { n.hidden = true; });
      var other = el("button", "gate-other", "Admin atau Tengah? Masukkan kod akses");
      other.type = "button";
      other.addEventListener("click", function () {
        codeBits.forEach(function (n) { n.hidden = false; });
        other.hidden = true;
        input.focus();
      });
      card.appendChild(other);
      loadGoogle(function (ok) {
        if (!ok) { gwait.textContent = "Butang Google tidak dapat dimuatkan. Semak sambungan internet dan muat semula."; return; }
        gwait.remove();
        window.google.accounts.id.initialize({
          client_id: GOOGLE_ID,
          hd: GOOGLE_DOMAIN,          // the account chooser shows @yoshleader.com accounts
          ux_mode: "popup",
          auto_select: false,
          callback: function (resp) {
            error.textContent = "";
            gbox.classList.add("is-busy");
            Api.googleLogin(resp.credential)
              .then(function (d) { Api.setKod(d.kod); rememberMe(resp.credential, d.email); unlock(); })
              .catch(function (err) {
                gbox.classList.remove("is-busy");
                var msg = Api.friendly ? Api.friendly(err) : String(err.message || err);
                // A personal Gmail (or another domain) was picked: say how to pick the yoshleader one instead
                if (/hanya akaun @/i.test(msg)) {
                  msg += " Tekan butang Google sekali lagi dan pilih akaun @" + GOOGLE_DOMAIN +
                         " (atau \"Gunakan akaun lain\" untuk menambahnya).";
                  try { window.google.accounts.id.disableAutoSelect(); } catch (e) {}
                }
                error.textContent = msg;
              });
          }
        });
        // Never sign in silently with the last account used: always let the person choose
        try { window.google.accounts.id.disableAutoSelect(); } catch (e) {}
        window.google.accounts.id.renderButton(gbox, {
          theme: "filled_black", size: "large", shape: "pill", text: "signin_with", logo_alignment: "left", locale: "ms",
          // as wide as the card allows (Google draws it at a fixed width): 200–300 px
          width: Math.min(300, Math.max(200, Math.floor(gbox.clientWidth || 260)))
        });
      });
    }

    card.addEventListener("submit", function (e) {
      e.preventDefault();
      var kod = input.value.trim();
      if (!kod) { error.textContent = "Masukkan kod akses."; input.focus(); return; }
      error.textContent = "";
      go.disabled = true; go.textContent = "Menyemak…";
      Api.ping(kod)
        .then(function (r) {
          if (r !== role) {
            // The code belongs to the other interface: remember it there and go.
            Api.setKodFor(r, kod);
            go.textContent = r === "admin" ? "Membuka admin…" : r === "tengah" ? "Membuka halaman Tengah…" : "Membuka portal…";
            location.href = r === "admin" ? "/admin" : r === "tengah" ? "/tengah" : "/";
            return;
          }
          Api.setKod(kod);
          unlock();
        })
        .catch(function (err) {
          error.textContent = err.kod ? "Kod tidak sah. Semak semula kod, atau minta kod baru daripada pentadbir."
            : "Tidak dapat menyemak kod. " + (Api.friendly ? Api.friendly(err) : (err.message || err));
          go.disabled = false; go.textContent = "Masuk";
          input.select();
        });
    });

    gate.appendChild(card);
    document.body.appendChild(gate);
    input.focus();
  }

  // Log out of both interfaces and go back to the login screen (on the portal page, without the intro).
  function logout() {
    Api.clearAll();
    try { sessionStorage.removeItem("yosh:me"); } catch (e) {}
    location.href = "/";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-logout]");
    if (b) { e.preventDefault(); logout(); }
  });

  window.YoshGate = {
    role: role,
    ready: function (fn) { if (unlocked) fn(); else waiting.push(fn); },
    show: show,
    logout: logout
  };

  if (!Api || !Api.configured) { unlock(); return; }

  if (Api.getKod()) {
    // Remembered code: open straight away, and quietly confirm it is still valid.
    var saved = Api.getKod();
    unlock();
    Api.ping(saved).then(function (r) {
      if (r !== role) show();
    }).catch(function (err) {
      if (err.kod) show(GOOGLE_ID && role === "user" ? "Sesi anda sudah tamat. Log masuk semula." : "Kod akses telah ditukar. Masukkan kod baru.");
    });
    return;
  }

  // No code yet: ask as soon as the intro is gone.
  if (document.getElementById("intro")) window.addEventListener("yosh:introclosed", function () { show(); }, { once: true });
  else show();
})();
