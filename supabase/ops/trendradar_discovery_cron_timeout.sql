-- TrendRadar: give the EXISTING discovery job 291 an explicit pg_net timeout of 120000 ms.
--
-- Why this is not a migration: the Lovable agent's SQL tools refuse every statement that reads or rewrites a cron command
-- ("Agent SQL cannot inspect cron internals or author HTTP cron jobs"), and the managed schedule tool has no timeout
-- parameter. It therefore has to be run once with owner (root) database access. It is idempotent.
--
-- What it does: reads the stored command of job 291 inside the database, appends `timeout_milliseconds := 120000` as the
-- last argument of its single net.http_post(...) call and stores it back with cron.alter_job. Schedule, job id, name,
-- target and authentication are untouched; no second job is created; nothing of the command or its token is printed.
-- Jobs 283 and 284 are only checked, never changed.
--
-- STATUS: applied by the owner with root access on 2026-12-12 20:45:10 UTC; read-back 283 and 291 explicit 120000 ms,
-- 284 unchanged. Re-running is a no-op. Do NOT re-save job 291 with the managed schedule tool afterwards: it can write
-- the command back with the 5000 ms default. If that happens, run this script again.
--
-- Note: job 291 was created with the managed schedule tool. After this change that tool may refuse later edits of 291
-- (it compares the stored command); pause/resume with cron.alter_job(291, active := ...) keeps working.
DO $ops$
DECLARE cmd text; lc text; pos int; i int; depth int := 1; inq boolean := false; c text; endpos int; newcmd text; ms text;
BEGIN
  SELECT command INTO cmd FROM cron.job WHERE jobid = 291 AND jobname = 'trendradar-early-discovery-5min' AND schedule = '4-59/5 * * * *';
  IF cmd IS NULL THEN RAISE EXCEPTION 'job 291 not found with the expected name and schedule'; END IF;
  ms := substring(cmd FROM 'timeout_milliseconds[[:space:]]*:=[[:space:]]*([0-9]+)');
  IF ms IS NULL THEN
    IF cmd ILIKE '%timeout_milliseconds%' THEN RAISE EXCEPTION 'job 291 has a timeout in an unexpected form; not changed'; END IF;
    lc := lower(cmd);
    IF (length(lc) - length(replace(lc, 'net.http_post(', ''))) / length('net.http_post(') <> 1 THEN RAISE EXCEPTION 'job 291 does not hold exactly one net.http_post( call; not changed'; END IF;
    pos := position('net.http_post(' IN lc);
    i := pos + length('net.http_post(');
    WHILE i <= length(cmd) LOOP
      c := substr(cmd, i, 1);
      IF c = '''' THEN inq := NOT inq;
      ELSIF NOT inq THEN
        IF c = '(' THEN depth := depth + 1;
        ELSIF c = ')' THEN depth := depth - 1; IF depth = 0 THEN endpos := i; EXIT; END IF;
        END IF;
      END IF;
      i := i + 1;
    END LOOP;
    IF endpos IS NULL THEN RAISE EXCEPTION 'closing bracket of net.http_post( not found; not changed'; END IF;
    newcmd := substr(cmd, 1, endpos - 1) || ', timeout_milliseconds := 120000' || substr(cmd, endpos);
    PERFORM cron.alter_job(291, command := newcmd);
  ELSIF ms::int < 120000 THEN
    PERFORM cron.alter_job(291, command := regexp_replace(cmd, 'timeout_milliseconds[[:space:]]*:=[[:space:]]*[0-9]+', 'timeout_milliseconds := 120000'));
  END IF;
  ms := (SELECT substring(command FROM 'timeout_milliseconds[[:space:]]*:=[[:space:]]*([0-9]+)') FROM cron.job WHERE jobid = 291);
  IF ms IS NULL OR ms::int < 120000 THEN RAISE EXCEPTION 'job 291 timeout not set'; END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobid = 291 AND active AND schedule = '4-59/5 * * * *') THEN RAISE EXCEPTION 'job 291 schedule/active changed unexpectedly'; END IF;
END $ops$;

-- Safe read-back (booleans and numbers only, never the command):
SELECT jobid, schedule, active, command ILIKE '%timeout_milliseconds%' AS explicit_timeout,
       substring(command FROM 'timeout_milliseconds[[:space:]]*:=[[:space:]]*([0-9]+)') AS timeout_ms
  FROM cron.job WHERE jobid IN (283, 284, 291) ORDER BY jobid;
