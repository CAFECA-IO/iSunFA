import { randomUUID } from "node:crypto";
import { expect, it, jest } from "@jest/globals";
import type { AuthenticationJSON } from "@passwordless-id/webauthn";
import { prisma } from "@/lib/prisma";
import { Role } from "@/constants/role";
import { deriveAccountAddress } from "@/lib/auth/account_address";
if (process.env.NODE_ENV === "production") {
  throw new Error("Managed transfer tests require a disposable database");
}

jest.mock("@/lib/auth/fido2_server", () => ({
  verifyAuthentication: jest.fn(),
}));
jest.mock("@/lib/auth/challenge_token", () => ({
  verifyChallengeToken: async () => "test",
}));
jest.mock("@/lib/auth/dewt", () => ({ signDeWT: async () => "test" }));

it("only transfers once after a verified Caloud login for the nominated origin and key", async () => {
  const { webAuthnService } = await import("@/services/webauthn.service");
  const { verifyAuthentication } = await import("@/lib/auth/fido2_server");
  const origin = "https://new.example.org";
  const key = { credentialId: randomUUID(), pubKeyX: "1", pubKeyY: "2" };
  const address = deriveAccountAddress(key);
  const previous = randomUUID();
  const assertion = (site: string): AuthenticationJSON => ({
    id: key.credentialId,
    rawId: key.credentialId,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      signature: "",
      authenticatorData: "",
      clientDataJSON: Buffer.from(JSON.stringify({ origin: site })).toString(
        "base64url",
      ),
    },
  });
  const login = (site = origin) =>
    webAuthnService.loginWithCredential("test", assertion(site));
  const verified = {
    credentialId: key.credentialId,
    userVerified: true,
    counter: 1,
  };
  const verify = jest.mocked(verifyAuthentication).mockResolvedValue(verified);
  const env = jest.replaceProperty(process, "env", {
    ...process.env,
    ISUNFA_DEPLOY_MODE: "caloud",
    NEXT_PUBLIC_APP_URL: origin,
    CALOUD_ADMIN_TRANSFER: "",
  });
  const target = `${origin}|${address}`;
  const find = (account: string) =>
    prisma.user.findUniqueOrThrow({ where: { address: account } });
  expect(await prisma.user.count({ where: { role: Role.SUPER_ADMIN } })).toBe(
    0,
  );
  await prisma.user.create({
    data: { address: previous, role: Role.SUPER_ADMIN },
  });
  try {
    await webAuthnService.createAccountForKey({ ...key, name: "Recipient" });
    expect((await login()).user.role).toBe(Role.USER);
    process.env.CALOUD_ADMIN_TRANSFER = `${origin}|${previous}`;
    expect((await login()).user.role).toBe(Role.USER);
    process.env.CALOUD_ADMIN_TRANSFER = target;
    process.env.ISUNFA_DEPLOY_MODE = "self_hosted";
    expect((await login()).user.role).toBe(Role.USER);
    process.env.ISUNFA_DEPLOY_MODE = "caloud";
    expect((await login("https://old.example.org")).user.role).toBe(Role.USER);
    verify.mockResolvedValueOnce({ ...verified, userVerified: false });
    expect((await login()).user.role).toBe(Role.USER);
    verify.mockResolvedValueOnce({ fallbackUsed: true });
    expect((await login()).user.role).toBe(Role.USER);
    expect((await find(previous)).role).toBe(Role.SUPER_ADMIN);
    const results = await Promise.all([login(), login()]);
    expect(
      results.some((result) => result.user.role === Role.SUPER_ADMIN),
    ).toBe(true);
    expect((await find(previous)).role).toBe(Role.USER);
    expect((await find(address)).role).toBe(Role.SUPER_ADMIN);
    expect(
      await prisma.managedAdminTransfer.findUnique({
        where: { recipientAddress: address },
      }),
    ).toMatchObject({ origin, previousAddress: previous });
    await prisma.$transaction([
      prisma.user.update({ where: { address }, data: { role: Role.USER } }),
      prisma.user.update({
        where: { address: previous },
        data: { role: Role.SUPER_ADMIN },
      }),
    ]);
    expect((await login()).user.role).toBe(Role.USER);
    expect((await find(previous)).role).toBe(Role.SUPER_ADMIN);
  } finally {
    env.restore();
    await prisma.managedAdminTransfer.deleteMany({
      where: { recipientAddress: address },
    });
    await prisma.user.deleteMany({
      where: { address: { in: [previous, address] } },
    });
  }
});
