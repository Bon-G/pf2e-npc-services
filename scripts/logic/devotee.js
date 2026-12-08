// 헌신자: 클래스 피트 슬롯 하나를 헌신(dedication) 피트로 바꿔 가르쳐 주는 NPC. 액터 이름(또는 목록)이 헌신 이름이며 일정 일수마다 바뀝니다.
import { ID, num, rows, fail, updateState, getActor, getPC, assertOwner, findService, fmtGp, toCp, levelOf, registerAction, notify, getState } from "./core.js";
import { charge } from "./impression.js";
import { pcFaith, getDeity } from "./faith.js";
import { deleteItems } from "./grant.js";

export const FEAT_PACK = "pf2e.feats-srd";
export const ABILITIES = { str: "근력", dex: "민첩", con: "건강", int: "지능", wis: "지혜", cha: "매력" };
export const RANKS = { untrained: 0, trained: 1, expert: 2, master: 3, legendary: 4 };
export const RANK_KO = { 0: "미숙련", 1: "숙련", 2: "전문가", 3: "달인", 4: "전설" };

/** 지금 가르치는 헌신 이름 */
export function rotation(service, day, npcName) {
  const names = String(service.config.pool ?? "").split(/\n+/).map(s => s.trim()).filter(Boolean);
  if (!names.length) names.push(npcName);
  const span = Math.max(1, Math.floor(num(service.config.rotateDays, 7)));
  const index = Math.floor((Math.max(1, day) - 1) / span);
  return { names, index, current: names[index % names.length], left: span - ((Math.max(1, day) - 1) % span) };
}
let featIndex = null;
export async function findDedication(name) {
  const pack = game.packs?.get(FEAT_PACK);
  if (!pack) return null;
  featIndex ??= [...(await pack.getIndex({ fields: ["system.level.value", "system.traits.value"] }))].filter(e => (e.system?.traits?.value ?? []).includes("dedication"));
  const q = String(name).toLowerCase().replace(/\s+/g, "");
  const hits = featIndex.filter(e => e.name.toLowerCase().replace(/\s+/g, "").includes(q));
  hits.sort((a, b) => a.name.length - b.name.length);
  return hits[0] ?? null;
}
/** 피트 슬롯으로 바꿀 수 있는 클래스 피트 */
export const replaceable = (pc, minLevel = 2) => pc.items.filter(i => i.type === "feat" && i.system?.category === "class"
  && /^class-\d+/.test(String(i.system?.location ?? "")) && !(i.system?.traits?.value ?? []).includes("dedication")
  && Number(i.system?.level?.taken ?? i.system?.level?.value ?? 0) >= minLevel);
/** 전제조건 목록: [{ label, ok }] */
export function prerequisites(service, pc) {
  const c = service.config, out = [];
  for (const [k, v] of rows(c.minAbility)) {
    const key = k.toLowerCase(), mod = pc.system?.abilities?.[key]?.mod;
    out.push({ label: `${ABILITIES[key] ?? key} 수정치 ${num(v)} 이상`, ok: Number(mod ?? -9) >= num(v) });
  }
  for (const [k, v] of rows(c.minSkill)) {
    const slug = k.toLowerCase(), want = RANKS[String(v).toLowerCase()] ?? num(v, 1);
    const s = pc.system?.skills?.[slug];
    out.push({ label: `${slug} ${RANK_KO[want] ?? want} 이상`, ok: Number(s?.rank ?? s?.value ?? 0) >= want });
  }
  const faiths = String(c.faith ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if (faiths.length) {
    const mine = pcFaith(pc);
    out.push({ label: `신앙: ${faiths.map(f => getDeity(f)?.name ?? f).join(" / ")}`, ok: faiths.includes(mine) });
  }
  const minLevel = Math.max(2, num(c.minLevel, 2));
  out.push({ label: `캐릭터 레벨 ${minLevel} 이상`, ok: levelOf(pc) >= minLevel });
  return out;
}

async function learn({ serviceId, actorId, replaceId }, user) {
  const service = findService(serviceId, "devotee");
  const pc = getPC(actorId); assertOwner(pc, user);
  const npc = getActor(service.npcId);
  return updateState(async state => {
    const rot = rotation(service, state.day, npc.name);
    const entry = await findDedication(rot.current) ?? fail(`'${rot.current}' 헌신 피트를 찾을 수 없습니다.`);
    const bad = prerequisites(service, pc).find(p => !p.ok);
    if (bad) fail(`전제조건을 만족하지 못했습니다: ${bad.label}`);
    if (pc.items.some(i => i.type === "feat" && i.name === entry.name)) fail("이미 배운 헌신입니다.");
    const key = `devotee:${pc.id}:${service.id}`;
    if (state.daily[key] === rot.index) fail("이번 기간에는 이미 한 가지를 배웠습니다. 다음 교체를 기다려 주세요.");
    const old = replaceable(pc).find(i => i.id === replaceId) ?? fail("바꿀 클래스 피트를 고르세요.");
    const doc = await fromUuid(entry.uuid) ?? fail("피트를 불러오지 못했습니다.");
    const paid = await charge(state, pc, npc.id, toCp(num(service.config.priceGp, 500)));
    const data = doc.toObject();
    delete data._id;
    data.system.location = old.system.location;
    data.system.level = { ...(data.system.level ?? {}), taken: old.system.level?.taken ?? old.system.level?.value };
    const oldName = old.name;
    await deleteItems(pc, [old]);
    await pc.createEmbeddedDocuments("Item", [data]);
    state.daily[key] = rot.index;
    await notify(pc, "헌신 교습", [`${pc.name}이(가) ${npc.name}에게 '${doc.name}'을(를) 배웠습니다.`, `'${oldName}' 피트 슬롯이 교체되었습니다.`, paid.free ? "수업료는 받지 않았습니다." : `수업료 ${fmtGp(paid.paidCp)}`]);
    return { name: doc.name, replaced: oldName };
  });
}
export function registerDevoteeActions() { registerAction("devotee.learn", learn); }
export { getState };
