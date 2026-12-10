-- Website adverts (side-margin posters and the opening pop-up), managed in Admin -> Adverts.
CREATE TYPE "AdvertPlacement" AS ENUM ('side', 'popup', 'both');

CREATE TABLE "adverts" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "link_url" TEXT NOT NULL DEFAULT '',
    "link_label" TEXT NOT NULL DEFAULT '',
    "placement" "AdvertPlacement" NOT NULL DEFAULT 'both',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),
    "image_path" TEXT,
    "image_data" BYTEA,
    "image_mime" TEXT,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adverts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "adverts_active_sort_order_idx" ON "adverts"("active", "sort_order");
