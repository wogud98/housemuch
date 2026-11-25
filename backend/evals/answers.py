"""답변 품질 비교(실제 LLM, CI 제외): 같은 질문을 생각 단계(thinking level)별로 끝까지 돌려 답변·시간·토큰을 나란히 본다.

실행(backend 폴더, 로컬 DB·Redis 필요): uv run python -m evals.answers --levels high low
"""

import argparse
import asyncio
import os
import time
from typing import Any

from langchain_core.callbacks import get_usage_metadata_callback

from app.core.config import get_settings
from app.db.redis import get_redis
from app.db.session import get_engine, make_sessionmaker
from app.schemas.chat import ChatRequest
from app.services import chat as chat_svc

QUESTIONS = [
    "전세 계약할 때 확정일자는 왜 받아야 해?",
    "전세 계약 갱신은 몇 번까지 요구할 수 있어?",
    "집주인이 계약 끝났는데 보증금을 안 돌려주면 어떻게 해?",
    "경기도 구리시, 생애최초, 모은 돈 1억 5천, 연봉 7천이면?",
    "서울 노원구, 생애최초 아니고 모은 돈 2억, 연봉 9천, 매달 다른 대출 40만원",
]


async def run_level(level: str) -> list[dict[str, Any]]:
    os.environ["GEMINI_THINKING_LEVEL"] = level
    os.environ["CHAT_DAILY_LIMIT"] = "1000"
    get_settings.cache_clear()
    out = []
    async with make_sessionmaker(get_engine())() as s:
        for q in QUESTIONS:
            t = time.time()
            with get_usage_metadata_callback() as cb:
                r = await chat_svc.ask(s, get_redis(), f"eval:{level}", ChatRequest(question=q))
            usage = list(cb.usage_metadata.values())
            out.append(
                {
                    "q": q,
                    "s": time.time() - t,
                    "out": sum(u.get("output_tokens", 0) for u in usage),
                    "think": sum(
                        (u.get("output_token_details") or {}).get("reasoning", 0) for u in usage
                    ),
                    "kind": r.kind,
                    "answer": r.answer,
                }
            )
            await asyncio.sleep(8)  # 무료 등급 분당 호출 한도
    return out


async def main(levels: list[str]) -> None:
    results = {lv: await run_level(lv) for lv in levels}
    for i, q in enumerate(QUESTIONS):
        print(f"\n━━ Q{i + 1}. {q}")
        for lv in levels:
            r = results[lv][i]
            print(f"  [{lv}] {r['s']:.1f}초 · 출력 {r['out']} (생각 {r['think']}) · {r['kind']}")
            print("   " + r["answer"].replace("\n", "\n   "))
    for lv in levels:
        rs = results[lv]
        print(
            f"\n[{lv}] 평균 {sum(r['s'] for r in rs) / len(rs):.1f}초 · 출력 합 {sum(r['out'] for r in rs):,}"
            f" (생각 {sum(r['think'] for r in rs):,})"
        )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--levels", nargs="+", default=["high", "low"])
    asyncio.run(main(ap.parse_args().levels))
