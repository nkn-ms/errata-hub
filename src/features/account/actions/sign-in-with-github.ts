"use server";

import { startOAuth } from "@/services/auth";

// formData の next はログイン後の戻り先（検証は startOAuth の先の safeNextPath）
export async function signInWithGitHubAction(formData: FormData) {
  await startOAuth("github", formData.get("next"));
}
