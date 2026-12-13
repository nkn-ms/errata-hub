import { SubmitForm } from "./submit-form";
import { createClient } from "@/lib/supabase/server";
import { ANONYMOUS_DISPLAY_NAME } from "@/constants/display-name";
import { findAccountSettings } from "@/features/account/db/profiles";
import { findBookByIsbn } from "@/features/book/db/books";
import { toCanonicalIsbn } from "@/utils/isbn";
import { FORM_COLUMN } from "@/constants/layout";

type Props = {
  searchParams: Promise<{ isbn?: string | string[] }>;
};

export default async function SubmitPage({ searchParams }: Props) {
  const { isbn } = await searchParams;

  // 書籍ページの「この本に投稿する」から来たときは、その本を確定済みとしてフォームに渡し、
  // 書籍検索をやり直させない。不正・未登録の ISBN でも 404 にはせず通常の投稿フォームに
  // フォールバックする（対象の本が分からないだけで、投稿自体はできるため）。
  const canonicalIsbn = typeof isbn === "string" ? toCanonicalIsbn(isbn) : null;
  const preselected = canonicalIsbn ? await findBookByIsbn(canonicalIsbn) : null;

  // 確認画面に出す投稿者名。未ログインは proxy がログイン画面へ送るので、ここには来ない
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const profile = user ? await findAccountSettings(user.id) : null;

  return (
    <div className={FORM_COLUMN}>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">投稿する</h1>
        <p className="mt-1 text-sm text-gray-500">
          書籍の正誤情報・改善提案を投稿してください。
        </p>
      </div>
      <SubmitForm
        initialBook={
          preselected
            ? {
                // googleBooksId は外部検索結果を区別するためだけの値で、保存もされない。
                // DB 由来の本には存在しないので空でよい。
                googleBooksId: "",
                title: preselected.title,
                author: preselected.author,
                publisher: preselected.publisher,
                isbn: preselected.isbn,
                coverImageUrl: preselected.coverImageUrl,
              }
            : null
        }
        // 登録済みの正誤表はサーバー側で分かるので、クライアントから引き直さない
        initialErratumUrl={preselected?.erratumUrl ?? null}
        authorName={profile?.displayName ?? ANONYMOUS_DISPLAY_NAME}
      />
    </div>
  );
}
