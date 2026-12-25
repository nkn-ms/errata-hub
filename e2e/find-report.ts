import { expect, type Locator, type Page } from "@playwright/test";

// 「投稿の概要から、その投稿を探して詳細ページを開く」導線をここに集約する。
//
// トップは新着カード／削ぎ落としテーブルのフィードで、検索は `/reports` へ委譲される
// （トップの検索ボックスは `/reports?q=` へ飛ばす GET フォーム）。トップ上で一覧を絞り込むことは
// できないので、投稿の検索はテストからも `/reports?q=` を使う。

/**
 * 検索一覧（/reports）の結果の行を返す。先に searchReports で概要を検索しておくこと。
 * 行を概要の文字で探さないのは、表に概要を出していないため（検索の対象には入っている＝
 * 概要で検索すると、その投稿の行だけが残る）。
 */
export function findReportRow(page: Page): Locator {
  return page.locator("tbody tr");
}

/** /reports?q=<title> を開き、該当行が1件だけ出ている状態にする */
export async function searchReports(page: Page, title: string): Promise<Locator> {
  await page.goto(`/reports?q=${encodeURIComponent(title)}`);
  const row = findReportRow(page);
  await expect(row).toHaveCount(1);
  return row;
}

/**
 * 投稿の概要で検索して詳細ページを開き、投稿 id を返す。
 * 行クリックでの遷移（書籍名のリンクを行いっぱいに広げた形）も同時に検証している。
 */
export async function openReportByTitle(page: Page, title: string): Promise<string> {
  const row = await searchReports(page, title);
  // 行の左端（種別の列の余白）を押す＝書籍名の外を押しても詳細へ行くことを兼ねて確かめる
  await row.click({ position: { x: 4, y: 4 } });
  await page.waitForURL(/\/reports\/[^/]+$/);
  return page.url().split("/").pop()!;
}
