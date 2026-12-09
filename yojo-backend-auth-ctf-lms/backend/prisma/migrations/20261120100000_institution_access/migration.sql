-- Institution (college) access, owner 20 Nov 2026: a read-only role for college management heads.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'institution';
ALTER TABLE "institutions" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "institutions" ADD COLUMN IF NOT EXISTS "contact_name" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "institution_id" UUID;
ALTER TABLE "users" ADD CONSTRAINT "users_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "users_institution_id_idx" ON "users"("institution_id");
