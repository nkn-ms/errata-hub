import { test, expect } from "@playwright/test";
import { waitForConfirmLink } from "./mailpit";
import { deleteLocalUserByEmail, runLocalSql } from "./throwaway-user";
import { login } from "./login";
import { SEED_ADMIN } from "./seed-accounts";

// メールアドレスでの登録（docs/design.md §7）。画面で登録 → Mailpit に届いた確認メールのリンクを開く →
// Profile ができて初回の設定画面に進む、までを通す。ローカル Supabase は確認メールを有効にしてある
// （supabase/config.toml の enable_confirmations）。
//
// ⚠️ 書き込み系: auth.users と Profile を作るので、最後に必ず消す。

const PASSWORD = "password123";

test.describe("メールアドレスでの登録", () => {
  const email = `e2e-signup-${Date.now()}${Math.floor(Math.random() * 1000)}@local.test`;

  test.afterAll(async () => {
    await deleteLocalUserByEmail(email);
  });

  test("登録 → 確認メールのリンク → 初回の設定画面。同じアドレスでもう一度は登録できない", async ({ page }) => {
    await page.goto("/register");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(PASSWORD);
    await page.getByRole("button", { name: "メールアドレスで登録" }).click();

    await expect(page).toHaveURL(/\/register\/sent$/);
    await expect(page.getByText("確認メールを送信しました。")).toBeVisible();

    const link = await waitForConfirmLink(email, "メールアドレスの確認");
    await page.goto(link);
    await expect(page).toHaveURL(/\/account\/setup/);

    // 登録が済んだアドレスは「すでに登録されています」。打ったアドレスは欄に残る
    await page.context().clearCookies();
    await page.goto("/register");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(PASSWORD);
    await page.getByRole("button", { name: "メールアドレスで登録" }).click();
    await expect(page.getByText("このメールアドレスはすでに登録されています。")).toBeVisible();
    await expect(page.locator("#email")).toHaveValue(email);
  });
});

// パスワード再設定の申し込み（登録の有無を出す）は account.write.spec.ts の「パスワード再発行（書き込み）」

test.describe("メールの送信の失敗の知らせ", () => {
  // 失敗を本当に起こすのは難しい（Resend・Supabase の外の話）ので、記録を1行仕込んで表示だけを見る
  const marker = `e2e-${Date.now()}`;

  test.afterAll(async () => {
    await runLocalSql(`DELETE FROM "AuditLog" WHERE action = 'EMAIL_SEND_FAILED' AND after->>'message' = $1`, [marker]);
  });

  test("直近30日に失敗があれば、管理画面の上部に件数と最後の日時を出す", async ({ page }) => {
    await runLocalSql(
      `INSERT INTO "AuditLog" (id, action, "targetType", "targetId", after)
       VALUES (gen_random_uuid(), 'EMAIL_SEND_FAILED', 'Email', 'recovery', jsonb_build_object('message', $1::text))`,
      [marker],
    );

    await login(page, SEED_ADMIN);
    await page.goto("/admin/reports");
    await expect(page.getByText(/メールの送信に失敗しています（直近30日で \d+ 件、最後の失敗は/)).toBeVisible();
  });
});
