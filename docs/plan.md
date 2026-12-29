# Implementation Plan

Goal: Customer-facing Next.js tool for external-system Excel adjustments.
Spec: docs/design.md.
Architecture: App Router handlers, ExcelJS, Node crypto encrypted session, filesystem job ledger. Vietnamese responsive UI. Use established libraries only. Never embed credentials or send real invoices in tests.

1. [ ] Domain + workbook: lib/invoices.mjs and lib/excel.mjs. Tests for shape, grouped lines, inconsistent headers, missing original, numeric/email/tax/date errors and sums, negative amounts, unknown columns, formulas, oversize files, sparse rows. Interface parseWorkbook(buffer) => {invoices, errors, rowCount}; errors {row,group,field,message}; invoices {group,rows,payload}.
2. [ ] Server: lib/auth.mjs, lib/upstream.mjs, lib/jobs.mjs and app/api routes. Tests encrypted cookies tamper/expiry, host validation, response parsing, error classification, dedup across jobs, concurrent requests, ownership and restart unknown. prepare upload => durable job; next => one upstream call; results => authenticated XLSX. Template endpoint generated workbook. Same-origin mutations and no-store responses.
3. [ ] UI: login, file input, validation summary and per-invoice preview, explicit send, progress and recoverable results; export template/result; logout clears preview. Resume latest current-user job. Minimal complete UI with disabled actions while busy and no direct API token exposure.
4. [ ] Verify: node --test; npm run build; HTTP smoke of anonymous protection/template routes; browser UI if available. Document start/deploy and limits. Report unavailable live integration separately.

Review focus: no remote call during prepare; no duplicate on timeout/reload; no cross-user job access; no silent ID/number corruption from Excel; no secret or credentials in logs/source.
