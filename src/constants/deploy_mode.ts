/**
 * Info: (20261217 - Luphia) 部署形態（Caloud 部署版）。
 *
 * - SELF_HOSTED：原本的自架流程。設定存在 `.env`，由 /admin/setup 部署精靈產生，
 *   並以 SUPER_ADMIN 的 passkey 簽章；簽章驗不過就強制回到精靈。
 * - CALOUD：由託管平台（Caloud）部署。平台以「環境變數」注入所有設定，容器內沒有 `.env`，
 *   也沒有人能在首次啟動時操作精靈，因此：
 *   1. 不開啟部署精靈（/admin/setup 與其 API 一律視為已初始化）；
 *   2. 設定一律從 `process.env` 讀取，不讀 `.env` / `.env.setup`；
 *   3. 第一位以 passkey 註冊的使用者成為 SUPER_ADMIN（同 Caloud 本身的「第一位登入者」規則）。
 *
 * 判斷依據只有 `ISUNFA_DEPLOY_MODE` 這一個明示的變數，不從 `CALOUD_*` 推測：
 * 跳過精靈等於關掉一道信任檢查，必須是部署者刻意打開的，不能因為環境裡剛好有某個變數就生效。
 */
export enum DeployMode {
  SELF_HOSTED = "self_hosted",
  CALOUD = "caloud",
}

// Info: (20261217 - Luphia) 決定部署形態的環境變數名稱（單一來源）
export const DEPLOY_MODE_ENV_KEY = "ISUNFA_DEPLOY_MODE";

/**
 * Info: (20261217 - Luphia) 託管部署時，首位 SUPER_ADMIN 的建立以 advisory lock 序列化。
 * 任意固定的 64-bit 整數即可，只要全系統不與其他 advisory lock 撞號。
 */
export const MANAGED_FIRST_ADMIN_LOCK_KEY = 7_201_612_170_001;

export const CALOUD_PRODUCTION = "production";
export const SETUP_COMPLETE_ACTION = "isSystemSetupComplete";
