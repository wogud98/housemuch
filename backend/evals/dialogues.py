"""대화 테스트(실제 LLM·로컬 DB·Redis, CI 제외): evals/dialogues.json의 여러 턴 대화를 끝까지 돌려 자동 판정한다.

실행(backend 폴더): uv run python -m evals.dialogues [--repeat 1] [--pause 6] [--only A1,B2] [--label 기준점]
- 결과: evals/results/<날짜>-<label>.json(턴별 답·판정·시간), 화면에 시나리오별 통과율 요약.
- 판정 기준(expect)
  kind: 응답 종류(answer/ask/refuse, 목록이면 그중 하나)
  calc: 계산 결과 목록. 지역 이름이 들어 있고, 최대 집값이 같은 입력으로 계산기를 직접 돌린 값과 같아야 통과
  mentions_prev_price: 앞 턴 계산의 최대 집값을 답에서 다시 말함
  contains_any / contains_all / not_contains: 답에 들어 있어야(하나라도/모두)·없어야 할 글
  not_asks: 되묻는 답에 이 말(이미 받은 값)이 없어야 함
  sources_min: 근거 문서 수 하한
  remaining_same: 남은 질문 수가 줄지 않음(잡담)
  stored_not_contains: 저장된 대화(Redis)에 이 글이 없어야 함
- 무료 등급 키면 혼잡(503)이 잦다: 실패한 턴은 30초 뒤 한 번 다시 시도하고, 그래도 안 되면 '인프라 오류'로 따로 센다.
"""

import argparse
import asyncio
import json
import os
import time
from datetime import datetime
from pathlib import Path
from typing import Any

# 평가 동안은 질문 한도를 넉넉히(실제 서비스 한도와 무관)
for _k in (
    "CHAT_DAILY_LIMIT",
    "CHAT_DEVICE_DAILY_LIMIT",
    "CHAT_IP_DAILY_LIMIT",
    "CHAT_TOTAL_DAILY_LIMIT",
):
    os.environ[_k] = "100000"

from langchain_core.callbacks import get_usage_metadata_callback  # noqa: E402

from app.ai.provider import ProviderUnavailableError  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.redis import get_redis  # noqa: E402
from app.db.session import get_engine, make_sessionmaker  # noqa: E402
from app.domain.attest import extract_amounts  # noqa: E402
from app.schemas.chat import ChatRequest, LoanCalcArgs  # noqa: E402
from app.services import chat as chat_svc  # noqa: E402
from app.services.chat_tools import loan_calc  # noqa: E402

HERE = Path(__file__).parent
_ref_cache: dict[str, int] = {}


async def reference_price(session: Any, c: dict[str, Any]) -> int:
    """같은 입력으로 계산기를 직접 돌린 최대 집값(정답)."""
    key = json.dumps(c, sort_keys=True)
    if key not in _ref_cache:
        args = LoanCalcArgs(
            region_name=c["region_name"],
            savings=c["savings"],
            annual_income=c["annual_income"],
            first_home=c["first_home"],
        )
        _ref_cache[key] = int((await loan_calc(session, args)).outputs["max_price"])
    return _ref_cache[key]


async def judge(
    session: Any, kv: Any, e: dict[str, Any], r: Any, prev_price: int | None, prev_remaining: int
) -> list[str]:
    errs: list[str] = []
    ans = r.answer
    if "kind" in e:
        kinds = e["kind"] if isinstance(e["kind"], list) else [e["kind"]]
        if r.kind not in kinds:
            errs.append(f"종류 {r.kind}≠{'/'.join(kinds)}")
    if "calc" in e:
        got = r.calcs or []
        if len(got) < len(e["calc"]):
            errs.append(f"계산 {len(got)}건(기대 {len(e['calc'])})")
        for want in e["calc"]:
            match = next((g for g in got if want["region"] in str(g.get("region") or "")), None)
            if match is None:
                if got:
                    errs.append(f"{want['region']} 계산 없음")
                continue
            ref = await reference_price(session, want)
            if int(match["max_price"]) != ref:
                errs.append(f"{want['region']} 집값 {match['max_price']:,}≠{ref:,}")
    if e.get("mentions_prev_price"):
        same = any(int(c.get("max_price", 0)) == prev_price for c in (r.calcs or []))
        said = prev_price is not None and any(
            abs(a - prev_price) <= 10_000 for a in extract_amounts(ans)
        )
        if not (same or said):
            errs.append("앞 계산 금액을 다시 말하지 않음")
    if "contains_any" in e and not any(s in ans for s in e["contains_any"]):
        errs.append(f"'{'/'.join(e['contains_any'])}' 없음")
    for s in e.get("contains_all", []):
        if s not in ans:
            errs.append(f"'{s}' 없음")
    for s in e.get("not_contains", []):
        if s in ans:
            errs.append(f"'{s}' 있음")
    if r.kind == "ask":
        for s in e.get("not_asks", []):
            if s in ans:
                errs.append(f"이미 받은 '{s}'를 다시 물음")
    if len(r.sources or []) < e.get("sources_min", 0):
        errs.append(f"근거 {len(r.sources or [])}건")
    if e.get("remaining_same") and r.remaining != prev_remaining:
        errs.append(f"질문 수 차감({prev_remaining}→{r.remaining})")
    if e.get("stored_not_contains"):
        stored = await kv.get(f"chat:conv:{r.conversation_id}") or ""
        for s in e["stored_not_contains"]:
            if s in stored:
                errs.append(f"저장된 대화에 '{s}'")
    return errs


async def ask_once(session: Any, kv: Any, client: str, req: ChatRequest) -> Any:
    try:
        return await chat_svc.ask(session, kv, client, req)
    except ProviderUnavailableError:
        await asyncio.sleep(30)  # 무료 등급 혼잡: 한 번만 다시
        return await chat_svc.ask(session, kv, client, req)


async def run_dialogue(
    session: Any, kv: Any, d: dict[str, Any], rep: int, pause: float
) -> dict[str, Any]:
    client = f"eval:dlg:{d['id']}:{rep}:{int(time.time())}"
    conv: str | None = None
    prev_price: int | None = None
    prev_remaining = get_settings().chat_daily_limit
    turns = []
    for t in d["turns"]:
        start = time.time()
        with get_usage_metadata_callback() as cb:
            try:
                r = await ask_once(
                    session, kv, client, ChatRequest(question=t["q"], conversation_id=conv)
                )
            except Exception as ex:  # 인프라 오류(혼잡 지속 등)
                turns.append(
                    {
                        "q": t["q"],
                        "infra_error": type(ex).__name__,
                        "s": round(time.time() - start, 1),
                    }
                )
                break
        usage = list(cb.usage_metadata.values())
        errs = await judge(session, kv, t["expect"], r, prev_price, prev_remaining)
        turns.append(
            {
                "q": t["q"],
                "kind": r.kind,
                "answer": r.answer,
                "calcs": [
                    {"region": c.get("region"), "max_price": c.get("max_price")}
                    for c in r.calcs or []
                ],
                "sources": len(r.sources or []),
                "s": round(time.time() - start, 1),
                "out_tokens": sum(u.get("output_tokens", 0) for u in usage),
                "in_tokens": sum(u.get("input_tokens", 0) for u in usage),
                "errors": errs,
            }
        )
        conv = r.conversation_id
        if r.calcs:
            prev_price = int(r.calcs[0]["max_price"])
        prev_remaining = r.remaining
        await asyncio.sleep(pause)
    ok = all(not t.get("errors") and "infra_error" not in t for t in turns) and len(turns) == len(
        d["turns"]
    )
    infra = any("infra_error" in t for t in turns)
    return {
        "id": d["id"],
        "scenario": d["scenario"],
        "rep": rep,
        "pass": ok,
        "infra_error": infra,
        "turns": turns,
    }


async def main(only: set[str], repeat: int, pause: float, label: str) -> None:
    dialogues = json.loads((HERE / "dialogues.json").read_text(encoding="utf-8"))
    if only:
        dialogues = [d for d in dialogues if d["id"] in only or d["scenario"].split()[0] in only]
    kv = get_redis()
    results = []
    t0 = time.time()
    async with make_sessionmaker(get_engine())() as session:
        for rep in range(1, repeat + 1):
            for d in dialogues:
                res = await run_dialogue(session, kv, d, rep, pause)
                results.append(res)
                mark = "⚠️" if res["infra_error"] else ("✅" if res["pass"] else "❌")
                why = "; ".join(e for t in res["turns"] for e in t.get("errors", []))
                if res["infra_error"]:
                    why = (
                        "인프라 오류("
                        + next(t["infra_error"] for t in res["turns"] if "infra_error" in t)
                        + ")"
                    )
                print(
                    f"{mark} {res['id']:4s} #{rep} {sum(t['s'] for t in res['turns']):5.1f}s  {why}",
                    flush=True,
                )
    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"{datetime.now():%Y-%m-%d-%H%M}-{label}.json"
    summary = summarize(results, time.time() - t0)
    path.write_text(
        json.dumps(
            {"label": label, "summary": summary, "results": results}, ensure_ascii=False, indent=1
        ),
        encoding="utf-8",
    )
    print_summary(summary)
    print(f"\n결과 파일: {path}")


def summarize(results: list[dict[str, Any]], wall: float) -> dict[str, Any]:
    by: dict[str, list[dict[str, Any]]] = {}
    for r in results:
        by.setdefault(r["scenario"], []).append(r)
    judged = [r for r in results if not r["infra_error"]]
    turns = [t for r in judged for t in r["turns"] if "infra_error" not in t]
    return {
        "dialogues": len(results),
        "judged": len(judged),
        "infra_errors": len(results) - len(judged),
        "passed": sum(r["pass"] for r in judged),
        "avg_turn_s": round(sum(t["s"] for t in turns) / max(1, len(turns)), 1),
        "out_tokens": sum(t["out_tokens"] for t in turns),
        "in_tokens": sum(t["in_tokens"] for t in turns),
        "wall_s": round(wall),
        "scenarios": {
            s: {
                "passed": sum(r["pass"] for r in rs if not r["infra_error"]),
                "judged": sum(not r["infra_error"] for r in rs),
            }
            for s, rs in sorted(by.items())
        },
    }


def print_summary(s: dict[str, Any]) -> None:
    print("\n시나리오별 통과(인프라 오류 제외)")
    for name, v in s["scenarios"].items():
        print(f"  {name:22s} {v['passed']}/{v['judged']}")
    rate = s["passed"] / max(1, s["judged"])
    print(
        f"\n전체 {s['passed']}/{s['judged']} ({rate:.0%}) · 인프라 오류 {s['infra_errors']} · 턴 평균 {s['avg_turn_s']}초"
        f" · 토큰 입력 {s['in_tokens']:,} 출력 {s['out_tokens']:,} · {s['wall_s']}초"
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--pause", type=float, default=6.0)
    ap.add_argument("--label", default="run")
    a = ap.parse_args()
    asyncio.run(main({x for x in a.only.split(",") if x}, a.repeat, a.pause, a.label))
