import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";
import { findAccountSettings } from "@/features/account/db/profiles";
import { AccountSetupForm } from "@/features/account/components/account-setup-form";

// 初めてログインした人に表示名を決めてもらう画面（auth/callback が Profile を作ったときだけ案内する）。
// 戻り先（?next=）はサーバーで読んでフォームへ渡し、確かめるのは受け取るアクション側（login と同じ）。
type Props = {
  searchParams: Promise<{ next?: string }>;
};

export default async function AccountSetupPage({ searchParams }: Props) {
  const { next } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // ログインしていなければ、ログインして元の行き先へ（既存の人には初回の設定は要らない）
  if (!user) {
    redirect(routes.loginWithNext(next ?? null));
  }

  const profile = await findAccountSettings(user.id);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">表示名を決める</h1>
          <p className="mt-2 text-sm text-gray-500">Errata Hub</p>
        </div>
        <AccountSetupForm currentDisplayName={profile?.displayName ?? null} next={next ?? null} />
      </div>
    </div>
  );
}
