// 退会テスト専用の「使い捨てアカウント」を作るヘルパ。
//
// なぜ UI の会員登録を使わないか:
//   画面から登録すると、確認メールを Mailpit から読んでリンクを開くまでが要る（その経路自体は
//   email-signup.write.spec.ts が見ている）。退会のテストが見たいのは退会なので、
//   prisma/seed.ts と同じ方式（管理APIでユーザー作成＋Profile を直接作成）で手早く用意する。
//
// ⚠️ 退会はアカウントを消す不可逆な操作なので、シードアカウント（admin/reader）は使わない。
// 使い捨てアカウントをテストごとに作り、退会させて終わる。
//
// Profile 行の作り方について:
//   - Prisma は使えない（Prisma 7 の生成クライアントは ESM 専用で、Playwright のテスト変換=CJS
//     から import できない）
//   - PostgREST（supabase-js の .from()）も使えない。service_role でも `permission denied for
//     schema public` になる ＝ RLS 全拒否ロック（design.md §7）が効いている正しい状態
//   → よって DB へ直接つなぐ（pg）。接続先はローカル固定で、下の安全装置で本番を弾く。
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import dotenv from "dotenv";

export type ThrowawayAccount = {
  id: string;
  email: string;
  password: string;
  displayName: string;
};

// ローカル Supabase の接続情報は .env.local から読む（`npm run dev` が使うのと同じ値）。
function getLocalSupabase() {
  dotenv.config({ path: ".env.local", quiet: true });
  const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SECRET_KEY;
  const dbUrl = process.env.DATABASE_URL;
  if (!apiUrl || !serviceRole || !dbUrl) {
    throw new Error(".env.local に NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY / DATABASE_URL が必要です");
  }
  return { apiUrl, serviceRole, dbUrl };
}

export async function createThrowawayAccount(): Promise<ThrowawayAccount> {
  const { apiUrl, serviceRole, dbUrl } = getLocalSupabase();

  // 安全装置: ローカル以外には絶対に作らない（seed.ts と同じ思想）。
  // 万一 .env.local が本番を指していても、ここで止まる。
  const isLocal = (url: string) => url.includes("127.0.0.1") || url.includes("localhost");
  if (!isLocal(apiUrl) || !isLocal(dbUrl)) {
    throw new Error(`安全のため中止: 接続先がローカルではありません (api=${apiUrl})`);
  }

  const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const account = {
    email: `e2e-throwaway-${unique}@local.test`,
    password: "password123",
    displayName: `E2E使い捨て${unique}`,
  };

  const admin = createClient(apiUrl, serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const created = await admin.auth.admin.createUser({
    email: account.email,
    password: account.password,
    email_confirm: true, // 確認済みで作る（確認メールを開く手順を省く）
    user_metadata: { display_name: account.displayName },
  });
  if (created.error) throw created.error;
  const id = created.data.user!.id;

  // updatedAt は Prisma の @updatedAt（アプリ側で入れる列）なので、DB 直挿しでは明示が要る
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await db.query(
      'INSERT INTO "Profile" (id, email, "displayName", role, "updatedAt") VALUES ($1, $2, $3, $4, now())',
      [id, account.email, account.displayName, "USER"]
    );
  } finally {
    await db.end();
  }

  return { id, ...account };
}

/**
 * 画面から登録したユーザーを消す（e2e の後片付け）。Profile → auth.users の順に消す。
 * 管理 API にはメールで引く口が無いので、id は auth.users を直接引く。
 * 確認メールを開く前なら Profile は無い（DELETE が0行になるだけ）。
 */
export async function deleteLocalUserByEmail(email: string): Promise<void> {
  const { apiUrl, serviceRole, dbUrl } = getLocalSupabase();
  const isLocal = (url: string) => url.includes("127.0.0.1") || url.includes("localhost");
  if (!isLocal(apiUrl) || !isLocal(dbUrl)) {
    throw new Error(`安全のため中止: 接続先がローカルではありません (api=${apiUrl})`);
  }

  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  let ids: string[];
  try {
    const rows = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [email]);
    ids = rows.rows.map((r) => r.id);
    await db.query('DELETE FROM "Profile" WHERE email = $1', [email]);
  } finally {
    await db.end();
  }

  const admin = createClient(apiUrl, serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw error;
  }
}

/** ローカル DB に1文だけ流す（e2e で記録を仕込む・消すため）。接続先はローカルに限る */
export async function runLocalSql(sql: string, params: unknown[] = []): Promise<void> {
  const { dbUrl } = getLocalSupabase();
  if (!dbUrl.includes("127.0.0.1") && !dbUrl.includes("localhost")) {
    throw new Error("安全のため中止: 接続先がローカルではありません");
  }
  const db = new Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await db.query(sql, params);
  } finally {
    await db.end();
  }
}
