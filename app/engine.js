/* Correlate. Copyright 2026 Katia Al-Sawalha. Licensed under the Apache License 2.0 (see LICENSE and NOTICE). Research prototype, not for clinical use. */
/* Correlate prototype: finding extractor + rule engine.
   Rules follow "Correlate step 1: first rule set" (draft, pending pathologist review).

   Pipeline:  report text --extract()--> findings  --rules--> flags
   In the real product, extract() would be an LLM reading the draft report.
   Here it is keyword matching with simple negation, so the prototype runs offline. */
(function (root) {
  var TESTS = (root.CorrelateData || (typeof require !== 'undefined' ? require('./cases.js') : {})).TESTS;

  /* ---------- 1. Findings from report text ---------- */
  var NEG = /\b(no|not|without|negative for|absence of|absent)\b[^.;]{0,25}$/i;

  // true if re matches somewhere not preceded (same sentence, ~25 chars) by a negation word
  function pos(text, re) {
    var g = new RegExp(re.source, 'gi'), m;
    while ((m = g.exec(text))) {
      var before = text.slice(Math.max(0, m.index - 40), m.index);
      if (!NEG.test(before)) return true;
    }
    return false;
  }

  function extract(report, site) {
    var t = String(report || ''), f = { site: site || 'other' };
    // Marsh grade: explicit grade wins, then phrases
    var mm = /marsh\s*(0|1|2|3)\s*([abc])?/i.exec(t);
    if (site === 'duodenum') {
      if (mm) f.marsh = +mm[1];
      else if (pos(t, /villous atrophy/)) f.marsh = 3;
      else if (pos(t, /(increased|increase in) intraepithelial lymphocytes/)) f.marsh = 1;
      else if (/normal villous architecture/i.test(t)) f.marsh = 0;
    }
    f.chronicActiveGastritis = pos(t, /chronic active gastritis/);
    f.hpNotSeen = /(h(elicobacter)?\.?\s*pylori)[^.]{0,40}(not identified|not seen|absent|negative)/i.test(t) ||
                  /\b(no|negative for)\s+(h(elicobacter)?\.?\s*pylori)/i.test(t);
    f.autoimmuneGastritis = pos(t, /(corpus|body)[- ](restricted|predominant) atrophic|autoimmune (atrophic )?gastritis/);
    f.hepatitis = site === 'liver' && pos(t, /hepatitis|portal inflammation|lobular inflammation/);
    f.aihPattern = site === 'liver' && pos(t, /interface hepatitis/) && /plasma cell/i.test(t);
    f.pbcPattern = site === 'liver' && pos(t, /florid duct lesion|primary biliary|ductopenia|bile duct loss/);
    var ir = /grade\s*(3|4|iii|iv)\s*(hepatocellular|hepatocyte)?\s*(iron|siderosis)/i.exec(t);
    f.heavyIron = site === 'liver' && !!ir;
    f.plasmaCellNeoplasm = pos(t, /plasma cell (neoplasm|myeloma)|plasmacytoma|multiple myeloma/) ||
                           (/plasma cells/i.test(t) && /(light chain restricted|monotypic|clonal)/i.test(t) && !/polytypic/i.test(t));
    var pc = /plasma cells[^.]{0,30}?(\d{1,3})\s*%/i.exec(t);
    if (pc) f.plasmaCellPct = +pc[1];
    f.lymphoma = pos(t, /lymphoma/);
    f.marrowNoAbnormality = site === 'marrow' && /no evidence of (malignancy|neoplasia|an? abnormal infiltrate)|reactive marrow|no significant abnormality/i.test(t) && !f.plasmaCellNeoplasm && !f.lymphoma;
    f.ironAbsent = /iron stores (are )?absent|absent (storage )?iron/i.test(t);
    f.granuloma = pos(t, /granulom/);
    f.necrotising = /necroti[sz]ing|caseat/i.test(t) && f.granuloma;
    f.prostateBenign = site === 'prostate' && /benign|no evidence of (malignancy|carcinoma)/i.test(t) && !pos(t, /adenocarcinoma|carcinoma/);
    // Oncology findings
    f.hcc = pos(t, /hepatocellular carcinoma/);
    f.colorectalCa = (site === 'colon' || /\b(colon|colonic|rectum|rectal|sigmoid|caecum|cecum|colectomy)\b/i.test(t)) && pos(t, /adenocarcinoma/);
    f.germCell = (site === 'testis' || /orchidectomy|testis|testicular/i.test(t)) && pos(t, /seminoma|germ cell tumou?r|embryonal carcinoma|yolk sac|choriocarcinoma|teratoma/);
    f.pureSeminoma = f.germCell && pos(t, /seminoma/) && !pos(t, /non-?seminoma|mixed germ cell|embryonal carcinoma|yolk sac|choriocarcinoma|teratoma/);
    f.medullaryThyroid = pos(t, /medullary (thyroid )?carcinoma/);
    f.ovarianCa = (site === 'ovary' || /ovar/i.test(t)) && pos(t, /serous carcinoma|ovarian carcinoma|endometrioid carcinoma|clear cell carcinoma/);
    return f;
  }

  // Human-readable list of what was found (shown as chips in the UI)
  function describe(f) {
    var out = [];
    if (f.marsh !== undefined) out.push('Marsh ' + f.marsh);
    if (f.chronicActiveGastritis) out.push('Chronic active gastritis');
    if (f.hpNotSeen) out.push('H. pylori not seen');
    if (f.autoimmuneGastritis) out.push('Autoimmune gastritis pattern');
    if (f.hepatitis) out.push('Hepatitis pattern');
    if (f.aihPattern) out.push('Autoimmune hepatitis pattern');
    if (f.pbcPattern) out.push('PBC pattern');
    if (f.heavyIron) out.push('Heavy hepatocyte iron');
    if (f.plasmaCellNeoplasm) out.push('Plasma cell neoplasm' + (f.plasmaCellPct ? ' (' + f.plasmaCellPct + '%)' : ''));
    if (f.lymphoma) out.push('Lymphoma');
    if (f.marrowNoAbnormality) out.push('Marrow: no abnormality');
    if (f.ironAbsent) out.push('Marrow iron absent');
    if (f.granuloma) out.push(f.necrotising ? 'Necrotising granulomas' : 'Granulomas');
    if (f.prostateBenign) out.push('Benign prostate');
    if (f.hcc) out.push('Hepatocellular carcinoma');
    if (f.colorectalCa) out.push('Colorectal adenocarcinoma');
    if (f.germCell) out.push(f.pureSeminoma ? 'Pure seminoma' : 'Germ cell tumour');
    if (f.medullaryThyroid) out.push('Medullary thyroid carcinoma');
    if (f.ovarianCa) out.push('Ovarian carcinoma');
    return out;
  }

  /* ---------- 2. Lab helpers ---------- */
  function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }

  // labs: [{code, value, date}] -> lookup restricted to window (days before sign-out)
  function labView(labs, signout, windowDays) {
    var inWin = labs.filter(function (l) {
      var d = daysBetween(l.date, signout);
      return l.value !== '' && d >= 0 && d <= windowDays;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    function all(code) { return inWin.filter(function (l) { return l.code === code; }); }
    function last(code) { var a = all(code); return a.length ? a[a.length - 1] : null; }
    return { all: all, last: last, has: function (c) { return !!last(c); } };
  }
  function num(l) { var n = parseFloat(String(l.value).replace(',', '.')); return isNaN(n) ? null : n; }
  function isPos(l) {
    var v = String(l.value);
    if (/not detected|non-?reactive|negative|^neg/i.test(v)) return false;
    return /^pos|positive|detected|reactive|present|m-?band|paraprotein/i.test(v);
  }
  function name(code) { return TESTS[code] ? TESTS[code][0] : code; }
  function uln(code) { return TESTS[code] ? TESTS[code][3] : null; }
  function show(l) {
    var t = TESTS[l.code] || [l.code, ''];
    return t[0] + ' ' + l.value + (t[1] ? ' ' + t[1] : '') + ' (' + l.date + ')';
  }
  function missingOf(L, codes) { return codes.filter(function (c) { return !L.has(c); }); }

  /* ---------- 3. Rules ----------
     Each rule: when(f) decides if it applies; check(f, L) returns
     { status: 'mismatch' | 'missing' | 'ok', evidence: [..], comment } */
  var R = [];
  function rule(o) { o.window = o.window || 180; R.push(o); }

  rule({ id: 'GI-1', area: 'Duodenum', title: 'Normal duodenum, tTG-IgA very high',
    when: function (f) { return f.site === 'duodenum' && f.marsh === 0; },
    check: function (f, L) {
      var t = L.last('TTG_IGA');
      if (!t) return null;
      var x = num(t) / uln('TTG_IGA');
      if (x >= 10) return { status: 'mismatch', evidence: ['Report: Marsh 0', show(t) + ' = ' + x.toFixed(1) + '× ULN'],
        comment: 'Histology is normal but tTG-IgA is markedly raised (' + x.toFixed(0) + '× ULN). Consider patchy disease, further biopsies including the bulb, EMA, and whether the patient was on a gluten-free diet.' };
      return { status: 'ok', evidence: [show(t) + ' = ' + x.toFixed(1) + '× ULN, below the 10× cut-off'] };
    } });

  rule({ id: 'GI-2', area: 'Duodenum', title: 'Villous atrophy, tTG-IgA negative',
    when: function (f) { return f.site === 'duodenum' && f.marsh === 3; },
    check: function (f, L) {
      var t = L.last('TTG_IGA'); if (!t) return null;
      if (num(t) > uln('TTG_IGA')) return { status: 'ok', evidence: [show(t) + ': positive, fits villous atrophy'] };
      var a = L.last('IGA_TOTAL');
      if (!a) return { status: 'missing', evidence: ['Report: villous atrophy (Marsh 3)', show(t) + ': negative', 'Total IgA not on file'],
        comment: 'Villous atrophy with negative tTG-IgA. Total IgA is not on file; IgA deficiency gives false-negative tTG-IgA. Suggest total IgA and IgG-based serology.' };
      if (num(a) < TESTS.IGA_TOTAL[2]) return { status: 'mismatch', evidence: ['Report: villous atrophy (Marsh 3)', show(t) + ': negative', show(a) + ': low (IgA deficiency)'],
        comment: 'Villous atrophy with negative tTG-IgA in the setting of low total IgA. The negative result is unreliable; suggest IgG-based serology (DGP-IgG or tTG-IgG).' };
      return { status: 'mismatch', evidence: ['Report: villous atrophy (Marsh 3)', show(t) + ': negative', show(a) + ': normal'],
        comment: 'Seronegative villous atrophy. Consider other causes such as drugs (olmesartan), giardia, common variable immunodeficiency and tropical sprue; HLA-DQ2/DQ8 typing may help.' };
    } });

  rule({ id: 'GI-3', area: 'Duodenum', title: 'Duodenal lymphocytosis or atrophy, no serology',
    when: function (f) { return f.site === 'duodenum' && f.marsh >= 1; },
    check: function (f, L) {
      if (L.has('TTG_IGA')) return { status: 'ok', evidence: [show(L.last('TTG_IGA'))] };
      return { status: 'missing', evidence: ['Report: Marsh ' + f.marsh, 'No tTG-IgA in the last ' + this.window + ' days'],
        comment: 'Coeliac serology (tTG-IgA with total IgA) is not on file; recommend testing to support interpretation.' };
    } });

  rule({ id: 'GI-4', area: 'Stomach', title: 'Active gastritis, H. pylori not seen',
    when: function (f) { return f.chronicActiveGastritis && f.hpNotSeen; },
    check: function (f, L) {
      var tests = L.all('HP_SAG').concat(L.all('UBT'));
      if (!tests.length) return { status: 'missing', evidence: ['Report: chronic active gastritis, organisms not seen', 'No stool antigen or breath test on file'],
        comment: 'Chronic active gastritis without visible organisms and no non-invasive H. pylori test on file. Suggest H. pylori immunostain or stool antigen / breath test.' };
      var p = tests.filter(isPos);
      if (p.length) return { status: 'mismatch', evidence: ['Report: H. pylori not seen', show(p[0]) + ': positive'],
        comment: 'Organisms not seen on histology, but ' + name(p[0].code) + ' is positive. Consider recent PPI or antibiotic use; an H. pylori immunostain may help.' };
      return { status: 'ok', evidence: tests.map(show) };
    } });

  rule({ id: 'GI-5', area: 'Stomach', title: 'Autoimmune gastritis pattern, workup incomplete',
    when: function (f) { return f.autoimmuneGastritis; },
    check: function (f, L) {
      var miss = missingOf(L, ['B12']);
      if (!L.has('IFAB') && !L.has('PCA')) miss.push('IFAB');
      var ev = ['Report: corpus-restricted atrophic gastritis'];
      var b = L.last('B12'); if (b) ev.push(show(b) + (num(b) < TESTS.B12[2] ? ': low' : ''));
      if (!miss.length) return { status: 'ok', evidence: ev };
      ev.push('Not on file: ' + miss.map(function (c) { return c === 'IFAB' ? 'intrinsic factor or parietal cell antibody' : name(c); }).join(', '));
      return { status: 'missing', evidence: ev,
        comment: 'Pattern suggests autoimmune atrophic gastritis. Suggest ' + miss.map(function (c) { return c === 'IFAB' ? 'intrinsic factor and parietal cell antibodies' : 'vitamin B12'; }).join(' and ') + '.' };
    } });

  rule({ id: 'LIV-1', area: 'Liver', title: 'Hepatitis pattern, viral serology not on file',
    when: function (f) { return f.hepatitis; },
    check: function (f, L) {
      var miss = missingOf(L, ['HBSAG', 'ANTI_HCV']);
      if (miss.length) return { status: 'missing', evidence: ['Report: hepatitis pattern', 'Not on file: ' + miss.map(name).join(', ')],
        comment: 'Viral hepatitis serology (' + miss.map(name).join(', ') + ') is not on file; recommend testing.' };
      var p = ['HBSAG', 'ANTI_HCV'].map(L.last).filter(isPos);
      return { status: 'ok', evidence: ['HBSAG', 'ANTI_HCV'].map(function (c) { return show(L.last(c)); }).concat(p.length ? ['Positive viral marker: fits viral hepatitis'] : []) };
    } });

  rule({ id: 'LIV-2', area: 'Liver', title: 'Autoimmune hepatitis pattern, serology',
    when: function (f) { return f.aihPattern; },
    check: function (f, L) {
      var miss = missingOf(L, ['IGG', 'ANA', 'ASMA']);
      if (miss.length) return { status: 'missing', evidence: ['Report: plasma-cell-rich interface hepatitis', 'Not on file: ' + miss.map(name).join(', ')],
        comment: 'Histology suggests autoimmune hepatitis. Suggest ' + miss.map(name).join(', ') + '.' };
      var g = L.last('IGG'), a = L.last('ANA'), s = L.last('ASMA');
      if (num(g) <= uln('IGG') && !isPos(a) && !isPos(s)) return { status: 'mismatch', evidence: [show(g) + ': normal', show(a), show(s)],
        comment: 'Autoimmune hepatitis pattern, but IgG is normal and autoantibodies are negative. Consider drug-induced liver injury and seronegative AIH.' };
      return { status: 'ok', evidence: [show(g), show(a), show(s)] };
    } });

  rule({ id: 'LIV-3', area: 'Liver', title: 'PBC pattern, AMA and ALP',
    when: function (f) { return f.pbcPattern; },
    check: function (f, L) {
      var miss = missingOf(L, ['AMA', 'ALP']);
      if (miss.length) return { status: 'missing', evidence: ['Report: bile duct injury (PBC pattern)', 'Not on file: ' + miss.map(name).join(', ')],
        comment: 'Bile duct pattern suggests PBC. Suggest ' + miss.map(name).join(' and ') + '.' };
      var m = L.last('AMA'), p = L.last('ALP');
      if (!isPos(m) && num(p) <= uln('ALP')) return { status: 'mismatch', evidence: ['Report: florid duct lesions', show(p) + ': normal', show(m)],
        comment: 'PBC pattern on biopsy, but ALP is normal and AMA is negative. Consider PBC-specific ANA (sp100, gp210), drug injury, sarcoidosis or other causes of duct damage.' };
      return { status: 'ok', evidence: [show(p), show(m)] };
    } });

  rule({ id: 'LIV-4', area: 'Liver', title: 'Heavy hepatocyte iron, iron studies',
    when: function (f) { return f.heavyIron; },
    check: function (f, L) {
      var miss = missingOf(L, ['FERRITIN', 'TSAT']);
      if (miss.length) return { status: 'missing', evidence: ['Report: grade 3 to 4 hepatocellular iron', 'Not on file: ' + miss.map(name).join(', ')],
        comment: 'Heavy hepatocyte iron. Suggest ferritin and transferrin saturation, with HFE genotyping if raised.' };
      return { status: 'ok', evidence: [show(L.last('FERRITIN')), show(L.last('TSAT'))] };
    } });

  rule({ id: 'HEM-1', area: 'Haematology', title: 'Plasma cell neoplasm, paraprotein workup',
    when: function (f) { return f.plasmaCellNeoplasm; },
    check: function (f, L) {
      var miss = missingOf(L, ['SPEP', 'IFE']);
      if (!(L.has('FLC_K') && L.has('FLC_L'))) miss.push('FLC');
      var lab = function (c) { return c === 'FLC' ? 'serum free light chains' : name(c); };
      if (miss.length) return { status: 'missing', evidence: ['Report: plasma cell neoplasm' + (f.plasmaCellPct ? ', ' + f.plasmaCellPct + '% plasma cells' : ''), 'Not on file: ' + miss.map(lab).join(', ')],
        comment: 'Plasma cell neoplasm. Suggest ' + miss.map(lab).join(', ') + ' for classification and baseline.' };
      var k = L.last('FLC_K'), l = L.last('FLC_L');
      return { status: 'ok', evidence: [show(L.last('SPEP')), show(L.last('IFE')), 'Kappa/lambda ratio ' + (num(k) / num(l)).toFixed(2)] };
    } });

  rule({ id: 'HEM-2', area: 'Haematology', title: 'Lymphoma, staging bloods',
    when: function (f) { return f.lymphoma; },
    check: function (f, L) {
      var miss = missingOf(L, ['LDH', 'HB', 'WBC', 'PLT']);
      if (miss.length) return { status: 'missing', evidence: ['Report: lymphoma', 'Not on file: ' + miss.map(name).join(', ')],
        comment: (miss.indexOf('LDH') > -1 ? 'LDH' : 'A full blood count') + ' is not on file; needed for staging and prognostic scores (IPI).' };
      return { status: 'ok', evidence: [show(L.last('LDH'))] };
    } });

  rule({ id: 'HEM-3', area: 'Haematology', title: 'Normal marrow, abnormal blood count',
    when: function (f) { return f.marrowNoAbnormality; },
    check: function (f, L) {
      var w = L.last('WBC'), h = L.last('HB'), p = L.last('PLT'), b = L.last('PB_BLASTS');
      if (!w && !h && !p && !b) return null;
      var ev = ['Report: marrow without abnormality'];
      if (b && num(b) > 0) {
        ev.push(show(b));
        return { status: 'mismatch', evidence: ev, comment: 'Marrow reported without abnormality, but blasts are seen in the blood. Consider a sampling problem, flow cytometry on blood, or repeat marrow.' };
      }
      if (w && h && p && num(w) < 4 && num(h) < 10 && num(p) < 150) {
        ev.push(show(w), show(h), show(p));
        return { status: 'mismatch', evidence: ev, comment: 'Marrow reported without abnormality, but the patient is pancytopenic. Consider hypocellular or patchy disease, sampling problem, or peripheral causes.' };
      }
      return { status: 'ok', evidence: [w, h, p].filter(Boolean).map(show) };
    } });

  rule({ id: 'HEM-4', area: 'Haematology', title: 'Absent marrow iron, high ferritin',
    when: function (f) { return f.ironAbsent; },
    check: function (f, L) {
      var fe = L.last('FERRITIN'); if (!fe) return null;
      if (num(fe) > 100) return { status: 'mismatch', evidence: ['Report: marrow iron stores absent', show(fe)],
        comment: 'Absent marrow iron with ferritin above 100. Ferritin rises with inflammation; consider combined iron deficiency and anaemia of inflammation, or check that the iron stain had enough particles.' };
      return { status: 'ok', evidence: [show(fe) + ': fits iron deficiency'] };
    } });

  rule({ id: 'INF-1', area: 'Infection', title: 'Granulomas, TB not excluded', window: 90,
    when: function (f) { return f.granuloma; },
    check: function (f, L) {
      var tissue = ['AFB', 'TB_PCR', 'MTB_CULT'].filter(L.has);
      var ev = ['Report: ' + (f.necrotising ? 'necrotising ' : '') + 'granulomas'];
      var p = tissue.concat(L.has('IGRA') ? ['IGRA'] : []).map(L.last).filter(isPos);
      if (p.length) return { status: 'ok', evidence: ev.concat(p.map(show), ['Positive result: fits mycobacterial infection']) };
      if (!tissue.length) return { status: 'missing', evidence: ev.concat(['No AFB stain, TB PCR or culture on file']),
        comment: 'Granulomas present; mycobacterial infection has not been excluded. Suggest AFB stain and TB PCR or culture on tissue' + (L.has('IGRA') ? '.' : ', and IGRA.') };
      return { status: 'ok', evidence: ev.concat(tissue.map(function (c) { return show(L.last(c)); })) };
    } });

  rule({ id: 'PRO-1', area: 'Prostate', title: 'Benign biopsy, high or rising PSA', window: 730,
    when: function (f) { return f.prostateBenign; },
    check: function (f, L) {
      var ps = L.all('PSA'); if (!ps.length) return null;
      var last = ps[ps.length - 1], prev = ps[ps.length - 2];
      var high = num(last) > 10, rising = prev && num(last) > num(prev);
      if (high || rising) return { status: 'mismatch', evidence: ['Report: benign prostate'].concat(ps.slice(-3).map(show), [high && rising ? 'Above 10 and rising' : high ? 'Above 10 ng/mL' : 'Rising']),
        comment: 'Benign biopsy with ' + (high ? 'high' : '') + (high && rising ? ' and ' : '') + (rising ? 'rising' : '') + ' PSA. Sampling error is possible; consider MRI and repeat or targeted biopsy as per urology.' };
      return { status: 'ok', evidence: [show(last)] };
    } });

  /* Oncology: baseline tumour markers (look back 90 days) */
  function markerRule(id, title, flag, codes, why) {
    rule({ id: id, area: 'Oncology', title: title, window: 90,
      when: function (f) { return f[flag]; },
      check: function (f, L) {
        var miss = missingOf(L, codes);
        if (miss.length) return { status: 'missing', evidence: ['Report: ' + title.split(',')[0].toLowerCase(), 'Not on file: ' + miss.map(name).join(', ')],
          comment: 'Baseline ' + miss.map(name).join(' and ') + ' not on file in the last ' + this.window + ' days. ' + why };
        return { status: 'ok', evidence: codes.map(function (c) { var l = L.last(c); return show(l) + (num(l) > uln(c) ? ': raised' : ''); }) };
      } });
  }
  markerRule('ONC-1', 'Hepatocellular carcinoma, AFP', 'hcc', ['AFP'], 'AFP is used for prognosis and follow-up of HCC.');
  markerRule('ONC-2', 'Colorectal cancer, CEA', 'colorectalCa', ['CEA'], 'A pre-treatment CEA is the baseline for surveillance after resection.');

  rule({ id: 'ONC-3', area: 'Oncology', title: 'Germ cell tumour, serum markers', window: 90,
    when: function (f) { return f.germCell; },
    check: function (f, L) {
      var a = L.last('AFP');
      if (f.pureSeminoma && a && num(a) > uln('AFP')) return { status: 'mismatch', evidence: ['Report: pure seminoma', show(a) + ': raised'],
        comment: 'AFP is raised, but pure seminoma does not make AFP. Consider further sampling for a non-seminomatous component (for example yolk sac tumour); if AFP stays raised, the tumour is usually managed as non-seminoma.' };
      var miss = missingOf(L, ['AFP', 'BHCG', 'LDH']);
      if (miss.length) return { status: 'missing', evidence: ['Report: germ cell tumour', 'Not on file: ' + miss.map(name).join(', ')],
        comment: 'Serum tumour markers (' + miss.map(name).join(', ') + ') are not on file; they are needed for the S category of TNM staging and for follow-up.' };
      return { status: 'ok', evidence: ['AFP', 'BHCG', 'LDH'].map(function (c) { return show(L.last(c)); }) };
    } });

  markerRule('ONC-4', 'Medullary thyroid carcinoma, calcitonin and CEA', 'medullaryThyroid', ['CALCITONIN', 'CEA'], 'Calcitonin and CEA are the baseline for follow-up; also consider RET testing.');
  markerRule('ONC-5', 'Ovarian carcinoma, CA-125', 'ovarianCa', ['CA125'], 'CA-125 is the baseline for response and follow-up.');

  /* ---------- 4. Run ---------- */
  function run(c) {
    var f = extract(c.report, c.site), flags = [];
    R.forEach(function (r) {
      if (!r.when(f)) return;
      var L = labView(c.labs, c.signout, r.window);
      var res = r.check.call(r, f, L);
      if (res) flags.push(Object.assign({ id: r.id, area: r.area, title: r.title, window: r.window }, res));
    });
    var order = { mismatch: 0, missing: 1, ok: 2 };
    flags.sort(function (a, b) { return order[a.status] - order[b.status]; });
    return { findings: f, findingList: describe(f), flags: flags };
  }

  var api = { extract: extract, describe: describe, run: run, RULES: R };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Correlate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
