/**
 * 認証コールバックルート
 *
 * PKCE (RFC 7636: https://www.rfc-editor.org/rfc/rfc7636) に基づく認可コードフロー
 * exchangeCodeForSession() で code をセッションに交換する
 * code は1回限り有効・5分で失効
 * 参考: https://supabase.com/docs/guides/auth/sessions/pkce-flow
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TERMS_VERSION } from "@/constants/legal";
import { toDisplayName } from "@/features/account/utils/display-name";
import { ensureProfile } from "@/features/account/db/profiles";
import { safeNextPath } from "@/utils/safe-next-path";
import { routes } from "@/constants/routes";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(new URL("/auth/error", origin));
  }

  const supabase = await createClient();
  const { error, data } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/auth/error", origin));
  }

  const email = data.user.email ?? "";
  // display_name は、メールでの登録をいったん閉じる前（2026-09 まで）の登録フォームで本人が入力した値。
  // ⚠️ OAuth の氏名（full_name）やアカウント名（user_name）は使わない。Google の氏名はほぼ実名で、
  //    本人が公開を選んでいない名前が投稿者名として出てしまう。OAuth の人は空（＝「匿名」）で作り、
  //    下の初回の設定画面で本人に決めてもらう。
  const displayName = toDisplayName(data.user.user_metadata?.display_name);

  // Profile が無ければ作る（理由と失敗時の扱いは features/account/db/profiles.ts の ensureProfile）。
  const result = await ensureProfile({
    id: data.user.id,
    email,
    displayName,
    termsVersion: TERMS_VERSION,
  });
  if (!result.ok) {
    // ここで 500 にすると、直前の exchangeCodeForSession でセッションだけは張られているので
    // 「ログインできるが Profile が無い」壊れた状態が残る。Profile を作る経路はこの callback だけ
    // （パスワードログインは通らない）＝以後のログインでも自然回復しないため、セッションを畳んで
    // エラーページに落とし、運営の手作業（旧 Profile の整理）に委ねる。
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL(`/auth/error?reason=${result.reason}`, origin));
  }

  // ログイン前に開こうとしていたページへ戻す。next は URL に載っているので、ここで改めて確かめる
  const next = safeNextPath(searchParams.get("next"));
  // 初めての人は、戻る前に表示名を決める画面を1枚挟む（空欄のままでも進める）
  const destination = result.created ? routes.accountSetupWithNext(next) : (next ?? routes.home);
  return NextResponse.redirect(new URL(destination, origin));
}
