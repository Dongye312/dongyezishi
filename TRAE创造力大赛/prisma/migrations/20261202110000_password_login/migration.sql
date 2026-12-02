-- 切换为手机号 + 密码登录：新增密码哈希，移除验证码挑战表
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

DROP TABLE "OtpChallenge";