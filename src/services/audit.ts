import { prisma } from "@/lib/prisma";
import { AUDIT_ACTION, TARGET_TYPE, type AuditAction, type EmailKind, type TargetType } from "@/constants/audit";
import type { Prisma } from "@/generated/prisma/client";

type AuditParams = {
  userId?: string;
  userEmail?: string;
  // 文字列そのままではなく AUDIT_ACTION の値に限る。新しい操作を足したとき、
  // 表示ラベル（AUDIT_ACTION_LABELS）の追加漏れを tsc に見つけさせるための縛り。
  action: AuditAction;
  targetType: TargetType;
  targetId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};

/**
 * 監査ログを1件書く。
 *
 * `client` にトランザクションのクライアントを渡すと、**そのトランザクションの一部として**書かれる
 * （＝呼び出し元の操作が巻き戻れば、この記録も一緒に巻き戻る）。
 *
 * ⚠️ トランザクションの中からグローバルの `prisma` を使うと**別の接続で実行され、
 *    トランザクションの外に出てしまう**（ロールバックされない）。中で書くときは必ず `tx` を渡すこと。
 *
 * ⚠️ この関数は DB への INSERT なので、普通に失敗しうる（接続の枯渇・タイムアウト等）。
 *    「ログだから安全」ではない。名前はログでも中身は**説明義務のある業務記録**なので、
 *    観測目的の best-effort なログ（console 等）と同じ扱いにしない。
 *
 * ⚠️ **管理操作の書き込みは原則すべてトランザクションに入れる**（書籍・出版社・投稿・ユーザーの管理操作＝Server Action）。
 *    目的は「操作は成立したのに記録だけが無い」状態を作らないこと。
 *    ⇒ 呼び出し側の Server Action がトランザクションを開始し（services/transaction.ts の runInTransaction）、
 *      `tx` をこの関数に渡す。
 *      手本は app/admin/books/[id]/update-book.ts の updateBookAction（複数のフィーチャーにまたがるトランザクション）。
 *
 * ⚠️ 例外は**退会の2か所**（features/account/actions/withdraw-account.ts の withdrawAccountAction / features/account/actions/withdraw-user-as-admin.ts の withdrawUserAsAdminAction）。
 *    Supabase の admin API（外部）をまたぐのでトランザクションに入れられず、
 *    「退会は成立させ、記録の失敗は console.error に留める」方向に倒してある（各所のコメント参照）。
 */
export async function createAuditLog(
  params: AuditParams,
  client: Prisma.TransactionClient = prisma
) {
  await client.auditLog.create({
    data: {
      userId: params.userId ?? null,
      userEmail: params.userEmail ?? null,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      before: params.before ? JSON.parse(JSON.stringify(params.before)) : undefined,
      after: params.after ? JSON.parse(JSON.stringify(params.after)) : undefined,
    },
  });
}

/**
 * 監査ログの一覧（新しい順）と総件数。管理画面の「操作ログ」が読む。
 *
 * ⚠️ **読み取りが features/<name>/db/ ではなくここにあるのは、AuditLog が
 *    どのフィーチャーのものでもないため**（投稿・書籍・出版社・アカウントのすべてを記録する）。
 *    横断するものは services/ に置き、ここは prisma を直接叩いてよい層（= README の依存の向き）。
 *
 * ⚠️ **絞り込みは Prisma の where ではなく名前付きの引数で受ける。** where を受けると
 *    呼び出し側（ページ）が Prisma の型を組み立てることになり、DB を隠した意味が無くなる。
 */
export type AuditLogRow = {
  id: string;
  userEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
  createdAt: Date;
};

export async function findAuditLogsPage(params: {
  page: number;
  pageSize: number;
  /** 操作の種類で絞る（完全一致）。 */
  action?: string;
  /** 操作者のメールで絞る（部分一致・大文字小文字を無視）。 */
  email?: string;
}): Promise<{ logs: AuditLogRow[]; total: number }> {
  const where = {
    ...(params.action ? { action: params.action } : {}),
    ...(params.email
      ? { userEmail: { contains: params.email, mode: "insensitive" as const } }
      : {}),
  };

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      // id での決着はページ跨ぎのズレ防止（理由は utils/pagination.ts）。
      // 監査ログは1トランザクションで複数行が同時刻に入りうるので、ここは特に効く
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { logs, total };
}

/**
 * 確認メール・再発行メールを Supabase に頼んで、失敗が返ってきたことを記録する。
 * 管理画面の上部に件数を出すため（= summarizeEmailSendFailures）。
 *
 * ⭐ 気づく手段を管理画面にしているのは、**送れないときは知らせのメールも送れない**から
 *    （止まる原因の筆頭が Resend の送信枠の使い切りで、枠は1つしかない）。
 * ⚠️ 宛先のアドレスは残さない。原因を追うには種別・時刻・エラーで足り、宛先は Resend の Emails の画面にある。
 * ⚠️ 記録に失敗しても投げない。呼び出し側は利用者にエラーを返す途中で、ここで落とすと
 *    その文言まで出せなくなる（AuditLog の他の行と違い、成立した操作の記録ではない）。
 */
export async function recordEmailSendFailure(
  kind: EmailKind,
  error: { code?: string; status?: number; message: string }
): Promise<void> {
  try {
    await createAuditLog({
      action: AUDIT_ACTION.EMAIL_SEND_FAILED,
      targetType: TARGET_TYPE.EMAIL,
      targetId: kind,
      after: { code: error.code ?? null, status: error.status ?? null, message: error.message },
    });
  } catch (e) {
    console.error("failed to record email send failure:", e);
  }
}

/** 管理画面の上部に出す、メールの送信の失敗の件数を数える期間 */
export const EMAIL_FAILURE_WINDOW_DAYS = 30;

/**
 * 直近 EMAIL_FAILURE_WINDOW_DAYS 日の送信の失敗の件数と、最後に失敗した日時。0 件なら null。
 * 最後の日時を返すのは、1回きりの古い失敗と、いま続いている失敗を見分けるため。
 */
export async function summarizeEmailSendFailures(
  now: Date = new Date()
): Promise<{ count: number; lastAt: Date } | null> {
  const since = new Date(now.getTime() - EMAIL_FAILURE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const where = { action: AUDIT_ACTION.EMAIL_SEND_FAILED, createdAt: { gte: since } };
  const [count, last] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findFirst({ where, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return last ? { count, lastAt: last.createdAt } : null;
}
