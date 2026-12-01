// Pentajmikan (pentajmikan.html): the database is an AppSheet app (sheet "Pentajmikan (AppSheet)", made by
// pentajmikanTemplate() in Legality.gs). This page only points to it: the link comes from
// YOSH_CONFIG.pentajmikanApp in config.js.
(function () {
  "use strict";
  var url = String((window.YOSH_CONFIG || {}).pentajmikanApp || "").trim();
  var a = document.getElementById("pjOpen");
  var note = document.getElementById("pjNote");
  if (!a) return;
  if (url) { a.href = url; return; }
  a.removeAttribute("href");
  a.setAttribute("aria-disabled", "true");
  a.classList.add("is-off");
  if (note) note.textContent = "App Pentajmikan belum disambungkan. Hubungi pentadbir.";
})();
