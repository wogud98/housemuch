"""대출 규칙 근거 원문 대조: rules.evidence.json의 인용 문장이 실제 공식 원문에 있는지 내려받아 확인한다.

    cd backend && uv run --with pypdf python ../scripts/check_rule_sources.py            # 받아서 대조
    cd backend && uv run --with pypdf python ../scripts/check_rule_sources.py --offline  # 받아 둔 사본으로만

- 원문 주소는 rules.evidence.json의 documents(출처 id → 주소 목록, 본문 페이지와 첨부 PDF 등). 받은 글은 .cache/rule-sources/에 둔다.
- PDF는 pypdf로, HWPX는 압축 안 XML로 글을 꺼낸다. HWP(옛 형식)는 읽지 못하니 같은 첨부의 PDF·HWPX 주소를 쓴다.
- 이미지로만 된 자료처럼 기계로 못 읽는 출처는 documents에 {"manual": "누가 언제 어떻게 확인"}을 적고 건너뛴다(보고에 따로 표시).
- 값과 인용이 맞는지(숫자가 인용에 쓰여 있는지)는 단위 테스트(tests/unit/test_rule_evidence.py)가 본다. 이 스크립트는 인용이 원문에 있는지만 본다.
규칙(rules.json)이나 근거를 바꾸면 반드시 이 스크립트를 돌려 통과시킨다(knowledge/README.md).
"""

import argparse
import hashlib
import html
import io
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.domain.rule_evidence import check, quote_found  # noqa: E402

RULES = ROOT / "knowledge" / "loan" / "rules.json"
EVIDENCE = ROOT / "knowledge" / "loan" / "rules.evidence.json"
CACHE = ROOT / ".cache" / "rule-sources"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"


def _text_of(raw: bytes, url: str) -> str:
    if raw[:5] == b"%PDF-":
        try:
            from pypdf import PdfReader
        except ImportError:
            sys.exit(
                "PDF를 읽으려면 pypdf가 필요합니다: uv run --with pypdf python ../scripts/check_rule_sources.py"
            )
        return "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(raw)).pages)
    if raw[:2] == b"PK":  # HWPX(압축 XML)
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            parts = sorted(n for n in z.namelist() if re.match(r"Contents/section\d+\.xml", n))
            xml = "".join(z.read(n).decode("utf-8", "ignore") for n in parts)
        return html.unescape(re.sub(r"<[^>]+>", " ", xml))
    if raw[:4] == b"\xd0\xcf\x11\xe0":
        raise ValueError(f"HWP(옛 형식)는 읽지 못합니다. 같은 첨부의 PDF·HWPX 주소를 쓰세요: {url}")
    t = raw.decode("utf-8", "ignore")
    t = re.sub(r"(?is)<(script|style).*?</\1>", " ", t)
    return html.unescape(re.sub(r"(?s)<[^>]+>", " ", t))


def fetch(url: str, *, offline: bool, refresh: bool) -> str:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest()[:20] + ".txt")
    if path.exists() and not refresh:
        return path.read_text(encoding="utf-8")
    if offline:
        raise FileNotFoundError(f"받아 둔 사본이 없습니다: {url}")
    if not url.startswith("https://"):
        raise ValueError(f"https 주소만 받습니다: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": UA})  # noqa: S310 - 위에서 https만 허용
    with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 - 공식 기관 주소만(documents)
        text = _text_of(r.read(), url)
    path.write_text(text, encoding="utf-8")
    return text


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--offline", action="store_true", help="받아 둔 사본으로만 대조")
    ap.add_argument("--refresh", action="store_true", help="받아 둔 사본을 무시하고 다시 받기")
    ap.add_argument("--only", help="이 포인터로 시작하는 근거만(예: /dsr)")
    ap.add_argument(
        "--evidence",
        type=Path,
        default=EVIDENCE,
        help="근거 파일(기본 knowledge/loan/rules.evidence.json)",
    )
    args = ap.parse_args()

    rules = json.loads(RULES.read_text(encoding="utf-8"))
    ev = json.loads(args.evidence.read_text(encoding="utf-8"))
    # 값·인용 맞춤(단위 테스트와 같은 검사)도 함께 본다
    value_problems = [
        p for p in check(rules, ev) if not args.only or p.pointer.startswith(args.only)
    ]
    for p in value_problems:
        print(f"✗ {p.pointer}: {p.message}")
    docs: dict[str, object] = ev["documents"]
    texts: dict[str, str] = {}
    manual: dict[str, str] = {}
    failed = len(value_problems)
    for src, spec in docs.items():
        if src not in rules["sources"]:
            print(f"✗ {src}: rules.json sources에 없는 출처")
            failed += 1
            continue
        if isinstance(spec, dict) and "manual" in spec:
            manual[src] = str(spec["manual"])
            continue
        try:
            texts[src] = "\n".join(
                fetch(u, offline=args.offline, refresh=args.refresh) for u in spec
            )  # type: ignore[union-attr]
        except Exception as e:  # noqa: BLE001 - 출처마다 실패를 모아 보고
            print(f"✗ {src}: 원문을 받지 못함 — {type(e).__name__}: {e}")
            failed += 1

    checked = skipped = 0
    for pointer, entry in ev["evidence"].items():
        if args.only and not pointer.startswith(args.only):
            continue
        if "decision" in entry:
            continue
        src = entry["source"]
        if src in manual:
            skipped += 1
            continue
        if src not in texts:
            continue
        checked += 1
        if not quote_found(entry["quote"], texts[src]):
            failed += 1
            print(f"✗ {pointer}: 인용이 원문({src})에 없음 — {entry['quote'][:80]}")
    for src, note in manual.items():
        print(f"△ {src}: 기계로 못 읽는 원문(사람·에이전트 확인 기록: {note})")
    print(f"인용 {checked}개 대조, 손 확인 출처 {len(manual)}개(인용 {skipped}개), 문제 {failed}개")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
