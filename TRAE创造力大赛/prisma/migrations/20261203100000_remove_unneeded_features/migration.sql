-- 移除不需要的功能:协议同意记录、同行者准备状态、成员移出状态

DROP TABLE "ConsentRecord";
DROP TYPE "DocumentType";

ALTER TABLE "TripMember" DROP COLUMN "readyAt";

UPDATE "JoinRequest" SET "status" = 'WITHDRAWN' WHERE "status"::text = 'REMOVED';