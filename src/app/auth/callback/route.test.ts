/**
 * @vitest-environment node
 *
 * Route Handler は NextRequest / NextResponse を使うので、jsdom ではなく node で動かす。
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { exchangeMock, signOutMock, ensureProfileMock } = vi.hoisted(() => ({
  exchangeMock: vi.fn(),
  signOutMock: vi.fn(),
  ensureProfileMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { exchangeCodeForSession: exchangeMock, signOut: signOutMock },
  }),
}));
vi.mock("@/features/account/db/profiles", () => ({ ensureProfile: ensureProfileMock }));

import { GET } from "./route";

const ORIGIN = "http://localhost:3000";

function get(query: string) {
  return GET(new NextRequest(`${ORIGIN}/auth/callback${query}`));
}

describe("GET /auth/callback の戻り先", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeMock.mockResolvedValue({
      error: null,
      data: { user: { id: "u1", email: "a@example.com", user_metadata: {} } },
    });
    ensureProfileMock.mockResolvedValue({ ok: true });
  });

  it("next が無ければトップへ", async () => {
    const res = await get("?code=c");
    expect(res.headers.get("location")).toBe(`${ORIGIN}/`);
  });

  it("サイトの中を指す next ならそこへ（クエリも残す）", async () => {
    const res = await get(`?code=c&next=${encodeURIComponent("/submit?isbn=9784873116860")}`);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/submit?isbn=9784873116860`);
  });

  it.each(["https://evil.example/", "//evil.example", "/\\evil.example"])(
    "別のサイトを指す next（%s）は捨ててトップへ",
    async (next) => {
      const res = await get(`?code=c&next=${encodeURIComponent(next)}`);
      expect(res.headers.get("location")).toBe(`${ORIGIN}/`);
    },
  );

  it("Profile を作れなかったときは next があってもエラー画面へ", async () => {
    ensureProfileMock.mockResolvedValue({ ok: false, reason: "email_conflict" });
    const res = await get(`?code=c&next=${encodeURIComponent("/submit")}`);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/auth/error?reason=email_conflict`);
    expect(signOutMock).toHaveBeenCalled();
  });
});
