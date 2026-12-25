import Link from "next/link";
import { Report } from "@/features/report/types";
import { STATUS_LABELS } from "@/features/report/constants/report-status";
import { TYPE_LABELS, TYPE_COLORS } from "@/features/report/constants/report-labels";
import { routes } from "@/constants/routes";
import { formatRelativeJst } from "@/utils/format";
import { cn } from "@/utils/cn";
import { Badge, getEditionLocationLabel, ErrataSummary } from "@/features/report/components/report-card";
import { StatusBadge } from "@/features/report/components/report-status-badge";

// トップ用に列を削ぎ落としたテーブル（11列→6列）。フィード版の対案。
// サーバー描画・?page=N ページネーション（page.tsx 側）と組み合わせる想定。
//
// 落とした列と行き先:
//   版・刷   → 「位置」セルに統合（"第1版 第2刷 p.42"＝ getEditionLocationLabel）
//   概要 → 「内容」に統合（誤→正・content が本体。概要はノイズになりがちで詳細で見せる）
//   出版社コメント → 詳細ページ（/reports/[id]）と全件テーブル（/reports）に温存
//     ＝この表の「ステータス」列はステータスだけを持つ（/reports は回答も同じ列に載せる）
//   賛同・投稿者 → 「投稿」セルに同居（/reports と同じ「誰がいつ」。行の高さは誤/正の2行で決まるので増えない）
// 残す6列: 種別 / 書籍 / 内容 / 位置 / ステータス / 投稿（賛同＋日付＋投稿者）

export function CompactReportTable({ data }: { data: Report[] }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm overflow-x-auto">
      {/* 列の幅は中身でなく、ここで決める（table-fixed）。既定の自動レイアウトは全行の中身から幅を
          割り振るので、書籍名が長く誤/正が短い行があると内容の列が縮み、短い誤/正まで「…」で切れていた。
          幅は /reports の表（report-table.tsx の COLUMN_WIDTHS）と同じにする＝ページを移っても列の位置が動かない。
          この表のステータスは回答を載せないので右に余白が出るが、揃えるほうを取った。書籍は2行で切り、残りは全部、主役の内容に渡す。
          位置と投稿の日付は 14px（位置は誤りの場所を示す中身なので、注記用の 12px にしない）。
          最小幅より狭い画面では、外側の overflow-x-auto で横スクロールになる（内容に 224px 以上を残す値） */}
      <table className="w-full min-w-[59rem] table-fixed text-left">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
            <th className="w-24 px-4 py-3 whitespace-nowrap">種別</th>
            <th className="w-48 px-4 py-3">書籍</th>
            <th className="px-4 py-3">内容</th>
            <th className="w-32 px-4 py-3 whitespace-nowrap">位置</th>
            <th className="w-40 px-4 py-3 whitespace-nowrap">ステータス</th>
            <th className="w-32 px-4 py-3 text-right whitespace-nowrap">投稿</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {data.map((r, index) => (
            // 行全体をクリック可能にする（書籍セルの Link を疑似要素で行いっぱいに広げる stretched link）。
            // JS 不要でサーバー描画のまま行リンクにできる。
            <tr key={r.id} className="relative hover:bg-blue-50 transition-colors">
              <td className="px-4 py-3 align-top">
                <Badge label={TYPE_LABELS[r.type]} className={cn(TYPE_COLORS[r.type], "whitespace-nowrap")} />
              </td>
              <td className="px-4 py-3 align-top">
                <Link
                  href={routes.report(r.id)}
                  className="text-base font-medium text-gray-900 hover:underline line-clamp-2 after:absolute after:inset-0 after:content-['']"
                >
                  {r.bookTitle}
                </Link>
              </td>
              <td className="px-4 py-3 align-top">
                <div className="max-w-md">
                  <ErrataSummary report={r} />
                </div>
              </td>
              {/* 折り返しを許す（電子書籍の位置は長く、nowrap だと表が横スクロールに追い込まれる） */}
              {/* 数字を等幅にする理由は report-card.tsx の ErrataSummary のコメント参照 */}
              <td className="px-4 py-3 align-top text-sm text-gray-500 tabular-nums">
                {getEditionLocationLabel(r)}
              </td>
              <td className="px-4 py-3 align-top">
                {/* 「未対応」は動きが無い状態なので控えめな文字のまま（動いたステータスだけ色で目立たせる）。
                    それ以外はバッジ＋説明のツールチップ（最終行は上向き＝コンテナに切られないように） */}
                {r.status === "PENDING" ? (
                  <span className="text-xs text-gray-400 whitespace-nowrap">{STATUS_LABELS[r.status]}</span>
                ) : (
                  <StatusBadge
                    status={r.status}
                    tooltipPlacement={index === data.length - 1 ? "top" : "bottom"}
                    tooltipAlign="right"
                  />
                )}
              </td>
              <td className="px-4 py-3 align-top text-right text-sm text-gray-400 whitespace-nowrap">
                {r.upvoteCount > 0 && <div className="text-gray-500">👍 {r.upvoteCount}</div>}
                <div>{formatRelativeJst(r.createdAtIso)}</div>
                {/* 投稿者名は 12px（/reports と同じ。14px だと「ローカル管理者」程度でも列幅で切れる） */}
                <div className={cn("text-xs truncate", r.isWithdrawn ? "text-gray-400" : "text-gray-600")}>
                  {r.userName}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
