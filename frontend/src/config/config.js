// Site settings.
// murabbiApi: the Borang Murabbi Apps Script web app URL (ends in /exec), project "Borang Murabbi API (NGO)". Empty =
// the form shows "belum sedia" and the dashboard shows only the imported months.
// Setup steps: backend/apps-script/murabbi/README.md
// legalityApi: the Unit Legality Apps Script web app URL (ends in /exec), used by the user portal (index.html).
// Setup steps: backend/apps-script/legality/README.md
// googleClientId: OAuth web client ID for "Log masuk dengan Google" on the user portal (only @googleDomain
// accounts). Empty = the shared access code as before. Must match GOOGLE_CLIENT_ID in the Apps Script properties.
// How a cawangan is shown to people. The codes (TENGAH, PT…) stay as they are in the sheets, links and requests.
window.YoshCaw = function (c) {
  return { TENGAH: "Tengah", UTARA: "Utara", PT: "Pantai Timur", INDONESIA: "Indonesia", BORNEO: "Borneo", MEA: "MEA (EG/JO)" }[c] || c || "";
};
window.YOSH_CONFIG = {
  googleClientId: "956333143111-une2j6f71jc6qf1fmf71te8jcnmiotdl.apps.googleusercontent.com",
  googleDomain: "yoshleader.com",
  murabbiApi: "https://script.google.com/macros/s/AKfycbxM5AXYS9NbQJj2sywAtG8ujptlbnven9oON3n1WymslLRpdU_5k73Z0JzekkXUeSEtRg/exec",
  legalityApi: "https://script.google.com/macros/s/AKfycbw2jxiYTQ0bu0C1c9-EvOQh7BW8SgD5fP3tjFjxu-UcWeBCuykc3pZeu4e3F1S86UH3iw/exec"
};
