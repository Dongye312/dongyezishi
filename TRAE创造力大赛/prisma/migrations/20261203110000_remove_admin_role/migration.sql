-- 平台不设置管理员角色
ALTER TABLE "User" DROP COLUMN "role";
DROP TYPE "UserRole";