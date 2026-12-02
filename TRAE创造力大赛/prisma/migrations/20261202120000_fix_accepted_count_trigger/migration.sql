-- 修正并安装 accepted_count 触发器
-- 旧版脚本使用 snake_case 表名(trip_members/trips),与 Prisma 模型的实际表名
-- ("TripMember"/"Trip")不一致,导致全新部署时触发器缺失、容量限制失效。

CREATE OR REPLACE FUNCTION recalc_trip_accepted_count()
RETURNS TRIGGER AS $$
DECLARE
  v_trip_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_trip_id := OLD."tripId";
  ELSE
    v_trip_id := NEW."tripId";
  END IF;

  UPDATE "Trip"
  SET "acceptedCount" = 1 + COALESCE((
        SELECT COUNT(*)
        FROM "TripMember"
        WHERE "tripId" = v_trip_id
          AND state = 'ACTIVE'
          AND role = 'MEMBER'
      ), 0),
      version = version + 1
  WHERE id = v_trip_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trip_members_recalc_trigger ON "TripMember";
CREATE TRIGGER trip_members_recalc_trigger
  AFTER INSERT OR DELETE OR UPDATE ON "TripMember"
  FOR EACH ROW
  EXECUTE FUNCTION recalc_trip_accepted_count();

CREATE EXTENSION IF NOT EXISTS pg_trgm;