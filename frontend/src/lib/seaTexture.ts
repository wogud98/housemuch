/**
 * 바다 물결무늬(코스틱): 깊은 청록 바탕 위에 빛줄기가 셀 경계를 따라 일렁이는 무늬(사용자 참고 이미지의 느낌, 2026-11-23).
 * 참고 이미지(유료 스톡)는 쓰지 않고 직접 계산해 만든다. 256×256 한 장, 가장자리가 이어져(타일) 바다에 반복해 깐다.
 * 브라우저가 처음 한 번만 계산하고(약 수십 ms), 움직이지 않아 그리기 부담이 거의 없다.
 *
 * 방법: 무작위 점(시드 고정)으로 보로노이 셀을 만들고, 가장 가까운 점과 두 번째로 가까운 점의 거리 차가
 * 작은 곳(셀 경계)을 밝게 칠한다. 거리는 원환(가장자리 이어짐)으로 재서 타일 이음매가 보이지 않는다.
 */

export const SEA_BASE = [15, 142, 166] as const; // #0f8ea6
const LIGHT = [92, 225, 240] as const; // 빛줄기(밝은 시안)

/** 같은 시드면 같은 무늬(화면마다 바다가 달라 보이지 않게). */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** 원환 보로노이: (x, y)에서 가장 가까운 점·두 번째 점까지 거리. 가장자리가 이어지도록 거리를 감아서 잰다. */
function nearest2(x: number, y: number, pts: readonly (readonly [number, number])[], size: number): [number, number] {
  let d1 = Infinity;
  let d2 = Infinity;
  for (const [px, py] of pts) {
    let dx = Math.abs(x - px) % size;
    let dy = Math.abs(y - py) % size;
    if (dx > size / 2) dx = size - dx;
    if (dy > size / 2) dy = size - dy;
    const d = dx * dx + dy * dy;
    if (d < d1) {
      d2 = d1;
      d1 = d;
    } else if (d < d2) d2 = d;
  }
  return [Math.sqrt(d1), Math.sqrt(d2)];
}

export function seaPattern(size = 256, cells = 110, seed = 7): { width: number; height: number; data: Uint8ClampedArray } {
  const rand = rng(seed);
  const fine = Array.from({ length: cells }, () => [rand() * size, rand() * size] as const);
  const broad = Array.from({ length: Math.max(6, Math.round(cells / 5)) }, () => [rand() * size, rand() * size] as const);
  const data = new Uint8ClampedArray(size * size * 4);
  const tau = (2 * Math.PI) / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 좌표를 사인파로 휘어 경계선을 구불구불하게(주기가 size의 약수라 이음매가 없다)
      const wx = x + 4 * Math.sin(y * tau * 3) + 2 * Math.sin((x + y) * tau * 5);
      const wy = y + 4 * Math.sin(x * tau * 2) + 2 * Math.sin((x - y) * tau * 4);
      const [f1, f2] = nearest2(wx, wy, fine, size);
      const [b1, b2] = nearest2(wx, wy, broad, size);
      // 가는 빛줄기 + 넓고 흐린 빛 무늬. 최대 세기를 낮춰 은은하게
      const edge = Math.min(Math.exp(-(f2 - f1) / 1.6) * 0.42 + Math.exp(-(b2 - b1) / 6) * 0.18, 0.6);
      const depth = Math.min(b1 / (size / Math.sqrt(broad.length)), 1) * 0.14; // 큰 셀 안쪽은 살짝 깊게
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const base = SEA_BASE[c] * (1 - depth);
        data[i + c] = Math.round(base + (LIGHT[c] - base) * edge);
      }
      data[i + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}
