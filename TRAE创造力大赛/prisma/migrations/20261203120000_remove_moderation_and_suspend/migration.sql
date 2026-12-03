-- 平台不提供账号暂停与内容审核能力
UPDATE "User" SET "status" = 'ACTIVE' WHERE "status"::text = 'SUSPENDED';

ALTER TYPE "UserStatus" RENAME TO "UserStatus_old";
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DELETED');
ALTER TABLE "User" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "status" TYPE "UserStatus" USING ("status"::text::"UserStatus");
ALTER TABLE "User" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
DROP TYPE "UserStatus_old";

ALTER TABLE "Message" DROP COLUMN "moderationState";
DROP TYPE "ModerationState";