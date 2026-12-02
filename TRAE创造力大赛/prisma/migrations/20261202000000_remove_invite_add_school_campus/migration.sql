-- 取消校园邀请码:注册时由用户自行填写学校与校区
ALTER TABLE "User" ADD COLUMN "schoolName" TEXT,
ADD COLUMN "campusName" TEXT;

ALTER TABLE "User" DROP COLUMN "inviteLevel";

DROP TABLE "InviteRedemption";
DROP TABLE "InviteCode";
DROP TYPE "UserInviteLevel";