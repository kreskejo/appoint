-- Password reset links carried the row id (a predictable cuid) as their only secret.
-- New links carry a random token; only its SHA-256 is stored.
ALTER TABLE "public"."ResetPasswordRequest" ADD COLUMN "tokenHash" TEXT;

CREATE UNIQUE INDEX "ResetPasswordRequest_tokenHash_key" ON "public"."ResetPasswordRequest"("tokenHash");

-- Requests created before this migration have no token and can no longer be redeemed. Expire them too.
UPDATE "public"."ResetPasswordRequest" SET "expires" = NOW() WHERE "expires" > NOW();

-- Sessions issued before this moment are refused (set on password reset and password change).
ALTER TABLE "public"."users" ADD COLUMN "sessionsInvalidatedAt" TIMESTAMP(3);
