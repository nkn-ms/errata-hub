/**
 * メールのリンクの確認ルート（いまはパスワード再発行だけ）
 *
 * メールのテンプレートが token_hash をリンクに載せ、ここで verifyOtp() によってセッションに替える。
 * 出典: https://supabase.com/docs/guides/auth/passwords （Server-Side Auth の「token hash」の形）
 *
 * ⭐ PKCE の code 交換（/auth/callback）を使わないのは、code の交換には再発行を申し込んだブラウザの
 *    Cookie にある code verifier が要るため。PC で申し込んでスマホでメールを開くと失敗する。
 *    token_hash はリンクだけで確かめられるので、どの端末で開いても通る。
 *    OAuth（Google・GitHub）はその場で往復するのでこの問題が無く、/auth/callback のまま。
 *
 * 戻り先は ?next= で受け取らず、種別ごとに固定する（受け取らなければオープンリダイレクトの検査も要らない）。
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  // メールで送っているのは再発行だけ（メールでの新規登録は閉じている）。それ以外の種別は受け付けない
  if (!tokenHash || type !== "recovery") {
    return NextResponse.redirect(new URL(routes.auth.error, origin));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });

  if (error) {
    return NextResponse.redirect(new URL(routes.auth.error, origin));
  }

  return NextResponse.redirect(new URL(routes.auth.updatePassword, origin));
}
