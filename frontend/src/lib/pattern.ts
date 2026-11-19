/**
 * "데이터 부족" 빗금 무늬 이미지를 코드로 만든다(외부 이미지 파일 없이).
 * MapLibre의 map.addImage에 넣어 fill-pattern으로 쓴다.
 */
export function stripePattern(color: string, size = 8): { width: number; height: number; data: Uint8Array } {
  const data = new Uint8Array(size * size * 4);
  const [r, g, b] = hexToRgb(color);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 오른쪽 위로 올라가는 대각선(x + y가 size의 배수 근처)만 칠한다. 이어 붙이면 끊김 없는 빗금이 된다.
      const on = (x + y) % size === 0 || (x + y + 1) % size === 0;
      const i = (y * size + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = on ? 170 : 0;
    }
  }
  return { width: size, height: size, data };
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
