"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import type { AuthState } from "@/features/account/types";
import { safeNextPath } from "@/utils/safe-next-path";
import { TERMS_VERSION } from "@/constants/legal";
import { ensureProfile } from "@/features/account/db/profiles";

const LoginSchema = z.object({
  email: z.string().email("有効なメールアドレスを入力してください"),
  password: z.string().min(1, "パスワードを入力してください"),
});

export async function loginAction(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const next = safeNextPath(formData.get("next")?.toString());

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { error: "メールアドレスまたはパスワードが正しくありません" };
  }

  // Profile が無ければ作る。ふつうは登録の確認（/auth/confirm）で作られているので何もしない。
  // ここで作るのは、確認リンクを開いたときに Profile を作れなかった人だけ
  // （3つの入口の分担は features/account/db/profiles.ts の ensureProfile）
  const result = await ensureProfile({
    id: data.user.id,
    email: data.user.email ?? "",
    termsVersion: TERMS_VERSION,
  });
  if (!result.ok) {
    // セッションだけ張られて Profile が無い状態を残さない（/auth/callback と同じ扱い）
    await supabase.auth.signOut();
    redirect(`${routes.auth.error}?reason=${result.reason}`);
  }

  redirect(result.created ? routes.accountSetupWithNext(next) : (next ?? routes.home));
}
