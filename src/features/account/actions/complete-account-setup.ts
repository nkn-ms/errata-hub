"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import { DisplayNameSchema } from "@/features/account/schema";
import { updateDisplayName } from "@/features/account/db/profiles";
import type { ProfileState } from "@/features/account/types";
import { safeNextPath } from "@/utils/safe-next-path";

/**
 * 初回の設定画面（/account/setup）の「はじめる」。表示名を保存して、ログイン前に開こうとしていたページへ進む。
 * 空欄なら未設定（「匿名」）のまま進む。
 */
export async function completeAccountSetupAction(
  _prevState: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const next = safeNextPath(formData.get("next")?.toString());
  const parsed = DisplayNameSchema.safeParse({
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(routes.loginWithNext(next));
  }

  try {
    await updateDisplayName(user.id, parsed.data.displayName);
  } catch (error) {
    console.error(error);
    return { error: "表示名の保存に失敗しました" };
  }

  redirect(next ?? routes.home);
}
