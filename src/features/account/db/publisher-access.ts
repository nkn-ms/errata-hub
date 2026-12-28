import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

/**
 * **出版社のアクセス権（PublisherAccess）の付与と剥奪。** 管理者がユーザー管理の画面から行う。
 * 条件と根拠は features/report/db/reports.ts の冒頭と同じ（認可は呼び出し側の Server Action）。
 *
 * ⚠️ 「この人はこの投稿に出版社として回答できるか」の判定は features/report/db/comment-permission.ts。
 *    ここは行を引く・足す・消すだけ。
 */

/** その人が権限を持つ出版社（名前順）。無ければ空。 */
export async function findAccessiblePublishers(profileId: string): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.publisherAccess.findMany({
    where: { profileId },
    select: { publisher: { select: { id: true, name: true } } },
    orderBy: { publisher: { name: "asc" } },
  });
  return rows.map((row) => row.publisher);
}

/**
 * アクセス権を付与し、付与した行を返す（監査ログに残す出版社名と、対象者のメールを含む）。
 *
 * 付与の出所（grantedBy*）を行に持たせる＝「なぜこの人が権限を持つのか」を出版社の画面から説明できるように。
 * メールも控えるのは、付与した管理者が後に退会しても記録が読めるようにするため
 * （退会は匿名化＝ id は残るが email はスクラブされる）。
 */
export function grantPublisherAccess(
  grant: { profileId: string; publisherId: string; grantedById: string; grantedByEmail: string | undefined },
  client: Prisma.TransactionClient = prisma
) {
  return client.publisherAccess.create({
    data: grant,
    include: { publisher: true, profile: { select: { email: true } } },
  });
}

/**
 * アクセス権を剥奪し、監査ログに残す出版社名と対象者のメールを返す（grantPublisherAccess と対）。
 * その人が持っていなければ null。行が消えると名前を辿れないので、消す前に読む。
 *
 * 消えた件数も見るのは、読んでから消すまでの間に別の操作が剥奪していたとき、
 * 起きていない剥奪を記録させないため。
 */
export async function revokePublisherAccess(
  profileId: string,
  publisherId: string,
  client: Prisma.TransactionClient = prisma
): Promise<{ publisher: { name: string }; profile: { email: string } } | null> {
  const access = await client.publisherAccess.findUnique({
    where: { profileId_publisherId: { profileId, publisherId } },
    select: { publisher: { select: { name: true } }, profile: { select: { email: true } } },
  });
  if (!access) return null;

  const { count } = await client.publisherAccess.deleteMany({ where: { profileId, publisherId } });
  return count > 0 ? access : null;
}
