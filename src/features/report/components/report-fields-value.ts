import type { ReportFieldsValue } from "@/features/report/components/report-fields";
import type { Report } from "@/features/report/types";
import { buildAutoSummary } from "@/features/report/utils/auto-summary";

// 表示用の投稿（DTO = types.ts の Report）を編集フォームの初期値に落とす。
//
// ⚠️ 空を "" にするのは、`String(null)` が "null" になるのと、value={undefined} が
//    非制御の input になるため。数値欄が文字列なのは NumberField の都合（全角を一時保持する）。
//
// ⚠️ **DB の行ではなく DTO を受け取る。** db/ が生の行を外に出さないので、
//    未入力は null ではなく undefined で来る（Report の省略可プロパティ）。
type ReportFields = Pick<
  Report,
  | "edition" | "printing" | "type" | "medium" | "page" | "line"
  | "hasMultiplePages" | "locationNote" | "ebookLocation"
  | "title" | "wrong" | "correct" | "content" | "note"
>;

const numberToField = (value: number | undefined) => (value === undefined ? "" : String(value));

// 自動で作った概要は空欄に戻す。入れたままだと本人が書いた概要として扱われ、誤・正や位置を直しても
// 見出しが直す前の内容のまま残る。空欄なら、保存のときに直した後の内容から作り直される（schema.ts の fillAutoSummary）。
function titleToField(report: ReportFields): string {
  const isAuto = report.type === "ERRATA" && report.title === buildAutoSummary(report);
  return isAuto ? "" : report.title;
}

export function toReportFieldsValue(report: ReportFields): ReportFieldsValue {
  return {
    edition: numberToField(report.edition),
    printing: numberToField(report.printing),
    // 型は DB の enum そのままなので、フォーム側の union と一致する（値が増えたら tsc が気づく）
    reportType: report.type,
    medium: report.medium,
    page: numberToField(report.page),
    line: numberToField(report.line),
    hasMultiplePages: report.hasMultiplePages ?? false,
    locationNote: report.locationNote ?? "",
    ebookLocation: report.ebookLocation ?? "",
    title: titleToField(report),
    wrong: report.wrong ?? "",
    correct: report.correct ?? "",
    content: report.content ?? "",
    note: report.note ?? "",
  };
}
