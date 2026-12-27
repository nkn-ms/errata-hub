import { describe, it, expect } from "vitest";
import { visibleStatusChanges } from "@/features/report/utils/status-progress";

const changes = (...statuses: Parameters<typeof visibleStatusChanges>[0][number]["status"][]) =>
  statuses.map((status) => ({ status }));

describe("visibleStatusChanges", () => {
  it("未対応に戻していなければ全部出す", () => {
    expect(visibleStatusChanges(changes("FORWARDED", "LISTED"))).toEqual(changes("FORWARDED", "LISTED"));
  });

  it("未対応に戻したら、それより前と「未対応」自身は出さない", () => {
    expect(visibleStatusChanges(changes("DISMISSED", "PENDING", "FORWARDED"))).toEqual(changes("FORWARDED"));
    expect(visibleStatusChanges(changes("FORWARDED", "PENDING"))).toEqual([]);
  });

  it("記録が無ければ空", () => {
    expect(visibleStatusChanges([])).toEqual([]);
  });
});
