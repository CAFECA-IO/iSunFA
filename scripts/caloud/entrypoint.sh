#!/bin/sh
# Info: (20261217 - Luphia) Caloud 部署版的容器啟動腳本（Dockerfile 的 CMD）。
#
# 依序：檢查必要設定 → 補齊由種子導出的金鑰 → 同步資料庫 schema → 初始化 LanceDB →
# 以 run_server_with_worker 同時啟動 Next.js 與背景 worker（與 `npm start` 相同，只是不再重新 build）。
# 任何一步失敗都直接結束容器：Caloud 的健康檢查會失敗並保留舊版本，不會讓半設定的服務上線。
set -eu

cd /app

# Info: (20261217 - Luphia) 託管模式：不開部署精靈，設定全部來自環境變數（見 src/constants/deploy_mode.ts）
export ISUNFA_DEPLOY_MODE="${ISUNFA_DEPLOY_MODE:-caloud}"

: "${DATABASE_URL:?DATABASE_URL is required (see .caloud/compose.yml)}"

# Info: (20261217 - Luphia) DeWT 私鑰：有明確給 PEM 就用；否則由平台保管的種子導出（見 derive_dewt_key.mjs）
if [ -z "${DEWT_PRIVATE_KEY_PEM:-}" ]; then
  if [ -z "${DEWT_KEY_SEED:-}" ]; then
    echo "[entrypoint] DEWT_PRIVATE_KEY_PEM or DEWT_KEY_SEED is required" >&2
    exit 1
  fi
  DEWT_PRIVATE_KEY_PEM="$(node scripts/caloud/derive_dewt_key.mjs)"
  export DEWT_PRIVATE_KEY_PEM
fi

if [ -z "${AIHUB_API_KEY:-}" ]; then
  # Info: (20261217 - Luphia) 不中止：沒有金鑰時網站照常運作，只有 AI 功能會在呼叫時回明確錯誤
  echo "[entrypoint] WARNING: AIHUB_API_KEY is not set; AI features will fail until it is configured" >&2
fi

# Info: (20261217 - Luphia) 本 repo 沒有 migrations，schema 一律以 db push 套用。
# 不加 --accept-data-loss：會丟資料的 schema 變更在這裡失敗、容器結束，舊版本繼續服務，由人處理。
if [ "${ISUNFA_SKIP_DB_PUSH:-false}" != "true" ]; then
  npx prisma db push
fi

# Info: (20261217 - Luphia) LanceDB 的資料在 volume 裡，建表必須在執行期做（重跑安全，已存在就跳過）
npx tsx scripts/init_lance_db.ts

exec npx tsx scripts/run_server_with_worker.ts -p "${PORT:-3000}"
