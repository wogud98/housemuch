"""수동 실행용 명령. 개발 중 확인하거나, 처음 데이터를 채울 때 쓴다.

backend 폴더에서:
  uv run python -m app.workers.cli sync-regions
  uv run python -m app.workers.cli ingest --type apartment --sigungu 30200 --ym 202610
  uv run python -m app.workers.cli recompute --ym 202610

정기 실행은 arq worker가 맡는다(app/workers/main.py).
"""

import argparse
import asyncio
import logging

import httpx

from app.clients.datago import DatagoClient
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_engine, make_sessionmaker
from app.domain.housing import HousingType
from app.services.ingest import ingest_month, sync_regions
from app.services.price_stats import recompute_price_stats

logger = logging.getLogger(__name__)


def make_client(http: httpx.AsyncClient) -> DatagoClient:
    key = get_settings().data_go_kr_service_key
    if key is None or not key.get_secret_value().strip():
        raise SystemExit("DATA_GO_KR_SERVICE_KEY가 설정되지 않았습니다(backend/.env).")
    return DatagoClient(key.get_secret_value(), http)


async def _run(args: argparse.Namespace) -> None:
    sessionmaker = make_sessionmaker(get_engine())
    async with httpx.AsyncClient() as http, sessionmaker() as session:
        if args.command == "sync-regions":
            n = await sync_regions(session, make_client(http))
            print(f"regions {n}행 저장")
        elif args.command == "ingest":
            r = await ingest_month(
                session, make_client(http), HousingType(args.type), args.sigungu, args.ym
            )
            print(
                f"페이지 {r.pages}, 항목 {r.items}, 저장 {r.saved}, 코드 못 찾음 {r.unmapped} {sorted(r.unmapped_names)}"
            )
        elif args.command == "recompute":
            n = await recompute_price_stats(session, args.ym)
            print(f"price_stats {n}행 저장")
    await get_engine().dispose()


def main() -> None:
    configure_logging()
    parser = argparse.ArgumentParser(prog="python -m app.workers.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("sync-regions", help="전국 법정동 코드를 받아 regions에 저장")
    p = sub.add_parser("ingest", help="한 유형·시군구·월의 실거래 수집")
    p.add_argument("--type", required=True, choices=[t.value for t in HousingType])
    p.add_argument("--sigungu", required=True, help="시·군·구 코드 5자리 (예: 30200)")
    p.add_argument("--ym", required=True, help="계약 연월 YYYYMM")
    r = sub.add_parser("recompute", help="기준 월의 시세 재계산")
    r.add_argument("--ym", required=True)
    asyncio.run(_run(parser.parse_args()))


if __name__ == "__main__":
    main()
