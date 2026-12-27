import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { ANONYMOUS_DISPLAY_NAME } from "@/constants/display-name";

// ヘッダー（HeaderNav）に渡す現在ユーザー情報をまとめる。表示名の正は Profile.displayName で、
// user_metadata は参照しない（OAuth ログインでは display_name が入らないため）。表示名が無い
// ときは公開ページと同じ「匿名」を出す（メールを出すと画面共有やスクショに写り込む）。同じ導出を複数ページ（トップ・/reports）で使うのでここに集約する。
export async function getHeaderUser(): Promise<{
  userName: string | null;
  isAdmin: boolean;
  hasPublisherAccess: boolean;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { userName: null, isAdmin: false, hasPublisherAccess: false };

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    // 出版社の権限は有無だけ分かればよいので1件で足りる
    select: { displayName: true, role: true, publisherAccess: { select: { id: true }, take: 1 } },
  });
  return {
    userName: profile?.displayName || ANONYMOUS_DISPLAY_NAME,
    isAdmin: profile?.role === "ADMIN",
    hasPublisherAccess: (profile?.publisherAccess.length ?? 0) > 0,
  };
}
