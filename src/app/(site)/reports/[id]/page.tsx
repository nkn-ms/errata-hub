import { cache } from "react";
import type { Metadata } from "next";
import { findReportById, findReportProgress, findReportsByIsbn, hasUpvoted } from "@/features/report/db/reports";
import { TYPE_LABELS, TYPE_COLORS, UPVOTE_HINTS } from "@/features/report/constants/report-labels";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { routes } from "@/constants/routes";
import { destinationLabelOf } from "@/utils/external-url";
import { createClient } from "@/lib/supabase/server";
import { UpvoteButton, type ViewerRole } from "@/features/report/components/report-upvote-button";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { StatusBadge } from "@/features/report/components/report-status-badge";
import { BookCover } from "@/features/book/components/book-cover";
import { ReportAddenda } from "@/features/report/components/report-addenda";
import { ReportProgress } from "@/features/report/components/report-progress";
import { PublisherComments } from "@/features/report/components/publisher-comments";
import {
  checkPublisherCommentPermission,
  type PublisherCommentPermission,
} from "@/features/report/db/comment-permission";
import { formatJstDateTime } from "@/utils/format";
import { CtaLink } from "@/components/ui/cta-link";
import { ExternalLinkMark } from "@/components/ui/external-link-mark";
import { ErrataSummary, getEditionLocationLabel, Badge } from "@/features/report/components/report-card";
import { cn } from "@/utils/cn";

type Props = {
  params: Promise<{ id: string }>;
};

function getViewerRole(viewerId: string | undefined, authorId: string): ViewerRole {
  if (!viewerId) return "guest";
  return viewerId === authorId ? "owner" : "user";
}

// generateMetadata と本体で同じ ID を引くため、リクエスト内で1回に重複排除する
const getReport = cache(findReportById);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const report = await getReport(id);
  if (!report) return { title: "投稿が見つかりません | Errata Hub" };

  return {
    title: `${report.title} | Errata Hub`,
    description: `${report.bookTitle} への${TYPE_LABELS[report.type]}の投稿。`,
    // 却下した投稿は公開のまま残すが、検索エンジンには載せない。検索結果にはステータスが出ず、
    // 管理者が無効と判断した「誤/正」だけが並ぶため（誤った正誤情報は、無いことより有害）。
    // sitemap からも外している = app/sitemap.ts
    ...(report.status === "DISMISSED" && { robots: { index: false } }),
  };
}

// 下部に並べる「この本のほかの投稿」の件数。全件は書籍ページで見る
const OTHER_REPORTS_SHOWN = 3;

export default async function ReportDetailPage({ params }: Props) {
  const { id } = await params;

  const report = await getReport(id);

  if (!report) notFound();

  // 賛同ボタンの初期状態: 閲覧者の立場（未ログイン/投稿者本人/他ユーザー）と賛同済みか
  const supabase = await createClient();
  const [{ data: { user } }, bookReports, progress] = await Promise.all([
    supabase.auth.getUser(),
    // 件数は書籍ページの一覧と同じ数え方にする（リンクに「全N件」と出すため。自分も含む）
    findReportsByIsbn(report.isbn),
    findReportProgress(report.id),
  ]);
  const otherReports = bookReports.filter((r) => r.id !== report.id).slice(0, OTHER_REPORTS_SHOWN);
  const bookReportsLinkLabel = `この本の投稿をすべて見る（全${bookReports.length}件）`;
  const viewer = getViewerRole(user?.id, report.userId);
  const upvoted = user ? await hasUpvoted(report.id, user.id) : false;
  // 出版社として回答できるかは閲覧者ごとに変わる。⚠️ ここで通しても書けるとは限らない
  // （送信時にアクション側が同じ判定をやり直す＝画面を開いている間の権限の剥奪に追随する）
  const commentPermission: PublisherCommentPermission = user
    ? await checkPublisherCommentPermission(user.id, report.id)
    : { error: "認証が必要です" };

  return (
    <>
      <Breadcrumbs
        items={[
          { label: report.bookTitle, href: routes.book(report.isbn) },
          { label: report.title },
        ]}
      />
      {/* 免責バナー */}
      <div className="mb-6 flex items-start gap-2 rounded-md border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
        <span className="mt-0.5 shrink-0">⚠️</span>
        <span>
          この投稿は投稿者からの報告です。<strong>出版社による確認が完了していない情報を含みます。</strong>
        </span>
      </div>

      {/* 投稿そのもの。下の「この本のほかの投稿」と区別できるよう、見出しに紐づいた article にする
          （同じ本の投稿は誤/正が似ることがあり、ページ全体で文字を探すと別の投稿に当たる） */}
      <article aria-labelledby="report-title" className="bg-white rounded-lg border border-gray-200 p-6 space-y-6">
        {/* 概要とバッジ */}
        <div>
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="flex flex-wrap gap-2">
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[report.type]}`}>
                {TYPE_LABELS[report.type]}
              </span>
              <StatusBadge status={report.status} />
            </div>
            {/* 連絡後は出さない（代わりに本文の下へ追記の欄が出る） */}
            {viewer === "owner" && report.status === "PENDING" && (
              <Link
                href={routes.reportEdit(report.id)}
                className="shrink-0 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
              >
                投稿を編集する
              </Link>
            )}
          </div>
          <h1 id="report-title" className="text-xl font-bold text-gray-900">{report.title}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {report.isWithdrawn ? (
              <span className="text-gray-400">{report.userName}</span>
            ) : (
              <Link href={routes.user(report.userId)} className="hover:underline">
                {report.userName} <span className="text-gray-400">@{report.userIdShort}</span>
              </Link>
            )}
            {/* <p> の中なので div ではなく span を block にする */}
            <span className="block tabular-nums">
              投稿日時: {formatJstDateTime(new Date(report.createdAtIso))}
            </span>
            <span className="block tabular-nums">
              編集日時: {report.editedAtIso ? formatJstDateTime(new Date(report.editedAtIso)) : "-"}
            </span>
          </p>
        </div>

        {/* 書籍情報 */}
        <div className="flex gap-4 p-4 bg-gray-50 rounded-md">
          {/* 幅だけをクラスで決め、高さは原寸の比から決まる（BookCover 側の h-auto）。
              画面が広いときだけ一段大きくする＝next/image の width/height は縦横比の宣言であって
              表示サイズではないので、レスポンシブは CSS 側の仕事 */}
          <BookCover src={report.coverImage} alt={report.bookTitle} width={64} height={90} className="w-16 sm:w-20 shrink-0" />
          <div className="wrap-anywhere">
            <Link href={routes.book(report.isbn)} className="font-medium text-blue-700 hover:underline">
              {report.bookTitle}
            </Link>
            {report.bookAuthor && <p className="text-base text-gray-600 mt-0.5">{report.bookAuthor}</p>}
            {report.publisher && <p className="text-base text-gray-500">{report.publisher}</p>}
            {report.isbn && (
              <p className="text-sm text-gray-400 mt-1">
                ISBN: <span className="font-mono">{report.isbn}</span>
              </p>
            )}
            {/* 書籍名と同じ行き先だが、何が見られるかをリンクの文字で示す（書籍名を押す人のためにそちらも残す） */}
            <div className="mt-2">
              <Link href={routes.book(report.isbn)} className="text-base text-blue-700 hover:underline">
                {bookReportsLinkLabel}
              </Link>
            </div>
            {report.erratumUrl && (
              <div className="mt-2">
                <a
                  href={report.erratumUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-base text-blue-700 hover:underline"
                >
                  公式の正誤表を見る（{destinationLabelOf(report.erratumUrl)}）
                  <ExternalLinkMark />
                </a>
              </div>
            )}
          </div>
        </div>

        {/* 版・刷・位置情報。数字を等幅にする理由は report-card.tsx の ErrataSummary のコメント参照 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-base tabular-nums">
          {(report.edition || report.printing) && (
            <div>
              <p className="text-sm text-gray-500 mb-0.5">版・刷</p>
              <p className="text-gray-800">
                {report.edition && `第${report.edition}版`}
                {report.edition && report.printing && " "}
                {report.printing && `第${report.printing}刷`}
              </p>
            </div>
          )}
          {report.medium === "PAPER" && report.page && (
            <div>
              <p className="text-sm text-gray-500 mb-0.5">位置</p>
              <p className="text-gray-800">
                p.{report.page}
                {report.line && ` l.${report.line}`}
                {report.hasMultiplePages && " 他"}
              </p>
            </div>
          )}
          {report.medium === "EBOOK" && report.ebookLocation && (
            <div>
              <p className="text-sm text-gray-500 mb-0.5">位置（電子書籍）</p>
              <p className="text-gray-800">{report.ebookLocation}</p>
            </div>
          )}
          {report.locationNote && (
            <div className="col-span-2">
              <p className="text-sm text-gray-500 mb-0.5">補足</p>
              <p className="text-gray-800">{report.locationNote}</p>
            </div>
          )}
        </div>

        {/* 誤り → 正しい表記 */}
        {(report.wrong || report.correct) && (
          <div>
            {/* ⭐ **この画面の読ませる文字は 16px**（書籍情報・版や位置・誤/正の中身・詳細内容・備考・
                運営者の補足、下の追記と出版社の回答、その入力欄も同じ）。ラベルは 14px のままにしてあり、
                **サイズの差がそのまま「見出しか本文か」の区別**になる。
                一覧やカードは 14px の密度のままで、詳細だけ大きいのは意図的
                ＝ここは読む場所なので、拾い読みする一覧と同じ密度にする理由が無い。 */}
            <p className="text-sm text-gray-500 mb-2">正誤情報</p>
            <div className="flex items-center gap-3">
              {/* 色は枠と小さいラベル（誤/正）だけに担わせ、内容は通常の文字色にする。
                  地・文字・枠を全部塗ると色が重なって読みにくいため（特にダーク）。
                  ラベルは 700＝淡い地の上でも AA を満たす値。
                  ⭐ **中身は入力どおりに描く（whitespace-pre-wrap）**＝誤/正は紙面からの書き写しで
                  複数行になることがあり、HTML の既定では改行も連続する空白も1つの空白に潰れる。
                  潰すと「空白や改行の差を指摘した投稿」が画面上は誤と正が同一に見える
                  （投稿フォームの確認画面・詳細内容・備考も同じ理由で pre-wrap）。
                  break-words と min-w-0 は長い英数字の連続で枠から溢れないようにするため */}
              {report.wrong && (
                <div className="min-w-0 flex-1 rounded-md border border-red-300 px-3 py-2 text-base text-gray-800 whitespace-pre-wrap break-words tabular-nums">
                  <p className="text-sm text-red-700 mb-1">誤</p>
                  {report.wrong}
                </div>
              )}
              {report.wrong && report.correct && (
                <span className="text-gray-400 text-lg">→</span>
              )}
              {report.correct && (
                <div className="min-w-0 flex-1 rounded-md border border-green-300 px-3 py-2 text-base text-gray-800 whitespace-pre-wrap break-words tabular-nums">
                  <p className="text-sm text-green-700 mb-1">正</p>
                  {report.correct}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 内容 */}
        {report.content && (
          <div>
            <p className="text-sm text-gray-500 mb-1">詳細内容</p>
            <p className="text-base text-gray-800 whitespace-pre-wrap">{report.content}</p>
          </div>
        )}

        {/* 備考は投稿の一部なので、事後の追記より上に置く */}
        {report.note && (
          <div>
            <p className="text-sm text-gray-500 mb-1">備考</p>
            <p className="text-base text-gray-700 whitespace-pre-wrap">{report.note}</p>
          </div>
        )}

        {/* 画像は閲覧のみ。本人の追加・削除は編集画面（PENDING の間）に置いてある。
            **投稿の一部なので追記より上**（間に追記の入力欄が挟まると、本文と証拠が離れる）。
            ⚠️ 追記に添えて足された画像はここに混ぜない（下の追記の中に出る）。
               混ぜると、出版社が見た時点で何があったのかが読めなくなる */}
        {report.images.length > 0 && (
          <div>
            <p className="text-sm text-gray-500 mb-2">証拠画像</p>
            <div className="flex flex-wrap gap-3">
              {report.images.map((img) => (
                <a key={img.id} href={img.imageUrl} target="_blank" rel="noopener noreferrer">
                  <Image
                    src={img.imageUrl}
                    alt="証拠画像"
                    width={128}
                    height={180}
                    unoptimized
                    className="w-32 h-auto rounded border border-gray-200 hover:opacity-80 transition-opacity cursor-zoom-in"
                  />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* 本文（証拠画像まで）の直下に置く。連絡後は本文を直せず訂正もここに書かれるので、
            「元の指摘 → 訂正」が1画面で読める並びにする */}
        <ReportAddenda
          reportId={report.id}
          initialAddenda={report.addenda}
          canAdd={viewer === "owner" && report.status !== "PENDING"}
        />

        {/* 出版社からの回答。追記の直後に置き、「指摘 → 訂正 → 回答」が1画面で読める並びにする */}
        <PublisherComments
          reportId={report.id}
          initialComments={report.publisherComments}
          commentAs={
            commentPermission.error === undefined
              ? { publisherName: report.publisher, byAdmin: commentPermission.byAdmin }
              : undefined
          }
        />

        <ReportProgress changes={progress} />

        {/* 運営者からの補足。**出版社の発言ではない**ので上とは色も場所も分ける
            （ステータスに添える説明なので、同じくステータス由来の「修正済み情報」の隣に置く） */}
        {report.statusNote && (
          <div className="rounded-md bg-gray-50 border border-gray-200 px-4 py-3">
            <p className="text-sm text-gray-500 mb-1 font-medium">運営者からの補足</p>
            <p className="text-base text-gray-800 whitespace-pre-wrap">{report.statusNote}</p>
          </div>
        )}

        {/* 修正済み情報 */}
        {report.status === "FIXED" && (report.fixedEdition || report.fixedPrinting) && (
          <div className="rounded-md bg-green-50 border border-green-200 px-4 py-3 text-base text-green-800">
            ✅ {report.fixedEdition && `第${report.fixedEdition}版`}
            {report.fixedEdition && report.fixedPrinting && " "}
            {report.fixedPrinting && `第${report.fixedPrinting}刷`}
            より修正されました
          </div>
        )}

        {/* 賛同 */}
        <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
          <UpvoteButton
            reportId={report.id}
            initialCount={report.upvoteCount}
            initialUpvoted={upvoted}
            viewer={viewer}
            type={report.type}
          />
          <span className="text-xs text-gray-500">{UPVOTE_HINTS[report.type]}</span>
        </div>

      </article>

      {/* 同じ本のほかの投稿。投稿を読み終えた人が「自分の本の誤りはほかにもあるか」へ進む入口。
          一覧の行は投稿詳細へしか行かないので、本単位で見る導線はここ（と上の書籍情報）が持つ */}
      {otherReports.length > 0 && (
        <section aria-labelledby="other-reports-heading" className="mt-6">
          <h2 id="other-reports-heading" className="mb-2 text-base font-semibold text-gray-900">
            この本のほかの投稿
          </h2>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
            {otherReports.map((other) => (
              <li key={other.id}>
                <Link
                  href={routes.report(other.id)}
                  className="flex items-start gap-3 px-4 py-3 hover:bg-blue-50 transition-colors"
                >
                  <Badge
                    label={TYPE_LABELS[other.type]}
                    className={cn(TYPE_COLORS[other.type], "mt-0.5 shrink-0 whitespace-nowrap")}
                  />
                  <div className="min-w-0 flex-1">
                    <ErrataSummary report={other} />
                  </div>
                  <span className="shrink-0 text-sm text-gray-500 tabular-nums">
                    {getEditionLocationLabel(other)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-2">
            <Link href={routes.book(report.isbn)} className="text-base text-blue-700 hover:underline">
              {bookReportsLinkLabel}
            </Link>
          </div>
        </section>
      )}

      <div className="mt-6 flex items-center justify-between">
        <Link href={routes.home} className="text-sm text-gray-500 hover:text-gray-700">← 一覧へ戻る</Link>
        <CtaLink href={routes.submitForBook(report.isbn)}>この本に投稿する</CtaLink>
      </div>
      </>
  );
}
