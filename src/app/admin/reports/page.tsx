import { findReportsPageForAdmin } from "@/features/report/db/reports-admin";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ADMIN_PAGE_SIZE, AdminPagination } from "../pagination";
import { STATUS_LABELS, STATUS_COLORS } from "@/features/report/constants/report-status";
import { TYPE_LABELS } from "@/features/report/constants/report-labels";
import { routes } from "@/constants/routes";
import { formatJstDate } from "@/utils/format";
import { paginate } from "@/utils/pagination";
import { toPageNumber } from "@/utils/parse";

type Props = {
  searchParams: Promise<{ page?: string }>;
};

const pageHref = (n: number) => `${routes.admin.reports}?page=${n}`;

export default async function AdminReportsPage({ searchParams }: Props) {
  const { page: pageParam } = await searchParams;
  const page = toPageNumber(pageParam);

  const { reports, total } = await findReportsPageForAdmin(page, ADMIN_PAGE_SIZE);

  const { totalPages, isOutOfRange, from, to } = paginate(page, total, ADMIN_PAGE_SIZE);
  if (isOutOfRange) redirect(pageHref(totalPages));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">投稿一覧</h1>
        <p className="mt-1 text-sm text-gray-500">全 {total} 件</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-700">書籍名</th>
              <th className="text-left px-4 py-3 font-medium text-gray-700">概要</th>
              <th className="text-left px-4 py-3 font-medium text-gray-700">種別</th>
              <th className="text-left px-4 py-3 font-medium text-gray-700">出版社</th>
              <th className="text-left px-4 py-3 font-medium text-gray-700">ステータス</th>
              <th className="text-left px-4 py-3 font-medium text-gray-700">投稿日</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {reports.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                  投稿がありません
                </td>
              </tr>
            )}
            {reports.map((f) => (
              <tr key={f.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="text-base font-medium text-gray-900 line-clamp-1 max-w-52">{f.bookTitle}</div>
                  {f.publisherName && (
                    <div className="text-xs text-gray-400">{f.publisherName}</div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="text-base line-clamp-1 max-w-56 text-gray-700">{f.title}</div>
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {TYPE_LABELS[f.type]}
                </td>
                <td className="px-4 py-3 text-gray-600 text-xs">
                  {f.publisherName ?? "-"}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[f.status]}`}>
                    {STATUS_LABELS[f.status]}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                  {formatJstDate(f.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={routes.admin.report(f.id)}
                    className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                  >
                    詳細・編集
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminPagination page={page} totalPages={totalPages} from={from} to={to} total={total} href={pageHref} />
    </div>
  );
}
