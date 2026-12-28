import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ReportCard } from "@/features/report/components/report-card";
import { findAccessiblePublishers } from "@/features/account/db/publisher-access";
import { findReportsForPublishers } from "@/features/report/db/reports";
import type { Report } from "@/features/report/types";

export const metadata: Metadata = { title: "自社の本への投稿 | Errata Hub" };

// 出版社の担当者が、自分が回答できる投稿を探す画面。回答そのものは投稿詳細で行う。
// 並ぶのは公開済みの投稿だけなので、ここの判定は「出すかどうか」の話。回答できるかは
// 送信のたびに features/report/db/comment-permission.ts の checkPublisherCommentPermission が確かめる。
export default async function PublisherReportsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(routes.loginWithNext(routes.publisherReports));

  const publishers = await findAccessiblePublishers(user.id);
  if (publishers.length === 0) notFound();

  const { unanswered, answered } = await findReportsForPublishers(publishers.map((p) => p.id));

  return (
    <>
      <Breadcrumbs items={[{ label: "自社の本への投稿" }]} />
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">自社の本への投稿</h1>
        <p className="mt-1 text-sm text-gray-500">
          {publishers.map((p) => p.name).join("・")}の書籍に寄せられた投稿です。投稿を開くと、出版社として回答できます。
        </p>
      </div>

      {unanswered.length === 0 && answered.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center text-sm text-gray-500">
          いま回答できる投稿はありません。
        </div>
      ) : (
        <div className="space-y-8">
          <ReportSection id="unanswered" title="未回答" reports={unanswered} />
          <ReportSection id="answered" title="回答済み" reports={answered} />
        </div>
      )}
    </>
  );
}

function ReportSection({ id, title, reports }: { id: string; title: string; reports: Report[] }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-lg font-semibold text-gray-900">
        {title}（{reports.length}件）
      </h2>
      {reports.length > 0 && (
        <div className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white shadow-sm">
          {reports.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
        </div>
      )}
    </section>
  );
}
