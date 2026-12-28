import "server-only";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { safeNextPath } from "@/utils/safe-next-path";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/constants/routes";

// 複数の操作が使うので actions/ には置かない（"use server" のファイルから export すると、ブラウザから呼べる口になる）。

// OAuth / パスワード再発行の戻り先を、環境を跨がずリクエスト元に合わせるための origin。
// これを明示しないと Supabase の Site URL にフォールバックし、環境跨ぎの誤リダイレクト
// （本番なのに localhost へ等）や callback を経由せず未ログインになる不具合が起きる。
// origin ヘッダが無い場合は x-forwarded-proto/host（無ければ host）から組み立てる。
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  return (
    h.get("origin") ??
    `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`
  );
}

/**
 * ソーシャルログイン（OAuth 開始）。
 *
 * signInWithOAuth はサーバーでは自動リダイレクトせず認可 URL を返すだけなので、
 * redirect() でプロバイダへ送る。PKCE の code verifier は @supabase/ssr が
 * Cookie に保存し、戻ってきた /auth/callback の exchangeCodeForSession が消費する。
 * 参考: https://supabase.com/docs/guides/auth/social-login/auth-github
 *
 * プロバイダごとの違い（GitHub は OAuth 2.0・Google は OpenID Connect）は Supabase の中で
 * 吸収されるので、アプリ側は provider の文字列が変わるだけになる。
 */
export async function startOAuth(provider: "github" | "google", next: FormDataEntryValue | null = null) {
  const origin = await getRequestOrigin();
  // 戻り先は callback まで持ち回る（プロバイダのサイトを一度出るので、URL に載せておくしかない）。
  // ここで確かめ、受け取る callback でももう一度確かめる（callback の URL も書き換えられるため）
  const safeNext = safeNextPath(typeof next === "string" ? next : null);
  const callbackUrl = safeNext
    ? `${origin}${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`
    : `${origin}${routes.auth.callback}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: callbackUrl },
  });

  if (error || !data.url) {
    redirect(routes.auth.error);
  }
  redirect(data.url);
}
