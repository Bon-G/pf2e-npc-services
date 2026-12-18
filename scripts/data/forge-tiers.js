// 강화 단계: 1(무효과) ~ 9(최대), 10(초월). 아이템 이름에 단계별 빛이 납니다.
export const TIER_MAX = 9, TIER_TRANSCEND = 10;
export const TIERS = [
  null,
  { n: 1, name: "무효과", color: "" },
  { n: 2, name: "회색", color: "#b8bcc4" },
  { n: 3, name: "보라색", color: "#a65df2" },
  { n: 4, name: "남색", color: "#4f5fe0" },
  { n: 5, name: "파란색", color: "#3d9cf5" },
  { n: 6, name: "초록색", color: "#3fd16a" },
  { n: 7, name: "노란색", color: "#f2d63a" },
  { n: 8, name: "주황색", color: "#f59a2e" },
  { n: 9, name: "빨간색", color: "#ff4545" },
  { n: 10, name: "흰색", color: "#ffffff" }
];
export const tierInfo = n => TIERS[Math.min(TIER_TRANSCEND, Math.max(1, Math.floor(Number(n) || 1)))];
export const tierLabel = n => `${tierInfo(n).n}단계 (${tierInfo(n).name})`;
