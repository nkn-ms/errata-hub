import { BookOpen, Database, Image as ImageIcon, KeyRound, Mail, Monitor, ShieldCheck, Triangle } from "lucide-react";
import type { ReactNode } from "react";
import { GitHubIcon, GoogleIcon } from "@/components/ui/icons";

// システム構成の図。座標は viewBox（912x580）の中の値。
// 線は交差させない。動かすときは、線が箱と文字を避けているかを目で確かめること。
//
// 箱の地の色だけ固定値にしている（中の白いアイコンが、ダークモードの色の反転で読めなくなるため）。
const TILE = 44;

const TILES: { x: number; y: number; color: string; icon: ReactNode; label: string; sub: string; side?: "right" | "left" }[] = [
  { x: 78, y: 205, color: "#475569", icon: <Monitor />, label: "ブラウザ", sub: "読者・出版社・運営者" },
  { x: 370, y: 205, color: "#0f766e", icon: <ShieldCheck />, label: "proxy.ts", sub: "CSP・ログインの確認" },
  { x: 370, y: 300, color: "#111827", icon: <Triangle fill="currentColor" />, label: "Next.js", sub: "画面・Server Action" },
  { x: 370, y: 460, color: "#b45309", icon: <BookOpen />, label: "OpenBD / Google Books", sub: "書誌・書影（サムネイル）" },
  { x: 370, y: 50, color: "#111827", icon: <GitHubIcon />, label: "GitHub", sub: "lint・テスト・e2e を自動で実行", side: "left" },
  { x: 510, y: 50, color: "#be185d", icon: <Mail />, label: "Resend", sub: "メールの送信" },
  { x: 664, y: 50, color: "#ffffff", icon: <GoogleIcon />, label: "", sub: "" },
  { x: 716, y: 50, color: "#111827", icon: <GitHubIcon />, label: "Google / GitHub", sub: "ソーシャルログイン", side: "right" },
  { x: 664, y: 190, color: "#6d28d9", icon: <KeyRound />, label: "Auth", sub: "登録・ログイン", side: "right" },
  { x: 664, y: 300, color: "#1d4ed8", icon: <Database />, label: "PostgreSQL", sub: "投稿・書籍・操作ログ", side: "right" },
  { x: 664, y: 410, color: "#15803d", icon: <ImageIcon />, label: "Storage", sub: "投稿に添えた画像", side: "right" },
];

const FRAMES = [
  { x: 280, y: 146, w: 180, h: 226, label: "Vercel", labelX: 292 },
  { x: 620, y: 130, w: 272, h: 336, label: "Supabase", labelX: 698 },
];

const FLOWS = {
  main: { stroke: "stroke-gray-500", fill: "fill-gray-500", bg: "bg-gray-500", name: "画面の表示と操作" },
  auth: { stroke: "stroke-purple-600", fill: "fill-purple-600", bg: "bg-purple-600", name: "ログインとメール" },
  image: { stroke: "stroke-green-700", fill: "fill-green-700", bg: "bg-green-700", name: "画像" },
  deploy: { stroke: "stroke-blue-600", fill: "fill-blue-600", bg: "bg-blue-600", name: "サイトの公開" },
} as const;

const LINES: { d: string; flow: keyof typeof FLOWS; label?: string; x?: number; y?: number; anchor?: "start" }[] = [
  { d: "M102,205 H344", flow: "main", label: "ページを開く・投稿する", x: 191, y: 196 },
  { d: "M370,262 V276", flow: "main" },
  { d: "M394,300 H638", flow: "main", label: "Prisma で読み書き", x: 553, y: 291 },
  { d: "M370,362 V434", flow: "main", label: "書誌を調べる", x: 380, y: 404, anchor: "start" },
  { d: "M394,292 H484 V196 H638", flow: "auth", label: "本人の確認", x: 553, y: 213 },
  { d: "M640,180 H510 V112", flow: "auth", label: "確認メール", x: 570, y: 171 },
  { d: "M664,166 V76", flow: "auth" },
  { d: "M394,308 H484 V410 H638", flow: "image", label: "画像を保存", x: 553, y: 401 },
  { d: "M664,434 V560 H60 V262", flow: "image", label: "投稿の画像を表示", x: 370, y: 552 },
  { d: "M344,460 H96 V262", flow: "image", label: "書影を表示", x: 210, y: 451 },
  { d: "M370,76 V142", flow: "deploy", label: "main に入ると公開", x: 380, y: 126, anchor: "start" },
];

export function SystemDiagram() {
  return (
    <>
      <div>
        <svg
          viewBox="0 0 912 580"
          className="w-[912px] max-w-none"
          role="img"
          aria-label="システム構成図。ブラウザからのリクエストを Vercel 上の Next.js が受け、Supabase と書誌 API に問い合わせる。内容は図の下に文章で書いています。"
        >
          <defs>
            {Object.entries(FLOWS).map(([key, flow]) => (
              <marker key={key} id={`flow-${key}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,0 L8,4 L0,8 z" className={flow.fill} />
              </marker>
            ))}
          </defs>

          {FRAMES.map((f) => (
            <g key={f.label}>
              <rect x={f.x} y={f.y} width={f.w} height={f.h} rx="8" strokeDasharray="4 4" className="fill-gray-50 stroke-gray-400" />
              <text x={f.labelX} y={f.y + 20} fontSize="13" fontWeight="600" className="fill-gray-700">
                {f.label}
              </text>
            </g>
          ))}

          {LINES.map((l) => (
            <g key={l.d}>
              <path
                d={l.d}
                fill="none"
                strokeWidth="1.5"
                strokeLinejoin="round"
                strokeDasharray={l.flow === "deploy" ? "5 4" : undefined}
                className={FLOWS[l.flow].stroke}
                markerEnd={`url(#flow-${l.flow})`}
              />
              {l.label && (
                <text x={l.x} y={l.y} fontSize="12" textAnchor={l.anchor ?? "middle"} className={FLOWS[l.flow].fill}>
                  {l.label}
                </text>
              )}
            </g>
          ))}

          {TILES.map((t) => {
            const beside = t.side !== undefined;
            const textX = t.side === "right" ? t.x + 34 : t.side === "left" ? t.x - 34 : t.x;
            const anchor = t.side === "right" ? "start" : t.side === "left" ? "end" : "middle";
            return (
              <g key={`${t.x}-${t.y}`}>
                <rect
                  x={t.x - TILE / 2}
                  y={t.y - TILE / 2}
                  width={TILE}
                  height={TILE}
                  rx="8"
                  fill={t.color}
                  className="stroke-gray-300"
                />
                <svg x={t.x - 12} y={t.y - 12} width="24" height="24" className="text-[#fff]">
                  {t.icon}
                </svg>
                <text x={textX} y={t.y + (beside ? -2 : 38)} fontSize="13" fontWeight="600" textAnchor={anchor} className="fill-gray-900">
                  {t.label}
                </text>
                <text x={textX} y={t.y + (beside ? 15 : 53)} fontSize="12" textAnchor={anchor} className="fill-gray-500">
                  {t.sub}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
        {Object.values(FLOWS).map((flow) => (
          <li key={flow.name} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-0.5 w-5 ${flow.bg}`} />
            {flow.name}
          </li>
        ))}
      </ul>
    </>
  );
}
