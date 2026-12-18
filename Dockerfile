# Info: (20261217 - Luphia) iSunFA 的 Caloud 部署映像（.caloud/compose.yml 的 app 服務）
#
# 一個映像同時跑 Next.js 與背景 worker（scripts/run_server_with_worker.ts），與 `npm start` 相同。
# 設定全部由環境變數注入（ISUNFA_DEPLOY_MODE=caloud），容器內沒有 .env，也不開部署精靈。
# 說明見 documents/deployment/caloud.md。

FROM node:24.22.1-bookworm-slim

# Info: (20261217 - Luphia) puppeteer（md-to-pdf 產 PDF）需要的 Chromium 執行期函式庫，以及中日韓字型
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates openssl fonts-noto-cjk \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
    libpango-1.0-0 libcairo2 libgtk-3-0 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Info: (20261217 - Luphia) 先只複製相依與 schema，讓原始碼變動時不必重裝套件。
# package-lock.json 在 .gitignore 裡，Caloud 的 checkout 沒有它，所以用 npm install 而非 npm ci。
# postinstall 會執行 prisma generate（需要 prisma/schema.prisma 與 prisma.config.ts）。
COPY package.json ./
COPY vendor/xlsx-0.20.3.tgz ./vendor/
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm install --no-audit --no-fund

COPY . .

# Info: (20261217 - Luphia) NEXT_PUBLIC_* 在建置時寫進前端。網址預設取 Caloud 提供的 CALOUD_ORIGIN，
# 主要網址改成自訂網域後，Caloud 會提示重新部署，重新建置時就會帶到新網址。
ARG CALOUD_ORIGIN
ARG CALOUD_COMMIT
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID
ARG NEXT_PUBLIC_MAPTILER_KEY

# Info: (20261217 - Luphia) 不跑 `npm run build`：那支會先跑 lint，Caloud 的驗證階段已另外跑 lint
RUN NODE_OPTIONS=--max-old-space-size=6144 NEXT_PUBLIC_APP_URL="${NEXT_PUBLIC_APP_URL:-${CALOUD_ORIGIN:-http://localhost:3000}}" \
    npx next build

ENV NODE_ENV=production \
    ISUNFA_DEPLOY_MODE=caloud \
    PORT=3000

EXPOSE 3000
CMD ["sh", "scripts/caloud/entrypoint.sh"]
