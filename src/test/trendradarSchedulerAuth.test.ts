import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  schedulerToken: "scheduler-fixture-token-000000000000000000000000",
  jobToken: "collector-fixture-token-000000000000000000000000",
  serviceToken: "service-fixture-token-00000000000000000000000000",
  result: { data: [], error: null } as any,
  reads: vi.fn(),
  tokenJobs: vi.fn(),
}));

vi.mock("https://esm.sh/@supabase/supabase-js@2.45.0", () => ({
  createClient: () => ({
    from: (table: string) => {
      mock.reads(table);
      if (table === "internal_job_tokens") return {
        select: () => ({ in: async (column: string, values: string[]) => {
          mock.tokenJobs(column, values);
          if (mock.result instanceof Error) throw mock.result;
          return mock.result;
        } }),
      };
      return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "admin" } }) }) }) }) };
    },
    auth: { getUser: async (jwt: string) => ({ data: { user: jwt === "signed-in-admin-fixture" ? { id: "admin-user" } : null } }) },
  }),
}));

import { denyUntrustedCaller, isTrustedSchedulerCaller } from "../../supabase/functions/_shared/internal-auth";
import { authenticateCronRequest } from "../../supabase/functions/_shared/cron-auth";

const JOB = "trendradar-youtube-collector";
const request = (headers: Record<string, string> = {}) => new Request("https://example.test/worker", { headers });

describe("TrendRadar verified scheduler provenance", () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    vi.clearAllMocks();
    mock.result = { data: [{ job: JOB, token: mock.jobToken }, { job: "scheduler", token: mock.schedulerToken }], error: null };
    const env: Record<string, string> = {
      LOVABLE_CRON_SECRET: "managed-cron-fixture-secret",
      SUPABASE_SERVICE_ROLE_KEY: mock.serviceToken,
      SUPABASE_ANON_KEY: "anon-fixture",
    };
    vi.stubGlobal("Deno", { env: { get: (name: string) => env[name] } });
  });

  it("recognizes collector cron 283 from the same credential read as the normal guard", async () => {
    const req = request({ "x-internal-token": mock.schedulerToken });
    expect(authenticateCronRequest(req)).not.toBeNull();
    expect(isTrustedSchedulerCaller(req)).toBe(false); // a header alone is no proof
    expect(await denyUntrustedCaller(req, JOB)).toBeNull();
    expect(isTrustedSchedulerCaller(req)).toBe(true);
    expect(mock.tokenJobs).toHaveBeenCalledWith("job", [JOB, "scheduler"]);
    expect(mock.reads).toHaveBeenCalledTimes(1);
  });

  it("keeps the managed cron authorization used by discovery cron 291", () => {
    expect(authenticateCronRequest(request({ authorization: "Bearer managed-cron-fixture-secret" }))).toBeNull();
    expect(mock.reads).not.toHaveBeenCalled();
  });

  it.each([
    { authorization: "Bearer signed-in-admin-fixture" },
    { authorization: `Bearer ${mock.serviceToken}` },
    { "x-internal-token": mock.jobToken },
    { authorization: "Bearer signed-in-admin-fixture", "x-internal-token": "x".repeat(mock.schedulerToken.length) },
  ])("retains trusted manual access without inferring a cron slot: %o", async headers => {
    const req = request(headers);
    expect(await denyUntrustedCaller(req, JOB)).toBeNull();
    expect(isTrustedSchedulerCaller(req)).toBe(false);
  });

  it.each([{}, { "x-internal-token": "scheduler" }, { "x-internal-token": "x".repeat(mock.schedulerToken.length) }])("rejects an untrusted caller without recording scheduler provenance", async headers => {
    const req = request(headers);
    expect((await denyUntrustedCaller(req, JOB))?.status).toBe(403);
    expect(isTrustedSchedulerCaller(req)).toBe(false);
  });

  it.each([{ data: null, error: null }, { data: null, error: { message: "read failed" } }])("rejects an unverified scheduler instead of running it as manual work", async result => {
    mock.result = result;
    const req = request({ "x-internal-token": mock.schedulerToken });
    expect((await denyUntrustedCaller(req, JOB))?.status).toBe(403);
    expect(isTrustedSchedulerCaller(req)).toBe(false);
  });

  it("does not continue untracked work if the normal auth lookup throws", async () => {
    mock.result = new Error("database unavailable");
    const req = request({ "x-internal-token": mock.schedulerToken });
    await expect(denyUntrustedCaller(req, JOB)).rejects.toThrow("database unavailable");
    expect(isTrustedSchedulerCaller(req)).toBe(false);
  });

  it("does not carry provenance to another request or a later failed authorization", async () => {
    const req = request({ "x-internal-token": mock.schedulerToken });
    expect(await denyUntrustedCaller(req, JOB)).toBeNull();
    expect(isTrustedSchedulerCaller(request({ "x-internal-token": mock.schedulerToken }))).toBe(false);
    req.headers.set("x-internal-token", "forged");
    expect((await denyUntrustedCaller(req, JOB))?.status).toBe(403);
    expect(isTrustedSchedulerCaller(req)).toBe(false);
  });
});
