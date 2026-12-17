import { findReportForAdmin, type AdminReport } from "@/features/report/db/reports-admin";
import { notFound } from "next/navigation";
import { AdminReportEditor } from "./report-editor";
import { AdminPublisherCommentList } from "./publisher-comment-list";
import { AdminAddendumList } from "./addendum-list";
import { ErratumUrlAdopter } from "./erratum-url-adopter";
import { TYPE_LABELS } from "@/features/report/constants/report-labels";
import { formatJstDate, formatJstDateTime } from "@/utils/format";

// 位置の1行表示。媒体ごとに入力される項目が違う（紙=ページ/行、電子=位置、その他=メモ）
// ため、媒体で分岐して組み立てる。公開側の一覧（report-table の getLocationLabel）と
// 同趣旨だが、こちらは「その他」で位置メモを出す管理画面向け。
function formatLocation(report: Pick<AdminReport, "medium" | "page" | "line" | "hasMultiplePages" | "ebookLocation" | "locationNote">): string {
  if (report.medium === "PAPER") {
    let label = `p.${report.page}`;
    if (report.line) label += ` l.${report.line}`;
    if (report.hasMultiplePages) label += " 他";
    return label;
  }
  if (report.medium === "EBOOK") return `電子書籍 ${report.ebookLocation}`;
  return report.locationNote ?? "-";
}

export default async function AdminReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await findReportForAdmin(id);

  if (!report) notFound();

  const locationText = formatLocation(report);

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">{report.title}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {report.book.title}
          {report.edition && ` 第${report.edition}版`}
          {report.printing && ` 第${report.printing}刷`}
        </p>
      </div>

      {/* 投稿内容 */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-4 mb-6">
        <h2 className="text-base font-semibold text-gray-700">投稿内容</h2>
        <dl className="grid grid-cols-[120px_1fr] items-baseline gap-x-4 gap-y-3 text-base">
          <dt className="text-sm text-gray-500">種別</dt>
          <dd>{TYPE_LABELS[report.type]}</dd>

          <dt className="text-sm text-gray-500">位置</dt>
          <dd>{locationText}</dd>

          {report.locationNote && report.medium === "PAPER" && (
            <>
              <dt className="text-sm text-gray-500">位置備考</dt>
              <dd>{report.locationNote}</dd>
            </>
          )}

          {report.wrong && (
            <>
              <dt className="text-sm text-gray-500">誤</dt>
              <dd className="whitespace-pre-wrap">{report.wrong}</dd>
            </>
          )}

          {report.correct && (
            <>
              <dt className="text-sm text-gray-500">正</dt>
              <dd className="whitespace-pre-wrap">{report.correct}</dd>
            </>
          )}

          {report.content && (
            <>
              <dt className="text-sm text-gray-500">内容・提案</dt>
              <dd className="whitespace-pre-wrap">{report.content}</dd>
            </>
          )}

          {report.note && (
            <>
              <dt className="text-sm text-gray-500">備考</dt>
              <dd className="whitespace-pre-wrap">{report.note}</dd>
            </>
          )}

          <dt className="text-sm text-gray-500">投稿日</dt>
          <dd>{formatJstDate(report.createdAt)}</dd>

        </dl>
      </div>

      {/* 書籍情報 */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-3 mb-6">
        <h2 className="text-base font-semibold text-gray-700">書籍情報</h2>
        <dl className="grid grid-cols-[120px_1fr] items-baseline gap-x-4 gap-y-3 text-base">
          <dt className="text-sm text-gray-500">書籍名</dt>
          <dd>{report.book.title}</dd>
          {report.book.author && (
            <>
              <dt className="text-sm text-gray-500">著者</dt>
              <dd>{report.book.author}</dd>
            </>
          )}
          {report.book.publisherName && (
            <>
              <dt className="text-sm text-gray-500">出版社</dt>
              <dd>{report.book.publisherName}</dd>
            </>
          )}
          {report.book.isbn && (
            <>
              <dt className="text-sm text-gray-500">ISBN</dt>
              <dd>{report.book.isbn}</dd>
            </>
          )}
        </dl>
      </div>

      {/* 投稿者が申告した正誤表URL（公開はされていない。管理者が採用の可否を判断する） */}
      {report.reportedErratumUrl && (
        <div className="mb-6">
          <ErratumUrlAdopter
            reportId={report.id}
            reportedUrl={report.reportedErratumUrl}
            currentBookErratumUrl={report.book.erratumUrl}
          />
        </div>
      )}

      {/* 追記 → 出版社の回答の順。投稿者が足したもの、出版社が書いたものの順に読める */}
      <AdminAddendumList
        addenda={report.addenda.map((addendum) => ({
          ...addendum,
          createdAt: formatJstDateTime(addendum.createdAt),
        }))}
      />

      <AdminPublisherCommentList
        comments={report.publisherComments.map((comment) => ({
          ...comment,
          createdAt: formatJstDateTime(comment.createdAt),
        }))}
      />

      {/* ステータス・運営者の補足の編集 */}
      <AdminReportEditor
        id={report.id}
        currentStatus={report.status}
        currentStatusNote={report.statusNote ?? ""}
        currentFixedEdition={report.fixedEdition}
        currentFixedPrinting={report.fixedPrinting}
        images={report.images}
      />
    </div>
  );
}
