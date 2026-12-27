import type { ReportType, ReportStatus, Medium } from "@/generated/prisma/client";

export type { ReportType, ReportStatus, Medium };

/**
 * Server Action の戻り値。`{ error }` を返して画面が出す（例外を投げない）。
 * ⚠️ 複数の Server Action が返すので、どれか1本の中ではなくここに置く。
 */
export type ReportActionState = { error?: string };

/**
 * 投稿の作成の結果。画像は作成後に別途アップロードするので id を返す。
 * 作成は書籍・出版社にまたがる操作なので app にあり（app/(site)/submit/create-report.ts）、
 * それを受け取るフォーム（components/report-form.tsx）と共有するため、型はここに置く。
 */
export type CreateReportResult = { id: string; error?: undefined } | { id?: undefined; error: string };

/**
 * 出版社からの回答1件（規約 第8条）。**書いた人（authorId）は含めない** — 発言の主体は
 * 個人ではなく出版社で、担当者名を公開する約束はしていない。
 */
export type PublisherCommentView = {
  id: string;
  publisherName: string;
  body: string;
  // 運営者による代理記載。画面に明示する義務がある = 規約 第8条4項
  byAdmin: boolean;
  // 表示用に整形済み（JST・日付＋時刻）
  createdAt: string;
};

/** 投稿詳細の「経過」の1行。changedOn は表示用に整形済み（JST・日付）。 */
export type ReportStatusChangeView = { id: string; status: ReportStatus; changedOn: string };

// クライアントへ渡す表示用の Report。type / medium / status は Prisma enum 値のまま持ち、
// 日本語ラベルは constants/report-labels.ts・report-status.ts で表示直前に引く。
export type Report = {
  id: string;
  // 書籍への導線は URL が ISBN ベースなので isbn だけで足りる（Book の UUID はクライアントに出さない）
  userId: string;
  userName: string;
  userIdShort: string;
  isWithdrawn: boolean;
  title: string;
  bookTitle: string;
  bookAuthor: string;
  publisher: string;
  isbn: string;
  coverImage: string;
  // その本の公式の正誤表（無ければ undefined）。投稿詳細から辿れる一次情報
  erratumUrl?: string;
  edition?: number;
  printing?: number;
  type: ReportType;
  medium: Medium;
  page?: number;
  line?: number;
  hasMultiplePages?: boolean;
  locationNote?: string;
  ebookLocation?: string;
  wrong?: string;
  correct?: string;
  content?: string;
  note?: string;
  // 出版社からの回答（古い順）。作成後は変えられない
  publisherComments: PublisherCommentView[];
  // ステータスに添える運営者の説明。出版社の発言ではないので上とは別に表示する
  statusNote?: string;
  status: ReportStatus;
  fixedEdition?: number;
  fixedPrinting?: number;
  // 表示用に整形済みの投稿日（JST・YYYY-MM-DD）。テーブルの投稿日列・並べ替え用。
  createdAt: string;
  // 投稿者が本文を編集した時刻の ISO（未編集なら null）。管理者のステータス更新では付かない。
  // 表示側で日付だけ／日付＋時刻を選べるよう整形しないまま渡す
  editedAtIso: string | null;
  // 出版社へ連絡した後に投稿者が足した追記（古い順）。作成後は変えられない
  addenda: { id: string; body: string; createdAt: string; images: { id: string; imageUrl: string }[] }[];
  // 相対表記（「3時間前」等）を出すための生タイムスタンプ（ISO）。新着フィードのカードで使う。
  createdAtIso: string;
  upvoteCount: number;
  // 投稿本体の証拠画像。**追記に添えた画像は入らない**（それらは addenda[].images 側）。
  // 出版社が見た時点の証拠と、連絡後に足された画像を混ぜないため = schema.prisma の ReportImage.addendumId
  images: { id: string; imageUrl: string }[];
};
