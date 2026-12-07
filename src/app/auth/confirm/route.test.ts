/**
 * @vitest-environment node
 *
 * Route Handler は NextRequest / NextResponse を使うので、jsdom ではなく node で動かす。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { verifyOtpMock } = vi.hoisted(() => ({ verifyOtpMock: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { verifyOtp: verifyOtpMock } }),
}));

import { GET } from "./route";

const ORIGIN = "http://localhost:3000";

function get(query: string) {
  return GET(new NextRequest(`${ORIGIN}/auth/confirm${query}`));
}

describe("GET /auth/confirm", () => {
  beforeEach(() => {
    verifyOtpMock.mockReset();
  });

  it("再発行のリンクを確かめられたらパスワード更新画面へ送る", async () => {
    verifyOtpMock.mockResolvedValue({ error: null });

    const res = await get("?token_hash=abc&type=recovery");

    expect(verifyOtpMock).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/update-password`);
  });

  it("確かめられなければ（期限切れ・使用済み）エラー画面へ送る", async () => {
    verifyOtpMock.mockResolvedValue({ error: new Error("expired") });

    const res = await get("?token_hash=abc&type=recovery");

    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });

  it("token_hash が無ければ Supabase に問い合わせずにエラー画面へ送る", async () => {
    const res = await get("?type=recovery");

    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });

  it("再発行以外の種別は受け付けない", async () => {
    const res = await get("?token_hash=abc&type=email");

    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error`);
  });

  it("?next= で戻り先を変えられない", async () => {
    verifyOtpMock.mockResolvedValue({ error: null });

    const res = await get("?token_hash=abc&type=recovery&next=https://evil.example/");

    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/update-password`);
  });
});
