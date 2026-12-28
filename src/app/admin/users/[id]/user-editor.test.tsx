import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import AdminUserEditor from "./user-editor";
import type { AdminProfileRow } from "@/features/account/db/profiles";
import type { PublisherOption } from "@/features/publisher/db/publishers";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

// Server Action はネットワーク越しの呼び出しになるため、テストではモジュールごとモックする
const updateUserRoleMock = vi.fn();
const grantPublisherAccessMock = vi.fn();
const revokePublisherAccessMock = vi.fn();
const withdrawUserAsAdminMock = vi.fn();
vi.mock("@/features/account/actions/update-user-role", () => ({
  updateUserRoleAction: (...args: unknown[]) => updateUserRoleMock(...args),
}));
vi.mock("@/features/account/actions/grant-publisher-access", () => ({
  grantPublisherAccessAction: (...args: unknown[]) => grantPublisherAccessMock(...args),
}));
vi.mock("@/features/account/actions/revoke-publisher-access", () => ({
  revokePublisherAccessAction: (...args: unknown[]) => revokePublisherAccessMock(...args),
}));
vi.mock("@/features/account/actions/withdraw-user-as-admin", () => ({
  withdrawUserAsAdminAction: (...args: unknown[]) => withdrawUserAsAdminMock(...args),
}));

const now = new Date("2026-07-13T00:00:00Z");

const publisherA: PublisherOption = { id: "pub-a", name: "技術評論社" };
const publisherB: PublisherOption = { id: "pub-b", name: "オライリー" };

const profile: AdminProfileRow = {
  id: "user-1",
  email: "user@example.com",
  displayName: "テスト太郎",
  role: "USER",
  createdAt: now,
  publisherAccess: [{ publisherId: publisherA.id, publisherName: publisherA.name }],
};

function renderEditor(
  withdrawBlockedReason: string | null = null,
  roleBlockedReason: string | null = null,
  grantBlockedReason: string | null = null
) {
  return render(
    <AdminUserEditor
      profile={profile}
      publishers={[publisherA, publisherB]}
      roleBlockedReason={roleBlockedReason}
      grantBlockedReason={grantBlockedReason}
      withdrawBlockedReason={withdrawBlockedReason}
    />
  );
}

const withdrawButton = () => screen.getByRole("button", { name: "退会させる" });

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("AdminUserEditor", () => {
  // ⭐ **押した瞬間には送らない**（印を付けて「アクセス権を更新する」で確定する）。
  //    以前は押した時点で反映され、押し間違いを戻す手立ても、何が変わったかを知る手立ても無かった。
  describe("出版社アクセスの削除", () => {
    it("「権限を外す」を押しただけでは送らず、印だけが付く", () => {
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "権限を外す" }));

      expect(revokePublisherAccessMock).not.toHaveBeenCalled();
      expect(screen.getByText("削除予定")).toBeTruthy();
      // ⚠️ 印を付けた行は一覧から外さない（消えたのか壊れたのか区別が付かなくなる）
      expect(screen.getByText(publisherA.name)).toBeTruthy();
    });

    it("印は「外すのをやめる」で戻せる（確定していないのだから戻せるべき）", () => {
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "権限を外す" }));
      fireEvent.click(screen.getByRole("button", { name: "外すのをやめる" }));

      expect(screen.queryByText("削除予定")).toBeNull();
      expect(revokePublisherAccessMock).not.toHaveBeenCalled();
    });

    it("サーバーが失敗を返したら一覧から消さず、エラーを表示する", async () => {
      revokePublisherAccessMock.mockResolvedValue({ error: "削除に失敗しました" });
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "権限を外す" }));
      fireEvent.click(screen.getByRole("button", { name: "アクセス権を更新する" }));

      await waitFor(() => expect(screen.getByText("削除に失敗しました")).toBeTruthy());
      // 権限は剥奪できていないので、画面にも残っていなければならない
      expect(screen.getByText(publisherA.name)).toBeTruthy();
      expect(screen.queryByText("更新しました")).toBeNull();
    });

    it("確定すると一覧から消える", async () => {
      revokePublisherAccessMock.mockResolvedValue({});
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "権限を外す" }));
      fireEvent.click(screen.getByRole("button", { name: "アクセス権を更新する" }));

      await waitFor(() => expect(screen.getByText("更新しました")).toBeTruthy());
      // 付与一覧（li）から消える。※剥奪した出版社は「未付与」に戻るので select の選択肢には現れる
      expect(screen.queryAllByRole("listitem")).toHaveLength(0);
      expect(screen.getByText("付与された出版社なし")).toBeTruthy();
      expect(revokePublisherAccessMock).toHaveBeenCalledWith(profile.id, publisherA.id);
    });
  });

  describe("出版社アクセスの追加", () => {
    // 見出しを持たない絞り込み・選択の部品は、先頭の option（「出版社を選択...」）が
    // 見た目のラベルを兼ねてしまう。option は値であって名前ではないので、
    // これが無いと支援技術には「コンボボックス」としか読まれない。
    it("付けられないユーザー（自分自身）には追加の欄を出さず理由を出す。外すことはできる", () => {
      renderEditor(null, null, "自分自身には付けられません。");

      expect(screen.queryByRole("combobox", { name: "追加する出版社" })).toBeNull();
      expect(screen.getByText("自分自身には付けられません。")).toBeTruthy();
      // 既に持っている権限は片付けられるように残す
      expect(screen.getByRole("button", { name: "権限を外す" })).toBeTruthy();
    });

    it("出版社の選択欄に名前が付いている", () => {
      renderEditor();
      expect(screen.getByRole("combobox", { name: "追加する出版社" })).toBeTruthy();
    });

    it("「追加」を押しただけでは送らず、追加予定として並ぶ", () => {
      renderEditor();

      fireEvent.change(screen.getByRole("combobox"), { target: { value: publisherB.id } });
      fireEvent.click(screen.getByRole("button", { name: "追加" }));

      expect(grantPublisherAccessMock).not.toHaveBeenCalled();
      expect(screen.getByText("追加予定")).toBeTruthy();
    });

    it("サーバーが失敗を返したら一覧に足さず、エラーを表示する", async () => {
      grantPublisherAccessMock.mockResolvedValue({ error: "追加に失敗しました" });
      renderEditor();

      fireEvent.change(screen.getByRole("combobox"), { target: { value: publisherB.id } });
      fireEvent.click(screen.getByRole("button", { name: "追加" }));
      fireEvent.click(screen.getByRole("button", { name: "アクセス権を更新する" }));

      await waitFor(() => expect(screen.getByText("追加に失敗しました")).toBeTruthy());
      expect(screen.queryByText("更新しました")).toBeNull();
    });

    it("確定すると一覧に追加される", async () => {
      grantPublisherAccessMock.mockResolvedValue({
        access: { id: "acc-2", profileId: profile.id, publisherId: publisherB.id, createdAt: now, publisher: publisherB },
      });
      renderEditor();

      fireEvent.change(screen.getByRole("combobox"), { target: { value: publisherB.id } });
      fireEvent.click(screen.getByRole("button", { name: "追加" }));
      fireEvent.click(screen.getByRole("button", { name: "アクセス権を更新する" }));

      await waitFor(() => expect(screen.getByText("更新しました")).toBeTruthy());
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      expect(grantPublisherAccessMock).toHaveBeenCalledWith(profile.id, publisherB.id);
    });
  });

  describe("ロールの更新", () => {
    it("サーバーが失敗を返したらエラーを表示し、「更新しました」は出さない", async () => {
      updateUserRoleMock.mockResolvedValue({ error: "更新に失敗しました" });
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "管理者" }));
      fireEvent.click(screen.getByRole("button", { name: "ロールを更新" }));

      await waitFor(() => expect(screen.getByText("更新に失敗しました")).toBeTruthy());
      expect(screen.queryByText("更新しました")).toBeNull();
    });

    it("成功したら「更新しました」を出す", async () => {
      updateUserRoleMock.mockResolvedValue({});
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "管理者" }));
      fireEvent.click(screen.getByRole("button", { name: "ロールを更新" }));

      await waitFor(() => expect(screen.getByText("更新しました")).toBeTruthy());
      expect(updateUserRoleMock).toHaveBeenCalledWith(profile.id, "ADMIN");
    });
  });

  describe("代行退会", () => {
    it("表示名を正しく入力するまでボタンを押せない（押し間違いの砦）", () => {
      renderEditor();
      expect(withdrawButton().hasAttribute("disabled")).toBe(true);

      // 1文字足りない状態ではまだ押せない
      fireEvent.change(screen.getByLabelText(/入力してください/), {
        target: { value: "テスト太" },
      });
      expect(withdrawButton().hasAttribute("disabled")).toBe(true);

      fireEvent.change(screen.getByLabelText(/入力してください/), {
        target: { value: profile.displayName! },
      });
      expect(withdrawButton().hasAttribute("disabled")).toBe(false);
    });

    it("実行できないユーザーには入力欄もボタンも出さず、理由を表示する", () => {
      renderEditor("自分自身を退会させることはできません。");

      expect(screen.getByText("自分自身を退会させることはできません。")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "退会させる" })).toBeNull();
      expect(screen.queryByLabelText(/入力してください/)).toBeNull();
    });

    it("サーバーが失敗を返したらエラーを表示し、画面に留まる", async () => {
      withdrawUserAsAdminMock.mockResolvedValue({ error: "このユーザーは既に退会済みです" });
      renderEditor();

      fireEvent.change(screen.getByLabelText(/入力してください/), {
        target: { value: profile.displayName! },
      });
      fireEvent.click(withdrawButton());

      await waitFor(() => expect(screen.getByText("このユーザーは既に退会済みです")).toBeTruthy());
      expect(withdrawUserAsAdminMock).toHaveBeenCalledWith(profile.id, profile.displayName);
      expect(withdrawButton()).toBeTruthy();
    });
  });
});
