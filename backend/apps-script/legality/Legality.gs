/**
 * Yosh Junior · Unit Legality — Google Apps Script behind legality.html (the user form).
 *
 * Each cawangan has its own "Checklist Legality" Google Sheet with the same layout:
 *   - one tab per school (made by duplicating the "Nama Sekolah *Duplicate" template tab)
 *   - "Senarai Sekolah" tab listing the school tabs (CRM + Program summaries read from it)
 * This script reads and writes the school tabs directly, so the sheets stay exactly as the team knows them.
 *
 * Which sheet belongs to which cawangan is kept in Script Properties (key SHEETS).
 * Setup steps: backend/apps-script/legality/README.md
 */

var CAWANGAN = ["TENGAH", "UTARA", "PT", "INDONESIA", "BORNEO", "MEA"];
var TENGAH_SHEET_ID = "1xrAVOswvIrRmmrmPaywzdKPEijJXYUiGkQujr9TfFUs";
var TEMPLATE = "Nama Sekolah *Duplicate";
var LIST_TAB = "Senarai Sekolah";

// Column numbers in a school tab.
// N..AG = 20 checklist ticks since migration 007 (was N..AD, 17 ticks); AH = Tarikh Lahir since 008;
// AI = 6 Sigma (the teacher's network and their background) since 009.
var COL = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, KPI: 8, KPI_N: 26, KPI_DATE: 11, KPI_CHECK: 14, CHECK_LAST: 33, BIRTH: 34, SIGMA: 35, LAST: 35 };

// Editable columns per section, in the order sent to the form.
var SECTIONS = {
  crm:      { cols: [2, 3, 4, 5, 6, 7].concat(range_(8, 33), [34, 35]) },   // B..AG, AH (Tarikh Lahir), AI (6 Sigma)
  alumni:   { cols: [2] },                                          // B (merged B:G)
  program:  { cols: [1, 2, 3, 4, 7] },                              // Nama, Tarikh, Niche, Penglibatan, Reporting
  analisa:  { cols: [1] },                                          // A (merged A:G)
  planning: { cols: [1, 2] },                                       // Perkara (tindakan), Tarikh
  modul:    { cols: [1, 2, 3, 4] },                                 // Nama, Tarikh, Niche, Short brief
  peluang:  { cols: [1, 2, 3] }                                     // Peluang, Tarikh, Permanfaatan
};
var CHECKBOX_COLS = { crm: [3].concat(range_(14, 33)), program: [7] };
var DATE_COLS = { crm: [11, 34], planning: [2] };

// Fasa Legality: 10 phases, each with its actions (tindakan). A school is at the highest Fasa N with at least
// one action ticked (Fasa 0 = no ticks); the PIC need not finish every action of a fasa (rule since 2026-11-28). Ticks live in the "Fasa Legality" tab of each cawangan sheet.
// This replaced the old 6-step checklist (still in the Progress tab, unused) and started from empty on 2026-11-18.
var FASA_TAB = "Fasa Legality";
var FASA = [
  { n: 1, name: "Initial contact", items: ["Dapatkan background sekolah, admin", "Contact pihak sekolah", "Hantar surat / proposal", "Set up meeting bersama pihak sekolah"] },
  { n: 2, name: "Intelligence gathering", items: ["Perjumpaan bersama pihak sekolah", "Niche / keperluan sekolah", "Persetujuan melalui draf BnW: Program", "Persetujuan melalui draf BnW: Mingguan"] },
  { n: 3, name: "Suggest the most suitable package", items: ["Follow up BnW", "Persetujuan (tandatangan) BnW", "Set tarikh untuk program", "Set tarikh next meeting"] },
  { n: 4, name: "Access", items: ["Bentuk kerjasama yang dibuat dengan pihak sekolah", "Pelaksanaan kerjasama yang dibuat (progress)"] },
  { n: 5, name: "Admit", items: ["Berjaya turunkan admin ke program yang dibuat", "Dapatkan feedback program (video)", "Cikgu share program di socmed", "Meeting reporting program kepada cikgu"] },
  { n: 6, name: "Affirmation", items: ["Dapatkan fix tarikh untuk program legal"] },
  { n: 7, name: "Activate", items: ["Mula meeting reporting program berkala", "Cikgu join kempen Yosh"] },
  { n: 8, name: "Assign", items: ["Mutarabbi digerakkan untuk CRM sekolah"] },
  { n: 9, name: "Adopt", items: ["Sekolah setuju lanjutkan kontrak legality untuk tahun seterusnya", "Cikgu bagi dan nak join projek dan kempen Yosh"] },
  { n: 10, name: "Advocate", items: ["Admin promote kita kepada sekolah lain", "Admin promote projek kita kepada ibu bapa dan semua staf", "Sekolah support Yosh"] }
];
var FASA_N = FASA.reduce(function (t, f) { return t + f.items.length; }, 0);   // 27 actions ("CRM cikgu biasa" removed from Fasa 6)
var FASA_LABELS = [].concat.apply([], FASA.map(function (f) { return f.items; }));
// Old column headings that became other actions: a tick there counts for each of these (BnW split on 2026-11-18).
var FASA_ALIAS = { "persetujuan melalui draf bnw": ["Persetujuan melalui draf BnW: Program", "Persetujuan melalui draf BnW: Mingguan"] };
function fasaLevel(vals) {
  var i = 0, level = 0;
  for (var k = 0; k < FASA.length; k++) {
    var any = FASA[k].items.some(function (_, j) { return vals[i + j] === true; });   // one tick is enough
    i += FASA[k].items.length;
    if (any) level = FASA[k].n;
  }
  return level;
}
// Tab: A = Sekolah, B.. = FASA_N checkboxes (row 1 fasa names, row 2 actions), then "Dikemas kini"; data from row 3.
function fasaSheet(ss, create) {
  var sh = ss.getSheetByName(FASA_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(FASA_TAB, Math.min(3, ss.getSheets().length));
  if (sh.getMaxColumns() < FASA_N + 2) sh.insertColumnsAfter(sh.getMaxColumns(), FASA_N + 2 - sh.getMaxColumns());
  var c = 2;
  FASA.forEach(function (f) {
    var w = f.items.length;
    var top = sh.getRange(1, c, 1, w);
    if (w > 1) top.merge();
    top.setValue("FASA " + f.n + " (" + f.name.toUpperCase() + ")");
    sh.getRange(2, c, 1, w).setValues([f.items]);
    c += w;
  });
  sh.getRange(1, 1, 2, 1).merge().setValue("Sekolah");
  sh.getRange(1, FASA_N + 2, 2, 1).merge().setValue("Dikemas kini");
  sh.getRange(1, 1, 1, FASA_N + 2).setBackground("#ea9999").setFontWeight("bold").setFontSize(10);
  sh.getRange(2, 1, 1, FASA_N + 2).setBackground("#ffe599").setFontWeight("bold").setFontSize(9).setWrap(true).setVerticalAlignment("top");
  sh.getRange(1, 1, 2, 1).setBackground("#0b47a1").setFontColor("#ffffff");
  sh.setRowHeight(2, 70);
  sh.setColumnWidth(1, 150);
  sh.setColumnWidths(2, FASA_N, 120);
  sh.setColumnWidth(FASA_N + 2, 130);
  sh.setFrozenRows(2);
  sh.setFrozenColumns(1);
  var body = sh.getRange(3, 2, 300, FASA_N);
  body.insertCheckboxes();
  var rules = sh.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=AND($A3<>\"\",B3=TRUE)")
    .setBackground("#00e000").setFontColor("#00e000").setRanges([body]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=AND($A3<>\"\",B3=FALSE)")
    .setBackground("#ff0000").setFontColor("#ff0000").setRanges([body]).build());
  sh.setConditionalFormatRules(rules);
  sh.getRange(3, FASA_N + 2, 300, 1).setNumberFormat("d mmm yyyy h:mm").setFontColor("#666666");
  return sh;
}
// The tab's rows, read by column heading (row 2), so ticks stay with their action even after the list of actions
// changes: { ok: headings match FASA exactly, rows: [{ name, vals: [bool x FASA_N], updated }] }
function fasaRead(sh) {
  var out = { ok: false, rows: [] };
  if (!sh) return out;
  var lastCol = sh.getLastColumn(), lastRow = sh.getLastRow();
  if (lastCol < 2) return out;
  var head = sh.getRange(1, 1, 2, lastCol).getDisplayValues();
  var at = {}, upd = -1;
  for (var c = 1; c < lastCol; c++) {
    var lab = text(head[1][c]).toLowerCase();
    if (lab) at[lab] = c;
    if (/^dikemas kini/i.test(text(head[0][c]))) upd = c;
  }
  var cols = FASA_LABELS.map(function (l) { return at[l.toLowerCase()]; });
  Object.keys(FASA_ALIAS).forEach(function (old) {
    if (at[old] === undefined) return;
    FASA_ALIAS[old].forEach(function (l) { var i = FASA_LABELS.indexOf(l); if (i > -1 && cols[i] === undefined) cols[i] = at[old]; });
  });
  out.ok = FASA_LABELS.every(function (l, i) { return at[l.toLowerCase()] === i + 1; });
  if (lastRow < 3) return out;
  sh.getRange(3, 1, lastRow - 2, lastCol).getValues().forEach(function (r) {
    if (!text(r[0])) return;
    out.rows.push({ name: text(r[0]), vals: cols.map(function (c) { return c !== undefined && r[c] === true; }),
                    updated: upd > -1 && r[upd] instanceof Date ? r[upd] : "" });
  });
  return out;
}
// Every school's ticks in one read: { "SMAPK": [bool x FASA_N], … }
function fasaAll(ss) {
  var out = {};
  fasaRead(fasaSheet(ss, false)).rows.forEach(function (row) { out[row.name] = row.vals; });
  return out;
}
// Before writing: if the tab still has an older list of actions, rebuild it in the current layout, keeping every tick.
function fasaSheetCurrent(ss) {
  var sh = fasaSheet(ss, false);
  if (!sh) return fasaSheet(ss, true);
  var cur = fasaRead(sh);
  if (cur.ok) return sh;
  var tmp = ss.getSheetByName(FASA_TAB + " (lama)");
  if (tmp) ss.deleteSheet(tmp);
  sh.setName(FASA_TAB + " (lama)");
  var fresh = fasaSheet(ss, true);
  if (cur.rows.length) {
    fresh.getRange(3, 1, cur.rows.length, FASA_N + 2).setValues(cur.rows.map(function (row) {
      return [row.name].concat(row.vals, [row.updated || ""]);
    }));
  }
  ss.deleteSheet(sh);
  return fresh;
}
function noFasa() { var a = []; for (var i = 0; i < FASA_N; i++) a.push(false); return a; }
function readFasa(ss, school) { return fasaAll(ss)[school] || noFasa(); }
/** body: { cawangan, sekolah, values: [bool x FASA_N], old: [bool x FASA_N] } — same "someone else changed it" check as saveProgress. */
function saveFasa(body) {
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + school);
  var sh = fasaSheetCurrent(ss);
  var last = sh.getLastRow(), r = 0;
  if (last >= 3) {
    var names = sh.getRange(3, 1, last - 2, 1).getValues().map(function (x) { return text(x[0]); });
    var i = names.indexOf(school);
    if (i > -1) r = i + 3;
    else { var blank = names.indexOf(""); if (blank > -1) r = blank + 3; }
  }
  if (!r) r = Math.max(last, 2) + 1;
  if (!text(sh.getRange(r, 1).getValue())) sh.getRange(r, 1).setValue(school);
  var range = sh.getRange(r, 2, 1, FASA_N);
  var now = range.getValues()[0].map(function (v) { return v === true; });
  var vals = (body.values || []).map(function (v) { return v === true; });
  var old = (body.old || []).map(function (v) { return v === true; });
  var changed = false;
  var out = now.map(function (cur, k) {
    if (vals[k] === undefined || vals[k] === cur) return cur;
    if (old[k] !== cur) throw new Error("Ada orang lain telah mengemas kini checklist fasa ini. Muat semula halaman dan cuba lagi.");
    changed = true;
    return vals[k];
  });
  if (changed) {
    range.setValues([out]);
    sh.getRange(r, FASA_N + 2).setValue(new Date());
    markSummaryStale();
  }
  return { ok: true, values: out, level: fasaLevel(out) };
}

// Progress Legality: one row per school in the "Progress" tab of each cawangan sheet.
var PROGRESS_TAB = "Progress";
var PROGRESS_ITEMS = [
  { key: "meeting",   short: "Set meeting",      label: "Menetapkan tarikh meeting dengan pihak sekolah" },
  { key: "bentang",   short: "Pembentangan",     label: "Pembentangan: 1. Program 2026, 2. Dapatkan persetujuan kolaborasi program 2027" },
  { key: "surat",     short: "Surat kerjasama",  label: "Dapatkan surat kerjasama program dan surat kebenaran masuk" },
  { key: "mentoring", short: "Tarikh mentoring", label: "Pemastian tarikh mentoring" },
  { key: "entrance",  short: "Entrance survey",  label: "Pelaksanaan entrance survey" },
  { key: "exit",      short: "Exit survey",      label: "Pelaksanaan exit survey" }
];

function range_(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }

// ---------- Web app entry points ----------

// Every request must carry an access code kept in Script Properties:
//   KOD_AKSES – user portal code (cawangan members); replaced by Log masuk Google once GOOGLE_CLIENT_ID is set
//   g1.… session – what Log masuk Google (@yoshleader.com) gives the user portal, see googleLogin()
//   KOD_ADMIN – admin code; works everywhere, and is the only code allowed to read the admin summary
// Change them in Project Settings → Script properties (or setKodAkses() / setKodAdmin()).
function checkKod(kod) {
  var props = PropertiesService.getScriptProperties();
  var user = props.getProperty("KOD_AKSES"), admin = props.getProperty("KOD_ADMIN");
  var tengah = props.getProperty("KOD_TENGAH");   // Tengah page (/tengah): MOM only
  if (!user && !admin) throw new Error("Kod akses belum ditetapkan oleh pentadbir.");
  var k = text(kod);
  if (admin && k === admin) return "admin";
  if (k.indexOf("g1.") === 0) { if (sessionEmail_(k)) return "user"; throw new Error("KOD_SALAH"); }   // Log masuk Google
  // The shared user code stops working once Google sign-in is set up (unless ALLOW_KOD_AKSES = 1)
  var googleOn = !!text(props.getProperty("GOOGLE_CLIENT_ID")) && props.getProperty("ALLOW_KOD_AKSES") !== "1";
  if (user && k === user && !googleOn) return "user";
  if (tengah && k === tengah) return "tengah";
  throw new Error("KOD_SALAH");
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    var role = checkKod(p.kod);
    if (p.action === "ping") return json({ ok: true, role: role });
    if (p.action === "profile") {
      var em = text(sessionEmail_(p.kod)).toLowerCase();
      return json(em ? fileCached_("profile2", em, profileFileId_(), function () { return readProfile(em); }) : readProfile(""));
    }
    if (p.action === "mom") {
      if (role !== "tengah" && role !== "admin") throw new Error("KOD_SALAH");
      return json(readMom());
    }
    if (role === "tengah") throw new Error("KOD_SALAH");   // the Tengah code opens the MOM page only
    if (p.action === "upcoming") return json(upcomingPrograms());   // portal Utama: Program akan datang
    if (p.action === "home") return json(homeData(sessionEmail_(p.kod)));   // portal Utama: Sekolah saya, Tugas, Mutarobbi saya
    if (p.action === "alumni") {
      return json(fileCached_("alumni", text(p.cawangan).toUpperCase(), ALUMNI_SHEET_ID, function () { return readAlumni(p.cawangan); }));
    }
    if (p.action === "pentajmikan") {
      var pjId = pjSheets_()[text(p.cawangan).toUpperCase()];
      return json(pjId ? fileCached_("pj", text(p.cawangan).toUpperCase(), pjId, function () { return readPentajmikan(p.cawangan); })
                       : readPentajmikan(p.cawangan));
    }
    if (p.action === "pembinaan") {   // Pembinaan: KPI ticks per mutarobbi (tab PEMBINAAN of the Pentajmikan sheet)
      var pbC = text(p.cawangan).toUpperCase(), pbId = pjSheets_()[pbC];
      return json(pbId ? fileCached_("pb", pbC, pbId, function () { return readPembinaan(pbC); }) : readPembinaan(pbC));
    }
    if (p.action === "planning") {   // Planning: the weekly plans of every school of a cawangan
      var pn = text(p.cawangan).toUpperCase();
      return json(fileCached_("planning", pn, profileFileId_(), function () { return readPlanning(pn); }));
    }
    if (p.action === "planningSummary") {   // admin dashboard: Unit Murabbi → Planning Murabbi
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(fileCached_("planningSummary", "*", profileFileId_(), planningSummary));
    }
    if (p.action === "murabbiList") {   // Pentajmikan: "Nama murabbi" dropdown (members who chose Murabbi Sekolah)
      var mc = text(p.cawangan).toUpperCase();
      return json(fileCached_("murabbiList", mc, profileFileId_(), function () { return murabbiList(mc); }));
    }
    if (p.action === "directory") return json(fileCached_("directory", "*", profileFileId_(), directory));   // portal: Direktori ahli
    if (p.action === "cawangan") return json(listCawangan());
    if (p.action === "schools") return json(cachedRead("schools", p.cawangan, "", function () { return listSchools(p.cawangan); }));
    if (p.action === "schoolList") return json(schoolList(p.cawangan));
    if (p.action === "teachers") return json(schoolTeachers(p.cawangan, p.sekolah));
    if (p.action === "school") return json(cachedRead("school", p.cawangan, p.sekolah, function () { return readSchool(p.cawangan, p.sekolah); }));
    if (p.action === "reminder") {
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(legalityReminder(p.cawangan));
    }
    if (p.action === "programs") {
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(listPrograms());
    }
    if (p.action === "summary") {
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(summary(p.fresh === "1"));
    }
    if (p.action === "profileRoles") {   // admin dashboard: Murabbi Sekolah (Unit Murabbi) and PR Officer (Unit Legality)
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(fileCached_("profileRoles", "*", profileFileId_(), profileRoles));
    }
    if (p.action === "mutarabbiSummary") {   // admin dashboard: Unit Mutarabbi (Pentajmikan + Pembinaan)
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(mutarabbiSummary());
    }
    if (p.action === "kronologi") {   // admin dashboard: history of Progress semasa
      if (role !== "admin") throw new Error("KOD_SALAH");
      return json(readKronologi(p.cawangan));
    }
    return json({ error: "Tindakan tidak dikenali: " + p.action });
  } catch (err) {
    return json({ error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.action === "googleLogin") return json(googleLogin(body.idt));   // before the code check: this makes the code
    var role = checkKod(body.kod);
    if (body.action === "saveMomItem" || body.action === "deleteMomItem") {
      if (role !== "tengah" && role !== "admin") throw new Error("KOD_SALAH");
      lock.waitLock(20000);
      return json(body.action === "saveMomItem" ? saveMomItem(body) : deleteMomItem(body));
    }
    if (body.action === "reportClaim" || body.action === "reportRelease" || body.action === "reportUpdate") {   // Netlify report-bot / telegram-webhook
      if (role !== "tengah" && role !== "admin") throw new Error("KOD_SALAH");
      lock.waitLock(20000);
      return json(body.action === "reportClaim" ? reportClaim(body) : body.action === "reportRelease" ? reportRelease(body) : reportUpdate(body));
    }
    if (body.action === "reportTest" || body.action === "reportTestClear") {   // admin: test the reporting bot
      if (role !== "admin") throw new Error("KOD_SALAH");
      lock.waitLock(20000);
      return json(body.action === "reportTest" ? reportTest(body) : reportTestClear());
    }
    if (body.action === "picoClaim" || body.action === "picoRelease") {   // Netlify function pico (any valid code)
      if (body.demo && role !== "admin") throw new Error("KOD_SALAH");
      lock.waitLock(20000);
      return json(body.action === "picoClaim" ? picoClaim(body) : picoRelease(body));
    }
    if (body.action === "momClaim" || body.action === "momRelease") {   // Netlify bot functions (mom-hantar, mom-reminder)
      if (role !== "tengah" && role !== "admin") throw new Error("KOD_SALAH");
      lock.waitLock(20000);
      return json(body.action === "momClaim" ? momClaim(body) : momRelease(body));
    }
    if (role === "tengah") throw new Error("KOD_SALAH");
    lock.waitLock(20000);
    if (body.action === "save") return json(saveSection(body));
    if (body.action === "addSchool") return json(addSchool(body.cawangan, body.sekolah));
    if (body.action === "saveProgress") return json(saveProgress(body));
    if (body.action === "saveFasa") return json(saveFasa(body));
    if (body.action === "saveProgressNote") return json(saveProgressNote(body));
    if (body.action === "saveLegalityStatus") {
      if (role !== "admin") throw new Error("Jenis dan Status Legality hanya boleh diubah oleh admin.");
      return json(saveLegalityStatus(body));
    }
    if (body.action === "saveAlumni") return json(saveAlumni(body));
    if (body.action === "saveProfile") return json(saveProfile(sessionEmail_(body.kod), body));
    if (body.action === "savePentajmikan") {
      return json(savePentajmikan(body, sessionEmail_(body.kod) || (role === "admin" ? "kod admin" : "kod pengguna")));
    }
    if (body.action === "savePembinaan") {
      return json(savePembinaan(body, sessionEmail_(body.kod) || (role === "admin" ? "kod admin" : "kod pengguna")));
    }
    if (body.action === "savePlanning") return json(savePlanning(body, sessionEmail_(body.kod) || (role === "admin" ? "kod admin" : "kod pengguna")));
    if (body.action === "deletePlanning") return json(deletePlanning(body));
    if (body.action === "uploadImage") return json(uploadImage(body));
    if (body.action === "saveWeekly") return json(saveWeekly(body));
    if (body.action === "saveProgram") return json(saveProgram(body));
    if (body.action === "savePic") return json(savePic(body));
    if (body.action === "saveNamaPenuh") return json(saveNamaPenuh(body));
    if (body.action === "sendReminder") {
      if (checkKod(body.kod) !== "admin") throw new Error("KOD_SALAH");
      return json(sendLegalityReminder(body));
    }
    if (body.action === "deleteImage") return json(deleteImage(body));
    if (body.action === "deleteProgram") {   // admin dashboard: trash button on a programme
      if (role !== "admin") throw new Error("Hanya admin boleh memadam program.");
      lock.waitLock(20000);
      return json(deleteProgram(body));
    }
    if (body.action === "saveKronologiMasa") {   // admin dashboard: change the date/time of a Kronologi entry
      if (role !== "admin") throw new Error("Hanya admin boleh mengubah kronologi.");
      return json(saveKronologiMasa(body));
    }
    if (body.action === "saveProgramVideo") {   // admin dashboard: "+ Link video" on a programme
      if (role !== "admin") throw new Error("Hanya admin boleh mengubah link video.");
      lock.waitLock(20000);
      return json(saveProgramVideo(body));
    }
    return json({ error: "Tindakan tidak dikenali: " + body.action });
  } catch (err) {
    return json({ error: String(err && err.message || err) });
  } finally {
    try { touchData(body); } catch (x) {}   // something may have been saved: the cached pages it affects are read again
    // School data saved from the portal (PIC, CRM, alumni, mingguan, gambar…) is also in the admin summary:
    // mark it out of date, so the dashboard fetches a fresh one instead of showing the old values.
    try { if (body && SCHOOL_WRITES.indexOf(body.action) > -1) markSummaryStale(); } catch (x) {}
    try { lock.releaseLock(); } catch (x) {}
  }
}
var SCHOOL_WRITES = ["save", "addSchool", "saveProgress", "saveFasa", "saveProgressNote", "saveLegalityStatus", "saveAlumni",
                     "uploadImage", "saveWeekly", "saveProgram", "savePic", "saveNamaPenuh", "saveProfile", "deleteImage", "deleteProgram", "saveKronologiMasa", "saveProgramVideo"];

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Sheets per cawangan ----------

function sheetMap() {
  var raw = PropertiesService.getScriptProperties().getProperty("SHEETS");
  var map = raw ? JSON.parse(raw) : {};
  if (!map.TENGAH) map.TENGAH = TENGAH_SHEET_ID;
  return map;
}

function book(cawangan) {
  var c = text(cawangan).toUpperCase();
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + cawangan);
  var id = sheetMap()[c];
  if (!id) throw new Error("Sheet untuk cawangan " + c + " belum disediakan. Hubungi pentadbir Unit Legality.");
  return SpreadsheetApp.openById(id);
}

function text(v) { return String(v == null ? "" : v).trim(); }

// ---------- Cache for the school list and school pages ----------
// Reading school tabs takes seconds, so a result is kept in CacheService (6 hours) and reused as long as
//  - nothing was saved through the portal since (DATA_GEN changes after every doPost), and
//  - the cawangan sheet was not edited directly in Google Sheets (Drive "last updated" of the file).
// The key carries today's date, since the Checklist Mingguan part depends on the current week.
//
// A save from the portal for one school only marks that school (and the school list of its cawangan) as changed,
// so the other schools keep their cache. The portal's own writes also change the file's Drive "last updated";
// so that this does not count as a direct edit, every such save records "portal wrote until <now + PORTAL_SLACK>"
// for the cawangan, and a Drive time up to then is ignored. (An edit made in Google Sheets within those few
// seconds after a portal save is picked up on the next change, or by tomorrow's key.)
var DATA_GEN = "dataGen", PORTAL_SLACK = 20000;
var PER_SCHOOL = ["save", "saveProgress", "saveFasa", "saveProgressNote", "saveLegalityStatus", "saveAlumni",
                  "uploadImage", "deleteImage", "saveWeekly", "savePic", "addSchool", "saveNamaPenuh"];
function bumpData() { CacheService.getScriptCache().put(DATA_GEN, String(Date.now()), 21600); }
function genKey(c, name) { return ("gen:" + c + ":" + text(name)).slice(0, 240); }
function portalKey(c) { return "portalUntil:" + c; }
// Calls that change nothing a cached page shows: logins and the Telegram bots' claim / release locks (the bots run
// every few minutes, so these used to empty every school cache all day long — fixed 2026-12-02).
var NO_TOUCH = ["googleLogin", "reportClaim", "reportRelease", "reportUpdate", "reportTest", "reportTestClear",
                "picoClaim", "picoRelease", "momClaim", "momRelease", "saveMomItem", "deleteMomItem"];
// Saves of data in a spreadsheet of its own: only the cached reads of that file go (see fileCached_)
function fileGenKey(fileId) { return ("fgen:" + fileId).slice(0, 240); }
function bumpFile(fileId) { if (fileId) CacheService.getScriptCache().put(fileGenKey(fileId), String(Date.now()), 21600); }
function touchFiles_(body) {
  switch (body.action) {
    case "savePlanning": case "deletePlanning":
    case "saveProfile": bumpFile(profileFileId_()); return true;   // (PIC rows it rewrites bump their schools in syncPr_)
    case "savePentajmikan": case "savePembinaan": bumpFile(pjSheets_()[text(body.cawangan).toUpperCase()]); return true;
    case "saveAlumni": bumpFile(ALUMNI_SHEET_ID); return true;
  }
  return false;
}
// A school's page and its cawangan's school list are read again after a save to it
function touchSchool_(c, s) {
  var now = Date.now(), o = {};
  o[genKey(c, s)] = String(now);
  o[genKey(c, "")] = String(now);
  o[portalKey(c)] = String(now + PORTAL_SLACK);
  CacheService.getScriptCache().putAll(o, 21600);
}
function touchData(body) {
  if (body && NO_TOUCH.indexOf(body.action) > -1) return;
  if (body && touchFiles_(body)) return;
  var c = text(body && body.cawangan).toUpperCase(), s = text(body && body.sekolah);
  if (!body || !c || !s || PER_SCHOOL.indexOf(body.action) < 0) { bumpData(); return; }   // anything else: all pages
  var now = Date.now(), o = {};
  o[genKey(c, s)] = String(now);
  o[genKey(c, "")] = String(now);   // the school list (fasa, CRM people) of this cawangan
  o[portalKey(c)] = String(now + PORTAL_SLACK);
  CacheService.getScriptCache().putAll(o, 21600);
}
// Cached read of data that lives in a spreadsheet of its own (Alumni, Pentajmikan, Profil Pengguna; added
// 2026-12-02 to make those pages quicker). A copy is reused until anything is saved through the portal (DATA_GEN
// changes after every save outside one school) or the spreadsheet is edited in Google Sheets (Drive "last
// updated"), and for 6 hours at most. Checking the Drive time is much quicker than opening and reading the sheet.
function fileCached_(kind, key, fileId, build) {
  var cache = CacheService.getScriptCache();
  var ck = ("fc:" + kind + ":" + key).slice(0, 240);
  var drive = 0;
  try { drive = DriveApp.getFileById(fileId).getLastUpdated().getTime(); } catch (e) { return build(); }
  var g = cache.getAll([DATA_GEN, fileGenKey(fileId)]);
  var stamp = (g[DATA_GEN] || "0") + "|" + (g[fileGenKey(fileId)] || "0") + "|" + drive;
  var hit = cache.get(ck);
  if (hit) {
    try { var o = JSON.parse(unzipText(hit)); if (o.s === stamp) return o.d; } catch (e) {}
  }
  var data = build();
  try { cache.put(ck, zipText(JSON.stringify({ s: stamp, d: data })), 21600); } catch (e) {}   // too big: not kept
  return data;
}
function cachedRead(kind, cawangan, name, build) {
  var c = text(cawangan).toUpperCase();
  var id = sheetMap()[c];
  if (!id) return build();
  var cache = CacheService.getScriptCache();
  // SUMMARY_KEY changes whenever the data layout changes, so a deploy never serves pages cached by older code
  var key = (kind + ":" + SUMMARY_KEY + ":" + c + ":" + text(name) + ":" + Utilities.formatDate(new Date(), MOM_TZ, "yyyy-MM-dd")).slice(0, 240);
  var g = cache.getAll([DATA_GEN, genKey(c, name), portalKey(c)]);
  var drive = DriveApp.getFileById(id).getLastUpdated().getTime();
  var stamp = (g[DATA_GEN] || "0") + "|" + (g[genKey(c, name)] || "0") + "|" +
              (drive <= +(g[portalKey(c)] || 0) ? "portal" : drive);
  var hit = cache.get(key);
  if (hit) {
    try { var o = JSON.parse(hit); if (o.s === stamp) return o.d; } catch (e) {}
  }
  var data = build();
  try { cache.put(key, JSON.stringify({ s: stamp, d: data }), 21600); } catch (e) {}   // too big to keep: just not cached
  return data;
}

// ---------- Keep the cache warm ----------
// Run by a time trigger every 10 minutes (installWarmTrigger, once): reads every school page and school list
// through cachedRead, so whatever is out of date (a save, a direct sheet edit, a new day, 6 h expiry) is built
// here instead of by the first person who opens it. Up-to-date pages cost only a cache check. Stops before the
// Apps Script time limit; the next run starts where this one stopped.
var WARM_BUDGET = 4.5 * 60 * 1000, WARM_AT = "warmAt";
function warmCache() {
  var started = Date.now(), map = sheetMap(), cache = CacheService.getScriptCache();
  var jobs = [];
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var names;
    try { names = schoolNames(SpreadsheetApp.openById(map[c])); } catch (e) { return; }
    jobs.push({ c: c, n: "" });   // the school list
    names.forEach(function (n) { jobs.push({ c: c, n: n }); });
  });
  if (!jobs.length) return { done: 0, total: 0 };
  var from = (+(cache.get(WARM_AT) || 0)) % jobs.length, done = 0, built = 0;
  for (var i = 0; i < jobs.length; i++) {
    if (Date.now() - started > WARM_BUDGET) break;
    var j = jobs[(from + i) % jobs.length], t = Date.now();
    try {
      if (j.n) cachedRead("school", j.c, j.n, function () { return readSchool(j.c, j.n); });
      else cachedRead("schools", j.c, "", function () { return listSchools(j.c); });
    } catch (e) { console.warn("warmCache " + j.c + "/" + j.n + ": " + e); }
    if (Date.now() - t > 1500) built++;   // took long enough to have been rebuilt
    done++;
  }
  cache.put(WARM_AT, String((from + done) % jobs.length), 21600);
  console.log("warmCache: " + done + "/" + jobs.length + " checked, ~" + built + " rebuilt, " + Math.round((Date.now() - started) / 1000) + " s");
  return { done: done, total: jobs.length, rebuilt: built };
}
/** Run once from the editor: adds the 10-minute trigger for warmCache (and never a second copy). */
function installWarmTrigger() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "warmCache"; });
  if (!has) ScriptApp.newTrigger("warmCache").timeBased().everyMinutes(10).create();
  return has ? "Trigger warmCache sudah ada." : "Trigger warmCache dipasang (setiap 10 minit).";
}

function listCawangan() {
  var map = sheetMap();
  return { cawangan: CAWANGAN.map(function (c) { return { id: c, ready: !!map[c] }; }) };
}

function schoolNames(ss) {
  var list = ss.getSheetByName(LIST_TAB);
  if (!list || list.getLastRow() < 2) return [];
  return list.getRange(2, 1, list.getLastRow() - 1, 1).getValues()
    .map(function (r) { return text(r[0]); })
    .filter(function (n) { return n && ss.getSheetByName(n); });
}

// Names only (for the Program form's school picker): one small read of the "Senarai Sekolah" tab, cached 10 minutes.
function schoolList(cawangan) {
  var c = text(cawangan).toUpperCase();
  var cache = CacheService.getScriptCache();
  var hit = cache.get("schoolList:" + c);
  if (hit) return JSON.parse(hit);
  var ss = book(c);
  var out = { cawangan: c, schools: schoolNames(ss), penuh: schoolFullNames(ss) };
  cache.put("schoolList:" + c, JSON.stringify(out), 600);
  return out;
}

// Nama penuh of each school (2026-12-01). Column A of "Senarai Sekolah" is the tab name, which is the school's
// nama singkatan; the full name sits in the column headed "Nama penuh", which is added after the last used
// column the first time a PIC saves one (nothing that is already there is moved or written over).
var FULLNAME_HEAD = "Nama penuh";
function fullNameCol_(list, create) {
  var w = Math.max(list.getLastColumn(), 1);
  var head = list.getRange(1, 1, 1, w).getDisplayValues()[0].map(function (h) { return text(h).toLowerCase(); });
  var i = head.indexOf(FULLNAME_HEAD.toLowerCase());
  if (i > 0) return i + 1;
  if (!create) return 0;
  list.getRange(1, w + 1).setValue(FULLNAME_HEAD).setFontWeight("bold");
  return w + 1;
}
/** { "SMKSB": "Sekolah Menengah Kebangsaan Seri Bintang", ... } for the schools that have one */
function schoolFullNames(ss) {
  var out = {}, list = ss.getSheetByName(LIST_TAB);
  if (!list || list.getLastRow() < 2) return out;
  var col = fullNameCol_(list, false);
  if (!col) return out;
  list.getRange(2, 1, list.getLastRow() - 1, col).getDisplayValues().forEach(function (r) {
    var n = text(r[0]), f = text(r[col - 1]);
    if (n && f) out[n] = f;
  });
  return out;
}
/** body: { cawangan, sekolah, namaPenuh } from the school page (PIC) */
function saveNamaPenuh(body) {
  var c = text(body.cawangan).toUpperCase(), ss = book(c), school = text(body.sekolah);
  var list = ss.getSheetByName(LIST_TAB);
  if (!list || schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + body.sekolah);
  var full = text(body.namaPenuh).replace(/\s+/g, " ").slice(0, 150);
  var names = list.getRange(2, 1, list.getLastRow() - 1, 1).getValues(), r = 0;
  for (var i = 0; i < names.length; i++) if (text(names[i][0]) === school) { r = i + 2; break; }
  if (!r) throw new Error("Sekolah tidak dijumpai dalam " + LIST_TAB + ": " + school);
  list.getRange(r, fullNameCol_(list, true)).setValue(safe(full));
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove("schoolList:" + c);
  return { ok: true, sekolah: school, namaPenuh: full };
}

// Teachers in a school's CRM (for "Guru Bertugas" on the Program form): name + Entiti as jawatan. Cached 5 minutes.
function teachersKey(c, s) { return "teachers:" + text(c).toUpperCase() + ":" + text(s); }
function schoolTeachers(cawangan, sekolah) {
  var c = text(cawangan).toUpperCase(), school = text(sekolah);
  var cache = CacheService.getScriptCache();
  var hit = cache.get(teachersKey(c, school));
  if (hit) return JSON.parse(hit);
  var ss = book(c);
  var sh = ss.getSheetByName(school);
  var out = { cawangan: c, sekolah: school, found: false, teachers: [] };
  if (sh && schoolNames(ss).indexOf(school) > -1) {
    out.found = true;
    var seen = {};
    readSection(sh, "crm").rows.forEach(function (row) {
      var nama = text(row.v[2]);
      if (!nama || seen[nama.toLowerCase()]) return;
      seen[nama.toLowerCase()] = 1;
      out.teachers.push({ nama: nama, jawatan: text(row.v[0]) });
    });
  }
  cache.put(teachersKey(c, school), JSON.stringify(out), 300);
  return out;
}

// School list of a cawangan (name, CRM people, fasa). Fast path: the admin summary already holds all of it, so
// when that cache is up to date and has the same schools, no school tab is opened at all.
function listSchools(cawangan) {
  var c = text(cawangan).toUpperCase();
  var ss = book(cawangan);
  var names = schoolNames(ss);
  var quick = schoolsFromSummary(c, names);
  if (quick) return quick;
  var fz = fasaAll(ss);
  var schools = names.map(function (n) {
    var sh = ss.getSheetByName(n);
    // one read per school: A (section titles) and B..D (CRM: Entiti, Ada, Nama) down to "Alumni Sekolah"
    var a = sh.getRange(1, 1, Math.max(1, Math.min(sh.getLastRow(), 400)), 4).getValues();
    var end = a.length;
    for (var i = 2; i < a.length; i++) if (text(a[i][0]).toLowerCase().indexOf("alumni sekolah") === 0) { end = i; break; }
    var people = a.slice(2, end).filter(function (r) { return r[2] === true || text(r[3]); }).length;
    return { name: n, people: people, fasa: fasaLevel(fz[n] || []) };
  });
  return { cawangan: c, schools: schools, fasaMax: FASA.length };
}
function schoolsFromSummary(c, names) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache.get(SUMMARY_STALE)) return null;
    var hit = cache.get(SUMMARY_KEY);
    if (!hit) return null;
    var cw = JSON.parse(unzipText(hit)).cawangan.filter(function (x) { return x.id === c; })[0];
    if (!cw || !cw.ready) return null;
    var by = {};
    cw.schools.forEach(function (s) { by[s.name] = s; });
    if (names.some(function (n) { return !by[n]; })) return null;   // a school added since: build it the slow way
    return { cawangan: c, fasaMax: FASA.length, schools: names.map(function (n) {
      return { name: n, people: by[n].people, fasa: fasaLevel(by[n].fasa || []) };
    }) };
  } catch (e) { return null; }
}

// ---------- Layout of a school tab ----------

// One read of the whole school tab (values, shown text, merged cells), shared by markers() and readSection()
// so a school page needs a few sheet calls instead of dozens.
function schoolSnap(sh) {
  var n = Math.min(sh.getMaxRows(), 400);
  var rg = sh.getRange(1, 1, n, COL.LAST);
  var hidden = {};
  rg.getMergedRanges().forEach(function (mr) {
    for (var r = mr.getRow(); r <= mr.getLastRow(); r++)
      for (var c = mr.getColumn(); c <= mr.getLastColumn(); c++)
        if (r !== mr.getRow() || c !== mr.getColumn()) hidden[r + ":" + c] = true;
  });
  return { n: n, raw: rg.getValues(), shown: rg.getDisplayValues(), hidden: hidden };
}

// Finds the section title rows by the text in column A.
function markers(sh, snap) {
  var n = snap ? snap.n : Math.min(sh.getMaxRows(), 400);
  var vals = snap ? snap.shown : sh.getRange(1, 1, n, 7).getDisplayValues();
  var a = vals.map(function (r) { return text(r[0]).toLowerCase(); });
  function find(prefix, from) {
    for (var i = (from || 2); i < a.length; i++) if (a[i].indexOf(prefix) === 0) return i + 1;
    return 0;
  }
  var alumni = find("alumni sekolah");
  if (!alumni) throw new Error("Tab '" + sh.getName() + "' tidak ikut format sekolah (tiada 'Alumni Sekolah').");
  var program = find("program yang telah", alumni);
  var analisa = find("analisa situasi", program);
  var planning = find("planning legality", analisa);
  var modul = find("modul program", planning);
  var peluang = find("peluang lain", modul);
  // Peluang rows run to the last row that has anything in A:G.
  var last = peluang + 2;
  for (var i = peluang + 1; i < n; i++) {
    if (vals[i].slice(0, 7).some(function (v) { return text(v) !== ""; })) last = i + 1;
  }
  return {
    crmEnd: alumni - 1, alumni: alumni, program: program, analisa: analisa,
    planning: planning, modul: modul, peluang: peluang, peluangEnd: Math.max(last, peluang + 2)
  };
}

// Row numbers that belong to each section.
function sectionRows(sh, key, m) {
  m = m || markers(sh);
  switch (key) {
    case "crm": return range_(3, m.crmEnd);
    case "alumni": return [m.alumni + 1];
    case "program": return range_(m.program + 2, m.analisa - 1);
    case "analisa": return [m.analisa + 1];
    case "planning": return range_(m.planning + 2, m.modul - 1);   // under the "Perkara | Tarikh" header
    case "modul": return range_(m.modul + 2, m.peluang - 1);
    case "peluang": return range_(m.peluang + 2, m.peluangEnd);
  }
  throw new Error("Bahagian tidak dikenali: " + key);
}

function isCheckbox(key, c) { return (CHECKBOX_COLS[key] || []).indexOf(c) > -1; }
function isDate(key, c) { return (DATE_COLS[key] || []).indexOf(c) > -1; }

function iso(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd"); }

// The comparable form of a cell: booleans for checkboxes, yyyy-mm-dd for dates, shown text otherwise.
function cellValue(key, c, raw, shown) {
  if (isCheckbox(key, c)) return raw === true;
  // Tarikh Lahir (AH) kept unticked checkboxes when its column was inserted: FALSE there means empty. Read as text it
  // also made every blank CRM row look filled, so a new cikgu went to an extra row at the bottom.
  if (isDate(key, c)) return raw instanceof Date ? iso(raw) : typeof raw === "boolean" ? "" : text(shown);
  return text(shown);
}

function readSection(sh, key, m, snap) {
  var rows = sectionRows(sh, key, m);
  var cols = SECTIONS[key].cols;
  if (!rows.length) return { rows: [] };
  var first = rows[0], n = rows.length;
  var raw, shown, hidden;
  if (snap && first - 1 + n <= snap.n) {   // already read with the whole tab
    raw = snap.raw.slice(first - 1, first - 1 + n);
    shown = snap.shown.slice(first - 1, first - 1 + n);
    hidden = snap.hidden;
  } else {
    raw = sh.getRange(first, 1, n, COL.LAST).getValues();
    shown = sh.getRange(first, 1, n, COL.LAST).getDisplayValues();
    // Cells hidden inside a merge (not its top-left) cannot be edited.
    hidden = {};
    sh.getRange(first, 1, n, COL.LAST).getMergedRanges().forEach(function (mr) {
      for (var r = mr.getRow(); r <= mr.getLastRow(); r++)
        for (var c = mr.getColumn(); c <= mr.getLastColumn(); c++)
          if (r !== mr.getRow() || c !== mr.getColumn()) hidden[r + ":" + c] = true;
    });
  }
  var out = rows.map(function (r, i) {
    return {
      r: r,
      v: cols.map(function (c) { return cellValue(key, c, raw[i][c - 1], shown[i][c - 1]); }),
      lock: cols.map(function (c) { return !!hidden[r + ":" + c]; })
    };
  });
  if (key === "crm") {
    // Priority group (High / Low) from column A, which is merged per group.
    var group = "";
    out.forEach(function (row, i) {
      var g = text(shown[i][0]);
      if (g) group = /low/i.test(g) ? "Low" : /high/i.test(g) ? "High" : g;
      row.group = group;
    });
  }
  return { rows: out };
}

function listOptions(cell) { return dvOptions(cell.getDataValidation()); }
// Dropdown choices of a data-validation rule. memo: list ranges already read (several cells share one list).
function dvOptions(dv, memo) {
  if (!dv) return [];
  var t = dv.getCriteriaType();
  var v = dv.getCriteriaValues();
  if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return v[0].map(text).filter(String);
  if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
    var key = memo ? v[0].getSheet().getName() + "!" + v[0].getA1Notation() : "";
    if (memo && memo[key]) return memo[key];
    var out = v[0].getDisplayValues().map(function (r) { return text(r[0]); }).filter(String);
    if (memo) memo[key] = out;
    return out;
  }
  return [];
}

function readSchool(cawangan, sekolah) {
  var ss = book(cawangan);
  var sh = ss.getSheetByName(text(sekolah));
  if (!sh || schoolNames(ss).indexOf(text(sekolah)) < 0) throw new Error("Sekolah tidak dijumpai: " + sekolah);
  var snap = schoolSnap(sh);
  var m = markers(sh, snap);
  var data = { cawangan: text(cawangan).toUpperCase(), sekolah: sh.getName(), namaPenuh: schoolFullNames(ss)[sh.getName()] || "", sections: {} };
  Object.keys(SECTIONS).forEach(function (k) { data.sections[k] = readSection(sh, k, m, snap); });
  // Labels and dropdown choices for the KPI part (data validation read once per block, not per cell).
  var head = snap.shown[1].slice(COL.KPI - 1, COL.KPI - 1 + COL.KPI_N).map(text);
  var entitiOpts = {}, memo = {};
  var crmRows = sectionRows(sh, "crm", m);
  if (crmRows.length) {
    sh.getRange(crmRows[0], COL.B, crmRows.length, 1).getDataValidations().forEach(function (r) {
      dvOptions(r[0], memo).forEach(function (o) { entitiOpts[o] = 1; });
    });
  }
  var kdv = sh.getRange(3, COL.KPI, 1, 3).getDataValidations()[0];
  data.kpi = {
    headers: head,
    kategori: dvOptions(kdv[0], memo),
    phase: dvOptions(kdv[1], memo),
    level: dvOptions(kdv[2], memo),
    entiti: Object.keys(entitiOpts),
    sigma: isSigmaHead_(snap.shown[1])   // the form shows "6 Sigma" only on a tab that has the column
  };
  data.fasa = { phases: FASA, values: readFasa(ss, sh.getName()) };
  data.progress = { items: PROGRESS_ITEMS, values: readProgress(ss, sh.getName()), note: readProgressNote(ss, sh.getName()),
                    options: { jenis: LEGALITY_JENIS, status: LEGALITY_STATUS } };
  data.images = listImages(ss, sh.getName());
  data.pic = readPic(ss, sh.getName());
  data.weekly = readWeekly(ss, sh.getName(), cawangan);
  data.sheetUrl = ss.getUrl() + "#gid=" + sh.getSheetId();   // "Buka Google Sheet" on the school page
  return data;
}

// ---------- Progress Legality ----------

// The "Progress" tab: Sekolah | 6 milestones (checkboxes) | Dikemas kini. Made on first use.
function progressSheet(ss) {
  var sh = ss.getSheetByName(PROGRESS_TAB);
  var n = PROGRESS_ITEMS.length;
  if (!sh) {
    sh = ss.insertSheet(PROGRESS_TAB, Math.min(3, ss.getSheets().length));
    var head = ["Sekolah"].concat(PROGRESS_ITEMS.map(function (it) { return it.label.toUpperCase(); }), ["Dikemas kini"]);
    sh.getRange(1, 1, 1, head.length).setValues([head])
      .setBackground("#0b47a1").setFontColor("#ffffff").setFontWeight("bold").setFontSize(10)
      .setWrap(true).setVerticalAlignment("top");
    sh.setRowHeight(1, 110);
    sh.setColumnWidth(1, 160);
    sh.setColumnWidths(2, n, 150);
    sh.setColumnWidth(n + 2, 140);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(1);
    var body = sh.getRange(2, 2, 300, n);
    body.insertCheckboxes();
    var rules = sh.getConditionalFormatRules();
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=AND($A2<>\"\",B2=TRUE)")
      .setBackground("#00e000").setFontColor("#00e000").setRanges([body]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=AND($A2<>\"\",B2=FALSE)")
      .setBackground("#ff0000").setFontColor("#ff0000").setRanges([body]).build());
    sh.setConditionalFormatRules(rules);
    sh.getRange(2, 1, 300, n + 2).setBorder(true, true, true, true, true, true, "#b7b7b7", SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(2, 1, 300, 1).setFontSize(12);
    sh.getRange(2, n + 2, 300, 1).setNumberFormat("d mmm yyyy h:mm").setFontColor("#666666");
  }
  return sh;
}

// Row of a school in the Progress tab; adds one when asked.
function progressRow(ss, school, create) {
  var sh = progressSheet(ss);
  var last = sh.getLastRow();
  if (last >= 2) {
    var names = sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return text(r[0]); });
    var i = names.indexOf(school);
    if (i > -1) return { sh: sh, r: i + 2 };
    // reuse the first empty name cell
    var blank = names.indexOf("");
    if (create && blank > -1) { sh.getRange(blank + 2, 1).setValue(school); return { sh: sh, r: blank + 2 }; }
  }
  if (!create) return { sh: sh, r: 0 };
  var r = Math.max(last, 1) + 1;
  sh.getRange(r, 1).setValue(school);
  return { sh: sh, r: r };
}

function readProgress(ss, school) {
  var p = progressRow(ss, school, false);
  if (!p.r) return PROGRESS_ITEMS.map(function () { return false; });
  return p.sh.getRange(p.r, 2, 1, PROGRESS_ITEMS.length).getValues()[0].map(function (v) { return v === true; });
}

// "Progress semasa": a free-text note per school about where things stand, in two columns after
// "Dikemas kini" in the Progress tab: Progress semasa | Catatan dikemas kini.
function noteCol() { return PROGRESS_ITEMS.length + 3; }
function ensureNoteHeader(sh) {
  var c = noteCol();
  if (text(sh.getRange(1, c).getValue()) === "") {
    sh.getRange(1, c, 1, 2).setValues([["PROGRESS SEMASA", "Catatan dikemas kini"]])
      .setBackground("#0b47a1").setFontColor("#ffffff").setFontWeight("bold").setFontSize(10).setWrap(true).setVerticalAlignment("top");
    sh.setColumnWidth(c, 320);
    sh.setColumnWidth(c + 1, 140);
    sh.getRange(2, c, 300, 1).setWrap(true).setVerticalAlignment("top");
    sh.getRange(2, c + 1, 300, 1).setNumberFormat("d mmm yyyy h:mm").setFontColor("#666666");
  }
}
// Jenis Legality and Status Legality of each school: two more columns after "Catatan dikemas kini", with dropdowns.
var LEGALITY_JENIS = ["A", "B", "C"];
var LEGALITY_STATUS = ["Legal with B&W", "Legal w/o B&W", "Tidak Legal"];
function ensureStatusHeader(sh) {
  var c = noteCol() + 2;
  if (sh.getMaxColumns() < c + 1) sh.insertColumnsAfter(sh.getMaxColumns(), c + 1 - sh.getMaxColumns());
  if (text(sh.getRange(1, c).getValue()) !== "") return;
  sh.getRange(1, c, 1, 2).setValues([["JENIS LEGALITY", "STATUS LEGALITY"]])
    .setBackground("#0b47a1").setFontColor("#ffffff").setFontWeight("bold").setFontSize(10).setWrap(true).setVerticalAlignment("top");
  sh.setColumnWidth(c, 110);
  sh.setColumnWidth(c + 1, 150);
  sh.getRange(2, c, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LEGALITY_JENIS, true).setAllowInvalid(false).build());
  sh.getRange(2, c + 1, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(LEGALITY_STATUS, true).setAllowInvalid(false).build());
}
function readProgressNote(ss, school) {
  var p = progressRow(ss, school, false);
  if (!p.r) return { text: "", updated: "", jenis: "", status: "" };
  var n = Math.min(4, p.sh.getMaxColumns() - noteCol() + 1);
  if (n < 2) return { text: "", updated: "", jenis: "", status: "" };
  var v = p.sh.getRange(p.r, noteCol(), 1, n).getValues()[0];
  return { text: text(v[0]), updated: v[1] instanceof Date ? v[1].toISOString() : "",
           jenis: text(v[2]), status: text(v[3]) };
}
/** body: { cawangan, sekolah, note, old } — old is the note as it was when the page loaded. (PIC; Jenis/Status are admin-only.) */
function saveProgressNote(body) {
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + school);
  var p = progressRow(ss, school, true);
  ensureNoteHeader(p.sh);
  var cell = p.sh.getRange(p.r, noteCol(), 1, 2);
  var now = text(cell.getValues()[0][0]);
  var note = String(body.note == null ? "" : body.note).trim().slice(0, 3000);
  if (now !== text(body.old) && now !== note) throw new Error("Ada orang lain telah mengemas kini progress semasa ini. Muat semula halaman dan cuba lagi.");
  if (now !== note) {
    var at = new Date();
    cell.setValues([[safe(note), at]]);
    if (note) kronologiAdd(ss, school, note, at);
    markSummaryStale();
  }
  return { ok: true, note: readProgressNote(ss, school) };
}

// ---------- Kronologi (admin only) ----------
// Every saved "Progress semasa" is also added, with its date and time, to the "Kronologi" tab of the cawangan
// sheet: ID | Sekolah | Masa | Progress semasa | Dicatat. The admin dashboard lists it and can change Masa
// (e.g. when the update was about an earlier day); Dicatat keeps the real save time.
var KRONOLOGI_TAB = "Kronologi";
var KRONOLOGI_HEAD = ["ID", "Sekolah", "Masa", "Progress semasa", "Dicatat"];
function kronologiSheet(ss, create) {
  var sh = ss.getSheetByName(KRONOLOGI_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(KRONOLOGI_TAB, Math.min(4, ss.getSheets().length));
  sh.getRange(1, 1, 1, KRONOLOGI_HEAD.length).setValues([KRONOLOGI_HEAD])
    .setBackground("#0b47a1").setFontColor("#ffffff").setFontWeight("bold").setFontSize(10);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 90); sh.setColumnWidth(2, 140); sh.setColumnWidth(3, 140); sh.setColumnWidth(4, 420); sh.setColumnWidth(5, 140);
  sh.getRange("C:C").setNumberFormat("d mmm yyyy h:mm");
  sh.getRange("E:E").setNumberFormat("d mmm yyyy h:mm").setFontColor("#666666");
  sh.getRange("D:D").setWrap(true).setVerticalAlignment("top");
  return sh;
}
// Progress semasa is saved automatically a few seconds after typing stops, so one update can arrive as several
// saves ("1. …", then "1. …\n2.", then the finished text). Saves of the same school within KRONOLOGI_MERGE of
// the last one update that entry instead of adding new ones: one entry per update, with the final text.
var KRONOLOGI_MERGE = 30 * 60 * 1000;
function kronologiAdd(ss, school, note, at) {
  var sh = kronologiSheet(ss, true);
  var last = sh.getLastRow();
  if (last >= 2) {
    var from = Math.max(2, last - 49);   // the newest 50 entries are enough to find this school's latest one
    var rows = sh.getRange(from, 1, last - from + 1, KRONOLOGI_HEAD.length).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (text(rows[i][1]) !== school) continue;
      var dicatat = rows[i][4];
      if (dicatat instanceof Date && at - dicatat >= 0 && at - dicatat < KRONOLOGI_MERGE) {
        var r = from + i;
        // Masa follows the latest save unless the admin has set it by hand (then it differs from Dicatat)
        var masaUntouched = rows[i][2] instanceof Date && Math.abs(rows[i][2] - dicatat) < 60000;
        sh.getRange(r, 4, 1, 2).setValues([[safe(note), at]]);
        if (masaUntouched) sh.getRange(r, 3).setValue(at);
        return;
      }
      break;   // only this school's latest entry can be merged into
    }
  }
  sh.appendRow([Utilities.getUuid().slice(0, 8), school, at, safe(note), at]);
}
/**
 * Run once from the editor: merges entries already logged the old way (one school, saves less than
 * KRONOLOGI_MERGE apart) into one entry with the last text, in every cawangan. Logs what it removed.
 */
function kronologiTidy() {
  var map = sheetMap(), removed = 0;
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var sh = kronologiSheet(SpreadsheetApp.openById(map[c]), false);
    if (!sh || sh.getLastRow() < 3) return;
    var n = sh.getLastRow() - 1;
    var rows = sh.getRange(2, 1, n, KRONOLOGI_HEAD.length).getValues();
    var keep = {}, drop = [];   // keep: school → index of its entry being built
    rows.forEach(function (r, i) {
      var s = text(r[1]), d = r[4];
      var k = keep[s];
      if (k != null && d instanceof Date && rows[k][4] instanceof Date && d - rows[k][4] >= 0 && d - rows[k][4] < KRONOLOGI_MERGE) {
        var untouched = rows[k][2] instanceof Date && Math.abs(rows[k][2] - rows[k][4]) < 60000;
        rows[k][3] = r[3]; rows[k][4] = d;
        if (untouched) rows[k][2] = d;
        drop.push(i);
        return;
      }
      keep[s] = i;
    });
    if (!drop.length) return;
    sh.getRange(2, 1, n, KRONOLOGI_HEAD.length).setValues(rows);
    for (var j = drop.length - 1; j >= 0; j--) sh.deleteRow(drop[j] + 2);
    removed += drop.length;
    console.log(c + ": " + drop.length + " entri digabungkan");
  });
  console.log("kronologiTidy: " + removed + " entri digabungkan");
  return removed;
}
/** Admin: every entry of every cawangan (or one), newest Masa first: [{ id, cawangan, sekolah, masa, text, dicatat }] */
function readKronologi(cawangan) {
  var map = sheetMap(), out = [];
  CAWANGAN.forEach(function (c) {
    if (!map[c] || (cawangan && text(cawangan).toUpperCase() !== c)) return;
    var sh = kronologiSheet(SpreadsheetApp.openById(map[c]), false);
    if (!sh || sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, KRONOLOGI_HEAD.length).getValues().forEach(function (r) {
      if (!text(r[0]) || !text(r[1])) return;
      out.push({ id: text(r[0]), cawangan: c, sekolah: text(r[1]),
                 masa: r[2] instanceof Date ? r[2].toISOString() : "", text: text(r[3]),
                 dicatat: r[4] instanceof Date ? r[4].toISOString() : "" });
    });
  });
  out.sort(function (a, b) { return a.masa < b.masa ? 1 : a.masa > b.masa ? -1 : 0; });
  return { entries: out };
}
/** Admin: body { cawangan, id, masa: "yyyy-MM-ddTHH:mm" (local time) } — changes the date and time of one entry. */
function saveKronologiMasa(body) {
  var ss = book(body.cawangan);
  var sh = kronologiSheet(ss, false);
  var m = text(body.masa).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) throw new Error("Tarikh dan masa tidak sah.");
  if (!sh || sh.getLastRow() < 2) throw new Error("Rekod kronologi tidak dijumpai.");
  var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return text(r[0]); });
  var i = ids.indexOf(text(body.id));
  if (i < 0) throw new Error("Rekod kronologi tidak dijumpai. Muat semula halaman.");
  sh.getRange(i + 2, 3).setValue(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  return readKronologi();
}
/** One-off: put each school's current Progress semasa into an empty Kronologi tab, so the list does not start blank. */
function kronologiBackfill() {
  var map = sheetMap();
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var ss = SpreadsheetApp.openById(map[c]);
    var sh = kronologiSheet(ss, false);
    if (sh && sh.getLastRow() >= 2) { Logger.log(c + ": Kronologi sudah ada rekod, dilangkau"); return; }
    var n = 0;
    schoolNames(ss).forEach(function (school) {
      var note = readProgressNote(ss, school);
      if (!note.text) return;
      kronologiAdd(ss, school, note.text, note.updated ? new Date(note.updated) : new Date());
      n++;
    });
    Logger.log(c + ": " + n + " rekod ditambah");
  });
}

/** Admin only. body: { cawangan, sekolah, jenis, status } — does not change the Progress semasa date. */
function saveLegalityStatus(body) {
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + school);
  var jenis = text(body.jenis), status = text(body.status);
  if (jenis && LEGALITY_JENIS.indexOf(jenis) < 0) throw new Error("Jenis Legality tidak sah: " + jenis);
  if (status && LEGALITY_STATUS.indexOf(status) < 0) throw new Error("Status Legality tidak sah: " + status);
  var p = progressRow(ss, school, true);
  ensureNoteHeader(p.sh);
  ensureStatusHeader(p.sh);
  p.sh.getRange(p.r, noteCol() + 2, 1, 2).setValues([[jenis, status]]);
  SpreadsheetApp.flush();
  markSummaryStale();
  return { ok: true, note: readProgressNote(ss, school) };
}

// body: { cawangan, sekolah, values: [bool x6], old: [bool x6] }
function saveProgress(body) {
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + school);
  var p = progressRow(ss, school, true);
  var range = p.sh.getRange(p.r, 2, 1, PROGRESS_ITEMS.length);
  var now = range.getValues()[0].map(function (v) { return v === true; });
  var vals = (body.values || []).map(function (v) { return v === true; });
  var old = (body.old || []).map(function (v) { return v === true; });
  var changed = false;
  var out = now.map(function (cur, i) {
    if (vals[i] === cur) return cur;
    if (old[i] !== cur) throw new Error("Ada orang lain telah mengemas kini progress ini. Muat semula halaman dan cuba lagi.");
    changed = true;
    return vals[i];
  });
  if (changed) {
    range.setValues([out]);
    p.sh.getRange(p.r, PROGRESS_ITEMS.length + 2).setValue(new Date());
    markSummaryStale();
  }
  return { ok: true, values: out };
}

// ---------- Alumni Back to School ----------
// Sheet "Alumni Back to School": one tab per cawangan (TENGAH, PT, UTARA, BORNEO, INDONESIA, MEA).
// Header row has BIL in B and NAMA in C; columns B..K are
// Bil | Nama | Sekolah | Jenis Sekolah | PIC Sekolah | Cawangan (Sekolah) | Negeri | Program | Progress | Reporting.

var ALUMNI_SHEET_ID = "1eeMqCQzTM1Ski-h14bgG42sZZrA4eD67gO9_ARiwyKE";
var ALUMNI_FIRST = 3, ALUMNI_LAST = 11;   // editable columns C..K (Bil in B is numbered automatically)

function alumniSheet(cawangan) {
  var c = text(cawangan).toUpperCase();
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + cawangan);
  var sh = SpreadsheetApp.openById(ALUMNI_SHEET_ID).getSheetByName(c);
  if (!sh) throw new Error("Tab " + c + " tiada dalam sheet Alumni Back to School.");
  return sh;
}

// Header row (NAMA in column C) and the data rows below it (up to the last row with a name or any value).
function alumniLayout(sh) {
  var n = Math.min(sh.getMaxRows(), 1000);
  var c = sh.getRange(1, ALUMNI_FIRST, Math.min(n, 30), 1).getDisplayValues();
  var head = 0;
  for (var i = 0; i < c.length; i++) if (text(c[i][0]).toUpperCase() === "NAMA") { head = i + 1; break; }
  if (!head) throw new Error("Tab " + sh.getName() + " tiada baris tajuk NAMA di lajur C.");
  var vals = sh.getRange(head + 1, ALUMNI_FIRST, n - head, ALUMNI_LAST - ALUMNI_FIRST + 1).getDisplayValues();
  var last = head;
  vals.forEach(function (r, k) { if (r.some(function (v) { return text(v) !== ""; })) last = head + 1 + k; });
  return { head: head, first: head + 1, last: last };
}

// Column kinds from the first data row's validation: checkbox, list (with options) or text.
function alumniColumns(sh, L) {
  var cols = [];
  var heads = sh.getRange(L.head, ALUMNI_FIRST, 1, ALUMNI_LAST - ALUMNI_FIRST + 1).getDisplayValues()[0];
  for (var c = ALUMNI_FIRST; c <= ALUMNI_LAST; c++) {
    var cell = sh.getRange(L.first, c);
    var dv = cell.getDataValidation();
    var kind = "text", options = [];
    if (dv) {
      var t = dv.getCriteriaType();
      if (t === SpreadsheetApp.DataValidationCriteria.CHECKBOX) kind = "check";
      else if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST || t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
        kind = "list"; options = listOptions(cell);
      }
    }
    cols.push({ c: c, label: text(heads[c - ALUMNI_FIRST]).replace(/\s+/g, " "), kind: kind, options: options });
  }
  return cols;
}

function alumniRows(sh, L, cols) {
  if (L.last < L.first) return [];
  var n = L.last - L.first + 1, w = ALUMNI_LAST - ALUMNI_FIRST + 1;
  var raw = sh.getRange(L.first, ALUMNI_FIRST, n, w).getValues();
  var shown = sh.getRange(L.first, ALUMNI_FIRST, n, w).getDisplayValues();
  var out = [];
  for (var i = 0; i < n; i++) {
    out.push({ r: L.first + i, v: cols.map(function (col, j) { return col.kind === "check" ? raw[i][j] === true : text(shown[i][j]); }) });
  }
  return out;
}

function readAlumni(cawangan) {
  var sh = alumniSheet(cawangan);
  var L = alumniLayout(sh);
  var cols = alumniColumns(sh, L);
  return { cawangan: text(cawangan).toUpperCase(), columns: cols, rows: alumniRows(sh, L, cols) };
}

// body: { cawangan, edits: [{ r, c, old, val }], adds: [[...values for C..K]] }
function saveAlumni(body) {
  var sh = alumniSheet(body.cawangan);
  var L = alumniLayout(sh);
  var cols = alumniColumns(sh, L);
  var rows = alumniRows(sh, L, cols);
  var byRow = {};
  rows.forEach(function (row) { byRow[row.r] = row; });
  var writes = [];
  (body.edits || []).forEach(function (ed) {
    var row = byRow[ed.r], j = ed.c - ALUMNI_FIRST;
    if (!row || j < 0 || j >= cols.length) throw new Error("Data sudah berubah. Muat semula halaman.");
    var now = row.v[j];
    if (same(now, ed.val)) return;
    if (!same(now, ed.old)) throw new Error("Ada orang lain telah mengemas kini senarai ini. Muat semula halaman dan cuba lagi.");
    writes.push([ed.r, ed.c, cols[j].kind === "check" ? ed.val === true : safe(ed.val)]);
  });
  writes.forEach(function (w) { sh.getRange(w[0], w[1]).setValue(w[2]); });

  var adds = (body.adds || []).filter(function (vals) { return vals.some(function (v) { return v !== "" && v !== false && v != null; }); });
  if (adds.length) {
    var next = L.last + 1;
    var bil = rows.filter(function (row) { return text(row.v[0]) !== ""; }).length;
    adds.forEach(function (vals) {
      var r = next++;
      if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
      if (r > L.first) {
        sh.getRange(r - 1, 2, 1, ALUMNI_LAST - 1).copyTo(sh.getRange(r, 2, 1, ALUMNI_LAST - 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        sh.getRange(r - 1, 2, 1, ALUMNI_LAST - 1).copyTo(sh.getRange(r, 2, 1, ALUMNI_LAST - 1), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
      }
      sh.getRange(r, 2).setValue(++bil);
      var line = cols.map(function (col, j) {
        var v = vals[j];
        if (col.kind === "check") return v === true;
        return v == null ? "" : safe(v);
      });
      sh.getRange(r, ALUMNI_FIRST, 1, line.length).setValues([line]);
    });
  }
  SpreadsheetApp.flush();
  var L2 = alumniLayout(sh);
  return { ok: true, rows: alumniRows(sh, L2, cols) };
}

// ---------- Admin summary (all cawangan) ----------

/** Everything the admin dashboard needs, for every cawangan. Cached 10 minutes. */
// Admin summary of every cawangan. Reading 15+ school tabs takes a while, so:
//  - each school tab is read once (one getValues, markers found from that same block);
//  - the result is cached for 6 hours and returned at once; after any save it is only marked out of date
//    ("stale": true) and the admin page fetches a fresh copy in the background.
var SUMMARY_KEY = "summary13", SUMMARY_STALE = "summaryStale";   // summary13: FALSE in Tarikh lahir reads as empty; summary12: + 6 Sigma (AI); summary11: + Tarikh lahir (AH); summary10: CRM checklist N..AG (20 ticks); summary9: fasa with BnW split
// The flag holds the time of the last save, so a summary that was already being built before that save does not clear it.
function markSummaryStale() { CacheService.getScriptCache().put(SUMMARY_STALE, String(Date.now()), 21600); }

function summaryMarkers(a) {
  function find(prefix, from) {
    for (var i = (from || 2); i < a.length; i++) if (text(a[i][0]).toLowerCase().indexOf(prefix) === 0) return i + 1;
    return 0;
  }
  var alumni = find("alumni sekolah");
  if (!alumni) return null;
  var program = find("program yang telah", alumni);
  var analisa = find("analisa situasi", program);
  var planning = analisa ? find("planning legality", analisa) : 0;
  var modul = planning ? find("modul program", planning) : 0;
  return { crmEnd: alumni - 1, alumni: alumni, program: program, analisa: analisa, planning: planning, modul: modul };
}
// CacheService keeps at most 100 KB per key: the summary is stored gzipped (base64).
function zipText(s) { return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(s, "application/json")).getBytes()); }
function unzipText(s) {
  if (s.charAt(0) === "{") return s;   // an older, uncompressed copy
  return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(s), "application/x-gzip")).getDataAsString();
}
// A cell as short text for the admin summary (dates as yyyy-mm-dd)
function summaryText(v) { return (v instanceof Date ? iso(v) : text(v)).slice(0, 600); }

function summary(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    var hit = cache.get(SUMMARY_KEY);
    if (hit) {
      var cached = JSON.parse(unzipText(hit));
      cached.stale = !!cache.get(SUMMARY_STALE);
      return cached;
    }
  }
  var startedAt = Date.now();
  var map = sheetMap();
  var out = { items: PROGRESS_ITEMS, fasa: FASA, generated: new Date().toISOString(), cawangan: [] };
  CAWANGAN.forEach(function (c) {
    if (!map[c]) { out.cawangan.push({ id: c, ready: false, schools: [] }); return; }
    var ss = SpreadsheetApp.openById(map[c]);
    var prog = {}, note = {};
    var psh = ss.getSheetByName(PROGRESS_TAB);
    if (psh && psh.getLastRow() >= 2) {
      var N = PROGRESS_ITEMS.length;
      psh.getRange(2, 1, psh.getLastRow() - 1, Math.min(psh.getMaxColumns(), N + 6)).getValues().forEach(function (r) {
        if (!text(r[0])) return;
        prog[text(r[0])] = r.slice(1, N + 1).map(function (v) { return v === true; });
        note[text(r[0])] = { text: text(r[N + 2]), updated: r[N + 3] instanceof Date ? r[N + 3].toISOString() : "",
                             jenis: text(r[N + 4]), status: text(r[N + 5]) };
      });
    }
    var pics = {};
    var pk = picSheet(ss, false);
    if (pk && pk.getLastRow() >= 2) {
      pk.getRange(2, 1, pk.getLastRow() - 1, 3).getValues().forEach(function (r) {
        var u = text(r[2]).replace(/^@+/, "");
        if (!text(r[0]) || !(u || text(r[1]))) return;
        (pics[text(r[0])] = pics[text(r[0])] || []).push({ nama: text(r[1]), username: u });
      });
    }
    var schools = [], crmHead = null, fz = fasaAll(ss);   // crmHead: KPI + checklist column titles (row 2 of the first school tab)
    schoolNames(ss).forEach(function (n) {
      var sh = ss.getSheetByName(n);
      var rows = Math.min(sh.getLastRow(), 400);
      if (rows < 3) return;
      var a = sh.getRange(1, 1, rows, COL.LAST).getValues();   // the only read for this school
      var m = summaryMarkers(a);
      if (!m) return;
      var people = 0, aktif = 0, phase = {}, kategori = {}, checks = 0, crm = [];
      if (!crmHead) crmHead = { kpi: a[1].slice(COL.KPI - 1, COL.KPI_CHECK - 1).map(text), checks: a[1].slice(COL.KPI_CHECK - 1, COL.CHECK_LAST).map(text) };
      a.slice(2, m.crmEnd).forEach(function (r) {
        var named = text(r[3]) !== "";
        if (!named && r[2] !== true) return;
        people++;
        if (r[2] === true) aktif++;
        // One person, compact: [Entiti, Nama, Telefon, PIC CRM, Ada 1/0, Kategori, Phase, Level, Tarikh kelas, Nota, Video, "checklist bits", Permanfaatan, Tarikh lahir, 6 Sigma]
        crm.push([text(r[1]), text(r[3]), text(r[4]), text(r[6]), r[2] === true ? 1 : 0, text(r[7]), text(r[8]), text(r[9]),
                  r[10] instanceof Date ? iso(r[10]) : text(r[10]), summaryText(r[11]).slice(0, 300), text(r[12]),
                  r.slice(COL.KPI_CHECK - 1, COL.CHECK_LAST).map(function (v) { return v === true ? "1" : "0"; }).join(""),
                  summaryText(r[5]).slice(0, 200), r[COL.BIRTH - 1] instanceof Date ? iso(r[COL.BIRTH - 1]) : (typeof r[COL.BIRTH - 1] === "boolean" ? "" : text(r[COL.BIRTH - 1])),
                  isSigmaHead_(a[1]) ? summaryText(r[COL.SIGMA - 1]).slice(0, 300) : ""]);
        var ph = text(r[COL.KPI]);       // I = Phase
        var kt = text(r[COL.KPI - 1]);   // H = Kategori
        if (ph) phase[ph] = (phase[ph] || 0) + 1;
        if (kt) kategori[kt] = (kategori[kt] || 0) + 1;
        for (var c2 = COL.KPI_CHECK - 1; c2 < COL.CHECK_LAST; c2++) if (r[c2] === true) checks++;
      });
      var programs = 0;
      if (m.program && m.analisa) {
        a.slice(m.program + 1, m.analisa - 1).forEach(function (r) { if (text(r[0]) !== "") programs++; });
      }
      // Alumni (B under "Alumni Sekolah"), Analisa Situasi Semasa (A), Planning Legality (A Perkara, B Tarikh)
      var alumniText = m.alumni && a[m.alumni] ? summaryText(a[m.alumni][1]) : "";
      var analisaText = m.analisa && a[m.analisa] ? summaryText(a[m.analisa][0]) : "";
      var planning = [];
      if (m.planning && m.modul) {
        a.slice(m.planning + 1, m.modul - 1).forEach(function (r) {   // rows under the "Perkara | Tarikh" header
          var perkara = summaryText(r[0]), tarikh = summaryText(r[1]);
          if (perkara || tarikh) planning.push({ perkara: perkara, tarikh: tarikh });
        });
      }
      // "Tiada", "-", "belum ada" written in the alumni box means no alumni
      var alumniAda = !!alumniText && !/^(tiada|tak ?ada|takde|belum ada|-+|—|nil|none|n\/?a)\.?$/i.test(alumniText.trim());
      schools.push({
        alumni: alumniText, alumniAda: alumniAda, analisa: analisaText, planning: planning,
        name: n, people: people, aktif: aktif, phase: phase, kategori: kategori, checks: checks,
        programs: programs, progress: prog[n] || PROGRESS_ITEMS.map(function () { return false; }),
        note: note[n] || { text: "", updated: "" }, pic: pics[n] || [], crm: crm, fasa: fz[n] || noFasa()
      });
    });
    out.cawangan.push({ id: c, ready: true, url: ss.getUrl(), schools: schools, crmHead: crmHead });
  });
  try {
    cache.put(SUMMARY_KEY, zipText(JSON.stringify(out)), 21600);
    var savedAt = +(cache.get(SUMMARY_STALE) || 0);
    if (savedAt < startedAt) cache.remove(SUMMARY_STALE);   // a save during the build keeps it marked out of date
  } catch (e) {}
  out.stale = false;
  return out;
}

// ---------- Images (Planning) ----------

// Pictures are kept in Google Drive: folder "Yosh Legality – Gambar" / cawangan / sekolah.
// Each cawangan sheet has a "Gambar" tab listing them: Sekolah | Bahagian | Nama fail | File ID | Pautan | Dimuat naik.
// Files are shared "anyone with the link can view" so the portal can show them.
var IMAGE_TAB = "Gambar";
var IMAGE_ROOT = "Yosh Legality – Gambar";
var IMAGE_SECTIONS = ["planning"];
var IMAGE_MAX_BYTES = 8 * 1024 * 1024;

function imageSheet(ss, create) {
  var sh = ss.getSheetByName(IMAGE_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(IMAGE_TAB);
  var head = ["Sekolah", "Bahagian", "Nama fail", "File ID", "Pautan", "Dimuat naik"];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300");
  sh.setFrozenRows(1);
  sh.setColumnWidths(1, 3, 180);
  sh.setColumnWidth(5, 320);
  return sh;
}

function imageView(id) {
  return {
    thumb: "https://drive.google.com/thumbnail?id=" + id + "&sz=w800",
    full: "https://drive.google.com/thumbnail?id=" + id + "&sz=w2000",
    url: "https://drive.google.com/file/d/" + id + "/view"
  };
}

function listImages(ss, school) {
  var sh = imageSheet(ss, false);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues()
    .filter(function (r) { return text(r[0]) === school && text(r[3]); })
    .map(function (r) {
      var v = imageView(text(r[3]));
      return { id: text(r[3]), section: text(r[1]), name: text(r[2]), thumb: v.thumb, full: v.full, url: v.url,
               date: r[5] instanceof Date ? iso(r[5]) : text(r[5]) };
    });
}

function childFolder(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function imageFolder(cawangan, school) {
  var props = PropertiesService.getScriptProperties();
  var root = null, id = props.getProperty("GAMBAR_FOLDER");
  if (id) { try { root = DriveApp.getFolderById(id); if (root.isTrashed()) root = null; } catch (e) { root = null; } }
  if (!root) {
    root = DriveApp.createFolder(IMAGE_ROOT);
    props.setProperty("GAMBAR_FOLDER", root.getId());
  }
  return childFolder(childFolder(root, cawangan), school);
}

/** body: { cawangan, sekolah, section, name, mime, data (base64) } */
function uploadImage(body) {
  var section = text(body.section);
  if (IMAGE_SECTIONS.indexOf(section) < 0) throw new Error("Gambar tidak boleh dimuat naik untuk bahagian ini.");
  var mime = text(body.mime);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error("Hanya gambar JPG, PNG, WEBP atau GIF.");
  var bytes = Utilities.base64Decode(String(body.data || ""));
  if (!bytes.length) throw new Error("Gambar kosong.");
  if (bytes.length > IMAGE_MAX_BYTES) throw new Error("Gambar terlalu besar (had 8 MB).");
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + body.sekolah);
  var cawangan = text(body.cawangan).toUpperCase();
  var name = (text(body.name) || "gambar").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  var file = imageFolder(cawangan, school).createFile(Utilities.newBlob(bytes, mime, name));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  var v = imageView(file.getId());
  imageSheet(ss, true).appendRow([school, section, name, file.getId(), v.url, new Date()]);
  return { ok: true, images: listImages(ss, school) };
}

/** body: { cawangan, sekolah, id }. The file goes to Drive's bin, so it can still be restored. */
function deleteImage(body) {
  var ss = book(body.cawangan);
  var school = text(body.sekolah), id = text(body.id);
  var sh = imageSheet(ss, false);
  if (sh && sh.getLastRow() > 1) {
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    for (var i = vals.length - 1; i >= 0; i--) {
      if (text(vals[i][0]) === school && text(vals[i][3]) === id) {
        sh.deleteRow(i + 2);
        try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {}
      }
    }
  }
  return { ok: true, images: listImages(ss, school) };
}

/** Run once from the editor after adding the image feature, to allow Drive access. */
function setupGambar() {
  var f = imageFolder("TENGAH", "_ujian");
  Logger.log("Folder gambar sedia: " + f.getUrl());
  f.setTrashed(true);
}

// ---------- Program Sekolah (program.html) ----------

// Every programme sent from the Program page is kept in its own Google Sheet ("Program Sekolah – Yosh Junior"),
// separate from the cawangan Checklist Legality sheets. The sheet is made on the first save and its id kept
// in Script Properties (PROGRAM_SHEET). One row per programme; sending again with the same ID updates that row.
var PROGRAM_TITLE = "Program Sekolah – Yosh Junior";
var PROGRAM_TAB = "Program";
var PROGRAM_HEAD = ["ID", "Dihantar", "Cawangan", "Sekolah", "Negeri", "Nama program", "Jenis", "Tarikh mula", "Tarikh tamat",
  "Masa", "Guru bertugas", "Bil. guru", "Pelajar", "Jumlah pelajar", "Manpower", "Manpower tambahan",
  "Sheet program", "Main PIC", "PIC Legality", "PIC Virality", "Telegram"];
// Program page names → cawangan codes used everywhere else.
var PROGRAM_CAWANGAN = { "Tengah": "TENGAH", "Utara": "UTARA", "Pantai Timur": "PT", "Borneo": "BORNEO", "Indonesia": "INDONESIA", "MEA": "MEA" };

function programSheet() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("PROGRAM_SHEET"), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(PROGRAM_TITLE);
    props.setProperty("PROGRAM_SHEET", ss.getId());
    ss.getSheets()[0].setName(PROGRAM_TAB);
  }
  var sh = ss.getSheetByName(PROGRAM_TAB) || ss.insertSheet(PROGRAM_TAB);
  // Columns changed while the sheet is still empty: start it again with the new heading.
  if (sh.getLastRow() === 1 && sh.getRange(1, 1, 1, PROGRAM_HEAD.length).getValues()[0].join("|") !== PROGRAM_HEAD.join("|")) {
    sh.clear(); sh.showColumns(1, sh.getMaxColumns());
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, PROGRAM_HEAD.length).setValues([PROGRAM_HEAD])
      .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setVerticalAlignment("middle");
    sh.setFrozenRows(1);
    sh.setRowHeight(1, 32);
    sh.hideColumns(1);
    sh.setColumnWidths(2, PROGRAM_HEAD.length - 1, 140);
    sh.setColumnWidth(4, 220); sh.setColumnWidth(6, 240); sh.setColumnWidth(11, 260);
    sh.getRange("B:B").setNumberFormat("d/m/yyyy h:mm");
    sh.getRange("H:I").setNumberFormat("d/m/yyyy");
  }
  return sh;
}

function ymd(v) {
  var m = text(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : "";
}
function at(v) { var h = text(v).replace(/^@+/, ""); return h ? "@" + h : ""; }
// "@ali (Alumni · Kader Tengah)"
function withAlumni(handle, status, kader) {
  if (!handle) return "";
  var bits = [text(status), text(kader) ? "Kader " + text(kader) : ""].filter(String);
  return handle + (bits.length ? " (" + bits.join(" · ") + ")" : "");
}

/** body: { id, program: {...the Program form...}, telegram: "Berjaya" | "Gagal: ..." | "Ujian" } */
function saveProgram(body) {
  var d = body.program || {};
  var id = text(body.id).slice(0, 60);
  if (!/^[A-Za-z0-9_-]{8,60}$/.test(id)) throw new Error("ID program tidak sah.");
  if (!PROGRAM_CAWANGAN[text(d.cawangan)]) throw new Error("Cawangan tidak dikenali: " + d.cawangan);
  if (!text(d.sekolah) || !text(d.namaProgram)) throw new Error("Nama sekolah dan nama program perlu diisi.");
  var guru = (Array.isArray(d.guru) ? d.guru : []).slice(0, 20).filter(function (g) { return g && text(g.nama); });
  var pelajar = (Array.isArray(d.pelajar) ? d.pelajar : []).slice(0, 5);
  var bil = d.pelajarBilangan || {};
  var jumlah = pelajar.reduce(function (t, k) { return t + (parseInt(bil[k], 10) || 0); }, 0);
  var row = [
    id, new Date(), PROGRAM_CAWANGAN[text(d.cawangan)], safe(d.sekolah), safe(text(d.negeri).slice(0, 60)), safe(d.namaProgram), safe(d.jenis),
    ymd(d.tarikhMula), ymd(d.tarikhTamat),
    text(d.masaMula) && text(d.masaTamat) ? "'" + text(d.masaMula) + " – " + text(d.masaTamat) : "",
    safe(guru.map(function (g, i) { return (i + 1) + ". " + text(g.nama) + (text(g.jawatan) ? " (" + text(g.jawatan) + ")" : ""); }).join("\n")),
    guru.length,
    safe(pelajar.map(function (k) { return "Tingkatan " + text(k).replace(/^T/, "") + ": " + (parseInt(bil[k], 10) || 0); }).join("\n")),
    jumlah,
    parseInt(d.manpower, 10) || 0,
    d.tambahan === "Ya" ? (parseInt(d.tambahanJumlah, 10) || 0) : 0,
    safe(d.sheet),
    safe(withAlumni(at(d.mainPic), d.mainPicAlumni, d.mainPicKader)),
    safe(withAlumni(at(d.legality), d.legalityAlumni, d.legalityKader)),
    safe(withAlumni(at(d.virality), d.viralityAlumni, d.viralityKader)),
    safe(text(body.telegram).slice(0, 300))
  ];
  var sh = programSheet();
  var r = 0;
  if (sh.getLastRow() > 1) {
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) if (text(ids[i][0]) === id) { r = i + 2; break; }
  }
  if (r) {
    row[1] = sh.getRange(r, 2).getValue() || row[1];   // keep the first send time
    sh.getRange(r, 1, 1, row.length).setValues([row]);
  } else {
    sh.appendRow(row);
    r = sh.getLastRow();
  }
  sh.getRange(r, 1, 1, row.length).setVerticalAlignment("top").setWrap(true);
  startReporting(sh, r, row[2], body.telegram, row);   // reporting reminders (Tengah, new programmes)
  CacheService.getScriptCache().removeAll(["programs", UPCOMING_KEY]);
  return { ok: true, id: id };
}

function iso2(v) { return v instanceof Date ? iso(v) : text(v); }

/**
 * Portal Utama "Program akan datang": programmes still to come or running today, soonest first (at most 300;
 * Utama shows 3, "Lihat semua" lists them all with a Hari ini / Minggu / Bulan / Tahun filter).
 * Only what is public: name, type, school, negeri, cawangan, dates and time (no PIC, teachers or students).
 * Cached 5 minutes (cleared when a programme is saved or deleted).
 */
var UPCOMING_KEY = "upcoming";
function upcomingPrograms() {
  var cache = CacheService.getScriptCache();
  var today = iso(new Date());
  var hit = cache.get(UPCOMING_KEY);
  if (hit) { try { var o = JSON.parse(hit); if (o.today === today) return o; } catch (e) {} }
  var sh = programSheet(), list = [];
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues().forEach(function (r) {
      var mula = iso2(r[7]), tamat = iso2(r[8]) || mula;
      if (!text(r[5]) || !/^\d{4}-\d{2}-\d{2}$/.test(mula) || tamat < today) return;
      list.push({ nama: text(r[5]), jenis: text(r[6]), sekolah: text(r[3]), negeri: text(r[4]), cawangan: text(r[2]),
                  mula: mula, tamat: tamat, masa: text(r[9]) });
    });
  }
  list.sort(function (a, b) { return a.mula < b.mula ? -1 : a.mula > b.mula ? 1 : 0; });
  var out = { today: today, programs: list.slice(0, 300), total: list.length };
  try { cache.put(UPCOMING_KEY, JSON.stringify(out), 300); } catch (e) {}
  return out;
}

/** Admin: every programme, newest first. */
function listPrograms() {
  var sh = programSheet();
  var out = [];
  var width = Math.min(sh.getMaxColumns(), PROGRAM_HEAD.length + REPORT_HEAD.length);
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().forEach(function (r) {
      if (!text(r[0]) && !text(r[3])) return;
      out.push({
        id: text(r[0]), dihantar: r[1] instanceof Date ? r[1].toISOString() : text(r[1]),
        cawangan: text(r[2]), sekolah: text(r[3]), negeri: text(r[4]), nama: text(r[5]), jenis: text(r[6]),
        mula: iso2(r[7]), tamat: iso2(r[8]), masa: text(r[9]),
        guru: text(r[10]), bilGuru: Number(r[11]) || 0, pelajar: text(r[12]), jumlahPelajar: Number(r[13]) || 0,
        manpower: Number(r[14]) || 0, tambahan: Number(r[15]) || 0, sheet: text(r[16]),
        mainPic: text(r[17]), legality: text(r[18]), virality: text(r[19]), telegram: text(r[20]),
        reporting: { status: text(r[21]), link: text(r[22]), updated: r[23] instanceof Date ? r[23].toISOString() : "",
                     next: r[24] instanceof Date ? r[24].toISOString() : "", komen: text(r[25]) },
        video: text(r[26])
      });
    });
  }
  out.sort(function (a, b) { return a.dihantar < b.dihantar ? 1 : a.dihantar > b.dihantar ? -1 : 0; });
  return { programs: out, sheetUrl: sh.getParent().getUrl(), generated: new Date().toISOString() };
}

/**
 * Admin: removes one programme row from the Program sheet (the trash button on the admin dashboard).
 * body: { id } — or, for an old row without an ID, { dihantar (ISO), sekolah, nama }. Its reporting stops with it.
 */
function deleteProgram(body) {
  var sh = programSheet();
  if (sh.getLastRow() < 2) throw new Error("Program tidak dijumpai.");
  var id = text(body.id);
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var hit = id ? text(r[0]) === id
                 : !text(r[0]) && text(r[3]) === text(body.sekolah) && text(r[5]) === text(body.nama) &&
                   (r[1] instanceof Date ? r[1].toISOString() : text(r[1])) === text(body.dihantar);
    if (!hit) continue;
    sh.deleteRow(i + 2);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(REPORT_NEXT);
    CacheService.getScriptCache().removeAll(["programs", UPCOMING_KEY]);
    return { ok: true, removed: { id: text(r[0]), sekolah: text(r[3]), nama: text(r[5]) } };
  }
  throw new Error("Program tidak dijumpai (mungkin sudah dipadam). Muat semula halaman.");
}

/** Admin: sets (or clears, url "") the "Video program" link of one programme. body: { id, url } */
function saveProgramVideo(body) {
  var url = text(body.url).slice(0, 500);
  if (url && !/^https?:\/\/\S+$/i.test(url)) throw new Error("Link video mesti bermula dengan https://");
  var sh = programSheet();
  ensureReportHeader(sh);
  var id = text(body.id);
  if (!id || sh.getLastRow() < 2) throw new Error("Program tidak dijumpai.");
  var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (text(ids[i][0]) !== id) continue;
    sh.getRange(i + 2, REPORT_COL + REPORT_HEAD.indexOf("Video program")).setValue(url);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove("programs");
    return { ok: true, id: id, video: url };
  }
  throw new Error("Program tidak dijumpai (mungkin sudah dipadam). Muat semula halaman.");
}

// ---------- PIC Legality ----------

// The Legality PIC(s) of each school, in a "PIC Legality" tab of the cawangan sheet:
// Sekolah | Nama PIC | Username Telegram | Dikemas kini. A school can have more than one PIC.
var PIC_TAB = "PIC Legality";

function picSheet(ss, create) {
  var sh = ss.getSheetByName(PIC_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(PIC_TAB);
  var head = ["Sekolah", "Nama PIC", "Username Telegram", "Dikemas kini"];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300");
  sh.setFrozenRows(1);
  sh.setColumnWidths(1, 3, 200);
  sh.setColumnWidth(4, 150);
  sh.getRange("D:D").setNumberFormat("d/m/yyyy h:mm");
  return sh;
}

function readPic(ss, school) {
  var sh = picSheet(ss, false);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .filter(function (r) { return text(r[0]) === school && (text(r[1]) || text(r[2])); })
    .map(function (r) { return { nama: text(r[1]), username: text(r[2]).replace(/^@+/, "") }; });
}

/** Since 2026-12-02 the PIC Legality of a school (now called PR Officer) is set only through members' Profil
 *  (Sekolah yang diamanahkan → PR Officer, see syncPr_), so the portal's own PIC editor is refused. */
function savePic(body) {
  throw new Error("PR Officer kini diurus melalui Profil ahli: Profil → Sekolah yang diamanahkan → Tugas PR Officer.");
}
/** Replaces a school's rows in the PIC Legality tab with pics: [{ nama, username }]. */
function writePics_(ss, school, picsIn) {
  var pics = (Array.isArray(picsIn) ? picsIn : []).slice(0, 10).map(function (p) {
    return { nama: text(p && p.nama).slice(0, 100), username: text(p && p.username).replace(/^@+/, "").replace(/\s+/g, "").slice(0, 40) };
  }).filter(function (p) { return p.nama || p.username; });
  pics.forEach(function (p) {
    if (p.username && !/^[A-Za-z0-9_]{3,40}$/.test(p.username)) p.username = "";   // a bad one is left out, not fatal
  });
  var sh = picSheet(ss, true);
  if (sh.getLastRow() > 1) {
    var names = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = names.length - 1; i >= 0; i--) if (text(names[i][0]) === school) sh.deleteRow(i + 2);
  }
  var now = new Date();
  if (pics.length) {
    sh.getRange(sh.getLastRow() + 1, 1, pics.length, 4).setValues(pics.map(function (p) {
      return [school, safe(p.nama), p.username ? "@" + p.username : "", now];
    }));
  }
  SpreadsheetApp.flush();
  return readPic(ss, school);
}

// ---------- Bot semakan Legality (Legality Tds Tengah) ----------

// Checks each school of a cawangan for sections still empty in the Checklist Legality sheet and posts one
// message to the TDS group, tagging each school's PIC Legality (from the "PIC Legality" tab).
// For now it checks Planning Legality and Peluang Lain Tahun Depan; add keys to BOT_CHECKS for more.
//
// Script Properties (Project Settings → Script properties):
//   LEGALITY_BOT_TENGAH   token of the "Legality Tds Tengah" bot (from @BotFather)
//   LEGALITY_BOT_CHAT    chat id of the group, e.g. -1001234567890   (t.me/c/1234567890/… → -1001234567890)
//   LEGALITY_BOT_THREAD  optional topic id inside that group           (t.me/c/1234567890/25 → 25)
var BOT_CAWANGAN = "TENGAH";
var BOT_CHECKS = [
  { key: "planning", label: "Planning Legality" },
  { key: "peluang", label: "Peluang Lain Tahun Depan" }
];
var PORTAL_URL = "https://tdslkd.netlify.app/legality/database";

// "*Tulis Timeline disini" and similar template hints do not count as filled in.
function isPlaceholder(v) { return /^\*?\s*(tulis|isi)\b/i.test(text(v)); }
function filledText(v) { return text(v) !== "" && v !== false && !isPlaceholder(v); }

function sectionFilled(sh, key, m, ss, school) {
  var rows = readSection(sh, key, m).rows;
  // Planning: at least one Perkara written. Peluang: the "Peluang" column itself must be written. Permanfaatan alone often only holds the template
  // example ("- Singgah Kopi, Printago, Wakaf Quran"), so it does not count.
  return rows.some(function (row) { return filledText(row.v[0]); });
}

/** What each school still has to fill in: [{ sekolah, pics: [{nama, username}], missing: [labels] }] */
function legalityGaps(cawangan) {
  var ss = book(cawangan);
  return schoolNames(ss).map(function (school) {
    var sh = ss.getSheetByName(school);
    var m = markers(sh);
    var missing = BOT_CHECKS.filter(function (c) { return !sectionFilled(sh, c.key, m, ss, school); })
      .map(function (c) { return c.label; });
    return { sekolah: school, pics: readPic(ss, school), missing: missing };
  }).filter(function (s) { return s.missing.length; });
}

function gapsMessage(cawangan, gaps) {
  var c = text(cawangan).toUpperCase();
  if (!gaps.length) return "";
  var lines = [
    "📋 SEMAKAN DATABASE LEGALITY · CAWANGAN " + c,
    "",
    "Bahagian berikut masih kosong. Mohon PIC Legality kemas kini 🙏",
    ""
  ];
  gaps.forEach(function (g) {
    var who = g.pics.filter(function (p) { return p.username; }).map(function (p) { return "@" + p.username; });
    lines.push("🏫 " + g.sekolah + " — " + (who.length ? who.join(" ") : "(PIC belum ditetapkan)"));
    g.missing.forEach(function (label) { lines.push("     ✕ " + label); });
    lines.push("");
  });
  lines.push("Kemas kini di: " + PORTAL_URL + "#/" + encodeURIComponent(c));
  return lines.join("\n");
}

function botConfig() {
  var p = PropertiesService.getScriptProperties();
  return { token: p.getProperty("LEGALITY_BOT_TENGAH"), chat: p.getProperty("LEGALITY_BOT_CHAT"), thread: p.getProperty("LEGALITY_BOT_THREAD") };
}

// Telegram allows 4096 characters per message; long lists are split between schools.
function splitMessage(msg) {
  var parts = [], cur = "";
  msg.split("\n\n").forEach(function (block) {
    var next = cur ? cur + "\n\n" + block : block;
    if (next.length > 3800 && cur) { parts.push(cur); cur = block; } else cur = next;
  });
  if (cur) parts.push(cur);
  return parts;
}

function sendBotMessage(textMsg) {
  var cfg = botConfig();
  if (!cfg.token || !cfg.chat) throw new Error("Bot belum disediakan: isi LEGALITY_BOT_TENGAH dan LEGALITY_BOT_CHAT dalam Script Properties.");
  splitMessage(textMsg).forEach(function (part) {
    var payload = { chat_id: cfg.chat, text: part, link_preview_options: { is_disabled: true } };
    if (cfg.thread) payload.message_thread_id = Number(cfg.thread);
    var res = UrlFetchApp.fetch("https://api.telegram.org/bot" + cfg.token + "/sendMessage", {
      method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    var body = JSON.parse(res.getContentText() || "{}");
    if (!body.ok) throw new Error("Telegram: " + (body.description || res.getResponseCode()));
  });
}

/** Admin preview (no message sent): { cawangan, gaps, text, ready } */
function legalityReminder(cawangan) {
  var c = text(cawangan || BOT_CAWANGAN).toUpperCase();
  var gaps = legalityGaps(c);
  var cfg = botConfig();
  return { cawangan: c, checks: BOT_CHECKS.map(function (x) { return x.label; }), gaps: gaps,
           text: gapsMessage(c, gaps), ready: !!(cfg.token && cfg.chat) };
}

/** Admin: send the reminder now. */
function sendLegalityReminder(body) {
  var r = legalityReminder(body.cawangan);
  if (!r.text) return { ok: true, sent: false, reason: "Semua sekolah sudah lengkap." };
  sendBotMessage(r.text);
  return { ok: true, sent: true, schools: r.gaps.length };
}

/** For a time-driven trigger (Triggers → Add trigger → semakLegalityTengah). Sends only when something is empty. */
function semakLegalityTengah() {
  var r = legalityReminder(BOT_CAWANGAN);
  if (r.text) sendBotMessage(r.text);
  Logger.log(r.text || "Semua sekolah " + BOT_CAWANGAN + " sudah lengkap.");
}

/** Run once from the editor after setting the token: checks the bot can reach the group (sends nothing). */
function semakBotLegality() {
  var cfg = botConfig();
  if (!cfg.token) throw new Error("LEGALITY_BOT_TENGAH belum diisi dalam Script Properties.");
  var me = JSON.parse(UrlFetchApp.fetch("https://api.telegram.org/bot" + cfg.token + "/getMe", { muteHttpExceptions: true }).getContentText());
  Logger.log("Bot: " + (me.ok ? "@" + me.result.username : me.description));
  if (cfg.chat) {
    var chat = JSON.parse(UrlFetchApp.fetch("https://api.telegram.org/bot" + cfg.token + "/getChat?chat_id=" + encodeURIComponent(cfg.chat), { muteHttpExceptions: true }).getContentText());
    Logger.log("Group: " + (chat.ok ? chat.result.title : chat.description));
  }
}

// ---------- MOM Tengah (/tengah) ----------

// Minutes of meeting for cawangan Tengah, kept in a "MOM" tab of the TENGAH sheet. The /tengah page saves one
// item at a time (saveMomItem / deleteMomItem). Telegram (bot "SU Tengah", token SU_BOT_TENGAH in Netlify, never here):
//  - right after a save the page calls the Netlify function mom-hantar, which posts each new item to its
//    unit's topic, plus one list of the new items to "MOM Keseluruhan";
//  - the Apps Script trigger momReminderTick (every minute) asks the same function to post the reminders.
// Both take their messages from momClaim(), which marks them as sent in the "Telegram" column so nothing is
// posted twice; momRelease() puts back the ones Telegram refused, so they are tried again a minute later.
var MOM_TAB = "MOM";
var MOM_HEAD = ["Bil", "ID", "Tarikh MOM", "Tindakan", "Tarikh Due", "Masa Due", "Unit", "PIC", "Reminder", "Telegram", "Dikemas kini"];
var MOM_COLS = MOM_HEAD.length;
var MOM_TZ = "Asia/Kuala_Lumpur";
// Topics of the SU Tengah group (t.me/c/1790355836/<topic>)
var MOM_UNITS = [
  { id: "murobbi",   label: "Unit Murobbi",   thread: 16599 },
  { id: "mutarobbi", label: "Unit Mutarobbi", thread: 16597 },
  { id: "legality",  label: "Unit Legality",  thread: 16598 },
  { id: "virality",  label: "Unit Virality",  thread: 18527 },
  { id: "tls",       label: "Unit TLS",       thread: 16596 }
];
var MOM_THREAD_ALL = 16601;   // "MOM Keseluruhan"
var MOM_PICS = ["@nrhazirahrosli", "@Aznie_Sazreen", "@akmalasyraaaaf", "@muzamilmimilzamil", "@aaliyasyakirah",
                "@IzzahAnnuar", "@Saummi", "@adibahnahran", "@nadirahaisyah", "@hakimiesaharo", "@najmannoordin"];
// Reminder = number + time unit: "15m" (15 minit), "2h", "3d", "1w", "1b" (1 bulan = 30 hari). Several per item.
var MOM_REM_UNITS = [
  { id: "m", label: "minit",  min: 1,     max: 60 },
  { id: "h", label: "jam",    min: 60,    max: 24 },
  { id: "d", label: "hari",   min: 1440,  max: 365 },
  { id: "w", label: "minggu", min: 10080, max: 52 },
  { id: "b", label: "bulan",  min: 43200, max: 12 }
];
var MOM_REM_MAX = 10;   // reminders per item
var MOM_LATE_GRACE = 10;   // minutes after the due time a missed reminder may still go out

function momUnit(id) { for (var i = 0; i < MOM_UNITS.length; i++) if (MOM_UNITS[i].id === id || MOM_UNITS[i].label === id) return MOM_UNITS[i]; return null; }
// "15m" or "15 minit sebelum" -> { id: "15m", label: "15 minit sebelum", min: 15 }; null when not a valid reminder.
function momRem(x) {
  var m = text(x).toLowerCase().match(/^(\d{1,3})\s*([a-z]+)/);
  if (!m) return null;
  var n = +m[1];
  for (var i = 0; i < MOM_REM_UNITS.length; i++) {
    var u = MOM_REM_UNITS[i];
    if ((m[2] === u.id || m[2] === u.label) && n >= 1 && n <= u.max) return { id: n + u.id, label: n + " " + u.label + " sebelum", min: n * u.min };
  }
  return null;
}
// Valid reminder ids, without repeats, nearest to the due time first.
function momRemIds(list) {
  var out = [];
  list.forEach(function (x) { var r = momRem(x); if (r && out.indexOf(r.id) < 0) out.push(r.id); });
  return out.sort(function (a, b) { return momRem(a).min - momRem(b).min; }).slice(0, MOM_REM_MAX);
}
function momList(v) { return text(v).split(/\s*,\s*/).filter(function (x) { return x; }); }
function momUniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
function momTime(v) {
  var m = text(v).match(/^(\d{1,2}):(\d{2})/);
  return m && +m[1] < 24 && +m[2] < 60 ? ("0" + +m[1]).slice(-2) + ":" + m[2] : "";
}
function momYmd(v) { return /^\d{4}-\d{2}-\d{2}$/.test(text(v)) ? text(v) : ""; }

function momSheet(create) {
  var ss = book("TENGAH");
  var sh = ss.getSheetByName(MOM_TAB);
  if (!sh) {
    if (!create) return null;
    sh = ss.insertSheet(MOM_TAB);
  }
  if (text(sh.getRange(1, 2).getValue()) !== "ID") momLayout(sh);
  return sh;
}

// Sets up the columns; rows from the first layout (Bil | Tindakan | Due | PIC | Dikemas kini) are carried over.
function momLayout(sh) {
  var old = [];
  if (sh.getLastRow() > 1 && text(sh.getRange(1, 2).getValue()) === "Tindakan") {
    old = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().filter(function (r) { return text(r[1]); });
  }
  sh.clear();
  sh.getRange(1, 1, 1, MOM_COLS).setValues([MOM_HEAD])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setVerticalAlignment("middle");
  sh.setFrozenRows(1);
  [45, 90, 100, 380, 100, 80, 120, 220, 200, 110, 130].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange("D:D").setWrap(true);
  sh.getRange("C:C").setNumberFormat("d/m/yyyy");
  sh.getRange("E:E").setNumberFormat("d/m/yyyy");
  sh.getRange("F:F").setNumberFormat("@");
  sh.getRange("B:B").setFontColor("#999999");
  sh.getRange("J:J").setFontColor("#999999");
  sh.getRange("K:K").setNumberFormat("d/m/yyyy h:mm").setFontColor("#999999");
  if (old.length) {
    sh.getRange(2, 1, old.length, MOM_COLS).setValues(old.map(function (r, i) {
      return [i + 1, momNewId(), "", r[1], r[2], "", "", text(r[3]), "", "", r[4]];
    }));
  }
}

function momNewId() { return Utilities.getUuid().replace(/-/g, "").slice(0, 10); }

function momRow(r) {
  var unit = momUnit(text(r[6]));
  return {
    id: text(r[1]),
    tarikh: r[2] instanceof Date ? iso(r[2]) : momYmd(r[2]),
    tindakan: text(r[3]),
    due: r[4] instanceof Date ? iso(r[4]) : momYmd(r[4]),
    masa: momTime(r[5]),
    unit: unit ? unit.id : "",
    pic: momList(r[7]),
    reminder: momRemIds(momList(r[8])),
    sent: momList(r[9])
  };
}

function momRows(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MOM_COLS).getValues();
}

function readMom() {
  var items = [], updated = "";
  momRows(momSheet(false)).forEach(function (r) {
    if (!text(r[1]) || !text(r[3])) return;
    items.push(momRow(r));
    if (r[10] instanceof Date && r[10].toISOString() > updated) updated = r[10].toISOString();
  });
  return {
    items: items, updated: updated, pics: MOM_PICS,
    units: MOM_UNITS.map(function (u) { return { id: u.id, label: u.label }; }),
    remUnits: MOM_REM_UNITS.map(function (u) { return { id: u.id, label: u.label, max: u.max }; })
  };
}

// What the page edits (the "Telegram" column is left out: the bot changes it on its own).
function momKey(items) {
  return JSON.stringify((items || []).map(function (it) {
    return [text(it.id), text(it.tarikh), text(it.tindakan), text(it.due), text(it.masa), text(it.unit),
            (it.pic || []).join(","), (it.reminder || []).join(",")];
  }));
}

// One item as sent by the page, cleaned up.
function momClean(it) {
  it = it || {};
  var unit = momUnit(text(it.unit));
  return {
    id: text(it.id), tarikh: momYmd(it.tarikh), tindakan: text(it.tindakan).slice(0, 2000),
    due: momYmd(it.due), masa: momTime(it.masa), unit: unit ? unit.id : "",
    pic: momUniq((Array.isArray(it.pic) ? it.pic : []).map(at).filter(function (p) { return /^@\w{3,32}$/.test(p); })).slice(0, 20),
    reminder: momRemIds(Array.isArray(it.reminder) ? it.reminder : [])
  };
}

function momCells(it, bil, sent, now) {
  var unit = momUnit(it.unit);
  return [bil, it.id, ymd(it.tarikh), safe(it.tindakan), ymd(it.due), it.masa, unit ? unit.label : "",
          it.pic.join(", "), it.reminder.map(function (x) { return momRem(x).label; }).join(", "), sent.join(", "), now];
}

function momFind(sh, id) {
  var rows = momRows(sh);
  for (var i = 0; i < rows.length; i++) if (id && text(rows[i][1]) === id) return { row: i + 2, r: rows[i] };
  return null;
}

var MOM_CONFLICT = "Ada orang lain telah mengemas kini item MOM ini. Muat semula halaman dan cuba lagi.";

/**
 * Saves ONE item (the "Simpan MOM" button of that item). body: { item, old: <item as loaded, or null if new> }.
 * A new item is added at the end and is announced on Telegram once (mom-hantar, called by the page).
 * An edited item is never announced again: only its reminders go out; changing Tarikh/Masa Due restarts them.
 */
function saveMomItem(body) {
  var it = momClean(body.item);
  if (!it.tindakan) throw new Error("Tindakan perlu diisi.");
  if (it.masa && !it.due) throw new Error("Isi Tarikh Due untuk Masa Due itu.");
  if (it.reminder.length && !(it.due && it.masa)) throw new Error("Reminder perlu Tarikh Due dan Masa Due.");
  var sh = momSheet(true);
  var now = new Date(), found = it.id ? momFind(sh, it.id) : null, row, bil, sent;
  if (it.id && !found) throw new Error("Item ini telah dipadam oleh orang lain. Muat semula halaman.");
  if (found) {
    var prev = momRow(found.r);
    if (momKey([prev]) !== momKey([momClean(body.old)])) throw new Error(MOM_CONFLICT);
    sent = prev.sent.slice();
    if (prev.due !== it.due || prev.masa !== it.masa) sent = sent.filter(function (x) { return !momRem(x); });   // new due: reminders start over
    row = found.row; bil = found.r[0];
  } else {
    it.id = momNewId(); sent = [];
    row = Math.max(sh.getLastRow(), 1) + 1; bil = row - 1;
  }
  sh.getRange(row, 6).setNumberFormat("@");
  sh.getRange(row, 1, 1, MOM_COLS).setValues([momCells(it, bil, sent, now)]).setVerticalAlignment("top");
  SpreadsheetApp.flush();
  it.sent = sent;
  return { ok: true, item: it, isNew: !found, updated: now.toISOString() };
}

/** body: { id, old: <item as loaded> } — removes one item and renumbers Bil. */
function deleteMomItem(body) {
  var sh = momSheet(false);
  var found = sh && momFind(sh, text(body.id));
  if (!found) return { ok: true };
  if (momKey([momRow(found.r)]) !== momKey([momClean(body.old)])) throw new Error(MOM_CONFLICT);
  sh.deleteRow(found.row);
  var n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 1, n, 1).setValues(range_(1, n).map(function (i) { return [i]; }));
  SpreadsheetApp.flush();
  return { ok: true };
}

// ----- Telegram messages for the SU Tengah bot -----

var MOM_HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
var MOM_BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
function momFmtDate(s) {
  var m = text(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return MOM_HARI[d.getUTCDay()] + ", " + +m[3] + " " + MOM_BULAN[+m[2] - 1] + " " + m[1];
}
function momFmtTime(s) { return momTime(s); }   // 24-hour, e.g. "21:20"
function momFmtDue(it) {
  if (!it.due) return "Tiada";
  return momFmtDate(it.due) + (it.masa ? ", " + momFmtTime(it.masa) : "");
}
function momDue(it) {
  return it.due && it.masa ? Utilities.parseDate(it.due + " " + it.masa, MOM_TZ, "yyyy-MM-dd HH:mm") : null;
}
function momPics(it) { return it.pic.length ? it.pic.join(" ") : "Belum ditetapkan"; }
function momLeft(ms) {
  var min = Math.round(ms / 60000);
  if (min <= 0) return "sudah tiba masa due";
  if (min < 60) return min + " minit lagi";
  if (min < 1440) return Math.round(min / 60) + " jam lagi";
  return Math.round(min / 1440) + " hari lagi";
}

function momInfoText(it) {
  var unit = momUnit(it.unit);
  var lines = ["📝 MOM Tengah · " + (unit ? unit.label : "Tiada unit")];
  if (it.tarikh) lines.push("🗓 Mesyuarat: " + momFmtDate(it.tarikh));
  lines.push("", "📌 Tindakan: " + it.tindakan, "📅 Due: " + momFmtDue(it), "👤 PIC: " + momPics(it));
  return lines.join("\n");
}

function momAllText(items) {
  var dates = momUniq(items.map(function (it) { return it.tarikh; }));
  var head = "📝 MOM Tengah · " + items.length + " tindakan baru";
  if (dates.length === 1 && dates[0]) head += "\n🗓 Mesyuarat: " + momFmtDate(dates[0]);
  return head + "\n\n" + items.map(function (it, i) {
    var unit = momUnit(it.unit);
    var meta = [unit ? unit.label : "Tiada unit", "📅 " + momFmtDue(it), "👤 " + momPics(it)];
    if (dates.length > 1 && it.tarikh) meta.unshift("🗓 MOM " + momFmtDate(it.tarikh));
    return (i + 1) + ". " + it.tindakan + "\n    " + meta.join(" · ");
  }).join("\n\n");
}

function momReminderText(it, due, now) {
  var unit = momUnit(it.unit);
  return ["⏰ Peringatan MOM · " + momLeft(due.getTime() - now),
          "", "📌 Tindakan: " + it.tindakan, "📅 Due: " + momFmtDue(it),
          "🗂 " + (unit ? unit.label : "Tiada unit"), "👤 PIC: " + momPics(it)].join("\n");
}

/**
 * Messages that are due now, for the Netlify bot functions: { jobs: [{ thread, text, refs: [{ id, key }] }] }.
 * They are marked as sent at once (unless body.peek), so two runs never post the same message.
 * Keys in the "Telegram" column: "all" (in the MOM Keseluruhan list), "info" (posted to the unit's topic),
 * and the reminder ids ("15m", "2h", "3d", "1w", "1b").
 */
function momClaim(body) {
  var sh = momSheet(false);
  var rows = momRows(sh);
  var now = Date.now(), jobs = [], fresh = [], changed = [];
  rows.forEach(function (r, i) {
    if (!text(r[1]) || !text(r[3])) return;
    var it = momRow(r), sent = it.sent.slice();
    var unit = momUnit(it.unit);
    var thread = unit ? unit.thread : MOM_THREAD_ALL;
    var isNew = sent.indexOf("all") < 0;
    if (isNew) { fresh.push(it); sent.push("all"); }
    if (sent.indexOf("info") < 0) {   // announced to the unit's topic once; an item without a unit has nothing to announce there
      if (unit) jobs.push({ thread: thread, text: momInfoText(it), refs: [{ id: it.id, key: "info" }] });
      sent.push("info");
    }
    var due = momDue(it);
    if (due) {
      var hit = it.reminder.filter(function (x) {
        return sent.indexOf(x) < 0 && now >= due.getTime() - momRem(x).min * 60000 && now <= due.getTime() + MOM_LATE_GRACE * 60000;
      });
      // A new item already shows its due date, so reminders whose time has passed are skipped, not sent at once.
      if (hit.length && !isNew) jobs.push({ thread: thread, text: momReminderText(it, due, now), refs: hit.map(function (x) { return { id: it.id, key: x }; }) });
      sent = sent.concat(hit);
    }
    if (sent.join(",") !== it.sent.join(",")) changed.push({ row: i + 2, sent: sent });
  });
  if (fresh.length) jobs.unshift({ thread: MOM_THREAD_ALL, text: momAllText(fresh), refs: fresh.map(function (it) { return { id: it.id, key: "all" }; }) });
  if (!body.peek) {
    changed.forEach(function (c) { sh.getRange(c.row, 10).setValue(c.sent.join(", ")); });
    SpreadsheetApp.flush();
  }
  return { jobs: jobs };
}

// Time-driven trigger, every minute (Apps Script → Triggers → momReminderTick → Time-driven → Minutes timer →
// Every minute). Asks the Netlify bot (which holds the SU_BOT_TENGAH token) to post whatever is due; Netlify is
// called only when something is waiting, so most runs end after one quick read of the MOM tab.
var MOM_BOT_URL = "https://tdslkd.netlify.app/.netlify/functions/mom-hantar";
function momReminderTick() {
  var props = PropertiesService.getScriptProperties();
  var kod = props.getProperty("KOD_TENGAH") || props.getProperty("KOD_ADMIN");
  if (!kod) { Logger.log("KOD_TENGAH belum diisi dalam Script Properties."); return; }
  if (momClaim({ peek: true }).jobs.length) {
    var res = UrlFetchApp.fetch(MOM_BOT_URL, {
      method: "post", contentType: "application/json", payload: JSON.stringify({ kod: kod }), muteHttpExceptions: true
    });
    Logger.log(res.getResponseCode() + " " + res.getContentText());
  }
  try { picoTick(kod); } catch (e) { Logger.log("pico: " + e); }   // Checklist Mingguan (bot PICO)
  try { reportTick(kod); } catch (e) { Logger.log("report: " + e); }   // Reporting program (bot Program)
}

/** body: { refs: [{ id, key }] } — messages Telegram refused; they go back in the queue. */
function momRelease(body) {
  var sh = momSheet(false);
  var drop = {};
  (Array.isArray(body.refs) ? body.refs : []).forEach(function (x) {
    if (!x) return;
    (drop[text(x.id)] = drop[text(x.id)] || []).push(text(x.key));
  });
  momRows(sh).forEach(function (r, i) {
    var keys = drop[text(r[1])];
    if (!keys) return;
    sh.getRange(i + 2, 10).setValue(momList(r[9]).filter(function (s) { return keys.indexOf(s) < 0; }).join(", "));
  });
  return { ok: true };
}

// ---------- Checklist Mingguan + bot PICO ----------
//
// A weekly checklist on each school page (cawangan in WEEKLY_CAWANGAN). A week runs Isnin–Ahad (Malaysia time)
// and starts empty every Monday. An item is ticked by uploading a screenshot as proof (one per school per week).
// Kept in a "Checklist Mingguan" tab of the cawangan sheet: Minggu | Sekolah | Item | PIC | Screenshot | File ID |
// Masa | Telegram. Screenshots go to the same Drive folder as the Planning pictures.
//
// Bot PICO (token LEGALITY_BOT_TENGAH in Netlify; group Program Tengah) posts through the Netlify function pico:
//  - each new screenshot, right after it is uploaded (the page calls pico; the trigger retries if that failed);
//  - Isnin–Jumaat from 8:00 pagi: tags the PIC of schools that have not done the week's checklist;
//  - Sabtu from 8:00 pagi: summary of the week (failed = not done by Jumaat 23:59).
// picoClaim() hands out what is due and marks it as sent, so nothing goes out twice; picoRelease() puts back what
// Telegram refused. The every-minute trigger momReminderTick also asks pico to run when something is waiting.
var WEEKLY_TAB = "Checklist Mingguan";
var WEEKLY_HEAD = ["Minggu", "Sekolah", "Item", "PIC", "Screenshot", "File ID", "Masa", "Telegram"];
var WEEKLY_ITEMS = [{ key: "pm", label: "PM cikgu" }];
var WEEKLY_CAWANGAN = ["TENGAH"];
var PICO_HOUR = 8;          // daily reminder and Saturday summary go out from this hour …
var PICO_LAST_HOUR = 12;    // … until this hour (if the trigger was down at 8, they still go out that morning)
var PICO_BOT_URL = "https://tdslkd.netlify.app/.netlify/functions/pico";
var PICO_PENDING = "picoPending";   // cache flag: a screenshot is waiting to be posted
// Progress Semasa: every Isnin at 8 pagi PICO posts a weekly reminder listing every school; on the other days it
// posts an amaran (warning) for schools not updated for PROGRESS_STALE_DAYS or more (or never), until they update.
var PROGRESS_STALE_DAYS = 7;

function weeklyEnabled(c) { return WEEKLY_CAWANGAN.indexOf(text(c).toUpperCase()) >= 0; }

function picoYmd(ms) { return new Date(ms).toISOString().slice(0, 10); }
// The week of a moment, in Malaysia time: { start (Isnin), end (Ahad), today, dow (1 = Isnin … 7 = Ahad), hour }
function weekInfo(date) {
  var d = date || new Date();
  var today = Utilities.formatDate(d, MOM_TZ, "yyyy-MM-dd");
  var dow = +Utilities.formatDate(d, MOM_TZ, "u");
  var p = today.split("-"), base = Date.UTC(+p[0], +p[1] - 1, +p[2]);
  var mon = base - (dow - 1) * 86400000;
  return { start: picoYmd(mon), end: picoYmd(mon + 6 * 86400000), today: today, dow: dow,
           hour: +Utilities.formatDate(d, MOM_TZ, "H") };
}
function weekLabel(w) {
  var a = w.start.split("-"), b = w.end.split("-");
  return +a[2] + (a[1] === b[1] ? "" : " " + MOM_BULAN[+a[1] - 1]) + "–" + +b[2] + " " + MOM_BULAN[+b[1] - 1] + " " + b[0];
}

function weeklySheet(ss, create) {
  var sh = ss.getSheetByName(WEEKLY_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(WEEKLY_TAB);
  sh.getRange(1, 1, 1, WEEKLY_HEAD.length).setValues([WEEKLY_HEAD])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300");
  sh.setFrozenRows(1);
  [100, 160, 120, 200, 300, 120, 140, 140].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange("A:A").setNumberFormat("@");
  sh.getRange("G:G").setNumberFormat("d/m/yyyy h:mm");
  sh.getRange("F:F").setFontColor("#999999");
  sh.getRange("H:H").setFontColor("#999999");
  return sh;
}
function weeklyRows(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, WEEKLY_HEAD.length).getValues();
}

/** This week's checklist of one school, for the school page (null when the cawangan has none). */
function readWeekly(ss, school, cawangan) {
  if (!weeklyEnabled(cawangan)) return null;
  var w = weekInfo();
  var rows = weeklyRows(weeklySheet(ss, false)).filter(function (r) { return text(r[0]) === w.start && text(r[1]) === school; });
  return {
    week: { start: w.start, end: w.end, label: weekLabel(w), lastDay: w.dow >= 5 },
    items: WEEKLY_ITEMS.map(function (it) {
      var r = rows.filter(function (x) { return text(x[2]) === it.label; })[0];
      return { key: it.key, label: it.label, done: !!r, pic: r ? text(r[3]) : "",
               shot: r && text(r[5]) ? imageView(text(r[5])) : null,
               at: r && r[6] instanceof Date ? r[6].toISOString() : "", posted: !!(r && text(r[7])) };
    })
  };
}

/** body: { cawangan, sekolah, item, mime, data (base64), name } — ticks one item with its screenshot. */
function saveWeekly(body) {
  if (!weeklyEnabled(body.cawangan)) throw new Error("Checklist Mingguan belum dibuka untuk cawangan ini.");
  var item = WEEKLY_ITEMS.filter(function (x) { return x.key === text(body.item); })[0];
  if (!item) throw new Error("Item checklist tidak dikenali.");
  var mime = text(body.mime);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error("Screenshot mesti gambar JPG, PNG, WEBP atau GIF.");
  var bytes = Utilities.base64Decode(String(body.data || ""));
  if (!bytes.length) throw new Error("Screenshot kosong.");
  if (bytes.length > IMAGE_MAX_BYTES) throw new Error("Screenshot terlalu besar (had 8 MB).");
  var ss = book(body.cawangan);
  var school = text(body.sekolah);
  if (schoolNames(ss).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + body.sekolah);
  var cawangan = text(body.cawangan).toUpperCase();
  var w = weekInfo();
  var sh = weeklySheet(ss, true);
  var done = weeklyRows(sh).some(function (r) { return text(r[0]) === w.start && text(r[1]) === school && text(r[2]) === item.label; });
  if (done) throw new Error(item.label + " sudah ditanda untuk minggu ini.");
  var name = item.label + " " + school + " " + w.today + (mime === "image/png" ? ".png" : ".jpg");
  var file = imageFolder(cawangan, school).createFile(Utilities.newBlob(bytes, mime, name));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  var pics = readPic(ss, school).filter(function (p) { return p.username; }).map(function (p) { return "@" + p.username; });
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1).setNumberFormat("@");
  sh.getRange(row, 1, 1, WEEKLY_HEAD.length).setValues([[w.start, school, item.label, pics.join(" "),
    imageView(file.getId()).url, file.getId(), new Date(), ""]]);
  SpreadsheetApp.flush();
  CacheService.getScriptCache().put(PICO_PENDING, "1", 21600);
  return { ok: true, weekly: readWeekly(ss, school, cawangan) };
}

// Which schools of a cawangan have not done the week's items: [{ sekolah, pics: ["@a"], missing: [labels], late }]
function weeklyStatus(ss, w, deadlineMs) {
  var rows = weeklyRows(weeklySheet(ss, false)).filter(function (r) { return text(r[0]) === w.start; });
  return schoolNames(ss).map(function (school) {
    var missing = [], late = false;
    WEEKLY_ITEMS.forEach(function (it) {
      var r = rows.filter(function (x) { return text(x[1]) === school && text(x[2]) === it.label; })[0];
      if (!r) missing.push(it.label);
      else if (deadlineMs && r[6] instanceof Date && r[6].getTime() > deadlineMs) { missing.push(it.label); late = true; }
    });
    var pics = readPic(ss, school).filter(function (p) { return p.username; }).map(function (p) { return "@" + p.username; });
    return { sekolah: school, pics: pics, missing: missing, late: late };
  });
}
function picoWho(s) { return s.pics.length ? s.pics.join(" ") : "(PIC belum ditetapkan)"; }
function picoItems() { return WEEKLY_ITEMS.map(function (x) { return x.label; }).join(", "); }

function picoDailyText(c, w, status) {
  var todo = status.filter(function (s) { return s.missing.length; });
  if (!todo.length) return "";
  var lines = ["📋 CHECKLIST MINGGUAN · " + c, "Minggu " + weekLabel(w) + " · " + picoItems(),
               w.dow >= 5 ? "⚠️ Hari ini hari terakhir (Jumaat)." : "Tinggal " + (6 - w.dow) + " hari (sehingga Jumaat).", "",
               "Belum selesai:"];
  todo.forEach(function (s) {
    lines.push("🏫 " + s.sekolah + " — " + picoWho(s) + (WEEKLY_ITEMS.length > 1 ? "\n     ✕ " + s.missing.join(", ") : ""));
  });
  lines.push("", "Tanda dan muat naik screenshot di: " + PORTAL_URL + "#/" + encodeURIComponent(c));
  return lines.join("\n");
}

function picoSummaryText(c, w, status) {
  var done = status.filter(function (s) { return !s.missing.length; });
  var failed = status.filter(function (s) { return s.missing.length; });
  var lines = ["📊 RINGKASAN CHECKLIST MINGGUAN · " + c, "Minggu " + weekLabel(w) + " · " + picoItems(), "",
               "✅ Selesai (" + done.length + ")"];
  done.forEach(function (s) { lines.push("• " + s.sekolah + " — " + picoWho(s)); });
  if (!done.length) lines.push("• Tiada");
  lines.push("", "❌ Gagal (" + failed.length + ")");
  failed.forEach(function (s) {
    lines.push("• " + s.sekolah + " — " + picoWho(s) + (s.late ? " (lewat)" : "") +
               (WEEKLY_ITEMS.length > 1 ? " · " + s.missing.join(", ") : ""));
  });
  if (!failed.length) lines.push("• Tiada. Tahniah semua! 🎉");
  return lines.join("\n");
}

// "baru tadi", "5 jam lepas", "1 hari lepas", "12 hari lepas"
function agoText(ms) {
  var min = Math.floor(ms / 60000);
  if (min < 60) return "baru tadi";
  if (min < 1440) return Math.floor(min / 60) + " jam lepas";
  return Math.floor(min / 1440) + " hari lepas";
}

// Every school of a cawangan with how long ago its Progress Semasa was updated, least recent first:
// [{ sekolah, pics, days (-1 = never written), ago, stale (7+ days or never) }]
function progressAges(ss) {
  var updated = {};
  var sh = ss.getSheetByName(PROGRESS_TAB);
  if (sh && sh.getLastRow() >= 2 && sh.getMaxColumns() >= noteCol() + 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, noteCol() + 1).getValues().forEach(function (r) {
      var d = r[noteCol()];
      if (text(r[0]) && text(r[noteCol() - 1]) && d instanceof Date) updated[text(r[0])] = d.getTime();
    });
  }
  var now = Date.now();
  return schoolNames(ss).map(function (school) {
    var t = updated[school];
    var days = t ? Math.floor((now - t) / 86400000) : -1;
    return { sekolah: school, days: days, ago: t ? agoText(now - t) : "", stale: days < 0 || days >= PROGRESS_STALE_DAYS,
             pics: readPic(ss, school).filter(function (p) { return p.username; }).map(function (p) { return "@" + p.username; }) };
  }).sort(function (a, b) { return (b.days < 0 ? 1e9 : b.days) - (a.days < 0 ? 1e9 : a.days); });
}

function progressLine(s, mark) {
  return (mark && s.stale ? "⚠️ " : "🏫 ") + s.sekolah + " — " + picoWho(s) + " · " +
         (s.days < 0 ? "belum pernah dikemas kini" : "dikemas kini " + s.ago);
}

// Isnin: weekly reminder listing every school. Other days: amaran for schools not updated for 7+ days (or never).
function picoProgressText(c, ages, w) {
  var url = "Kemas kini Progress Semasa di: " + PORTAL_URL + "#/" + encodeURIComponent(c);
  if (w.dow === 1) {
    var lines = ["📝 REMINDER MINGGUAN · PROGRESS LEGALITY SEMASA · " + c,
                 "Minggu " + weekLabel(w) + ". Mohon semua PIC kemas kini Progress Semasa sekolah masing-masing minggu ini 🙏", ""];
    ages.forEach(function (s) { lines.push(progressLine(s, true)); });
    if (ages.some(function (s) { return s.stale; })) {
      lines.push("", "⚠️ = tidak dikemas kini " + PROGRESS_STALE_DAYS + " hari atau lebih — amaran akan dihantar setiap hari sehingga dikemas kini.");
    }
    lines.push("", url);
    return lines.join("\n");
  }
  var stale = ages.filter(function (s) { return s.stale; });
  if (!stale.length) return "";
  var out = ["⚠️ AMARAN · PROGRESS LEGALITY SEMASA · " + c,
             "Progress Semasa sekolah berikut tidak dikemas kini " + PROGRESS_STALE_DAYS + " hari atau lebih. Mohon PIC kemas kini hari ini 🙏", ""];
  stale.forEach(function (s) { out.push(progressLine(s, false)); });
  out.push("", "Amaran ini dihantar setiap hari sehingga Progress Semasa dikemas kini.", url);
  return out.join("\n");
}

function picoCaption(r) {
  var at = r[6] instanceof Date ? r[6] : new Date();
  return "✅ " + text(r[2]) + " · " + text(r[1]) + "\n👤 " + (text(r[3]) || "(PIC belum ditetapkan)") + "\n🗓 " +
         momFmtDate(Utilities.formatDate(at, MOM_TZ, "yyyy-MM-dd")) + ", " + Utilities.formatDate(at, MOM_TZ, "HH:mm");
}

/**
 * What PICO should post now. body.peek: only { pending: n } (quick; used by the every-minute trigger).
 * body.preview: the messages without marking them (dry run). Otherwise the messages are marked as sent:
 * { jobs: [{ type: "text", text } | { type: "photo", caption, mime, data (base64), name }, refs: [...]] }
 */
function picoClaim(body) {
  var props = PropertiesService.getScriptProperties();
  var w = weekInfo();
  var inHours = w.hour >= PICO_HOUR && w.hour < PICO_LAST_HOUR;
  var dailyDue = inHours && w.dow <= 5 && props.getProperty("PICO_DAILY") !== w.today;
  var summaryDue = inHours && w.dow === 6 && props.getProperty("PICO_SUMMARY") !== w.today;
  var progressDue = inHours && props.getProperty("PICO_PROGRESS") !== w.today;   // every day (Isnin: weekly list)
  if (body.peek) {
    return { pending: (CacheService.getScriptCache().get(PICO_PENDING) ? 1 : 0) + (dailyDue ? 1 : 0) + (summaryDue ? 1 : 0) +
                      (progressDue ? 1 : 0) };
  }
  if (body.demo) return picoDemo(w);
  var mark = !body.preview, jobs = [];
  WEEKLY_CAWANGAN.forEach(function (c) {
    var ss = book(c), sh = weeklySheet(ss, false);
    weeklyRows(sh).forEach(function (r, i) {
      if (!text(r[5]) || text(r[7])) return;
      var job = { type: "photo", caption: picoCaption(r), name: text(r[2]) + ".jpg",
                  refs: [{ type: "photo", cawangan: c, row: i + 2, file: text(r[5]) }] };
      if (mark) {
        var blob = DriveApp.getFileById(text(r[5])).getBlob();
        job.mime = blob.getContentType(); job.data = Utilities.base64Encode(blob.getBytes());
        sh.getRange(i + 2, 8).setValue("Dihantar " + Utilities.formatDate(new Date(), MOM_TZ, "d/M HH:mm"));
      }
      jobs.push(job);
    });
    if (dailyDue) {
      var t = picoDailyText(c, w, weeklyStatus(ss, w, 0));
      if (t) jobs.push({ type: "text", text: t, refs: [{ type: "prop", key: "PICO_DAILY", old: props.getProperty("PICO_DAILY") || "" }] });
    }
    if (progressDue) {
      var pt = picoProgressText(c, progressAges(ss), w);
      if (pt) jobs.push({ type: "text", text: pt, refs: [{ type: "prop", key: "PICO_PROGRESS", old: props.getProperty("PICO_PROGRESS") || "" }] });
    }
    if (summaryDue) {
      // Saturday: the week that just ended (Isnin–Jumaat); done after Jumaat 23:59 counts as failed.
      var fri = w.start.split("-");
      var deadline = Utilities.parseDate(picoYmd(Date.UTC(+fri[0], +fri[1] - 1, +fri[2]) + 4 * 86400000) + " 23:59:59", MOM_TZ, "yyyy-MM-dd HH:mm:ss").getTime();
      jobs.push({ type: "text", text: picoSummaryText(c, w, weeklyStatus(ss, w, deadline)),
                  refs: [{ type: "prop", key: "PICO_SUMMARY", old: props.getProperty("PICO_SUMMARY") || "" }] });
    }
  });
  if (mark) {
    if (dailyDue) props.setProperty("PICO_DAILY", w.today);
    if (summaryDue) props.setProperty("PICO_SUMMARY", w.today);
    if (progressDue) props.setProperty("PICO_PROGRESS", w.today);
    CacheService.getScriptCache().remove(PICO_PENDING);
    SpreadsheetApp.flush();
  }
  return { jobs: jobs };
}

// Admin demo: the messages as they would look now, marked DEMO; nothing is marked as sent.
// PICO_DEMO picks which: "progress" (Progress Legality Sekolah only) or "all" (also the Checklist Mingguan ones).
var PICO_DEMO = "progress";
function picoDemo(w) {
  var jobs = [];
  WEEKLY_CAWANGAN.forEach(function (c) {
    var ss = book(c);
    if (PICO_DEMO === "all") {
      var daily = picoDailyText(c, w, weeklyStatus(ss, w, 0)) || "(Semua sekolah sudah selesai — tiada reminder.)";
      jobs.push({ type: "text", text: "🧪 DEMO — reminder harian (Isnin–Jumaat 8 pagi)\n\n" + daily, refs: [] });
      jobs.push({ type: "text", text: "🧪 DEMO — ringkasan (Sabtu 8 pagi)\n\n" + picoSummaryText(c, w, weeklyStatus(ss, w, 0)), refs: [] });
    }
    var ages = progressAges(ss);
    var mon = { start: w.start, end: w.end, dow: 1 }, other = { start: w.start, end: w.end, dow: 2 };
    jobs.push({ type: "text", text: "🧪 DEMO — reminder mingguan Progress (setiap Isnin 8 pagi)\n\n" + picoProgressText(c, ages, mon), refs: [] });
    jobs.push({ type: "text", text: "🧪 DEMO — amaran Progress (setiap hari 8 pagi, selagi belum dikemas kini)\n\n" +
               (picoProgressText(c, ages, other) || "(Tiada — semua sekolah dikemas kini dalam 7 hari.)"), refs: [] });
  });
  return { jobs: jobs };
}

/** body: { refs } — what Telegram refused goes back in the queue (tried again within a minute). */
function picoRelease(body) {
  var props = PropertiesService.getScriptProperties();
  (Array.isArray(body.refs) ? body.refs : []).forEach(function (x) {
    if (!x) return;
    if (x.type === "prop" && /^PICO_(DAILY|SUMMARY|PROGRESS)$/.test(text(x.key))) {
      if (text(x.old)) props.setProperty(x.key, text(x.old)); else props.deleteProperty(x.key);
    }
    if (x.type === "photo" && weeklyEnabled(x.cawangan)) {
      var sh = weeklySheet(book(x.cawangan), false);
      var row = +x.row;
      if (sh && row >= 2 && row <= sh.getLastRow() && text(sh.getRange(row, 6).getValue()) === text(x.file)) {
        sh.getRange(row, 8).setValue("");
        CacheService.getScriptCache().put(PICO_PENDING, "1", 21600);
      }
    }
  });
  return { ok: true };
}

function picoTick(kod) {
  if (!picoClaim({ peek: true }).pending) return;
  var res = UrlFetchApp.fetch(PICO_BOT_URL, {
    method: "post", contentType: "application/json", payload: JSON.stringify({ kod: kod }), muteHttpExceptions: true
  });
  Logger.log("pico " + res.getResponseCode() + " " + res.getContentText());
}

// ---------- Reporting program (bot TELEGRAM_BOT_TOKEN) ----------
//
// After a programme of a cawangan in REPORT_CAWANGAN ends, the Program bot (token TELEGRAM_BOT_TOKEN in Netlify)
// chases its report in the Reporting topic (t.me/c/2078197579/4523), tagging the Main PIC and PIC Legality of the
// Program form:
//   program tamat + 2 jam → duplicate the Canva template, tap "Siap duplicate", reply with the Canva link
//   every 2 days, 9 pagi  → "Report sudah siap?" [Sudah siap] [Belum]
//   Sudah siap            → approval request in Program Tengah, topic 60: [Lulus] [Perlu baiki]
//   Lulus                 → Reporting = Lulus (ticked); Perlu baiki → the admin's comment goes back to the topic
//                           and the follow-ups continue until it is approved.
// Only programmes sent after this was added are chased (their Reporting column is filled when they are saved).
// Kept in extra columns of the Program sheet (REPORT_HEAD, after "Telegram"). Netlify functions report-bot (sends
// what is due, called by the every-minute trigger) and telegram-webhook (buttons and replies) use the actions
// reportClaim / reportRelease / reportUpdate below.
var REPORT_CAWANGAN = ["TENGAH"];
var REPORT_HEAD = ["Reporting", "Link Canva", "Reporting dikemas kini", "Follow-up seterusnya", "Komen reporting", "Video program"];
var REPORT_COL = PROGRAM_HEAD.length + 1;   // first reporting column
var REPORT_TEMPLATE = "https://canva.link/m38sc8m51fkhgjq";
var REPORT_AFTER_HOURS = 2;
var REPORT_EVERY_DAYS = 2;
var REPORT_HOUR = 9;
var REPORT_NEXT = "reportNextAt";   // cache: when the next reporting message is due (ms)
var RS = { WAIT: "Menunggu program tamat", TEMPLATE: "Template", MAKING: "Sedang dibuat", REVIEW: "Menunggu kelulusan",
           FIX: "Perlu baiki", DONE: "Lulus", CONFIRM: "Menunggu pengesahan", CANCEL: "Dibatalkan" };

function ensureReportHeader(sh) {
  if (sh.getMaxColumns() < REPORT_COL + REPORT_HEAD.length - 1) {
    sh.insertColumnsAfter(sh.getMaxColumns(), REPORT_COL + REPORT_HEAD.length - 1 - sh.getMaxColumns());
  }
  if (text(sh.getRange(1, REPORT_COL).getValue()) === REPORT_HEAD[0]) return;
  sh.getRange(1, REPORT_COL, 1, REPORT_HEAD.length).setValues([REPORT_HEAD])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setVerticalAlignment("middle");
  sh.setColumnWidth(REPORT_COL, 150);
  sh.setColumnWidth(REPORT_COL + 1, 240);
  sh.getRange(1, REPORT_COL + 2, sh.getMaxRows(), 2).setNumberFormat("d/m/yyyy h:mm");
}

// "@ali (Alumni · Kader Tengah)" -> "@ali"
function handleOf(v) { var m = text(v).match(/@[A-Za-z0-9_]{3,40}/); return m ? m[0] : ""; }
// The next REPORT_HOUR o'clock, REPORT_EVERY_DAYS days from now (Malaysia time)
function reportNextFollowUp(fromMs) {
  var day = Utilities.formatDate(new Date((fromMs || Date.now()) + REPORT_EVERY_DAYS * 86400000), MOM_TZ, "yyyy-MM-dd");
  return Utilities.parseDate(day + " " + ("0" + REPORT_HOUR).slice(-2) + ":00", MOM_TZ, "yyyy-MM-dd HH:mm");
}
// End of the programme: Tarikh tamat + end time from "08:00 – 17:00" (17:00 if none), Malaysia time
function programEnd(tamat, masa) {
  var day = tamat instanceof Date ? Utilities.formatDate(tamat, Session.getScriptTimeZone(), "yyyy-MM-dd") : text(tamat);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  var m = text(masa).match(/(\d{1,2}):(\d{2})\s*$/);
  return Utilities.parseDate(day + " " + (m ? ("0" + m[1]).slice(-2) + ":" + m[2] : "17:00"), MOM_TZ, "yyyy-MM-dd HH:mm");
}

/** Called by saveProgram for a NEW programme row: starts its reporting if the cawangan takes part. */
function startReporting(sh, r, cawangan, telegram, row) {
  if (REPORT_CAWANGAN.indexOf(cawangan) < 0 || !/^Berjaya/.test(text(telegram))) return;
  ensureReportHeader(sh);
  if (text(sh.getRange(r, REPORT_COL).getValue())) return;
  var end = programEnd(row[8], row[9]);
  var due = end ? new Date(end.getTime() + REPORT_AFTER_HOURS * 3600000) : new Date();
  sh.getRange(r, REPORT_COL, 1, 4).setValues([[RS.WAIT, "", new Date(), due]]);
  CacheService.getScriptCache().remove(REPORT_NEXT);
}

function reportRow(r) {
  var c = REPORT_COL - 1;
  return {
    id: text(r[0]), cawangan: text(r[2]), sekolah: text(r[3]), nama: text(r[5]),
    tamat: r[8] instanceof Date ? Utilities.formatDate(r[8], Session.getScriptTimeZone(), "yyyy-MM-dd") : text(r[8]),
    pics: momUniq([handleOf(r[17]), handleOf(r[18])]),
    status: text(r[c]), link: text(r[c + 1]), next: r[c + 3] instanceof Date ? r[c + 3].getTime() : 0, komen: text(r[c + 4])
  };
}
function reportRows(sh) {
  if (sh.getLastRow() < 2 || sh.getMaxColumns() < REPORT_COL + REPORT_HEAD.length - 1) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, REPORT_COL + REPORT_HEAD.length - 1).getValues();
}
function reportFind(sh, id) {
  var rows = reportRows(sh);
  for (var i = 0; i < rows.length; i++) if (text(rows[i][0]) === id) return { row: i + 2, p: reportRow(rows[i]) };
  return null;
}
function reportHead(p) {
  return "📌 " + p.nama + "\n🏫 " + p.sekolah + (p.tamat ? " · 📅 " + momFmtDate(p.tamat) : "") +
         "\n👤 " + (p.pics.length ? p.pics.join(" ") : "(PIC tiada username)");
}

/**
 * Reporting messages that are due now (marked as sent at once; body.peek only counts them):
 * { jobs: [{ id, kind: "start" | "link" | "ask", text, buttons: [[{ text, data }]] }] }
 */
function reportClaim(body) {
  var sh = programSheet();
  var rows = reportRows(sh);
  var now = Date.now(), jobs = [], earliest = 0;
  rows.forEach(function (r, i) {
    var p = reportRow(r);
    if (!p.id || [RS.WAIT, RS.CONFIRM, RS.TEMPLATE, RS.MAKING, RS.FIX].indexOf(p.status) < 0 || !p.next) return;
    if (p.next > now) { if (!earliest || p.next < earliest) earliest = p.next; return; }
    var job = { id: p.id };
    if (p.status === RS.WAIT || p.status === RS.CONFIRM) {
      // 1st question: did the programme run? (Ya → duplicate the template; Tidak → Dibatalkan, nothing more)
      job.kind = "run";
      job.text = (p.status === RS.WAIT ? "📝 REPORTING PROGRAM\n\n" : "⏰ PERINGATAN REPORTING\n\n") + reportHead(p) +
                 "\n\nAdakah program \"" + p.nama + "\" berjalan?";
      job.buttons = [[{ text: "✅ Ya, berjalan", data: "rp:ya:" + p.id }, { text: "❌ Tidak berjalan", data: "rp:batal:" + p.id }]];
    } else if (p.status === RS.TEMPLATE) {
      job.kind = "link";
      job.text = "⏰ PERINGATAN REPORTING\n\n" + reportHead(p) + "\n\nLink Canva report belum dihantar.\n" +
                 "Duplicate template: " + REPORT_TEMPLATE + "\nkemudian tekan \"✅ Siap duplicate\".";
      job.buttons = [[{ text: "✅ Siap duplicate", data: "rp:dup:" + p.id }]];
    } else {
      job.kind = "ask";
      job.text = (p.status === RS.FIX ? "⏰ FOLLOW-UP REPORTING (perlu baiki)\n\n" : "⏰ FOLLOW-UP REPORTING\n\n") + reportHead(p) +
                 (p.link ? "\n🔗 " + p.link : "") + (p.status === RS.FIX && p.komen ? "\n✏️ Perlu baiki: " + p.komen : "") +
                 "\n\nReport sudah siap?";
      job.buttons = [[{ text: "✅ Sudah siap", data: "rp:siap:" + p.id }, { text: "⏳ Belum", data: "rp:belum:" + p.id }]];
    }
    jobs.push(job);
    if (!body.peek) {
      var next = reportNextFollowUp(now);
      sh.getRange(i + 2, REPORT_COL, 1, 4).setValues([[p.status === RS.WAIT ? RS.CONFIRM : p.status, p.link, new Date(), next]]);
      if (!earliest || next.getTime() < earliest) earliest = next.getTime();
    }
  });
  if (!body.peek) {
    SpreadsheetApp.flush();
    CacheService.getScriptCache().put(REPORT_NEXT, String(earliest || now + 6 * 3600000), 21600);
    CacheService.getScriptCache().remove("programs");
  }
  return { jobs: jobs };
}

/** body: { ids } — messages Telegram refused: try again in 5 minutes. */
function reportRelease(body) {
  var sh = programSheet();
  (Array.isArray(body.ids) ? body.ids : []).forEach(function (id) {
    var f = reportFind(sh, text(id));
    if (!f) return;
    sh.getRange(f.row, REPORT_COL + 3).setValue(new Date(Date.now() + 5 * 60000));
  });
  CacheService.getScriptCache().remove(REPORT_NEXT);
  return { ok: true };
}

/**
 * Buttons and replies from Telegram (Netlify telegram-webhook). body: { id, step, url?, note?, by? }
 *   info   → the programme (no change)
 *   ran    → the programme ran                           → Template (duplicate it)
 *   cancel → the programme did not run                   → Dibatalkan (stops)
 *   link   → Canva link received                          → Sedang dibuat
 *   submit → PIC says the report is ready                 → Menunggu kelulusan
 *   approve→ approved in Program Tengah                   → Lulus (stops)
 *   reject → needs changes (note = what to fix)           → Perlu baiki, follow-up again in 2 days
 * Returns { ok, program, changed } — changed is false when the step no longer applies (e.g. already approved).
 */
function reportUpdate(body) {
  // "Siap duplicate" remembers (1 hour) which programme a person is sending a link for, so a plain message with the
  // link works too (no reply needed): body.waitKey = "<chat>:<user>"; without body.id the remembered one is used.
  var cache = CacheService.getScriptCache(), waitKey = text(body.waitKey) ? "rpwait:" + text(body.waitKey) : "";
  if (!text(body.id) && waitKey) {
    var wid = cache.get(waitKey);
    if (!wid) return { ok: true, none: true };
    body.id = wid;
  }
  var sh = programSheet();
  ensureReportHeader(sh);
  var f = reportFind(sh, text(body.id));
  if (!f || !f.p.status) throw new Error("Program ini tiada dalam senarai reporting.");
  var p = f.p, step = text(body.step), now = new Date();
  var set = null;
  if (step === "link") {
    var url = text(body.url).slice(0, 400);
    if (!/^https?:\/\/\S+$/.test(url)) throw new Error("Link tidak sah.");
    if (!/^https?:\/\/([a-z0-9-]+\.)*canva\.(com|link)\//i.test(url + "/")) throw new Error("Bukan link Canva.");
    if (url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase() ===
        REPORT_TEMPLATE.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase()) throw new Error("Ini link template.");
    if (p.status === RS.DONE || p.status === RS.REVIEW) return { ok: true, changed: false, program: p };
    set = [p.status === RS.FIX ? RS.FIX : RS.MAKING, url, now, reportNextFollowUp(now.getTime()), p.komen];
    if (waitKey) cache.remove(waitKey);
  } else if (step === "wait") {     // "Siap duplicate" pressed: the next link from this person is for this programme
    if (waitKey) cache.put(waitKey, p.id, 3600);
  } else if (step === "ran") {      // the programme ran → the PIC duplicates the template
    if ([RS.WAIT, RS.CONFIRM].indexOf(p.status) < 0) return { ok: true, changed: false, program: p };
    set = [RS.TEMPLATE, "", now, reportNextFollowUp(now.getTime()), ""];
  } else if (step === "cancel") {   // the programme did not run → Dibatalkan, no more messages
    if ([RS.WAIT, RS.CONFIRM].indexOf(p.status) < 0) return { ok: true, changed: false, program: p };
    set = [RS.CANCEL, "", now, "", "Program tidak berjalan (" + text(body.by).slice(0, 60) + ")"];
  } else if (step === "submit") {
    if ([RS.MAKING, RS.FIX, RS.TEMPLATE].indexOf(p.status) < 0) return { ok: true, changed: false, program: p };
    if (!p.link) return { ok: true, changed: false, needLink: true, program: p };
    set = [RS.REVIEW, p.link, now, "", p.komen];
  } else if (step === "approve") {
    if (p.status !== RS.REVIEW) return { ok: true, changed: false, program: p };
    set = [RS.DONE, p.link, now, "", "Diluluskan oleh " + text(body.by).slice(0, 60)];
  } else if (step === "reject") {
    if (p.status !== RS.REVIEW) return { ok: true, changed: false, program: p };
    var note = text(body.note).slice(0, 1000);
    if (!note) throw new Error("Komen kosong.");
    set = [RS.FIX, p.link, now, reportNextFollowUp(now.getTime()), safe(note)];
    if (waitKey) cache.remove(waitKey);
  } else if (step !== "info") {
    throw new Error("Langkah tidak dikenali: " + step);
  }
  if (set) {
    sh.getRange(f.row, REPORT_COL, 1, 5).setValues([set]);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(REPORT_NEXT);
    CacheService.getScriptCache().remove("programs");
    p = reportFind(sh, p.id).p;
  }
  return { ok: true, changed: !!set, program: p };
}

/** Admin test: a test programme ("TEST-…") whose reminder is due now. Its PIC messages go to the testing topic
 *  instead of the Reporting topic (Netlify report-bot). body.pics: up to 2 usernames used as Main PIC / PIC Legality. { id } */
function reportTest(body) {
  var tagged = (body && Array.isArray(body.pics) ? body.pics : []).map(handleOf).filter(Boolean);
  var sh = programSheet();
  ensureReportHeader(sh);
  var id = "TEST-" + Utilities.getUuid().slice(0, 8);
  var now = new Date();
  var row = [id, now, "TENGAH", "UJIAN", "Selangor", "UJIAN REPORTING (abaikan)", "Ujian",
             ymd(Utilities.formatDate(now, MOM_TZ, "yyyy-MM-dd")), ymd(Utilities.formatDate(now, MOM_TZ, "yyyy-MM-dd")),
             "'08:00 – 10:00", "", 0, "", 0, 0, 0, "", tagged[0] || "", tagged[1] || tagged[0] || "", "", "Ujian"];
  sh.appendRow(row);
  var r = sh.getLastRow();
  sh.getRange(r, REPORT_COL, 1, 4).setValues([[RS.WAIT, "", now, now]]);
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove(REPORT_NEXT);
  CacheService.getScriptCache().remove("programs");
  return { ok: true, id: id };
}
/** Run from the editor: removes old test programmes and makes a new one tagging REPORT_TEST_PICS; the
 *  every-minute trigger then posts its first reminder to the testing topic (no access code needed). */
var REPORT_TEST_PICS = ["@akmalasyraaaf"];
function reportTestDemo() {
  reportTestClear();
  var r = reportTest({ pics: REPORT_TEST_PICS });
  Logger.log(JSON.stringify(r));
  return r;
}
/** Programmes of a REPORT_CAWANGAN that have already ended but never had reporting started (made before the
 *  reporting bot existed). apply = true starts them, one minute apart, so they are posted to the Reporting topic. */
function reportBackfill(apply) {
  var sh = programSheet();
  ensureReportHeader(sh);
  if (sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, REPORT_COL).getValues();
  var now = Date.now(), out = [];
  rows.forEach(function (r, i) {
    var id = text(r[0]);
    if (!id || /^TEST-/.test(id) || REPORT_CAWANGAN.indexOf(text(r[2])) < 0 || text(r[REPORT_COL - 1])) return;
    var end = programEnd(r[8], r[9]);
    if (!end || end.getTime() + REPORT_AFTER_HOURS * 3600000 > now) return;
    out.push({ row: i + 2, id: id, nama: text(r[5]), sekolah: text(r[3]), tamat: Utilities.formatDate(end, MOM_TZ, "yyyy-MM-dd") });
  });
  if (apply) {
    out.forEach(function (x, k) {
      sh.getRange(x.row, REPORT_COL, 1, 4).setValues([[RS.WAIT, "", new Date(), new Date(now + k * 60000)]]);
    });
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(REPORT_NEXT);
    CacheService.getScriptCache().remove("programs");
  }
  return out;
}
/** Run from the editor: lists what reportBackfillRun would start (see the execution log). */
function reportBackfillPreview() {
  var list = reportBackfill(false);
  Logger.log(list.length + " program:\n" + list.map(function (x) { return x.tamat + " · " + x.sekolah + " · " + x.nama; }).join("\n"));
  return list.length;
}
/** Run from the editor: starts reporting for every programme reportBackfillPreview lists. */
function reportBackfillRun() {
  var list = reportBackfill(true);
  Logger.log(list.length + " program dimulakan.");
  return list.length;
}
/** Admin: removes the test programmes (ID "TEST-…"). */
function reportTestClear() {
  var sh = programSheet();
  var n = 0;
  if (sh.getLastRow() > 1) {
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) if (/^TEST-/.test(text(ids[i][0]))) { sh.deleteRow(i + 2); n++; }
  }
  CacheService.getScriptCache().remove(REPORT_NEXT);
  CacheService.getScriptCache().remove("programs");
  return { ok: true, removed: n };
}

// Every-minute trigger (momReminderTick): ask the Netlify bot to post when a reporting message is due.
var REPORT_BOT_URL = "https://tdslkd.netlify.app/.netlify/functions/report-bot";
function reportTick(kod) {
  var at = +(CacheService.getScriptCache().get(REPORT_NEXT) || 0);
  if (at && Date.now() < at) return;
  if (!at) {   // nothing cached: look once, and remember when the next one is due
    var due = reportClaim({ peek: true }).jobs.length;
    if (!due) {
      var earliest = 0;
      reportRows(programSheet()).forEach(function (r) {
        var p = reportRow(r);
        if ([RS.WAIT, RS.CONFIRM, RS.TEMPLATE, RS.MAKING, RS.FIX].indexOf(p.status) > -1 && p.next && (!earliest || p.next < earliest)) earliest = p.next;
      });
      CacheService.getScriptCache().put(REPORT_NEXT, String(earliest || Date.now() + 6 * 3600000), 21600);
      return;
    }
  }
  var res = UrlFetchApp.fetch(REPORT_BOT_URL, {
    method: "post", contentType: "application/json", payload: JSON.stringify({ kod: kod }), muteHttpExceptions: true
  });
  Logger.log("report " + res.getResponseCode() + " " + res.getContentText());
}

// ---------- Saving ----------

// Stops answers like "=IMPORTXML(...)" from being run as a formula in the sheet.
function safe(v) {
  var s = String(v == null ? "" : v).slice(0, 5000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function toCell(key, c, v) {
  if (isCheckbox(key, c)) return v === true;
  if (isDate(key, c)) {
    var m = text(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : "";
  }
  return safe(v);
}

function same(a, b) { return a === b || (a !== true && a !== false && b !== true && b !== false && text(a) === text(b)); }

/**
 * body: { cawangan, sekolah, section, edits: [{ r, c, old, val }], adds: [[...values in section column order]] }
 * A cell is only written if it changed. If someone else changed it since the form loaded, the save stops
 * and reports which cells, so nobody silently overwrites another person's update.
 */
function saveSection(body) {
  var key = text(body.section);
  if (!SECTIONS[key]) throw new Error("Bahagian tidak dikenali: " + key);
  var ss = book(body.cawangan);
  var sh = ss.getSheetByName(text(body.sekolah));
  if (!sh || schoolNames(ss).indexOf(text(body.sekolah)) < 0) throw new Error("Sekolah tidak dijumpai: " + body.sekolah);

  var cols = SECTIONS[key].cols;
  var current = readSection(sh, key);
  var byRow = {};
  current.rows.forEach(function (row) { byRow[row.r] = row; });

  var edits = body.edits || [];
  var conflicts = [];
  var writes = [];
  edits.forEach(function (ed) {
    var row = byRow[ed.r];
    var i = cols.indexOf(ed.c);
    if (!row || i < 0) throw new Error("Data sudah berubah (baris " + ed.r + "). Muat semula halaman.");
    if (row.lock[i]) return;
    var now = row.v[i];
    if (same(now, ed.val)) return;
    if (!same(now, ed.old)) { conflicts.push(ed.r); return; }
    writes.push({ r: ed.r, c: ed.c, val: toCell(key, ed.c, ed.val) });
  });
  if (conflicts.length) {
    throw new Error("Ada orang lain telah mengemas kini bahagian ini. Muat semula halaman dan cuba lagi.");
  }
  writes.forEach(function (w) { sh.getRange(w.r, w.c).setValue(w.val); });

  // New entries: fill empty rows of the section first, then add rows at its end.
  var adds = (body.adds || []).filter(function (vals) {
    return vals.some(function (v, i) { return v !== "" && v !== false && v != null && !(key === "crm" && i === 0); }) ||
      (key === "crm" && text(vals[0]));
  });
  if (adds.length) {
    var empty = current.rows.filter(function (row) {
      return row.v.every(function (v, i) {
        if (key === "crm" && i === 0) return true; // Entiti may be pre-filled on a blank slot
        return v === "" || v === false;
      }) && !(key === "crm" && text(row.v[0]) && row.group === "High");
    }).map(function (row) { return row.r; });
    // Prefer completely blank CRM slots (no Entiti) so pre-labelled slots stay for their role.
    if (key === "crm") {
      empty.sort(function (a, b) { return (text(byRow[a].v[0]) ? 1 : 0) - (text(byRow[b].v[0]) ? 1 : 0) || a - b; });
    }
    adds.forEach(function (vals) {
      var r = empty.shift();
      if (!r) r = insertRow(sh, key);
      cols.forEach(function (c, i) {
        var v = vals[i];
        if (v === "" || v == null) return;
        sh.getRange(r, c).setValue(toCell(key, c, v));
      });
    });
  }
  SpreadsheetApp.flush();
  markSummaryStale();
  if (key === "crm") CacheService.getScriptCache().remove(teachersKey(body.cawangan, body.sekolah));
  return { ok: true, section: key, data: readSection(sh, key) };
}

// Adds one empty row at the end of a section, with the same look (merges, dropdowns, checkboxes) as the row above.
function insertRow(sh, key) {
  var rows = sectionRows(sh, key);
  var last = rows[rows.length - 1];
  var at;
  if (key === "crm") {
    // Insert inside the last priority group so the merged "Low Priority" label grows with it.
    sh.insertRowsAfter(last - 1, 1);
    at = last;
    sh.getRange(last + 1, 2, 1, COL.LAST - 1).copyTo(sh.getRange(at, 2, 1, COL.LAST - 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    sh.getRange(last + 1, 2, 1, COL.LAST - 1).copyTo(sh.getRange(at, 2, 1, COL.LAST - 1), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    sh.getRange(at, 3).setValue(false);
    sh.getRange(at, COL.KPI_CHECK, 1, COL.CHECK_LAST - COL.KPI_CHECK + 1).setValue(false);
  } else {
    sh.insertRowsAfter(last, 1);
    at = last + 1;
    sh.getRange(last, 1, 1, 7).copyTo(sh.getRange(at, 1, 1, 7), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    sh.getRange(last, 1, 1, 7).copyTo(sh.getRange(at, 1, 1, 7), SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    if (key === "program") sh.getRange(at, 7).setValue(false);
  }
  sh.setRowHeight(at, sh.getRowHeight(key === "crm" ? last + 1 : last));
  return at;
}

// ---------- One-off: Planning Legality as a "Perkara | Tarikh" table ----------
// The old layout had fixed label rows ("Item perlu ada:", "- Tarikh siap Report", …) with notes in B (often
// merged B:G). This turns every school tab and the template into a header row "Perkara | Tarikh" and one row
// per action. Notes already written are kept as Perkara text ("Tarikh Meeting: …"); Tarikh starts empty.
// Run migratePlanningPreview() first (changes nothing, logs what would happen), then migratePlanningRun().
var PLANNING_HEAD = ["Perkara (apa tindakan yang nak dibuat)", "Tarikh"];
function migratePlanningPreview() { migratePlanning(false); }
function migratePlanningRun() { migratePlanning(true); }
function migratePlanning(apply) {
  var map = sheetMap();
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var ss = SpreadsheetApp.openById(map[c]);
    [TEMPLATE].concat(schoolNames(ss)).forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (!sh) return;
      var m;
      try { m = markers(sh); } catch (e) { Logger.log(c + " / " + name + ": dilangkau (" + e.message + ")"); return; }
      var head = m.planning + 1, last = m.modul - 1;
      if (last < head) { Logger.log(c + " / " + name + ": tiada baris planning"); return; }
      var vals = sh.getRange(head, 1, last - head + 1, 2).getDisplayValues();
      if (/^perkara/i.test(text(vals[0][0]))) { Logger.log(c + " / " + name + ": sudah format baru"); return; }
      // Old notes worth keeping, as Perkara text.
      var items = [];
      vals.forEach(function (r) {
        var label = text(r[0]).replace(/^[-–•]\s*/, "").replace(/:$/, "").trim();
        var note = text(r[1]);
        if (/^item perlu ada/i.test(label)) label = "";
        if (!note || isPlaceholder(note)) return;
        items.push(label ? label + ": " + note : note);
      });
      var dataRows = Math.max(3, items.length);
      Logger.log(c + " / " + name + ": baris " + head + "–" + last + " → header + " + dataRows + " baris" +
        (items.length ? "; disimpan: " + items.map(function (t) { return JSON.stringify(t.slice(0, 60)); }).join(", ") : ""));
      if (!apply) return;
      var have = last - head;                       // data rows after the header
      if (dataRows > have) sh.insertRowsAfter(last, dataRows - have);
      var block = sh.getRange(head, 1, dataRows + 1, 7);
      block.breakApart();
      block.clearContent();
      block.clearDataValidations();
      // Look of the Program table's header and first row (A:B only, no merges).
      sh.getRange(m.program + 1, 1, 1, 2).copyTo(sh.getRange(head, 1, 1, 2), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.getRange(m.program + 2, 1, 1, 2).copyTo(sh.getRange(head + 1, 1, dataRows, 2), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.getRange(head, 1, 1, 2).setValues([PLANNING_HEAD]);
      sh.getRange(head + 1, 1, dataRows, 1).setWrap(true);
      sh.getRange(head + 1, 2, dataRows, 1).setNumberFormat("d mmm yyyy");
      if (items.length) sh.getRange(head + 1, 1, items.length, 1).setValues(items.map(function (t) { return [t]; }));
    });
  });
  if (apply) { SpreadsheetApp.flush(); bumpData(); markSummaryStale(); }
}

// ---------- New school ----------

function addSchool(cawangan, name) {
  var ss = book(cawangan);
  var n = text(name).toUpperCase().replace(/\s+/g, " ");
  if (!n || n.length > 40) throw new Error("Nama sekolah perlu 1–40 aksara.");
  if (/['"!\[\]*?:\\\/]/.test(n)) throw new Error("Nama sekolah tidak boleh ada ' \" ! [ ] * ? : / \\");
  if (ss.getSheetByName(n)) throw new Error("Sekolah " + n + " sudah ada.");
  var tpl = ss.getSheetByName(TEMPLATE);
  if (!tpl) throw new Error("Tab template '" + TEMPLATE + "' tiada dalam sheet cawangan ini.");
  var sh = tpl.copyTo(ss).setName(n);
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(ss.getSheets().length);
  var list = ss.getSheetByName(LIST_TAB);
  list.getRange(Math.max(list.getLastRow(), 1) + 1, 1).setValue(n);
  progressRow(ss, n, true);
  markSummaryStale();
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove("schoolList:" + text(cawangan).toUpperCase());
  return { ok: true, sekolah: n };
}

// ---------- One-time setup (run from the Apps Script editor) ----------

/** Makes a copy of the TENGAH sheet for every cawangan that has none yet, emptied of TENGAH's schools. */
function setupCawanganSheets() {
  var props = PropertiesService.getScriptProperties();
  var map = sheetMap();
  var src = DriveApp.getFileById(TENGAH_SHEET_ID);
  var log = [];
  CAWANGAN.forEach(function (c) {
    if (map[c]) { log.push(c + ": sedia ada " + map[c]); return; }
    var copy = src.makeCopy("Checklist Legality - " + c);
    var ss = SpreadsheetApp.openById(copy.getId());
    // Keep only the school list and the template: every other tab is TENGAH's own data (schools, MOM, Progress,
    // Gambar, PIC, manual CRM tabs …). The tabs the system needs are made again, empty, when first needed.
    ss.getSheets().forEach(function (s) {
      if (s.getName() !== LIST_TAB && s.getName() !== TEMPLATE) ss.deleteSheet(s);
    });
    var list = ss.getSheetByName(LIST_TAB);
    // Empty every row under the heading (all columns, so a new school lands on row 2)
    if (list.getLastRow() > 1) list.getRange(2, 1, list.getLastRow() - 1, Math.max(list.getLastColumn(), 1)).clearContent();
    map[c] = copy.getId();
    log.push(c + ": dibuat " + copy.getUrl() + " (tab: " + ss.getSheets().map(function (s) { return s.getName(); }).join(", ") + ")");
  });
  props.setProperty("SHEETS", JSON.stringify(map));
  Logger.log(log.join("\n"));
}

/**
 * Adds the Progress tab to every cawangan sheet (one row per school) and fills TENGAH with the
 * progress shown in the "Progress Legality Sekolah" table of 7 Nov 2026. Safe to re-run: it only
 * ticks boxes, never unticks them.
 */
function setupProgress() {
  var map = sheetMap();
  var tengah = {
    "SEMASHUR": [true, true], "SMAPUTRA": [true], "KISAS": [true], "SMAPK": [true, true],
    "SAS": [true, true], "MOZAC": [true], "SMSS": [true]
  };
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var ss = SpreadsheetApp.openById(map[c]);
    schoolNames(ss).forEach(function (n) {
      var p = progressRow(ss, n, true);
      if (c === "TENGAH" && tengah[n]) {
        tengah[n].forEach(function (v, i) { if (v) p.sh.getRange(p.r, 2 + i).setValue(true); });
      }
    });
  });
  markSummaryStale();
  Logger.log("Tab Progress sedia untuk semua cawangan.");
}

/** Rewrites the Progress tab headers in every cawangan sheet from PROGRESS_ITEMS (after a label change). */
function refreshProgressHeaders() {
  var map = sheetMap();
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    var sh = progressSheet(SpreadsheetApp.openById(map[c]));
    sh.getRange(1, 2, 1, PROGRESS_ITEMS.length).setValues([PROGRESS_ITEMS.map(function (it) { return it.label.toUpperCase(); })]);
  });
  markSummaryStale();
  Logger.log("Tajuk Progress dikemas kini.");
}

/** Sets a new random ADMIN code and prints it. Share it only with admins. */
function setKodAdmin() {
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var kod = "ADM-";
  for (var i = 0; i < 6; i++) kod += chars.charAt(Math.floor(Math.random() * chars.length));
  PropertiesService.getScriptProperties().setProperty("KOD_ADMIN", kod);
  Logger.log("Kod admin baru: " + kod);
}

/** Sets a new random access code and prints it. Share it only with the team that fills the form. */
function setKodAkses() {
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var kod = "";
  for (var i = 0; i < 8; i++) kod += chars.charAt(Math.floor(Math.random() * chars.length));
  PropertiesService.getScriptProperties().setProperty("KOD_AKSES", kod);
  Logger.log("Kod akses baru: " + kod);
}

/** Prints which sheet each cawangan uses. */
function showCawanganSheets() {
  var map = sheetMap();
  Logger.log(CAWANGAN.map(function (c) {
    return c + ": " + (map[c] ? "https://docs.google.com/spreadsheets/d/" + map[c] : "(belum ada)");
  }).join("\n"));
}

// ---------- CRM checklist: 17 ticks → 20 ticks (migration 007, 2026-11-28) ----------
// The new list follows the "[TEMPLATE] SEKOLAH_PIC" sheet: L1 = 4, L2 = 3, L3 = 5, L4 = 4, L5 = 4 (columns N..AG).
// crm20Check() only reports; crm20Migrate() rewrites row 2 of every school tab (and the template), adds the
// three columns AE..AG with the look of AD, and carries each old tick to the new item with the same meaning.
// The old ticks are first copied to a hidden "_crm17_backup" tab in each cawangan sheet.
var CRM_OLD = [
  "Sudah ada nombor telefon cikgu/admin untuk di CRM",
  "Sudah mula untuk CRM melalui PM atau berjumpa",
  "Sudah ada pertemuan santai/rasmi",
  "Senang untuk berurusan (respon ws kurang 1 hari)",
  "Cikgu/Admin hanya merespon pada waktu pejabat/hari minggu",
  "Mula update berkenaan kampus kepada kita",
  "Mula berkongsi berkenaan keluarga/keadaan sekeliling dia",
  "Boleh dihubungi walaupun di luar waktu pejabat atau pada hujung minggu",
  "Tiada masalah untuk pertemuan seterusnya",
  "Mula beri hadiah/cenderamata kepada pihak kita",
  "Tiada masalah nak angkat call jika nak berurusan/tanya sesuatu",
  "Mudah untuk ziarah silaturahim",
  "Bersetuju untuk berkolaborasi untuk program/projek YOSH/MyFundAction secara bersurat (hitam putih)",
  "Memberikan projek kampus untuk ikhwah akhwat terlibat",
  "Dapat pertemuan secara bulanan",
  "Mula meminta pendapat daripada kita",
  "Boleh ziarah santai (eg: ziarah rumah, makan-makan bersama)"
];
// [label, index in CRM_OLD whose tick carries over, or -1 = new item, starts empty]
var CRM_NEW = [
  ["Sudah ada nombor telefon untuk di CRM", 0],
  ["Sudah mula untuk CRM (PM/Call)", 1],
  ["Memperkenalkan wajihah amal kepada cikgu", -1],
  ["Sudah add friend cikgu di Facebook", -1],
  ["Boleh berurusan (cikgu respon mesej dalam 24 jam)", 3],
  ["Boleh mendapatkan respon pada working hours / weekdays", 4],
  ["Sudah ada pertemuan santai/rasmi (F2F) 2x", 2],
  ["Dapat kenal lebih dekat family background (CRM informal)", 6],
  ["Dapat tahu berkenaan masalah atau isu semasa sekolah/pelajar melalui cikgu", 5],
  ["Tiada masalah untuk setup pertemuan bila-bila masa", 8],
  ["Mula beri hadiah/cenderamata kepada pihak kita", 9],
  ["Cikgu mula minta pendapat daripada kita", 15],
  ["Post poster program di sosmed (FB, WhatsApp, story dll.)", -1],
  ["Cikgu buat dan kongsi video testimoni feedback tentang kita", -1],
  ["Cikgu cerita tentang kita pada guru-guru lain", -1],
  ["Cikgu beri galakan kepada guru untuk hadir program", -1],
  ["Offer program/projek pada YOSH MyFundAction (hitam putih)", 12],
  ["Cikgu memperkenalkan kita secara rasmi kepada PIBG / KISB / Alumni Muafakat", -1],
  ["Jemputan ke program rasmi sekolah (Raya, ambil result SPM, hari bertemu pelanggan)", -1],
  ["Dijemput datang ke rumah cikgu (cth: ziarah rumah, makan bersama)", 16]
];
var CRM_CHECK_FIRST = 14, CRM_OLD_LAST = 30, CRM_NEW_LAST = 33;   // N, AD, AG
function crmNorm_(s) { return text(s).toLowerCase().replace(/\s+/g, " "); }

// One school-format tab: which layout it has, and whether AE..AG (rows 1..end of CRM) are free.
function crmTabState_(sh) {
  var m = markers(sh);
  var end = m.crmEnd;
  var head = sh.getRange(2, CRM_CHECK_FIRST, 1, CRM_NEW_LAST - CRM_CHECK_FIRST + 1).getDisplayValues()[0].map(crmNorm_);
  var oldOk = CRM_OLD.every(function (l, i) { return head[i] === crmNorm_(l); });
  var newOk = CRM_NEW.every(function (l, i) { return head[i] === crmNorm_(l[0]); });
  var ext = sh.getRange(1, CRM_OLD_LAST + 1, end, CRM_NEW_LAST - CRM_OLD_LAST), extF = ext.getFormulas(), sample = [];
  ext.getDisplayValues().forEach(function (r, i) { r.forEach(function (v, j) {
    if ((text(v) !== "" || extF[i][j]) && sample.length < 6)
      sample.push(sh.getRange(i + 1, CRM_OLD_LAST + 1 + j).getA1Notation() + "=" + (extF[i][j] || text(v)).slice(0, 60));
  }); });
  var extra = sample.length > 0;
  var merges = sh.getRange(1, CRM_OLD_LAST, end, 2).getMergedRanges()
    .filter(function (mr) { return mr.getLastColumn() > CRM_OLD_LAST; }).map(function (mr) { return mr.getA1Notation(); });
  return { layout: newOk ? "20" : oldOk ? "17" : "lain", crmEnd: end, aeagUsed: extra, aeagSample: sample, mergesPastAD: merges,
           head: oldOk || newOk ? null : head.slice(0, 17) };
}
function crmTabs_(ss) {
  var names = schoolNames(ss);
  if (ss.getSheetByName(TEMPLATE) && names.indexOf(TEMPLATE) < 0) names.push(TEMPLATE);
  return names;
}

// Read-only report (Logger): run from the editor before crm20Migrate().
function crm20Check() {
  var map = sheetMap(), out = {};
  Object.keys(map).forEach(function (c) {
    var ss = SpreadsheetApp.openById(map[c]), tabs = {}, formulas = [];
    crmTabs_(ss).forEach(function (n) {
      try { tabs[n] = crmTabState_(ss.getSheetByName(n)); } catch (e) { tabs[n] = { error: String(e.message || e) }; }
    });
    // formulas in other tabs that read the school tabs' checklist columns
    ss.getSheets().forEach(function (sh) {
      if (tabs[sh.getName()] || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return;
      var f = sh.getRange(1, 1, Math.min(sh.getLastRow(), 60), Math.min(sh.getLastColumn(), 40)).getFormulas();
      f.forEach(function (r, i) { r.forEach(function (v, j) {
        if (v && /AD\b|AD\d|:AD|MAKEARRAY/i.test(v) && formulas.length < 10) formulas.push(sh.getName() + "!" + sh.getRange(i + 1, j + 1).getA1Notation() + " " + v);
      }); });
    });
    var count = { "17": 0, "20": 0, lain: 0, error: 0 };
    Object.keys(tabs).forEach(function (n) { count[tabs[n].error ? "error" : tabs[n].layout]++; });
    out[c] = { count: count, tabs: tabs, formulas: formulas };
  });
  Logger.log(JSON.stringify(out, null, 1));
  return out;
}

// The read-only "CRM" summary tab (formula in A2 that stacks B3:AD of every school tab): read B3:AG instead,
// and row 1 titles of the checklist (columns M..AC there = N..AD of a school tab) become the 20 new ones.
function crmSummaryTab20_(ss) {
  var sh = ss.getSheetByName("CRM");
  if (!sh) return "tiada";
  var cell = sh.getRange("A2"), f = cell.getFormula();
  if (!f || f.indexOf("!B3:AD") < 0) return f.indexOf("!B3:AG") > -1 ? "sudah B3:AG" : "formula lain, tidak diubah";
  var nf = f.replace("!B3:AD", "!B3:AG").replace("MAKEARRAY(1, 30,", "MAKEARRAY(1, 33,").replace("COLUMNS(hit_) < 29", "COLUMNS(hit_) < 32");
  var first = 13;   // output: Sekolah, B, D..M (C left out), then the checklist from column 13
  var head = sh.getRange(1, first, 1, 17).getDisplayValues()[0].map(crmNorm_);
  var titlesOk = CRM_OLD.every(function (l, i) { return head[i] === crmNorm_(l); });
  sh.insertColumnsAfter(first + 16, 3);
  sh.getRange(1, first + 16, sh.getMaxRows(), 1).copyTo(sh.getRange(1, first + 17, sh.getMaxRows(), 3), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  for (var k = 1; k <= 3; k++) sh.setColumnWidth(first + 16 + k, sh.getColumnWidth(first + 16));
  if (titlesOk) sh.getRange(1, first, 1, 20).setValues([CRM_NEW.map(function (x) { return x[0]; })]);
  cell.setFormula(nf);
  return "formula B3:AG" + (titlesOk ? ", tajuk dikemas kini" : ", tajuk baris 1 tidak sepadan (tidak diubah)");
}

// Rewrites every 17-tick school tab to the 20-tick layout: inserts 3 columns after AD, copies its look,
// writes the new titles and carries the old ticks over. Tabs already on 20, or not the expected 17-tick
// layout, are left alone and listed in the log.
function crm20Migrate() {
  var map = sheetMap(), log = [];
  Object.keys(map).forEach(function (c) {
    var ss = SpreadsheetApp.openById(map[c]);
    var bk = ss.getSheetByName("_crm17_backup");
    if (!bk) {
      bk = ss.insertSheet("_crm17_backup");
      bk.getRange(1, 1, 1, 4).setValues([["Tab", "Baris", "17 tick lama (N..AD)", "Disalin"]]);
      bk.hideSheet();
    }
    crmTabs_(ss).forEach(function (n) {
      var sh = ss.getSheetByName(n), st;
      try { st = crmTabState_(sh); } catch (e) { log.push(c + " / " + n + ": dilangkau (" + (e.message || e) + ")"); return; }
      if (st.layout !== "17") { log.push(c + " / " + n + ": dilangkau (susunan " + st.layout + ")"); return; }
      if (st.mergesPastAD.length) { log.push(c + " / " + n + ": dilangkau (sel gabung merentas AD/AE)"); return; }
      var end = st.crmEnd, nRows = end - 2, w = CRM_NEW_LAST - CRM_CHECK_FIRST + 1;
      var old = sh.getRange(3, CRM_CHECK_FIRST, nRows, 17).getValues();
      // backup
      var stamp = new Date(), rows = [];
      old.forEach(function (r, i) {
        if (r.some(function (v) { return typeof v === "boolean"; }))
          rows.push([n, i + 3, r.map(function (v) { return v === true ? "1" : v === false ? "0" : "-"; }).join(""), stamp]);
      });
      if (rows.length) bk.getRange(bk.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
      // three new columns after AD (what was to the right, e.g. the "MOM Mingguan" block in AF, moves 3 right),
      // with the look of AD (rows 1..end of CRM) and its width
      sh.insertColumnsAfter(CRM_OLD_LAST, CRM_NEW_LAST - CRM_OLD_LAST);
      var ad = sh.getRange(1, CRM_OLD_LAST, end, 1), ae = sh.getRange(1, CRM_OLD_LAST + 1, end, 3);
      ad.copyTo(ae, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      ad.copyTo(ae, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
      for (var k = 1; k <= 3; k++) sh.setColumnWidth(CRM_OLD_LAST + k, sh.getColumnWidth(CRM_OLD_LAST));
      // headings above the checklist that end at AD (e.g. "KPI CRM" in row 1) now end at AG
      sh.getRange(1, COL.KPI, 2, CRM_OLD_LAST - COL.KPI + 1).getMergedRanges().forEach(function (mr) {
        if (mr.getLastColumn() !== CRM_OLD_LAST || mr.getRow() > 2) return;
        var r0 = mr.getRow(), c0 = mr.getColumn(), h = mr.getNumRows();
        mr.breakApart();
        sh.getRange(r0, c0, h, CRM_NEW_LAST - c0 + 1).merge();
      });
      // row 2 titles, then the ticks
      sh.getRange(2, CRM_CHECK_FIRST, 1, w).setValues([CRM_NEW.map(function (x) { return x[0]; })]);
      var out = old.map(function (r) {
        var person = r.some(function (v) { return typeof v === "boolean"; });
        return CRM_NEW.map(function (x) { return person ? (x[1] >= 0 ? r[x[1]] === true : false) : ""; });
      });
      sh.getRange(3, CRM_CHECK_FIRST, nRows, w).setValues(out);
      log.push(c + " / " + n + ": siap (" + rows.length + " orang)");
    });
    log.push(c + " / tab CRM: " + crmSummaryTab20_(ss));
  });
  SpreadsheetApp.flush();
  bumpData();
  markSummaryStale();
  Logger.log(log.join("\n"));
  return log;
}

// ---------- CRM: Tarikh Lahir column (migration 008, 2026-11-28) ----------
// Inserts one column after AG (the last checklist tick) in every school tab and the template: AH = "Tarikh Lahir",
// date cells with the look of K (Plan Tarikh, a date column). What was to the right (the spacer and the
// "MOM Mingguan" block) moves one column right. Tabs that already have it, or are not on the 20-tick layout, are
// skipped. Run once from the editor, then deploy (COL.BIRTH = 34).
function crmBirthdayAdd() {
  var map = sheetMap(), log = [];
  Object.keys(map).forEach(function (c) {
    var ss = SpreadsheetApp.openById(map[c]);
    crmTabs_(ss).forEach(function (n) {
      var sh = ss.getSheetByName(n), st;
      if (crmNorm_(sh.getRange(2, COL.BIRTH).getDisplayValue()) === "tarikh lahir") { log.push(c + " / " + n + ": sudah ada"); return; }
      try { st = crmTabState_(sh); } catch (e) { log.push(c + " / " + n + ": dilangkau (" + (e.message || e) + ")"); return; }
      if (st.layout !== "20") { log.push(c + " / " + n + ": dilangkau (susunan " + st.layout + ")"); return; }
      var end = st.crmEnd;
      // Where is "MOM Mingguan" (row 1)? AI = column not inserted yet; AJ = inserted by a run that stopped
      // half way (only the title and format are missing). Anything else: leave the tab alone.
      var mom = crmNorm_(sh.getRange(1, COL.BIRTH + 2).getDisplayValue()), momBefore = crmNorm_(sh.getRange(1, COL.BIRTH + 1).getDisplayValue());
      if (momBefore.indexOf("mom mingguan") === 0) sh.insertColumnsAfter(CRM_NEW_LAST, 1);
      else if (mom.indexOf("mom mingguan") !== 0) { log.push(c + " / " + n + ": dilangkau (MOM Mingguan tidak di AI/AJ)"); return; }
      var k = sh.getRange(2, COL.KPI_DATE, end - 1, 1), ah = sh.getRange(2, COL.BIRTH, end - 1, 1);
      k.copyTo(ah, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      k.copyTo(ah, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
      sh.getRange(1, CRM_NEW_LAST).copyTo(sh.getRange(1, COL.BIRTH), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.setColumnWidth(COL.BIRTH, Math.max(sh.getColumnWidth(COL.KPI_DATE), 110));
      sh.getRange(2, COL.BIRTH).setValue("Tarikh Lahir");
      if (end > 2) sh.getRange(3, COL.BIRTH, end - 2, 1).setNumberFormat("d/m/yyyy");
      log.push(c + " / " + n + ": siap");
    });
  });
  SpreadsheetApp.flush();
  bumpData();
  markSummaryStale();
  Logger.log(log.join("\n"));
  return log;
}

// ---------- CRM: 6 Sigma column (migration 009, 2026-12-28) ----------
// Inserts one column after AH (Tarikh Lahir) in every school tab and the template: AI = "6 Sigma", free text with
// the look of L (Nota). The spacer and the "MOM Mingguan" block move one column right (MOM now in AK). Tabs that
// already have it, or do not have Tarikh Lahir in AH, are skipped. Run once from the editor, BEFORE deploying.
function isSigmaHead_(row2) { return crmNorm_(row2[COL.SIGMA - 1]) === "6 sigma"; }
function crmSigmaAdd() {
  var map = sheetMap(), log = [];
  Object.keys(map).forEach(function (c) {
    var ss = SpreadsheetApp.openById(map[c]);
    crmTabs_(ss).forEach(function (n) {
      var sh = ss.getSheetByName(n), st, at = c + " / " + n + ": ";
      if (!sh) { log.push(at + "dilangkau (tab tiada)"); return; }
      if (crmNorm_(sh.getRange(2, COL.SIGMA).getDisplayValue()) === "6 sigma") { log.push(at + "sudah ada"); return; }
      if (crmNorm_(sh.getRange(2, COL.BIRTH).getDisplayValue()) !== "tarikh lahir") { log.push(at + "dilangkau (tiada Tarikh Lahir di AH)"); return; }
      try { st = crmTabState_(sh); } catch (e) { log.push(at + "dilangkau (" + (e.message || e) + ")"); return; }
      if (st.layout !== "20") { log.push(at + "dilangkau (susunan " + st.layout + ")"); return; }
      // MOM Mingguan (row 1): AJ = not inserted yet; AK = inserted by a run that stopped half way
      var wide = sh.getMaxColumns();
      var aj = wide > COL.SIGMA ? crmNorm_(sh.getRange(1, COL.SIGMA + 1).getDisplayValue()) : "";
      var ak = wide > COL.SIGMA + 1 ? crmNorm_(sh.getRange(1, COL.SIGMA + 2).getDisplayValue()) : "";
      if (aj.indexOf("mom mingguan") === 0) sh.insertColumnsAfter(COL.BIRTH, 1);
      else if (ak.indexOf("mom mingguan") !== 0) { log.push(at + "dilangkau (MOM Mingguan tidak di AJ/AK)"); return; }
      var end = st.crmEnd, nota = COL.KPI + 4;   // L
      var cells = sh.getRange(2, COL.SIGMA, end - 1, 1);
      sh.getRange(2, nota, end - 1, 1).copyTo(cells, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      cells.clearDataValidations();
      sh.getRange(1, COL.BIRTH).copyTo(sh.getRange(1, COL.SIGMA), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.setColumnWidth(COL.SIGMA, 220);
      sh.getRange(2, COL.SIGMA).setValue("6 Sigma").setNote("Siapa networking cikgu ini dan apa background mereka");
      log.push(at + "siap");
    });
  });
  SpreadsheetApp.flush();
  bumpData();
  markSummaryStale();
  Logger.log(log.join("\n"));
  return log;
}

// ---------- Log masuk Google (@yoshleader.com) for the user portal (2026-12-01) ----------
// Script properties: GOOGLE_CLIENT_ID (the OAuth web client ID, same as googleClientId in frontend config.js),
// GOOGLE_DOMAIN (default yoshleader.com). SESSION_SECRET is made on first use.
// Once GOOGLE_CLIENT_ID is set, the shared user code (KOD_AKSES) is no longer accepted, unless
// ALLOW_KOD_AKSES = 1. Admin and Tengah keep their own codes.
var SESSION_HOURS = 12;
function googleDomain_() { return (text(PropertiesService.getScriptProperties().getProperty("GOOGLE_DOMAIN")) || "yoshleader.com").toLowerCase(); }
function sessionSecret_() {
  var props = PropertiesService.getScriptProperties(), s = props.getProperty("SESSION_SECRET");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty("SESSION_SECRET", s); }
  return s;
}
function b64u_(bytesOrText) { return Utilities.base64EncodeWebSafe(bytesOrText).replace(/=+$/, ""); }
function sessionSign_(payload) { return b64u_(Utilities.computeHmacSha256Signature(payload, sessionSecret_())); }
// "g1.<payload>.<signature>", payload = base64url("email|expiry ms")
function makeSession_(email) {
  var payload = b64u_(email + "|" + (Date.now() + SESSION_HOURS * 3600000));
  return "g1." + payload + "." + sessionSign_(payload);
}
// The email of a valid, unexpired session, or "".
function sessionEmail_(k) {
  var p = String(k || "").split(".");
  if (p.length !== 3 || p[0] !== "g1" || sessionSign_(p[1]) !== p[2]) return "";
  var raw;
  try { raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(p[1] + "==".slice(0, (4 - p[1].length % 4) % 4))).getDataAsString(); } catch (e) { return ""; }
  var parts = raw.split("|");
  if (parts.length !== 2 || +parts[1] < Date.now()) return "";
  return parts[0];
}
/** body: { idt } — the Google ID token from the "Log masuk dengan Google" button. */
function googleLogin(idt) {
  var props = PropertiesService.getScriptProperties();
  var clientId = text(props.getProperty("GOOGLE_CLIENT_ID"));
  if (!clientId) throw new Error("Log masuk Google belum disediakan oleh pentadbir.");
  var r = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(text(idt)), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error("Log masuk Google tidak sah. Cuba lagi.");
  var t = JSON.parse(r.getContentText());
  var email = text(t.email).toLowerCase(), dom = googleDomain_();
  if (t.aud !== clientId) throw new Error("Log masuk Google tidak sah. Cuba lagi.");
  if (String(t.email_verified) !== "true") throw new Error("Email Google belum disahkan.");
  if (+t.exp * 1000 < Date.now()) throw new Error("Log masuk Google sudah tamat. Cuba lagi.");
  if (email.slice(-(dom.length + 1)) !== "@" + dom || (t.hd && text(t.hd).toLowerCase() !== dom)) {
    throw new Error("Hanya akaun @" + dom + " boleh log masuk. Anda log masuk sebagai " + email + ".");
  }
  return { ok: true, role: "user", kod: makeSession_(email), email: email, hours: SESSION_HOURS };
}

// ---------- Pentajmikan: AppSheet template (one-time setup, 2026-12-01) ----------
// Run pentajmikanTemplate() once from the editor: it makes a new spreadsheet "Pentajmikan (AppSheet)" with
//   DATA     one row per mutarobbi, the columns of the PANTAI TIMUR tab of "TDS 26/27 PENGUMPULAN" plus
//            ID, CAWANGAN, DIKEMAS KINI OLEH, DIKEMAS KINI (for AppSheet)
//   SENARAI  the dropdown choices, copied from the dropdowns in PANTAI TIMUR (no student data is copied)
// The new sheet's URL is logged and kept in the script property PENTAJMIKAN_SHEET.
var PJ_SOURCE = "1-F7P8_0hS4-VhCPpe2TVS8-MCPZrSmzzTXt8Xi9vcho", PJ_SOURCE_TAB = "PANTAI TIMUR";
// [title in DATA, column in PANTAI TIMUR it comes from ("" = new), kind]
var PJ_COLS = [
  ["ID", "", "id"], ["CAWANGAN", "A", "list"], ["NAMA M", "B", ""], ["NAMA MT", "C", ""],
  ["TIMEFRAME", "D", "date"], ["FORM", "E", "list"], ["GENDER", "F", "list"], ["NO TELEFON", "G", "phone"],
  ["JENIS SEKOLAH", "H", "list"], ["NAMA SEKOLAH", "I", ""], ["JAWATAN", "J", "list"],
  ["PENGLIBATAN DALAM SEKOLAH", "K", "multi"], ["JENIS PENTAJMIKAN", "L", "list"], ["NEGERI", "M", "list"],
  ["DAERAH", "N", ""], ["NAMA IBU", "O", ""], ["NO IBU", "P", "phone"], ["PEKERJAAN IBU", "Q", ""],
  ["NAMA BAPA", "R", ""], ["NO BAPA", "S", "phone"], ["PEKERJAAN BAPA", "T", ""],
  ["PERSONAL TOUCH ('JAMAIE)", "U", ""], ["PERSONAL TOUCH (PERSONAL)", "V", ""], ["END UP", "W", "list"],
  ["DIKEMAS KINI OLEH", "", "email"], ["DIKEMAS KINI", "", "datetime"]
];
// The choices of the first dropdown found in a source column (rows 2..60).
function pjChoices_(sh, letter) {
  var col = sh.getRange(letter + "1").getColumn(), n = Math.min(Math.max(sh.getLastRow(), 2), 60) - 1;
  var dvs = sh.getRange(2, col, n, 1).getDataValidations(), out = [];
  for (var i = 0; i < dvs.length && !out.length; i++) {
    var dv = dvs[i][0];
    if (!dv) continue;
    var t = dv.getCriteriaType(), v = dv.getCriteriaValues();
    if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) out = (v[0] || []).map(text);
    else if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE && v[0]) {
      out = v[0].getDisplayValues().map(function (r) { return text(r[0]); });
    }
  }
  return out.filter(function (x, i, a) { return x && a.indexOf(x) === i; });
}
function pentajmikanTemplate() {
  var src = SpreadsheetApp.openById(PJ_SOURCE).getSheetByName(PJ_SOURCE_TAB);
  if (!src) throw new Error("Tab " + PJ_SOURCE_TAB + " tidak dijumpai.");
  var ss = SpreadsheetApp.create("Pentajmikan (AppSheet)");
  var data = ss.getSheets()[0].setName("DATA");
  var list = ss.insertSheet("SENARAI");
  var n = PJ_COLS.length, maxRows = 1000;
  if (data.getMaxColumns() < n) data.insertColumnsAfter(data.getMaxColumns(), n - data.getMaxColumns());
  data.getRange(1, 1, 1, n).setValues([PJ_COLS.map(function (c) { return c[0]; })])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setWrap(true).setVerticalAlignment("middle");
  data.setFrozenRows(1);
  var lc = 0, log = [];
  PJ_COLS.forEach(function (c, i) {
    var col = i + 1, body = data.getRange(2, col, maxRows - 1, 1);
    if (c[2] === "phone") body.setNumberFormat("@");
    if (c[2] === "date") body.setNumberFormat("d/m/yyyy");
    if (c[2] === "datetime") body.setNumberFormat("d/m/yyyy h:mm");
    if (c[2] !== "list" && c[2] !== "multi") return;
    var choices = c[0] === "CAWANGAN" ? CAWANGAN.slice() : pjChoices_(src, c[1]);
    if (!choices.length) log.push(c[0] + ": tiada dropdown dalam " + PJ_SOURCE_TAB + " (isi sendiri dalam SENARAI)");
    lc++;
    list.getRange(1, lc).setValue(c[0]).setFontWeight("bold");
    if (choices.length) list.getRange(2, lc, choices.length, 1).setValues(choices.map(function (x) { return [x]; }));
    log.push(c[0] + ": " + choices.length + " pilihan");
    if (c[2] === "list") {
      var rg = list.getRange(2, lc, Math.max(choices.length, 1) + 50, 1);   // room to add more choices
      body.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(rg, true).setAllowInvalid(true).build());
    }
  });
  data.autoResizeColumns(1, n);
  PropertiesService.getScriptProperties().setProperty("PENTAJMIKAN_SHEET", ss.getId());
  Logger.log(ss.getUrl() + "\n" + log.join("\n"));
  return ss.getUrl();
}

// ---------- Pentajmikan in the portal: one sheet per cawangan (2026-12-01) ----------
// Script property PENTAJMIKAN_SHEETS = {"TENGAH": "<sheet id>", ...}. pjSetupAll() makes the missing ones
// ("Pentajmikan <CAW>": tabs DATA + SENARAI, same columns as PJ_COLS without CAWANGAN) and fills the map.
// DATA: row 1 = titles, one mutarobbi per row from row 2. SENARAI: row 1 = a DATA title, below = its choices.
// Portal: GET action "pentajmikan" (readPentajmikan), POST "savePentajmikan" (savePentajmikan).
var PJ_KIND = { id: "id", date: "date", datetime: "stamp", email: "stamp", phone: "phone", list: "list", multi: "multi" };
var PJ_LONG = ["PERSONAL TOUCH ('JAMAIE)", "PERSONAL TOUCH (PERSONAL)"];
function pjCols_() { return PJ_COLS.filter(function (c) { return c[0] !== "CAWANGAN"; }); }
function pjSheets_() {
  var raw = PropertiesService.getScriptProperties().getProperty("PENTAJMIKAN_SHEETS");
  return raw ? JSON.parse(raw) : {};
}
function pjBook_(cawangan) {
  var c = text(cawangan).toUpperCase();
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + cawangan);
  var id = pjSheets_()[c];
  if (!id) throw new Error("Sheet Pentajmikan untuk " + c + " belum disediakan. Hubungi pentadbir.");
  return SpreadsheetApp.openById(id);
}
// Makes "Pentajmikan <CAW>" for every cawangan that has none yet. Run once from the editor (safe to re-run).
function pjSetupAll() {
  var src = SpreadsheetApp.openById(PJ_SOURCE).getSheetByName(PJ_SOURCE_TAB);
  var map = pjSheets_(), cols = pjCols_(), log = [], choices = {};
  cols.forEach(function (c) { if (c[2] === "list" || c[2] === "multi") choices[c[0]] = pjChoices_(src, c[1]); });
  CAWANGAN.forEach(function (caw) {
    if (map[caw]) { log.push(caw + ": sudah ada"); return; }
    var ss = SpreadsheetApp.create("Pentajmikan " + caw);
    var data = ss.getSheets()[0].setName("DATA"), list = ss.insertSheet("SENARAI");
    var n = cols.length;
    if (data.getMaxColumns() < n) data.insertColumnsAfter(data.getMaxColumns(), n - data.getMaxColumns());
    data.getRange(1, 1, 1, n).setValues([cols.map(function (c) { return c[0]; })])
      .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setWrap(true).setVerticalAlignment("middle");
    data.setFrozenRows(1);
    var lc = 0;
    cols.forEach(function (c, i) {
      var body = data.getRange(2, i + 1, 999, 1);
      if (c[2] === "phone") body.setNumberFormat("@");
      if (c[2] === "date") body.setNumberFormat("d/m/yyyy");
      if (c[2] === "datetime") body.setNumberFormat("d/m/yyyy h:mm");
      if (!choices[c[0]]) return;
      var ch = choices[c[0]];
      lc++;
      list.getRange(1, lc).setValue(c[0]).setFontWeight("bold");
      if (ch.length) list.getRange(2, lc, ch.length, 1).setValues(ch.map(function (x) { return [x]; }));
      if (c[2] === "list") {
        body.setDataValidation(SpreadsheetApp.newDataValidation()
          .requireValueInRange(list.getRange(2, lc, Math.max(ch.length, 1) + 50, 1), true).setAllowInvalid(true).build());
      }
    });
    data.autoResizeColumns(1, n);
    map[caw] = ss.getId();
    log.push(caw + ": " + ss.getUrl());
  });
  PropertiesService.getScriptProperties().setProperty("PENTAJMIKAN_SHEETS", JSON.stringify(map));
  Logger.log(log.join("\n"));
  return log;
}
// Column info for the portal: titles from row 1 of DATA (so a column added in the sheet still shows), kinds
// from PJ_COLS, choices from SENARAI.
function pjColumns_(ss) {
  var data = ss.getSheetByName("DATA"), list = ss.getSheetByName("SENARAI");
  if (!data) throw new Error("Tab DATA tiada dalam sheet Pentajmikan.");
  var heads = data.getRange(1, 1, 1, Math.max(data.getLastColumn(), 1)).getDisplayValues()[0].map(text);
  var opts = {};
  if (list && list.getLastRow() > 1) {
    var lv = list.getRange(1, 1, list.getLastRow(), Math.max(list.getLastColumn(), 1)).getDisplayValues();
    lv[0].forEach(function (h, j) {
      if (!text(h)) return;
      opts[crmNorm_(h)] = lv.slice(1).map(function (r) { return text(r[j]); }).filter(Boolean);
    });
  }
  var kinds = {};
  PJ_COLS.forEach(function (c) { kinds[crmNorm_(c[0])] = c[2]; });
  return heads.map(function (h, j) {
    if (!h) return null;
    var k = kinds[crmNorm_(h)] || "";
    var kind = PJ_KIND[k] || (PJ_LONG.indexOf(h) > -1 ? "long" : "text");
    return { c: j + 1, label: h, kind: kind, options: opts[crmNorm_(h)] || [] };
  }).filter(Boolean);
}
function pjCell_(col, raw, shown) {
  if (col.kind === "date") return raw instanceof Date ? iso(raw) : text(shown);
  if (col.kind === "stamp" && raw instanceof Date) return raw.toISOString();
  return text(shown);
}
function pjRows_(sh, cols) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  var w = cols[cols.length - 1].c;
  var raw = sh.getRange(2, 1, last - 1, w).getValues(), shown = sh.getRange(2, 1, last - 1, w).getDisplayValues();
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var v = cols.map(function (col) { return pjCell_(col, raw[i][col.c - 1], shown[i][col.c - 1]); });
    if (v.some(function (x) { return x !== ""; })) out.push({ r: i + 2, v: v });
  }
  return out;
}
function readPentajmikan(cawangan) {
  var ss = pjBook_(cawangan), cols = pjColumns_(ss);
  return { cawangan: text(cawangan).toUpperCase(), columns: cols, rows: pjRows_(ss.getSheetByName("DATA"), cols),
           sheetUrl: ss.getUrl() };
}
function pjToCell_(col, v) {
  if (col.kind === "date") {
    var m = text(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : safe(v);
  }
  return v == null ? "" : safe(v);
}
// body: { cawangan, edits: [{ r, c, old, val }], adds: [[values in column order]], del: [{ r, id }] }
// ID, DIKEMAS KINI OLEH and DIKEMAS KINI are filled in here; who = the Google email (or "kod admin").
function savePentajmikan(body, who) {
  var ss = pjBook_(body.cawangan), sh = ss.getSheetByName("DATA"), cols = pjColumns_(ss);
  var rows = pjRows_(sh, cols), byRow = {};
  rows.forEach(function (row) { byRow[row.r] = row; });
  var col = function (kind) { return cols.filter(function (c) { return c.kind === kind; }); };
  var idCol = col("id")[0], stamps = col("stamp");
  var whoCol = stamps.filter(function (c) { return /oleh/i.test(c.label); })[0], whenCol = stamps.filter(function (c) { return !/oleh/i.test(c.label); })[0];
  var now = new Date(), touched = {};
  (body.edits || []).forEach(function (ed) {
    var row = byRow[ed.r], j = -1;
    cols.forEach(function (c, k) { if (c.c === ed.c) j = k; });
    if (!row || j < 0) throw new Error("Data sudah berubah. Muat semula halaman.");
    if (cols[j].kind === "id" || cols[j].kind === "stamp") return;
    if (same(row.v[j], ed.val)) return;
    if (!same(row.v[j], ed.old)) throw new Error("Ada orang lain telah mengemas kini mutarobbi ini. Muat semula halaman dan cuba lagi.");
    sh.getRange(ed.r, ed.c).setValue(pjToCell_(cols[j], ed.val));
    touched[ed.r] = true;
  });
  Object.keys(touched).forEach(function (r) {
    if (whoCol) sh.getRange(+r, whoCol.c).setValue(who);
    if (whenCol) sh.getRange(+r, whenCol.c).setValue(now);
  });
  var adds = (body.adds || []).filter(function (vals) { return vals.some(function (v) { return text(v) !== ""; }); });
  if (adds.length) {
    var w = cols[cols.length - 1].c;
    var lines = adds.map(function (vals) {
      var line = [];
      for (var c = 1; c <= w; c++) line.push("");
      cols.forEach(function (cc, j) { line[cc.c - 1] = pjToCell_(cc, vals[j]); });
      if (idCol) line[idCol.c - 1] = Utilities.getUuid().slice(0, 8);
      if (whoCol) line[whoCol.c - 1] = who;
      if (whenCol) line[whenCol.c - 1] = now;
      return line;
    });
    sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, lines.length, w).setValues(lines);
  }
  // Delete: only the rows whose ID still matches (rows can move), bottom first
  (body.del || []).map(function (d) { return d; }).sort(function (a, b) { return b.r - a.r; }).forEach(function (d) {
    var row = byRow[d.r];
    if (!row || !idCol) throw new Error("Data sudah berubah. Muat semula halaman.");
    var idNow = row.v[cols.indexOf(idCol)];
    if (text(idNow) !== text(d.id)) throw new Error("Data sudah berubah. Muat semula halaman.");
    sh.deleteRow(d.r);
  });
  SpreadsheetApp.flush();
  return { ok: true, rows: pjRows_(sh, cols) };
}

// ---------- Pembinaan in the portal (2026-12-18) ----------
// The tarbiyah checklist of each mutarobbi, after the murabbi has met them in Pentajmikan. Items come from the
// KPI_LATEST tab of "TDS 25/26 PEMBINAAN PANTAI TIMUR": 35 KPI in 4 levels, each with the actions a murabbi can
// tick (several per KPI). Every action ticked = 1 point; the level follows that sheet's rule (pbLevel_).
// Data: tab "PEMBINAAN" in the cawangan's own "Pentajmikan <CAW>" spreadsheet (made on the first save), one row
// per mutarobbi, linked by the Pentajmikan ID. A KPI cell holds the ticked actions, one per line.
// Portal: GET "pembinaan" (readPembinaan), POST "savePembinaan" (savePembinaan).
var PB_TAB = "PEMBINAAN";
var PB_PASS = [6, 10, 7, 11];   // a level is passed with MORE than this many points
var PB_KPI = [
  [1, "Merespon M apabila dihubungi", ["Hubungi mutarobbi yang telah berdaftar, atau yang telah sertai program pertama",
    "Hubungi mutarobbi melalui call atau personal message"]],
  [1, "Kenal M", ["Buat LDK selepas program pentajmikan", "Cerita biodata Murobbi",
    "Poster mentoring untuk perkenalkan diri sebagai Mentor untuk perjumpaan pertama"]],
  [1, "Join Halaqah / program", ["Murobbi ajak mutarobbi sertai program yang diadakan oleh ikhwah akhwat"]],
  [1, "Tahu mengenai wajihah amal", ["Tunjukkan video MyFundAction, Instagram Yosh", "Mintak mutarobbi follow Instagram MyFundAction",
    "Kongsikan cerita-cerita bantuan MyFundAction di seluruh negara"]],
  [1, "Sudah diperkenalkan & mula buat mutaba'ah", ["Perkenalkan tentang mutabaah dalam sesi Mentoring / Halaqoh yang pertama",
    "Ceritakan kepentingan mutabaah"]],
  [1, "Sirah Para Sahabat", ["Ceritakan kehebatan minimum 2 orang para sahabat"]],

  [2, "Minta izin kalau tak dapat datang HQ / Mentoring", ["Bagi kefahaman pada mutarobbi untuk minta izin, bukan hanya maklum sahaja",
    "Puji mutarobbi yang minta izin dalam group"]],
  [2, "Kenal ikhwah akhwat minimum 5 orang", ["Integrasi Halaqah", "Integrasi Pengisian",
    "Bagi task untuk PM ikhwah akhwat yang dijemput supaya kenal dengan lebih dekat"]],
  [2, "Berbincang musykilah dengan M tentang permasalahan umum", ["Berkongsi dalam HQ tentang perkara yang mutarobbi tak tahu atau perkara yang baru",
    "Berikan amanah supaya mutarobbi dapat berbincang menyelesaikan tugasan yang diberi"]],
  [2, "Join HQ / program konsisten", ["Tekankan tentang kepentingan tarbiah", "Berbincang dan selesaikan masalah mutarobbi yang tidak konsisten"]],
  [2, "Mula mentajmik kawan-kawan", ["Beri kefahaman kepada mutarobbi mengenai kepentingan mengajak kawan", "Murobbi bimbing satu persatu"]],
  [2, "Hadir pertemuan offline di luar sekolah ketika outing", ["Beri kefahaman kepada mutarobbi", "Mutarobbi hadir"]],
  [2, "Advocate Murobbi kepada cikgu dan admin sekolah", ["Ajar untuk jumpa cikgu waktu lunch / masa free",
    "Ajar bawa buah tangan untuk cikgu, ajar MT untuk sebut nama M"]],
  [2, "Sebarkan artikel / fikrah dakwah di sekolah / task HQ L2", ["Ajar cara nak approach kawan dan bagi artikel",
    "Berikan tugasan sebarkan artikel dakwah untuk mentajmik"]],
  [2, "Ghazwul Fikr", ["Ceritakan kehebatan minimum 5 orang para sahabat sewaktu Mentoring / HQ", "Menggunakan bahan artikel sewaktu Mentoring / HQ"]],
  [2, "Artikel Lingkaran Keimanan", ["Ceritakan kehebatan minimum 5 orang para sahabat sewaktu Mentoring / HQ", "Menggunakan bahan artikel sewaktu Mentoring / HQ"]],

  [3, "Concern terhadap M (beri hadiah kepada M / tunggu M selepas HQ / dll.)", ["Analisa apa masalah mutarobbi",
    "Minta pengisi lain untuk ceritakan tentang pengorbanan dan kesusahan murobbi"]],
  [3, "Integrasi bersama ikhwah akhwat minima 10 orang (international & local)", ["Buat daurah gabungan bersama Murobbi / kader yang lain",
    "Bagi tugasan pada mutarobbi untuk contact ikhwah akhwat: sediakan contoh soalan yang boleh ditanya kepada ikhwah akhwat"]],
  [3, "Call / video call M untuk curhat", ["Beri pengisian tentang masalah mutarobbi berserta contoh yang sangat berkaitan dengan masalah mutarobbi",
    "Beri penekanan untuk sentiasa rujuk kepada Murobbi apabila menghadapi masalah yang ingin diselesaikan",
    "Apabila mutarobbi video call, berikan kepada mereka solusi yang sesuai mengikut kemampuan dan situasi mutarobbi"]],
  [3, "Hadir program offline bermalam (semasa cuti sekolah) yang dirancang Murobbi / Cawangan", ["Beri kefahaman kepada mutarobbi", "Mutarobbi hadir"]],
  [3, "Daftar dan mula berusaha mentajmik kawan ke program pentajmikan / pusat (LYF)", ["Done"]],
  [3, "Pernah join pengisian gabung", ["Rancang integrasi HQ / Mentoring atau program ikhwah akhwat lain", "Rancang daurah gabungan bersama Murobbi lain"]],
  [3, "Berjaya mentajmik kawan-kawan ke program pentajmikan / HQ L3", ["Beri kefahaman kepada mutarobbi mengenai kepentingan mengajak kawan",
    "Murobbi bimbing satu persatu langkah untuk mentajmik"]],
  [3, "Promosi program / media sosial dakwah kepada kawan-kawan / keluarga / masyarakat", ["Tunjukkan media sosial dakwah kepada mutarobbi semasa Mentoring / HQ",
    "Berikan pengarahan untuk mutarobbi sebarkan projek dakwah di Instagram, Facebook, TikTok, dll."]],
  [3, "Mula CRM dengan admin sekolah / cikgu sekolah untuk memperkenalkan wajihah amal", ["Bagi kefahaman kepentingan CRM cikgu untuk memperkenalkan wajihah amal",
    "Murobbi kirimkan hadiah untuk mutarobbi sampaikan kepada cikgu sekolah"]],

  [4, "Mampu menjalankan semua pengarahan Murobbi", ["Bantu mutarobbi apabila memberi pengarahan", "Pastikan respon mesej mutarobbi tidak lebih dari 1 jam",
    "Pantau setiap pengarahan yang diberi dan selesaikan masalah yang mutarobbi hadapi", "Berikan pengarahan yang mampu dilakukan oleh mutarobbi sekolah"]],
  [4, "Integrasi dengan ikhwah akhwat cawangan lain minimum 15 orang", ["Buat daurah gabungan bersama Murobbi / kader yang lain",
    "Bagi tugasan pada mutarobbi untuk contact ikhwah akhwat"]],
  [4, "Cerita tentang mentor / M kepada keluarga", ["Arahkan mutarobbi ceritakan pembaikan yang dah dibuat sepanjang ikut Mentoring / HQ bersama Murobbi",
    "Video call bersama mutarobbi dan minta mutarobbi memperkenalkan Murobbi pada keluarga"]],
  [4, "Mula set up taklim ke bawah (HQ sekolah / HQ kawan-kawan)", ["Murobbi memberi pendedahan cara jalankan Mentoring / HQ",
    "Ajar cara buat taklim bersama kawan-kawan dan junior sekolah", "Murobbi rancang daurah persediaan untuk mutarobbi"]],
  [4, "Menggerakkan program pentajmikan", ["Rancang program pentajmikan bersama-sama dengan mutarobbi"]],
  [4, "Aktif mempromosikan program dakwah (buat channel sendiri, cth: tadabbur brother, the hawa, dll.)",
    ["Tunjukkan media sosial dakwah kepada mutarobbi semasa Mentoring / HQ dan ceritakan projek-projek dakwah yang dijalankan",
     "Berikan pengarahan untuk mutarobbi sebarkan projek dakwah di Instagram, Facebook, TikTok, dll.",
     "Kongsikan projek dakwah, minta mutarobbi kongsikan pada keluarga dan sosial media"]],
  [4, "Berjaya CRM sekolah dan mendapatkan legaliti / program legal di sekolah / projek sekolah", ["Perkenalkan murobbi / ikhwah akhwat dekat admin / cikgu sekolah",
    "Minta CRM cikgu untuk buat program dan murobbi sebagai speaker", "Mutarobbi set up meeting bersama admin untuk bentang proposal",
    "CRM cikgu sekolah melalui program pentajmikan / umum yang dilaksanakan", "Murobbi kirimkan hadiah untuk mutarobbi sampaikan kepada cikgu sekolah"]],
  [4, "Konsisten mutabaah minimum 5", ["Berikan kefahaman kepentingan melakukan mutabaah setiap hari", "Buat sistem pantauan mutabaah"]],
  [4, "Kisah kepahlawanan para sahabat; tafsir surah an-Nas, al-Ikhlas, al-Falaq, al-Mukminun 1–12", ["Menyusun tugasan bedah buku & tafsir dalam halaqah"]],
  [4, "Madlul Asyahadatain", ["Menceritakan tentang bahan materi tarbiyah yang disediakan"]]
];
// Columns of the PEMBINAAN tab: who (copied from Pentajmikan when saved), the 35 KPI, points, level, stamps
var PB_INFO = ["ID MT", "NAMA MT", "NAMA M", "NAMA SEKOLAH", "FORM"];
var PB_TAIL = ["MARKAH L1", "MARKAH L2", "MARKAH L3", "MARKAH L4", "LEVEL", "DIKEMAS KINI OLEH", "DIKEMAS KINI"];
function pbHead_() {
  return PB_INFO.concat(PB_KPI.map(function (k) { return "L" + k[0] + " · " + k[1]; }), PB_TAIL);
}
// Points per level, counting only actions that are in that KPI's list (anything else typed in the sheet is kept
// but scores nothing). picks: [[action, …] per KPI, in PB_KPI order]
function pbScores_(picks) {
  var s = [0, 0, 0, 0];
  PB_KPI.forEach(function (k, i) {
    (picks[i] || []).forEach(function (a) { if (k[2].indexOf(a) > -1) s[k[0] - 1]++; });
  });
  return s;
}
// The KPI_LATEST rule: New / Level 1..4 / Level Final
function pbLevel_(s) {
  if (!s[0]) return "New";
  if (s[0] <= PB_PASS[0]) return "Level 1";
  if (s[1] <= PB_PASS[1]) return "Level 2";
  if (s[2] <= PB_PASS[2]) return "Level 3";
  if (s[3] <= PB_PASS[3]) return "Level 4";
  return "Level Final";
}
function pbSheet_(ss, create) {
  var sh = ss.getSheetByName(PB_TAB);
  if (sh || !create) return sh;
  var head = pbHead_();
  sh = ss.insertSheet(PB_TAB);
  if (sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, head.length).setValues([head])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setWrap(true).setVerticalAlignment("middle");
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  sh.getRange(2, PB_INFO.length + 1, sh.getMaxRows() - 1, PB_KPI.length).setWrap(true);
  sh.getRange(2, head.length, sh.getMaxRows() - 1, 1).setNumberFormat("d/m/yyyy h:mm");
  sh.setColumnWidths(PB_INFO.length + 1, PB_KPI.length, 220);
  return sh;
}
function pbSplit_(cell) { return String(cell || "").split(/\n/).map(text).filter(Boolean); }
function pbRows_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  var w = pbHead_().length;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, w).getValues(), out = [];
  v.forEach(function (r, i) {
    var id = text(r[0]);
    if (!id) return;
    var picks = PB_KPI.map(function (k, j) { return pbSplit_(r[PB_INFO.length + j]); });
    var s = pbScores_(picks), at = r[w - 1];
    out.push({ r: i + 2, id: id, nama: text(r[1]), murabbi: text(r[2]), sekolah: text(r[3]), form: text(r[4]),
               picks: picks, scores: s, level: pbLevel_(s), by: text(r[w - 2]),
               at: at instanceof Date ? at.toISOString() : text(at) });
  });
  return out;
}
function pbKpi_() {
  return { pass: PB_PASS, kpi: PB_KPI.map(function (k) { return { level: k[0], title: k[1], options: k[2] }; }) };
}
function readPembinaan(cawangan) {
  var ss = pjBook_(cawangan), out = pbKpi_();
  out.cawangan = text(cawangan).toUpperCase();
  out.rows = pbRows_(pbSheet_(ss, false)).map(function (row) { delete row.r; return row; });
  return out;
}
// body: { cawangan, id (Pentajmikan ID, or "r<row>" for a row that has none yet), picks: [[…] per KPI], at (the
// row's DIKEMAS KINI as read, "" for a new one) }. A Pentajmikan row without an ID gets one here.
function savePembinaan(body, who) {
  var ss = pjBook_(body.cawangan), data = ss.getSheetByName("DATA"), cols = pjColumns_(ss);
  var pjRows = pjRows_(data, cols), idJ = -1;
  cols.forEach(function (c, j) { if (c.kind === "id") idJ = j; });
  if (idJ < 0) throw new Error("Lajur ID tiada dalam sheet Pentajmikan.");
  var id = text(body.id), pj = null, m = id.match(/^r(\d+)$/);
  if (m) {
    pj = pjRows.filter(function (row) { return row.r === +m[1]; })[0];
    if (!pj || text(pj.v[idJ])) throw new Error("Data sudah berubah. Muat semula halaman.");
    id = Utilities.getUuid().slice(0, 8);
    data.getRange(pj.r, cols[idJ].c).setValue(id);
    pj.v[idJ] = id;
  } else {
    pj = pjRows.filter(function (row) { return text(row.v[idJ]) === id; })[0];
  }
  if (!pj) throw new Error("Mutarobbi ini tiada lagi dalam Pentajmikan. Muat semula halaman.");
  var val = function (label) {
    for (var j = 0; j < cols.length; j++) if (crmNorm_(cols[j].label) === crmNorm_(label)) return text(pj.v[j]);
    return "";
  };
  var picks = PB_KPI.map(function (k, i) {
    var got = (body.picks && body.picks[i]) || [];
    return k[2].filter(function (a) { return got.indexOf(a) > -1; });   // in list order, only known actions
  });
  var sh = pbSheet_(ss, true), have = pbRows_(sh).filter(function (row) { return row.id === id; })[0];
  if (have && text(have.at) !== text(body.at)) {
    throw new Error("Ada orang lain telah mengemas kini pembinaan mutarobbi ini. Muat semula halaman dan cuba lagi.");
  }
  if (!have && text(body.at)) throw new Error("Data sudah berubah. Muat semula halaman.");
  // actions typed by hand in the sheet that are not in the list are kept as they were
  var cells = PB_KPI.map(function (k, i) {
    var extra = have ? have.picks[i].filter(function (a) { return k[2].indexOf(a) < 0; }) : [];
    return picks[i].concat(extra).join("\n");
  });
  var s = pbScores_(picks), now = new Date();
  var line = [id, val("NAMA MT"), val("NAMA M"), val("NAMA SEKOLAH"), val("FORM")]
    .map(safe).concat(cells.map(safe), s, [pbLevel_(s), who, now]);
  var r = have ? have.r : Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(r, 1, 1, line.length).setValues([line]);
  SpreadsheetApp.flush();
  var out = readPembinaan(body.cawangan);
  out.id = id;
  return out;
}

// ---------- Unit Mutarabbi (admin dashboard, 2026-12-22) ----------
// GET "mutarabbiSummary" (admin only): one light row per mutarobbi of every cawangan, from Pentajmikan (DATA)
// and its Pembinaan (PEMBINAAN) row, without phone numbers or parents' details. The dashboard
// (src/features/mutarabbi/mutarabbi-admin.js) counts everything from these rows.
// Row: { id, nama, murabbi, sekolah, form, gender, jenis, endUp, sejak (TIMEFRAME), kemaskini,
//        level, scores, kpi ("0101…": a KPI with at least one action ticked), pbAt, gone (only in Pembinaan) }
function mtKpiBits_(picks) {
  return PB_KPI.map(function (k, i) {
    return k[2].some(function (a) { return (picks[i] || []).indexOf(a) > -1; }) ? "1" : "0";
  }).join("");
}
function mtCawangan_(caw) {
  var ss = pjBook_(caw), cols = pjColumns_(ss), at = {}, idJ = -1;
  cols.forEach(function (c, j) { at[crmNorm_(c.label)] = j; if (c.kind === "id") idJ = j; });
  var g = function (row, label) { var j = at[crmNorm_(label)]; return j == null ? "" : text(row.v[j]); };
  var pb = {}, seen = {}, people = [];
  pbRows_(pbSheet_(ss, false)).forEach(function (r) { pb[r.id] = r; });
  var addPb = function (p, b) {
    p.level = b.level; p.scores = b.scores; p.kpi = mtKpiBits_(b.picks); p.pbAt = b.at;
  };
  pjRows_(ss.getSheetByName("DATA"), cols).forEach(function (row) {
    var nama = g(row, "NAMA MT");
    if (!nama) return;
    var id = idJ > -1 && text(row.v[idJ]) ? text(row.v[idJ]) : "r" + row.r;
    var p = { id: id, nama: nama, murabbi: g(row, "NAMA M"), sekolah: g(row, "NAMA SEKOLAH"), form: g(row, "FORM"),
              gender: g(row, "GENDER"), jenis: g(row, "JENIS PENTAJMIKAN"), endUp: g(row, "END UP"),
              sejak: g(row, "TIMEFRAME"), kemaskini: g(row, "DIKEMAS KINI") };
    if (pb[id]) { seen[id] = true; addPb(p, pb[id]); }
    people.push(p);
  });
  Object.keys(pb).forEach(function (id) {
    if (seen[id]) return;
    var b = pb[id], p = { id: id, nama: b.nama, murabbi: b.murabbi, sekolah: b.sekolah, form: b.form, gone: true };
    addPb(p, b);
    people.push(p);
  });
  return { id: caw, people: people, sheetUrl: ss.getUrl() };
}
function mutarabbiSummary() {
  var map = pjSheets_(), out = pbKpi_();
  out.cawangan = []; out.errors = [];
  CAWANGAN.forEach(function (c) {
    if (!map[c]) return;
    try { out.cawangan.push(fileCached_("mts", c, map[c], function () { return mtCawangan_(c); })); }
    catch (e) { out.errors.push(c + ": " + String(e && e.message || e)); }
  });
  return out;
}

// ---------- Profil pengguna (2026-12-01) ----------
// What each member says about themself on the portal's Profil page, one row per Google email, in the tab
// "Profil Pengguna" of the TENGAH sheet (made on first save). The schools they serve (one or more) sit in
// one cell, one per line as "CAWANGAN | Nama penuh | Singkatan | Tugas | Peranan". Only Google sign-in
// sessions have an email; code logins get { email: "" }.
var PROFILE_TAB = "Profil Pengguna";
var PROFILE_HEAD = ["Email", "Nama Google", "Nama penuh", "Nama singkatan", "Cawangan alumni",
                    "Sekolah alumni", "Singkatan sekolah alumni", "Sekolah diamanahkan", "Dikemas kini", "Username Telegram",
                    "No. telefon", "Tarikh lahir"];   // the last two since 2026-12-29
// No. telefon and Tarikh lahir go only to the member themself (GET profile); admins see them in the spreadsheet.
var PROFILE_TUGAS = ["Murabbi Sekolah", "PR Officer"];
var PROFILE_PERANAN = ["Ahli biasa", "Mas'ul"];   // only for Tugas "Murabbi Sekolah"
var PROFILE_MAX_SEKOLAH = 5;
// Since 2 Dec 2026 the profiles live in their own spreadsheet "Database Profil Pengguna" (script property
// PROFILE_SHEET, made by profileSetup()). Until that has been run, the old tab in the TENGAH sheet is used.
var PROFILE_TITLE = "Database Profil Pengguna";
function profileBook_() {
  var id = PropertiesService.getScriptProperties().getProperty("PROFILE_SHEET");
  return id ? SpreadsheetApp.openById(id) : null;
}
function profileFileId_() {
  return PropertiesService.getScriptProperties().getProperty("PROFILE_SHEET") || sheetMap().TENGAH;
}
function profileHead_(sh) {
  sh.getRange(1, 1, 1, PROFILE_HEAD.length).setValues([PROFILE_HEAD])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setVerticalAlignment("middle");
  sh.setFrozenRows(1);
  sh.getRange("H:H").setWrap(true);
  sh.getRange("I:I").setNumberFormat("d/m/yyyy h:mm");
}
function profileSheet_(create) {
  var ss = profileBook_() || book("TENGAH"), sh = ss.getSheetByName(PROFILE_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(PROFILE_TAB);
  profileHead_(sh);
  return sh;
}
/**
 * Run once from the editor: makes the spreadsheet "Database Profil Pengguna", copies every row of the old
 * "Profil Pengguna" tab of the TENGAH sheet into it, and points the portal at it (script property PROFILE_SHEET).
 * The old tab is left as it was (delete it by hand once the new sheet looks right). Safe to re-run: when
 * PROFILE_SHEET is already set it only logs the link.
 */
function profileSetup() {
  var props = PropertiesService.getScriptProperties();
  var have = profileBook_();
  if (have) { Logger.log("Sudah ada: " + have.getUrl()); return have.getUrl(); }
  var ss = SpreadsheetApp.create(PROFILE_TITLE);
  var sh = ss.getSheets()[0].setName(PROFILE_TAB);
  profileHead_(sh);
  var old = book("TENGAH").getSheetByName(PROFILE_TAB), n = 0;
  if (old && old.getLastRow() > 1) {
    var rows = old.getRange(2, 1, old.getLastRow() - 1, PROFILE_HEAD.length).getValues()
      .filter(function (r) { return text(r[0]); });
    if (rows.length) sh.getRange(2, 1, rows.length, PROFILE_HEAD.length).setValues(rows);
    n = rows.length;
  }
  sh.autoResizeColumns(1, PROFILE_HEAD.length - 2);
  props.setProperty("PROFILE_SHEET", ss.getId());
  SpreadsheetApp.flush();
  Logger.log(PROFILE_TITLE + ": " + ss.getUrl() + " (" + n + " profil disalin)");
  return ss.getUrl();
}
function profileRow_(sh, email) {
  if (!sh || sh.getLastRow() < 2) return 0;
  var col = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) if (text(col[i][0]).toLowerCase() === email) return i + 2;
  return 0;
}
function readProfile(email) {
  email = text(email).toLowerCase();
  var out = { email: email, namaPenuh: "", namaSingkatan: "", telegram: "",
              telefon: "", tarikhLahir: "",
              alumni: { cawangan: "", penuh: "", singkatan: "" }, sekolah: [],
              options: { tugas: PROFILE_TUGAS, peranan: PROFILE_PERANAN, cawangan: CAWANGAN, maxSekolah: PROFILE_MAX_SEKOLAH } };
  if (!email) return out;
  var sh = profileSheet_(false), r = profileRow_(sh, email);
  if (!r) return out;
  var v = sh.getRange(r, 1, 1, Math.min(PROFILE_HEAD.length, sh.getMaxColumns())).getDisplayValues()[0];
  out.namaPenuh = text(v[2]); out.namaSingkatan = text(v[3]); out.telegram = text(v[9]).replace(/^@+/, "");
  out.alumni = { cawangan: text(v[4]), penuh: text(v[5]), singkatan: text(v[6]) };
  out.sekolah = profileSchools_(v[7]);
  out.telefon = text(v[10]); out.tarikhLahir = text(v[11]);
  return out;
}
/** The "Sekolah diamanahkan" cell, one school per line: CAWANGAN | Nama penuh | Singkatan | Tugas | Peranan */
// ---------- Planning ikut sekolah (2026-12-28) ----------
// One weekly plan per school (portal page /planning, also opened from the school's page; admin: Unit Murabbi →
// Planning Murabbi). One row per week in the tab "PLANNING SEKOLAH" of "Database Profil Pengguna", made on the
// first save. Like the other school data, every member can read and change every school's plan; DIKEMAS KINI OLEH
// keeps who did it. GET "planning" (one cawangan), POST "savePlanning" / "deletePlanning", GET "planningSummary" (admin).
var PN_TAB = "PLANNING SEKOLAH";
var PN_HEAD = ["ID", "CAWANGAN", "SEKOLAH", "WEEK", "TARIKH", "PIC", "TEMA", "PENGISI", "TANAM PANCANG", "GAME", "CTA",
               "UPDATE", "DIKEMAS KINI OLEH", "DIKEMAS KINI"];
var PN_TEXT = [["pic", 5], ["tema", 6], ["pengisi", 7], ["pancang", 8], ["game", 9], ["cta", 10]];   // [key, column index]
function pnSheet_(create) {
  var ss = profileBook_() || book("TENGAH"), sh = ss.getSheetByName(PN_TAB);
  if (sh || !create) return sh;
  sh = ss.insertSheet(PN_TAB);
  var n = sh.getMaxRows() - 1;
  sh.getRange(1, 1, 1, PN_HEAD.length).setValues([PN_HEAD])
    .setFontWeight("bold").setBackground("#1f1f1f").setFontColor("#ffc300").setVerticalAlignment("middle");
  sh.setFrozenRows(1);
  sh.getRange(2, 5, n, 1).setNumberFormat("d/m/yyyy");
  sh.getRange(2, 6, n, 6).setNumberFormat("@").setWrap(true).setVerticalAlignment("top");   // text: "3/12" stays as typed
  sh.getRange(2, 14, n, 1).setNumberFormat("d/m/yyyy h:mm");
  sh.setColumnWidth(9, 260); sh.setColumnWidth(11, 300);
  return sh;
}
function pnRows_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  var out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, PN_HEAD.length).getValues().forEach(function (r, i) {
    if (!text(r[0])) return;
    var o = { r: i + 2, id: text(r[0]), cawangan: text(r[1]).toUpperCase(), sekolah: text(r[2]), week: +r[3] || 0, tarikh: iso2(r[4]),
              done: r[11] === true, at: r[13] instanceof Date ? r[13].toISOString() : text(r[13]) };
    PN_TEXT.forEach(function (c) { o[c[0]] = text(r[c[1]] instanceof Date ? iso(r[c[1]]) : r[c[1]]); });
    out.push(o);
  });
  return out;
}
function pnPublic_(o) {   // without the row number
  var c = {};
  Object.keys(o).forEach(function (k) { if (k !== "r") c[k] = o[k]; });
  return c;
}
function readPlanning(cawangan) {
  var c = text(cawangan).toUpperCase();
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + cawangan);
  return { cawangan: c, rows: pnRows_(pnSheet_(false)).filter(function (o) { return o.cawangan === c; }).map(pnPublic_) };
}
// The row to change, checked against what was on screen (at = its DIKEMAS KINI as read)
function pnFind_(sh, body) {
  var c = text(body.cawangan).toUpperCase(), s = text(body.sekolah);
  var have = pnRows_(sh).filter(function (o) { return o.id === text(body.id) && o.cawangan === c && o.sekolah === s; })[0];
  if (!have) throw new Error("Week ini tiada lagi dalam planning sekolah ini. Muat semula halaman.");
  if (have.at !== text(body.at)) throw new Error("Ada orang lain telah mengubah week ini. Muat semula halaman dan cuba lagi.");
  return have;
}
// body: { cawangan, sekolah, id ("" = new week), at, week, tarikh (yyyy-mm-dd), pic, tema, pengisi, pancang, game, cta, done }
function savePlanning(body, who) {
  var c = text(body.cawangan).toUpperCase(), school = text(body.sekolah);
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + body.cawangan);
  if (schoolList(c).schools.indexOf(school) < 0 && schoolNames(book(c)).indexOf(school) < 0) throw new Error("Sekolah tidak dijumpai: " + school);
  var week = Math.floor(+body.week);
  if (!(week >= 1 && week <= 99)) throw new Error("Week mesti nombor 1 hingga 99.");
  var d = text(body.tarikh).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!d) throw new Error("Pilih tarikh untuk week ini.");
  var sh = pnSheet_(true), have = text(body.id) ? pnFind_(sh, body) : null;
  var line = [have ? have.id : Utilities.getUuid().slice(0, 8), c, safe(school), week, new Date(+d[1], +d[2] - 1, +d[3])];
  PN_TEXT.forEach(function (k) { line[k[1]] = safe(text(body[k[0]]).slice(0, 3000)); });
  line.push(body.done === true, who, new Date());
  var r = have ? have.r : Math.max(sh.getLastRow(), 1) + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
  sh.getRange(r, 1, 1, line.length).setValues([line]);
  sh.getRange(r, 12).insertCheckboxes();
  SpreadsheetApp.flush();
  return readPlanning(c);
}
function deletePlanning(body) {
  var sh = pnSheet_(false);
  if (!sh) throw new Error("Week ini tiada lagi dalam planning sekolah ini. Muat semula halaman.");
  sh.deleteRow(pnFind_(sh, body).r);
  SpreadsheetApp.flush();
  return readPlanning(body.cawangan);
}
// Admin: { rows: every week of every school, murabbi: [{ cawangan, sekolah, nama }] } (the page reads the school lists itself)
function planningSummary() {
  var who = [];
  profileRoles().murabbi.forEach(function (p) {
    p.sekolah.forEach(function (s) { who.push({ cawangan: s.cawangan, sekolah: s.singkatan, nama: p.singkatan || p.nama }); });
  });
  return { rows: pnRows_(pnSheet_(false)).map(pnPublic_), murabbi: who };
}

function profileSchools_(cell) {
  return String(cell || "").split(/\n/).map(function (line) {
    var p = line.split("|").map(function (s) { return text(s); });
    return { cawangan: p[0] || "", penuh: p[1] || "", singkatan: p[2] || "", tugas: p[3] || "", peranan: p[4] || "" };
  }).filter(function (s) { return s.cawangan || s.penuh || s.singkatan; });
}
/** Pentajmikan's "Nama murabbi" choices: members who chose Murabbi Sekolah for a school of this cawangan, A–Z,
 *  with those schools: { cawangan, murabbi: [{ nama, singkatan, sekolah: ["SMKSB", …] }] }. Names only, no emails. */
function murabbiList(cawangan) {
  var c = text(cawangan).toUpperCase();
  if (CAWANGAN.indexOf(c) < 0) throw new Error("Cawangan tidak dikenali: " + cawangan);
  return { cawangan: c, murabbi: profileRoles().murabbi.map(function (p) {
    return { nama: p.nama, singkatan: p.singkatan,
             sekolah: p.sekolah.filter(function (s) { return s.cawangan === c; }).map(function (s) { return s.singkatan; }) };
  }).filter(function (p) { return p.sekolah.length; }) };
}
/** Admin dashboard: members who chose Murabbi Sekolah (Unit Murabbi) or PR Officer (Unit Legality), A–Z. */
function profileRoles() {
  var out = { murabbi: [], pr: [] };
  var sh = profileSheet_(false);
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 10).getDisplayValues().forEach(   // without No. telefon and Tarikh lahir
    function (r) {
    var email = text(r[0]).toLowerCase();
    if (!email) return;
    var nama = text(r[2]) || text(r[1]) || email.split("@")[0];
    var schools = profileSchools_(r[7]);
    [["murabbi", "Murabbi Sekolah"], ["pr", "PR Officer"]].forEach(function (t) {
      var mine = schools.filter(function (x) { return x.tugas === t[1]; });
      if (!mine.length) return;
      out[t[0]].push({ nama: nama, singkatan: text(r[3]), telegram: text(r[9]).replace(/^@+/, ""),
        sekolah: mine.map(function (x) { return { cawangan: x.cawangan, singkatan: x.singkatan, peranan: x.peranan }; }) });
    });
  });
  var byName = function (a, b) { return a.nama.localeCompare(b.nama); };
  out.murabbi.sort(byName); out.pr.sort(byName);
  return out;
}
/** Portal "Direktori ahli": { sekolah: [{ cawangan, sekolah, pr: [names], murabbi: [names, "(Mas'ul)" after a Mas'ul] }] }, by
 *  cawangan then school; only schools somebody chose in Profil. Names only: no email, telefon, birthday or Telegram. */
function directory() {
  var roles = profileRoles(), at = {}, out = [];
  ["pr", "murabbi"].forEach(function (k) {
    roles[k].forEach(function (p) {
      p.sekolah.forEach(function (s) {
        if (!s.singkatan) return;
        var id = s.cawangan + "|" + s.singkatan;
        if (!at[id]) out.push(at[id] = { cawangan: s.cawangan, sekolah: s.singkatan, pr: [], murabbi: [] });
        at[id][k].push(p.nama + (k === "murabbi" && s.peranan === "Mas'ul" ? " (Mas'ul)" : ""));
      });
    });
  });
  out.sort(function (a, b) { return CAWANGAN.indexOf(a.cawangan) - CAWANGAN.indexOf(b.cawangan) || a.sekolah.localeCompare(b.sekolah); });
  return { sekolah: out };
}
/** body: { namaPenuh, namaSingkatan, alumni: {cawangan, penuh, singkatan},
 *          sekolah: [{cawangan, penuh, singkatan, tugas, peranan}], nama } */
function saveProfile(email, body) {
  email = text(email).toLowerCase();
  if (!email) throw new Error("Profil hanya boleh disimpan selepas log masuk dengan Google @yoshleader.com.");
  // free text, without the "|" and line breaks that separate the schools in their cell
  var clean = function (v, n) { return text(v).replace(/[|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n); };
  var pick = function (v, list, what) {
    v = text(v);
    if (v && list.indexOf(v) < 0) throw new Error(what + " tidak dikenali: " + v);
    return v;
  };
  var school = function (s) {
    s = s || {};
    return { cawangan: pick(text(s.cawangan).toUpperCase(), CAWANGAN, "Cawangan"),
             penuh: clean(s.penuh, 120), singkatan: clean(s.singkatan, 40),
             tugas: pick(s.tugas, PROFILE_TUGAS, "Tugas"),
             peranan: text(s.tugas) === "Murabbi Sekolah" ? pick(s.peranan, PROFILE_PERANAN, "Peranan") : "" };
  };
  var alumni = school(body.alumni);
  var sekolah = (Array.isArray(body.sekolah) ? body.sekolah : []).map(school)
    .filter(function (s) { return s.cawangan || s.penuh || s.singkatan; });
  if (sekolah.length > PROFILE_MAX_SEKOLAH) throw new Error("Maksimum " + PROFILE_MAX_SEKOLAH + " sekolah.");
  var lists = {};
  sekolah.forEach(function (s) {
    if (!s.cawangan) throw new Error("Pilih cawangan untuk setiap sekolah yang diamanahkan.");
    var l = lists[s.cawangan] || (lists[s.cawangan] = schoolList(s.cawangan));
    if (l.schools.indexOf(s.singkatan) < 0) throw new Error("Sekolah " + s.singkatan + " tiada dalam senarai " + s.cawangan + ".");
    s.penuh = clean(l.penuh && l.penuh[s.singkatan], 120);
  });
  var cell = sekolah.map(function (s) { return [s.cawangan, s.penuh, s.singkatan, s.tugas, s.peranan].join(" | "); }).join("\n");
  var tg = text(body.telegram).replace(/^@+/, "").replace(/\s+/g, "");
  if (tg && !/^[A-Za-z0-9_]{3,40}$/.test(tg)) throw new Error("Username Telegram tidak sah: @" + tg + " (huruf, nombor dan _ sahaja, 3–40 aksara).");
  var before = readProfile(email);
  // A page opened before these existed does not send them: what is in the sheet stays.
  var sent = function (k) { return body[k] === undefined ? before[k] : body[k]; };
  var tel = text(sent("telefon")).replace(/\D/g, "");
  if (tel && !/^\d{9,15}$/.test(tel)) throw new Error("No. telefon tidak sah. Contoh: 0123456789");
  var lahir = text(sent("tarikhLahir"));
  if (lahir && body.tarikhLahir !== undefined) {
    var m = lahir.match(/^(\d{4})-(\d{2})-(\d{2})$/), dd = m && new Date(+m[1], +m[2] - 1, +m[3]);
    if (!m || dd.getMonth() !== +m[2] - 1 || +m[1] < 1930 || dd > new Date()) throw new Error("Tarikh lahir tidak sah.");
  }
  // (doPost already holds the script lock here)
  var sh = profileSheet_(true), r = profileRow_(sh, email) || Math.max(sh.getLastRow(), 1) + 1;
  if (sh.getMaxColumns() < PROFILE_HEAD.length) sh.insertColumnsAfter(sh.getMaxColumns(), PROFILE_HEAD.length - sh.getMaxColumns());
  if (!text(sh.getRange(1, PROFILE_HEAD.length).getValue())) profileHead_(sh);   // sheet made before the newer columns existed
  sh.getRange(r, 11, 1, 2).setNumberFormat("@");   // as text: a phone number keeps its 0, a date stays yyyy-mm-dd
  sh.getRange(r, 1, 1, PROFILE_HEAD.length).setValues([[
    email, safe(clean(body.nama, 120)), safe(clean(body.namaPenuh, 120)), safe(clean(body.namaSingkatan, 40)),
    alumni.cawangan, safe(alumni.penuh), safe(alumni.singkatan), safe(cell), new Date(), tg ? "@" + tg : "",
    tel, lahir
  ]]);
  SpreadsheetApp.flush();
  // PR Officer = PIC Legality: every school this member is (or was) PR Officer of gets its list rebuilt from all profiles
  syncPr_(before.sekolah.concat(sekolah));
  return readProfile(email);
}
/** Rebuilds the PIC Legality rows of the given schools (those with Tugas PR Officer) from everyone's Profil. */
function syncPr_(schools) {
  var keys = {};
  (schools || []).forEach(function (s) { if (s && s.tugas === "PR Officer" && s.cawangan && s.singkatan) keys[s.cawangan + "|" + s.singkatan] = s; });
  var list = Object.keys(keys);
  if (!list.length) return;
  var pr = profileRoles().pr, books = {};
  list.forEach(function (k) {
    var c = keys[k].cawangan, school = keys[k].singkatan;
    try {
      var ss = books[c] || (books[c] = book(c));
      if (schoolNames(ss).indexOf(school) < 0) return;   // school no longer in that cawangan's list
      writePics_(ss, school, pr.filter(function (p) {
        return p.sekolah.some(function (x) { return x.cawangan === c && x.singkatan === school; });
      }).map(function (p) { return { nama: p.nama, username: p.telegram }; }));
      touchSchool_(c, school);   // its page shows PR Officer: read it again
    } catch (e) { console.warn("syncPr_ " + k + ": " + e); }
  });
}

// ---------- Utama (home) for one member (2026-12-02) ----------
// GET home: what the signed-in member is asked to look after, from their Profil (Sekolah yang diamanahkan):
//   schools:   each school with Tugas / Peranan, Fasa, Status Legality and its "Perlu tindakan" list (same rules
//              as the school page; PR Officer schools only, the to-dos are the PIC's)
//   mutarobbi: for a Murabbi, the Pentajmikan rows whose Nama murabbi is their nama penuh or nama singkatan
// Every read goes through the caches the pages already use (school pages, Pentajmikan, Profil).
function homeFilled_(v) { var t = text(v); return t !== "" && v !== false && !/^\*?\s*(tulis|isi)\b/i.test(t); }
function homeTodo_(d) {
  var out = [], n = (d.progress && d.progress.note) || {};
  var days = n.text && n.updated ? Math.floor((Date.now() - new Date(n.updated).getTime()) / 86400000) : -1;
  if (days < 0 || days >= 7) out.push({ key: "semasa", text: days < 0 ? "Progress semasa belum pernah ditulis" : "Progress semasa tidak dikemas kini " + days + " hari" });
  if (d.weekly) d.weekly.items.forEach(function (it) {
    if (!it.done) out.push({ key: "mingguan", text: it.label + " minggu ini belum ditanda" + (d.weekly.week.lastDay ? " (hari terakhir)" : "") });
  });
  var rows = function (k) { return ((d.sections || {})[k] || { rows: [] }).rows; };
  if (!rows("planning").some(function (r) { return homeFilled_(r.v[0]); })) out.push({ key: "planning", text: "Planning Legality masih kosong" });
  if (!rows("peluang").some(function (r) { return homeFilled_(r.v[0]); })) out.push({ key: "peluang", text: "Peluang Lain Tahun Depan masih kosong" });
  if (!(d.pic || []).some(function (p) { return p.nama || p.username; })) out.push({ key: "pic", text: "PR Officer belum ditetapkan" });
  return out;
}
// CRM of one school page: people (a name, or the Ada tick), aktif (a name) — same rule as the school page — and
// this week's birthdays from Tarikh Lahir (AH): [{ nama, entiti, md: "MM-DD", day: 0..6 from Isnin }]
function homeCrm_(d) {
  var out = { people: 0, aktif: 0, birthdays: [], bdays: [] };   // bdays: the whole year (portal page Hari jadi)
  var rows = ((d.sections || {}).crm || { rows: [] }).rows;
  var now = new Date(), dow = (now.getDay() + 6) % 7;   // 0 = Isnin
  var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
  var week = [];
  for (var i = 0; i < 7; i++) { var x = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i); week.push(("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2)); }
  rows.forEach(function (r) {
    var v = r.v || [], nama = text(v[2]);
    if (!homeFilled_(nama) && v[1] !== true) return;
    out.people++;
    if (homeFilled_(nama)) out.aktif++;
    var b = text(v[32]), md = "";
    var m1 = b.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), m2 = b.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (m1) md = ("0" + m1[2]).slice(-2) + "-" + ("0" + m1[3]).slice(-2);
    else if (m2) md = ("0" + m2[2]).slice(-2) + "-" + ("0" + m2[1]).slice(-2);   // d/m/yyyy
    if (md && homeFilled_(nama)) out.bdays.push({ nama: nama, entiti: text(v[0]), md: md });
    var day = md ? week.indexOf(md) : -1;
    if (day > -1 && homeFilled_(nama)) out.birthdays.push({ nama: nama, entiti: text(v[0]), md: md, day: day });
  });
  return out;
}
function homeData(email) {
  email = text(email).toLowerCase();
  var out = { email: email, nama: "", schools: [], mutarobbi: null, hasProfile: false };
  if (!email) return out;
  var prof = fileCached_("profile2", email, profileFileId_(), function () { return readProfile(email); });
  out.nama = prof.namaSingkatan || prof.namaPenuh || "";
  out.hasProfile = !!(prof.namaPenuh || prof.namaSingkatan || prof.sekolah.length);
  prof.sekolah.forEach(function (s) {
    var item = { cawangan: s.cawangan, sekolah: s.singkatan, penuh: s.penuh, tugas: s.tugas, peranan: s.peranan };
    try {
      var d = cachedRead("school", s.cawangan, s.singkatan, function () { return readSchool(s.cawangan, s.singkatan); });
      var note = (d.progress && d.progress.note) || {};
      item.penuh = d.namaPenuh || item.penuh;
      item.fasa = fasaLevel(d.fasa ? d.fasa.values : []);
      item.fasaMax = FASA.length;
      item.status = note.status || "";
      item.jenis = note.jenis || "";
      item.todo = s.tugas === "PR Officer" ? homeTodo_(d) : [];
      // dashboard: CRM people, days since Progress semasa, cikgu whose birthday falls this week (Isnin–Ahad)
      var crm = homeCrm_(d);
      item.crm = { people: crm.people, aktif: crm.aktif };
      item.birthdays = crm.birthdays;
      item.bdays = crm.bdays;
      item.progressDays = note.text && note.updated ? Math.floor((Date.now() - new Date(note.updated).getTime()) / 86400000) : -1;
    } catch (e) { item.error = String(e && e.message || e); }
    out.schools.push(item);
  });
  // Mutarobbi of this murabbi: in the cawangan of their Murabbi Sekolah schools
  var cws = {};
  prof.sekolah.forEach(function (s) { if (s.tugas === "Murabbi Sekolah" && s.cawangan) cws[s.cawangan] = 1; });
  var mine = [prof.namaPenuh, prof.namaSingkatan].map(crmNorm_).filter(Boolean);
  if (Object.keys(cws).length && mine.length) {
    var mt = { total: 0, endUp: {}, bySchool: {}, noPhone: 0, noTouch: 0, cawangan: Object.keys(cws) };
    Object.keys(cws).forEach(function (c) {
      var id = pjSheets_()[c];
      if (!id) return;
      try {
        var pj = fileCached_("pj", c, id, function () { return readPentajmikan(c); });
        var col = function (label) { for (var j = 0; j < pj.columns.length; j++) if (pj.columns[j].label === label) return j; return -1; };
        var jM = col("NAMA M"), jEnd = col("END UP"), jSch = col("NAMA SEKOLAH"), jTel = col("NO TELEFON");
        var jT1 = col("PERSONAL TOUCH ('JAMAIE)"), jT2 = col("PERSONAL TOUCH (PERSONAL)");
        pj.rows.forEach(function (r) {
          if (jM < 0 || mine.indexOf(crmNorm_(r.v[jM])) < 0) return;
          mt.total++;
          var eu = jEnd > -1 && text(r.v[jEnd]) ? text(r.v[jEnd]) : "Belum";
          mt.endUp[eu] = (mt.endUp[eu] || 0) + 1;
          var sc = jSch > -1 && text(r.v[jSch]) ? text(r.v[jSch]) : "Tanpa sekolah";
          mt.bySchool[sc] = (mt.bySchool[sc] || 0) + 1;
          if (jTel > -1 && !text(r.v[jTel])) mt.noPhone++;
          if ((jT1 < 0 || !text(r.v[jT1])) && (jT2 < 0 || !text(r.v[jT2]))) mt.noTouch++;
        });
      } catch (e) { console.warn("homeData pj " + c + ": " + e); }
    });
    out.mutarobbi = mt;
  }
  return out;
}
