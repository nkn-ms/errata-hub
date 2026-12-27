import type { ReportStatus } from "@/generated/prisma/client";

/**
 * ステータスの変更の記録（古い順）から、投稿詳細の「経過」に出す分だけを取り出す。
 *
 * 「未対応」に戻したときは、それより前を出さない。管理者の押し間違いを直した跡で、
 * 出すと「連絡済み」のように実際には起きていないことを読者に伝えてしまうため。記録そのものは残る。
 */
export function visibleStatusChanges<T extends { status: ReportStatus }>(changes: T[]): T[] {
  return changes.slice(changes.findLastIndex((change) => change.status === "PENDING") + 1);
}
