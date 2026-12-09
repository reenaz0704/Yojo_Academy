-- Admin-managed students and trainers (owner, 20 Nov 2026): archive status, trainer details on invites, removal records.
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'archived';
ALTER TABLE "staff_invites" ADD COLUMN IF NOT EXISTS "display_name" TEXT;
ALTER TABLE "staff_invites" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "staff_invites" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "staff_invites" ADD COLUMN IF NOT EXISTS "speciality" TEXT;
CREATE TABLE IF NOT EXISTS "person_removals" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "reason_code" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "doc_name" TEXT,
  "doc_mime" TEXT,
  "doc_size" INTEGER,
  "doc_key" TEXT,
  "actor_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "person_removals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "person_removals_user_id_created_at_idx" ON "person_removals"("user_id", "created_at");
