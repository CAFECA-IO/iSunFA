import { DEPLOY_MODE_ENV_KEY, DeployMode } from "@/constants/deploy_mode";

/**
 * Info: (20261217 - Luphia) 目前的部署形態。
 *
 * 未設定時是 SELF_HOSTED（原行為）。設了卻不認得的值直接拋錯，不默默退回自架：
 * 打錯字（例如 `caloude`）若退回自架，容器會在沒有 `.env` 的情況下把每個請求導去精靈，
 * 而部署者看到的只是「網站一直跳到設定頁」，看不出原因。
 */
export function getDeployMode(): DeployMode {
  const raw = process.env[DEPLOY_MODE_ENV_KEY]?.trim().toLowerCase();
  if (!raw) return DeployMode.SELF_HOSTED;

  const known = Object.values(DeployMode) as string[];
  if (!known.includes(raw)) {
    throw new Error(
      `${DEPLOY_MODE_ENV_KEY}="${raw}" is not a known deploy mode (expected one of: ${known.join(", ")})`,
    );
  }
  return raw as DeployMode;
}

/**
 * Info: (20261217 - Luphia) 是否由託管平台部署：設定全部來自環境變數、不開部署精靈。
 * 理由見 `@/constants/deploy_mode`。
 */
export function isManagedDeployment(): boolean {
  return getDeployMode() === DeployMode.CALOUD;
}

/**
 * Info: (20261217 - Luphia) 把 `process.env` 收斂成與 `.env` 解析結果同型的字串表。
 *
 * 託管部署時，worker 端原本「讀 `.env` 檔」的地方改讀這份（見 env.service 的
 * getPriorityEnvConfig 與 mission.executor）。只收有值的鍵，與 dotenv.parse 的結果一致：
 * 呼叫端的 `config.X || 預設值` 寫法因此行為不變。
 */
export function readProcessEnvConfig(): Record<string, string> {
  const config: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") config[key] = value;
  }
  return config;
}
