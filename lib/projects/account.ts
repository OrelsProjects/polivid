import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

/**
 * The account behind a user id: a project's owner, or the same id for an ordinary account.
 * Money, sign-in, API keys, and plans belong to the account. Everything else belongs to the id as given.
 */
export const accountIdOf = async (userId: string, tx?: Prisma.TransactionClient) => {
  const row = await (tx ?? db).user.findUnique({ where: { id: userId }, select: { ownerId: true } });
  return row?.ownerId ?? userId;
};
