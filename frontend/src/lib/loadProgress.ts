/**
 * 첫 로딩 진행률을 부드럽게(사용자 요청 2026-11-26: 단계마다 확 뛰고 멈춰 있으면 사이트가 멈춘 것 같다).
 * 0.1초마다: 지금 단계의 목표까지는 빠르게 따라가고, 목표에 닿은 뒤에도 다음 단계 직전(creep)까지 아주 천천히 계속 오른다.
 * 실제 단계가 끝나야 그 너머로 가므로 진행률이 실제보다 앞서 100이 되지는 않는다.
 */
export interface StageTarget {
  progress: number; // 이 단계가 시작되면 적어도 여기까지
  creep: number; // 기다리는 동안 천천히 다가갈 한도(다음 단계 시작값보다 작게)
}

export function nextProgress(shown: number, t: StageTarget): number {
  // 초반은 빠르게, 중후반은 조금 느리게(사용자 요청 2026-11-26): 진행률이 높을수록 따라가는 속도·기다리며 오르는 속도를 줄인다
  const pace = shown < 40 ? 1 : shown < 75 ? 0.6 : 0.35;
  if (shown < t.progress) return Math.min(t.progress, shown + Math.max(0.6 * pace, (t.progress - shown) * 0.22 * pace));
  if (shown < t.creep) return shown + (t.creep - shown) * 0.04 * pace;
  return shown;
}
