/**
 * Info: (20261217 - Luphia) 由一段隨機種子決定性地導出 DeWT 簽章用的 P-256 私鑰（PKCS#8 PEM）。
 *
 * 為什麼需要它：Caloud 能為每個環境自動產生並保存秘密（`${CALOUD_GEN_*}`），但產生的是
 * 32 字元英數字串，不是 PEM 私鑰。DEWT_PRIVATE_KEY_PEM 又必須每次啟動都相同——
 * 換一把就等於讓所有人的登入狀態失效。所以讓平台保管種子，容器啟動時由種子導出同一把私鑰。
 *
 * 導出方式：d = SHA-256("isunfa-dewt-p256-v1:<計數>:" ‖ 種子)，落在 [1, n-1] 才採用，
 * 否則計數加一重算（機率約 2^-32，實務上不會發生，但規則必須完整）。
 * 種子不變 → 私鑰不變；要換金鑰就在 Caloud 重新產生 CALOUD_GEN_DEWT_KEY_SEED。
 *
 * 用法：DEWT_KEY_SEED=... node scripts/caloud/derive_dewt_key.mjs   （PEM 輸出到 stdout）
 */
import { createECDH, createHash, createPrivateKey } from "node:crypto";

// Info: (20261217 - Luphia) P-256 的群階 n
const P256_ORDER = BigInt(
  "0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551",
);
const DERIVATION_LABEL = "isunfa-dewt-p256-v1";
const MIN_SEED_LENGTH = 32;

const seed = (process.env.DEWT_KEY_SEED || "").trim();
if (seed.length < MIN_SEED_LENGTH) {
  process.stderr.write(
    `DEWT_KEY_SEED must be at least ${MIN_SEED_LENGTH} characters\n`,
  );
  process.exit(1);
}

let counter = 0;
let scalar = BigInt(0);
while (scalar === BigInt(0) || scalar >= P256_ORDER) {
  const digest = createHash("sha256")
    .update(`${DERIVATION_LABEL}:${counter}:`)
    .update(seed)
    .digest("hex");
  scalar = BigInt(`0x${digest}`);
  counter += 1;
}

const privateKeyBytes = Buffer.from(scalar.toString(16).padStart(64, "0"), "hex");
const ecdh = createECDH("prime256v1");
ecdh.setPrivateKey(privateKeyBytes);
const publicKey = ecdh.getPublicKey(); // Info: (20261217 - Luphia) 0x04 ‖ x(32) ‖ y(32)

const pem = createPrivateKey({
  key: {
    kty: "EC",
    crv: "P-256",
    d: privateKeyBytes.toString("base64url"),
    x: publicKey.subarray(1, 33).toString("base64url"),
    y: publicKey.subarray(33, 65).toString("base64url"),
  },
  format: "jwk",
}).export({ type: "pkcs8", format: "pem" });

process.stdout.write(pem);
