"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import type { AuthState } from "@/features/account/types";
import { safeNextPath } from "@/utils/safe-next-path";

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
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { error: "メールアドレスまたはパスワードが正しくありません" };
  }

  redirect(next ?? routes.home);
}

// ⚠️ メールアドレスでの新規登録（signUp）の操作は置いていない＝閉じている。
//    閉じた理由と、開け直すときに一緒に直すものは docs/design.md §7「メールでの新規登録は閉じている」。
