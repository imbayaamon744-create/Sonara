-- Phase 10: track takedowns (admin) and BlurHash image placeholders.
ALTER TABLE "tracks" ADD COLUMN "taken_down_at" TIMESTAMPTZ(3);
ALTER TABLE "albums" ADD COLUMN "image_blurhash" TEXT;
ALTER TABLE "artists" ADD COLUMN "image_blurhash" TEXT;
ALTER TABLE "playlists" ADD COLUMN "image_blurhash" TEXT;
ALTER TABLE "podcasts" ADD COLUMN "image_blurhash" TEXT;
