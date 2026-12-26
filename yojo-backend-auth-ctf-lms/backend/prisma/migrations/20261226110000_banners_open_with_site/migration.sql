-- The six banners also show when the site opens, not only when the visitor is idle (owner, 26 Dec).
UPDATE "adverts" SET "placement" = 'both', "updated_at" = CURRENT_TIMESTAMP
WHERE "placement" = 'side' AND "image_path" IN (
  'assets/adverts/career-soft-skills.webp',
  'assets/adverts/student-to-professional.webp',
  'assets/adverts/cyber-security-internship.webp',
  'assets/adverts/internship-programs-2026.webp',
  'assets/adverts/placements-1016.webp',
  'assets/adverts/ai-ml-internship.webp'
);
