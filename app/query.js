/* Correlate. Copyright 2026 Katia Al-Sawalha. Licensed under the Apache License 2.0 (see LICENSE and NOTICE). Research prototype, not for clinical use. */
/* Correlate prototype, step 4: plain-English research search.

   question --parse()--> filter spec (JSON) --run()--> matching records + summary table
   The filter spec is the only thing a language model ever needs to produce. The built-in
   parse() below does it offline with keyword rules; the page can optionally ask Claude to
   write the same spec, sending the question and this vocabulary only, never any records.

   Spec shape (every key optional):
   { site: ['duodenum'], morphology: ['8140/3'], tumour: true,
     finding: ['marsh=3', 'granuloma'],
     labs: [{ test: 'TTG_IGA', op: '>=', value: 100 } | { test, op, uln: 10 } | { test, interp: 'H'|'L'|'POS'|'NEG' }],
     lab_missing: [['AFB','TB_PCR','MTB_CULT','IGRA']],      // none of the group on file
     flag_status: ['mismatch'|'missing'], rule: ['GI-1'], decision: ['dismissed'],
     sex: 'M'|'F', age_min: 50, age_max: 39, since: 'YYYY-MM', until: 'YYYY-MM',
     group_by: 'marsh'|'site'|'morphology'|'age_band'|'sex'|'rule'|'flag_status'|'decision'|'year'|'interp:<TEST>' } */
(function (root) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var D = root.CorrelateData || (isNode ? require('./cases.js') : {});
  var T = D.TESTS;

  var SITE_WORDS = [[/duoden/, 'duodenum'], [/gastric|stomach/, 'stomach'], [/colo(n|rectal)|rect(al|um)|bowel/, 'colon'], [/liver|hepatic(?!ellular)/, 'liver'],
    [/marrow/, 'marrow'], [/lymph node|nodal|\bnodes?\b/, 'lymph node'], [/prostat/, 'prostate'], [/testi(s|cular)|orchid/, 'testis'], [/thyroid/, 'thyroid'], [/ovar/, 'ovary']];
  var TUMOUR_WORDS = [[/hepatocellular|\bhcc\b/, ['8170/3']], [/seminoma(?!tous)/, ['9061/3']], [/germ cell/, ['9061/3', '9064/3']], [/medullary/, ['8345/3']],
    [/serous|ovarian (cancer|carcinoma)/, ['8461/3', '8441/3']], [/dlbcl|large b-?cell/, ['9680/3']], [/colorectal (cancer|carcinoma)|adenocarcinoma/, ['8140/3']]];
  var FINDING_WORDS = [[/marsh\s*([0-3])/, function (m) { return 'marsh=' + m[1]; }], [/villous atrophy/, 'marsh=3'], [/granulom/, 'granuloma'],
    [/autoimmune hepatitis/, 'aihPattern'], [/\bpbc\b|primary biliary/, 'pbcPattern'], [/iron overload|hepatocyte iron/, 'heavyIron'], [/lymphoma/, 'lymphoma'],
    [/myeloma|plasma cell/, 'plasmaCellNeoplasm'], [/autoimmune gastritis/, 'autoimmuneGastritis'], [/h\.? ?pylori not (seen|identified)/, 'hpNotSeen']];
  var TEST_WORDS = [[/ttg|transglutaminase/, 'TTG_IGA'], [/total iga|\biga\b(?!.*ttg)/, 'IGA_TOTAL'], [/\bpsa\b/, 'PSA'], [/\bafp\b|alpha.?fetoprotein/, 'AFP'],
    [/\bcea\b/, 'CEA'], [/ca.?125/, 'CA125'], [/calcitonin/, 'CALCITONIN'], [/ferritin/, 'FERRITIN'], [/\bb12\b|cobalamin/, 'B12'], [/haemoglobin|hemoglobin|\bhb\b/, 'HB'],
    [/platelet/, 'PLT'], [/\bwbc\b|white cell/, 'WBC'], [/\bldh\b/, 'LDH'], [/\balt\b/, 'ALT'], [/\balp\b|alkaline phosphatase/, 'ALP'], [/\bigg\b/, 'IGG'],
    [/hbsag|hepatitis b/, 'HBSAG'], [/hcv|hepatitis c/, 'ANTI_HCV'], [/stool antigen/, 'HP_SAG'], [/hcg/, 'BHCG'], [/\bama\b|mitochondrial/, 'AMA'], [/\bana\b/, 'ANA']];
  var GROUP_WORDS = [[/marsh|grade/, 'marsh'], [/site|organ|specimen/, 'site'], [/morpholog|tumou?r type|icd/, 'morphology'], [/age/, 'age_band'], [/sex|gender/, 'sex'],
    [/rule/, 'rule'], [/flag|status/, 'flag_status'], [/decision|outcome/, 'decision'], [/year/, 'year'], [/month/, 'month']];
  var TB_GROUP = ['AFB', 'TB_PCR', 'MTB_CULT', 'IGRA'];

  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function addMonths(ym, k) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }

  function parse(q, now) {
    var s = String(q || '').toLowerCase().replace(/[“”]/g, '"'), spec = {}, unknown = [];
    var groupPart = '', gm = /(?:grouped by|group by|broken down by|split by|\bby\b|\bper\b)\s+([a-z\- ]+?)(?:[,.?]|$)/.exec(s);
    if (gm) { groupPart = gm[1]; s = s.replace(gm[0], ' '); GROUP_WORDS.some(function (g) { if (g[0].test(groupPart)) { spec.group_by = g[1]; return true; } }); }

    SITE_WORDS.forEach(function (w) { if (w[0].test(s)) (spec.site = spec.site || []).push(w[1]); });
    TUMOUR_WORDS.some(function (w) { if (w[0].test(s)) { spec.morphology = w[1]; return true; } });
    if (!spec.morphology && /\b(tumou?rs?|cancers?|malignan\w*|carcinomas?)\b/.test(s)) spec.tumour = true;
    FINDING_WORDS.forEach(function (w) { var m = w[0].exec(s); if (m) (spec.finding = spec.finding || []).push(typeof w[1] === 'function' ? w[1](m) : w[1]); });
    if (spec.morphology && spec.finding) spec.finding = spec.finding.filter(function (f) { return f !== 'lymphoma' && f !== 'plasmaCellNeoplasm'; });
    if (spec.finding && !spec.finding.length) delete spec.finding;

    // missing tests: "without a TB test", "no AFP", "missing CEA"
    var miss = /(?:without|no|missing|not tested for|lacking)\s+(?:an?\s+|any\s+)?([a-z0-9\- ]+?)(?:\s+(?:test|result|on file))?(?:[,.?]|\s+and\b|\s+in\b|$)/g, mm;
    while ((mm = miss.exec(s))) {
      var w = mm[1];
      if (/\btb\b|tubercul|mycobacter/.test(w)) (spec.lab_missing = spec.lab_missing || []).push(TB_GROUP);
      else TEST_WORDS.some(function (t) { if (t[0].test(w)) { (spec.lab_missing = spec.lab_missing || []).push([t[1]]); return true; } });
    }

    // lab conditions: "<test> over 10 times the upper limit", "<test> above 10", "raised AFP", "positive HBsAg"
    TEST_WORDS.forEach(function (t) {
      var re = new RegExp('(' + t[0].source + ')([^,.;]{0,60})', 'g'), m;
      var pre = new RegExp('(raised|high|elevated|low|positive|negative|abnormal)\\s+(?:\\w+\\s+){0,2}?(' + t[0].source + ')').exec(s);
      if (spec.lab_missing && spec.lab_missing.some(function (g) { return g.length === 1 && g[0] === t[1]; })) return;
      while ((m = re.exec(s))) {
        var tail = m[m.length - 1], c;
        if ((c = /(over|above|>=?|greater than|more than|at least|under|below|<=?|less than)\s*(\d+(?:\.\d+)?)\s*(?:x|×|times)\s*(?:the\s+)?(?:upper limit|uln|normal)/.exec(tail)))
          return addLab(spec, { test: t[1], op: op(c[1]), uln: +c[2] });
        if ((c = /(\d+(?:\.\d+)?)\s*(?:x|×|times)\s*(?:the\s+)?(?:upper limit|uln)/.exec(tail))) return addLab(spec, { test: t[1], op: '>=', uln: +c[1] });
        if ((c = /(over|above|>=?|greater than|more than|at least|under|below|<=?|less than)\s*(\d+(?:\.\d+)?)/.exec(tail)))
          return addLab(spec, { test: t[1], op: op(c[1]), value: +c[2] });
        if ((c = /^\s*(?:is\s+|was\s+)?(raised|high|elevated|low|positive|negative)/.exec(tail))) return addLab(spec, { test: t[1], interp: interp(c[1]) });
      }
      if (pre) addLab(spec, pre[1] === 'abnormal' ? { test: t[1], interp: 'H' } : { test: t[1], interp: interp(pre[1]) });
    });
    if (/raised (tumou?r )?marker/.test(s)) spec.marker_raised = true;

    if (/mismatch/.test(s)) (spec.flag_status = spec.flag_status || []).push('mismatch');
    if (/missing (tests?|work-?up)/.test(s)) (spec.flag_status = spec.flag_status || []).push('missing');
    if (!spec.flag_status && /\bflag(s|ged)?\b/.test(s)) spec.flag_status = ['mismatch', 'missing'];
    var rules = s.match(/\b(gi|liv|hem|inf|pro|onc)-\d\b/g); if (rules) spec.rule = rules.map(function (x) { return x.toUpperCase(); });
    if (/dismissed/.test(s)) spec.decision = ['dismissed']; else if (/unreviewed|not reviewed/.test(s)) spec.decision = ['unreviewed']; else if (/accepted/.test(s)) spec.decision = ['accepted'];

    if (/\b(men|males?)\b/.test(s)) spec.sex = 'M';
    if (/\b(women|females?)\b/.test(s)) spec.sex = 'F';
    var age = /(?:patients|people|men|women|aged?|adults|those)\s+(over|above|under|below|older than|younger than)\s+(\d{1,2})/.exec(s);
    if (age) { if (/over|above|older/.test(age[1])) spec.age_min = +age[2]; else spec.age_max = +age[2] - 1; }
    var last = /(?:last|past)\s+(\d+|one|two|three|five)?\s*(year|month)s?/.exec(s);
    if (last) { var k = { one: 1, two: 2, three: 3, five: 5 }[last[1]] || +last[1] || 1; spec.since = addMonths(now || today(), -(last[2] === 'year' ? 12 * k : k)); }
    var yr = /\bin (20\d\d)\b/.exec(s); if (yr) { spec.since = yr[1] + '-01'; spec.until = yr[1] + '-12'; }
    if (spec.site) spec.site = spec.site.filter(function (v, i, a) { return a.indexOf(v) === i; });
    return spec;
  }
  function op(w) { return /under|below|less|</.test(w) ? (/=/.test(w) ? '<=' : '<') : (/least|>=/.test(w) ? '>=' : '>'); }
  function interp(w) { return /raised|high|elevated/.test(w) ? 'H' : w === 'low' ? 'L' : w === 'positive' ? 'POS' : 'NEG'; }
  function addLab(spec, c) { (spec.labs = spec.labs || []).push(c); }

  // Keep only known keys and values, so a spec written by a model cannot inject anything
  function validate(x) {
    var s = {}, arr = function (v) { return Array.isArray(v) ? v.map(String) : v ? [String(v)] : null; };
    if (!x || typeof x !== 'object') return s;
    ['site', 'morphology', 'finding', 'flag_status', 'rule', 'decision'].forEach(function (k) { var v = arr(x[k]); if (v && v.length) s[k] = v; });
    if (x.tumour) s.tumour = true; if (x.marker_raised) s.marker_raised = true;
    if (Array.isArray(x.labs)) s.labs = x.labs.filter(function (l) { return l && T[l.test]; }).map(function (l) {
      var o = { test: l.test }; if (l.interp) o.interp = String(l.interp).toUpperCase(); else { o.op = ['>', '>=', '<', '<='].indexOf(l.op) > -1 ? l.op : '>';
        if (l.uln !== undefined) o.uln = +l.uln; else o.value = +l.value; } return o; });
    if (Array.isArray(x.lab_missing)) s.lab_missing = x.lab_missing.map(arr).filter(function (g) { return g && g.every(function (c) { return T[c]; }); });
    if (x.sex === 'M' || x.sex === 'F') s.sex = x.sex;
    ['age_min', 'age_max'].forEach(function (k) { if (x[k] !== undefined && !isNaN(+x[k])) s[k] = +x[k]; });
    ['since', 'until'].forEach(function (k) { if (/^\d{4}-\d{2}$/.test(x[k] || '')) s[k] = x[k]; });
    if (typeof x.group_by === 'string' && /^(marsh|site|morphology|age_band|sex|rule|flag_status|decision|year|month|interp:[A-Z0-9_]+)$/.test(x.group_by)) s.group_by = x.group_by;
    ['labs', 'lab_missing'].forEach(function (k) { if (s[k] && !s[k].length) delete s[k]; });
    return s;
  }

  function latest(r, test) { var l = r.labs.filter(function (x) { return x.test === test; }); l.sort(function (a, b) { return a.days_before_signout - b.days_before_signout; }); return l[0] || null; }
  function bandMin(b) { return b === '90+' ? 90 : b ? +b.split('-')[0] : null; }
  var MARKERS = ['AFP', 'BHCG', 'CEA', 'CALCITONIN', 'CA125', 'PSA', 'LDH'];

  function labOk(r, c) {
    var l = latest(r, c.test); if (!l) return false;
    if (c.interp) return l.interp === c.interp;
    var v = l.value_num; if (v === null) return false;
    var lim = c.uln !== undefined ? c.uln * T[c.test][3] : c.value;
    return c.op === '>' ? v > lim : c.op === '>=' ? v >= lim : c.op === '<' ? v < lim : v <= lim;
  }

  function match(spec, r) {
    if (spec.site && spec.site.indexOf(r.site) < 0) return false;
    if (spec.morphology && spec.morphology.indexOf(r.morphology) < 0) return false;
    if (spec.tumour && !r.morphology_label) return false;
    if (spec.finding && !spec.finding.every(function (f) { return r.findings.indexOf(f) > -1 || (f === 'granuloma' && r.findings.indexOf('granuloma') > -1); })) return false;
    if (spec.labs && !spec.labs.every(function (c) { return labOk(r, c); })) return false;
    if (spec.lab_missing && !spec.lab_missing.every(function (g) { return g.every(function (t) { return !latest(r, t); }); })) return false;
    if (spec.marker_raised && !r.labs.some(function (l) { return MARKERS.indexOf(l.test) > -1 && l.interp === 'H'; })) return false;
    var fl = r.flags.filter(function (f) { return f.status !== 'ok'; });
    if (spec.flag_status && !fl.some(function (f) { return spec.flag_status.indexOf(f.status) > -1; })) return false;
    if (spec.rule && !fl.some(function (f) { return spec.rule.indexOf(f.rule) > -1; })) return false;
    if (spec.decision && !fl.some(function (f) { return spec.decision.indexOf(f.decision) > -1; })) return false;
    if (spec.sex && r.sex !== spec.sex) return false;
    var a = bandMin(r.age_band);
    if (spec.age_min !== undefined && (a === null || a + 9 < spec.age_min)) return false;   // 10-year bands: keep a band if any of it qualifies
    if (spec.age_max !== undefined && (a === null || a > spec.age_max)) return false;
    if (spec.since && r.signout_month < spec.since) return false;
    if (spec.until && r.signout_month > spec.until) return false;
    return true;
  }

  function groupKeys(g, r) {
    var fl = r.flags.filter(function (f) { return f.status !== 'ok'; });
    if (g === 'marsh') { var m = r.findings.filter(function (f) { return /^marsh=/.test(f); })[0]; return [m ? 'Marsh ' + m.slice(6) : 'No Marsh grade']; }
    if (g === 'morphology') return [r.morphology ? r.morphology + ' ' + r.morphology_label : (r.morphology_label || 'Not a coded tumour')];
    if (g === 'rule') return fl.length ? fl.map(function (f) { return f.rule; }) : ['No flag'];
    if (g === 'flag_status') return fl.length ? fl.map(function (f) { return f.status; }).filter(function (v, i, a) { return a.indexOf(v) === i; }) : ['No flag'];
    if (g === 'decision') return fl.length ? fl.map(function (f) { return f.decision; }).filter(function (v, i, a) { return a.indexOf(v) === i; }) : ['No flag'];
    if (g === 'year') return [r.signout_month.slice(0, 4)];
    if (g === 'month') return [r.signout_month];
    if (/^interp:/.test(g)) { var l = latest(r, g.slice(7)); return [l ? l.interp || 'Value' : 'Not on file']; }
    return [r[g] || 'Unknown'];
  }

  function run(spec, records) {
    var rows = records.filter(function (r) { return match(spec, r); });
    var groups = null;
    if (spec.group_by) {
      var m = {};
      rows.forEach(function (r) { groupKeys(spec.group_by, r).forEach(function (k) { m[k] = (m[k] || 0) + 1; }); });
      groups = Object.keys(m).sort().map(function (k) { return { key: k, n: m[k], pct: rows.length ? Math.round(100 * m[k] / rows.length) : 0 }; });
    }
    return { rows: rows, groups: groups, total: records.length };
  }

  function describe(spec) {
    var o = [];
    var opw = { '>': 'over', '>=': 'at least', '<': 'under', '<=': 'at most' };
    var iw = { H: 'raised', L: 'low', POS: 'positive', NEG: 'negative', N: 'normal' };
    if (spec.site) o.push('Site: ' + spec.site.join(' or '));
    if (spec.morphology) o.push('ICD-O-3: ' + spec.morphology.join(' or '));
    if (spec.tumour) o.push('Any coded tumour');
    if (spec.finding) spec.finding.forEach(function (f) { o.push('Finding: ' + f.replace('marsh=', 'Marsh ')); });
    if (spec.labs) spec.labs.forEach(function (l) { var n = T[l.test][0]; o.push(l.interp ? n + ' ' + iw[l.interp] : n + ' ' + opw[l.op] + ' ' + (l.uln !== undefined ? l.uln + '× ULN' : l.value + ' ' + T[l.test][1])); });
    if (spec.lab_missing) spec.lab_missing.forEach(function (g) { o.push('No ' + (g.length > 1 ? 'TB test (' + g.map(function (c) { return T[c][0]; }).join(', ') + ')' : T[g[0]][0]) + ' on file'); });
    if (spec.marker_raised) o.push('Any tumour marker raised');
    if (spec.flag_status) o.push('Flag: ' + spec.flag_status.join(' or '));
    if (spec.rule) o.push('Rule: ' + spec.rule.join(', '));
    if (spec.decision) o.push('Decision: ' + spec.decision.join(', '));
    if (spec.sex) o.push(spec.sex === 'M' ? 'Men' : 'Women');
    if (spec.age_min !== undefined) o.push('Age band reaching ' + spec.age_min + '+');
    if (spec.age_max !== undefined) o.push('Age band under ' + (spec.age_max + 1));
    if (spec.since || spec.until) o.push('Signed out ' + (spec.since || '…') + ' to ' + (spec.until || 'now'));
    if (spec.group_by) o.push('Grouped by ' + spec.group_by.replace('_', ' ').replace('interp:', 'result of '));
    return o;
  }

  function methods(spec, res, version) {
    var months = res.rows.map(function (r) { return r.signout_month; }).sort();
    var crit = describe(spec).filter(function (d) { return !/^Grouped/.test(d); });
    return 'Cases were identified in the Correlate registry (rule set ' + version + '), which holds one de-identified record per pathology case checked at sign-out. ' +
      'Of ' + res.total + ' records, ' + res.rows.length + ' met the criteria' + (crit.length ? ' (' + crit.join('; ') + ')' : '') +
      (months.length ? ', signed out between ' + months[0] + ' and ' + months[months.length - 1] : '') + '. ' +
      'Diagnoses were coded from the pathology report (ICD-O-3 for tumours; structured findings otherwise). Laboratory results reported up to sign-out were linked by test code (LOINC where mapped), and the most recent value of each test was used. ' +
      'Records were de-identified at source: case numbers replaced by salted identifiers, ages grouped in 10-year bands, dates expressed as days before sign-out, and report text not retained. ' +
      (spec.group_by ? 'Counts are shown by ' + spec.group_by.replace('_', ' ') + '. ' : '') + 'Results are descriptive.';
  }

  function csv(spec, rows) {
    var tests = (spec.labs || []).map(function (l) { return l.test; }).concat(spec.marker_raised ? MARKERS : []);
    tests = tests.filter(function (v, i, a) { return a.indexOf(v) === i; });
    var head = ['record_id', 'signout_month', 'age_band', 'sex', 'site', 'topography', 'morphology', 'findings'];
    tests.forEach(function (t) { head.push(t + '_value', t + '_interp'); });
    head.push('flags');
    var q = function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; };
    return [head.join(',')].concat(rows.map(function (r) {
      var row = [r.record_id, r.signout_month, r.age_band, r.sex, r.site, r.topography, r.morphology, r.findings.join('; ')];
      tests.forEach(function (t) { var l = latest(r, t); row.push(l ? l.value_text : '', l ? l.interp : ''); });
      row.push(r.flags.filter(function (f) { return f.status !== 'ok'; }).map(function (f) { return f.rule + ':' + f.status + ':' + f.decision; }).join('; '));
      return row.map(q).join(',');
    })).join('\n');
  }

  // Vocabulary handed to a language model so it can write a spec (no records included)
  function vocabulary() {
    return { sites: D.SITES, tests: Object.keys(T).map(function (k) { return k + ' (' + T[k][0] + (T[k][1] ? ', ' + T[k][1] : '') + ', ULN ' + T[k][3] + ')'; }),
      findings: ['marsh=0..3', 'granuloma', 'necrotising', 'aihPattern', 'pbcPattern', 'heavyIron', 'lymphoma', 'plasmaCellNeoplasm', 'autoimmuneGastritis', 'hpNotSeen', 'chronicActiveGastritis', 'hcc', 'colorectalCa', 'germCell', 'pureSeminoma', 'medullaryThyroid', 'ovarianCa'],
      morphology: ['8170/3 HCC', '8140/3 adenocarcinoma', '9061/3 seminoma', '9064/3 germ cell tumour', '8345/3 medullary thyroid', '8461/3 high-grade serous', '8441/3 serous', '9680/3 DLBCL', '9590/3 lymphoma'],
      rules: ['GI-1..GI-5', 'LIV-1..LIV-4', 'HEM-1..HEM-4', 'INF-1', 'PRO-1', 'ONC-1..ONC-5'], tb_group: TB_GROUP };
  }

  var api = { parse: parse, validate: validate, run: run, describe: describe, methods: methods, csv: csv, vocabulary: vocabulary };
  if (isNode) module.exports = api;
  root.CorrelateQuery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
