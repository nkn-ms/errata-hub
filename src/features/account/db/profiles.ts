import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { ANONYMOUS_DISPLAY_NAME } from "@/constants/display-name";
import { isWithdrawnEmail, WITHDRAWN_DISPLAY_NAME } from "@/utils/withdrawal";

/**
 * **プロフィールの読み書き（Data Access Layer）。** 条件と根拠は features/report/db/reports.ts の冒頭と同じ。
 *
 * ⭐ **このファイルの存在理由は「email を外へ出さないこと」。** 退会したかどうかは
 *    「メールが匿名化済みドメインか」でしか判定できない（= utils/withdrawal.ts）ので、
 *    判定には email が要る。**判定をここで済ませ、結果の真偽値だけを返す**ことで、
 *    呼び出し側は email を持つ値に触れなくなる。
 *    ⚠️ email を返すのは、管理画面用（AdminProfileRow）と、操作（Server Action）が退会の確認と監査ログに使うものだけ。
 */

/** 公開プロフィール（誰でも見られる範囲）。⚠️ email は含めない。 */
export type PublicProfile = {
  id: string;
  /** 退会済みなら「退会済みユーザー」、未設定なら「匿名」に解決済み。 */
  displayName: string;
  isWithdrawn: boolean;
  githubUsername: string | null;
  xUsername: string | null;
  createdAt: Date;
};

/** 本人のアカウント設定に出す範囲。⚠️ email は含めない（画面が出しているのは Supabase 側の値）。 */
export type AccountSettings = {
  displayName: string | null;
  githubUsername: string | null;
  xUsername: string | null;
  createdAt: Date;
};

/** 公開プロフィール1件（存在しなければ null）。 */
export async function findPublicProfile(id: string): Promise<PublicProfile | null> {
  const profile = await prisma.profile.findUnique({
    where: { id },
    select: {
      id: true,
      displayName: true,
      email: true,
      githubUsername: true,
      xUsername: true,
      createdAt: true,
    },
  });
  if (!profile) return null;

  const withdrawn = isWithdrawnEmail(profile.email);
  return {
    id: profile.id,
    displayName: withdrawn ? WITHDRAWN_DISPLAY_NAME : (profile.displayName ?? ANONYMOUS_DISPLAY_NAME),
    isWithdrawn: withdrawn,
    // 退会済みなら公開リンクも出さない（表示側で分岐させず、ここで落とす）
    githubUsername: withdrawn ? null : profile.githubUsername,
    xUsername: withdrawn ? null : profile.xUsername,
    createdAt: profile.createdAt,
  };
}

/** 本人のアカウント設定（存在しなければ null）。 */
export function findAccountSettings(userId: string): Promise<AccountSettings | null> {
  return prisma.profile.findUnique({
    where: { id: userId },
    select: { displayName: true, githubUsername: true, xUsername: true, createdAt: true },
  });
}

/** ヘッダーのユーザーメニューに要る範囲（存在しなければ null）。 */
export async function findHeaderProfile(
  userId: string
): Promise<{ displayName: string | null; role: "ADMIN" | "USER"; hasPublisherAccess: boolean } | null> {
  const profile = await prisma.profile.findUnique({
    where: { id: userId },
    // 出版社の権限は有無だけ分かればよいので1件で足りる
    select: { displayName: true, role: true, publisherAccess: { select: { id: true }, take: 1 } },
  });
  if (!profile) return null;
  return {
    displayName: profile.displayName,
    role: profile.role,
    hasPublisherAccess: profile.publisherAccess.length > 0,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 管理画面用。⚠️ **email を返すのはここだけ**（公開側の PublicProfile は返さない）。
// 管理者は退会の確認入力で対象のメールを照合するため必要で、認可は
// app/admin/layout.tsx の requireAdminPage() が担う。
// ⚠️ ページサイズは引数で受ける（features は app の定数を import できない）。
// ────────────────────────────────────────────────────────────────────────

/** ユーザー管理の1行。 */
export type AdminProfileRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: "ADMIN" | "USER";
  createdAt: Date;
  publisherAccess: { publisherId: string; publisherName: string }[];
};

/** ユーザー一覧（登録が古い順）と総件数。 */
export async function findProfilesPageForAdmin(
  page: number,
  pageSize: number
): Promise<{ profiles: AdminProfileRow[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.profile.findMany({
      include: { publisherAccess: { include: { publisher: { select: { name: true } } } } },
      // id での決着はページ跨ぎのズレ防止（理由は utils/pagination.ts）
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.profile.count(),
  ]);

  return { profiles: rows.map(toAdminProfileRow), total };
}

/** ユーザー1件（存在しなければ null）。 */
export async function findProfileForAdmin(id: string): Promise<AdminProfileRow | null> {
  const profile = await prisma.profile.findUnique({
    where: { id },
    include: { publisherAccess: { include: { publisher: { select: { name: true } } } } },
  });
  return profile === null ? null : toAdminProfileRow(profile);
}

type ProfileRowWithAccess = {
  id: string;
  email: string;
  displayName: string | null;
  role: "ADMIN" | "USER";
  createdAt: Date;
  publisherAccess: { publisherId: string; publisher: { name: string } }[];
};

function toAdminProfileRow(profile: ProfileRowWithAccess): AdminProfileRow {
  return {
    id: profile.id,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role,
    createdAt: profile.createdAt,
    publisherAccess: profile.publisherAccess.map((access) => ({
      publisherId: access.publisherId,
      publisherName: access.publisher.name,
    })),
  };
}

// ────────────────────────────────────────────────────────────────────────
// ログイン後に Profile を用意する。**Server Action ではない**（フォームから直接は呼ばれず、
// 下の3つの入口から呼ぶ部品）ので actions/ には置かない。
// ⚠️ "use server" を付けない。付けるとクライアントから呼べる口になる。
// ────────────────────────────────────────────────────────────────────────

export type EnsureProfileResult =
  /** created: この呼び出しで Profile を新しく作ったか（＝このサービスを初めて使う人か）。 */
  | { ok: true; created: boolean }
  /** 退会を経ずに auth ユーザーだけを消して同じメールで登録し直した場合。下のコメント参照。 */
  | { ok: false; reason: "email-conflict" }
  | { ok: false; reason: "profile" };

/**
 * ログイン後に Profile が無ければ作る（あれば何もしない）。
 *
 * **呼ぶのは、ログインした状態が始まる3つの入口**（作る処理はここ1つ・呼ぶ場所が3つ）:
 * - `/auth/callback`: Google・GitHub でのログイン。初めての人の Profile をここで作る
 * - `/auth/confirm`: 確認メールのリンク。メールで登録した人の Profile をここで作る
 *   （この人はログイン画面を通らずにログインした状態になるので、ここで作るしかない）
 * - パスワードでのログイン（`loginAction`）: 上の `/auth/confirm` で DB のエラーなどにより
 *   作れなかった人を、次のログインで直す。ふつうは Profile があるので何もしない
 *
 * 1か所（DB のトリガー）にまとめない理由: auth.users に行が入るのは確認メールを開く前
 * （登録ボタンを押した時点）なので、打ち間違えたアドレスや他人のアドレスでも Profile ができ、
 * 「すでに登録されています」の判定（Profile で見る）でそのアドレスの持ち主が登録できなくなる。
 * またトリガーは Prisma の管理外で、本番に手で入れることになる。
 * ページごとに作る案も採らない: サーバーコンポーネントからは Cookie を書き換えられず、
 * 失敗したときにログアウトさせられない（下の「例外を投げない」理由が守れない）。
 *
 * 表示名は空（＝「匿名」）で作り、初回の設定画面（/account/setup）で本人に決めてもらう。
 * ⚠️ OAuth の氏名（full_name）やアカウント名（user_name）は使わない。Google の氏名はほぼ実名で、
 *    本人が公開を選んでいない名前が投稿者名として出てしまう。
 *
 * 規約への同意は Profile 作成時（＝このサービスを初めて使う瞬間）にだけ刻む。`update: {}` なのは
 * 「同意したのはこの版・この時点」という事実を後のログインで上書きしないため。
 *
 * ⚠️ ここでは出版社アクセスを一切付けない。以前は Publisher.emailDomain とメールのドメイン部を
 *    突き合わせて自動付与していたが、**人の判断を経ない常時付与**になるため廃止した
 *    （退職者・大企業の無関係な人・後からそのドメインのアドレスを取得した人にも付いてしまう。
 *     一般的な auto-join 機能は DNS でドメイン所有を証明させるが、ここにはその仕組みが無い）。
 *    付与は管理画面のユーザー編集からの個別付与だけ = features/account/actions/grant-publisher-access.ts の grantPublisherAccessAction。
 *
 * ⚠️ **例外を投げずに理由を返す。** 呼び出し側（3つの入口）は失敗時にセッションを畳んでから
 *    エラーページへ送る必要があり、投げると「ログインできるが Profile が無い」状態が残る。
 */
export async function ensureProfile(params: {
  id: string;
  email: string;
  termsVersion: string;
}): Promise<EnsureProfileResult> {
  try {
    // upsert の戻り値からは「作ったのか既にあったのか」が分からないので、先に有無を見る。
    // 同じ人の callback が同時に2本走ると両方が created: true になりうるが、
    // 起きるのは初回の案内（表示名の設定画面）が2回出ることだけなので、upsert の安全側は崩さない。
    const existing = await prisma.profile.findUnique({ where: { id: params.id }, select: { id: true } });
    await prisma.profile.upsert({
      where: { id: params.id },
      update: {},
      create: {
        id: params.id,
        email: params.email,
        displayName: null,
        role: "USER",
        termsAgreedAt: new Date(),
        termsVersion: params.termsVersion,
      },
    });
    return { ok: true, created: existing === null };
  } catch (e) {
    // upsert は id（＝auth の UUID）で判定するので、退会を経ずに auth ユーザーだけを消して
    // 同じメールで登録し直すと、旧 Profile が email（@unique）を握ったまま create に進んで
    // P2002 になる（正規の退会なら email は deleted-<uuid>@deleted.local にスクラブ済みで衝突しない）。
    // 詳細は docs/learnings.md「落とし穴：同じメールで再登録すると壊れる」。
    console.error(e);
    const isEmailConflict =
      e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
    return { ok: false, reason: isEmailConflict ? "email-conflict" : "profile" };
  }
}


/**
 * このメールアドレスで登録済みか。メールでの登録と、パスワード再発行の申し込みが使う
 * （登録済みなら登録を断り、未登録なら再発行を断る。どちらも画面にそう出す）。
 *
 * ⭐ Supabase の auth.users ではなく Profile で見る。Profile は登録が済んだ人
 *    （メールの確認が済んだ人・Google / GitHub で入った人）にだけあるので、
 *    確認メールを開いていない人は「未登録」になる＝もう一度登録すれば確認メールが届き直す。
 * ⚠️ 退会した人は email が deleted-<uuid>@deleted.local に置き換わっているので当たらない
 *    （= utils/withdrawal.ts）。同じアドレスで登録し直せる。
 * ⚠️ email は返さない（このファイルの方針）。
 */
export async function isRegisteredEmail(email: string): Promise<boolean> {
  const profile = await prisma.profile.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" } },
    select: { id: true },
  });
  return profile !== null;
}

// ────────────────────────────────────────────────────────────────────────
// 操作（Server Action）が呼ぶもの。認可は呼び出し側の Server Action が済ませている
// （理由は features/report/db/reports.ts の冒頭）。戻り値は画面に出さない。
// ────────────────────────────────────────────────────────────────────────

/** 本人の表示名を変える。null は未設定（公開ページでは「匿名」）に戻す。Profile が無ければ P2025。 */
export async function updateDisplayName(profileId: string, displayName: string | null): Promise<void> {
  await prisma.profile.update({ where: { id: profileId }, data: { displayName } });
}

/** 本人の公開リンク（GitHub / X のユーザー名）を変える。null は未設定に戻す。Profile が無ければ P2025。 */
export async function updateProfileLinks(
  profileId: string,
  links: { githubUsername: string | null; xUsername: string | null }
): Promise<void> {
  await prisma.profile.update({ where: { id: profileId }, data: links });
}

/** ロールだけを引く（無ければ null）。 */
export async function findProfileRole(
  profileId: string,
  client: Prisma.TransactionClient = prisma
): Promise<"ADMIN" | "USER" | null> {
  const profile = await client.profile.findUnique({ where: { id: profileId }, select: { role: true } });
  return profile?.role ?? null;
}

/** ロールを変え、変更後のロールを返す。対象が無ければ P2025。 */
export async function updateUserRole(
  profileId: string,
  role: "ADMIN" | "USER",
  client: Prisma.TransactionClient = prisma
): Promise<"ADMIN" | "USER"> {
  const profile = await client.profile.update({ where: { id: profileId }, data: { role } });
  return profile.role;
}

/** 代行退会の判定（退会済みか・ロール・確認入力の照合）に使う形で1人を引く（無ければ null）。 */
export function findProfileForWithdrawal(profileId: string) {
  return prisma.profile.findUnique({
    where: { id: profileId },
    select: { id: true, email: true, displayName: true, role: true },
  });
}
