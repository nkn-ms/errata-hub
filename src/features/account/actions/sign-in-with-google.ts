"use server";

import { startOAuth } from "@/features/account/utils/auth-redirect";

// formData の next はログイン後の戻り先（検証は startOAuth の先の safeNextPath）
export async function signInWithGoogleAction(formData: FormData) {
  await startOAuth("google", formData.get("next"));
}
