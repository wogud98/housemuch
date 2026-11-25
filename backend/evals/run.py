"""상담 품질 평가(실제 LLM 호출, CI에서는 돌리지 않음): 질문 이해(분류·값 읽기)의 정답률·시간·토큰.

실행(backend 폴더): uv run python -m evals.run [--cases evals/chat_cases.json] [--pause 4]
- GEMINI_API_KEY로 실제 호출한다. 무료 등급 키로 돌릴 때는 만든 질문만 쓴다(무료 등급 입력은 Google 개선에 쓰일 수 있음).
- 무료 등급의 분당 호출 한도를 넘지 않게 --pause초씩 쉰다.
- 판정은 실제 서비스와 같은 순서: 규칙으로 바로 읽기(classify_with_rules) → 아니면 LLM 분류 + 규칙 보정(merge_rules).
"""

import argparse
import asyncio
import json
import time
from pathlib import Path
from typing import Any

from langchain_core.callbacks import get_usage_metadata_callback

from app.ai import llm_steps
from app.ai.chat_graph import classify_with_rules, merge_rules

FIELDS = ("savings", "annual_income", "other_monthly_payment", "first_home")


def check(case: dict[str, Any], got: Any) -> list[str]:
    errs = []
    if got.category.value != case["category"]:
        errs.append(f"분류 {got.category.value}≠{case['category']}")
    if "region" in case and case["region"] not in (got.region_name or ""):
        errs.append(f"지역 {got.region_name!r}")
    for f in FIELDS:
        if f in case and getattr(got, f) != case[f]:
            errs.append(f"{f} {getattr(got, f)}≠{case[f]}")
    return errs


async def main(cases: list[dict[str, Any]], pause: float) -> None:
    ok = llm_calls = 0
    total_s = 0.0
    tokens = {"input": 0, "output": 0, "reasoning": 0}
    for i, c in enumerate(cases, 1):
        history, pending = c.get("history", []), c.get("pending", {})
        t = time.time()
        got = classify_with_rules(c["q"], history, pending)
        via = "규칙"
        if got is None:
            via = "LLM"
            with get_usage_metadata_callback() as cb:
                got = merge_rules(
                    await llm_steps.classify(c["q"], history), c["q"], history, pending
                )
            llm_calls += 1
            for meta in cb.usage_metadata.values():
                tokens["input"] += meta.get("input_tokens", 0)
                tokens["output"] += meta.get("output_tokens", 0)
                tokens["reasoning"] += (meta.get("output_token_details") or {}).get("reasoning", 0)
        dt = time.time() - t
        total_s += dt
        errs = check(c, got)
        ok += not errs
        print(
            f"{'✅' if not errs else '❌'} {i:2d} {via:3s} {dt:4.1f}s  {c['q'][:34]:34s}  {'; '.join(errs)}"
        )
        if via == "LLM" and i < len(cases):
            await asyncio.sleep(pause)
    n = len(cases)
    print(f"\n정답 {ok}/{n} ({ok / n:.0%}) · LLM 호출 {llm_calls}회 · 평균 {total_s / n:.1f}초")
    print(
        f"토큰: 입력 {tokens['input']:,} · 출력 {tokens['output']:,} (그중 생각 {tokens['reasoning']:,})"
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cases", default=str(Path(__file__).with_name("chat_cases.json")))
    ap.add_argument("--pause", type=float, default=4.0)
    a = ap.parse_args()
    asyncio.run(main(json.loads(Path(a.cases).read_text(encoding="utf-8")), a.pause))
