import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HeaderNav } from "./header-nav";

// ログアウトは Server Action なのでテストではモジュールごとモックする
vi.mock("@/features/account/actions/logout", () => ({ logoutAction: vi.fn() }));
// ナビは現在地の判定とログインの戻り先に usePathname / useSearchParams を使う。
// テストでは Next のルーターが立っていないので、どのページに居るかをここで決める
const { currentPath } = vi.hoisted(() => ({ currentPath: { pathname: "/", search: "" } }));
vi.mock("next/navigation", () => ({
  usePathname: () => currentPath.pathname,
  useSearchParams: () => new URLSearchParams(currentPath.search),
}));

afterEach(() => {
  cleanup();
});

// デスクトップのユーザーメニューは表示名クリックで開く
function openUserMenu(userName: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(userName) }));
}

describe("HeaderNav の管理画面リンク", () => {
  it("ADMIN のユーザーメニューには管理画面が出る", () => {
    render(<HeaderNav userName="管理者" isAdmin />);
    openUserMenu("管理者");

    expect(screen.getByRole("menuitem", { name: "管理画面" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "アカウント設定" })).toBeTruthy();
  });

  it("一般ユーザーのメニューには出さない（押せないリンクを見せない）", () => {
    render(<HeaderNav userName="読者" />);
    openUserMenu("読者");

    expect(screen.queryByRole("menuitem", { name: "管理画面" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "アカウント設定" })).toBeTruthy();
  });

  it("未ログインではユーザーメニュー自体が無く、管理画面も出ない", () => {
    render(<HeaderNav userName={null} isAdmin />);

    expect(screen.queryByRole("menuitem", { name: "管理画面" })).toBeNull();
    expect(screen.getByRole("link", { name: "ログイン" })).toBeTruthy();
  });

  it("モバイルメニュー（ハンバーガー）にも同じ出し分けが効く", () => {
    render(<HeaderNav userName="管理者" isAdmin />);
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));

    expect(screen.getByRole("menuitem", { name: "管理画面" })).toBeTruthy();
  });
});

describe("HeaderNav の「自社の本への投稿」", () => {
  it("出版社の権限を持つ人のメニューにだけ出る", () => {
    const { unmount } = render(<HeaderNav userName="担当者" hasPublisherAccess />);
    openUserMenu("担当者");
    expect(screen.getByRole("menuitem", { name: "自社の本への投稿" }).getAttribute("href")).toBe("/publisher/reports");
    unmount();

    render(<HeaderNav userName="読者" />);
    openUserMenu("読者");
    expect(screen.queryByRole("menuitem", { name: "自社の本への投稿" })).toBeNull();
  });
});

describe("HeaderNav のログイン・会員登録リンク", () => {
  afterEach(() => {
    currentPath.pathname = "/";
    currentPath.search = "";
  });

  it("いま読んでいるページ（クエリ込み）を戻り先として載せる", () => {
    currentPath.pathname = "/reports";
    currentPath.search = "q=react";
    render(<HeaderNav userName={null} />);

    // デスクトップ列（sm 以上）のリンク。モバイルメニューは閉じているので DOM に無い
    expect(screen.getByRole("link", { name: "ログイン" }).getAttribute("href")).toBe(
      "/login?next=%2Freports%3Fq%3Dreact",
    );
    expect(screen.getByRole("link", { name: "会員登録" }).getAttribute("href")).toBe(
      "/register?next=%2Freports%3Fq%3Dreact",
    );
  });
});
