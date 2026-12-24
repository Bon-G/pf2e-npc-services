import { ID, uid, num, fail, updateState, getActor, getPC, assertOwner, findService, flagsOf, fmtGp, physicalItems, priceCp, quantityOf, perOf, hasContents, itemCopy, registerAction, notify, setServices, getServices } from "./core.js";
import { charge, consumeBonus } from "./impression.js";
import { creditOf, gainCredit, tableRow, effectiveCredit } from "./loans.js";
import { deleteItems } from "./grant.js";

export const RARITY = ["common", "uncommon", "rare", "unique"];
export const RARITY_KO = { common: "일반", uncommon: "비범", rare: "희귀", unique: "고유" };

export function rentalLimit(service, score) {
  const row = tableRow(service.config.creditTable, score);
  return row ? { level: num(row[1]), rarity: RARITY.includes(row[2]) ? row[2] : "common" } : null;
}
export function rentalOffers(service, state, actorId, score = null) {
  const npc = game.actors.get(service.npcId);
  if (!npc) return [];
  const limit = rentalLimit(service, score ?? creditOf(state, actorId, service.npcId));
  const chosen = new Set(service.config.items ?? []);
  return physicalItems(npc).filter(i => chosen.has(i.id)).map(item => {
    const level = Number(item.system.level?.value ?? 0);
    const rarity = item.system.traits?.rarity ?? "common";
    const qty = Math.min(perOf(item), quantityOf(item));
    const allowed = !!limit && level <= limit.level && RARITY.indexOf(rarity) <= RARITY.indexOf(limit.rarity);
    return { item, level, rarity, qty, allowed, stock: quantityOf(item), feeCp: Math.ceil(priceCp(item, qty) * num(service.config.feePct) / 100) };
  });
}

export async function rent({ serviceId, actorId, itemId }, user) {
  const service = findService(serviceId, "rental");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const npc = getActor(service.npcId);
  return updateState(async state => {
    const eff = effectiveCredit(state, actor, npc.id, service.config.creditTable, "rental");
    const offer = rentalOffers(service, state, actorId, eff.boosted ? eff.score : null).find(o => o.item.id === itemId) ?? fail("대여할 수 없는 아이템입니다.");
    if (offer.stock < 1) fail("재고가 없습니다.");
    if (!offer.allowed) fail("신용이 부족합니다.");
    if (hasContents(npc, offer.item)) fail("내용물이 들어 있는 용기는 대여할 수 없습니다.");
    if (eff.boosted) state.daily[`abadarGrade:rental:${actor.id}`] = state.day;
    const boosted = consumeBonus(state, actorId, npc.id, "upgrade");
    const fee = await charge(state, actor, npc.id, boosted ? Math.round(offer.feeCp / 2) : offer.feeCp);
    const rental = {
      id: uid(), actorId, actorName: actor.name, npcId: npc.id, npcName: npc.name, serviceId, sourceId: itemId,
      itemName: offer.item.name, qty: offer.qty, feeCp: fee.paidCp, startDay: state.day,
      dueDay: state.day + Math.max(1, Math.floor(num(service.config.days, 3))), status: "active",
      creditGain: num(service.config.creditGain)
    };
    const data = itemCopy(offer.item, offer.qty);
    data.name = `${data.name} [대여]`;
    data.flags = { ...(data.flags ?? {}), [ID]: { rental: rental.id } };
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    rental.pcItemId = created.id;
    await offer.item.update({ "system.quantity": offer.stock - offer.qty });
    state.rentals.push(rental);
    await notify(actor, "아이템 대여", [`${actor.name} ← ${npc.name}: ${rental.itemName}`, `대여료 ${fee.free ? "무료" : fmtGp(rental.feeCp)}${boosted ? " (상위 보상으로 반값)" : ""} · ${rental.dueDay}일차 시작 시 자동 반납`]);
    return rental;
  });
}

/** 아이템을 NPC에게 돌려놓습니다. state는 호출자가 저장합니다. */
export async function giveBack(state, rental, early) {
  const actor = game.actors.get(rental.actorId);
  const npc = game.actors.get(rental.npcId);
  if (!actor || !npc) return null;
  const item = actor.items.find(i => flagsOf(i).rental === rental.id);
  const remaining = item ? Math.min(quantityOf(item), rental.qty) : 0;
  if (remaining > 0) {
    const source = npc.items.get(rental.sourceId);
    if (source) await source.update({ "system.quantity": quantityOf(source) + remaining });
    else {
      const [restored] = await npc.createEmbeddedDocuments("Item", [{ ...itemCopy(item, remaining), name: rental.itemName }]);
      const services = getServices();
      const s = services.find(x => x.id === rental.serviceId || (x.aliases ?? []).includes(rental.serviceId));
      const key = s?.type === "guild" ? "rental_items" : "items";
      if (s) { s.config[key] = [...(s.config[key] ?? []), restored.id]; await setServices(services); }
    }
  }
  if (item) await deleteItems(actor, [item]);
  const complete = remaining >= rental.qty;
  rental.status = complete ? (early ? "returned" : "expired") : "lost";
  rental.closedDay = state.day;
  const gained = early && complete ? gainCredit(state, rental.actorId, rental.npcId, rental.creditGain) : 0;
  const how = !complete ? "일부 또는 전부가 사라진 상태로 종료" : early ? "반납" : "기간 만료로 자동 반납";
  return { actor, gained, text: `${actor.name}: '${rental.itemName}' ${how}${gained ? ` (신용 +${gained})` : ""}` };
}

export const RENTAL_STATUS = { active: "대여 중", returned: "조기 반납", expired: "자동 반납", lost: "분실·소모" };

async function returnAction({ rentalId }, user) {
  return updateState(async state => {
    const rental = state.rentals.find(r => r.id === rentalId && r.status === "active") ?? fail("대여 기록이 없습니다.");
    assertOwner(getPC(rental.actorId), user);
    const result = await giveBack(state, rental, state.day < rental.dueDay);
    if (!result) fail("액터가 없어 반납할 수 없습니다.");
    await notify(result.actor, "아이템 반납", result.text);
    return rental;
  });
}

export function registerRentalActions() {
  registerAction("rental.rent", rent);
  registerAction("rental.return", returnAction);
  registerAction("rental.delete", ({ rentalId }) => updateState(s => { s.rentals = s.rentals.filter(r => r.id !== rentalId || r.status === "active"); }), { gm: true });
}
