// 사제: 신앙 변경(개종) + 포커스(도메인) 주문 교체, 그리고 시트에서 신앙이 지워지면 신앙도를 지우는 정리 훅
import { ID, num, fail, updateState, getContent, getActor, getPC, assertOwner, findService, flagsOf, fmtGp, toCp, registerAction, notify } from "./core.js";
import { charge } from "./impression.js";
import { npcFaith, pcFaith, getDeity, devotionOf, addDevotion } from "./faith.js";
import { deleteItems } from "./grant.js";

export const DEITY_PACK = "pf2e.deities";
export const SPELL_PACK = "pf2e.spells-srd";
const squash = s => String(s ?? "").replace(/[\s\-·']/g, "").toLowerCase();
const namesOf = d => [d.name, d.id, ...(d.aliases ?? [])].map(squash).filter(n => n.length > 1);

/** 이름·슬러그가 우리 신앙 목록의 어느 신앙인지 */
export function deityIdOf(...names) {
  const cands = names.map(squash).filter(Boolean);
  return getContent().deities.find(d => namesOf(d).some(n => cands.some(c => c === n || c.includes(n))))?.id ?? "";
}
export const deityItemId = item => deityIdOf(item?.name, item?.slug, item?.system?.slug);

/* ---------- 컴펜디엄 조회 ---------- */
let deityIndex = null, focusIndex = null;
export async function packDeity(deityId) {
  const pack = game.packs?.get(DEITY_PACK);
  if (!pack) return null;
  deityIndex ??= [...(await pack.getIndex({ fields: ["system.domains", "system.slug"] }))];
  const d = getDeity(deityId);
  if (!d) return null;
  const names = namesOf(d);
  return deityIndex.find(e => [e.name, e.system?.slug].map(squash).some(n => n && names.some(m => m === n))) ?? null;
}
export const domainsOf = entry => [...(entry?.system?.domains?.primary ?? []), ...(entry?.system?.domains?.alternate ?? [])];
const isDomainSpell = s => s.type === "spell" && s.system?.category?.value === "focus" && (s.system?.domains ?? []).length > 0;
export const pcDomainSpells = pc => pc.items.filter(isDomainSpell);

/** 새 신앙이 줄 수 있는 포커스(도메인) 주문 목록 */
export async function focusOptions(deityId) {
  const entry = await packDeity(deityId);
  const domains = domainsOf(entry);
  const pack = game.packs?.get(SPELL_PACK);
  if (!pack || !domains.length) return [];
  focusIndex ??= [...(await pack.getIndex({ fields: ["system.category.value", "system.domains", "system.level.value"] }))].filter(e => e.system?.category?.value === "focus" && (e.system?.domains ?? []).length);
  return focusIndex.filter(e => e.system.domains.some(d => domains.includes(d))).map(e => ({ uuid: e.uuid, name: e.name, domains: e.system.domains, rank: Number(e.system?.level?.value ?? 1) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
/** 바꿔야 할 PC의 도메인 주문과 새 신앙의 선택 목록 */
export async function focusPlan(pc, newDeityId) {
  const old = pcDomainSpells(pc);
  return { old, options: old.length ? await focusOptions(newDeityId) : [] };
}

/* ---------- 개종 ---------- */
export const convertCost = service => toCp(num(service.config.convertPrice, 100));
export const transferOf = (state, pc, oldId) => oldId ? Math.floor(Math.max(0, devotionOf(state, pc.id, oldId)) / 2) : 0;

async function convert({ serviceId, actorId, swaps = [] }, user) {
  const service = findService(serviceId, "blessing");
  if (!service.config.convert) fail("신앙 변경을 제공하지 않습니다.");
  const pc = getPC(actorId); assertOwner(pc, user);
  const npc = getActor(service.npcId);
  const newId = npcFaith(npc), deity = getDeity(newId) ?? fail("이 사제는 신앙이 정해져 있지 않습니다.");
  const oldId = pcFaith(pc);
  if (oldId === newId) fail("이미 이 신앙을 믿고 있습니다.");
  const plan = await focusPlan(pc, newId);
  // 도메인 주문이 있는 캐릭터는 새 신앙의 주문을 골라야 합니다.
  const picks = new Map();
  for (const oldSpell of plan.old) {
    if (!plan.options.length) break; // 새 신앙에 줄 주문이 없으면 그대로 둡니다.
    const pick = swaps.find(s => s.oldId === oldSpell.id)?.uuid;
    if (!pick || !plan.options.some(o => o.uuid === pick)) fail(`'${oldSpell.name}' 대신 받을 포커스 주문을 고르세요.`);
    picks.set(oldSpell.id, pick);
  }
  const chosen = [...picks.values()];
  if (new Set(chosen).size !== chosen.length) fail("같은 포커스 주문을 두 번 고를 수 없습니다.");
  const deityDoc = await (async () => { const e = await packDeity(newId); return e ? fromUuid(e.uuid) : null; })();
  return updateState(async state => {
    const paid = await charge(state, pc, npc.id, convertCost(service));
    const moved = transferOf(state, pc, oldId);
    if (oldId) { delete state.devotion[pc.id]?.[oldId]; }
    if (moved > 0) addDevotion(state, pc.id, newId, moved);
    // 신앙 아이템 교체. 컴펜디엄에 없으면 모듈의 신앙 지정으로 대신합니다.
    await deleteItems(pc, pc.items.filter(i => i.type === "deity"));
    if (deityDoc) { await pc.unsetFlag(ID, "faith"); const d = deityDoc.toObject(); delete d._id; await pc.createEmbeddedDocuments("Item", [d]); }
    else await pc.setFlag(ID, "faith", newId);
    // 포커스 주문 교체
    const swapped = [];
    for (const [oldItemId, uuid] of picks) {
      const old = pc.items.get(oldItemId), doc = await fromUuid(uuid);
      if (!old || !doc) continue;
      const data = doc.toObject(); delete data._id;
      data.system.location = old.system.location;
      swapped.push(`${old.name} → ${doc.name}`);
      await deleteItems(pc, [old]);
      await pc.createEmbeddedDocuments("Item", [data]);
    }
    await notify(pc, "신앙 변경", [`${pc.name}이(가) ${npc.name}의 인도로 ${deity.name}을(를) 섬기게 되었습니다.`,
      oldId ? `${getDeity(oldId)?.name ?? "이전 신앙"}의 신앙도는 사라지고, 그 절반(${moved})이 ${deity.name} 신앙도로 옮겨졌습니다.` : "",
      swapped.length ? `포커스 주문 교체: ${swapped.join(", ")}` : "", paid.free ? "" : `헌금 ${fmtGp(paid.paidCp)}`]);
    return { deity: deity.name, moved, swapped };
  });
}

/** 화면에서 보여 줄 계획(주문 목록) */
export async function previewConvert(service, pc) {
  const npc = game.actors.get(service.npcId), newId = npcFaith(npc);
  return { newId, plan: newId ? await focusPlan(pc, newId) : { old: [], options: [] } };
}

/* ---------- 시트에서 신앙이 지워졌을 때 ---------- */
async function purgeDevotion(actor, deityId) {
  if (!deityId || actor?.type !== "character") return;
  if (actor.getFlag(ID, "faith") === deityId) await actor.unsetFlag(ID, "faith");
  await updateState(state => { if (state.devotion[actor.id]) delete state.devotion[actor.id][deityId]; });
}
export function registerPriestHooks() {
  const activeGM = () => game.users.activeGM?.isSelf ?? game.user.isGM;
  Hooks.on("deleteItem", (item, options) => {
    if (!activeGM() || item.type !== "deity" || !item.parent || options?.[ID]?.keep) return;
    const id = deityItemId(item);
    // 같은 신앙 아이템이 아직 남아 있으면 지우지 않습니다.
    if (id && !item.parent.items.some(i => i.type === "deity" && deityItemId(i) === id)) purgeDevotion(item.parent, id);
  });
  // 모듈 지정(flags)으로 신앙을 정해 둔 캐릭터가 그 지정을 지울 때
  Hooks.on("updateActor", (actor, changes) => {
    const f = changes?.flags?.[ID];
    if (!activeGM() || !f || !("faith" in f || "-=faith" in f)) return;
    const gone = f["-=faith"] !== undefined || f.faith === null || f.faith === "";
    const prev = options_prev.get(actor.id);
    if (gone && prev) purgeDevotion(actor, prev);
  });
  Hooks.on("preUpdateActor", (actor, changes) => {
    const f = changes?.flags?.[ID];
    if (f && ("faith" in f || "-=faith" in f)) options_prev.set(actor.id, actor.getFlag(ID, "faith") ?? "");
  });
}
const options_prev = new Map();
export function registerPriestActions() { registerAction("priest.convert", convert); }
export { flagsOf };
