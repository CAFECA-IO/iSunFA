import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { GET } from "@/app/api/v1/admin/system_healthy/route";
import { POST as start } from "@/app/api/v1/admin/docker/start/route";
import { GET as setupKey } from "@/app/api/v1/admin/setup/key/route";
import { isProduction } from "@/lib/utils/common";
import { dbRepo } from "@/repositories/db.repo";
import { dockerService } from "@/services/docker.service";

describe("Caloud deployment", () => {
  beforeEach(() => {
    jest.spyOn(dbRepo, "checkConnection").mockResolvedValue(undefined);
    jest
      .spyOn(dockerService, "checkRunning")
      .mockResolvedValue({ success: false, output: "offline" });
    jest
      .spyOn(dockerService, "composeUp")
      .mockRejectedValue(new Error("unexpected Docker call"));
    jest.replaceProperty(process, "env", {
      ...process.env,
      ISUNFA_DEPLOY_MODE: "caloud",
      CALOUD_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://example.caloud.tw",
      STORAGE_DOMAIN: "http://storage:10014",
    });
    jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it("uses the running environment, independently of the production URL", () => {
    expect(isProduction()).toBe(true);
    process.env.NEXT_PUBLIC_APP_URL = "https://isunfa.com";
    process.env.CALOUD_ENV = "staging";
    expect(isProduction()).toBe(false);
    delete process.env.CALOUD_ENV;
    expect(isProduction()).toBe(false);
    delete process.env.ISUNFA_DEPLOY_MODE;
    expect(isProduction()).toBe(true);
  });
  it("does not run Docker checks on Caloud", async () => {
    expect(await (await GET()).json()).toMatchObject({
      message: "System is healthy",
      payload: {
        healthy: true,
        database: "HEALTHY",
        storage: "HEALTHY",
        docker: "MANAGED",
      },
    });
    expect(dockerService.checkRunning).not.toHaveBeenCalled();
  });
  it("reports HTTP errors as degraded storage", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await (await GET()).json()).toMatchObject({
      message: "System is degraded",
      payload: { healthy: false, storage: "UNHEALTHY" },
    });
  });
  it("reports failed DB checks and missing storage", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .mocked(dbRepo.checkConnection)
      .mockRejectedValueOnce(new Error("offline"));
    delete process.env.STORAGE_DOMAIN;
    expect(await (await GET()).json()).toMatchObject({
      payload: {
        healthy: false,
        database: "UNHEALTHY",
        storage: "UNCONFIGURED",
      },
    });
  });
  it("keeps the Docker check for self-hosted servers", async () => {
    delete process.env.ISUNFA_DEPLOY_MODE;
    jest.spyOn(console, "error").mockImplementation(() => {});

    expect(await (await GET()).json()).toMatchObject({
      payload: { docker: "UNHEALTHY" },
    });
    expect(dockerService.checkRunning).toHaveBeenCalledTimes(1);
  });
  it("disables local setup and container actions", async () => {
    expect((await start()).status).toBe(403);
    expect((await setupKey()).status).toBe(403);
    expect(dockerService.composeUp).not.toHaveBeenCalled();
  });
});
