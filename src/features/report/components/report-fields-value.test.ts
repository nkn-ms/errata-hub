import { describe, it, expect } from "vitest";
import { toReportFieldsValue } from "@/features/report/components/report-fields-value";

const errata = {
  type: "ERRATA" as const,
  medium: "PAPER" as const,
  page: 42,
  wrong: "わたし",
  correct: "私",
};

describe("toReportFieldsValue の概要", () => {
  it("自動で作った概要は空欄に戻す（保存のときに作り直させるため）", () => {
    expect(toReportFieldsValue({ ...errata, title: "p.42「わたし」→「私」" }).title).toBe("");
  });

  it("本人が書いた概要はそのまま入れる", () => {
    expect(toReportFieldsValue({ ...errata, title: "表記の誤り" }).title).toBe("表記の誤り");
  });

  it("正誤情報以外は、同じ形の文字列でもそのまま入れる（概要が必須のため）", () => {
    const title = "p.42「わたし」→「私」";
    expect(toReportFieldsValue({ ...errata, type: "SUGGESTION", title }).title).toBe(title);
  });
});
