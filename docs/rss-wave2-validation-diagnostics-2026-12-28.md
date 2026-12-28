# Wave2 validation diagnostic (read-only)

Existing diagnostic action, same verified scheduler/auth and pinned organization transport. Explicit request only:

```json
{"action":"rss_wave2_error_diagnostics","trigger":"rss_wave2_scheduler","job_id":"4c976af4-13d9-492c-a6f3-a1915bffffd5","validation_reasons":true}
```

This works only for an ingested 3–5 item completed Sol/low/2400 job with exact unique historical manifest, target, lane/fingerprint, request contract and stored input snapshot identity. No generic larger job inspection or raw output. The provider file is read by the existing GET-only verification/identity/bounded manifest path; incomplete/missing/duplicate/malformed lines fail closed as before. No POST, generation, repair, re-upload, settlement, database write or public apply. The actual `parseOutput` and `validProposal` bodies are unchanged; diagnostic code calls those first and reports rejection explanations only. Any unexplained validator mismatch remains an explicit unknown reason, never accepted.

Output aggregates:
- `parser_accepted_rows`, `parser_rejected_rows`, `provider_model_mismatch_rows`, `not_analyzed_provider_rows`, `stored_status_disagreements`.
- `rejection_buckets`: one bounded category per structurally rejected whole response (first rejection). Examples: reason/evidence/old-value/summary/SEO length, exact quote mismatch or normalization/case-only hint, scalar old value mismatch, entity old name/type/evidence, duplicate, malformed JSON, refusal, category/sample mismatch.
- `invalid_row_corrections_examined`, `individual_structural_pass`, `individual_structural_reject`, `individual_rejection_buckets`, `corrections_truncated_rows`: individual correction checks within rejected responses, bounded to four per row; the original row still remains rejected. `independently_fact_validated` remains **0**.

Interpretation: a length or normalized-quote-only rejection can flag a potentially repairable formatting problem, and multiple individually structural-passing corrections inside a rejected row can indicate avoidable all-or-nothing suppression. It does not show a correction is true. Exact source evidence, correct role/identity, source CAS and original public-field protection still require separate independent validation before any repair candidate can enter a future audited workflow. Do not recover invalid material by editing its historical status, bypassing evidence, or replaying a paid row. No raw provider text, source, IDs from the manifest, or candidate text is returned; the already-established requested job ID and fixed reason labels/counts only.
