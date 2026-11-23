"""지식 번들(knowledge/, OKF v0.2) 문서 해석과 조각내기(ADR-0004). 순수 로직(파일·DB·네트워크 없음).

- 문서 = YAML 머리말(--- … ---) + Markdown 본문. 머리말에서 type·title·status·verified·시행 기간·stale_after를 읽는다.
- 조각: 본문의 "# 제목" 절마다 한 조각. 절이 길면(MAX_CHUNK_CHARS) 문단(빈 줄·①② 항) 경계에서 나눈다.
  조각마다 문서 제목과 절 이름을 앞에 붙여, 조각만 봐도 무슨 내용인지 알게 한다(검색 정확도).
- 챗봇 근거로 쓸 수 있는 문서: status가 stable이고 verified에 human: 확인이 있는 것.
"""

import hashlib
import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

import yaml

MAX_CHUNK_CHARS = 1500


@dataclass(frozen=True)
class KnowledgeDoc:
    path: str  # knowledge/ 아래 경로
    doc_type: str
    title: str
    status: str
    human_verified: bool
    effective_from: date | None
    effective_to: date | None
    stale_after: datetime | None
    body: str


@dataclass(frozen=True)
class Chunk:
    index: int
    content: str
    content_hash: str


class KnowledgeFormatError(ValueError):
    pass


def _as_date(v: Any) -> date | None:
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    return date.fromisoformat(str(v))


def _as_datetime(v: Any) -> datetime | None:
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        return v
    return datetime.fromisoformat(str(v))


def _human_verified(v: Any) -> bool:
    """사람이 직접 확인했거나(by: human:…), 사람이 맡겨 에이전트가 확인한(delegated_by: human:…) 기록이 있는가.
    위임 확인은 누가 맡기고 누가 했는지 기록에 그대로 남는다(ADR-0004 2026-11-24 보완)."""
    items = v if isinstance(v, list) else [v] if v else []
    return any(
        isinstance(i, dict)
        and (
            str(i.get("by", "")).startswith("human:")
            or str(i.get("delegated_by", "")).startswith("human:")
        )
        for i in items
    )


def parse_doc(path: str, text: str) -> KnowledgeDoc:
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, flags=re.S)
    if not m:
        raise KnowledgeFormatError(f"{path}: 머리말(--- … ---)이 없습니다")
    meta = yaml.safe_load(m.group(1)) or {}
    if not meta.get("type"):
        raise KnowledgeFormatError(f"{path}: type이 없습니다(OKF 필수)")
    return KnowledgeDoc(
        path=path,
        doc_type=str(meta["type"]),
        title=str(meta.get("title") or path),
        status=str(meta.get("status") or "draft"),
        human_verified=_human_verified(meta.get("verified")),
        effective_from=_as_date(meta.get("effective_from")),
        effective_to=_as_date(meta.get("effective_to")),
        stale_after=_as_datetime(meta.get("stale_after")),
        body=m.group(2).strip(),
    )


def _split_long(text: str, limit: int) -> list[str]:
    parts = [p for p in re.split(r"\n\s*\n|\n(?=[①-⑩])", text) if p.strip()]
    out: list[str] = []
    buf = ""
    for p in parts:
        if buf and len(buf) + len(p) + 1 > limit:
            out.append(buf)
            buf = p
        else:
            buf = f"{buf}\n{p}" if buf else p
    if buf:
        out.append(buf)
    return out


def chunk_doc(doc: KnowledgeDoc, limit: int = MAX_CHUNK_CHARS) -> list[Chunk]:
    sections = re.split(r"\n(?=# )", "\n" + doc.body)
    texts: list[str] = []
    for sec in sections:
        sec = sec.strip()
        if not sec:
            continue
        head, _, rest = sec.partition("\n")
        name = head.lstrip("# ").strip() if head.startswith("#") else ""
        content = rest if head.startswith("#") else sec
        for piece in _split_long(content.strip(), limit) if content.strip() else []:
            texts.append(f"{doc.title}\n[{name}]\n{piece}" if name else f"{doc.title}\n{piece}")
    return [Chunk(i, t, hashlib.sha256(t.encode()).hexdigest()) for i, t in enumerate(texts)]


def usable_as_evidence(doc: KnowledgeDoc, on: date) -> bool:
    """챗봇 답변 근거로 쓸 수 있나: stable + 사람 확인 + 시행 기간 안."""
    if doc.status != "stable" or not doc.human_verified:
        return False
    if doc.effective_from and on < doc.effective_from:
        return False
    return not (doc.effective_to and on > doc.effective_to)
