import { User, Prisma, Role } from "@/generated";
import { prisma } from "@/lib/prisma";
import { IUser } from "@/interfaces/user";
import { addressLookupForms } from "@/lib/team/address_identity";
import { MANAGED_FIRST_ADMIN_LOCK_KEY } from "@/constants/deploy_mode";

export interface IWebAuthnRepository {
  findUserByCredentialId(credentialId: string): Promise<IUser | null>;
  findUserByAddress(address: string): Promise<IUser | null>;
  findUserByAnyAddressForm(address: string): Promise<IUser | null>;
  findUserById(id: string): Promise<IUser | null>;
  findUsersByIds(ids: string[]): Promise<User[]>;
  findUserByName(name: string): Promise<User | null>;
  findAllUsersForAdmin(params: {
    page: number;
    limit: number;
    search?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }): Promise<{
    data: Array<{
      id: string;
      address: string;
      name: string | null;
      role: string;
      createdAt: Date;
    }>;
    pagination: {
      totalElements: number;
      totalPages: number;
      page: number;
      limit: number;
    };
  }>;
  updateChallenge(address: string, challenge: string): Promise<void>;
  clearChallenge(userId: string): Promise<void>;
  countUsers(): Promise<number>;
  upsertUser(data: {
    address: string;
    pubKeyX: string;
    pubKeyY: string;
    credentialId?: string;
    name?: string;
    imageUrl?: string;
  }): Promise<IUser>;
  transferManagedAdmin(user: IUser, origin: string): Promise<boolean>;
  clearSuperAdmins(): Promise<void>;
  promoteToSuperAdminIfNoneExists(userId: string): Promise<boolean>;
}

class WebAuthnRepository implements IWebAuthnRepository {
  // Info: (20260511 - Julian) 轉換格式
  private transformUserToIUser(user: User): IUser {
    return {
      id: user.id,
      address: user.address,
      pubKeyX: user.pubKeyX,
      pubKeyY: user.pubKeyY,
      credentialId: user.credentialId,
      name: user.name,
      imageUrl: user.imageUrl,
      role: user.role,
      currentChallenge: user.currentChallenge,
      identityAddress: user.identityAddress,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  public async findUserByCredentialId(
    credentialId: string,
  ): Promise<IUser | null> {
    const user = await prisma.user.findUnique({
      where: { credentialId },
    });

    if (!user) return null;

    return this.transformUserToIUser(user);
  }

  public async findUserByAddress(address: string): Promise<IUser | null> {
    const user = await prisma.user.findUnique({
      where: { address },
    });

    if (!user) return null;

    return this.transformUserToIUser(user);
  }

  /**
   * Info: (20260826 - Julian) 位址來自**使用者輸入**時用這一支（review 1.2）。
   *
   * `findUserByAddress` 走 `findUnique`，也就是精確比對，而 `User.address`
   * 有兩種形狀共存（viem 對合約回傳一律 EIP-55 checksum，`setup.service.ts`
   * 建的是全小寫）。三十多個呼叫端傳的是 `sessionUser.address`（本來就出自
   * 這張表，精確比對成立），因此不動那一支；只有拿使用者貼進來的字串去查的
   * 地方需要這一支。
   *
   * 邀請端的失效是會計層級的：查不到人 → 「已經是團隊成員」那道檢查
   * **靜默失效** → 對已經在團隊裡的人重複發邀請、重複扣席次費。
   */
  public async findUserByAnyAddressForm(
    address: string,
  ): Promise<IUser | null> {
    const forms = addressLookupForms(address);
    if (forms.length === 0) return null;

    const user = await prisma.user.findFirst({
      where: { address: { in: forms } },
    });

    if (!user) return null;

    return this.transformUserToIUser(user);
  }

  public async findUserById(id: string): Promise<IUser | null> {
    const user = await prisma.user.findUnique({
      where: { id },
    });

    if (!user) return null;

    return this.transformUserToIUser(user);
  }

  public async findUsersByIds(ids: string[]): Promise<User[]> {
    return prisma.user.findMany({
      where: { id: { in: ids } },
    });
  }

  public async findUserByName(name: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: { name },
    });
  }

  public async findAllUsersForAdmin({
    page = 1,
    limit = 15,
    search = "",
    sortBy = "createdAt",
    sortOrder = "desc",
  }: {
    page?: number;
    limit?: number;
    search?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  } = {}): Promise<{
    data: Array<{
      id: string;
      address: string;
      name: string | null;
      role: string;
      createdAt: Date;
    }>;
    pagination: {
      totalElements: number;
      totalPages: number;
      page: number;
      limit: number;
    };
  }> {
    const where: Prisma.UserWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { address: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};

    const skip = (page - 1) * limit;

    const [totalElements, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true,
          address: true,
          name: true,
          role: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      data: users,
      pagination: {
        totalElements,
        totalPages: Math.ceil(totalElements / limit),
        page,
        limit,
      },
    };
  }

  public async getUserWithPaymentMethods(
    userId: string,
  ): Promise<Prisma.UserGetPayload<{
    include: { paymentMethods: true };
  }> | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      include: { paymentMethods: true },
    });
  }

  public async updateChallenge(
    address: string,
    challenge: string,
  ): Promise<void> {
    await prisma.user.update({
      where: { address },
      data: { currentChallenge: challenge },
    });
  }

  public async clearChallenge(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { currentChallenge: null },
    });
  }

  public async countUsers(): Promise<number> {
    return prisma.user.count();
  }

  public async updateKYCData(userId: string, data: JSON): Promise<User> {
    return prisma.user.update({
      where: { id: userId },
      data: { kycData: JSON.stringify(data) },
    });
  }

  public async updateIdentityAddress(
    userId: string,
    identityAddress: string,
  ): Promise<User> {
    return prisma.user.update({
      where: { id: userId },
      data: { identityAddress },
    });
  }

  // Info: (20251223 - Tzuhan) 用於 Indexer 或 Lazy Sync 寫入
  public async upsertUser(data: {
    address: string;
    pubKeyX: string;
    pubKeyY: string;
    credentialId?: string;
    name?: string;
    imageUrl?: string;
  }): Promise<IUser> {
    const user = await prisma.user.upsert({
      where: { address: data.address },
      update: {
        pubKeyX: data.pubKeyX,
        pubKeyY: data.pubKeyY,
        ...(data.credentialId
          ? { credentialId: data.credentialId, currentChallenge: null }
          : {}),
        ...(data.name ? { name: data.name } : {}),
        ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
      },
      create: {
        address: data.address,
        pubKeyX: data.pubKeyX,
        pubKeyY: data.pubKeyY,
        credentialId: data.credentialId,
        name: data.name ?? `User ${data.address.slice(0, 6)}`,
        imageUrl: data.imageUrl ?? null,
      },
    });

    return this.transformUserToIUser(user);
  }

  /**
   * Info: (20261217 - Luphia) 託管部署的「第一位使用者即 SUPER_ADMIN」。
   *
   * 「查有沒有 SUPER_ADMIN → 沒有就升級」若分兩步做，兩個人同時註冊時兩邊都會查到「沒有」，
   * 結果出現兩位 SUPER_ADMIN。這裡在同一個交易內先取 advisory lock，把所有競爭者排成一列：
   * 第二個人拿到鎖時，第一個人的升級已提交，`count` 一定看得到。
   * 回傳是否真的升級了（已有 SUPER_ADMIN 時回 false，角色不變）。
   */
  public async promoteToSuperAdminIfNoneExists(
    userId: string,
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${MANAGED_FIRST_ADMIN_LOCK_KEY}::bigint)`;
      const existing = await tx.user.count({
        where: { role: Role.SUPER_ADMIN },
      });
      if (existing > 0) return false;
      await tx.user.update({
        where: { id: userId },
        data: { role: Role.SUPER_ADMIN },
      });
      return true;
    });
  }

  // Info: (20261218 - Codex) 與首位管理者共用交易鎖，移交失敗時回滾兩個角色與紀錄。
  public async transferManagedAdmin(
    user: IUser,
    origin: string,
  ): Promise<boolean> {
    const { credentialId } = user;
    if (!credentialId) return false;
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${MANAGED_FIRST_ADMIN_LOCK_KEY}::bigint)`;
      const recipientAddress = user.address;
      const consumed = await tx.managedAdminTransfer.findUnique({
        where: { recipientAddress },
      });
      if (consumed) return false;

      const admins = await tx.user.findMany({
        where: { role: Role.SUPER_ADMIN },
        select: { id: true, address: true },
      });
      if (admins.length !== 1 || admins[0].id === user.id) return false;

      await tx.user.update({
        where: { id: admins[0].id, role: Role.SUPER_ADMIN },
        data: { role: Role.USER },
      });
      await tx.user.update({
        where: {
          id: user.id,
          address: recipientAddress,
          credentialId,
          pubKeyX: user.pubKeyX,
          pubKeyY: user.pubKeyY,
          role: Role.USER,
        },
        data: { role: Role.SUPER_ADMIN },
      });
      await tx.managedAdminTransfer.create({
        data: { recipientAddress, previousAddress: admins[0].address, origin },
      });
      return true;
    });
  }

  public async clearSuperAdmins(): Promise<void> {
    await prisma.user.deleteMany({
      where: { role: Role.SUPER_ADMIN },
    });
  }
}

export const webAuthnRepo = new WebAuthnRepository();
