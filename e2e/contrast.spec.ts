import { test, expect } from "@playwright/test";
import { findLowContrastText, formatFindings } from "./contrast";

// 文字コントラスト（WCAG AA）の総当たり検査。ライト／ダークの両方で回す。
//
// きっかけ: ライトの補助文字（text-gray-400 = 投稿日・@短縮ID・ISBN・注記など）が
// 2.5:1 しかなく AA を割っていた。トークンを濃くして直したが、同じ穴を二度開けないために
// 「基準を割る文字が1つも無い」ことを検査として残す。判定の詳細は ./contrast.ts。

// ゲストで開ける主要ページ（ログインが要る画面は contrast-admin.write.spec.ts 側）
//
// ⚠️ この検査が見るのはここに書いた画面だけで、書き漏らした画面はどんな色でも緑のままになる
//    （過去に、ログインが要るため対象外だった /submit の必須マークが 3.82:1 のまま残っていた）。
//    画面を足したらここにも足すこと。
const GUEST_PAGES = [
  "/",
  "/reports",
  "/how-to-use",
  "/tech",
  "/design",
  "/login",
  "/register",
  "/terms",
  "/privacy",
  // 退会完了ページ。退会後は signOut 済みなので認証は要らない（＝ゲストで測れる）
  "/account/withdrawn",
  // 404（app/not-found.tsx）。どのルートにも一致しない URL なら何でもここに来る
  "/no-such-page",
];

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`文字コントラスト（${colorScheme === "light" ? "ライト" : "ダーク"}）`, () => {
    test.use({ colorScheme });

    for (const path of GUEST_PAGES) {
      test(`${path} の全テキストが AA を満たす`, async ({ page }) => {
        await page.goto(path);
        const findings = await findLowContrastText(page);
        expect(findings, `AA を割っている文字:\n${formatFindings(findings)}`).toEqual([]);
      });
    }

    test("投稿詳細・書籍詳細の全テキストが AA を満たす", async ({ page }) => {
      // ID を固定で書かず、一覧の1件目から辿る（シードが変わっても壊れない）。
      // 遷移の待ちは URL で見る: 見出しの有無だけだと遷移前のページを測ってしまう
      await page.goto("/reports");
      await page.locator("tbody tr").first().click();
      await page.waitForURL(/\/reports\/[0-9a-f-]{36}$/);

      let findings = await findLowContrastText(page);
      expect(findings, `投稿詳細:\n${formatFindings(findings)}`).toEqual([]);

      await page.getByRole("link", { name: /^この本の投稿をすべて見る/ }).first().click();
      await page.waitForURL(/\/books\/\d{13}$/);

      findings = await findLowContrastText(page);
      expect(findings, `書籍詳細:\n${formatFindings(findings)}`).toEqual([]);
    });

    test("ユーザーページの全テキストが AA を満たす", async ({ page }) => {
      // ここも ID は固定せず投稿詳細の投稿者リンクから辿る。
      // 退会済みユーザーの投稿はリンクにならない（span になる）ので、リンクがある投稿を選ぶ
      await page.goto("/reports");
      await page.locator("tbody tr").first().click();
      await page.waitForURL(/\/reports\/[0-9a-f-]{36}$/);

      const authorLink = page.locator('a[href^="/users/"]').first();
      test.skip((await authorLink.count()) === 0, "投稿者が退会済みでユーザーページへの導線が無い");

      await authorLink.click();
      await page.waitForURL(/\/users\/[0-9a-f-]{36}$/);

      const findings = await findLowContrastText(page);
      expect(findings, `ユーザーページ:\n${formatFindings(findings)}`).toEqual([]);
    });
  });
}
