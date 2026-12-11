// ログイン後の戻り先（?next=）を、自分のサイトの中を指すパスに作り替える。
// next は URL に載るので誰でも書き換えられる＝そのまま redirect すると、ログイン直後に
// 別のサイトへ送られる（オープンリダイレクト）。
//
// 文字列の見た目（"/" で始まるか等）では判定しない。"//evil.example" や "/\evil.example" も
// "/" で始まるが、ブラウザは別のサイトとして解釈する。抜け道を列挙する代わりに、
// ブラウザがリンクの行き先を求めるのと同じ計算（基準 URL に対する相対解決）をして、
// 基準から出ていったかだけを見る。こうすると自分のドメイン（本番・Preview・localhost で違う）を
// 知らなくても内外を判定できる。
// 出典: WHATWG URL Standard の URL parser（https://url.spec.whatwg.org/#concept-basic-url-parser）
//
// .invalid は実在しないことが保証された TLD（RFC 2606）。判定の基準にするだけで、戻り値には現れない。
const BASE = "https://internal.invalid";

export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  // ホストを含めずに組み立て直す＝出口に別のサイトの名前が混ざる余地を作らない。ハッシュは捨てる
  return `${url.pathname}${url.search}`;
}
