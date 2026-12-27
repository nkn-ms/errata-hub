import { describe, it, expect } from "vitest";
import { buildAutoSummary, formatLocation } from "@/features/report/utils/auto-summary";
import { REPORT_LIMITS } from "@/features/report/constants/report-limits";

const paper = { medium: "PAPER" as const, page: 58 };

describe("buildAutoSummary", () => {
  it("短ければ位置と誤・正をそのまま入れる", () => {
    expect(buildAutoSummary({ ...paper, wrong: "わたし", correct: "私" })).toBe("p.58「わたし」→「私」");
  });

  it("行番号・複数ページ・電子書籍の位置は一覧の「位置」の列と同じ書き方", () => {
    expect(buildAutoSummary({ ...paper, line: 3, hasMultiplePages: true, wrong: "a", correct: "b" })).toBe(
      "p.58 l.3 他「a」→「b」",
    );
    expect(
      buildAutoSummary({ medium: "EBOOK", ebookLocation: "位置No.500（43%付近）", wrong: "わたし", correct: "私" }),
    ).toBe("電子書籍 位置No.500（43%付近）「わたし」→「私」");
    expect(buildAutoSummary({ medium: "OTHER", wrong: "a", correct: "b" })).toBe("「a」→「b」");
  });

  it("長いときは最初に食い違う所の8文字手前から20文字ずつ切り出す（後半だけ違っても見分けられる）", () => {
    const wrong = "そしてやがてはその負荷に耐えきれなくなり、サーバーは応答を返さなくなる";
    const correct = "そしてやがてはその負荷に耐えきれなくなり、サーバーは応答を返せなくなる";
    expect(buildAutoSummary({ ...paper, page: 183, line: 12, wrong, correct })).toBe(
      "p.183 l.12「…ーバーは応答を返さなくなる」→「…ーバーは応答を返せなくなる」",
    );
  });

  it("食い違いが文の頭にあれば頭から切り出す", () => {
    const wrong = "何が絶対に正しい決めることはできないので、状況に応じて判断する";
    const correct = "何が絶対に正しいかを決めることはできないので、状況に応じて判断する";
    expect(buildAutoSummary({ ...paper, page: 141, wrong, correct })).toBe(
      "p.141「何が絶対に正しい決めることはできないので…」→「何が絶対に正しいかを決めることはできない…」",
    );
  });

  it("誤・正のどちらかが空なら作らない", () => {
    expect(buildAutoSummary({ ...paper, wrong: "a", correct: "  " })).toBeNull();
    expect(buildAutoSummary({ ...paper, wrong: null, correct: "b" })).toBeNull();
  });

  it("概要の上限を超えない", () => {
    const summary = buildAutoSummary({ medium: "EBOOK", ebookLocation: "あ".repeat(200), wrong: "a", correct: "b" });
    expect(summary!.length).toBe(REPORT_LIMITS.title);
    expect(summary!.endsWith("…")).toBe(true);
  });
});

describe("formatLocation", () => {
  it("紙でページが無ければ空", () => {
    expect(formatLocation({ medium: "PAPER", page: null })).toBe("");
  });
});
