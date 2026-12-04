# Correlate

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24833527.svg)](https://doi.org/10.5281/zenodo.24833527)

**Concept and development by Katia Al-Sawalha. © 2026. Research prototype, not for clinical use.**

Correlate checks a pathology diagnosis against the patient's laboratory results before the report is signed out. It flags **mismatches** (for example a normal duodenal biopsy with a very high tTG-IgA) and **missing tests** (for example granulomas with no TB test), and suggests a comment for the pathologist. The pathologist makes every decision.

Each signed-out case is also saved as an anonymised, coded research record (ICD-O-3 for tumours, LOINC for labs). Researchers can search those records in plain English and export a cohort as CSV. The data stays inside the hospital.

## What the prototype does

- **Check cases:** a sign-out worklist with a flag panel (mismatch, missing test, consistent), evidence, suggested comments, and accept or dismiss with a reason.
- **Rule set:** 20 draft rules across GI, liver, haematology, infection, prostate and oncology (tumour markers).
- **Registry:** de-identified coded records. Salted IDs, 10-year age bands, dates as days before sign-out, and no report text.
- **Research search:** plain-English questions turned into a filter, with matching records, a summary table, a draft methods paragraph and CSV export.
- **Audit log** of every flag decision.

## Data

**All cases and records are synthetic.** They were written or generated for testing. No real patient data was used, and nothing was taken from any hospital or dataset. Reference ranges are sample values. Rule cut-offs are drafted from standard clinical practice and published guidance, and still need pathologist review.

## Run it

```
cd app
python3 -m http.server 8000
# open http://localhost:8000
```

## Code

| File | What it does |
| --- | --- |
| `app/engine.js` | Reads findings from report text, and holds the 20 rules |
| `app/cases.js` | Lab test catalogue and 20 synthetic cases |
| `app/registry.js` | Builds the de-identified coded record |
| `app/query.js` | Plain-English question to filter to results, plus CSV and methods text |
| `app/cohort.js` | Generates a synthetic research cohort for testing search |
| `app/schema.sql` | Database tables for a hospital-hosted version |
| `app/index.html` | The interface |

## Cite

Al-Sawalha, K. (2026). *Correlate: pre-sign-out correlation of pathology diagnoses with laboratory results* (v0.1.0) [Software]. Zenodo. https://doi.org/10.5281/zenodo.24833528

To cite all versions, use the concept DOI [10.5281/zenodo.24833527](https://doi.org/10.5281/zenodo.24833527). See also `CITATION.cff`.

## License

Apache License 2.0. See `LICENSE` and `NOTICE`. You may reuse and adapt this work, including commercially, provided you keep the copyright and `NOTICE` file crediting Katia Al-Sawalha and state any changes you make.
