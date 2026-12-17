// Info: (20261217 - Luphia) 託管部署（Caloud）模式：跳過部署精靈、設定改讀環境變數

import { describe, it, expect, afterEach } from "@jest/globals";
import {
  getDeployMode,
  isManagedDeployment,
  readProcessEnvConfig,
} from "@/lib/config/deploy_mode";
import { DEPLOY_MODE_ENV_KEY, DeployMode } from "@/constants/deploy_mode";
import { validateEnvDetailed } from "@/validators/env";
import { getPriorityEnvConfig } from "@/services/env.service";

const original = process.env[DEPLOY_MODE_ENV_KEY];

afterEach(() => {
  if (original === undefined) delete process.env[DEPLOY_MODE_ENV_KEY];
  else process.env[DEPLOY_MODE_ENV_KEY] = original;
  delete process.env.ISUNFA_TEST_PROBE;
});

describe("deploy mode", () => {
  it("defaults to self-hosted when unset", () => {
    delete process.env[DEPLOY_MODE_ENV_KEY];
    expect(getDeployMode()).toBe(DeployMode.SELF_HOSTED);
    expect(isManagedDeployment()).toBe(false);
  });

  it("recognises caloud case-insensitively", () => {
    process.env[DEPLOY_MODE_ENV_KEY] = " Caloud ";
    expect(isManagedDeployment()).toBe(true);
  });

  it("fails loudly on an unknown value instead of falling back to the wizard", () => {
    process.env[DEPLOY_MODE_ENV_KEY] = "caloude";
    expect(() => getDeployMode()).toThrow(/not a known deploy mode/);
  });

  it("treats a managed deployment as already initialised (no setup wizard)", async () => {
    process.env[DEPLOY_MODE_ENV_KEY] = DeployMode.CALOUD;
    await expect(validateEnvDetailed()).resolves.toMatchObject({
      status: "COMPLETE",
    });
  });

  it("reads worker settings from process.env in managed mode", async () => {
    process.env[DEPLOY_MODE_ENV_KEY] = DeployMode.CALOUD;
    process.env.ISUNFA_TEST_PROBE = "from-env";
    expect(readProcessEnvConfig().ISUNFA_TEST_PROBE).toBe("from-env");
    await expect(getPriorityEnvConfig()).resolves.toMatchObject({
      ISUNFA_TEST_PROBE: "from-env",
    });
  });
});
