"""대출 규칙(knowledge/loan/rules.json)의 값마다 공식 원문 근거가 붙어 있는지 검사한다(순수 함수).

사용자 지적(2026-11-28): 은행 DSR 40%가 그 값이 없는 문서(3단계 스트레스 DSR 보도자료)를 출처로 달고 있었다.
값은 맞았지만(10.15 대책 FAQ에 있음) 값과 출처 문장을 잇는 장치가 없어서, 여러 번 검토해도 출처 오류가 남았다.
그래서 값마다 근거를 knowledge/loan/rules.evidence.json에 적고 이 모듈로 검사한다.

- evidence: JSON 포인터(예: "/dsr/bank_limit") → 근거. 객체·배열 포인터 하나로 그 아래 값들을 함께 덮을 수 있다
  (가장 가까운 위 포인터의 근거를 쓴다).
- 근거 종류
  - 원문 인용: {"source": 출처 id, "quote": 원문 문장 그대로}. 덮는 숫자가 모두 quote에 그대로 쓰여 있어야 한다
    (0.4 → "40%", 600000000 → "6억"·"60,000만"·"600,000,000" 등).
  - 원문 값으로 계산한 값: 같은 근거에 "derived": {"상대 포인터": "식"}. 식에 그 값이 쓰여 있어야 한다(예: "60% - 10%p = 50%").
  - 원문이 아닌 우리 결정(기본 금리·만기 등): {"decision": "누가 언제 왜"}.
- rules.json 객체에 적힌 출처 표시(source·*_source)와 근거의 출처가 달라도 문제로 본다(화면·답변에 보이는 출처가 틀리지 않게).
- quote가 실제 원문에 있는지는 scripts/check_rule_sources.py가 원문을 내려받아 대조한다(네트워크가 필요해 CI 밖).
"""

import re
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from typing import Any

# 규칙 값이 아닌 최상위 키
_NOT_RULES = frozenset({"version", "description", "sources"})


def leaves(rules: Mapping[str, Any]) -> Iterator[tuple[str, int | float]]:
    """규칙의 숫자 값(JSON 포인터, 값). 참·거짓은 숫자로 보지 않는다."""

    def walk(node: Any, path: str) -> Iterator[tuple[str, int | float]]:
        if isinstance(node, bool):
            return
        if isinstance(node, int | float):
            yield path, node
        elif isinstance(node, Mapping):
            for k, v in node.items():
                yield from walk(v, f"{path}/{_escape(str(k))}")
        elif isinstance(node, list):
            for i, v in enumerate(node):
                yield from walk(v, f"{path}/{i}")

    for key, value in rules.items():
        if key not in _NOT_RULES:
            yield from walk(value, f"/{_escape(key)}")


def _escape(key: str) -> str:
    return key.replace("~", "~0").replace("/", "~1")


def resolve(rules: Mapping[str, Any], pointer: str) -> tuple[bool, Any]:
    """JSON 포인터가 가리키는 값(있으면 True와 값)."""
    node: Any = rules
    for raw in pointer.split("/")[1:]:
        key = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(node, Mapping) and key in node:
            node = node[key]
        elif isinstance(node, list) and key.isdigit() and int(key) < len(node):
            node = node[int(key)]
        else:
            return False, None
    return True, node


def nearest(evidence: Mapping[str, Any], pointer: str) -> tuple[str, Mapping[str, Any]] | None:
    """값을 덮는 가장 가까운 근거(포인터 자신 → 위로)."""
    parts = pointer.split("/")
    for n in range(len(parts), 1, -1):
        p = "/".join(parts[:n])
        if p in evidence:
            return p, evidence[p]
    return None


# ── 숫자가 글에 쓰여 있는가 ─────────────────────────────────────────────
_DOTS = str.maketrans({"‧": "·", "․": "·", "・": "·", "∙": "·", "％": "%", "～": "~", "，": ","})


def normalize(text: str) -> str:
    """대조용: 빈칸과 천 단위 쉼표(1,000)를 지우고 비슷한 기호를 하나로. 나열 쉼표("10, 15, 20")는 남긴다."""
    flat = re.sub(r"\s+", "", text.translate(_DOTS))
    return re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", flat).replace("%포인트", "%p")


def _g(x: float) -> str:
    return f"{round(x, 6):g}"


def _money_forms(n: int) -> set[str]:
    forms = {str(n)}
    if n % 10_000 == 0:
        forms.add(f"{n // 10_000}만")
    if n % 1_000_000 == 0:
        forms.add(f"{_g(n / 100_000_000)}억")  # 5.11억
        if n < 100_000_000:
            forms.add(f"{_g(n / 10_000_000)}천만")  # 8.5천만
    if n >= 100_000_000 and n % 10_000_000 == 0:
        forms.add(f"{_g(n / 100_000_000)}억")  # 3.6억
    eok, rest = divmod(n, 100_000_000)
    if rest % 1_000_000 == 0:
        cheon, r2 = divmod(rest, 10_000_000)
        baek = r2 // 1_000_000
        tail = (f"{cheon}천" if cheon else "") + (f"{baek}백" if baek else "")
        head = f"{eok}억" if eok else ""
        if tail:
            forms.add(f"{head}{tail}만")  # 7천만, 8천5백만, 3억6천만
            if eok:
                forms.add(f"{head}{rest // 10_000}만")  # 3억6000만
        elif eok:
            forms.add(head)  # 6억
        if not eok:
            forms.add(f"{n // 1_000_000}백만")  # 70백만
    return forms


def value_forms(v: int | float) -> set[str]:
    """값이 원문에 쓰일 수 있는 모양(정규화한 글 기준). 1 이하 소수는 비율(%)로 본다."""
    if isinstance(v, float) and v <= 1.0:
        pct = _g(v * 100)
        return {f"{pct}%"}
    if isinstance(v, float) and not v.is_integer():
        return {_g(v)}
    n = int(v)
    return _money_forms(n) if n >= 10_000 else {str(n)}


def _form_pattern(form: str) -> str:
    """값 모양 → 정규식. 비율은 끝자리 0을 붙인 원문 표기도 같은 값("2.10%" = 2.1%, "3.0%" = 3%)."""
    if form.endswith("%"):
        num = form[:-1]
        tail = "0*%" if "." in num else r"(?:\.0+)?%"
        return rf"(?<![\d.]){re.escape(num)}{tail}"
    return rf"(?<![\d.]){re.escape(form)}" + (r"(?![\d.]\d|\d)" if form[-1].isdigit() else "")


def mentions(text: str, v: int | float, *, bare_percent: bool = False) -> bool:
    """글에 값이 그대로 쓰여 있는가(숫자 앞뒤에 다른 숫자가 붙어 있으면 아님: '36억'은 6억이 아님).

    bare_percent: 원문이 비율을 % 없이 숫자로만 쓴 자료(공식 금리 데이터 "2.85")일 때 근거에 적는 표시."""
    flat = normalize(text)
    forms = value_forms(v)
    if bare_percent and isinstance(v, float) and v <= 1.0:
        num = _g(v * 100)
        if re.search(
            rf"(?<![\d.]){re.escape(num)}{'0*' if '.' in num else r'(?:\.0+)?'}(?![\d]|\.\d)", flat
        ):
            return True
    return any(re.search(_form_pattern(form), flat) for form in forms)


def quote_found(quote: str, document: str) -> bool:
    """원문 인용이 원문 글에 있는가. '…'로 줄인 인용은 나눈 조각이 순서대로 있으면 된다."""
    doc = normalize(document)
    at = 0
    for part in (normalize(p) for p in quote.split("…")):
        if not part:
            continue
        i = doc.find(part, at)
        if i < 0:
            return False
        at = i + len(part)
    return True


def labeled_sources(rules: Mapping[str, Any], pointer: str) -> set[str]:
    """값 위로 가장 가까운, 출처 표시(source·*_source)가 있는 객체의 출처들(없으면 빈 집합).

    상품별 출처 목록(*_faq: {상품: 출처})도 표시로 본다. 금리 표(…/rate_tables/<표>)는 배열이라 표시를 못 달아, 그 표를 쓰는 상품(products[].rate_table)의 출처도 표시로 본다
    (화면은 상품의 출처를 보여 준다)."""
    parts = pointer.split("/")
    for n in range(len(parts) - 1, 0, -1):
        ok, node = resolve(rules, "/".join(parts[:n]) or "")
        if ok and isinstance(node, Mapping):
            found = {str(v) for k, v in node.items() if k == "source" or k.endswith("_source")}
            # 상품별 출처 목록(예: guarantee_faq: {상품: 출처}) — 결과 화면이 상품마다 이 출처를 보여 준다
            found |= {
                str(x)
                for k, v in node.items()
                if k.endswith("_faq") and isinstance(v, Mapping)
                for x in v.values()
            }
            if found:
                if len(parts) > n + 1 and parts[n] == "rate_tables":
                    table = parts[n + 1]
                    found |= {
                        str(p["source"])
                        for p in node.get("products", [])
                        if isinstance(p, Mapping)
                        and p.get("rate_table") == table
                        and p.get("source")
                    }
                return found
    return set()


_ADMIN_SUFFIX = re.compile(r"(특별자치시|특별자치도|특별시|광역시|시|군|구)$")


def area_mentioned(name: str, quote: str) -> bool:
    """규제지역 이름이 근거 문장에 있는가: "성남시 수정구" → 성남·수정이 모두 있어야(행정 단위 끝말·"전역"은 뺀다)."""
    flat = normalize(quote)
    cores = [_ADMIN_SUFFIX.sub("", t) or t for t in name.split() if t != "전역"]
    return bool(cores) and all(c in flat for c in cores)


@dataclass(frozen=True)
class Problem:
    pointer: str
    message: str


def check(rules: Mapping[str, Any], evidence_file: Mapping[str, Any]) -> list[Problem]:
    """규칙 값마다 근거가 있고, 근거가 그 값을 실제로 말하는지(원문에 있는지는 원문 대조 스크립트가 본다)."""
    evidence: Mapping[str, Any] = evidence_file.get("evidence", {})
    documents: Mapping[str, Any] = evidence_file.get("documents", {})
    sources: Mapping[str, Any] = rules.get("sources", {})
    problems: list[Problem] = []

    for pointer, entry in evidence.items():
        ok, _ = resolve(rules, pointer)
        if not ok:
            problems.append(
                Problem(pointer, "규칙에 없는 값을 가리키는 근거(규칙이 바뀌었으면 근거도 고친다)")
            )
        if "decision" in entry:
            if not str(entry["decision"]).strip():
                problems.append(Problem(pointer, "decision이 비어 있음"))
            continue
        src = entry.get("source")
        if src not in sources:
            problems.append(Problem(pointer, f"rules.json sources에 없는 출처 {src!r}"))
        if src not in documents:
            problems.append(Problem(pointer, f"evidence documents에 원문 주소가 없는 출처 {src!r}"))
        if not str(entry.get("quote", "")).strip():
            problems.append(Problem(pointer, "quote가 비어 있음"))
        for rel in entry.get("derived", {}):
            if not resolve(rules, f"{pointer}{rel}" if rel else pointer)[0]:
                problems.append(Problem(f"{pointer}{rel}", "derived가 규칙에 없는 값을 가리킴"))

    for pointer, value in leaves(rules):
        found = nearest(evidence, pointer)
        if found is None:
            problems.append(Problem(pointer, f"근거 없음(값 {value})"))
            continue
        at, entry = found
        if "decision" in entry:
            continue
        labeled = labeled_sources(rules, pointer)
        if labeled and entry.get("source") not in labeled:
            problems.append(
                Problem(
                    pointer,
                    f"rules.json 출처 표시 {sorted(labeled)}와 근거 출처 {entry.get('source')!r}가 다름",
                )
            )
        rel = pointer[len(at) :]
        derived = entry.get("derived", {})
        if rel in derived:
            if not mentions(str(derived[rel]), value):
                problems.append(Problem(pointer, f"derived 식에 값 {value}가 없음"))
        elif not mentions(
            str(entry.get("quote", "")), value, bare_percent=bool(entry.get("bare_percent"))
        ):
            problems.append(Problem(pointer, f"근거 문장({at})에 값 {value}가 쓰여 있지 않음"))

    # 규제지역 목록: 숫자는 아니지만 어느 지역이 규제지역인지가 계산을 크게 바꾼다
    for i, area in enumerate(rules.get("areas", {}).get("regulated", [])):
        pointer = f"/areas/regulated/{i}"
        found = nearest(evidence, pointer)
        if found is None or "decision" in found[1]:
            problems.append(Problem(pointer, f"규제지역 {area.get('name')}의 원문 근거 없음"))
            continue
        entry = found[1]
        if area.get("source") and entry.get("source") != area["source"]:
            problems.append(
                Problem(
                    pointer,
                    f"rules.json 출처 표시 {area['source']!r}와 근거 출처 {entry.get('source')!r}가 다름",
                )
            )
        if not area_mentioned(str(area.get("name", "")), str(entry.get("quote", ""))):
            problems.append(Problem(pointer, f"근거 문장에 {area.get('name')}이 없음"))
    return problems
