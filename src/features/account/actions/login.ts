"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import type { AuthState } from "@/features/account/types";
import { safeNextPath } from "@/utils/safe-next-path";
import { TERMS_VERSION } from "@/constants/legal";
import { toDisplayName } from "@/features/account/utils/display-name";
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

  // Profile はふつう登録の確認（/auth/confirm）か OAuth（/auth/callback）で作られている。
  // ここでも確かめるのは、何かの理由で作られなかった人を、次のログインで直すため
  // （無いままだと投稿もアカウント設定もできない）。あれば何もしない。
  // display_name は、メールでの登録をいったん閉じる前（2026-09）に本人が入力した値
  const result = await ensureProfile({
    id: data.user.id,
    email: data.user.email ?? "",
    displayName: toDisplayName(data.user.user_metadata?.display_name),
    termsVersion: TERMS_VERSION,
  });
  if (!result.ok) {
    // セッションだけ張られて Profile が無い状態を残さない（/auth/callback と同じ扱い）
    await supabase.auth.signOut();
    redirect(`${routes.auth.error}?reason=${result.reason}`);
  }

  redirect(result.created ? routes.accountSetupWithNext(next) : (next ?? routes.home));
}
