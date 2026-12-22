"use client";

import { useActionState } from "react";
import { requestPasswordResetAction } from "@/features/account/actions/request-password-reset";
import Link from "next/link";
import { routes } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, undefined);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">パスワードの再設定</h1>
          <p className="mt-2 text-sm text-gray-500">Errata Hub</p>
        </div>

        <form action={action} className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
          {state?.error && (
            <Notice variant="error">
              {state.error}
            </Notice>
          )}

          <p className="text-sm text-gray-600">
            登録済みのメールアドレスを入力してください。パスワード再設定用のリンクをお送りします。
          </p>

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

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "送信中..." : "再設定リンクを送信"}
          </Button>

          <p className="text-center text-sm text-gray-500">
            <Link href={routes.login} className="text-blue-600 hover:underline">
              ログインに戻る
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
