/**
 * メールのリンクの確認ルート（パスワード再発行と、メールでの登録の確認）
 *
 * メールのテンプレートが token_hash をリンクに載せ、ここで verifyOtp() によってセッションに替える。
 * 出典: https://supabase.com/docs/guides/auth/passwords （Server-Side Auth の「token hash」の形）
 *
 * ⭐ PKCE の code 交換（/auth/callback）を使わないのは、code の交換には申し込んだブラウザの
 *    Cookie にある code verifier が要るため。PC で申し込んでスマホでメールを開くと失敗する。
 *    token_hash はリンクだけで確かめられるので、どの端末で開いても通る。
 *    OAuth（Google・GitHub）はその場で往復するのでこの問題が無く、/auth/callback のまま。
 *
 * 戻り先は ?next= で受け取らず、種別ごとに固定する（受け取らなければオープンリダイレクトの検査も要らない）。
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TERMS_VERSION } from "@/constants/legal";
import { ensureProfile } from "@/features/account/db/profiles";
import { routes } from "@/constants/routes";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const errorUrl = new URL(routes.auth.error, origin);

  // 送っているメールは再発行（recovery）と登録の確認（email）の2種類だけ。それ以外の種別は受け付けない
  if (!tokenHash || (type !== "recovery" && type !== "email")) {
    return NextResponse.redirect(errorUrl);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });

  if (error) {
    return NextResponse.redirect(errorUrl);
  }

  if (type === "recovery") {
    return NextResponse.redirect(new URL(routes.auth.updatePassword, origin));
  }

  // 登録の確認。ここで初めて Profile を作る（OAuth の /auth/callback と同じ扱い・理由もあちらのコメント）。
  // 表示名は空（＝「匿名」）で作り、初回の設定画面で本人に決めてもらう
  const user = data.user;
  if (!user) {
    return NextResponse.redirect(errorUrl);
  }
  const result = await ensureProfile({
    id: user.id,
    email: user.email ?? "",
    displayName: null,
    termsVersion: TERMS_VERSION,
  });
  if (!result.ok) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL(`${routes.auth.error}?reason=${result.reason}`, origin));
  }

  // Profile がもうある（何かの理由で先に作られていた）ならトップへ。同じリンクを2回開くと上の verifyOtp で落ちる
  const destination = result.created ? routes.accountSetupWithNext(null) : routes.home;
  return NextResponse.redirect(new URL(destination, origin));
}
