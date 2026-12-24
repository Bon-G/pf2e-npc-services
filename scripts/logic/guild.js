// 모험가 조합 멤버십: 신용 점수에 따라 등급이 정해지고, 등급 혜택으로 매일 체력 회복 물약을 받습니다.
import { ID, num, rows, fail, updateState, getActor, getPC, assertOwner, findService, registerAction, notify, getState, getServices, toCp, fmtGp, walletCp, takeCp, levelOf } from "./core.js";
import { creditOf, groupOf, tableRow } from "./loans.js";
import { WEALTH_TABLE } from "../data/defaults.js";

const PACK = "pf2e.equipment-srd";
export const POTIONS = {
  minor: ["minor-healing-potion", "Minor Healing Potion", "최하급 체력 회복 물약"],
  lesser: ["lesser-healing-potion", "Lesser Healing Potion", "하급 체력 회복 물약"],
  moderate: ["moderate-healing-potion", "Moderate Healing Potion", "중급 체력 회복 물약"],
  greater: ["greater-healing-potion", "Greater Healing Potion", "상급 체력 회복 물약"],
  major: ["major-healing-potion", "Major Healing Potion", "최상급 체력 회복 물약"]
};

export const TEAMS = { basic: "기본 모험가 조합 구조대", pro: "전문 모험가 조합 구조대", elite: "특급 모험가 조합 구조대" };
export const PERKS = { none: "", random: "무작위 소모품", choose: "지정 소모품" };
/** 등급표 한 줄: 필요 신용:등급명:물약:물약 수(1~3):구조 확률%:구조대(basic|pro|elite):소모품 혜택(none|random|choose) */
export function ranksOf(service) {
  const dflt = Math.max(1, Math.floor(num(service.config.potionCount, 1)));
  return rows(service.config.ranks).map(r => ({
    min: num(r[0]), name: String(r[1] ?? "").trim() || "회원", potion: POTIONS[r[2]] ? r[2] : "lesser",
    count: Math.min(3, Math.max(1, Math.floor(num(r[3], dflt)))), rescue: Math.min(100, Math.max(0, num(r[4], 0))),
    team: TEAMS[String(r[5] ?? "").trim()] ? String(r[5]).trim() : "", perk: PERKS[String(r[6] ?? "").trim()] ? String(r[6]).trim() : "none"
  })).sort((a, b) => a.min - b.min);
}
export const memberKey = service => groupOf(service.npcId) || service.npcId;
export const memberOf = (state, service, actorId) => state.members?.[memberKey(service)]?.[actorId] ?? null;
export const memberDays = service => Math.max(1, Math.floor(num(service.config.memberDays, 30)));
/** 캐릭터 레벨의 적정 재산(GP) */
export function wealthGp(service, level) {
  const t = rows(service.config.wealthTable ?? WEALTH_TABLE).map(r => [num(r[0]), num(r[1])]).sort((a, b) => a[0] - b[0]);
  let gp = t[0]?.[1] ?? 0;
  for (const [lv, v] of t) if (level >= lv) gp = v;
  return gp;
}
/** 30일(설정) 회비: 캐릭터 개인 적정 재산의 일정 비율 */
export const feeCp = (service, actor) => toCp(wealthGp(service, levelOf(actor)) * Math.max(0, num(service.config.memberFeePct, 10)) / 100);

export function membership(service, state, actorId) {
  const score = creditOf(state, actorId, service.npcId);
  const list = ranksOf(service);
  const joined = memberOf(state, service, actorId);
  let idx = -1; list.forEach((r, i) => { if (score >= r.min) idx = i; });
  const rank = joined ? list[idx] ?? null : null;
  return { score, joined, rank, next: list[idx + 1] ?? null, index: idx, list, ladderRank: list[idx] ?? null };
}
export const claimKey = (service, actorId) => `guild:${groupOf(service.npcId) || service.npcId}:${actorId}`;
export const claimedToday = (state, service, actorId) => state.daily[claimKey(service, actorId)] === state.day;

let cache = null;
async function findPotion(kind) {
  const [slug, name] = POTIONS[kind];
  const pack = game.packs?.get(PACK);
  if (!pack) return null;
  cache ??= [...(await pack.getIndex({ fields: ["system.slug"] }))];
  const hit = cache.find(e => e.system?.slug === slug) ?? cache.find(e => e.name === name);
  return hit ? fromUuid(hit.uuid) : null;
}
async function createPotion(actor, kind, count) {
  const doc = await findPotion(kind);
  const base = doc ? doc.toObject() : {
    name: POTIONS[kind][2], type: "consumable", img: "icons/consumables/potions/bottle-round-corked-red.webp",
    system: { description: { value: "<p>모험가 조합이 회원에게 매일 나눠 주는 체력 회복 물약입니다. (compendium에서 원본을 찾지 못해 이름만 같은 물약을 만들었습니다.)</p>" }, quantity: 1, price: { value: { gp: 0 } } }
  };
  base.system.quantity = count;
  base.flags = { ...(base.flags ?? {}), [ID]: { guildPotion: true } };
  const existing = actor.items.find(i => i.type === "consumable" && (doc ? i.sourceId === doc.uuid || i.name === doc.name : i.name === base.name) && !i.flags?.[ID]?.rental);
  if (existing) { await existing.update({ "system.quantity": (existing.system.quantity ?? 1) + count }); return existing; }
  const [item] = await actor.createEmbeddedDocuments("Item", [base]);
  return item;
}

/* ---------- 등급 혜택: 캐릭터 레벨 이하의 흔한 소모품 ---------- */
let poolCache = null;
/** 레벨 이하 '흔한' 소모품 목록 [{ uuid, name, level }] */
export async function consumablePool(level) {
  const pack = game.packs?.get(PACK);
  if (!pack) return [];
  poolCache ??= [...(await pack.getIndex({ fields: ["system.level.value", "system.traits.rarity", "system.slug"] }))]
    .filter(e => e.type === "consumable").map(e => ({ uuid: e.uuid, name: e.name, level: num(e.system?.level?.value), rarity: e.system?.traits?.rarity ?? "common" }));
  return poolCache.filter(e => e.rarity === "common" && e.level <= level).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "ko"));
}
async function giveConsumable(actor, uuid) {
  const doc = await fromUuid(uuid) ?? fail("소모품을 불러오지 못했습니다.");
  const data = doc.toObject(); data.system.quantity = 1;
  data.flags = { ...(data.flags ?? {}), [ID]: { guildPerk: true } };
  const same = actor.items.find(i => i.type === "consumable" && i.name === doc.name && !i.flags?.[ID]?.rental);
  if (same) { await same.update({ "system.quantity": (same.system.quantity ?? 1) + 1 }); return same; }
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  return item;
}

async function claim({ serviceId, actorId, choiceUuid }, user) {
  const service = findService(serviceId, "guild");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId);
  return updateState(async state => {
    const m = membership(service, state, actorId);
    if (!m.joined) fail("조합원이 아닙니다. 먼저 멤버십에 가입하세요.");
    if (!m.rank) fail("조합 신용이 부족해 받을 수 있는 혜택이 없습니다.");
    if (claimedToday(state, service, actorId)) fail("오늘의 혜택은 이미 받았습니다.");
    let perkDoc = null;
    if (m.rank.perk !== "none") {
      const pool = await consumablePool(num(pc.level ?? pc.system?.details?.level?.value, 1));
      if (m.rank.perk === "choose") perkDoc = pool.find(e => e.uuid === choiceUuid) ?? fail("받을 소모품을 선택하세요.");
      else if (pool.length) perkDoc = pool[Math.floor(Math.random() * pool.length)];
    }
    const potion = await createPotion(pc, m.rank.potion, m.rank.count);
    const perk = perkDoc ? await giveConsumable(pc, perkDoc.uuid) : null;
    state.daily[claimKey(service, actorId)] = state.day;
    const lines = [`${pc.name} · ${m.rank.name}`, `${npc.name}에게서 ${POTIONS[m.rank.potion][2]} ${m.rank.count}개${perk ? `, ${perk.name} 1개` : ""}를 받았습니다.`];
    await notify(pc, "모험가 조합 혜택", lines);
    return { rank: m.rank.name, potion: potion?.name ?? POTIONS[m.rank.potion][2], count: m.rank.count, perk: perk?.name ?? "" };
  });
}
async function join({ serviceId, actorId }, user) {
  const service = findService(serviceId, "guild");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId);
  return updateState(async state => {
    if (memberOf(state, service, actorId)) fail("이미 가입되어 있습니다.");
    const fee = feeCp(service, pc);
    if (walletCp(pc) < fee) fail(`가입비가 부족합니다. (필요 ${fmtGp(fee)})`);
    if (fee > 0) await takeCp(pc, fee);
    (state.members[memberKey(service)] ??= {})[actorId] = { since: state.day, dueDay: state.day + memberDays(service) };
    await notify(pc, "모험가 조합 가입", [`${pc.name}: ${npc.name}의 조합에 가입했습니다. 회비 ${fmtGp(fee)} (${memberDays(service)}일마다 갱신)`]);
    return { fee, dueDay: state.day + memberDays(service) };
  });
}
async function leave({ serviceId, actorId }, user) {
  const service = findService(serviceId, "guild");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  return updateState(async state => {
    if (!memberOf(state, service, actorId)) fail("가입되어 있지 않습니다.");
    delete state.members[memberKey(service)][actorId];
    await notify(pc, "모험가 조합 탈퇴", [`${pc.name}: 조합을 탈퇴했습니다. 낸 회비는 돌려받을 수 없습니다.`]);
    return true;
  });
}
/** 하루가 지날 때: 납부일이 된 회원의 회비를 자동으로 받고, 낼 수 없으면 탈퇴시킵니다. */
export async function collectDues(state, events = []) {
  for (const [key, members] of Object.entries(state.members ?? {})) {
    const service = getServices().find(s => s.type === "guild" && memberKey(s) === key);
    for (const [actorId, m] of Object.entries(members)) {
      const pc = game.actors.get(actorId);
      if (!pc || !service) { delete members[actorId]; continue; }
      if (state.day < m.dueDay) continue;
      const fee = feeCp(service, pc);
      if (walletCp(pc) >= fee) {
        if (fee > 0) await takeCp(pc, fee);
        m.dueDay += memberDays(service);
        events.push({ actor: pc, text: `${pc.name}: 조합 회비 ${fmtGp(fee)}를 납부했습니다. (다음 납부 ${m.dueDay}일차)` });
      } else {
        delete members[actorId];
        events.push({ actor: pc, text: `${pc.name}: 회비(${fmtGp(fee)})를 내지 못해 모험가 조합에서 자동 탈퇴되었습니다.` });
      }
    }
  }
}
export function registerGuildActions() { registerAction("guild.claim", claim); registerAction("guild.join", join); registerAction("guild.leave", leave); }
