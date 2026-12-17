import {
  AIHUB_DEFAULT_BASE_URL,
  AIHUB_DEFAULT_MODEL,
  AIHUB_ENV_KEY,
} from "@/constants/aihub";

export interface IAihubConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/**
 * Info: (20261217 - Luphia) 從一份環境設定解析 AIHub 連線參數；沒有金鑰時回 null（= 不使用 AIHub）。
 *
 * 參數是一份字串表而不是直接讀 `process.env`：mission executor 的設定來源是它自己的那份
 * 環境（見 mission.executor.service），必須能把那一份傳進來，而不是讓這裡偷看全域。
 */
export function resolveAihubConfig(
  env: Record<string, string | undefined>,
): IAihubConfig | null {
  const apiKey = env[AIHUB_ENV_KEY.API_KEY]?.trim();
  if (!apiKey) return null;

  const baseUrl = (
    env[AIHUB_ENV_KEY.BASE_URL]?.trim() || AIHUB_DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const model = env[AIHUB_ENV_KEY.MODEL]?.trim() || AIHUB_DEFAULT_MODEL;

  return { apiKey, baseUrl, model };
}
