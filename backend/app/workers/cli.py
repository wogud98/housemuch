"""수동 실행용 명령. 개발 중 확인하거나, 처음 데이터를 채울 때 쓴다.

backend 폴더에서:
  uv run python -m app.workers.cli sync-regions
  uv run python -m app.workers.cli ingest --type apartment --sigungu 30200 --ym 202610
  uv run python -m app.workers.cli recompute --ym 202610
  uv run python -m app.workers.cli backfill --latest 202611 --months 6 --types apartment officetel detached
  uv run python -m app.workers.cli export-boundaries --out ../build/regions.geojsonl
  uv run python -m app.workers.cli load-boundaries --path ../build/regions.geojsonl
  uv run python -m app.workers.cli export-subway --out ../build/subway.geojsonl
  uv run python -m app.workers.cli geocode-complexes --limit 1000
  uv run python -m app.workers.cli import-facilities --source school_std
  uv run python -m app.workers.cli build-outlines
  uv run python -m app.workers.cli index-knowledge
  uv run python -m app.workers.cli export-redevelopment --shp <UPIS_C_UQ120.shp> --out ../build/redevelopment.geojsonl
  uv run python -m app.workers.cli export-redevelopment --national-dir <연속주제도 폴더> --out ../build/redevelopment-national.geojsonl
  uv run python -m app.workers.cli refresh   # 매일 새벽 정기 작업과 같은 일(최근 3개월 재수집 + 재계산)

정기 실행은 arq worker가 맡는다(app/workers/main.py).
"""

import argparse
import asyncio
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import embed_documents
from app.clients.datago import DatagoClient
from app.clients.kindergarten import KindergartenClient
from app.clients.vworld import VworldClient
from app.core.clock import KST
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_engine, make_sessionmaker
from app.domain.facilities import FacilitySource
from app.domain.housing import HousingType
from app.domain.price_stats import current_ym
from app.repositories import chat_log as chat_log_repo
from app.services import feedback as feedback_svc
from app.services.backfill import backfill, recent_months
from app.services.boundaries import (
    export_boundaries,
    export_region_labels,
    export_subway,
    load_boundaries,
)
from app.services.facilities_import import SOURCES as FACILITY_SOURCES
from app.services.facilities_import import import_kindergartens, import_source
from app.services.geocoding import geocode_complexes, geocode_facilities
from app.services.history_transfer import export_history, import_history
from app.services.ingest import ingest_month, sync_regions
from app.services.knowledge_index import index_knowledge, knowledge_root
from app.services.price_stats import recompute_price_stats
from app.services.redevelopment_export import export_redevelopment
from app.services.refresh import refresh_recent
from app.services.regions import build_all_outlines

logger = logging.getLogger(__name__)


def _kindergarten_client(http: httpx.AsyncClient) -> KindergartenClient:
    key = get_settings().kindergarten_api_key
    if key is None or not key.get_secret_value().strip():
        raise SystemExit("KINDERGARTEN_API_KEY가 설정되지 않았습니다(backend/.env).")
    return KindergartenClient(key.get_secret_value(), http)


def make_client(http: httpx.AsyncClient) -> DatagoClient:
    key = get_settings().data_go_kr_service_key
    if key is None or not key.get_secret_value().strip():
        raise SystemExit("DATA_GO_KR_SERVICE_KEY가 설정되지 않았습니다(backend/.env).")
    return DatagoClient(key.get_secret_value(), http)


async def _export_boundaries(out: Path) -> None:
    key = get_settings().vworld_api_key
    if key is None or not key.get_secret_value().strip():
        raise SystemExit("VWORLD_API_KEY가 설정되지 않았습니다(backend/.env).")
    async with httpx.AsyncClient() as http:
        counts = await export_boundaries(VworldClient(key.get_secret_value(), http), out)
    print("경계 저장:", {lv.value: n for lv, n in counts.items()}, "→", out)


def _vworld_client(http: httpx.AsyncClient) -> VworldClient:
    key = get_settings().vworld_api_key
    if key is None or not key.get_secret_value().strip():
        raise SystemExit("VWORLD_API_KEY가 설정되지 않았습니다(backend/.env).")
    return VworldClient(key.get_secret_value(), http)


async def _recompute_from(session: AsyncSession, first_ym: str) -> None:
    """first_ym부터 이번 달까지 기준 달마다 시세를 다시 계산한다. 시·도마다 커밋하므로 끊기면 --from 그 달로 이어 간다."""
    if not (len(first_ym) == 6 and first_ym.isdigit()):
        raise SystemExit("--from은 YYYYMM(예: 202104)")
    now_ym = current_ym(datetime.now(KST).date())
    count = (int(now_ym[:4]) - int(first_ym[:4])) * 12 + int(now_ym[4:]) - int(first_ym[4:]) + 1
    for ym in recent_months(now_ym, count):
        n = await recompute_price_stats(session, ym)
        print(f"  price_stats {ym}: {n}행", flush=True)


async def _run(args: argparse.Namespace) -> None:
    if args.command == "export-boundaries":  # DB가 필요 없다
        await _export_boundaries(Path(args.out))
        return
    if args.command == "export-subway":  # DB가 필요 없다
        async with httpx.AsyncClient() as http:
            n = await export_subway(http, Path(args.out))
        print(f"지하철 노선 {n}개 저장 → {args.out}")
        return
    sessionmaker = make_sessionmaker(get_engine(batch=True))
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
            if (args.ym is None) == (args.from_ym is None):
                raise SystemExit("--ym 또는 --from 중 하나만 주세요")
            if args.ym:
                n = await recompute_price_stats(session, args.ym)
                print(f"price_stats {n}행 저장")
            else:
                await _recompute_from(session, args.from_ym)
        elif args.command == "load-boundaries":
            counts = await load_boundaries(session, Path(args.path))
            print("경계 DB 저장:", {lv.value: n for lv, n in counts.items()})
        elif args.command == "index-knowledge":
            ki = await index_knowledge(session, knowledge_root(), embed_documents)
            print(
                f"지식 색인: 문서 {ki.docs}, 조각 {ki.chunks}, 새로 임베딩 {ki.embedded}, 지움 {ki.deleted}"
            )
        elif args.command == "export-redevelopment":
            if not args.shp and not args.national_dir:
                raise SystemExit("--shp 또는 --national-dir 중 하나는 필요합니다")
            n = await export_redevelopment(
                session,
                Path(args.out),
                shp_path=Path(args.shp) if args.shp else None,
                national_dir=Path(args.national_dir) if args.national_dir else None,
            )
            print(f"정비구역 {n}곳 저장 → {args.out}")
        elif args.command == "export-region-labels":
            n = await export_region_labels(session, Path(args.out))
            print(f"지역 이름 지점 {n}곳 → {args.out}")
        elif args.command == "build-outlines":
            n = await build_all_outlines(session, missing_only=args.missing_only)
            print(f"선택 테두리 {n}곳 저장")
        elif args.command == "import-facilities":
            src = FacilitySource(args.source)
            if src is FacilitySource.KINDERGARTEN:
                fr = await import_kindergartens(session, _kindergarten_client(http))
            else:
                fr = await import_source(session, make_client(http), src)
            print(
                f"{fr.source.value}: 받음 {fr.fetched}, 저장 {fr.saved}, 좌표 없음 {fr.without_location}, "
                f"삭제 {fr.removed}, 법정동 판정 {fr.region_assigned}"
            )
        elif args.command == "chat-stats":
            since = datetime.now(UTC) - timedelta(days=args.days)
            print(f"[상담 이용 최근 {args.days}일] 분류 · 종류 · 건수 · 평균 시간")
            for cat, kind, n, ms in await chat_log_repo.event_stats(session, since):
                print(f"  {cat or '-'} · {kind} · {n}건 · {ms / 1000:.1f}초")
            print("[👍/👎] 분류 · 👍 · 👎")
            for cat, up, down in await chat_log_repo.rating_stats(session, since):
                print(f"  {cat or '-'} · {up} · {down}")
            print("[최근 👎] (개인정보를 지운 글)")
            for down_row in await chat_log_repo.recent_downvotes(session, since):
                print(
                    f"  {down_row.created_at:%m/%d %H:%M} [{down_row.category}] "
                    f"Q: {down_row.question[:60]} / 이유: {down_row.reason or '-'}"
                )
        elif args.command == "send-feedback-digest":
            mailer = feedback_svc.mailer_from_settings()
            if mailer is None:
                raise SystemExit(
                    "메일 설정(SMTP_HOST·SMTP_USER·SMTP_PASSWORD·FEEDBACK_TO_EMAIL·FEEDBACK_FROM_EMAIL)이 없습니다."
                )
            n = await feedback_svc.send_digest(session, mailer, datetime.now(UTC))
            print(
                f"의견 정리 메일: {n}건 보냄" if n else "보낼 새 의견이 없거나 메일이 실패했습니다."
            )
        elif args.command == "geocode-facilities":
            fc = await geocode_facilities(session, _vworld_client(http))
            print("시설 좌표 변환:", dict(fc))
        elif args.command == "geocode-complexes":
            geo = await geocode_complexes(session, _vworld_client(http), limit=args.limit)
            print("좌표 변환:", dict(geo))
        elif args.command == "export-history":
            ex = await export_history(
                session, Path(args.out), from_ym=args.from_ym, to_ym=args.to_ym
            )
            print(f"내보냄: 원본 페이지 {ex.pages}, 단지 좌표 {ex.complexes} → {args.out}")
        elif args.command == "import-history":
            im = await import_history(session, Path(args.path))
            print(
                f"옮김: 넣음 {im.months_done}, 건너뜀 {im.months_skipped}, 거래 {im.trades}, "
                f"단지 좌표 {im.complexes_located}"
            )
            if im.deal_yms:
                # 시세는 기준 달마다 최근 3·6·12개월 거래로 계산하므로, 파일의 첫 달부터 이번 달까지 다시 계산한다(다시 돌려도 빠짐없이)
                await _recompute_from(session, min(im.deal_yms))
        elif args.command == "refresh":
            rr = await refresh_recent(session, make_client(http), today=datetime.now(KST).date())
            print(
                f"재수집 {rr.months}: 받음 {rr.ingest.done}, 실패 {len(rr.ingest.failed)}, "
                f"한도로 멈춤 {rr.ingest.stopped_by_quota}, 시세 {rr.stats_rows}"
            )
        elif args.command == "backfill":
            months = recent_months(args.latest, args.months)
            b = await backfill(
                session, make_client(http), months=months,
                housing_types=[HousingType(t) for t in args.types],
            )  # fmt: skip
            print(
                f"받음 {b.done}, 건너뜀 {b.skipped}, 실패 {len(b.failed)}, 거래 {b.trades}, 코드 못 찾음 {b.unmapped}, 한도로 멈춤 {b.stopped_by_quota}"
            )
            for f in b.failed[:20]:
                print("  실패:", f)
            if not b.stopped_by_quota:
                for ym in months:  # 각 달을 기준 월로 시세를 다시 계산한다(추이 그래프용)
                    n = await recompute_price_stats(session, ym)
                    print(f"  price_stats {ym}: {n}행")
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
    r = sub.add_parser("recompute", help="기준 월의 시세 재계산(--from이면 그 달부터 이번 달까지)")
    r.add_argument("--ym")
    r.add_argument(
        "--from", dest="from_ym", help="YYYYMM: 이 달부터 이번 달까지(중간에 끊겼을 때 이어서)"
    )
    b = sub.add_parser("backfill", help="전국 여러 달 일괄 수집(이어 받기 지원) 후 시세 재계산")
    lb = sub.add_parser(
        "load-boundaries", help="경계 파일(export-boundaries 결과)을 regions.geom에 저장"
    )
    lb.add_argument("--path", required=True)
    sub.add_parser(
        "index-knowledge",
        help="knowledge/ 지식 번들을 조각내 임베딩해 knowledge_chunks에 저장(바뀐 것만)",
    )
    rd = sub.add_parser(
        "export-redevelopment",
        help="정비구역 SHP(서울플랜+ UQ120, 서울 밖 연속주제도) → GeoJSON 줄 파일",
    )
    rd.add_argument("--shp", help="서울: UPIS_C_UQ120.shp 경로")
    rd.add_argument(
        "--national-dir",
        help="서울 밖: LSMD_CONT_UD602·UD603 시·도별 압축을 푼 폴더(하위 폴더까지 찾음)",
    )
    rd.add_argument("--out", required=True)
    p_labels = sub.add_parser(
        "export-region-labels",
        help="지도에 띄울 지역 이름 지점(시·도·시·군·구·동마다 1개)을 GeoJSON 줄 파일로",
    )
    p_labels.add_argument("--out", required=True)
    bo = sub.add_parser(
        "build-outlines", help="선택 테두리(확대 단계별 바깥 경계)를 미리 계산해 저장"
    )
    bo.add_argument("--missing-only", action="store_true", help="아직 계산 안 된 지역만")
    fi = sub.add_parser(
        "import-facilities", help="생활 시설(학교·병원·약국·마트·공원·유치원) 수집 → facilities"
    )
    fi.add_argument(
        "--source",
        required=True,
        choices=[s.value for s in FACILITY_SOURCES] + [FacilitySource.KINDERGARTEN.value],
    )
    sub.add_parser("geocode-facilities", help="좌표가 없는 생활 시설(마트 등) 주소 → 좌표")
    cs = sub.add_parser("chat-stats", help="상담 이용 통계·👍/👎·최근 👎 보기")
    cs.add_argument("--days", type=int, default=7)
    sub.add_parser(
        "send-feedback-digest",
        help="아직 안 보낸 의견을 정리 메일 한 통으로 지금 보내기(평소엔 매일 7시 자동)",
    )
    g = sub.add_parser("geocode-complexes", help="단지 지번 → 좌표(거래 많은 단지부터, 이어 받기)")
    g.add_argument("--limit", type=int, default=1000)
    sub.add_parser("refresh", help="최근 3개월 재수집 후 시세 재계산(매일 새벽 정기 작업과 같음)")
    eh = sub.add_parser(
        "export-history", help="받아 둔 원본 응답 페이지·단지 좌표를 파일로(다른 DB로 옮기기)"
    )
    eh.add_argument("--from", dest="from_ym", required=True, help="계약 연월 YYYYMM부터")
    eh.add_argument("--to", dest="to_ym", required=True, help="계약 연월 YYYYMM까지")
    eh.add_argument("--out", required=True, help="저장할 파일(.jsonl.gz)")
    ih = sub.add_parser(
        "import-history",
        help="export-history 파일을 매일 수집과 같은 길로 넣고 시세 재계산(이미 있는 달은 건너뜀)",
    )
    ih.add_argument("path")
    e = sub.add_parser("export-boundaries", help="브이월드 행정구역 경계를 GeoJSON 줄 파일로 저장")
    e.add_argument("--out", required=True)
    es = sub.add_parser(
        "export-subway", help="OpenStreetMap 지하철·광역철도 노선(노선 색 포함) 저장"
    )
    es.add_argument("--out", required=True)
    b.add_argument("--latest", required=True, help="마지막 달 YYYYMM")
    b.add_argument("--months", type=int, default=6)
    b.add_argument(
        "--types",
        nargs="+",
        default=["apartment", "officetel", "detached"],
        choices=[t.value for t in HousingType],
    )
    asyncio.run(_run(parser.parse_args()))


if __name__ == "__main__":
    main()
