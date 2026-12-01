// Site settings.
// murabbiApi: the Google Apps Script web app URL (ends in /exec). Leave empty until it is deployed;
// the form then shows "belum disambungkan" and the dashboard shows only the imported months.
// Setup steps: backend/apps-script/murabbi/README.md
// legalityApi: the Unit Legality Apps Script web app URL (ends in /exec), used by the user portal (index.html).
// Setup steps: backend/apps-script/legality/README.md
// googleClientId: OAuth web client ID for "Log masuk dengan Google" on the user portal (only @googleDomain
// accounts). Empty = the shared access code as before. Must match GOOGLE_CLIENT_ID in the Apps Script properties.
window.YOSH_CONFIG = {
  googleClientId: "956333143111-une2j6f71jc6qf1fmf71te8jcnmiotdl.apps.googleusercontent.com",
  googleDomain: "yoshleader.com",
  // Database Pentajmikan: the AppSheet app (pentajmikan.html opens it)
  pentajmikanApp: "https://www.appsheet.com/start/38d6f2c6-bb15-4551-ac53-7afc376bfff0",
  murabbiApi: "",
  legalityApi: "https://script.google.com/macros/s/AKfycbw2jxiYTQ0bu0C1c9-EvOQh7BW8SgD5fP3tjFjxu-UcWeBCuykc3pZeu4e3F1S86UH3iw/exec"
};
