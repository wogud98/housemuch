"""근거 검색 평가(임베딩만 호출, LLM 답변 없음): 질문마다 정답 근거 문서가 상위 3개 안에 드는지(hit@3)와 순위(MRR).

실행(backend 폴더, 로컬 DB 필요): uv run python -m evals.retrieval [--k 3] [--max-distance 0.6]
- 실제 서비스와 같은 조건(사람 확인·시행 중인 조각, 거리 상한)으로 찾는다. 거리 상한을 바꿔 가며 '근거 없음' 기준값을 정할 때도 쓴다.
"""

import argparse
import asyncio
import json
from datetime import date
from pathlib import Path

from app.ai.provider import embed_query
from app.db.session import get_engine, make_sessionmaker
from app.repositories import knowledge as knowledge_repo


async def main(k: int, max_distance: float, pause: float) -> None:
    cases = json.loads((Path(__file__).parent / "retrieval_cases.json").read_text(encoding="utf-8"))
    hits = 0
    rr = 0.0
    misses = []
    async with make_sessionmaker(get_engine())() as s:
        for c in cases:
            vec = await asyncio.to_thread(embed_query, c["q"])
            rows = await knowledge_repo.search_evidence(
                s, vec, date.today(), k=k, max_distance=max_distance
            )
            docs = list(dict.fromkeys(p for _, p, _ in rows))
            rank = next((i for i, p in enumerate(docs, 1) if p in c["docs"]), None)
            hits += rank is not None
            rr += 1 / rank if rank else 0
            mark = "✅" if rank else "❌"
            if not rank:
                misses.append(c["q"])
            print(
                f"{mark} {rank or '-'}  {c['q'][:30]:30s} → {', '.join(d.split('/')[-1] for d in docs) or '(근거 없음)'}",
                flush=True,
            )
            await asyncio.sleep(pause)
    n = len(cases)
    print(f"\nhit@{k} {hits}/{n} ({hits / n:.0%}) · MRR {rr / n:.2f} · 거리 상한 {max_distance}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--k", type=int, default=3)
    ap.add_argument("--max-distance", type=float, default=0.6)
    ap.add_argument("--pause", type=float, default=1.0)
    a = ap.parse_args()
    asyncio.run(main(a.k, a.max_distance, a.pause))
