-- The reserve and transition routines use this exact three-term predicate to
-- find the earliest 2400-token low-reasoning Sol job. Index only matching
-- rows so the planner can avoid repeatedly detoasting every request.
-- Apply only with wave2 admission paused and all jobs settled. Do not alter
-- any gate, ACL, budget, row, timeout, or provider request.
CREATE INDEX rss_wave2_items_sol_2400_low_job_idx
  ON public.rss_wave2_items (job_id)
  WHERE request_line->'body'->'reasoning'->>'effort' = 'low'
    AND request_line->'body'->>'max_output_tokens' = '2400'
    AND request_line->'body'->>'model' = 'gpt-6.2-sol';
COMMENT ON INDEX public.rss_wave2_items_sol_2400_low_job_idx IS
  'Exact first-2400-canary lookup predicate; no change to eligibility.';
