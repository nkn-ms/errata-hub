// メールでの登録の後の案内。文面と作りはパスワード再設定の送信後の画面（auth/reset-password/sent）に揃えている
export default function RegisterSentPage() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm text-center">
        <div className="bg-white rounded-lg border border-gray-200 p-8 space-y-4">
          <div className="text-4xl">📧</div>
          <h1 className="text-xl font-bold text-gray-900">メールを確認してください</h1>
          <p className="text-sm text-gray-600">
            確認メールを送信しました。メール内のリンクを開くと登録が完了します。
          </p>
          {/* 期限は supabase/config.toml の otp_expiry（本番はダッシュボード）と揃える */}
          <p className="text-xs text-gray-400">
            リンクの有効期限は10分です。期限が切れた場合は、もう一度登録してください。
          </p>
          <p className="text-xs text-gray-400">
            メールが届かない場合は、迷惑メールフォルダと、入力したアドレスをご確認ください。
          </p>
        </div>
      </div>
    </div>
  );
}
