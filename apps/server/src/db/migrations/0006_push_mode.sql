ALTER TABLE "users" ADD COLUMN "push_mode" text DEFAULT 'daily' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "push_missed" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Утренний листок приходит не раньше 8:00 по местному времени.
UPDATE "users" SET "push_hour" = 8 WHERE "push_hour" < 8;
