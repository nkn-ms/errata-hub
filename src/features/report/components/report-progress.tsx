import { STATUS_LABELS } from "@/features/report/constants/report-status";
import type { ReportStatusChangeView } from "@/features/report/types";

/** 投稿詳細の「経過」。いつ連絡済み・掲載などになったかを古い順に並べる。まだ何も起きていなければ出さない。 */
export function ReportProgress({ changes }: { changes: ReportStatusChangeView[] }) {
  if (changes.length === 0) return null;

  return (
    <section aria-labelledby="report-progress-heading">
      <h2 id="report-progress-heading" className="text-sm text-gray-500 mb-1">経過</h2>
      <ol className="space-y-0.5 text-base text-gray-800">
        {changes.map((change) => (
          <li key={change.id}>
            {STATUS_LABELS[change.status]} <span className="tabular-nums">{change.changedOn}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
