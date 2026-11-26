"use client";

import Presence from "@/components/Presence";
import { useEffect, useId, useRef, useState } from "react";

import { fetchSearch, type SearchItem } from "@/lib/api";

const DEBOUNCE_MS = 250; // 입력이 멈춘 뒤에만 요청한다(글자마다 요청하지 않게)
const MIN_LENGTH = 2; // backend app/domain/search.py MIN_QUERY_LENGTH와 같다

/**
 * 동네·단지 검색창 (WAI-ARIA combobox 패턴).
 * 키보드: ↑↓ 후보 이동, Enter 선택, Esc 닫기.
 */
export default function SearchBox({ onSelect }: { onSelect: (item: SearchItem) => void }) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ q: string; items: SearchItem[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const compact = query.replace(/\s/g, "");
  const items = result?.q === compact ? result.items : [];
  const searching = compact.length >= MIN_LENGTH && result?.q !== compact;

  useEffect(() => {
    if (compact.length < MIN_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchSearch(compact, { signal: controller.signal })
        .then((found) => {
          setResult({ q: compact, items: found });
          setActive(0);
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ q: compact, items: [] });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort(); // 새로 입력하면 이전 요청은 버린다(늦게 온 옛 결과가 덮어쓰지 않게)
    };
  }, [compact]);

  const choose = (item: SearchItem) => {
    onSelect(item);
    setQuery(item.name);
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showList = open && compact.length >= MIN_LENGTH;

  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={`${listId}-input`} className="sr-only">
        동네 또는 단지 검색
      </label>
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="동네·단지 검색 (예: 봉명동, 도안 우미린)"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)} // 목록 클릭이 먼저 처리되게 잠깐 기다린다
        onKeyDown={onKeyDown}
        className="h-[34px] w-full rounded-[10px] bg-[rgba(118,118,128,0.12)] px-3 text-[15px] text-[#1d1d1f] placeholder:text-[#8e8e93] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff]"
      />
      {/* 검색 결과 목록: 들어오고 나가는 움직임(Presence, 2026-11-26) */}
      <Presence
        value={showList || null}
        render={(_, cls) => (
        <ul
          id={listId}
          role="listbox"
          aria-label="검색 결과"
          className={`hm-sheet ${cls} absolute inset-x-0 top-full z-10 mt-2 max-h-80 overflow-y-auto py-1 text-sm text-[#1d1d1f]`}
        >
          {searching && <li className="px-3 py-2 text-[#6e6e73]">찾는 중…</li>}
          {!searching && items.length === 0 && <li className="px-3 py-2 text-[#6e6e73]">결과가 없습니다</li>}
          {items.map((item, i) => (
            <li
              key={`${item.kind}-${item.code}-${item.name}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} // 입력창 blur보다 먼저 선택되게
              onClick={() => choose(item)}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-[rgba(10,132,255,0.10)]" : ""}`}
            >
              <span className="block truncate">
                {item.name}
                {item.kind === "complex" && <span className="ml-1.5 text-xs text-[#0066cc]">단지</span>}
              </span>
              <span className="block truncate text-xs text-[#6e6e73]">{item.subtitle}</span>
            </li>
          ))}
        </ul>
        )}
      />
    </div>
  );
}
