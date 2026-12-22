/**
 * @vitest-environment node
 *
 * Route Handler は NextRequest / NextResponse を使うので、jsdom ではなく node で動かす。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { verifyOtpMock, signOutMock, ensureProfileMock } = vi.hoisted(() => ({
  verifyOtpMock: vi.fn(),
  signOutMock: vi.fn(),
  ensureProfileMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { verifyOtp: verifyOtpMock, signOut: signOutMock } }),
}));
vi.mock("@/features/account/db/profiles", () => ({ ensureProfile: ensureProfileMock }));

import { GET } from "./route";

const ORIGIN = "http://localhost:3000";
const USER = { id: "u1", email: "a@example.com" };

function get(query: string) {
  return GET(new NextRequest(`${ORIGIN}/auth/confirm${query}`));
}

describe("GET /auth/confirm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtpMock.mockResolvedValue({ data: { user: USER }, error: null });
    ensureProfileMock.mockResolvedValue({ ok: true, created: true });
  });

  describe("パスワード再発行", () => {
    it("リンクを確かめられたらパスワード更新画面へ送る（Profile には触らない）", async () => {
      const res = await get("?token_hash=abc&type=recovery");

      expect(verifyOtpMock).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
      expect(ensureProfileMock).not.toHaveBeenCalled();
      expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/update-password`);
    });

    it("?next= で戻り先を変えられない", async () => {
      const res = await get("?token_hash=abc&type=recovery&next=https://evil.example/");

      expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/update-password`);
    });
  });

  describe("メールでの登録の確認", () => {
    it("確かめられたら Profile を表示名なし（＝匿名）で作り、初回の設定画面へ送る", async () => {
      const res = await get("?token_hash=abc&type=email");

      expect(verifyOtpMock).toHaveBeenCalledWith({ type: "email", token_hash: "abc" });
      expect(ensureProfileMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: "u1", email: "a@example.com", displayName: null }),
      );
      expect(res.headers.get("location")).toBe(`${ORIGIN}/account/setup`);
    });

    it("Profile がもうあればトップへ", async () => {
      ensureProfileMock.mockResolvedValue({ ok: true, created: false });

      const res = await get("?token_hash=abc&type=email");

      expect(res.headers.get("location")).toBe(`${ORIGIN}/`);
    });

    it("Profile を作れなければセッションを畳んでエラー画面へ（理由を渡す）", async () => {
      ensureProfileMock.mockResolvedValue({ ok: false, reason: "email-conflict" });

      const res = await get("?token_hash=abc&type=email");

      expect(signOutMock).toHaveBeenCalled();
      expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error?reason=email-conflict`);
    });
  });

  it("確かめられなければ（期限切れ・使用済み）エラー画面へ送る", async () => {
    verifyOtpMock.mockResolvedValue({ data: { user: null }, error: new Error("expired") });

    const res = await get("?token_hash=abc&type=email");

    expect(ensureProfileMock).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });

  it("token_hash が無ければ Supabase に問い合わせずにエラー画面へ送る", async () => {
    const res = await get("?type=recovery");

    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });

  it("送っていない種別（magiclink など）は受け付けない", async () => {
    const res = await get("?token_hash=abc&type=magiclink");

    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });
});
