// 操作（Server Action）の戻り値で、画面の useActionState が持つ形。
// ⚠️ 複数の Server Action が返すので、どれか1本の中ではなくここに置く。

// email: 入力されたアドレスを返して欄に戻す（React 19 はアクションの後にフォームを空にする）。
// 「登録されていません」「すでに登録されています」は、何を打ったかが見えないと直せないため
export type AuthState = { error?: string; email?: string } | undefined;

export type ProfileState = { error?: string; success?: boolean } | undefined;

export type UserActionState = { error?: string };
