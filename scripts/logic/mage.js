// 마법사 서비스: 주문 걸어주기(효과 부여) / 가르쳐주기(주문 목록에 추가)
import { ID, num, rows, clamp, fail, updateState, getConfig, getActor, getPC, assertOwner, findService, levelOf, toCp, fmtGp, registerAction, notify } from "./core.js";
import { charge, priceFactor, useImpression } from "./impression.js";

export const SPELL_PACK = "pf2e.spells-srd";
export const EFFECT_PACK = "pf2e.spell-effects";
const RARITY = ["common", "uncommon", "rare", "unique"];

/** 압축 문서/인덱스 항목에서 필요한 값만 뽑습니다. */
export function summarizeSpell(e) {
  const traits = e.system?.traits?.value ?? [];
  return {
    uuid: e.uuid, name: e.name, img: e.img, rank: Number(e.system?.level?.value ?? 1), cantrip: traits.includes("cantrip"),
    rarity: e.system?.traits?.rarity ?? "common", traditions: e.system?.traits?.traditions ?? [],
    ritual: !!e.system?.ritual || e.system?.category?.value === "ritual", focus: e.system?.category?.value === "focus" || traits.includes("focus")
  };
}
let spellCache = null, effectCache = null;
export async function spellList() {
  if (spellCache) return spellCache;
  const pack = game.packs?.get(SPELL_PACK);
  if (!pack) return [];
  const index = await pack.getIndex({ fields: ["system.level.value", "system.traits.value", "system.traits.rarity", "system.traits.traditions", "system.category.value", "system.ritual"] });
  spellCache = [...index].map(summarizeSpell);
  return spellCache;
}
export const mageRankLimit = (service, npc) => {
  const m = num(service.config.maxRank, -1);
  return m >= 0 ? Math.min(10, m) : Math.min(10, Math.ceil(levelOf(npc) / 2));
};
/** 이 마법사가 다룰 수 있는 주문인가 → { ok, reason } */
export function offered(service, npc, spell) {
  const c = service.config;
  if (spell.ritual || spell.focus) return { ok: false, reason: "의식·집중 주문은 다루지 않습니다." };
  if (!spell.cantrip && spell.rank > mageRankLimit(service, npc)) return { ok: false, reason: "이 마법사에게는 너무 높은 랭크입니다." };
  if (RARITY.indexOf(spell.rarity) > RARITY.indexOf(c.maxRarity ?? "common")) return { ok: false, reason: "다루지 않는 희귀도입니다." };
  if (c.tradition && c.tradition !== "any" && !spell.traditions.includes(c.tradition)) return { ok: false, reason: "다루지 않는 전통입니다." };
  return { ok: true };
}
/** 걸어주기 가격(동화). 표에 없는 랭크는 가장 가까운 낮은 랭크 값을 씁니다. */
export function castPriceCp(service, spell) {
  const table = rows(service.config.castTable).map(r => [num(r[0]), num(r[1])]).sort((a, b) => a[0] - b[0]);
  const rank = spell.cantrip ? 0 : spell.rank;
  const row = [...table].reverse().find(r => r[0] <= rank) ?? table[0];
  return toCp(row?.[1] ?? 0);
}
export const teachPriceCp = (service, spell) => Math.round(castPriceCp(service, spell) * Math.max(1, num(service.config.teachMult, 5)));
export async function searchSpells(service, npc, query, limit = 40) {
  const q = String(query ?? "").trim().toLowerCase();
  const all = await spellList();
  return all.filter(s => offered(service, npc, s).ok && (!q || s.name.toLowerCase().includes(q)))
    .sort((a, b) => (a.cantrip ? 0 : a.rank) - (b.cantrip ? 0 : b.rank) || a.name.localeCompare(b.name, "ko")).slice(0, limit);
}

/* ---------- 가르쳐주기: 배울 수 있는 주문 목록 ---------- */
export function learnEntries(pc) {
  const list = pc.spellcasting?.contents ?? [...(pc.spellcasting ?? [])];
  return list.map(e => ({
    id: e.id, name: e.name, tradition: e.tradition ?? e.system?.tradition?.value ?? "",
    kind: e.system?.prepared?.value ?? (e.isPrepared ? "prepared" : e.isSpontaneous ? "spontaneous" : "")
  })).filter(e => ["prepared", "spontaneous"].includes(e.kind));
}
export const pcRankLimit = pc => Math.ceil(levelOf(pc) / 2);
export function learnCheck(pc, entry, spell) {
  if (!entry) return { ok: false, reason: "주문을 추가할 시전 목록이 없습니다." };
  if (!spell.traditions.includes(entry.tradition)) return { ok: false, reason: "이 목록의 전통과 맞지 않습니다." };
  if (!spell.cantrip && spell.rank > pcRankLimit(pc)) return { ok: false, reason: "아직 쓸 수 없는 랭크입니다." };
  if (pc.items.some(i => i.type === "spell" && i.system?.location?.value === entry.id && i.name === spell.name)) return { ok: false, reason: "이미 알고 있는 주문입니다." };
  return { ok: true };
}

/* ---------- 걸어주기: 주문 효과 아이템 찾기 ---------- */
async function findEffect(name) {
  const pack = game.packs?.get(EFFECT_PACK);
  if (!pack) return null;
  effectCache ??= [...(await pack.getIndex())].map(e => ({ name: e.name, uuid: e.uuid }));
  const lower = name.toLowerCase();
  const hits = effectCache.filter(e => e.name.toLowerCase().endsWith(lower) || e.name.toLowerCase().includes(`: ${lower}`) || e.name.toLowerCase().includes(`:${lower}`));
  hits.sort((a, b) => a.name.length - b.name.length);
  return hits[0] ?? null;
}

async function mageUse({ serviceId, actorId, uuid, mode, entryId }, user) {
  const service = findService(serviceId, "mage");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId), c = service.config;
  if (mode === "cast" ? !c.cast : mode === "teach" ? !c.teach : true) fail("제공하지 않는 서비스입니다.");
  const doc = await fromUuid(uuid);
  if (!doc || doc.type !== "spell") fail("주문을 찾을 수 없습니다.");
  const spell = summarizeSpell({ uuid, name: doc.name, img: doc.img, system: doc.system });
  const ok = offered(service, npc, spell);
  if (!ok.ok) fail(ok.reason);
  let entry = null;
  if (mode === "teach") {
    const entries = learnEntries(pc);
    entry = entryId ? entries.find(e => e.id === entryId) : entries.find(e => learnCheck(pc, e, spell).ok);
    const lc = learnCheck(pc, entry, spell);
    if (!lc.ok) fail(lc.reason);
  }
  const effectRef = mode === "cast" ? await findEffect(doc.name) : null;
  return updateState(async state => {
    const limit = Math.floor(num(c.dailyLimit));
    const key = `mage:${pc.id}:${npc.id}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    if (limit > 0 && used >= limit) fail("오늘은 더 이상 이 마법사의 도움을 받을 수 없습니다.");
    const price = mode === "cast" ? castPriceCp(service, spell) : teachPriceCp(service, spell);
    const paid = await charge(state, pc, npc.id, price);
    let result = "";
    if (mode === "teach") {
      const data = doc.toObject();
      delete data._id;
      data.system.location = { value: entry.id };
      await pc.createEmbeddedDocuments("Item", [data]);
      result = `${entry.name}에 '${doc.name}' 주문을 배웠습니다.`;
    } else {
      let applied = "";
      if (effectRef) {
        const effect = await fromUuid(effectRef.uuid);
        if (effect) { await pc.createEmbeddedDocuments("Item", [effect.toObject()]); applied = `효과 '${effect.name}'이(가) 적용되었습니다.`; }
      }
      result = applied || "자동으로 적용할 효과가 없는 주문입니다. 결과는 GM이 판정해 주세요.";
    }
    state.daily[key] = { day: state.day, count: used + 1 };
    useImpression(state, pc.id, npc.id);
    const verb = mode === "cast" ? "걸어 주었습니다" : "가르쳐 주었습니다";
    await ChatMessage.create({
      content: `<div class="npcs-chat"><h3>${mode === "cast" ? "주문 걸어주기" : "주문 가르치기"}</h3><p>${npc.name}이(가) ${pc.name}에게 @UUID[${uuid}]{${doc.name}} (${spell.cantrip ? "캔트립" : `${spell.rank}랭크`}) 주문을 ${verb}.</p><p>${paid.free ? "대가는 받지 않았습니다." : `대가 ${fmtGp(paid.paidCp)}`}</p><p>${result}</p></div>`,
      speaker: { alias: "NPC 서비스" }
    });
    return { name: doc.name, result, paidCp: paid.paidCp, free: paid.free };
  });
}

export function registerMageActions() { registerAction("mage.use", mageUse); }
export { priceFactor };
