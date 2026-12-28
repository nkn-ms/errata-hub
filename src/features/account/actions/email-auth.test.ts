// メールを送る2つの操作（メールでの登録・パスワード再発行の申し込み）。
// 見るのは分岐: 回数制限 → 登録の有無 → Supabase のエラーの出し分けと、送れなかったときの記録。
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  isRegisteredEmail: vi.fn(),
  checkRateLimit: vi.fn(),
  recordEmailSendFailure: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { signUp: mocks.signUp, resetPasswordForEmail: mocks.resetPasswordForEmail },
  }),
}));
vi.mock("@/features/account/utils/auth-redirect", () => ({ getRequestOrigin: async () => "http://localhost:3000" }));
vi.mock("@/services/rate-limit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  clientIp: async () => "203.0.113.1",
  rateLimitKey: (a: string, s: string) => `${a}:${s}`,
  rateLimitMessage: () => "操作が多すぎます。",
}));
vi.mock("@/services/audit", () => ({ recordEmailSendFailure: mocks.recordEmailSendFailure }));
vi.mock("@/features/account/db/profiles", () => ({ isRegisteredEmail: mocks.isRegisteredEmail }));

import { signUpWithEmailAction } from "./sign-up-with-email";
import { requestPasswordResetAction } from "./request-password-reset";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkRateLimit.mockResolvedValue({ allowed: true, retryAfterSec: 0 });
  mocks.signUp.mockResolvedValue({ error: null });
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
});

describe("signUpWithEmailAction", () => {
  const input = { email: "new@example.com", password: "password123" };

  beforeEach(() => mocks.isRegisteredEmail.mockResolvedValue(false));

  it("未登録なら確認メールを頼み、戻り先を /auth/confirm にして送信後の画面へ", async () => {
    await expect(signUpWithEmailAction(undefined, form(input))).rejects.toThrow("NEXT_REDIRECT:/register/sent");
    expect(mocks.signUp).toHaveBeenCalledWith({
      ...input,
      options: { emailRedirectTo: "http://localhost:3000/auth/confirm" },
    });
  });

  it("登録済みなら Supabase に頼まずにそう伝え、入力したアドレスを返す", async () => {
    mocks.isRegisteredEmail.mockResolvedValue(true);

    const state = await signUpWithEmailAction(undefined, form(input));

    expect(state?.error).toContain("すでに登録されています");
    expect(state?.email).toBe("new@example.com");
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("パスワードが8文字未満なら頼まない", async () => {
    const state = await signUpWithEmailAction(undefined, form({ ...input, password: "short" }));

    expect(state?.error).toBe("パスワードは8文字以上で入力してください");
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("回数の上限を超えたら、登録の有無を確かめる前に止める（調べ上げを防ぐ）", async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSec: 60 });

    const state = await signUpWithEmailAction(undefined, form(input));

    expect(state?.error).toBe("操作が多すぎます。");
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("signUpWithEmail:203.0.113.1", expect.anything());
    expect(mocks.isRegisteredEmail).not.toHaveBeenCalled();
  });

  it("送れなかったら記録して、送れなかったと伝える", async () => {
    const error = { code: "over_email_send_rate_limit", status: 429, message: "email rate limit exceeded" };
    mocks.signUp.mockResolvedValue({ error });

    const state = await signUpWithEmailAction(undefined, form(input));

    expect(state?.error).toBe("確認メールを送信できませんでした。時間をおいてもう一度お試しください。");
    expect(mocks.recordEmailSendFailure).toHaveBeenCalledWith("signup", error);
  });

  it("入力を直せば通るエラーは記録しない", async () => {
    mocks.signUp.mockResolvedValue({ error: { code: "weak_password", message: "weak" } });

    const state = await signUpWithEmailAction(undefined, form(input));

    expect(state?.error).toBe("パスワードは8文字以上で入力してください");
    expect(mocks.recordEmailSendFailure).not.toHaveBeenCalled();
  });
});

describe("requestPasswordResetAction", () => {
  const input = { email: "user@example.com" };

  beforeEach(() => mocks.isRegisteredEmail.mockResolvedValue(true));

  it("登録済みなら再設定のメールを頼み、送信後の画面へ", async () => {
    await expect(requestPasswordResetAction(undefined, form(input))).rejects.toThrow(
      "NEXT_REDIRECT:/auth/reset-password/sent",
    );
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("user@example.com", {
      redirectTo: "http://localhost:3000/auth/confirm",
    });
  });

  it("未登録なら頼まずにそう伝え、入力したアドレスを返す", async () => {
    mocks.isRegisteredEmail.mockResolvedValue(false);

    const state = await requestPasswordResetAction(undefined, form(input));

    expect(state?.error).toBe("このメールアドレスは登録されていません。入力したアドレスをご確認ください。");
    expect(state?.email).toBe("user@example.com");
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("回数の上限を超えたら、登録の有無を確かめる前に止める", async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSec: 60 });

    const state = await requestPasswordResetAction(undefined, form(input));

    expect(state?.error).toBe("操作が多すぎます。");
    expect(mocks.isRegisteredEmail).not.toHaveBeenCalled();
  });

  it("送れなかったら記録して、送れなかったと伝える（以前は結果を見ずに成功扱いにしていた）", async () => {
    const error = { code: "unexpected_failure", status: 500, message: "Error sending recovery email" };
    mocks.resetPasswordForEmail.mockResolvedValue({ error });

    const state = await requestPasswordResetAction(undefined, form(input));

    expect(state?.error).toBe("再設定用のメールを送信できませんでした。時間をおいてもう一度お試しください。");
    expect(mocks.recordEmailSendFailure).toHaveBeenCalledWith("recovery", error);
  });
});
