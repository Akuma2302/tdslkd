// Admin dashboard: members by the Tugas they chose in their Profil (Sekolah yang diamanahkan).
//   Murabbi Sekolah → Unit Murabbi tab, PR Officer → Unit Legality (sub-tab "PR Officer"). Names only for now.
// Read once per visit from the Legality API (admin code only):
//   GET profileRoles → { murabbi: [{ nama, singkatan, sekolah: [{ cawangan, singkatan, peranan }] }], pr: [...] }
(function () {
  "use strict";

  var loading = null;
  function load() {
    var Api = window.LegalityApi;
    if (!Api || !Api.configured) return Promise.reject(new Error("API belum disediakan."));
    if (!loading) {
      // a card may be built before the admin has logged in: ask only once the gate lets them through
      var ready = window.YoshGate && window.YoshGate.ready
        ? new Promise(function (r) { window.YoshGate.ready(r); }) : Promise.resolve();
      loading = ready.then(function () { return Api.get({ action: "profileRoles" }); });
      loading.catch(function () { loading = null; });   // try again next time
    }
    return loading;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // A dashboard card listing the names. kind: "murabbi" | "pr"; keep(person) narrows it (e.g. one cawangan).
  function widget(kind, title, keep) {
    var w = el("section", "w w-4 role-w");
    var h = el("div", "w-head");
    h.appendChild(el("h2", "w-title", title));
    var meta = el("span", "w-meta", "Memuatkan…");
    h.appendChild(meta);
    w.appendChild(h);
    var body = el("div", "role-body");
    w.appendChild(body);
    load().then(function (d) {
      var list = (d[kind] || []).filter(function (p) { return !keep || keep(p); });
      meta.textContent = list.length + " orang";
      if (!list.length) {
        body.appendChild(el("p", "role-empty", "Belum ada ahli yang memilih " + title +
          " dalam Profil (Sekolah yang diamanahkan)."));
        return;
      }
      var ul = el("ul", "role-names");
      list.forEach(function (p) { ul.appendChild(el("li", "role-name", p.nama)); });
      body.appendChild(ul);
    }, function (e) {
      meta.textContent = "";
      body.appendChild(el("p", "role-empty", "Tidak dapat memuatkan senarai: " + ((e && e.message) || e)));
    });
    return w;
  }

  window.YoshRoles = { load: load, widget: widget };
})();
