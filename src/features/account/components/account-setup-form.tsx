"use client";

import { useActionState } from "react";
import { completeAccountSetupAction } from "@/features/account/actions/complete-account-setup";
import { PROFILE_LIMITS } from "@/features/account/constants";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

// 初回の設定画面のフォーム。ボタンを1つにしているのは、空欄で進むことを「飛ばす」操作に
// 見せないため（空欄＝「匿名」は正当な選択）。
// 入力欄に OAuth の氏名を入れておかないのも同じ理由（そのまま押されると実名で公開される）。
export function AccountSetupForm({
  currentDisplayName,
  next,
}: {
  currentDisplayName: string | null;
  next: string | null;
}) {
  const [state, action, pending] = useActionState(completeAccountSetupAction, undefined);

  return (
    <form action={action} className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
      {state?.error && <Notice variant="error">{state.error}</Notice>}

      <p className="text-sm text-gray-700">投稿や追記に、投稿者名として表示される名前です。</p>

      <div>
        <label htmlFor="displayName" className="block text-sm text-gray-700 mb-1">
          表示名（任意）
        </label>
        <input
          id="displayName"
          name="displayName"
          type="text"
          maxLength={PROFILE_LIMITS.displayName}
          defaultValue={currentDisplayName ?? ""}
          aria-describedby="displayName-help"
          className="w-full text-base border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <p id="displayName-help" className="mt-1 text-xs text-gray-500">
          空欄のままにすると「匿名」と表示されます。あとからアカウント設定でいつでも変えられます（それまでの投稿にも反映されます）。
        </p>
      </div>

      {next && <input type="hidden" name="next" value={next} />}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "保存中..." : "はじめる"}
      </Button>
    </form>
  );
}
