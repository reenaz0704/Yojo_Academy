-- Owner, 6 Nov: Yojo Academy offers no free courses and no preview (demo) lessons. Course demos are given by Yojo
-- directly. Every course becomes paid and every lesson loses its preview flag; the enum value stays for history.
UPDATE "courses" SET "access" = 'paid' WHERE "access" = 'free';
UPDATE "lessons" SET "preview" = false WHERE "preview" = true;
