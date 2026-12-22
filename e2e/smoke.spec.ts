import { test, expect } from "@playwright/test";

// 読み取り専用スモークテスト。
// 本番 Supabase に接続するため、ここでは表示・遷移・バリデーションのみを確認し、
// 会員登録・ログイン・投稿などの「書き込み」は一切行わない（本番DBを汚さない）。

test.describe("トップページ", () => {
  test("最新の投稿が表示され、免責バナーとナビが出る", async ({ page }) => {
    const res = await page.goto("/");
    expect(res?.status()).toBeLessThan(400);

    await expect(page.getByRole("heading", { name: "最新の投稿" })).toBeVisible();
    await expect(
      page.getByText("出版社による確認が完了していない", { exact: false })
    ).toBeVisible();

    // 未ログイン時のナビ
    await expect(page.getByRole("link", { name: "投稿する" })).toBeVisible();
    await expect(page.getByRole("link", { name: "ログイン" })).toBeVisible();
    await expect(page.getByRole("link", { name: "会員登録" })).toBeVisible();
  });

  test("ログインリンクから /login に遷移できる", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "ログイン" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
  });

  test("PC ではテーブルで一覧が出て、行から投稿詳細 /reports/[id] へ遷移する", async ({ page }) => {
    await page.goto("/");
    // 既定ビューポート（Desktop）ではテーブル表示（カードは md:hidden で隠れる）
    await expect(page.locator("table")).toBeVisible();
    const rows = page.locator("table tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");

    // 行の書籍リンク（行いっぱいに広げた stretched link）で詳細へ
    await rows.first().getByRole("link").first().click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);
  });

  test("スマホではカードで一覧が出て、カードから投稿詳細 /reports/[id] へ遷移する", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto("/");
    // md 未満ではカード表示（テーブルは hidden md:block で隠れる）。カードは投稿詳細への <a>
    const cards = page.locator('main a[href^="/reports/"]');
    test.skip((await cards.count()) === 0, "投稿データが0件のためスキップ（フィードが空）");

    await cards.first().click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);
  });

  test("検索ボックスから /reports?q= に委譲される", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("searchbox", { name: "投稿を検索" }).fill("TCP");
    await page.getByRole("button", { name: "検索" }).click();
    // トップは眺める場所。絞り込みは一覧ページ /reports に渡す（q はそこで初期検索語になる）
    // ⚠️ 末尾一致にしない。絞り込みの select も同じ form にあるので、未選択でも
    //    ?type=&status= が付く（HTML の GET は名前の付いた項目を空でも送る）。
    //    空の値は一覧側が無視する。JS 無しで動く GET フォームを保つための割り切り。
    await expect(page).toHaveURL(/\/reports\?q=TCP(&|$)/);
    await expect(page.getByRole("heading", { name: "投稿一覧" })).toBeVisible();
  });

  test("ページ送り（?page=N）が表示される", async ({ page }) => {
    await page.goto("/");
    // 「n / m ページ」と前後リンクが出る。1ページに収まる場合でも表示自体は出る。
    await expect(page.getByText(/\d+ \/ \d+ ページ/)).toBeVisible();
    await expect(page.getByText("古い投稿", { exact: false })).toBeVisible();
    await expect(page.getByText("新しい投稿", { exact: false })).toBeVisible();
  });

  test("範囲外の ?page=N は最後の有効ページへリダイレクトされる", async ({ page }) => {
    // 古いリンク・打ち間違いで空スライスを引き「まだ投稿はありません」を誤表示しない担保。
    await page.goto("/?page=9999");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "最新の投稿" })).toBeVisible();
  });
});

test.describe("ログインページ", () => {
  test("フォームの要素が揃っている", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await expect(page.getByRole("button", { name: "ログイン" })).toBeVisible();
    // ソーシャルログインは Server Action を呼ぶ <form> なので、押せる状態にあることだけ見る
    // （実際の認可 URL への遷移は外部サービス頼みなので e2e では追わない）
    await expect(page.getByRole("button", { name: "Googleで続ける" })).toBeVisible();
    await expect(page.getByRole("button", { name: "GitHubで続ける" })).toBeVisible();
  });

  test("会員登録リンクから /register に遷移できる", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "会員登録" }).click();
    await expect(page).toHaveURL(/\/register$/);
  });
});

test.describe("会員登録ページ", () => {
  test("メールアドレスでの登録の欄と、GitHub / Google のボタンを出す", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "会員登録" })).toBeVisible();
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await expect(page.getByRole("button", { name: "メールアドレスで登録" })).toBeVisible();
    // ソーシャルログインは Server Action を呼ぶ <form> なので、押せる状態にあることだけ見る
    // （実際の認可 URL への遷移は外部サービス頼みなので e2e では追わない）
    await expect(page.getByRole("button", { name: "Googleで続ける" })).toBeVisible();
    await expect(page.getByRole("button", { name: "GitHubで続ける" })).toBeVisible();
  });
});

test.describe("認可ゲート（proxy.ts）", () => {
  // 開こうとしたページ（クエリ込み）を ?next= に載せる＝ログイン後にそこへ戻す
  test("未ログインで /submit にアクセスすると /login にリダイレクトされる（戻り先つき）", async ({ page }) => {
    await page.goto("/submit?isbn=9784873116860");
    await expect(page).toHaveURL(/\/login\?next=%2Fsubmit%3Fisbn%3D9784873116860$/);
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
  });

  test("未ログインで /admin にアクセスすると /login にリダイレクトされる", async ({ page }) => {
    await page.goto("/admin/reports");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Freports$/);
  });
});

test.describe("投稿一覧ページ（/reports）", () => {
  test("トップの検索テーブルは /reports へ引っ越している（フィルタバーが出る）", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByRole("heading", { name: "投稿一覧" })).toBeVisible();
    await expect(page.getByPlaceholder("書籍名・投稿内容で検索...")).toBeVisible();
    await expect(page.getByRole("option", { name: "種別：すべて" })).toBeAttached();
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
  });

  test("行をクリックすると投稿詳細 /reports/[id] に遷移する", async ({ page }) => {
    await page.goto("/reports");
    // テーブルの描画完了を待ってから件数を見る（クライアント描画の取りこぼし防止）。
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
    const rows = page.locator("tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");

    // 行の左端（種別の列の余白）を押す。書籍名のリンクを行いっぱいに広げてあるので、
    // 書籍名の外を押しても投稿詳細へ行くことを確かめる
    await rows.first().click({ position: { x: 4, y: 4 } });
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);
  });

  test("一覧の書籍名は投稿詳細へ行き、書籍ページへは投稿詳細のリンクから辿る", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
    const rows = page.locator("tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");

    // 行の中に別の行き先のリンクを置かない＝表の中に書籍ページへのリンクは無い
    await expect(page.locator('tbody a[href^="/books/"]')).toHaveCount(0);
    await rows.first().locator("td").nth(1).getByRole("link").click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);

    await page.getByRole("link", { name: /^この本の投稿をすべて見る（全\d+件）$/ }).first().click();
    // 書籍 URL は UUID ではなく ISBN-13。公開後に変えられない URL を自然キーに固定する担保
    await expect(page).toHaveURL(/\/books\/97\d{11}$/);
  });

  test("?q= が初期検索語として反映される", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
    test.skip((await page.locator("tbody tr").count()) === 0, "投稿データが0件のためスキップ（一覧が空）");
    // トップの検索ボックス相当。URL の q が検索入力に入り、テーブルが絞り込まれる。
    await page.goto("/reports?q=TCP");
    await expect(page.getByPlaceholder("書籍名・投稿内容で検索...")).toHaveValue("TCP");
  });

  test("書影が無い本でも、書籍ページ・投稿詳細に「表紙なし」のプレースホルダが出る", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
    const rows = page.locator("tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");

    // 書影が無い本は珍しくない（外部の書誌データに元から無い）。要素ごと省くと空白になり
    // 「壊れている／読み込み中」に見えるので、本アイコンの箱を出す。装飾なので aria-hidden。
    // シードの2冊はどちらも書影なし（＝この検査は常に本番の分岐を通る）
    const placeholder = page.locator("svg.lucide-book-marked");

    await rows.first().click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);
    await expect(placeholder).toHaveCount(1);

    await page.getByRole("link", { name: /^この本の投稿をすべて見る/ }).first().click();
    await expect(page).toHaveURL(/\/books\/97\d{11}$/);
    await expect(placeholder).toHaveCount(1);
  });

  // 書影は「幅だけをクラスで決め、高さは原寸の比から決まる」形で置いている（BookCover）。
  // flex の既定 align-items: stretch は**高さが auto の項目を行の高さまで引き伸ばす**ので、
  // self-start を外すと隣の書誌テキストの高さがそのまま書影の高さになり、比が壊れる
  // （画像側は object-cover が左右を切り落とす）。2026-07-14 に正誤表リンクが1行増えて以降、
  // 正誤表 URL のある本の投稿詳細で実際に起きていた＝**目視では2か月見逃した壊れ方**なので測る。
  //
  // 幅の狭い画面ほど書誌が折り返して背が高くなるため、スマホ幅で見る。
  // 測る対象がプレースホルダなのはシードの2冊に書影が無いため（同じ部品の同じ箱）。
  test("書影の箱は隣の書誌より背が低くても引き伸ばされない", async ({ page }) => {
    await page.goto("/reports");
    const rows = page.locator("tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");

    // 一覧はスマホ幅だとカードに変わる（表の行が無い）ので、遷移は PC 幅のまま行い、
    // 投稿詳細に着いてから幅を狭める
    await rows.first().click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);
    await page.setViewportSize({ width: 375, height: 800 });

    const cover = page.locator("svg.lucide-book-marked").locator("xpath=..");
    const info = cover.locator("xpath=following-sibling::div[1]");
    // スマホ幅では w-16（64px）。ここが変わったら下の比の宣言（64x90）も見直す
    await expect.poll(async () => (await cover.boundingBox())?.width).toBe(64);
    const coverBox = (await cover.boundingBox())!;
    const infoBox = (await info.boundingBox())!;

    // 宣言している比は 64x90（reports/[id]/page.tsx）＝この幅なら本来の高さは 90px
    const naturalHeight = coverBox.width * (90 / 64);
    // 前提の確認: 書誌テキストの方が背が高い＝引き伸ばしが起こりうる状況にいる。
    // ここが崩れると、下の検査は壊れていても通ってしまう（素通りする検査になる）。
    // ⚠️ 比較相手は「本来の高さ」。描画された高さと比べると、伸びているときに
    //    両者が一致して**この前提の側が落ちる**（何が壊れたのか読めない失敗になる）
    expect(infoBox.height).toBeGreaterThan(naturalHeight);
    expect(coverBox.height).toBeCloseTo(naturalHeight, 0);
  });

  test("非正規な ISBN の書籍 URL は正規の ISBN-13 へ寄せられる", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByText(/\d+ 件/)).toBeVisible();
    const rows = page.locator("tbody tr");
    test.skip((await rows.count()) === 0, "投稿データが0件のためスキップ（一覧が空）");
    await rows.first().click();
    await expect(page).toHaveURL(/\/reports\/[^/]+$/);

    const bookLink = page.getByRole("link", { name: /^この本の投稿をすべて見る/ }).first();
    const canonical = (await bookLink.getAttribute("href"))!;
    // 同じ本をハイフン入りで指しても、1冊=1 URL になるよう正規形へリダイレクトされる
    const hyphenated = canonical.replace(/^\/books\/(\d{3})(\d)(\d{4})(\d{4})(\d)$/, "/books/$1-$2-$3-$4-$5");
    expect(hyphenated).not.toBe(canonical);

    await page.goto(hyphenated);
    await expect(page).toHaveURL(canonical);
  });
});

test.describe("情報ページ", () => {
  test("使い方ページが開ける", async ({ page }) => {
    const res = await page.goto("/how-to-use");
    expect(res?.status()).toBeLessThan(400);
    await expect(page).toHaveTitle(/使い方/);
  });

  test("使用技術ページが開ける", async ({ page }) => {
    const res = await page.goto("/tech");
    expect(res?.status()).toBeLessThan(400);
  });

  test("データモデルの図が6つの箱で描かれ、ページを横に溢れさせない", async ({ page }) => {
    // 図は SVG なので、座標を間違えても「何も出ない」形では壊れず、
    // 箱が消えたことに気づけない。数を数える（省いたテーブルを足すならここも直す）。
    await page.goto("/tech");
    await expect(page.locator("[data-erd-entity]")).toHaveCount(6);

    // 図は縮めずに横スクロールさせているので、囲みの外へ溢れるとページごと横に動く。
    // スマホ幅で測る（760px の図が入りきらない側）。
    await page.setViewportSize({ width: 390, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("検索エンジン向けのファイル", () => {
  test("sitemap.xml が公開ページだけを列挙する", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const xml = await res.text();

    // 静的な公開ページは必ず載る（/reports = 投稿の検索・一覧ページも含む）
    for (const path of ["/reports", "/how-to-use", "/tech", "/terms", "/privacy"]) {
      expect(xml).toContain(`${path}</loc>`);
    }
    // 書籍は ISBN URL で載る（UUID が漏れていないことの担保も兼ねる）
    expect(xml).toMatch(/<loc>[^<]*\/books\/97\d{11}<\/loc>/);

    // ログイン必須・認証フロー・プロフィールは載せない
    for (const excluded of ["/admin", "/account", "/auth/", "/submit", "/login", "/register", "/users/"]) {
      expect(xml).not.toContain(excluded);
    }
  });

  test("robots.txt が sitemap の場所を示す", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("Sitemap: ");
  });

  test("トップページの lang が ja になっている", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  });
});

// 存在しないルートの検査は not-found.spec.ts に移した（ステータスだけでなく、
// 共通の枠が付くこと・notFound() 経由でも同じ画面になることまで見るため）。
