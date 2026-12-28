"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import { RATE_LIMITS } from "@/constants/rate-limits";
import { EMAIL_KIND } from "@/constants/audit";
import { getRequestOrigin } from "@/features/account/utils/auth-redirect";
import { checkRateLimit, clientIp, rateLimitKey, rateLimitMessage } from "@/services/rate-limit";
import { recordEmailSendFailure } from "@/services/audit";
import { isRegisteredEmail } from "@/features/account/db/profiles";
import { classifyAuthEmailError } from "@/features/account/utils/auth-email-error";
import type { AuthState } from "@/features/account/types";

const PASSWORD_MIN_LENGTH = 8;

const SignUpSchema = z.object({
  email: z.string().email("有効なメールアドレスを入力してください"),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください`),
});

const ALREADY_REGISTERED =
  "このメールアドレスはすでに登録されています。ログインするか、パスワードを忘れた場合は再設定してください。";
const SEND_FAILED = "確認メールを送信できませんでした。時間をおいてもう一度お試しください。";

/**
 * メールアドレスとパスワードでの登録。確認メールのリンク（/auth/confirm）を開くと登録が済み、
 * そこで Profile を作る（表示名は Google・GitHub の人と同じく、その後の初回の設定画面で決める）。
 * 出典: https://supabase.com/docs/guides/auth/passwords
 *
 * ⚠️ 登録済みかどうかを画面に出す（ユーザー判断・docs/design.md §7）。調べ上げを防ぐために IP ごとの回数制限を掛ける。
 * ⚠️ ログイン前に開いていたページ（?next=）へは戻さない。確認メールのリンクは種別ごとに戻り先を
 *    固定している（= app/auth/confirm/route.ts）。初回の設定画面の後はトップへ進む。
 */
export async function signUpWithEmailAction(
  _prevState: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = SignUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = formData.get("email")?.toString() ?? "";
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, email };
  }

  const limit = await checkRateLimit(
    rateLimitKey("signUpWithEmail", await clientIp()),
    RATE_LIMITS.signUpWithEmail,
  );
  if (!limit.allowed) {
    return { error: rateLimitMessage(limit.retryAfterSec), email };
  }

  if (await isRegisteredEmail(parsed.data.email)) {
    return { error: ALREADY_REGISTERED, email };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();
  // emailRedirectTo はメールのテンプレートが {{ .RedirectTo }} として読み、token_hash を付けてリンクにする
  // （テンプレートは supabase/templates/confirmation.html・本番はダッシュボードに同じものを置く）
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: `${origin}${routes.auth.confirm}` },
  });

  if (error) {
    switch (classifyAuthEmailError(error)) {
      case "weak-password":
        return { error: `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください`, email };
      case "invalid-email":
        return { error: "有効なメールアドレスを入力してください", email };
      case "already-registered":
        return { error: ALREADY_REGISTERED, email };
      case "send-failed":
        console.error("sign up failed:", error);
        await recordEmailSendFailure(EMAIL_KIND.SIGNUP, error);
        return { error: SEND_FAILED, email };
    }
  }

  redirect(routes.registerSent);
}
