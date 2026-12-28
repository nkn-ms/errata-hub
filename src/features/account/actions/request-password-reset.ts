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

const ResetRequestSchema = z.object({
  email: z.string().email("有効なメールアドレスを入力してください"),
});

/**
 * パスワード再発行メールの送信。
 * フロー全体（resetPasswordForEmail → メール → /auth/confirm → パスワード更新）は公式の形。
 * 参考: https://supabase.com/docs/guides/auth/passwords
 *
 * ⚠️ 登録されていないアドレスなら、そう画面に出す（打ち間違いに気づけるように・ユーザー判断＝docs/design.md §7）。
 *    Supabase は登録の有無を返さないので、送る前に Profile で確かめる。調べ上げを防ぐために IP ごとの回数制限を掛ける。
 *    Google・GitHub で登録した人も「登録あり」で、再設定のメールからパスワードを足せる（docs/learnings.md）。
 */
export async function requestPasswordResetAction(
  _prevState: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = ResetRequestSchema.safeParse({
    email: formData.get("email"),
  });

  const email = formData.get("email")?.toString() ?? "";
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, email };
  }

  const limit = await checkRateLimit(
    rateLimitKey("requestPasswordReset", await clientIp()),
    RATE_LIMITS.requestPasswordReset,
  );
  if (!limit.allowed) {
    return { error: rateLimitMessage(limit.retryAfterSec), email };
  }

  if (!(await isRegisteredEmail(parsed.data.email))) {
    return { error: "このメールアドレスは登録されていません。入力したアドレスをご確認ください。", email };
  }

  const origin = await getRequestOrigin();

  const supabase = await createClient();
  // redirectTo はメールのテンプレートが {{ .RedirectTo }} として読み、token_hash を付けてリンクにする
  // （テンプレートは supabase/templates/recovery.html・本番はダッシュボードに同じものを置く）。
  // 申し込んだ環境（本番・Preview・ローカル）の /auth/confirm に戻すため、SiteURL でなくこちらを使う。
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}${routes.auth.confirm}`,
  });

  if (error) {
    // 登録の有無は上で確かめてあるので、ここで返るのはアドレスの形の誤りか、送れなかったか
    if (classifyAuthEmailError(error) === "invalid-email") {
      return { error: "有効なメールアドレスを入力してください", email };
    }
    console.error("password reset request failed:", error);
    await recordEmailSendFailure(EMAIL_KIND.RECOVERY, error);
    return { error: "再設定用のメールを送信できませんでした。時間をおいてもう一度お試しください。", email };
  }

  redirect(routes.auth.resetPasswordSent);
}
