"""한국어 글 다듬기(순수 함수): 받침에 맞는 조사, 여러 항목 잇기.

되묻는 말에 "…을(를) 알려 주세요"처럼 조사를 둘 다 붙이던 문제(2026-11-27 사람 평가에서 '나쁨' 2건)를 고치려고 둔다.
"""

import re

_HANGUL_START, _HANGUL_END = 0xAC00, 0xD7A3


def _last_syllable(word: str) -> str | None:
    """끝의 괄호 설명·공백·문장부호를 빼고 마지막 한글 글자. 예: '생애최초 여부(처음 사는 집인지)' → '부'."""
    core = re.sub(r"\([^)]*\)\s*$", "", word).rstrip(" .,!?·")
    for ch in reversed(core):
        if _HANGUL_START <= ord(ch) <= _HANGUL_END:
            return ch
    return None


def has_batchim(word: str) -> bool:
    ch = _last_syllable(word)
    return ch is not None and (ord(ch) - _HANGUL_START) % 28 != 0


def object_particle(word: str) -> str:
    """을/를. 한글로 끝나지 않으면(숫자·영어) '를'."""
    return "을" if has_batchim(word) else "를"


def join_and(items: list[str]) -> str:
    """'A', 'A와 B', 'A, B와 C' — 마지막 둘은 받침에 맞춰 와/과로 잇는다."""
    if len(items) <= 1:
        return "".join(items)
    head, last = items[:-1], items[-1]
    tail = head[-1] + ("과 " if has_batchim(head[-1]) else "와 ") + last
    return ", ".join([*head[:-1], tail])
