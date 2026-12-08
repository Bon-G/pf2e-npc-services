// 인상도: PC가 NPC에게 받은 호감(-100~100). 상황(호재/흉재)에 따른 가격, 색다른 화제 보상(무료·상위 보상)도 여기서 처리합니다.
import { ID, num, clamp, getConfig, getActor, takeCp, fmtGp, notify, list } from "./core.js";

export const impressionOf = (state, actorId, npcId) => state.impression[actorId]?.[npcId] ?? 0;
export function addImpression(state, actorId, npcId, delta) {
  const m = (state.impression[actorId] ??= {});
  m[npcId] = clamp((m[npcId] ?? 0) + Math.round(delta), -100, 100);
  return m[npcId];
}
export const IMPRESSION_STEPS = [[-60, "적대"], [-20, "경계"], [10, "낯섦"], [40, "호의"], [75, "친밀"], [101, "신뢰"]];
export const impressionLabel = v => IMPRESSION_STEPS.find(([max]) => v < max)?.[1] ?? "신뢰";

/* ---------- 상황(외부적 요인) ---------- */
export const SITUATIONS = { normal: "평범함", good: "호재", bad: "흉재" };
export const situationOf = (npc, cfg = getConfig()) => npc?.getFlag?.(ID, "situation") || cfg.situation || "normal";
/** 상황에 따른 가격 배율. 설정 'situationPrice'는 호재,평범,흉재 순(%) */
export function priceFactor(npc, cfg = getConfig()) {
  const [good, normal, bad] = list(cfg.situationPrice).map(v => v || 100);
  return ({ good, normal, bad }[situationOf(npc, cfg)] ?? 100) / 100;
}

/* ---------- 다음 서비스 보너스 (색다른 화제 보상) ---------- */
export const bonusOf = (state, actorId, npcId) => state.bonus[actorId]?.[npcId] ?? "";
export function setBonus(state, actorId, npcId, kind) {
  (state.bonus[actorId] ??= {})[npcId] = kind;
}
export function consumeBonus(state, actorId, npcId, kind) {
  if (bonusOf(state, actorId, npcId) !== kind) return false;
  delete state.bonus[actorId][npcId];
  return true;
}

/** 인상도에 따른 무료 확률(%) */
export const freeChance = (impression, cfg = getConfig()) => clamp(impression, 0, 100) / 100 * num(cfg.impressionFreeMax);

/**
 * 서비스 요금을 받습니다(대출은 쓰지 않음). 무료가 되면 0, 아니면 상황 배율을 적용한 금액을 차감합니다.
 * state는 updateState 안의 것을 넘겨야 합니다.
 */
export async function charge(state, actor, npcId, cp, { rng = Math.random } = {}) {
  if (cp <= 0) return { paidCp: 0, free: "" };
  const npc = getActor(npcId), cfg = getConfig();
  const price = Math.round(cp * priceFactor(npc, cfg));
  let free = "";
  if (consumeBonus(state, actor.id, npcId, "free")) free = "색다른 화제의 보상";
  else if (rng() * 100 < freeChance(impressionOf(state, actor.id, npcId), cfg)) free = `${npc.name}의 호의`;
  if (free) {
    await notify(actor, "서비스 무료", [`${actor.name}: ${free}으로 ${fmtGp(price)}을(를) 받지 않았습니다.`]);
    return { paidCp: 0, free };
  }
  await takeCp(actor, price);
  useImpression(state, actor.id, npcId);
  return { paidCp: price, free: "" };
}
/** 서비스를 이용했을 때 인상도가 조금 오릅니다(PC·NPC당 하루 1회). */
export function useImpression(state, actorId, npcId, cfg = getConfig()) {
  const key = `impression-use:${actorId}:${npcId}`;
  if (state.daily[key] === state.day || num(cfg.impressionPerUse) <= 0) return;
  state.daily[key] = state.day;
  addImpression(state, actorId, npcId, num(cfg.impressionPerUse));
}
