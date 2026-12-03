-- 集合点支持用户自定义输入:保留 pickupPointId 兼容历史数据,新增自由文本字段
ALTER TABLE "Trip" ADD COLUMN "pickupPointName" TEXT;