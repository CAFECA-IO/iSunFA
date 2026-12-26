FROM ipfs/kubo:v0.40.1 AS ipfs_source
FROM node:24.22.1-bookworm-slim

# Info: (20260412 - Luphia) Install git
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*

# Info: (20260412 - Luphia) Copy IPFS binary
COPY --from=ipfs_source /usr/local/bin/ipfs /usr/local/bin/ipfs

# Info: (20260412 - Luphia) Setup IPFS environment
ENV IPFS_PATH=/root/.ipfs
RUN ipfs init || true
RUN ipfs config Addresses.API /ip4/0.0.0.0/tcp/5001
RUN ipfs config Addresses.Gateway /ip4/0.0.0.0/tcp/8080

# Info: (20260412 - Luphia) Apply private swarm network
COPY swarm.key /root/.ipfs/swarm.key
COPY swarm.key /swarm.key
RUN ipfs bootstrap rm --all || true

# Info: (20260412 - Luphia) Clone and Build SwarmStorage
# Info: (20261226 - Luphia) 固定來源版本以便重現建置，省略歷史物件。
ARG STORAGE_REV=28eb2ae90dafa4da242e98b4539e6a1468c1ee35
RUN git init /swarm-storage && git -C /swarm-storage fetch --depth=1 https://github.com/CAFECA-IO/SwarmStorage.git "$STORAGE_REV" && git -C /swarm-storage checkout FETCH_HEAD && rm -rf /swarm-storage/.git
WORKDIR /swarm-storage
RUN --mount=type=cache,target=/root/.npm --mount=type=cache,target=/swarm-storage/.next/cache npm install --prefer-offline --no-audit --no-fund && npm run build

# Info: (20260412 - Luphia) Start Script
COPY start.sh /start.sh
RUN chmod +x /start.sh

# Info: (20260412 - Luphia) Default command
CMD ["/start.sh"]
