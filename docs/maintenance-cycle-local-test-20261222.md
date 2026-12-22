# Local maintenance cycle validation — 22 December 2026 (Riyadh)
  
Test data only. No live test asset, assignment, project access renewal, financial record or payment. Local PGlite PostgreSQL fixtures exercise the actual maintenance, inventory and procurement RPCs; fixture identity/permissions and execution inputs are simulated, so the test is not a browser end-to-end run.
  
- Corrective: new fixture pump, work order, execution report, consultant approval, owner approval, certificate, statement (125 SAR simulated), owner approval, closure.
- Preventive: one linked work order, reject stale revision, complete report and independent approvals, certificate, zero-value included statement, closure.
- Missing catalog item: technician, independent supervisor, procurement registration/matching, conversion without duplicate and cross-company restrictions.
- Catalog shortage: technician requests two units, independent supervisor, requisition, independent approval, purchase order, independent approval, receipt of two, issue of two, technician receipt and use of one, return of one, stock reconciliation and request closure. Separate fixture from the maintenance closing tests.
- Negative checks: premature reporting/closure, duplicate billing, self-approval, unauthorized access, cross-site access.
- Discovered and fixed stock receipt SQL ambiguity (bin_id). Migration remains pending production approval.
- Result: targeted 24 passing tests; Vite production build passes.
- Limitation: owner-approved statement and work order closure do not establish a real disbursement or bank payment. No browser end-to-end validation or production financial transactions.
