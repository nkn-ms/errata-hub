-- CreateTable
CREATE TABLE "ReportStatusChange" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReportStatusChange_reportId_idx" ON "ReportStatusChange"("reportId");

-- AddForeignKey
ALTER TABLE "ReportStatusChange" ADD CONSTRAINT "ReportStatusChange_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS（全拒否ロック）。Prisma の管理外なので migration に含めて一緒に当てる（docs/dev-environment.md §9）
ALTER TABLE "ReportStatusChange" ENABLE ROW LEVEL SECURITY;

-- 過去の分を操作ログから移す。操作ログは90日で消えるので、移せるのは残っている分だけ。
-- 説明や版・刷だけの更新（ステータスが変わっていない行）と、すでに消された投稿の行は除く
INSERT INTO "ReportStatusChange" ("id", "reportId", "status", "createdAt")
SELECT gen_random_uuid()::text, r."id", (a."after"->>'status')::"ReportStatus", a."createdAt"
FROM "AuditLog" a
JOIN "Report" r ON r."id" = a."targetId"
WHERE a."action" = 'UPDATE_REPORT'
  AND a."targetType" = 'Report'
  AND a."after"->>'status' IS DISTINCT FROM a."before"->>'status'
  AND a."after"->>'status' = ANY (enum_range(NULL::"ReportStatus")::text[]);
