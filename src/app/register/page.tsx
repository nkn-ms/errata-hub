import Link from "next/link";
import { routes } from "@/constants/routes";
import {
  GitHubSignInButton,
  GoogleSignInButton,
} from "@/features/account/components/oauth-sign-in-buttons";
import { LegalConsentNote } from "@/components/layout/legal";
import { RegisterForm } from "./register-form";

// 会員登録は、メールアドレスとパスワード、または GitHub / Google のアカウントで受け付ける
// （GitHub / Google は初回のログインが登録を兼ねる）。
type Props = {
  searchParams: Promise<{ next?: string }>;
};

export default async function RegisterPage({ searchParams }: Props) {
  const { next = null } = await searchParams;
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">会員登録</h1>
          <p className="mt-2 text-sm text-gray-500">Errata Hub</p>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
          {/* 表示名は投稿者名として公開される。どの登録方法でも空（＝「匿名」）で始まり、
              登録の直後の画面で決める（= app/(site)/account/setup）。押す前に知らせる */}
          <p className="text-xs text-gray-500">
            表示名（投稿者名として公開されます）は、登録の後に決められます。決めなかった場合は「匿名」と表示されます。
          </p>

          <RegisterForm />

          <div className="flex items-center gap-3">
            <div className="flex-1 border-t border-gray-200" />
            <span className="text-xs text-gray-400">または</span>
            <div className="flex-1 border-t border-gray-200" />
          </div>

          <div className="space-y-2">
            <GitHubSignInButton next={next} />
            <GoogleSignInButton next={next} />
          </div>

          <LegalConsentNote action="登録" />

          <p className="text-center text-sm text-gray-500">
            すでにアカウントをお持ちの方は
            <Link href={routes.loginWithNext(next)} className="text-blue-600 hover:underline ml-1">
              ログイン
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
