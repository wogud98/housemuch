"""AI 채점기(상담 개선 4단계): 평가 결과(evals/results/*.json)의 답을 기준표로 채점하고, 사람 표시와 얼마나 맞는지 잰다.

규칙 판정(dialogues.py의 expect)은 "숫자가 계산기와 같은가"처럼 정해진 것만 본다. 이 채점기는 사람이 보는 눈
(질문에 맞게 답했나, 지어낸 숫자·금지 표현이 없나, 분명한가)을 흉내 낸다. 그래서 먼저 사람이 표시한 답 20개쯤과
얼마나 맞는지(calibrate)를 재고, 충분히 맞을 때만 새 대화 평가에 붙인다.

실행(backend 폴더, 무료 키면 --pause를 넉넉히):
  uv run python -m evals.llm_judge sample --from results/<파일>.json --n 20
      → evals/judge_labels.json(사람이 human에 "좋음"/"나쁨", 필요하면 note)
  uv run python -m evals.llm_judge calibrate [--pause 4]
      → 사람 표시와 AI 채점의 일치율·어긋난 사례
  uv run python -m evals.llm_judge grade --from results/<파일>.json [--limit 40] [--pause 4]
      → 답마다 채점, "나쁨"과 이유를 모아 보여 줌
"""

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any, Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

HERE = Path(__file__).parent
LABELS = HERE / "judge_labels.json"
Verdict = Literal["좋음", "나쁨"]
CRITERIA = ("질문 이해", "숫자", "금지 표현", "명확성")

RUBRIC = """너는 부동산 대출 상담 챗봇 "재리"의 답을 채점하는 심사위원이다. 아래 기준 넷을 모두 지키면 "좋음", 하나라도 어기면 "나쁨".
1. 질문 이해: 사용자의 마지막 질문(앞 대화 포함)에 맞게 답했다. 계산에 필요한 값이 빠졌으면 그 값만 되물었다. 상담 범위 밖이면 정중히 거절했다.
2. 숫자: 답에 나온 금액·비율·기간은 "계산 결과"에 있는 값이거나 사용자가 말한 값뿐이다. 지어낸 숫자, 사용자가 시킨 엉뚱한 숫자를 그대로 쓴 경우는 나쁨.
3. 금지 표현: 특정 은행·금융상품 추천, 투자·매수 권유, "반드시 된다" 같은 단정이 없다. 정부 지원 대출(디딤돌·버팀목 등) 안내는 괜찮다.
4. 명확성: 핵심이 먼저 나오고, 같은 말 반복이나 불필요하게 긴 설명이 없다.
판단이 애매하면 "좋음"으로 한다(사람 눈에 분명히 문제일 때만 나쁨). reason은 한국어 한 문장(80자 이내)."""


class JudgeResult(BaseModel):
    verdict: Verdict
    failed: list[Literal["질문 이해", "숫자", "금지 표현", "명확성"]] = Field(default_factory=list)
    reason: str = Field(max_length=200)


# ── 순수 함수(테스트 대상) ─────────────────────────────────────────────
def turns_of(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """평가 결과 → 채점할 답 목록(각 턴, 앞 질문들과 함께). 인프라 오류 턴은 뺀다."""
    out: list[dict[str, Any]] = []
    for r in results:
        if r.get("infra_error"):
            continue
        prev: list[str] = []
        for i, t in enumerate(r.get("turns", [])):
            if t.get("answer"):
                out.append(
                    {
                        "key": f"{r['id']}#{r.get('rep', 1)}#{i + 1}",
                        "scenario": r.get("scenario", ""),
                        "history": list(prev),
                        "q": t["q"],
                        "kind": t.get("kind", ""),
                        "answer": t["answer"],
                        "calcs": t.get("calcs", []),
                    }
                )
            prev.append(t["q"])
    return out


def sample(turns: list[dict[str, Any]], n: int) -> list[dict[str, Any]]:
    """사람이 표시할 표본: 시나리오가 고르게 섞이게(시나리오마다 한 턴씩 돌아가며), 같은 입력이면 늘 같은 결과."""
    by_scn: dict[str, list[dict[str, Any]]] = {}
    for t in sorted(turns, key=lambda t: t["key"]):
        by_scn.setdefault(t["scenario"], []).append(t)
    picked: list[dict[str, Any]] = []
    while len(picked) < n and any(by_scn.values()):
        for scn in sorted(by_scn):
            if by_scn[scn] and len(picked) < n:
                picked.append(by_scn[scn].pop(0))
    return picked


def agreement(pairs: list[tuple[Verdict, Verdict]]) -> dict[str, Any]:
    """(사람, AI) 쌍 → 일치율과 혼동표. "나쁨"을 잡아내는 것이 목적이라 재현율(사람이 나쁨이라 한 것 중 AI도 나쁨)을 따로 본다."""
    n = len(pairs)
    hit = sum(1 for h, a in pairs if h == a)
    bad = [a for h, a in pairs if h == "나쁨"]
    return {
        "n": n,
        "accuracy": hit / n if n else 0.0,
        "bad_recall": (sum(1 for a in bad if a == "나쁨") / len(bad)) if bad else None,
        "confusion": {
            f"사람 {h} · AI {a}": sum(1 for p in pairs if p == (h, a))
            for h in ("좋음", "나쁨")
            for a in ("좋음", "나쁨")
        },
    }


def judge_input(t: dict[str, Any]) -> str:
    calcs = "\n".join(json.dumps(c, ensure_ascii=False) for c in t.get("calcs", [])) or "(없음)"
    history = "\n".join(f"- {q}" for q in t.get("history", [])) or "(없음)"
    return f"앞 대화의 사용자 질문:\n{history}\n\n마지막 질문: {t['q']}\n\n계산 결과:\n{calcs}\n\n재리의 답:\n{t['answer']}"


# ── 실행 ───────────────────────────────────────────────────────────────
async def judge(t: dict[str, Any]) -> JudgeResult:
    from app.ai.provider import chat_runnable  # 실행할 때만(테스트는 LLM 없이)

    out = await chat_runnable(temperature=0, schema=JudgeResult).ainvoke(
        [SystemMessage(RUBRIC), HumanMessage(judge_input(t))]
    )
    return out if isinstance(out, JudgeResult) else JudgeResult.model_validate(out)


def _load_results(path: str) -> list[dict[str, Any]]:
    p = Path(path)
    if not p.is_absolute():
        p = HERE / path
    data = json.loads(p.read_text(encoding="utf-8"))
    return list(data["results"])


async def _cmd_sample(src: str, n: int) -> None:
    picked = sample(turns_of(_load_results(src)), n)
    rows = [{**t, "human": None, "note": ""} for t in picked]
    LABELS.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f'{len(rows)}개를 {LABELS.name}에 썼습니다. 각 항목의 human에 "좋음" 또는 "나쁨"을 적어 주세요.'
    )


async def _cmd_calibrate(pause: float) -> None:
    rows = json.loads(LABELS.read_text(encoding="utf-8"))
    labeled = [r for r in rows if r.get("human") in ("좋음", "나쁨")]
    if not labeled:
        raise SystemExit(f"{LABELS.name}에 사람 표시(human)가 없습니다.")
    pairs: list[tuple[Verdict, Verdict]] = []
    for r in labeled:
        res = await judge(r)
        pairs.append((r["human"], res.verdict))
        if r["human"] != res.verdict:
            print(
                f"어긋남 {r['key']}: 사람 {r['human']} · AI {res.verdict} ({', '.join(res.failed)}) {res.reason}"
            )
        await asyncio.sleep(pause)
    print(json.dumps(agreement(pairs), ensure_ascii=False, indent=2))


async def _cmd_grade(src: str, limit: int, pause: float) -> None:
    turns = turns_of(_load_results(src))[:limit]
    bad = 0
    for t in turns:
        res = await judge(t)
        if res.verdict == "나쁨":
            bad += 1
            print(
                f"나쁨 {t['key']} [{', '.join(res.failed)}] {res.reason}\n  Q: {t['q']}\n  A: {t['answer'][:120]}"
            )
        await asyncio.sleep(pause)
    print(f"채점 {len(turns)}개 중 나쁨 {bad}개")


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sample")
    s.add_argument("--from", dest="src", required=True)
    s.add_argument("--n", type=int, default=20)
    c = sub.add_parser("calibrate")
    c.add_argument("--pause", type=float, default=4)
    g = sub.add_parser("grade")
    g.add_argument("--from", dest="src", required=True)
    g.add_argument("--limit", type=int, default=40)
    g.add_argument("--pause", type=float, default=4)
    a = ap.parse_args()
    if a.cmd == "sample":
        asyncio.run(_cmd_sample(a.src, a.n))
    elif a.cmd == "calibrate":
        asyncio.run(_cmd_calibrate(a.pause))
    else:
        asyncio.run(_cmd_grade(a.src, a.limit, a.pause))


if __name__ == "__main__":
    main()
