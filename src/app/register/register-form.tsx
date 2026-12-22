"use client";

import { useActionState } from "react";
import { signUpWithEmailAction } from "@/features/account/actions/sign-up-with-email";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

// メールアドレスでの登録の欄。ソーシャルログインのボタンも <form> なので、
// ネストを避けるためこのフォームだけを切り出している（カードは page.tsx の div）
export function RegisterForm() {
  const [state, action, pending] = useActionState(signUpWithEmailAction, undefined);

  return (
    <form action={action} className="space-y-4">
      {state?.error && <Notice variant="error">{state.error}</Notice>}

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
          メールアドレス
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state?.email}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
          パスワード
          <span className="text-gray-500 font-normal ml-1">（8文字以上）</span>
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "登録中..." : "メールアドレスで登録"}
      </Button>
    </form>
  );
}
