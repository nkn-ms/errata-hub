import { z } from "zod";
import { BOOK_LIMITS, REPORT_LIMITS } from "@/features/report/constants/report-limits";
import { IDENTICAL_WRONG_CORRECT_MESSAGE } from "@/features/report/constants/report-messages";
import { sanitizeExternalUrl } from "@/utils/external-url";
import { buildAutoSummary } from "@/features/report/utils/auto-summary";

/**
 * **投稿の入力を検査するスキーマ。** `actions/` から出してあるのは2つの理由から:
 *
 * 1. `actions/` のファイルは先頭が `"use server"` で、**async 関数しか export できない**
 *    （スキーマを export すると next build だけが落ちる。tsc と eslint は通る）。
 *    複数のアクションとテスト（validation-parity.test.ts）から読むので、外に出す必要がある
 * 2. 新規投稿・編集・追記・管理者の更新が**同じ上限と同じ条件**を共有することを1箇所で保証する
 *
 * ⚠️ **クライアントからは型だけを import する**（`import type`）。値を import すると zod が
 *    クライアントバンドルに載る（gzip +104KB の実測 = validation-parity.test.ts の冒頭）。
 *
 * ⚠️ **ここに DB も認可も持ち込まない。** 検査するのは受け取った値の形だけで、
 *    「その投稿の投稿者か」「連絡済みか」はアクション側がトランザクションの中で確かめる。
 *
 * ⚠️ 画面側の同じ役目は `components/report-fields.tsx` の `reportFieldsErrors`。
 *    **条件は意図的に2箇所に書いてある**（1本にまとめる案は上の +104KB を理由に見送った）。
 *    ズレたら validation-parity.test.ts が落ちる（揃えないと「画面では通るのにサーバーで弾かれる」）。
 */

// ISBN を本の同一性の基準にする方針のため isbn は必須。
// 形式の正規化・検証は toCanonicalIsbn（ISBN-13 へ統一）で行う。
// ⚠️ **この2件だけ「必須です」のままにしてある。** 書籍は検索 UI から選ぶもので、
// 利用者が手で入力する欄ではない＝この文言が画面に出るのはアクション直叩きのときだけ。
// 手入力の欄は「〜を入力してください」に揃えている（下の reportBodyShape 以降）。
//
// 書誌（書名・著者・出版社）は、書籍を新しく作るときに OpenBD に無い項目だけ使われる
// （= app/(site)/submit/create-report.ts の findOrCreateBook）。それでも上限は付ける: OpenBD に無い本では
// この値がそのまま保存され、公開ページに出るため。上限は実在の書誌が収まる側に余裕を持たせている
const BookSchema = z.object({
  googleBooksId: z.string().optional(),
  title: z.string().trim().min(1, "書籍名は必須です").max(BOOK_LIMITS.title, `書籍名は${BOOK_LIMITS.title}文字以内にしてください`),
  author: z.string().trim().max(BOOK_LIMITS.author, `著者は${BOOK_LIMITS.author}文字以内にしてください`).optional(),
  publisher: z.string().trim().max(BOOK_LIMITS.publisher, `出版社は${BOOK_LIMITS.publisher}文字以内にしてください`).optional(),
  isbn: z.string().min(1, "ISBNは必須です"),
  coverImageUrl: z.string().optional(),
});
export type SubmittedBook = z.output<typeof BookSchema>;

// 文字数上限は REPORT_LIMITS（フォームの maxLength と同じ値）で一元管理する。
// フォームで打ち切られる想定だが、アクション直叩き・貼り付け経路もあるのでサーバーでも弾く。
//
// 前後の空白は落とす。判断の基準は2つで、**どちらも No ならトリムしてよい**:
//   ① その空白は画面に現れるか → No（HTML は前後の空白を描画しない）
//   ② その空白は内容の一部として指摘の対象になりうるか → No
//      （誤/正 は紙面からの書き写しで、紙面の「前後の空白」はそもそも観測できない）
// 残すと「見た目は同じなのに比較・検索・重複判定だけが食い違う」という説明できない挙動になる。
// ⚠️ trim は**文字列全体の前後**であって各行の前後ではない。複数行のコード例を貼っても
//    中間行の行末空白は残るので、引用の内部構造は壊れない。
// ⚠️ 全角/半角の違いはトリムでは変わらない（"ＡＰＩ".trim() === "ＡＰＩ"）。
//    そちらは意味のある差として保つ＝正規化はしない。
const limited = (max: number, label: string) =>
  z.string().trim().max(max, `${label}は${max}文字以内で入力してください`);

// 新規投稿と編集で共有する（分けると上限や必須条件が片方だけ変わる）。
// クライアント側の同じ役目は components/report-fields.tsx
const reportBodyShape = {
  edition: z.number().int().positive().nullable().optional(),
  printing: z.number().int().positive().nullable().optional(),
  // 正誤情報では任意（空なら下の fillAutoSummary が誤・正から作る）。それ以外の種別は refineReportBody で必須
  title: limited(REPORT_LIMITS.title, "概要"),
  type: z.enum(["ERRATA", "SUGGESTION", "OTHER"]),
  medium: z.enum(["PAPER", "EBOOK", "OTHER"]),
  page: z.number().int().positive().nullable().optional(),
  line: z.number().int().positive().nullable().optional(),
  hasMultiplePages: z.boolean().optional(),
  locationNote: limited(REPORT_LIMITS.locationNote, "位置備考").nullable().optional(),
  ebookLocation: limited(REPORT_LIMITS.ebookLocation, "位置").nullable().optional(),
  wrong: limited(REPORT_LIMITS.wrong, "誤（該当箇所）").nullable().optional(),
  correct: limited(REPORT_LIMITS.correct, "正（正しい内容）").nullable().optional(),
  content: limited(REPORT_LIMITS.content, "内容・提案").nullable().optional(),
  note: limited(REPORT_LIMITS.note, "備考").nullable().optional(),
} as const;

const ReportBodyBase = z.object(reportBodyShape);

// 種別・媒体ごとの条件付き必須。UI と同じ条件をサーバーでも強制する（アクション直叩き対策）。
function refineReportBody(data: z.infer<typeof ReportBodyBase>, ctx: z.RefinementCtx) {
  if (data.type === "ERRATA") {
    if (!data.wrong?.trim()) {
      ctx.addIssue({ code: "custom", path: ["wrong"], message: "誤（該当箇所）を入力してください" });
    }
    if (!data.correct?.trim()) {
      ctx.addIssue({ code: "custom", path: ["correct"], message: "正（正しい内容）を入力してください" });
    }
    // 誤と正が同じなら指摘として成立しない。誤をコピーして直し忘れたときに起きる。
    // この時点で値は limited() によりトリム済みなので、前後の空白しか違わないものも同じと見なす
    // （見えない差なので、投稿者にとっては「同じものを送った」のと変わらない）。
    // ⚠️ 一方で**全角/半角の正規化はしない**。「ＡＰＩ → API」は見える差であり、
    //    このサイトで最も価値のある種類の指摘に含まれるため、別物として通す。
    if (data.wrong && data.correct && data.wrong === data.correct) {
      ctx.addIssue({ code: "custom", path: ["correct"], message: IDENTICAL_WRONG_CORRECT_MESSAGE });
    }
  } else {
    if (!data.content?.trim()) {
      ctx.addIssue({ code: "custom", path: ["content"], message: "内容・提案を入力してください" });
    }
    // 改善提案・その他は誤・正が無く、自動で作れないので必須
    if (!data.title) {
      ctx.addIssue({ code: "custom", path: ["title"], message: "概要を入力してください" });
    }
  }
  if (data.medium === "PAPER" && data.edition == null) {
    ctx.addIssue({ code: "custom", path: ["edition"], message: "版を入力してください" });
  }
  if (data.medium === "PAPER" && data.page == null) {
    ctx.addIssue({ code: "custom", path: ["page"], message: "ページ番号を入力してください" });
  }
  if (data.medium === "EBOOK" && !data.ebookLocation?.trim()) {
    ctx.addIssue({ code: "custom", path: ["ebookLocation"], message: "位置を入力してください" });
  }
  if (data.medium === "OTHER" && !data.locationNote?.trim()) {
    ctx.addIssue({ code: "custom", path: ["locationNote"], message: "位置メモを入力してください" });
  }
}

// 正誤情報で概要が空なら、誤・正と位置から作って埋める（保存される概要は必ず空でない）。
// 新規投稿と本人の編集の両方で通る。概要に何か入っていれば触らない＝本人が書いたものを上書きしない
function fillAutoSummary<T extends z.infer<typeof ReportBodyBase>>(data: T): T {
  if (data.title || data.type !== "ERRATA") return data;
  return { ...data, title: buildAutoSummary(data) ?? "" };
}

export const ReportSchema = z.object({
  book: BookSchema,
  ...reportBodyShape,
  // 投稿者が見つけた公式の正誤表 URL の申告（任意）。公開せず、管理者が採用の可否を判断する。
  // 投稿の中身ではなく本に関する情報なので、編集（ReportBodySchema）の対象には入れない
  reportedErratumUrl: limited(REPORT_LIMITS.reportedErratumUrl, "正誤表のURL").nullable().optional(),
}).superRefine((data, ctx) => {
  refineReportBody(data, ctx);
  // 正誤表 URL は任意だが、入力するなら http / https の正しい URL であること。
  // ⚠️ https 限定ではない。何を通し何を弾くか、その理由は sanitizeExternalUrl 側に書いてある
  if (data.reportedErratumUrl?.trim() && !sanitizeExternalUrl(data.reportedErratumUrl)) {
    ctx.addIssue({
      code: "custom",
      path: ["reportedErratumUrl"],
      message: "正誤表のURLは http:// または https:// から始まる正しいURLを入力してください",
    });
  }
}).transform(fillAutoSummary);

export const ReportBodySchema = ReportBodyBase.superRefine(refineReportBody).transform(fillAutoSummary);
export type ReportBodyInput = z.input<typeof ReportBodySchema>;
// 検査を通った本文（投稿者の編集）
export type SubmittedReportBody = z.output<typeof ReportBodySchema>;

export type ReportInput = z.input<typeof ReportSchema>;
// 検査を通った新規投稿の中身（書籍を除く）。書籍は呼び出し側が別に用意し、id で紐づける
export type SubmittedReport = Omit<z.output<typeof ReportSchema>, "book">;

export const ReportUpdateSchema = z.object({
  status: z.enum(["PENDING", "FORWARDED", "LISTED", "WILL_FIX", "FIXED", "WONT_FIX", "DISMISSED", "OTHER"]).optional(),
  // ⚠️ 出版社からの回答はここでは受けない（PublisherComment テーブル＝ features/report/actions/add-publisher-comment.ts）。
  //    この欄は**運営者自身の説明**で、書き手が管理者ひとりだから列のままでよい
  statusNote: limited(REPORT_LIMITS.statusNote, "運営者の補足").nullable().optional(),
  fixedEdition: z.number().int().positive().nullable().optional(),
  fixedPrinting: z.number().int().positive().nullable().optional(),
}).superRefine((data, ctx) => {
  // OTHER（その他）は「上記で表せない事情」を意味するので、説明が無いと読者に何も伝わらない。
  // 空の OTHER を作れなくすることで、迷ったときの掃きだめになるのを防ぐ。
  if (data.status === "OTHER" && !data.statusNote?.trim()) {
    ctx.addIssue({
      code: "custom",
      path: ["statusNote"],
      message: "「その他」を選んだときは、運営者の補足欄に事情を記載してください",
    });
  }
}).transform((data) => {
  // 修正版・刷は「修正済み(FIXED)」でのみ意味を持つ欄。FIXED 以外へ変更するときは、
  // クライアントが何を送ってきても null に倒す。UI 側の入力欄制御だけに頼らず、ここで
  // 不変条件を保証する（アクション直叩きでも不整合な状態を保存させない ＝ createReportAction が
  // 「UI と同じ条件をサーバーでも強制する」のと同じ考え方）。
  // status を含まない部分更新では現在の status が不明なので、fixed* には触れない。
  if (data.status !== undefined && data.status !== "FIXED") {
    return { ...data, fixedEdition: null, fixedPrinting: null };
  }
  return data;
});

export type ReportUpdateInput = z.input<typeof ReportUpdateSchema>;
// 検査を通った管理者の更新（ステータス・運営者の補足・修正版と刷）
export type SubmittedReportUpdate = z.output<typeof ReportUpdateSchema>;

export const AddendumSchema = z.object({
  body: limited(REPORT_LIMITS.addendum, "追記").min(1, "追記を入力してください"),
});
export type AddendumInput = z.input<typeof AddendumSchema>;
