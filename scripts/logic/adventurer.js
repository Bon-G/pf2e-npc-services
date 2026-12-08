// 모험가 서비스: 매일 제시하는 희귀한 아이템과 PC의 아이템 1:1 교환
import { ID, uid, num, fail, updateState, getActor, getPC, assertOwner, findService, flagsOf, fmtGp, physicalItems, priceCp, quantityOf, hasContents, itemCopy, registerAction, notify } from "./core.js";
import { RARITY, RARITY_KO } from "./rentals.js";
import { deleteItems } from "./grant.js";
import { useImpression } from "./impression.js";
import { seeded, pickDistinct } from "./talk-text.js";

export const rarityOf = item => item.system?.traits?.rarity ?? "common";
export const levelOfItem = item => Number(item.system?.level?.value ?? 0);
export { RARITY_KO };

/** 오늘의 제시품 (하루 한 번 정해 저장). state는 updateState 안의 것 */
export function ensureOffers(state, service) {
  const key = `adv:${service.id}`;
  const rec = state.daily[key];
  if (rec?.day === state.day) return rec;
  const npc = getActor(service.npcId);
  const min = Math.max(1, RARITY.indexOf(service.config.minRarity ?? "uncommon"));
  const pool = physicalItems(npc).filter(i => RARITY.indexOf(rarityOf(i)) >= min && quantityOf(i) >= 1 && priceCp(i, 1) > 0 && !hasContents(npc, i));
  const picks = pickDistinct(pool.map(i => i.id), Math.max(1, Math.floor(num(service.config.count, 3))), seeded(`${service.id}|${state.day}`));
  return (state.daily[key] = { day: state.day, offers: picks, taken: [] });
}
export const todaysOffers = (state, service) => {
  const rec = state.daily[`adv:${service.id}`];
  if (rec?.day !== state.day) return null;
  const npc = game.actors.get(service.npcId);
  return rec.offers.filter(id => !rec.taken.includes(id)).map(id => npc?.items.get(id)).filter(Boolean);
};

/** 내놓는 아이템이 조건에 맞는지: (희귀도 또는 가격이 더 높고) 레벨이 같거나 높아야 합니다. */
export function tradeCheck(offer, mine) {
  const rarityHigher = RARITY.indexOf(rarityOf(mine)) > RARITY.indexOf(rarityOf(offer));
  const priceHigher = priceCp(mine, 1) > priceCp(offer, 1);
  const levelOk = levelOfItem(mine) >= levelOfItem(offer);
  const reason = !(rarityHigher || priceHigher) ? "희귀도나 가격이 더 높아야 합니다." : !levelOk ? "아이템 레벨이 제시품보다 낮습니다." : "";
  return { ok: !reason, reason, rarityHigher, priceHigher, levelOk };
}
export const tradeCandidates = pc => physicalItems(pc).filter(i => {
  const f = flagsOf(i);
  return !f.collateral && !f.rental && !f.locked && f.kind !== "contract" && !hasContents(pc, i) && priceCp(i, 1) > 0 && quantityOf(i) >= 1;
});

async function offers({ serviceId }) {
  const service = findService(serviceId, "adventurer");
  return updateState(state => { const rec = ensureOffers(state, service); return { day: rec.day, offers: rec.offers.filter(id => !rec.taken.includes(id)) }; });
}
async function trade({ serviceId, actorId, offerId, itemId }, user) {
  const service = findService(serviceId, "adventurer");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId);
  return updateState(async state => {
    const rec = ensureOffers(state, service);
    if (!rec.offers.includes(offerId) || rec.taken.includes(offerId)) fail("오늘 제시하지 않았거나 이미 교환된 물건입니다.");
    const offer = npc.items.get(offerId) ?? fail("모험가가 그 물건을 더 이상 갖고 있지 않습니다.");
    const mine = tradeCandidates(pc).find(i => i.id === itemId) ?? fail("교환에 내놓을 수 없는 아이템입니다.");
    const check = tradeCheck(offer, mine);
    if (!check.ok) fail(check.reason);
    const gotName = offer.name, gaveName = mine.name;
    await pc.createEmbeddedDocuments("Item", [itemCopy(offer, 1)]);
    await npc.createEmbeddedDocuments("Item", [itemCopy(mine, 1)]);
    for (const [owner, item] of [[npc, offer], [pc, mine]]) {
      if (quantityOf(item) > 1) await item.update({ "system.quantity": quantityOf(item) - 1 });
      else await deleteItems(owner, [item]);
    }
    rec.taken.push(offerId);
    useImpression(state, pc.id, npc.id);
    await notify(pc, "아이템 교환", [`${pc.name} ↔ ${npc.name}`, `내준 것: ${gaveName}`, `받은 것: ${gotName}`]);
    return { got: gotName, gave: gaveName };
  });
}

export function registerAdventurerActions() {
  registerAction("adv.offers", offers);
  registerAction("adv.trade", trade);
}
