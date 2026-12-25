/**
 * メールを送る認証の操作（signUp・resetPasswordForEmail）が返したエラーを、画面の出し分けに使う形に分ける。
 *
 * ⭐ 分け方の軸は「利用者が入力を直せば通るか」。直せば通るもの（パスワードが短い・アドレスの形が違う・
 *    すでに登録済み）は文言で知らせ、それ以外はすべて「送れなかった」として運営者に知らせる
 *    （= services/audit.ts の recordEmailSendFailure）。送信枠の使い切り・SMTP の障害・設定の誤りは、
 *    どれも利用者には直せず、運営者が気づかない限り続くため。
 * ⚠️ 知らないコードは「送れなかった」に倒す。黙って成功扱いにすると、送れていないのに誰も気づかない。
 *
 * コードの一覧: https://supabase.com/docs/guides/auth/debugging/error-codes
 */
export type AuthEmailErrorKind = "weak-password" | "invalid-email" | "already-registered" | "send-failed";

const INPUT_ERRORS: Record<string, AuthEmailErrorKind | undefined> = {
  weak_password: "weak-password",
  email_address_invalid: "invalid-email",
  validation_failed: "invalid-email",
  // 登録前に Profile で確かめているので、来るのは同時に2回押したときなど
  user_already_exists: "already-registered",
  email_exists: "already-registered",
};

export function classifyAuthEmailError(error: { code?: string }): AuthEmailErrorKind {
  return (error.code && INPUT_ERRORS[error.code]) || "send-failed";
}
