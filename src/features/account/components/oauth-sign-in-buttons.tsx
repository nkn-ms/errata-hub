import { signInWithGitHubAction } from "@/features/account/actions/sign-in-with-github";
import { signInWithGoogleAction } from "@/features/account/actions/sign-in-with-google";
import { GitHubIcon, GoogleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";

// ソーシャルログインのボタン。ログイン/会員登録の両ページで使う。
// OAuth はどちらの導線でも「未登録なら登録・登録済みならログイン」になるためラベルは共通。

// next はログイン後の戻り先。検証は受け取る側（startOAuth と /auth/callback）でする
function OAuthButton({
  action,
  icon,
  label,
  next,
}: {
  action: (formData: FormData) => Promise<void>;
  icon: React.ReactNode;
  label: string;
  next: string | null;
}) {
  return (
    <form action={action}>
      {next && <input type="hidden" name="next" value={next} />}
      <Button
        type="submit"
        variant="secondary"
        className="w-full text-gray-700 flex items-center justify-center gap-2"
      >
        {icon}
        {label}
      </Button>
    </form>
  );
}

export function GoogleSignInButton({ next = null }: { next?: string | null }) {
  return (
    <OAuthButton
      next={next}
      action={signInWithGoogleAction}
      icon={<GoogleIcon className="w-4 h-4" />}
      label="Googleで続ける"
    />
  );
}

export function GitHubSignInButton({ next = null }: { next?: string | null }) {
  return (
    <OAuthButton
      next={next}
      action={signInWithGitHubAction}
      icon={<GitHubIcon className="w-4 h-4" />}
      label="GitHubで続ける"
    />
  );
}
