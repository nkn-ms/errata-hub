import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { sanitizeExternalUrl } from "@/utils/external-url";
import { mapReport } from "@/features/report/utils/mappers";
import { visibleStatusChanges } from "@/features/report/utils/status-progress";
import { formatJstDate } from "@/utils/format";
import type { Report, ReportStatusChangeView } from "@/features/report/types";
import type { SubmittedReport, SubmittedReportBody } from "@/features/report/schema";

/**
 * **投稿の読み書き（Data Access Layer）。** 読み取りはページ（サーバーコンポーネント）が描画のために
 * await し、書き込みは Server Action（ブラウザから呼ばれる操作）が呼ぶ。
 *
 * 読み取りが満たすべき条件は3つで、Next.js のガイドがそのまま挙げているもの
 * （`node_modules/next/dist/docs/01-app/02-guides/data-security.md`）:
 *   1. サーバーでしか動かない … 先頭の `import "server-only"`（クライアントから import するとビルドが落ちる）
 *   2. 認可を行う … 公開情報なのでここでは不要。閲覧者ごとに変わる判定は別の関数にする（comment-permission.ts）
 *   3. **安全で最小の DTO を返す** … 生の行ではなく `Report`（= types.ts）を返す。下の ⚠️ を参照
 *
 * ⚠️ **書き込みの認可は、呼び出し側（Server Action と Route Handler）が済ませてから呼ぶ**（ここでは確かめない）。
 *    同じガイドの例は書き込みの認可も DAL の中で行うが、ここでは外に出す。同じ関数を、認可の違う操作が
 *    呼ぶため（例: features/publisher/db/publishers.ts の ensurePublisher は、投稿する人の操作と
 *    管理者の操作の両方から呼ばれる）。操作した人は引数で受け取る（db/ は cookie を読まない）。
 *    トランザクションの中で呼ぶ関数は、最後の引数 `client` にトランザクションのクライアント（tx）を受ける
 *    （= services/transaction.ts）。
 *
 * ⚠️ **`"use server"` は付けない。** 付けると Server Action 扱いになり、
 *    クライアントから呼べるエンドポイントとして公開されてしまう。
 *
 * ⚠️ **管理画面が読むものは `reports-admin.ts`。** DTO を混ぜないための分割（理由はそちらに）。
 *
 * ⚠️ **ファイル名は対象で付ける**ので、読み書きはファイル名ではなく関数名で分かる（`find*` は読み）。
 */

// ⚠️ **export しない。** この形（どの関連をどう取るか）が外に出ると、呼び出し側が
// 自前の findMany に流用でき、include の一元管理という目的が崩れる。
// 投稿を含めて引きたい画面は、この下の関数を呼ぶ。
const reportInclude = {
  book: { include: { publisher: true } },
  images: true,
  // 追記は古い順（読む順が 投稿 → 追記1 → 追記2 と時系列になる）。
  // 画像は追記に添えて足せるので一緒に引く（投稿本体の画像とは別扱い = schema.prisma）
  addenda: { orderBy: { createdAt: "asc" }, include: { images: true } },
  // 出版社からの回答も古い順（やりとりの順に読める）。出版社名は行が持つ publisherId で引く
  // ＝書籍の出版社を管理者が後から直しても、過去の回答の帰属が変わらない（schema.prisma）
  publisherComments: {
    orderBy: { createdAt: "asc" },
    include: { publisher: { select: { name: true } } },
  },
  // ⚠️ email は退会判定（匿名化済みメールか）に**このファイルの中だけ**で使う。
  // mapReport が捨てるので、戻り値の型（Report）には現れない＝ページは触れない。
  user: { select: { displayName: true, email: true } },
  _count: { select: { upvotes: true } },
} satisfies Prisma.ReportInclude;

/**
 * トップの新着フィード用。1ページ分の投稿（新着順）と総件数を返す。
 * skip/take でサーバー側ページングするので、11件目以降も ?page=N で辿れる
 * （古い投稿が導線から消えないようにするのが目的）。
 */
export async function findReportsPage(
  page: number,
  pageSize: number
): Promise<{ reports: Report[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.report.findMany({
      include: reportInclude,
      // id での決着はページ跨ぎのズレ防止（理由は utils/pagination.ts）
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.report.count(),
  ]);
  return { reports: rows.map(mapReport), total };
}

/**
 * /reports（検索・一覧ページ）用の全投稿（新着順）。
 * 絞り込み・並べ替え・ページ送りはクライアント側テーブル（report-table.tsx）が担うため全件返す。
 *
 * ⚠️ **投稿が 1,000 件を超えたら、ここをサーバー側のページングへ切り替える**（2026-08-06 決定）。
 *
 * 全件をブラウザへ送る代わりに、キーを打つたびの即時絞り込みが成立している＝意図した設計であって、
 * 直し忘れではない。ただし送る量は件数に比例するので天井がある。
 * 実測（合成データの JSON バイト長）: 典型的な1件 940B・全欄が上限＋画像5枚で 19KB
 * ＝ **件数だけでは重さが決まらない**（内訳で20倍ぶれる）。1,000 件は「ここで壊れる」線ではなく
 * 「ここから先は放置しないと決めた」線で、典型なら 0.9MB、実装の助走が取れるうちに動くための数字。
 *
 * 切り替えるときに一緒に済ませること:
 *   - 絞り込みは必ず DB（where）へ移す。手元に1ページ分しか無い状態で JS で絞ると
 *     「今のページの中だけ検索」という別物になる。検索語・種別・ステータスは URL へ（?q= は既にある）
 *   - この include から images を外す（一覧はカードも表も画像を出さない。bookAuthor・note も未使用）
 *   - ?page=N が付くので canonical の扱いを決める。トップと同じ「各ページに自分自身」であって、
 *     /reports に集約している今の宣言（app/(site)/reports/page.tsx）のままにはできない
 */
export async function findAllReports(): Promise<Report[]> {
  const rows = await prisma.report.findMany({
    include: reportInclude,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(mapReport);
}

/** ID 指定で1件取得（存在しなければ null）。 */
export async function findReportById(id: string): Promise<Report | null> {
  const row = await prisma.report.findUnique({
    where: { id },
    include: reportInclude,
  });
  return row === null ? null : mapReport(row);
}

/**
 * 投稿詳細の「経過」に出すステータスの変更（古い順）。
 * reportInclude に入れないのは、使うのが投稿詳細だけで、一覧の行にまで載せる必要が無いため。
 */
export async function findReportProgress(reportId: string): Promise<ReportStatusChangeView[]> {
  const rows = await prisma.reportStatusChange.findMany({
    where: { reportId },
    orderBy: { createdAt: "asc" },
  });
  return visibleStatusChanges(rows).map((row) => ({
    id: row.id,
    status: row.status,
    changedOn: formatJstDate(row.createdAt),
  }));
}

/** 特定ユーザーの投稿一覧（最新順）。 */
export async function findReportsByUser(userId: string): Promise<Report[]> {
  const rows = await prisma.report.findMany({
    where: { userId },
    include: reportInclude,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(mapReport);
}

/**
 * 1冊（ISBN 指定）に付いた投稿の一覧（最新順）。
 *
 * ⭐ **書籍と一緒に1回で引かないのは、フィーチャーを跨がないため。** 書籍は features/book が持ち、
 * 投稿は features/report が持つ。両方を必要とする書籍ページ（app 層）が2つを呼んで組み立てる
 * ＝「組み合わせるのは app」（README）。
 *
 * ⚠️ 書籍の UUID ではなく ISBN で受ける。呼び出し側に内部 ID を渡さずに済み、
 *    問い合わせも1回で足りる（`Book.isbn` は unique）。渡す ISBN は正規形にしておくこと。
 */
export async function findReportsByIsbn(isbn: string): Promise<Report[]> {
  const rows = await prisma.report.findMany({
    where: { book: { isbn } },
    include: reportInclude,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(mapReport);
}

/**
 * 出版社の担当者に見せる、自社の書籍への投稿（それぞれ最新順）。
 *
 * 未対応は、運営者の連絡前でまだ回答できない（features/report/db/comment-permission.ts）ので除く。
 * 却下は回答できるが、無効と判断した投稿に回答を求める理由が無いので除く。
 * 回答済み＝その書籍の出版社の回答が1件でもある（運営者の代理記載も含む）。
 */
export async function findReportsForPublishers(
  publisherIds: string[]
): Promise<{ unanswered: Report[]; answered: Report[] }> {
  const rows = await prisma.report.findMany({
    where: { book: { publisherId: { in: publisherIds } }, status: { notIn: ["PENDING", "DISMISSED"] } },
    include: reportInclude,
    orderBy: { createdAt: "desc" },
  });
  const isAnswered = (row: (typeof rows)[number]) =>
    row.publisherComments.some((comment) => comment.publisherId === row.book.publisherId);
  return {
    unanswered: rows.filter((row) => !isAnswered(row)).map(mapReport),
    answered: rows.filter(isAnswered).map(mapReport),
  };
}

/** 閲覧者がその投稿に賛同済みか。未ログインの呼び出し側は問い合わせ自体を省く。 */
export async function hasUpvoted(reportId: string, profileId: string): Promise<boolean> {
  const upvote = await prisma.upvote.findUnique({
    where: { reportId_profileId: { reportId, profileId } },
    select: { id: true },
  });
  return upvote !== null;
}


// ────────────────────────────────────────────────────────────────────────
// 操作（Server Action）が呼ぶもの。認可は呼び出し側の Server Action が済ませている（理由はこのファイルの冒頭）。
// 戻り値の行は、そのまま画面へ返さない（Server Action が要る欄だけを選んで返す）。
// ⚠️ 管理者だけの操作は reports-admin.ts、消す操作は report-deletion.ts。
// ────────────────────────────────────────────────────────────────────────

/**
 * 投稿を1件作り、id を返す。書籍は呼び出し側が用意して id を渡す（書籍は別のフィーチャー）。
 * 画像はここでは扱わない（作成後にブラウザが別途アップロードする = api/reports/[id]/images）。
 */
export async function createReport(params: {
  userId: string;
  bookId: string;
  report: SubmittedReport;
}): Promise<{ id: string }> {
  const { userId, bookId, report } = params;
  const created = await prisma.report.create({
    data: {
      userId,
      bookId,
      title: report.title,
      edition: report.edition ?? null,
      printing: report.printing ?? null,
      type: report.type,
      medium: report.medium,
      page: report.page ?? null,
      line: report.line ?? null,
      hasMultiplePages: report.hasMultiplePages ?? false,
      locationNote: report.locationNote ?? null,
      ebookLocation: report.ebookLocation ?? null,
      wrong: report.wrong ?? null,
      correct: report.correct ?? null,
      content: report.content ?? null,
      note: report.note ?? null,
      // 申告 URL は公開しないが、保存時にもサニタイズしておく（不正な値を DB に入れない）
      reportedErratumUrl: sanitizeExternalUrl(report.reportedErratumUrl),
    },
  });
  return { id: created.id };
}

/**
 * 投稿の行をロックする（トランザクションが終わるまで、他の更新と削除を待たせる）。
 *
 * ステータスを確かめてから書く操作は、読む前にこれを呼ぶ。Postgres の既定（READ COMMITTED）では
 * 読んだだけの行はロックされず、確かめてから書くまでの間に管理者の「連絡済み」が割り込めるため。
 * ⚠️ `client` にはトランザクションの tx を渡す（外で呼ぶと文が終わった時点でロックが外れる）ので、既定値を置かない。
 */
export async function lockReport(id: string, client: Prisma.TransactionClient): Promise<void> {
  // 生 SQL のテーブル名は @@map なしの既定（モデル名）に一致する
  await client.$queryRaw`SELECT 1 FROM "Report" WHERE id = ${id} FOR UPDATE`;
}

/** 1件を、監査ログにそのまま残す形で引く（無ければ null）。本人の編集では、持ち主とステータスの確認にも使う。 */
export function findReportForAuditLog(id: string, client: Prisma.TransactionClient = prisma) {
  return client.report.findUnique({ where: { id } });
}

/** 持ち主とステータスだけを引く（無ければ null）。本人の操作か・連絡済みかの確認に使う。 */
export function findReportOwnerAndStatus(id: string, client: Prisma.TransactionClient = prisma) {
  return client.report.findUnique({ where: { id }, select: { userId: true, status: true } });
}

/**
 * 投稿者による本文の編集を保存し、保存後の行を返す（監査ログの after に残す形）。
 * editedAt は投稿者が本文を触ったときだけ動かす（updatedAt は管理者の操作でも動くため）。
 */
export function updateReportBody(
  id: string,
  body: SubmittedReportBody,
  client: Prisma.TransactionClient = prisma
) {
  return client.report.update({ where: { id }, data: { ...body, editedAt: new Date() } });
}

/** 追記を1件作り、作った行を返す。 */
export function createReportAddendum(
  reportId: string,
  body: string,
  client: Prisma.TransactionClient = prisma
) {
  return client.reportAddendum.create({ data: { reportId, body } });
}

/** 出版社としての回答を1件作り、作った行を出版社名つきで返す。 */
export function createPublisherComment(
  comment: { reportId: string; publisherId: string; body: string; authorId: string; byAdmin: boolean },
  client: Prisma.TransactionClient = prisma
) {
  return client.publisherComment.create({
    data: comment,
    include: { publisher: { select: { name: true } } },
  });
}

/** 賛同を付ける。**既に付いていれば何もしない**（二重クリック等。@@unique の衝突＝P2002 を成功扱いにする）。 */
export async function addUpvote(reportId: string, profileId: string): Promise<void> {
  try {
    await prisma.upvote.create({ data: { reportId, profileId } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
}

/** 賛同を取り消す。付いていなくても成功する（deleteMany は対象が無くても失敗しない）。 */
export async function removeUpvote(reportId: string, profileId: string): Promise<void> {
  await prisma.upvote.deleteMany({ where: { reportId, profileId } });
}

/** 賛同の数。 */
export function countUpvotes(reportId: string): Promise<number> {
  return prisma.upvote.count({ where: { reportId } });
}
