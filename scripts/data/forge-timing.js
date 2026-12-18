/** 대장간 연출 길이(ms). 팝업 연출과 채팅 알림 시점이 이 값을 공유합니다. */
export const FORGE_TIMING = {
  intro: 1500, strike: 1500, slowStrike: 3800, reveal: 2600,
  miracle: 3600, burst: 3400, walk: 5200,                      // 기적의 빛: 첫 망치질 뒤 빛이 차오르는 시간
  frenzyWind: 1100, frenzy: 2800, frenzyBoom: 1300 // 난타: 숨 고르기 → 난타 → 폭발
};
const T = FORGE_TIMING;
export const FORGE_TOTAL_MS = T.intro + T.strike * 2 + T.slowStrike + T.reveal;

/** 이벤트("miracle" | "frenzy" | 없음)에 따른 전체 연출 길이 */
export const forgeTotalMs = (event, failEgg = "") =>
  failEgg === "walk" ? FORGE_TOTAL_MS + T.walk
    : failEgg === "slip" ? FORGE_TOTAL_MS + 1700
    : event === "miracle" ? T.intro + T.strike + T.miracle + T.reveal
      : event === "burst" ? T.intro + Math.round(T.slowStrike * 0.93) + T.burst + T.reveal
    : event === "frenzy" ? T.intro + T.frenzyWind + T.frenzy + T.frenzyBoom + T.reveal
      : FORGE_TOTAL_MS;
