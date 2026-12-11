import { LoginForm } from "./login-form";

// 戻り先（?next=）はサーバーで読んでフォームへ渡す（クライアントで useSearchParams を使うと
// Suspense の境界が要る）。ここでは検証しない＝確かめるのは受け取って redirect する側
type Props = {
  searchParams: Promise<{ next?: string }>;
};

export default async function LoginPage({ searchParams }: Props) {
  const { next } = await searchParams;
  return <LoginForm next={next ?? null} />;
}
