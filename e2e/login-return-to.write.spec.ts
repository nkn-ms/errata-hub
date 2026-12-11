import { test, expect } from "@playwright/test";
import { SEED_READER } from "./seed-accounts";

// ログイン後に、ログインの前に開こうとしていたページへ戻る（?next=）。
// 書き込みはしないが、シードアカウントでログインするのでローカル限定の write project に置く。
// GitHub / Google の経路は外部サービス頼みなので e2e では追わない（/auth/callback の unit で見る）。

async function fillAndSubmit(page: import("@playwright/test").Page) {
  await page.locator("#email").fill(SEED_READER.email);
  await page.locator("#password").fill(SEED_READER.password);
  await page.getByRole("button", { name: "ログイン" }).click();
}

test.describe("ログイン後の戻り先", () => {
  test("未ログインで投稿フォームを開く → ログイン → 同じ本の投稿フォームに戻る", async ({ page }) => {
    await page.goto("/submit?isbn=9784873116860");
    await expect(page).toHaveURL(/\/login\?next=/);

    await fillAndSubmit(page);

    await page.waitForURL(/\/submit\?isbn=9784873116860$/, { timeout: 15_000 });
  });

  test("ヘッダーの「ログイン」からは、読んでいたページに戻る", async ({ page }) => {
    await page.goto("/how-to-use");
    await page.getByRole("link", { name: "ログイン" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fhow-to-use$/);

    await fillAndSubmit(page);

    await page.waitForURL(/\/how-to-use$/, { timeout: 15_000 });
  });

  test("別のサイトを指す戻り先は捨てて、トップへ", async ({ page }) => {
    await page.goto(`/login?next=${encodeURIComponent("//evil.example/")}`);

    await fillAndSubmit(page);

    await page.waitForURL((url) => url.pathname === "/" && url.host !== "evil.example", { timeout: 15_000 });
  });
});
