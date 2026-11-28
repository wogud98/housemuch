"""일괄 작업 연결(make_engine(batch=True))은 길이가 다른 큰 문장을 되풀이해도 DB 쪽에 준비된 문장이 쌓이지 않는다.
운영에서 한 연결로 여러 달 시세를 다시 계산하다 DB 컨테이너(450MB)가 메모리 부족으로 끊겼다(2026-11-28)."""

from sqlalchemy import text

from app.db.session import make_engine


async def _cached_plan_bytes(url: str, *, batch: bool) -> int:
    engine = make_engine(url, batch=batch)
    try:
        async with engine.connect() as conn:
            # 시세 다건 저장처럼 길이마다 다른 문장(값 수천 개)을 30개
            for n in range(2_000, 2_030):
                params = {f"p{i}": str(i) for i in range(n)}
                values = ", ".join(f"(:p{i})" for i in range(n))
                sql = f"SELECT count(*) FROM (VALUES {values}) AS v(x)"  # noqa: S608 -- 자리표시자만 이어 붙임
                await conn.execute(text(sql), params)
            r = await conn.execute(
                text(
                    "SELECT coalesce(sum(total_bytes), 0) FROM pg_backend_memory_contexts"
                    " WHERE name = 'CachedPlanSource'"
                )
            )
            return int(r.scalar_one())
    finally:
        await engine.dispose()


async def test_batch_engine_does_not_keep_prepared_statements(migrated_db_url: str) -> None:
    kept = await _cached_plan_bytes(migrated_db_url, batch=False)
    batch = await _cached_plan_bytes(migrated_db_url, batch=True)
    # 캐시를 두면 30개 문장이 DB에 남고(수 MB), 일괄 작업 연결은 거의 남지 않는다
    assert kept > 5_000_000
    assert batch < kept // 10
