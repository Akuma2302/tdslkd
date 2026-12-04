// Legality API service: every call to the Unit Legality Apps Script goes through here.
// Shared by the user portal (pages/portal/legality.js), the admin dashboard
// (features/legality/legality-admin.js) and the access-code gate (components/gate.js).
// Backend: backend/apps-script/legality/Legality.gs.
(function () {
  "use strict";

  var URL_ = ((window.YOSH_CONFIG || {}).legalityApi || "").trim();
  // Each interface keeps its own code: admin (<body data-gate="admin">), the Tengah page
  // (data-gate="tengah", /tengah) and the user portal (everything else).
  var KEYS = { admin: "admin:kod", user: "legality:kod", tengah: "tengah:kod" };
  var ROLE = (document.body && document.body.getAttribute("data-gate")) || "user";
  if (!KEYS[ROLE]) ROLE = "user";
  var KEY = KEYS[ROLE];

  // Codes live only for this browser session: closing the tab or browser logs everyone out,
  // so the login screen comes back each time the app is opened. (Older versions kept them in
  // localStorage — clear those.)
  try { localStorage.removeItem(KEYS.admin); localStorage.removeItem(KEYS.user); } catch (e) {}

  function getKod() { try { return sessionStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function setKod(k) { setKodFor(ROLE, k); }
  // Saves the code for the given interface ("user" or "admin"), used when the login sends someone across.
  function setKodFor(role, k) {
    var key = KEYS[role] || KEYS.user;
    try { if (k) sessionStorage.setItem(key, k); else sessionStorage.removeItem(key); } catch (e) {}
  }

  // A wrong code clears the saved one and throws an error marked .kod = true.
  function checked(d) {
    if (d.error === "KOD_SALAH") { setKod(""); var e = new Error("Kod akses tidak sah."); e.kod = true; throw e; }
    if (d.error) throw new Error(d.error);
    return d;
  }

  function query(params) {
    return Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
  }

  function get(params) {
    params = params || {};
    params.kod = getKod();
    return fetch(URL_ + (URL_.indexOf("?") < 0 ? "?" : "&") + query(params))
      .then(function (r) { return r.json(); })
      .then(checked);
  }

  function post(body) {
    body = body || {};
    body.kod = getKod();
    // text/plain keeps this a "simple" request, which Apps Script accepts from another site.
    return fetch(URL_, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(checked);
  }

  // Checks a code without saving it. Resolves to "user", "admin" or "tengah"; rejects with .kod = true if wrong.
  function ping(kod) {
    return fetch(URL_ + (URL_.indexOf("?") < 0 ? "?" : "&") + query({ action: "ping", kod: kod }))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.error === "KOD_SALAH") { var e = new Error("Kod akses tidak sah."); e.kod = true; throw e; }
        if (d.error) throw new Error(d.error);
        return d.role;
      });
  }

  // Log masuk Google: sends the ID token from the Google button; resolves to { role, kod (session), email }.
  function googleLogin(idt) {
    return fetch(URL_, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
                         body: JSON.stringify({ action: "googleLogin", idt: idt }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.error) throw new Error(d.error); return d; });
  }

  // ---------- Show the last copy at once ----------
  // fresh(params, onData): if this browser session kept the answer of the same request, onData(copy, true) runs
  // straight away; then the server is asked and onData(answer, false) runs when it arrives (skipped when nothing
  // changed). The promise gives the server's answer. Copies live in sessionStorage — some pages hold personal
  // data (Pentajmikan, Alumni, Profil) — so they go when the browser is closed or on Log keluar.
  var MEMO = "legality:memo:";
  function memoKey(params) {
    return MEMO + Object.keys(params).filter(function (k) { return k !== "kod"; }).sort()
      .map(function (k) { return k + "=" + params[k]; }).join("&");
  }
  function memoGet(params) {
    try { var s = sessionStorage.getItem(memoKey(params)); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function memoPut(params, d) {
    try { sessionStorage.setItem(memoKey(params), JSON.stringify(d)); } catch (e) {}   // full: just not kept
  }
  function fresh(params, onData) {
    var copy = memoGet(params), sent = copy ? JSON.stringify(copy) : "";
    if (copy) { try { onData(copy, true); } catch (e) { setTimeout(function () { throw e; }); } }
    var p = {};
    Object.keys(params).forEach(function (k) { p[k] = params[k]; });
    return get(p).then(function (d) {
      memoPut(params, d);
      if (!copy || JSON.stringify(d) !== sent) onData(d, false);
      return d;
    }, function (e) {
      if (copy && !e.kod) return copy;   // offline or server busy: the copy on screen stays
      throw e;
    });
  }
  function clearMemos() {
    [sessionStorage, localStorage].forEach(function (st) {
      try {
        for (var i = st.length - 1; i >= 0; i--) { var k = st.key(i); if (k && k.indexOf(MEMO) === 0) st.removeItem(k); }
      } catch (e) {}
    });
  }

  // ---------- Error text people can act on ----------
  // friendly(e): what happened + what to do, in Malay. The server's own Malay messages (e.g. "Sekolah ini sudah ada")
  // pass through; technical ones ("Failed to fetch", "Unexpected token <", "Exception: …") become a plain sentence.
  // The original goes to the console for whoever is debugging.
  var TECH = /fetch|network|load failed|unexpected token|json|exception|undefined|null|cannot|typeerror|timed? ?out|service|lock|exceeded|script|internal|http|\b5\d\d\b/i;
  function friendly(e) {
    if (!e) return "Ada masalah. Cuba sekali lagi.";
    if (e.kod) return "Sesi tamat. Masukkan kod akses sekali lagi; perubahan anda masih ada.";
    var m = String(e.message || e).trim();
    if (window.console && console.warn) console.warn("[Yosh]", e);
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "Tiada sambungan internet. Semak internet, kemudian cuba sekali lagi.";
    if (/fetch|network|load failed/i.test(m)) return "Sambungan terputus. Semak internet, kemudian cuba sekali lagi.";
    if (!m || TECH.test(m)) return "Pelayan sibuk sebentar. Cuba sekali lagi dalam seminit.";
    return /[.!?]$/.test(m) ? m : m + ".";
  }
  window.YoshErr = friendly;

  // Forget every code (log out of the portal, admin and the Tengah page), and the copies kept in this browser.
  function clearAll() { setKodFor("admin", ""); setKodFor("user", ""); setKodFor("tengah", ""); clearMemos(); }

  window.LegalityApi = {
    configured: !!URL_,
    getKod: getKod,
    setKod: setKod,
    setKodFor: setKodFor,
    clearAll: clearAll,
    get: get,
    fresh: fresh,
    memoGet: memoGet,
    memoPut: memoPut,
    post: post,
    ping: ping,
    googleLogin: googleLogin,
    friendly: friendly
  };
})();
