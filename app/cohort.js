/* Correlate. Copyright 2026 Katia Al-Sawalha. Licensed under the Apache License 2.0 (see LICENSE and NOTICE). Research prototype, not for clinical use. */
/* Correlate prototype: generator for a SYNTHETIC research cohort.
   Writes made-up cases as report text + lab tables, then runs them through the same
   extractor, rules and record builder as real sign-outs. No real patient data.
   Rates below are invented for testing the search, not estimates for Jordan. */
(function (root) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var G = root.CorrelateRegistry || (isNode ? require('./registry.js') : {});

  function rng(seed) { var s = seed % 2147483647 || 1; return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }

  function make(n, seed, salt) {
    var r = rng(seed || 7), out = [];
    var pick = function (a) { return a[Math.floor(r() * a.length)]; };
    var chance = function (p) { return r() < p; };
    var between = function (a, b, dp) { var v = a + r() * (b - a); return dp ? v.toFixed(dp) : String(Math.round(v)); };
    var start = Date.parse('2024-01-01'), span = Date.parse('2026-11-30') - start;
    var iso = function (t) { var d = new Date(t); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };

    for (var i = 0; i < n; i++) {
      var so = start + Math.floor(r() * span), signout = iso(so);
      var labDate = function (maxDays) { return iso(so - Math.floor(r() * (maxDays || 60)) * 864e5); };
      var c = { id: 'SYN-' + seed + '-' + i, sex: pick(['M', 'F']), age: 18 + Math.floor(r() * 67), signout: signout, labs: [] };
      var lab = function (code, value, days) { c.labs.push({ code: code, value: String(value), date: labDate(days) }); };
      var cbc = function (low) { lab('HB', low ? between(7.5, 11.5, 1) : between(12, 15.5, 1)); lab('WBC', between(4.2, 10, 1)); lab('PLT', between(160, 380)); };
      var roll = r();

      if (roll < 0.38) { // duodenum
        c.site = 'duodenum'; c.specimen = 'Duodenal biopsies';
        var m = pick([0, 0, 0, 0, 0, 1, 1, 2, 3, 3, 3, 3]), sub = pick(['a', 'b', 'c']);
        c.report = m === 0 ? 'Normal villous architecture. No increase in intraepithelial lymphocytes. Marsh 0.'
          : m === 1 ? 'Normal villous architecture with increased intraepithelial lymphocytes. Marsh 1.'
          : m === 2 ? 'Crypt hyperplasia with increased intraepithelial lymphocytes, villi preserved. Marsh 2.'
          : 'Villous atrophy with crypt hyperplasia and increased intraepithelial lymphocytes. Marsh 3' + sub + '.';
        if (!chance(m === 0 ? 0.25 : 0.12)) {
          var x = m === 3 ? (chance(0.88) ? between(3, 20, 1) : between(0.05, 0.6, 2)) : m >= 1 ? (chance(0.45) ? between(1.2, 9, 1) : between(0.05, 0.8, 2))
            : (chance(0.06) ? between(10, 18, 1) : chance(0.08) ? between(1.2, 6, 1) : between(0.05, 0.7, 2));
          lab('TTG_IGA', (x * 10).toFixed(1));
          if (chance(0.8)) lab('IGA_TOTAL', chance(0.03) ? between(0.02, 0.3, 2) : between(0.9, 3.5, 1));
        }
        if (chance(0.5)) cbc(chance(0.3));
        if (chance(0.3)) lab('FERRITIN', between(5, 120));
      } else if (roll < 0.52) { // stomach
        c.site = 'stomach'; c.specimen = 'Gastric biopsies';
        if (chance(0.8)) {
          var seen = chance(0.55);
          c.report = 'Chronic active gastritis. ' + (seen ? 'Helicobacter pylori organisms are present.' : 'Helicobacter pylori organisms are not identified.');
          if (!seen && chance(0.65)) lab('HP_SAG', chance(0.3) ? 'Positive' : 'Negative');
        } else {
          c.report = 'Corpus-restricted atrophic gastritis with ECL cell hyperplasia, suggesting autoimmune atrophic gastritis.';
          if (chance(0.7)) lab('B12', between(90, 420));
          if (chance(0.4)) lab('IFAB', chance(0.6) ? 'Positive' : 'Negative');
        }
      } else if (roll < 0.64) { // liver
        c.site = 'liver'; c.specimen = 'Liver core biopsy';
        var lt = r();
        if (lt < 0.5) { c.report = 'Chronic hepatitis with portal inflammation and mild interface activity. Fibrosis stage ' + pick([1, 2, 3, 4]) + '.'; }
        else if (lt < 0.7) { c.report = 'Moderate interface hepatitis with portal inflammation rich in plasma cells. Autoimmune hepatitis pattern.'; if (chance(0.7)) { lab('IGG', chance(0.8) ? between(17, 30, 1) : between(9, 15, 1)); lab('ANA', chance(0.75) ? 'Positive' : 'Negative'); lab('ASMA', chance(0.5) ? 'Positive' : 'Negative'); } }
        else if (lt < 0.85) { c.report = 'Florid duct lesions with lymphocytic cholangitis, suggestive of primary biliary cholangitis.'; if (chance(0.8)) { lab('ALP', chance(0.85) ? between(180, 600) : between(60, 120)); lab('AMA', chance(0.85) ? 'Positive' : 'Negative'); } }
        else { c.report = 'Moderately differentiated hepatocellular carcinoma arising in a cirrhotic liver.'; if (chance(0.6)) lab('AFP', chance(0.6) ? between(30, 2000) : between(2, 9)); }
        lab('ALT', between(25, 400));
        if (chance(0.7)) { lab('HBSAG', chance(0.18) ? 'Positive' : 'Negative'); lab('ANTI_HCV', chance(0.06) ? 'Positive' : 'Negative'); }
      } else if (roll < 0.72) { // marrow
        c.site = 'marrow'; c.specimen = 'Bone marrow trephine and aspirate';
        if (chance(0.45)) { c.report = 'Clonal plasma cells forming ' + between(12, 70) + '% of cellularity, kappa light chain restricted. Plasma cell neoplasm.'; if (chance(0.6)) { lab('SPEP', 'M-band ' + between(8, 45) + ' g/L'); lab('IFE', 'IgG kappa'); } if (chance(0.5)) { lab('FLC_K', between(40, 900)); lab('FLC_L', between(5, 20)); } cbc(true); }
        else { c.report = 'Normocellular marrow with trilineage haematopoiesis. No evidence of malignancy.' + (chance(0.3) ? ' Iron stores are absent.' : ''); lab('FERRITIN', chance(0.5) ? between(150, 600) : between(5, 60)); cbc(chance(0.4)); if (chance(0.06)) lab('PB_BLASTS', between(5, 30)); }
      } else if (roll < 0.79) { // lymph node
        c.site = 'lymph node'; c.specimen = pick(['Cervical', 'Axillary', 'Inguinal']) + ' lymph node';
        if (chance(0.55)) { c.report = 'Diffuse large B-cell lymphoma, CD20 positive.'; cbc(chance(0.3)); if (chance(0.6)) lab('LDH', chance(0.5) ? between(240, 900) : between(140, 210)); }
        else { c.report = (chance(0.6) ? 'Necrotising granulomas with Langhans giant cells.' : 'Non-necrotising granulomas.') + ' No malignancy seen.'; if (chance(0.45)) lab(pick(['AFB', 'TB_PCR', 'MTB_CULT']), chance(0.3) ? 'Positive' : 'Negative', 30); if (chance(0.3)) lab('IGRA', chance(0.5) ? 'Positive' : 'Negative', 60); }
      } else if (roll < 0.85) { // prostate
        c.site = 'prostate'; c.specimen = 'Prostate needle biopsies'; c.sex = 'M'; c.age = 50 + Math.floor(r() * 30);
        c.report = 'Benign prostatic tissue. No evidence of malignancy.';
        var p0 = +between(3, 9, 1); c.labs.push({ code: 'PSA', value: String(p0), date: iso(so - 300 * 864e5) });
        c.labs.push({ code: 'PSA', value: (p0 * (chance(0.4) ? 1.3 + r() : 0.7 + r() * 0.3)).toFixed(1), date: labDate(30) });
      } else { // oncology
        var o = r();
        if (o < 0.4) { c.site = 'colon'; c.specimen = 'Colectomy'; c.report = 'Moderately differentiated adenocarcinoma of the ' + pick(['sigmoid colon', 'rectum', 'caecum']) + ', pT' + pick([2, 3, 3, 4]) + '.'; if (chance(0.6)) lab('CEA', chance(0.4) ? between(6, 80, 1) : between(1, 4.5, 1)); cbc(chance(0.4)); }
        else if (o < 0.6) { c.site = 'testis'; c.sex = 'M'; c.age = 18 + Math.floor(r() * 25); c.specimen = 'Radical orchidectomy'; var pure = chance(0.55);
          c.report = pure ? 'Classic seminoma confined to the testis. No non-seminomatous component identified.' : 'Mixed germ cell tumour with embryonal carcinoma and yolk sac tumour.';
          if (chance(0.75)) { lab('AFP', pure ? (chance(0.08) ? between(20, 120) : between(2, 8)) : between(30, 3000)); lab('BHCG', between(1, 60)); lab('LDH', between(150, 500)); } }
        else if (o < 0.75) { c.site = 'thyroid'; c.specimen = 'Thyroidectomy'; c.report = 'Medullary thyroid carcinoma with amyloid stroma.'; if (chance(0.6)) { lab('CALCITONIN', between(50, 3000)); lab('CEA', between(2, 40, 1)); } }
        else { c.site = 'ovary'; c.sex = 'F'; c.age = 40 + Math.floor(r() * 40); c.specimen = 'Hysterectomy and bilateral salpingo-oophorectomy'; c.report = 'High-grade serous carcinoma of the ovary, FIGO ' + pick(['IIB', 'IIIA', 'IIIC', 'IVA']) + '.'; if (chance(0.8)) lab('CA125', chance(0.85) ? between(60, 4000) : between(10, 34)); }
      }
      // simulate pathologist review on most flagged cases
      var dec = {};
      ['GI-1', 'GI-2', 'GI-3', 'GI-4', 'GI-5', 'LIV-1', 'LIV-2', 'LIV-3', 'LIV-4', 'HEM-1', 'HEM-2', 'HEM-3', 'HEM-4', 'INF-1', 'PRO-1', 'ONC-1', 'ONC-2', 'ONC-3', 'ONC-4', 'ONC-5'].forEach(function (id) {
        if (chance(0.8)) dec[id] = chance(0.75) ? { action: 'accept' } : { action: 'dismiss', reason: pick(['Clinically explained', 'Test done elsewhere', 'Rule not relevant here']) };
      });
      out.push(G.build(c, dec, salt));
    }
    return out;
  }

  var api = { make: make };
  if (isNode) module.exports = api;
  root.CorrelateCohort = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
