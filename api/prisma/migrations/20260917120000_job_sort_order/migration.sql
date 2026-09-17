-- AlterTable
ALTER TABLE "JobItem" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "JobNote" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "JobItem_kind_sortOrder_idx" ON "JobItem"("kind", "sortOrder");
CREATE INDEX "JobNote_parentId_sortOrder_idx" ON "JobNote"("parentId", "sortOrder");

-- Backfill current visual order
WITH ranked_jobs AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY kind
      ORDER BY priority ASC, "dueDate" ASC NULLS LAST, "createdAt" DESC
    ) - 1 AS rn
  FROM "JobItem"
)
UPDATE "JobItem"
SET "sortOrder" = ranked_jobs.rn
FROM ranked_jobs
WHERE "JobItem".id = ranked_jobs.id;

WITH ranked_notes AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY "parentId"
      ORDER BY "createdAt" DESC
    ) - 1 AS rn
  FROM "JobNote"
)
UPDATE "JobNote"
SET "sortOrder" = ranked_notes.rn
FROM ranked_notes
WHERE "JobNote".id = ranked_notes.id;
