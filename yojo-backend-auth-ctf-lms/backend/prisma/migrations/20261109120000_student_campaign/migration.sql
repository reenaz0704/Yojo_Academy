-- CreateTable
CREATE TABLE "student_campaign" (
    "user_id" UUID NOT NULL,
    "seen_saved" INTEGER NOT NULL DEFAULT 0,
    "seen_clearance" INTEGER,
    "field_ops_week" TEXT,
    "field_ops_seen" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "student_campaign_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "student_campaign" ADD CONSTRAINT "student_campaign_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

