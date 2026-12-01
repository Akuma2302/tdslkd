// Admin dashboard: members by the Tugas they chose in their Profil (Sekolah yang diamanahkan).
//   Murabbi Sekolah → Unit Murabbi tab, PR Officer → Unit Legality (sub-tab "PR Officer").
// Read once per visit from the Legality API (admin code only); the copy from this browser session is shown at
// once while the fresh one loads:
//   GET profileRoles → { murabbi: [{ nama, singkatan, sekolah: [{ cawangan, singkatan, peranan }] }], pr: [...] }
(function () {
  "use strict";

  var Q = { action: "profileRoles" };
  var loading = null;
  function load() {
    var Api = window.LegalityApi;
    if (!Api || !Api.configured) return Promise.reject(new Error("API belum disediakan."));
    if (!loading) {
      // a card may be built before the admin has logged in: ask only once the gate lets them through
      var ready = window.YoshGate && window.YoshGate.ready
        ? new Promise(function (r) { window.YoshGate.ready(r); }) : Promise.resolve();
      loading = ready.then(function () { return Api.fresh(Q, function () {}); });
      loading.catch(function () { loading = null; });   // try again next time
    }
    return loading;
  }
  function copy() { return window.LegalityApi && window.LegalityApi.memoGet ? window.LegalityApi.memoGet(Q) : null; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var CAW_NAME = { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA" };

  // A dashboard card listing Nama · Cawangan · Sekolah, one line per school (someone with two schools has two
  // lines). kind: "murabbi" | "pr"; branch: a cawangan id to show only its schools, or empty for all.
  function widget(kind, title, branch) {
    var w = el("section", "w w-4 role-w");
    var h = el("div", "w-head");
    h.appendChild(el("h2", "w-title", title));
    var meta = el("span", "w-meta", "Memuatkan…");
    h.appendChild(meta);
    w.appendChild(h);
    var body = el("div", "role-body");
    w.appendChild(body);

    var shown = "";
    function render(d) {
      var s = JSON.stringify(d[kind] || []);
      if (s === shown) return;
      shown = s;
      body.textContent = "";
      var lines = [], people = {};
      (d[kind] || []).forEach(function (p) {
        (p.sekolah || []).forEach(function (x) {
          if (branch && x.cawangan !== branch) return;
          lines.push({ nama: p.nama, cawangan: x.cawangan, sekolah: x.singkatan });
          people[p.nama] = 1;
        });
      });
      lines.sort(function (a, b) {
        return a.nama.localeCompare(b.nama) || a.cawangan.localeCompare(b.cawangan) || a.sekolah.localeCompare(b.sekolah);
      });
      meta.textContent = Object.keys(people).length + " orang · " + lines.length + " sekolah";
      if (!lines.length) {
        body.appendChild(el("p", "role-empty", "Belum ada ahli yang memilih " + title +
          (branch ? " untuk cawangan " + (CAW_NAME[branch] || branch) : "") + " dalam Profil (Sekolah yang diamanahkan)."));
        return;
      }
      var wrap = el("div", "tbl-wrap");
      var t = el("table", "mtable role-table");
      var head = el("thead"), hr = el("tr");
      ["Nama", "Cawangan", "Sekolah"].forEach(function (x) { hr.appendChild(el("th", null, x)); });
      head.appendChild(hr); t.appendChild(head);
      var tb = el("tbody");
      lines.forEach(function (x, i) {
        var r = el("tr");
        // the name only on a person's first line, so their schools read as a group
        var same = i > 0 && lines[i - 1].nama === x.nama;
        r.appendChild(el("td", "role-td-nama" + (same ? " is-repeat" : ""), same ? "" : x.nama));
        r.appendChild(el("td", null, CAW_NAME[x.cawangan] || x.cawangan || "–"));
        r.appendChild(el("td", null, x.sekolah || "–"));
        tb.appendChild(r);
      });
      t.appendChild(tb);
      wrap.appendChild(t);
      body.appendChild(wrap);
    }

    var c = copy();
    if (c) render(c);
    load().then(render, function (e) {
      if (shown) return;   // the copy stays on screen
      meta.textContent = "";
      body.textContent = "";
      body.appendChild(el("p", "role-empty", "Tidak dapat memuatkan senarai: " + ((e && e.message) || e)));
    });
    return w;
  }

  window.YoshRoles = { load: load, widget: widget };
})();
