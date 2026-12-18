// 정보상: 장면 속 액터·오브젝트에 대한 정보를 수수께끼처럼 알려 주고, 낮은 확률로 하루짜리 행운/불운 효과를 겁니다.
import { ID, uid, num, fail, clamp, getState, updateState, getActor, getPC, assertOwner, findService, toCp, fmtGp, registerAction, notify, levelOf, playerCharacters } from "./core.js";
import { charge, useImpression } from "./impression.js";
import { INFO_METHODS, SKILLS, CATEGORY, HAZARD, THING, OTHER, POWER, PLACE, MOOD, WRAP, FORTUNE_TEXT } from "../data/informant.js";

export { INFO_METHODS, SKILLS };
const iga = w => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0 ? "이" : "가"; };
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** 설정에 저장된 장면 목록: [{id, name}] (플레이어는 장면을 못 볼 수 있어 이름도 함께 저장합니다) */
export function scenesOf(config) {
  let list = [];
  try { list = JSON.parse(config.scenes || "[]"); } catch { list = []; }
  list = list.filter(x => x?.id);
  if (!list.length && globalThis.game?.scenes?.active) list = [{ id: game.scenes.active.id, name: game.scenes.active.name }];
  return list;
}
export const enabledMethods = c => Object.keys(INFO_METHODS).filter(k => c[INFO_METHODS[k].onKey] !== false);
export const methodFee = (c, m) => toCp(num(c[INFO_METHODS[m].feeKey], { news: 5, tavern: 2, alley: 15 }[m]));

/** 장면 안의 토큰(액터)과 메모(노트)를 소재로 모읍니다. */
export function gatherSubjects(scene, c) {
  const out = [];
  for (const t of scene.tokens ?? []) {
    const a = t.actor;
    if (!a || (a.type === "character" && a.hasPlayerOwner)) continue;
    if (t.hidden && c.includeHidden === false) continue;
    out.push({ kind: "token", name: t.name || a.name, actor: a, x: t.x, y: t.y, hidden: !!t.hidden, disposition: t.disposition ?? 0 });
  }
  if (c.includeNotes !== false) for (const n of scene.notes ?? []) { const name = n.label || n.entry?.name || n.text; if (name) out.push({ kind: "note", name: String(name), x: n.x, y: n.y }); }
  return out;
}
const traitsOf = a => [...(a?.system?.traits?.value ?? [])].map(String);
export function classify(sub) {
  if (sub.kind === "note") return { text: THING, skill: "perception" };
  const a = sub.actor, tr = traitsOf(a);
  if (a.type === "hazard") return { text: HAZARD, skill: tr.includes("magical") ? "arcana" : "perception" };
  if (a.type === "loot") return { text: THING, skill: "perception" };
  for (const [keys, skill, text] of CATEGORY) if (keys.some(k => tr.includes(k))) return { text, skill };
  return { text: OTHER, skill: "perception" };
}
function place(sub, scene) {
  const w = scene.dimensions?.width ?? scene.width ?? 1, h = scene.dimensions?.height ?? scene.height ?? 1;
  const nx = (sub.x ?? w / 2) / w, ny = (sub.y ?? h / 2) / h;
  if (nx > 0.35 && nx < 0.65 && ny > 0.35 && ny < 0.65) return "중앙";
  return Math.abs(nx - 0.5) > Math.abs(ny - 0.5) ? (nx > 0.5 ? "동" : "서") : (ny > 0.5 ? "남" : "북");
}
/** 소재 하나를 method 방식으로 수수께끼 문장으로 만듭니다. */
export function riddle(sub, scene, method, { rng = Math.random, partyLevel = 1, sameCount = 1 } = {}) {
  const cls = classify(sub), n = INFO_METHODS[method].clues;
  const lvl = sub.kind === "token" ? Number(sub.actor.system?.details?.level?.value ?? sub.actor.level ?? 1) : null;
  const clues = [`${pick(cls.text, rng)}`];
  const extra = [];
  if (lvl !== null) { const d = lvl - partyLevel; extra.push(() => `그 기운은 ${pick(POWER.find(([m]) => d <= m)[1], rng)} 것이라 한다.`); }
  extra.push(() => `${pick(PLACE[place(sub, scene)], rng)}에서 그림자를 늘이고 있다.`);
  if (sub.kind === "token") extra.push(() => (sameCount > 1 ? `같은 낯짝이 ${sameCount}이나 모여 있다고 한다.` : `${pick(MOOD[sub.disposition < 0 ? "hostile" : sub.disposition > 0 ? "friendly" : "neutral"], rng)}.`));
  const body = [n > 1 ? `${clues[0]}${iga(clues[0])} 있다고 한다.` : `${clues[0]}… 그런 게 있다고.`];
  for (const f of extra.slice(0, n - 1)) body.push(f());
  const w = WRAP[method];
  const text = `${pick(w.head, rng).replace("{scene}", scene.name)} ${body.join(w.join)} ${pick(w.tail, rng)}`;
  return { text, skill: cls.skill };
}

/** 하루짜리 행운/불운 효과: 관련 기술 판정을 두 번 굴려 높은/낮은 값을 씁니다. */
export async function applyFortune(actor, skill, good, subjectName) {
  const label = SKILLS[skill] ?? skill, name = `정보상의 ${good ? "행운" : "불운"}: ${label}`;
  const old = actor.items.filter(i => i.type === "effect" && i.getFlag(ID, "kind") === "informant" && i.getFlag(ID, "skill") === skill);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old.map(i => i.id));
  const [item] = await actor.createEmbeddedDocuments("Item", [{
    name, type: "effect", img: good ? "icons/svg/angel.svg" : "icons/svg/skull.svg",
    system: {
      description: { value: `<p>정보상이 알려 준 '${subjectName}'에 관한 소식의 영향으로, 다음 ${label} 판정 한 번을 두 번 굴려 <strong>${good ? "더 높은" : "더 낮은"}</strong> 값을 사용합니다. 한 번 발동하면 사라지며, 쓰지 않으면 하루 뒤 사라집니다.</p>` },
      rules: [{ key: "RollTwice", selector: skill, keep: good ? "higher" : "lower", removeAfterRoll: true }],
      duration: { value: 1, unit: "days", expiry: "turn-start", sustained: false }, tokenIcon: { show: true }, traits: { value: [] }, level: { value: levelOf(actor) }
    },
    flags: { [ID]: { kind: "informant", skill, good } }
  }]);
  return item;
}

async function infoBuy({ serviceId, actorId, method, sceneId }, user) {
  const service = findService(serviceId, "informant");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId), c = service.config;
  if (!enabledMethods(c).includes(method)) fail("이 정보상은 그 방식으로는 정보를 팔지 않습니다.");
  const scene = scenesOf(c).find(s => s.id === sceneId) ? game.scenes.get(sceneId) : null;
  if (!scene) fail("정보를 구할 장면을 찾을 수 없습니다.");
  const subjects = gatherSubjects(scene, c);
  if (!subjects.length) fail("이 장면에는 정보로 삼을 만한 액터나 오브젝트가 없습니다.");
  return updateState(async state => {
    const limit = Math.floor(num(c.dailyLimit)), key = `info:${pc.id}:${npc.id}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    if (limit > 0 && used >= limit) fail("오늘은 더 이상 정보를 살 수 없습니다.");
    const paid = await charge(state, pc, npc.id, methodFee(c, method));
    const sub = pick(subjects, Math.random);
    const party = playerCharacters(); const partyLevel = party.length ? Math.round(party.reduce((a, p) => a + levelOf(p), 0) / party.length) : levelOf(pc);
    const r = riddle(sub, scene, method, { partyLevel, sameCount: subjects.filter(s => s.name === sub.name).length });
    const chance = clamp(num(c.fortuneChance, 10) * (method === "alley" ? 1.5 : 1), 0, 100);
    let effect = "", fx = "";
    if (Math.random() * 100 < chance) {
      const good = Math.random() * 100 < clamp(num(c.goodShare, 50), 0, 100);
      await applyFortune(pc, r.skill, good, sub.name);
      effect = good ? "good" : "bad";
      fx = `${pick(FORTUNE_TEXT[effect], Math.random)} (오늘 ${SKILLS[r.skill]} 판정: 두 번 굴려 ${good ? "높은" : "낮은"} 값)`;
    }
    state.daily[key] = { day: state.day, count: used + 1 };
    useImpression(state, pc.id, npc.id);
    const m = INFO_METHODS[method];
    await notify(pc, "정보상", [`${npc.name} · ${pc.name} (${m.label})`, r.text, fx, paid.free ? "" : `비용 ${fmtGp(paid.paidCp)}`]);
    return { id: uid(), method, scene: scene.name, text: r.text, skill: r.skill, effect, fx, paidCp: paid.paidCp, free: paid.free };
  });
}
export function registerInformantActions() { registerAction("info.buy", infoBuy); }
