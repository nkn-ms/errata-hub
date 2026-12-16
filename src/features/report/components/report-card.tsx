import Link from "next/link";
import Image from "next/image";
import { BookMarked } from "lucide-react";
import { Report } from "@/features/report/types";
import { STATUS_LABELS, STATUS_COLORS } from "@/features/report/constants/report-status";
import { TYPE_LABELS, TYPE_COLORS } from "@/features/report/constants/report-labels";
import { routes } from "@/constants/routes";
import { formatRelativeJst } from "@/utils/format";
import { latestPublisherComment, publisherCommentLabel } from "@/features/report/utils/publisher-comment";
import { cn } from "@/utils/cn";

export function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium", className)}>
      {label}
    </span>
  );
}

export function getLocationLabel(report: Report): string {
  if (report.medium === "EBOOK") return `電子書籍 ${report.ebookLocation ?? ""}`;
  if (report.medium === "PAPER") {
    let label = `p.${report.page}`;
    if (report.line) label += ` l.${report.line}`;
    if (report.hasMultiplePages) label += " 他";
    return label;
  }
  return "";
}

// 投稿の中身（誤→正 or 改善提案の本文）の共有表示。トップの表・/reports の表・スマホカードで使い回す。
//
// 正誤情報（誤と正の両方がある）は **2行に分ける**: 1行の "誤 → 正" は実データだと長く、
// テーブルの列幅で途中で切れると肝心の誤り/訂正が読めなくなるため。行頭に色付きラベルを置いて、
// どちらが誤でどちらが正かを一目で分けられるようにする（詳細ページの赤/緑ブロックと同じ意味付け）。
// 改善提案など content だけの投稿は従来どおり1行で出す。
// 数字は tabular-nums（等幅数字）で描く。本文の Geist は既定が proportional figures ＝ 1 が 6/8 より細く、
// 「誤: RFC 822, updated by RFC 6854 / 正: RFC 822, updated by RFC 1123」のように上下で見比べる場面で
// 桁が縦に揃わない（2026-07-28 に本番の実投稿で判明）。書体は本文のまま数字の字送りだけを揃える。
// 同じ理由で版・刷・ページも揃える（一覧では縦に並ぶため）。
export function ErrataSummary({ report }: { report: Report }) {
  if (report.wrong && report.correct) {
    return (
      <div className="text-base space-y-0.5 tabular-nums">
        <div className="line-clamp-1 text-gray-800">
          <span className="font-semibold text-gray-900">誤:</span> {report.wrong}
        </div>
        <div className="line-clamp-1 text-gray-800">
          <span className="font-semibold text-gray-900">正:</span> {report.correct}
        </div>
      </div>
    );
  }
  return <div className="text-base text-gray-800 line-clamp-2">{report.content ?? ""}</div>;
}

// 「第2版 第3刷 p.42」。一覧（トップ・/reports）は列数を絞るため、版・刷と位置を1セルにまとめる。
// 2つの表で同じ見え方にしたいのでここに置く（片方だけ書式が変わるのを防ぐ）。
export function getEditionLocationLabel(report: Report): string {
  return [getEditionLabel(report), getLocationLabel(report)].filter(Boolean).join(" ");
}

// 「第2版 第3刷」。紙は版が必須・刷は任意（features/report/schema.ts の refineReportBody）、
// 電子書籍は版も刷も持たない（どちらも null）ので空文字になる
function getEditionLabel(report: Report): string {
  const parts = [
    report.edition ? `第${report.edition}版` : null,
    report.printing ? `第${report.printing}刷` : null,
  ].filter((part) => part !== null);
  return parts.join(" ");
}

// 投稿1件のカード表示。トップの新着フィードと、テーブルのモバイル表示（md 未満）で共用する。
// カード全体が投稿詳細へのリンクなので、中の書籍名・投稿者は入れ子リンクにしない。
//
// 一目で「どの本の・どこが・どう間違っているか」を伝えるための優先順位:
//   ①左に書影（本サイトの主対象は書籍。画像に目が先に止まり、同じ本＝同じ表紙で視覚的に結びつく）
//   ②見出しは「誤→正（or 内容）」＝カードの主役。投稿の概要はノイズになりがちなのでカードでは出さず詳細で見せる
//   ③種別は読者に重要なので色付きで主役。ステータスは「未対応」なら控えめ、進んだら色で示す（動きだけを目立たせる）
export function ReportCard({ report }: { report: Report }) {
  const editionLabel = getEditionLabel(report);
  const locationLabel = getLocationLabel(report);
  // 出版社の回答は複数付きうるので、カードには最新の1件だけ出す（全件は投稿詳細で）
  const latestComment = latestPublisherComment(report.publisherComments);

  return (
    <Link
      href={routes.report(report.id)}
      className="flex gap-3 px-4 py-3 hover:bg-blue-50 transition-colors"
    >
      {/* ① 書影。無い本はプレースホルダ。外部API由来でホスト可変のため unoptimized */}
      {report.coverImage ? (
        <Image
          src={report.coverImage}
          alt=""
          width={48}
          height={64}
          unoptimized
          className="w-12 h-16 rounded object-cover shadow-sm flex-shrink-0 bg-gray-100"
        />
      ) : (
        // 表紙が無い本。空の灰箱だと「読み込み中／画像切れ」に見えるので、本アイコンで「表紙なし」を意図的に示す
        <div
          className="w-12 h-16 rounded bg-gray-50 border border-gray-200 flex items-center justify-center flex-shrink-0"
          aria-hidden
        >
          <BookMarked className="w-5 h-5 text-gray-300" />
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-1.5">
        {/* ③ 種別（色付き・主役）＋ステータス（未対応は控えめ、動いたら色）＋賛同 */}
        <div className="flex items-center gap-2">
          {/* 幅に余裕があるカードでは折り返さない（テーブル側は列幅の都合で折り返しを許す） */}
          <Badge
            label={TYPE_LABELS[report.type]}
            className={cn(TYPE_COLORS[report.type], "whitespace-nowrap")}
          />
          {report.status === "PENDING" ? (
            <span className="text-xs text-gray-400 whitespace-nowrap">
              {STATUS_LABELS[report.status]}
            </span>
          ) : (
            <Badge
              label={STATUS_LABELS[report.status]}
              className={cn(STATUS_COLORS[report.status] ?? "bg-gray-100 text-gray-700", "whitespace-nowrap")}
            />
          )}
          {report.upvoteCount > 0 && (
            <span className="ml-auto text-xs text-gray-500 whitespace-nowrap">
              👍 {report.upvoteCount}
            </span>
          )}
        </div>

        {/* どの本か・どこか */}
        <div className="text-base font-medium text-gray-900 truncate">{report.bookTitle}</div>
        {(editionLabel || locationLabel) && (
          <div className="text-xs text-gray-500 tabular-nums">
            {[editionLabel, locationLabel].filter(Boolean).join(" ・ ")}
          </div>
        )}

        {/* ② 何が間違っているか＝カードの主役 */}
        <ErrataSummary report={report} />

        {latestComment && (
          <div className="text-xs text-gray-600 line-clamp-2 border-l-2 border-gray-200 pl-2">
            {publisherCommentLabel(latestComment)}: {latestComment.body}
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-gray-400">
          <span className="truncate">{report.userName}</span>
          <span className="flex-shrink-0">{formatRelativeJst(report.createdAtIso)}</span>
        </div>
      </div>
    </Link>
  );
}
