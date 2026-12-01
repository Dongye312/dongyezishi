-- accepted_count 触发器
-- 在 trip_members 的 INSERT / DELETE / UPDATE 时自动重算 trips.accepted_count
-- accepted_count = 1(发起人) + 状态为 ACTIVE 的 MEMBER 数量
-- 业务代码只读取 accepted_count,绝不直接修改

CREATE OR REPLACE FUNCTION recalc_trip_accepted_count()
RETURNS TRIGGER AS $$
BEGIN
  -- 获取需要重算的 trip_id
  DECLARE
    v_trip_id TEXT;
  BEGIN
    IF TG_OP = 'DELETE' THEN
      v_trip_id := OLD."tripId";
    ELSE
      v_trip_id := NEW."tripId";
    END IF;

    UPDATE trips
    SET "acceptedCount" = (
      1 + COALESCE((
        SELECT COUNT(*)
        FROM trip_members
        WHERE "tripId" = v_trip_id
          AND state = 'ACTIVE'
          AND role = 'MEMBER'
      ), 0)
    ),
    version = version + 1
    WHERE id = v_trip_id;

    RETURN NULL;
  END;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trip_members_recalc_trigger ON trip_members;
CREATE TRIGGER trip_members_recalc_trigger
  AFTER INSERT OR DELETE OR UPDATE ON trip_members
  FOR EACH ROW
  EXECUTE FUNCTION recalc_trip_accepted_count();

-- pg_trgm 扩展(目的地模糊匹配)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
