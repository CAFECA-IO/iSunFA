import { execFileSync } from "node:child_process";
import { renameSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";

// Info: (20261226 - Luphia) Vercel 的函式解壓上限為 250 MB。只移除 Linux 發行檔的非必要符號，保留 N-API 匯出。
if (process.env.VERCEL === "1" && process.platform === "linux") {
  const require = createRequire(import.meta.url);
  const resolveNative = createRequire(require.resolve("@lancedb/lancedb"));
  const binary = resolveNative.resolve(
    `@lancedb/lancedb-linux-${process.arch}-gnu`,
  );
  const output = `${binary}.${process.pid}.node`;
  const before = statSync(binary).size;
  try {
    execFileSync("strip", ["--strip-unneeded", "-o", output, binary]);
    // Info: (20261226 - Luphia) 先在獨立程序確認原生模組仍可載入，再原子替換建置副本。
    execFileSync(process.execPath, ["-e", "require(process.argv[1])", output]);
    const after = statSync(output).size;
    if (after < before) renameSync(output, binary);
    console.log(`LanceDB native bytes: ${before} -> ${statSync(binary).size}`);
  } finally {
    rmSync(output, { force: true });
  }
}
