// 대장간 촉매: 강화 확률에 영향을 주는 아이템. 재료(액션을 옮겨 올 아이템)와는 별개의 칸에 넣습니다.
// - 등급 촉매: 최하급 +5%p, 하급 +10, 중급 +15, 상급 +20, 최상급 +25 (등급이 오를 때마다 5%p)
// - 창조 신앙 성유물 촉매: 등급 효과(또는 감소)에 더해 특수 효과가 붙습니다.
export const CATALYST_TIERS = ["최하급", "하급", "중급", "상급", "최상급"];
export const tierBonus = tier => 5 * tier; // tier 1~5

/** 성유물 촉매. tiers[4]=상급, tiers[5]=최상급. bonus는 확률 증감(%p), great는 대성공 확률 증가(%p) */
export const RELIC_CATALYSTS = {
  abadar: {
    name: "아바다르", icon: "fa-landmark", img: "icons/svg/coins.svg",
    tiers: {
      4: { bonus: tierBonus(4), protect: true, text: "상급 확률 증가(+20%p) · 장비 파괴를 막아 줍니다." },
      5: { sure: true, text: "이번 강화의 성공을 확정으로 만듭니다." }
    }
  },
  shelyn: {
    name: "셸린", icon: "fa-palette", img: "icons/svg/sun.svg",
    tiers: {
      4: { bonus: -tierBonus(3), great: 10, text: "중급 확률 감소(-15%p) · 대성공 확률 +10%p." },
      5: { bonus: -tierBonus(2), boost: 1, text: "하급 확률 감소(-10%p) · 성공하면 무작위 능력치 하나가 절반 상승합니다." }
    }
  },
  torag: {
    name: "토라그", icon: "fa-fire-flame-curved", img: "icons/svg/fire.svg",
    tiers: {
      4: { bonus: tierBonus(5), extraUse: 1, text: "최상급 확률 증가(+25%p) · 부여하려는 액션 횟수가 추가로 1 늘어납니다." },
      5: { bonus: tierBonus(5), transcend: true, secret: true, text: "강화 단계를 초월해 한 번 더 강화할 수 있습니다 (빨간색 9단계 → 흰색 10단계)." }
    }
  }
};

const NAME_RE = /(최상급|상급|중급|하급|최하급)\s*촉매|촉매\s*[\(\[]?\s*(최상급|상급|중급|하급|최하급)/;
/** 아이템이 촉매라면 { tier, relic, name }, 아니면 null (플래그 우선, 이름에 '○○급 촉매'가 있으면 등급 촉매로 인정) */
export function catalystInfo(item, flags = {}) {
  const f = flags.forgeCatalyst;
  if (f?.tier >= 1 && f.tier <= 5) return { tier: f.tier, relic: f.relic ?? "", label: catalystLabel(f.tier, f.relic) };
  const m = NAME_RE.exec(item?.name ?? "");
  if (m) { const tier = CATALYST_TIERS.indexOf(m[1] ?? m[2]) + 1; if (tier) return { tier, relic: "", label: catalystLabel(tier, "") }; }
  return null;
}
export const catalystLabel = (tier, relic) => relic && RELIC_CATALYSTS[relic] ? `${RELIC_CATALYSTS[relic].name}의 ${CATALYST_TIERS[tier - 1]} 성유물` : `${CATALYST_TIERS[tier - 1]} 촉매`;

/** 촉매가 주는 효과 모음 */
export function catalystEffects(info) {
  if (!info) return { bonus: 0, great: 0, protect: false, sure: false, extraUse: 0, boost: 0, transcend: false, secret: false, text: "" };
  const r = info.relic ? RELIC_CATALYSTS[info.relic]?.tiers?.[info.tier] : null;
  if (r) return { bonus: 0, great: 0, protect: false, sure: false, extraUse: 0, boost: 0, transcend: false, secret: false, ...r };
  return { bonus: tierBonus(info.tier), great: 0, protect: false, sure: false, extraUse: 0, boost: 0, transcend: false, secret: false, text: `성공 확률 +${tierBonus(info.tier)}%p` };
}
