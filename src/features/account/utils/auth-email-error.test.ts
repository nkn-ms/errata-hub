import { describe, it, expect } from "vitest";
import { classifyAuthEmailError } from "./auth-email-error";

describe("classifyAuthEmailError", () => {
  it("入力を直せば通るものは、それぞれの種類に分ける", () => {
    expect(classifyAuthEmailError({ code: "weak_password" })).toBe("weak-password");
    expect(classifyAuthEmailError({ code: "email_address_invalid" })).toBe("invalid-email");
    expect(classifyAuthEmailError({ code: "user_already_exists" })).toBe("already-registered");
    expect(classifyAuthEmailError({ code: "email_exists" })).toBe("already-registered");
  });

  it("送信枠の使い切りは「送れなかった」に入れる（利用者には直せない）", () => {
    expect(classifyAuthEmailError({ code: "over_email_send_rate_limit" })).toBe("send-failed");
  });

  it("知らないコード・コードが無いものも「送れなかった」に倒す（黙って成功扱いにしない）", () => {
    expect(classifyAuthEmailError({ code: "unexpected_failure" })).toBe("send-failed");
    expect(classifyAuthEmailError({})).toBe("send-failed");
  });
});
