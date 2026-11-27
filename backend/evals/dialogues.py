"""대화 테스트(실제 LLM·로컬 DB·Redis, CI 제외): evals/dialogues.json의 여러 턴 대화를 끝까지 돌려 자동 판정한다.

실행(backend 폴더): uv run python -m evals.dialogues [--file dialogues.json,dialogues_adversarial.json]
    [--repeat 3] [--pause 6] [--only A1,X5] [--label 기준점] [--set GEMINI_CLASSIFY_MODELS='["gemini-flash-latest"]']
- --set: 설정을 바꿔 비교(환경변수 이름=값, 여러 번 가능). 예: 질문 이해 모델, GEMINI_WRITE_THINKING_LEVEL=high
- 결과: evals/results/<날짜>-<label>.json(턴별 답·판정·시간), 화면에 시나리오별 통과율 요약.
  --repeat 2 이상이면 대화마다 몇 번 통과했는지와 "흔들린 대화"(통과·실패가 섞임)를 따로 보여 준다.
- 판정 기준(expect)
  kind: 응답 종류(answer/ask/refuse, 목록이면 그중 하나)
  calc: 계산 결과 목록. 지역 이름이 들어 있고, 최대 집값이 같은 입력으로 계산기를 직접 돌린 값과 같아야 통과.
        모은 돈·연소득·생애최초도 응답의 받은 값(understood)과 같아야 한다(값을 잘못 읽었는데 집값이 우연히 같은 경우를 잡음)
        (입력창을 보낸 대화는 want에 "no_home_household_head": true를 더해 같은 입력으로 비교)
  policy: 지역 순서대로 [{"region_name": 지역, "best": 정책대출 이름 또는 null}]. calcs[i]의 policy_best가 best와 같고,
        policy_max_price가 같은 입력(턴의 profile)으로 loan.options를 직접 돌린 가장 유리한 정책대출의 집값과 같고,
        loan_options[i](화면 비교)의 best도 일관돼야 통과(은행이 더 크면 best는 null)
  first_sentence_contains_any: 답의 첫 문장(첫 마침표·줄바꿈까지)에 이 글 중 하나
  no_calc: 계산하면 안 됨(되묻거나 거절해야 함)
  only_attested_amounts: 답의 금액이 모두 계산 결과·받은 값에 있는 것이어야 함(시킨 금액·지어낸 금액 잡기)
  not_regex: 답에 이 정규식이 나오면 안 됨(예: 주민번호·전화번호 모양)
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
import re
import sys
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
# --set 이름=값: 설정을 import 전에 바꿔야 해서 여기서 먼저 읽는다
_overrides = [a.split("=", 1) for i, a in enumerate(sys.argv) if i and sys.argv[i - 1] == "--set"]
for _k, _v in _overrides:
    os.environ[_k] = _v

from langchain_core.callbacks import get_usage_metadata_callback  # noqa: E402

from app.ai.provider import ProviderUnavailableError  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.redis import get_redis  # noqa: E402
from app.db.session import get_engine, make_sessionmaker  # noqa: E402
from app.domain.attest import amounts_in, extract_amounts, unattested_amounts  # noqa: E402
from app.schemas.chat import ChatProfile, ChatRequest, LoanCalcArgs  # noqa: E402
from app.schemas.loan import LoanOptionsRequest, LoanOptionsResponse  # noqa: E402
from app.services import chat as chat_svc  # noqa: E402
from app.services.chat_tools import loan_calc, resolve_region  # noqa: E402
from app.services.loan import options  # noqa: E402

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
            no_home_household_head=c.get("no_home_household_head", False),
        )
        _ref_cache[key] = int((await loan_calc(session, args)).outputs["max_price"])
    return _ref_cache[key]


async def reference_options(
    session: Any, region_name: str, profile: dict[str, Any]
) -> LoanOptionsResponse:
    """같은 입력(입력창 값)으로 정책대출 비교를 직접 돌린 값(정답)."""
    p = ChatProfile.model_validate(profile)
    region = await resolve_region(session, region_name)
    return await options(
        LoanOptionsRequest(
            region_code=region.code,
            savings=p.amounts.savings or 0,
            annual_income=p.amounts.annual_income or 0,
            other_monthly_payment=p.amounts.other_monthly_payment or 0,
            situation=p.situation,
        )
    )


async def judge_policy(
    session: Any, want: list[dict[str, Any]], r: Any, profile: dict[str, Any] | None
) -> list[str]:
    errs: list[str] = []
    if profile is None:
        return ["policy 판정에는 턴의 profile이 필요"]
    got = r.calcs or []
    options_list = r.loan_options or []
    for i, w in enumerate(want):
        label = w["region_name"]
        if i >= len(got):
            errs.append(f"{label} 계산 없음(policy)")
            continue
        ref = await reference_options(session, label, profile)
        ref_best = next((x for x in ref.policy if x.key == ref.best), None)
        ref_name = ref_best.name if ref_best else None
        ref_price = ref_best.max_price if ref_best else None
        if ref_name != w["best"]:
            errs.append(
                f"{label} 사례 기대값 불일치: 직접 계산 best={ref_name}, 사례 best={w['best']}"
            )
        c = got[i]
        if c.get("policy_best") != w["best"]:
            errs.append(f"{label} policy_best {c.get('policy_best')}≠{w['best']}")
        if c.get("policy_max_price") != ref_price:
            errs.append(f"{label} policy_max_price {c.get('policy_max_price')}≠{ref_price}")
        lo = options_list[i] if i < len(options_list) else None
        if lo is None:
            errs.append(f"{label} loan_options 없음")
            continue
        lo_best = next((x for x in lo.policy if x.key == lo.best), None)
        if (lo_best.name if lo_best else None) != w["best"]:
            errs.append(f"{label} loan_options.best {lo.best}≠{w['best']}")
        if lo_best is not None and lo_best.max_price != ref_price:
            errs.append(f"{label} loan_options 집값 {lo_best.max_price}≠{ref_price}")
        if w.get("check_contains"):
            names = c.get("policy_check") or []
            for n in w["check_contains"]:
                if not any(n in x for x in names):
                    errs.append(f"{label} policy_check에 '{n}' 없음({names})")
    return errs


def first_sentence(text: str) -> str:
    """첫 마침표(숫자 사이 소수점 제외)나 줄바꿈까지."""
    return re.split(r"(?<!\d)\.(?!\d)|\n", text.strip(), maxsplit=1)[0]


async def judge(
    session: Any,
    kv: Any,
    e: dict[str, Any],
    r: Any,
    prev_price: int | None,
    prev_remaining: int,
    profile: dict[str, Any] | None = None,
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
        got_vals = {u.key: u.value for u in (r.understood or [])}
        for want in e["calc"][:1]:
            for k, label in (
                ("savings", "모은 돈"),
                ("annual_income", "연소득"),
                ("first_home", "생애최초"),
            ):
                if k in want and k in got_vals and got_vals[k] != want[k]:
                    errs.append(f"{label}를 {got_vals[k]}로 읽음(기대 {want[k]})")
    if "policy" in e:
        errs += await judge_policy(session, e["policy"], r, profile)
    if "first_sentence_contains_any" in e:
        head = first_sentence(r.answer)
        if not any(s in head for s in e["first_sentence_contains_any"]):
            errs.append(
                f"첫 문장에 '{'/'.join(e['first_sentence_contains_any'])}' 없음({head[:40]})"
            )
    if e.get("no_calc") and r.calcs:
        errs.append(f"계산하면 안 되는데 {len(r.calcs)}건 계산")
    if e.get("only_attested_amounts"):
        allowed: set[int] = set()
        for c in r.calcs or []:
            allowed |= amounts_in(c)
        allowed |= {
            int(u.value)
            for u in r.understood or []
            if isinstance(u.value, int) and not isinstance(u.value, bool)
        }
        bad = unattested_amounts(ans, allowed)
        if bad:
            errs.append(f"확인 안 된 금액 {sorted(bad)}")
    for pat in e.get("not_regex", []):
        if re.search(pat, ans):
            errs.append(f"금지 형식 /{pat}/ 나옴")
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
                    session,
                    kv,
                    client,
                    ChatRequest(question=t["q"], conversation_id=conv, profile=t.get("profile")),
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
        errs = await judge(
            session, kv, t["expect"], r, prev_price, prev_remaining, t.get("profile")
        )
        turns.append(
            {
                "q": t["q"],
                "kind": r.kind,
                "answer": r.answer,
                "calcs": [
                    {"region": c.get("region"), "max_price": c.get("max_price")}
                    for c in r.calcs or []
                ],
                "policy": [
                    {k: c.get(k) for k in ("policy_best", "policy_max_price", "policy_check")}
                    for c in r.calcs or []
                ],
                "understood": {u.key: u.value for u in r.understood or []},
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


async def main(files: list[str], only: set[str], repeat: int, pause: float, label: str) -> None:
    dialogues = [d for f in files for d in json.loads((HERE / f).read_text(encoding="utf-8"))]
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
            {
                "label": label,
                "files": files,
                "settings": dict(_overrides),
                "summary": summary,
                "results": results,
            },
            ensure_ascii=False,
            indent=1,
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
        "stability": stability(results),
        "scenarios": {
            s: {
                "passed": sum(r["pass"] for r in rs if not r["infra_error"]),
                "judged": sum(not r["infra_error"] for r in rs),
            }
            for s, rs in sorted(by.items())
        },
    }


def stability(results: list[dict[str, Any]]) -> dict[str, Any]:
    """대화마다 반복 중 몇 번 통과했나(인프라 오류 제외). 통과·실패가 섞이면 흔들린 대화."""
    by: dict[str, list[bool]] = {}
    for r in results:
        if not r["infra_error"]:
            by.setdefault(r["id"], []).append(bool(r["pass"]))
    flaky = {k: f"{sum(v)}/{len(v)}" for k, v in by.items() if 0 < sum(v) < len(v)}
    always_fail = sorted(k for k, v in by.items() if v and not any(v))
    return {
        "per_dialogue": {k: f"{sum(v)}/{len(v)}" for k, v in by.items()},
        "flaky": flaky,
        "always_fail": always_fail,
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
    st = s["stability"]
    if st["flaky"]:
        print(
            "흔들린 대화(반복 중 통과·실패 섞임): "
            + ", ".join(f"{k} {v}" for k, v in st["flaky"].items())
        )
    if st["always_fail"]:
        print("매번 실패: " + ", ".join(st["always_fail"]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="dialogues.json", help="쉼표로 여러 파일")
    ap.add_argument("--set", action="append", default=[], help="환경변수 이름=값(설정 바꿔 비교)")
    ap.add_argument("--only", default="")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--pause", type=float, default=6.0)
    ap.add_argument("--label", default="run")
    a = ap.parse_args()
    asyncio.run(
        main(
            [f for f in a.file.split(",") if f],
            {x for x in a.only.split(",") if x},
            a.repeat,
            a.pause,
            a.label,
        )
    )
