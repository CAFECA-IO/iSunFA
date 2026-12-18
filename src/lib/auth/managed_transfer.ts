import { parsers, type AuthenticationJSON } from "@passwordless-id/webauthn";
import type { IUser } from "@/interfaces/user";
import { isManagedDeployment } from "@/lib/config/deploy_mode";
import { deriveAccountAddress } from "@/lib/auth/account_address";

// Info: (20261218 - Codex) 僅可傳入已驗簽且完成使用者驗證的 assertion。以部署設定為準，不採信 Host 或轉送標頭。
export function managedTransferOrigin(
  user: IUser,
  assertion: AuthenticationJSON,
): string | null {
  const instruction = process.env.CALOUD_ADMIN_TRANSFER;
  const origin = process.env.NEXT_PUBLIC_APP_URL;
  if (!instruction || !origin || !isManagedDeployment()) return null;
  if (instruction !== `${origin}|${user.address}` || !URL.canParse(origin))
    return null;
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin) return null;
  const { credentialId, pubKeyX, pubKeyY } = user;
  if (!credentialId || !pubKeyX || !pubKeyY || credentialId !== assertion.id)
    return null;
  if (deriveAccountAddress({ credentialId, pubKeyX, pubKeyY }) !== user.address)
    return null;
  const client = parsers.parseClient(assertion.response.clientDataJSON);
  return client.origin === origin && !client.crossOrigin ? origin : null;
}
