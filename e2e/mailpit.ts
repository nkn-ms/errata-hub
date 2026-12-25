// ローカル Supabase が送ったメールを Mailpit（受信の確認用のサーバー）の API で読む。
// 画面は http://127.0.0.1:54324 （API は同じホストの /api/v1）
const MAILPIT = "http://127.0.0.1:54324/api/v1";

type MessageSummary = { ID: string; Subject: string };

/**
 * 宛先と件名で最新の1通を待って、本文の中の /auth/confirm のリンクを返す。
 * 送信は非同期なので、届くまで少し待つ（既定 10 秒）。
 */
export async function waitForConfirmLink(
  to: string,
  subject: string,
  timeoutMs = 10_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: MessageSummary[] };
    const hit = messages.find((m) => m.Subject === subject);
    if (hit) {
      const message = (await (await fetch(`${MAILPIT}/message/${hit.ID}`)).json()) as { HTML: string };
      const href = message.HTML.match(/href="([^"]*\/auth\/confirm\?[^"]*)"/)?.[1];
      if (!href) throw new Error(`メールにリンクがありません: ${subject}`);
      return href.replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`メールが届きません: to=${to} subject=${subject}`);
}
