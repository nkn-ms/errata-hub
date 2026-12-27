import { REPORT_LIMITS } from "@/features/report/constants/report-limits";

// 投稿の概要を、正誤情報の誤・正と位置から作る。
// 正誤情報では概要を任意にしていて（features/report/schema.ts）、空のまま送られたら保存の前にこれで埋める。
// 入力画面でも同じ関数で「空欄のときの概要」を見せる＝画面で見たものがそのまま保存される。

type LocationSource = {
  medium: "PAPER" | "EBOOK" | "OTHER";
  page?: number | null;
  line?: number | null;
  hasMultiplePages?: boolean | null;
  ebookLocation?: string | null;
};

type SummarySource = LocationSource & {
  wrong?: string | null;
  correct?: string | null;
};

/** 「p.42 l.3 他」「電子書籍 位置No.500」。一覧の「位置」の列と同じ書き方（その他の媒体は空）。 */
export function formatLocation(source: LocationSource): string {
  if (source.medium === "EBOOK") return `電子書籍 ${source.ebookLocation ?? ""}`.trim();
  if (source.medium === "PAPER" && source.page != null) {
    let label = `p.${source.page}`;
    if (source.line) label += ` l.${source.line}`;
    if (source.hasMultiplePages) label += " 他";
    return label;
  }
  return "";
}

// 誤・正それぞれから切り出す文字数と、食い違う所の手前に残す文字数
const SNIPPET_LENGTH = 20;
const LEAD_BEFORE_DIFF = 8;

function firstDifferenceIndex(a: string, b: string): number {
  const shorter = Math.min(a.length, b.length);
  let i = 0;
  while (i < shorter && a[i] === b[i]) i++;
  return i;
}

function snippet(text: string, start: number): string {
  const end = start + SNIPPET_LENGTH;
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

/**
 * 「p.58「わたし」→「私」」の形の概要を作る。誤・正のどちらかが空なら null。
 *
 * 誤と正がどちらも20文字以内なら全文を入れる。長いときは、**最初に食い違う文字の8文字手前**から
 * 両方を同じ位置で20文字ずつ切り出す。頭から切ると、文の後半だけが違う指摘で誤と正が同じ文字列に
 * なり、どこが誤りか読めなくなるため。
 * ⚠️ 見せるのは最初の食い違い1か所だけ（離れた2か所目は出ない）。全文は投稿詳細の誤・正にある。
 */
export function buildAutoSummary(source: SummarySource): string | null {
  const wrong = source.wrong?.trim() ?? "";
  const correct = source.correct?.trim() ?? "";
  if (!wrong || !correct) return null;

  const isShort = wrong.length <= SNIPPET_LENGTH && correct.length <= SNIPPET_LENGTH;
  const start = isShort ? 0 : Math.max(0, firstDifferenceIndex(wrong, correct) - LEAD_BEFORE_DIFF);
  const pair = isShort
    ? `「${wrong}」→「${correct}」`
    : `「${snippet(wrong, start)}」→「${snippet(correct, start)}」`;

  const summary = `${formatLocation(source)}${pair}`;
  // 電子書籍の位置は長く書けるので、概要の上限を超えたら切る
  return summary.length <= REPORT_LIMITS.title ? summary : `${summary.slice(0, REPORT_LIMITS.title - 1)}…`;
}
