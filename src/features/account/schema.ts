import { z } from "zod";
import { PROFILE_LIMITS } from "@/features/account/constants";

// 表示名の入力。初回の設定画面とアカウント設定の2つの操作で使う。
// 空欄は「未設定」＝ null として保存する（公開ページでは「匿名」と表示される）。
export const DisplayNameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(PROFILE_LIMITS.displayName, `表示名は${PROFILE_LIMITS.displayName}文字以内で入力してください`)
    .transform((v) => (v === "" ? null : v)),
});
