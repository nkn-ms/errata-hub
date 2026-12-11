import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next-path";

describe("safeNextPath", () => {
  it.each([
    ["/submit?isbn=9784873116860", "/submit?isbn=9784873116860"],
    ["/reports/abc", "/reports/abc"],
    ["/", "/"],
    // ハッシュは戻り先に要らないので落とす
    ["/reports/abc#comments", "/reports/abc"],
    // 正規化された形で返る（.. は解決される）
    ["/a/../account", "/account"],
  ])("自分のサイトの中を指す %s は %s として通す", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.example/fake-login",
    "http://evil.example",
    // "/" で始まるが、ブラウザは別のサイトとして解釈する
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    // スキームだけ違うもの
    "javascript:alert(1)",
    "data:text/html,hi",
    // 前後の空白やタブが入っていても、ブラウザと同じく取り除いてから判定される
    " //evil.example",
    "/\t/evil.example",
  ])("別のサイトを指す %s は捨てる", (input) => {
    expect(safeNextPath(input)).toBeNull();
  });

  it.each([null, undefined, ""])("空（%s）は null", (input) => {
    expect(safeNextPath(input)).toBeNull();
  });
});
