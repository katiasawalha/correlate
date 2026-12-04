/* Correlate. Copyright 2026 Katia Al-Sawalha. Licensed under the Apache License 2.0 (see LICENSE and NOTICE). Research prototype, not for clinical use. */
/* Correlate prototype, step 3: turn a signed-out case into an anonymised coded record.

   What is kept:  site and tumour codes (ICD-O-3), coded findings, lab values with LOINC codes,
                  rule flags and the pathologist's decision on each.
   What is dropped: case number (replaced by a salted hash), exact age (10-year band),
                  exact dates (lab dates become "days before sign-out"; sign-out keeps month only),
                  and the free-text report (it can hold names or other identifiers).

   Code tables are a DRAFT mapping for the prototype. A real lab maps its own test list to LOINC
   and has a coder check ICD-O-3. Tests with no confident LOINC code here are left null. */
(function (root) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var D = root.CorrelateData || (isNode ? require('./cases.js') : {});
  var E = root.Correlate || (isNode ? require('./engine.js') : {});
  var T = D.TESTS;
  var RULES_VERSION = 'draft-2026-12-04';

  var LOINC = {
    TTG_IGA: '31017-7', IGA_TOTAL: '2458-8', HP_SAG: '17780-8', B12: '2132-9',
    HBSAG: '5196-1', ANTI_HCV: '16128-1', ALT: '1742-6', IGG: '2465-3', ALP: '6768-6',
    FERRITIN: '2276-4', TSAT: '2502-3', LDH: '2532-0', WBC: '6690-2', HB: '718-7', PLT: '777-3',
    PSA: '2857-1', AFP: '1834-1', CEA: '2039-6', CALCITONIN: '1992-7', CA125: '10334-1'
  };

  // ICD-O-3 topography for the specimen site
  var TOPO = { duodenum: 'C17.0', stomach: 'C16.9', colon: 'C18.9', liver: 'C22.0', marrow: 'C42.1',
    'lymph node': 'C77.9', prostate: 'C61.9', testis: 'C62.9', thyroid: 'C73.9', ovary: 'C56.9' };

  function topography(c) {
    var t = c.report || '';
    if (c.site === 'colon') { if (/sigmoid/i.test(t)) return 'C18.7'; if (/rect(um|al)/i.test(t)) return 'C20.9'; }
    if (c.site === 'lymph node' && /cervical/i.test(c.specimen + ' ' + t)) return 'C77.0';
    if (c.site === 'lymph node' && /axillary/i.test(c.specimen + ' ' + t)) return 'C77.3';
    return TOPO[c.site] || null;
  }

  // ICD-O-3 morphology for tumours the extractor recognises; null if not a tumour or not specific enough
  function morphology(f, t) {
    if (f.hcc) return { code: '8170/3', label: 'Hepatocellular carcinoma' };
    if (f.colorectalCa) return { code: '8140/3', label: 'Adenocarcinoma' };
    if (f.germCell) return f.pureSeminoma ? { code: '9061/3', label: 'Seminoma' } : { code: '9064/3', label: 'Germ cell tumour' };
    if (f.medullaryThyroid) return { code: '8345/3', label: 'Medullary thyroid carcinoma' };
    if (f.ovarianCa) return /high-grade serous/i.test(t) ? { code: '8461/3', label: 'High-grade serous carcinoma' } : { code: '8441/3', label: 'Serous carcinoma' };
    if (f.lymphoma) return /diffuse large b-cell/i.test(t) ? { code: '9680/3', label: 'Diffuse large B-cell lymphoma' } : { code: '9590/3', label: 'Lymphoma' };
    if (f.plasmaCellNeoplasm) {
      if (/myeloma/i.test(t)) return { code: '9732/3', label: 'Plasma cell myeloma' };
      if (/plasmacytoma/i.test(t)) return { code: '9731/3', label: 'Plasmacytoma' };
      return { code: null, label: 'Plasma cell neoplasm (subtype to confirm)' };
    }
    return null;
  }

  function days(from, to) { return Math.round((Date.parse(to) - Date.parse(from)) / 864e5); }

  function interp(code, value) {
    var t = T[code]; if (!t) return '';
    if (t[4] === 'num') {
      var n = parseFloat(String(value).replace(',', '.'));
      if (isNaN(n)) return '';
      return n > t[3] ? 'H' : (t[2] !== null && n < t[2]) ? 'L' : 'N';
    }
    var v = String(value);
    if (/not detected|non-?reactive|negative|^neg/i.test(v)) return 'NEG';
    if (/^pos|positive|detected|reactive|present|m-?band/i.test(v)) return 'POS';
    return '';
  }

  // FNV-1a over salt + case id: same case gives the same id; the id cannot be read back without the salt
  function hashId(salt, id) {
    var h = 2166136261, s = salt + '|' + id;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return 'R-' + h.toString(36).toUpperCase().padStart(7, '0');
  }

  function ageBand(a) {
    if (a === null || a === undefined || a === '') return null;
    if (a >= 90) return '90+';
    var lo = Math.floor(a / 10) * 10; return lo + '-' + (lo + 9);
  }

  // c: case object, decisions: {ruleId: {action, reason}}, salt: per-installation secret
  function build(c, decisions, salt) {
    var r = E.run(c), f = r.findings, dec = decisions || {};
    var m = morphology(f, c.report || '');
    var findingCodes = Object.keys(f).filter(function (k) { return k !== 'site' && f[k] !== false && f[k] !== undefined; })
      .map(function (k) { return f[k] === true ? k : k + '=' + f[k]; });
    return {
      record_id: hashId(salt, c.id),
      rules_version: RULES_VERSION,
      signout_month: String(c.signout || '').slice(0, 7),
      age_band: ageBand(c.age),
      sex: c.sex || null,
      site: c.site,
      topography: topography(c),
      morphology: m ? m.code : null,
      morphology_label: m ? m.label : null,
      findings: findingCodes,
      finding_labels: r.findingList,
      labs: c.labs.filter(function (l) { return l.value !== '' && days(l.date, c.signout) >= 0; }).map(function (l) {
        var n = parseFloat(String(l.value).replace(',', '.'));
        return { test: l.code, test_name: T[l.code] ? T[l.code][0] : l.code, loinc: LOINC[l.code] || null,
          value_num: T[l.code] && T[l.code][4] === 'num' && !isNaN(n) ? n : null,
          value_text: String(l.value), unit: T[l.code] ? T[l.code][1] : '', interp: interp(l.code, l.value),
          days_before_signout: days(l.date, c.signout) };
      }),
      flags: r.flags.map(function (x) {
        var d = dec[x.id];
        return { rule: x.id, status: x.status,
          decision: x.status === 'ok' ? 'n/a' : d ? (d.action === 'accept' ? 'accepted' : 'dismissed') : 'unreviewed',
          reason: d && d.reason ? d.reason : '' };
      })
    };
  }

  function toCsv(rows) {
    if (!rows.length) return '';
    var cols = Object.keys(rows[0]);
    var q = function (v) { v = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : String(v); return '"' + v.replace(/"/g, '""') + '"'; };
    return [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (k) { return q(r[k]); }).join(','); })).join('\n');
  }

  // Flatten records into the three tables of schema.sql
  function tables(records) {
    var rec = [], lab = [], flag = [];
    records.forEach(function (r) {
      rec.push({ record_id: r.record_id, rules_version: r.rules_version, signout_month: r.signout_month, age_band: r.age_band, sex: r.sex,
        site: r.site, topography: r.topography, morphology: r.morphology, morphology_label: r.morphology_label, findings: r.findings });
      r.labs.forEach(function (l) { lab.push(Object.assign({ record_id: r.record_id }, l)); });
      r.flags.forEach(function (x) { flag.push(Object.assign({ record_id: r.record_id }, x)); });
    });
    return { records: rec, lab_values: lab, flags: flag };
  }

  var api = { build: build, tables: tables, toCsv: toCsv, hashId: hashId, LOINC: LOINC, RULES_VERSION: RULES_VERSION };
  if (isNode) module.exports = api;
  root.CorrelateRegistry = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
