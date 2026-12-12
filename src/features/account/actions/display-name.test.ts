import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUserMock, updateDisplayNameMock, redirectMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  updateDisplayNameMock: vi.fn(),
  // 本物の redirect は例外で処理を打ち切るので、テストでも投げて先へ進ませない
  redirectMock: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}));
vi.mock("@/features/account/db/profiles", () => ({ updateDisplayName: updateDisplayNameMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

import { updateDisplayNameAction } from "./update-display-name";
import { completeAccountSetupAction } from "./complete-account-setup";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  getUserMock.mockResolvedValue({ data: { user: { id: "u1" } } });
  updateDisplayNameMock.mockResolvedValue(undefined);
});

describe("updateDisplayNameAction（アカウント設定）", () => {
  it("前後の空白を落として保存する", async () => {
    const result = await updateDisplayNameAction(undefined, form({ displayName: "  たろう  " }));
    expect(updateDisplayNameMock).toHaveBeenCalledWith("u1", "たろう");
    expect(result).toEqual({ success: true });
  });

  it("空欄（空白だけを含む）は未設定＝null に戻す（公開ページでは「匿名」）", async () => {
    const result = await updateDisplayNameAction(undefined, form({ displayName: "   " }));
    expect(updateDisplayNameMock).toHaveBeenCalledWith("u1", null);
    expect(result).toEqual({ success: true });
  });

  it("上限を超えたら保存しない", async () => {
    const result = await updateDisplayNameAction(undefined, form({ displayName: "あ".repeat(51) }));
    expect(updateDisplayNameMock).not.toHaveBeenCalled();
    expect(result?.error).toMatch(/50文字以内/);
  });
});

describe("completeAccountSetupAction（初回の設定画面）", () => {
  it("保存して next へ進む", async () => {
    await expect(
      completeAccountSetupAction(undefined, form({ displayName: "たろう", next: "/submit?isbn=9784873116860" })),
    ).rejects.toThrow("REDIRECT:/submit?isbn=9784873116860");
    expect(updateDisplayNameMock).toHaveBeenCalledWith("u1", "たろう");
  });

  it("空欄なら null のまま進む", async () => {
    await expect(completeAccountSetupAction(undefined, form({ displayName: "" }))).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(updateDisplayNameMock).toHaveBeenCalledWith("u1", null);
  });

  it("別のサイトを指す next は捨ててトップへ", async () => {
    await expect(
      completeAccountSetupAction(undefined, form({ displayName: "", next: "//evil.example" })),
    ).rejects.toThrow("REDIRECT:/");
    expect(redirectMock).toHaveBeenCalledWith("/");
  });

  it("保存に失敗したら進まずにエラーを返す", async () => {
    updateDisplayNameMock.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await completeAccountSetupAction(undefined, form({ displayName: "たろう", next: "/submit" }));
    expect(result).toEqual({ error: "表示名の保存に失敗しました" });
    expect(redirectMock).not.toHaveBeenCalled();
  });
});
