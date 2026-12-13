import type { Report as PrismaReport, Book, Publisher, ReportImage, ReportAddendum, PublisherComment, Profile } from "@/generated/prisma/client";
import type { Report } from "@/features/report/types";
import { ANONYMOUS_DISPLAY_NAME } from "@/constants/display-name";
import { isWithdrawnEmail, WITHDRAWN_DISPLAY_NAME } from "@/utils/withdrawal";
import { formatJstDate, formatJstDateTime, shortId } from "@/utils/format";

type PrismaReportWithRelations = PrismaReport & {
  book: Book & { publisher: Publisher | null };
  images: ReportImage[];
  // 必須。mapReport の呼び出し元はすべて reportInclude 経由なので必ず入る
  // （省略可にすると `?? []` という死んだ既定値を書くことになる）
  addenda: (ReportAddendum & { images: ReportImage[] })[];
  // 同上（reportInclude 経由なので必ず入る）
  publisherComments: (PublisherComment & { publisher: Pick<Publisher, "name"> })[];
  user?: Pick<Profile, "displayName" | "email"> | null;
  _count?: { upvotes: number };
};

export function mapReport(f: PrismaReportWithRelations): Report {
  // 退会済み（メールが匿名化済み）なら投稿者欄は「退会済みユーザー」に。
  // email 自体はここで判定に使うだけでクライアントへは出さない。
  const withdrawn = isWithdrawnEmail(f.user?.email);

  return {
    id: f.id,
    userId: f.userId,
    userName: withdrawn ? WITHDRAWN_DISPLAY_NAME : f.user?.displayName ?? ANONYMOUS_DISPLAY_NAME,
    userIdShort: shortId(f.userId),
    isWithdrawn: withdrawn,
    title: f.title,
    bookTitle: f.book.title,
    bookAuthor: f.book.author ?? "",
    publisher: f.book.publisher?.name ?? "",
    isbn: f.book.isbn,
    coverImage: f.book.coverImageUrl ?? "",
    erratumUrl: f.book.erratumUrl ?? undefined,
    edition: f.edition ?? undefined,
    printing: f.printing ?? undefined,
    type: f.type,
    medium: f.medium,
    page: f.page ?? undefined,
    line: f.line ?? undefined,
    hasMultiplePages: f.hasMultiplePages,
    locationNote: f.locationNote ?? undefined,
    ebookLocation: f.ebookLocation ?? undefined,
    wrong: f.wrong ?? undefined,
    correct: f.correct ?? undefined,
    content: f.content ?? undefined,
    note: f.note ?? undefined,
    publisherComments: f.publisherComments.map((c) => ({
      id: c.id,
      publisherName: c.publisher.name,
      body: c.body,
      byAdmin: c.byAdmin,
      createdAt: formatJstDateTime(c.createdAt),
    })),
    statusNote: f.statusNote ?? undefined,
    status: f.status,
    fixedEdition: f.fixedEdition ?? undefined,
    fixedPrinting: f.fixedPrinting ?? undefined,
    createdAt: formatJstDate(f.createdAt),
    // 整形せず ISO のまま渡すのは、詳細ページが日付＋時刻で出すため（createdAtIso と同じ理由）
    editedAtIso: f.editedAt === null ? null : f.editedAt.toISOString(),
    addenda: f.addenda.map((a) => ({
      id: a.id,
      body: a.body,
      createdAt: formatJstDateTime(a.createdAt),
      images: a.images.map((image) => ({ id: image.id, imageUrl: image.imageUrl })),
    })),
    createdAtIso: f.createdAt.toISOString(),
    upvoteCount: f._count?.upvotes ?? 0,
    // 投稿本体の画像だけ（addendumId が null）。追記に添えた画像は addenda 側に入っている。
    // ⚠️ ここで絞るので、呼び出し側が生の行を触って絞り直す必要はない
    images: f.images
      .filter((image) => image.addendumId === null)
      .map((image) => ({ id: image.id, imageUrl: image.imageUrl })),
  };
}
