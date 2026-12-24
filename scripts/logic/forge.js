// 대장장이 서비스: 강화 4종 — 액션 부여(Action Forge로 부여된 액션을 같은 유형의 다른 장비(강화 재료)에서 옮겨 옴), 아이템 조정(효과 DC), 내구도 강화, 경도 강화.
// 촉매(선택): 확률에 영향을 주는 아이템. 등급 촉매와 창조 신앙(아바다르·셸린·토라그) 성유물 촉매가 있습니다.
// - 대상 장비에 같은 액션이 없으면 새로 부여하고, 이미 있으면 사용 빈도의 횟수를 1회 늘립니다(n분당 n회 → n분당 n+1회).
// - Action Forge는 공개 API가 부족해서 scripts/grants.js·spec.js·requirements.js·describe.js를 직접 불러 씁니다(구조가 바뀌면 깨질 수 있습니다).
import { getState, ID, num, priceCp, clamp, fail, updateState, getActor, getPC, assertOwner, findService, flagsOf, levelOf, toCp, fmtGp, quantityOf, registerAction, notify, broadcast, uid, ownerIds, physicalItems } from "./core.js";
import { charge, useImpression } from "./impression.js";
import { levelOfItem } from "./adventurer.js";
import { FORGE_TIMING, FORGE_TOTAL_MS, forgeTotalMs } from "../data/forge-timing.js";
import { TIER_MAX, TIER_TRANSCEND, tierLabel } from "../data/forge-tiers.js";
import { catalystInfo, catalystEffects, CATALYST_TIERS, RELIC_CATALYSTS, tierBonus } from "../data/forge-catalysts.js";

export const AF = "pf2e-action-forge";
export const forgeActive = () => !!globalThis.game?.modules?.get(AF)?.active;
export const FORGEABLE = ["weapon", "armor", "shield", "equipment"];
export const TYPE_KO = { weapon: "무기", armor: "방어구", shield: "방패", equipment: "장비" };

export { FORGE_TIMING, FORGE_TOTAL_MS, forgeTotalMs, CATALYST_TIERS, RELIC_CATALYSTS, tierBonus, catalystEffects };

/* ---------- Action Forge 연결 ---------- */
let bridge = null, loading = null;
const modUrl = file => foundry.utils.getRoute?.(`modules/${AF}/scripts/${file}`) ?? `/modules/${AF}/scripts/${file}`;
export function loadForge() {
  if (globalThis.__actionForge) return Promise.resolve((bridge = globalThis.__actionForge)); // 테스트용
  if (bridge) return Promise.resolve(bridge);
  if (!forgeActive()) return Promise.resolve(null);
  loading ??= Promise.all(["grants.js", "spec.js", "requirements.js", "describe.js", "exec.js"].map(f => import(modUrl(f))))
    .then(([G, S, R, D, X]) => (bridge = { G, S, R, D, X }))
    .catch(err => { loading = null; console.warn(`${ID} | Action Forge 파일을 불러오지 못했습니다. 모듈 구조가 바뀌었을 수 있습니다.`, err); return null; });
  return loading;
}
export const forgeBridge = () => bridge;

/* ---------- 아이템 정보 ---------- */
const lockedItem = item => { const f = flagsOf(item); return !!(f.locked || f.collateral || f.rental || f.kind === "contract"); };
const UNIT_KO = { turn: "라운드", minute: "분", hour: "시간", day: "일", week: "주", month: "달", year: "년" };
/** 사용 빈도 문구: "1분당 2회" */
export const freqLabel = f => (f?.on ? `${f.span}${UNIT_KO[f.unit] ?? f.unit}당 ${f.max}회` : "제한 없음");

/** 장비에 직접 부여된 액션(Action Forge의 grants) */
export const grantsOn = item => (bridge ? bridge.G.grantsOf(item) : item?.getFlag?.(AF, "grants") ?? []);

/** 촉매로 쓸 수 있는 액션들: 부여된 액션, 부착한 탈리스만·주문심장, (자동 변환 옵션이 켜져 있으면) 설명의 활성화 */
export function actionsOf(item) {
  const out = grantsOn(item).map(g => ({ key: `g:${g.id}`, name: g.name, img: g.img || g.spec?.img, spec: g.spec, src: "grant" }));
  if (!bridge) return out;
  try { for (const x of bridge.G.attachSpecsOf(item)) if (!x.cast) out.push({ key: `a:${x.id}`, name: x.spec.name, img: x.spec.img, spec: x.spec, src: "attach" }); } catch (e) { console.warn(ID, e); }
  try {
    if (game.settings.get(AF, "autoConvertItems"))
      for (const x of bridge.G.autoSpecsOf(item)) if (!x.cast) out.push({ key: `x:${x.id}`, name: x.spec.name, img: x.spec.img, spec: x.spec, src: "auto" });
  } catch (e) { console.warn(ID, e); }
  return out;
}

export const forgeTargets = pc => physicalItems(pc).filter(i => FORGEABLE.includes(i.type) && !lockedItem(i) && quantityOf(i) === 1);

/** 강화 재료로 쓸 수 있는 아이템(액션 부여용): 대상과 같은 유형이고 액션이 담긴 다른 아이템 */
export const forgeMaterials = (pc, target) => (target ? physicalItems(pc).filter(i => i.type === target.type && i.id !== target.id && !lockedItem(i) && quantityOf(i) >= 1 && actionsOf(i).length && !catalystInfo(i, flagsOf(i))) : []);
/** 촉매 아이템(확률에 영향을 주는 아이템) */
export const catalystItems = pc => physicalItems(pc).filter(i => quantityOf(i) >= 1 && !lockedItem(i) && catalystInfo(i, flagsOf(i)));
export const catalystOf = item => (item ? catalystInfo(item, flagsOf(item)) : null);

/* ---------- 강화 종류 ---------- */
export const KINDS = {
  action: { label: "액션 부여", icon: "fa-wand-sparkles", key: "kindAction", needsMaterial: true, hint: "재료의 액션을 대상에 부여합니다. 같은 액션이면 사용 횟수가 늘어납니다." },
  tune: { label: "아이템 조정", icon: "fa-sliders", key: "kindTune", hint: "대상에 부여된 효과의 DC가 1 오릅니다." },
  dura: { label: "내구도 강화", icon: "fa-shield-heart", key: "kindDura", hint: "내구도(최대 HP)가 10% 늘어납니다." },
  hard: { label: "경도 강화", icon: "fa-gem", key: "kindHard", hint: "경도가 1 오릅니다." }
};
export const enabledKinds = service => Object.keys(KINDS).filter(k => service.config[KINDS[k].key] !== false);

/* ---------- 아이템 수치 ---------- */
const hpMax = item => Math.max(0, Math.floor(num(item.system?.hp?.max)));
const hardnessOf = item => Math.max(0, Math.floor(num(item.system?.hardness)));
const durabilityStep = (item, c) => Math.max(1, Math.round(hpMax(item) * Math.max(1, num(c.durabilityPct, 10)) / 100));
const charDC = actor => { try { return Math.round(bridge.X.resolveDC(actor, { mode: "auto" })); } catch { return 14 + num(actor?.level, 1); } };
/** 효과 DC가 있는 액션 효과들(저항 굴림 DC) */
const saveEffects = grant => (grant.spec?.effects ?? []).filter(e => e.check?.kind === "save" && e.check.dc);
export const tunableGrants = target => grantsOn(target).filter(g => saveEffects(g).length);
const dcOf = (actor, e) => (e.check.dc.mode === "fixed" ? num(e.check.dc.value, 15) : charDC(actor));

/* ---------- 성공률·비용 ---------- */
/** sel: { kind, material, catalyst }  (material은 액션 부여에서만) */
/* ---------- 강화 단계 · 토라그 축복 ---------- */
/** 현재 강화 단계. 기록이 없으면 부여된 행동이 있을 때 2(회색), 없으면 1. */
export function tierOf(item) {
  const f = item?.getFlag?.(ID, "forgeTier");
  if (f >= 1) return Math.min(TIER_TRANSCEND, Math.floor(f));
  return bridge && grantsOn(item).length ? 2 : 1;
}
/** 토라그의 상급·최상급 축복 효과(Action Forge가 켜져 있을 때만). first: 오늘 첫 강화인지 */
export function blessingFx(pc) {
  const out = { first: 0, protect: false, transcend: false, active: false };
  if (!forgeActive()) return out;
  let day = 0; try { day = getState().day; } catch { /* 상태 없음 */ }
  for (const e of pc.items.filter(i => i.type === "effect")) {
    const f = flagsOf(e).kind === "blessing" ? flagsOf(e).forgeBlessing : null;
    const until = flagsOf(e).expiresDay;
    if (!f || (until != null && until <= day)) continue;
    out.active = true; out.protect ||= !!f.protect; out.transcend ||= !!f.transcend;
    out.first = Math.max(out.first, num(f.first));
  }
  const key = `forgeFirst:${pc.id}`; let done = false;
  try { done = getState().daily?.[key] === day; } catch { /* */ }
  if (done) out.first = 0;
  return out;
}
export function forgeOdds(service, npc, target, material, sel = {}) {
  const c = service.config, kind = sel.kind ?? "action", bl = sel.blessing ?? {}, cfx = catalystEffects(sel.catalyst ? catalystOf(sel.catalyst) : null);
  const fx = { ...cfx, protect: cfx.protect || !!bl.protect, transcend: cfx.transcend || !!bl.transcend };
  const tl = levelOfItem(target), ml = material ? levelOfItem(material) : 0, over = Math.max(0, ml - tl);
  const count = kind === "action" ? grantsOn(target).length : 0;
  // 강화 단계는 '액션 부여'에서만 오르므로, 단계 감점도 액션 부여에만 적용합니다. 조정·내구도·경도는 별개의 쉬운 확률입니다.
  const tierPen = -num(c.tierPenalty, 5) * Math.max(0, tierOf(target) - 2);
  const parts = kind === "action"
    ? { base: num(c.baseChance, 80), npc: num(c.npcLevelBonus) * levelOf(npc), actions: -num(c.perActionPenalty) * count, material: -num(c.catalystLevelPenalty) * ml, over: -num(c.overLevelPenalty) * over, tool: fx.bonus, blessing: num(bl.first), tier: tierPen }
    : { base: num(c.statBase, 95), npc: num(c.npcLevelBonus) * levelOf(npc), item: -num(c.statLevelPenalty, 2) * tl, tool: fx.bonus, blessing: num(bl.first) };
  const raw = Object.values(parts).reduce((a, b) => a + b, 0);
  const lo = clamp(num(c.minChance, 5), 0, 100), hi = clamp(num(c.maxChance, 95), lo, 100);
  const success = fx.sure ? 100 : Math.round(clamp(raw, lo, hi) * 10) / 10;
  const great = Math.round(Math.min(success, clamp(num(c.greatChance, 8) + fx.great, 0, 100)) * 10) / 10;
  const failure = Math.round((100 - success) * 10) / 10;
  const crit = Math.round(failure * clamp(num(c.critShare, 25), 0, 100) / 100 * 10) / 10;
  return { success, great, plain: Math.round((success - great) * 10) / 10, fail: Math.round((failure - crit) * 10) / 10, crit, parts, count, targetLevel: tl, materialLevel: ml, over, fx, kind };
}
const FEE_KEY = { action: ["feeActionPct", 20], tune: ["feeTunePct", 50], dura: ["feeDuraPct", 10], hard: ["feeHardPct", 50] };
/** 강화 단계 1당 아이템 가치를 이만큼(%) 더 높게 쳐 줍니다. (1단계 기준) */
export const tierValueMult = (service, item) => 1 + Math.max(0, num(service.config.tierValuePct, 20)) / 100 * Math.max(0, tierOf(item) - 1);
/** 수수료 = 대상 아이템 가치(강화 단계에 따라 증가) × 강화 종류별 비율 */
export const forgeFeeCp = (service, item, kind = "action") => {
  const [key, def] = FEE_KEY[kind] ?? FEE_KEY.action;
  return Math.round(priceCp(item, 1) * tierValueMult(service, item) * Math.max(0, num(service.config[key], def)) / 100);
};

/** 선택한 조합이 가능한지와 결과 미리보기. sel: { kind, targetId, materialId, catalystId, actionKey } */
export function forgeCheck(service, npc, pc, sel) {
  const kind = sel.kind ?? "action";
  const target = pc.items.get(sel.targetId), material = sel.materialId ? pc.items.get(sel.materialId) : null, catalyst = sel.catalystId ? pc.items.get(sel.catalystId) : null;
  const base = { ok: false, reason: "", kind, target, material, catalyst };
  if (!KINDS[kind] || !enabledKinds(service).includes(kind)) return { ...base, reason: "이 대장장이는 해당 강화를 하지 않습니다." };
  if (!target) return { ...base, reason: "강화할 아이템을 올려 주세요." };
  if (!FORGEABLE.includes(target.type) || lockedItem(target) || quantityOf(target) !== 1) return { ...base, reason: "강화할 수 없는 아이템입니다. (수량 1개의 무기·방어구·방패·장비만 가능)" };
  if (catalyst) {
    if (catalyst.id === target.id || catalyst.id === material?.id) return { ...base, reason: "같은 아이템을 두 칸에 올릴 수 없습니다." };
    if (!catalystOf(catalyst) || lockedItem(catalyst)) return { ...base, reason: "촉매로 쓸 수 없는 아이템입니다." };
  }
  const bl = blessingFx(pc), tier = tierOf(target), canTranscend = bl.transcend || catalystEffects(catalyst ? catalystOf(catalyst) : null).transcend;
  if (kind === "action" && tier >= TIER_TRANSCEND) return { ...base, reason: "이미 최고 단계(흰색 10단계)까지 강화된 아이템입니다." };
  if (kind === "action" && tier >= TIER_MAX && !canTranscend) return { ...base, reason: "이미 최대 강화 단계(빨간색 9단계)입니다. 초월 강화는 토라그의 최상급 축복이나 토라그의 최상급 성유물 촉매가 있어야 시도할 수 있습니다." };
  const info = { target, material, catalyst, kind, tier, blessing: bl, transcend: !!canTranscend };
  const done = extra => {
    const odds = forgeOdds(service, npc, target, extra.material ?? null, { kind, catalyst, blessing: bl });
    return { ok: true, reason: "", ...info, ...extra, odds, feeCp: forgeFeeCp(service, target, kind) };
  };
  if (kind === "tune") {
    if (!bridge) return { ...base, reason: "Action Forge를 불러오는 중입니다." };
    return tunableGrants(target).length ? done({ material: null }) : { ...base, reason: "조정할 효과(DC가 있는 부여 액션)가 없습니다." };
  }
  if (kind === "dura") return hpMax(target) > 0 ? done({ material: null }) : { ...base, reason: "내구도(HP) 정보가 없는 아이템입니다." };
  if (kind === "hard") return done({ material: null });
  // 액션 부여
  if (!material) return { ...base, reason: "강화 재료를 올려 주세요." };
  if (material.id === target.id) return { ...base, reason: "같은 아이템을 재료로 쓸 수 없습니다." };
  if (material.type !== target.type) return { ...base, reason: `같은 유형의 아이템끼리만 강화할 수 있습니다. (${TYPE_KO[target.type]} ↔ ${TYPE_KO[material.type] ?? material.type})` };
  if (lockedItem(material) || catalystOf(material)) return { ...base, reason: "재료로 쓸 수 없는 아이템입니다." };
  const list = actionsOf(material);
  const action = list.find(a => a.key === sel.actionKey) ?? (list.length === 1 ? list[0] : null);
  if (!action) return { ...base, reason: list.length ? "부여할 액션을 고르세요." : "재료에 부여된 액션이 없습니다." };
  if (bridge && !bridge.R.hostAllowed(target, bridge.S.normalize({ ...action.spec, output: "action" }))) return { ...base, action, reason: "이 액션은 대상 아이템에 부여할 수 없습니다. (요구 조건)" };
  const same = grantsOn(target).find(g => g.name === action.name) ?? null;
  if (same && !same.spec?.frequency?.on) return { ...base, action, same, reason: "이미 제한 없이 사용할 수 있는 액션입니다." };
  return done({ material, action, same, mode: same ? "freq" : "add" });
}

/* ---------- 적용 ---------- */
const sectionRe = id => new RegExp(`<section class="af-grant" data-af-grant="${id}">[\\s\\S]*?</section>`);
/** 부여된 액션(grant)들을 고쳐 쓰고 설명·액터의 액션을 맞춥니다. mutate(g)가 true를 돌려주면 바뀐 것으로 칩니다. */
async function rewriteGrants(host, mutate) {
  const { S, D, G } = bridge;
  const grants = S.clone(G.grantsOf(host));
  const changed = grants.filter(g => mutate(g));
  if (!changed.length) return 0;
  let desc = host.system.description?.value ?? "";
  for (const g of changed) {
    const section = `<section class="af-grant" data-af-grant="${g.id}"><h3>${game.i18n.format("AF.grant.title", { name: g.name })}</h3>${D.buildDescription(S.normalize(g.spec))}</section>`;
    desc = sectionRe(g.id).test(desc) ? desc.replace(sectionRe(g.id), () => section) : `${desc}${section}`;
  }
  await host.update({ "system.description.value": desc, [`flags.${AF}.grants`]: grants });
  // 액터에 이미 만들어진 부여 액션은 옛 값이므로 지우고 다시 만들게 합니다. (사용 횟수 기록은 초기화됩니다.)
  const actor = host.actor;
  if (actor) {
    const keys = new Set(changed.map(g => `${host.id}:${g.id}`));
    const old = actor.items.filter(i => i.type === "action" && keys.has(i.getFlag(AF, "grantedBy")?.key)).map(i => i.id);
    if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
    await G.syncActor(actor);
  }
  return changed.length;
}
/** 이미 부여된 액션의 사용 빈도를 step만큼 높입니다. */
async function raiseFrequency(host, grant, step = 1) {
  let before = "", after = "";
  await rewriteGrants(host, g => {
    if (g.id !== grant.id) return false;
    before = freqLabel(g.spec.frequency);
    g.spec.frequency = { ...g.spec.frequency, max: Math.max(1, Math.floor(num(g.spec.frequency.max, 1))) + step };
    after = freqLabel(g.spec.frequency);
    return true;
  });
  return { before, after };
}
async function addAction(host, action, extraUse = 0) {
  const { S, G } = bridge;
  const spec = S.normalize({ ...S.clone(action.spec), output: "action" });
  if (extraUse > 0 && spec.frequency?.on) spec.frequency.max = Math.max(1, Math.floor(num(spec.frequency.max, 1))) + extraUse;
  await G.addGrant(host, spec);
  if (host.actor) await G.syncActor(host.actor);
  return { after: freqLabel(spec.frequency) };
}
/** 모든 부여 액션의 효과 DC를 delta만큼 조정합니다. 자동 DC는 지금 값으로 고정됩니다. */
async function shiftDC(host, delta) {
  const actor = host.actor;
  let n = 0;
  await rewriteGrants(host, g => {
    let hit = false;
    for (const e of saveEffects(g)) { e.check.dc = { ...e.check.dc, mode: "fixed", value: Math.max(1, dcOf(actor, e) + delta) }; hit = true; n++; }
    return hit;
  });
  return n;
}
/** 캐릭터 DC보다 낮은 효과 DC를 캐릭터 DC로 올립니다. */
async function raiseDCToChar(host) {
  const actor = host.actor; if (!actor) return 0;
  const cd = charDC(actor); let n = 0;
  await rewriteGrants(host, g => {
    let hit = false;
    for (const e of saveEffects(g)) if (dcOf(actor, e) < cd) { e.check.dc = { ...e.check.dc, mode: "fixed", value: cd }; hit = true; n++; }
    return hit;
  });
  return n ? cd : 0;
}
async function changeHP(item, c, sign) {
  const max = hpMax(item), step = durabilityStep(item, c), val = num(item.system?.hp?.value, max);
  const nmax = Math.max(1, max + sign * step);
  await item.update({ "system.hp.max": nmax, "system.hp.value": Math.min(nmax, sign > 0 ? val + step : val) });
  return { before: max, after: nmax };
}
async function changeHardness(item, delta) {
  const before = hardnessOf(item), after = Math.max(0, before + delta);
  await item.update({ "system.hardness": after });
  return { before, after };
}
async function addDamageBonus(item) {
  const rules = foundry.utils.deepClone(item.system.rules ?? []);
  const slug = "npcs-forge-damage";
  const cur = rules.find(r => r.slug === slug);
  if (cur) cur.value = num(cur.value) + 1;
  else rules.push({ key: "FlatModifier", slug, selector: "{item|_id}-damage", value: 1, label: "대장간 강화", type: "untyped" });
  await item.update({ "system.rules": rules });
  return rules.find(r => r.slug === slug).value;
}
export const ABILITIES = { str: "근력", dex: "민첩", con: "건강", int: "지능", wis: "지혜", cha: "매력" };
/** 능력치 하나가 절반(=부분 상승) 오릅니다. 같은 능력치에 두 번 쌓이면 +1(능력 수정치) 효과 아이템이 생깁니다. */
async function partialBoost(pc) {
  const keys = Object.keys(ABILITIES), k = keys[Math.floor(Math.random() * keys.length)];
  const rec = { ...(pc.getFlag(ID, "partialBoosts") ?? {}) };
  rec[k] = num(rec[k]) + 1;
  await pc.setFlag(ID, "partialBoosts", rec);
  const full = Math.floor(rec[k] / 2);
  if (full > 0) {
    const name = `대장간의 축복: ${ABILITIES[k]}`;
    const rules = [{ key: "ActiveEffectLike", mode: "add", path: `system.abilities.${k}.mod`, value: full, phase: "beforeDerived" }];
    const cur = pc.items.find(i => i.type === "effect" && i.getFlag(ID, "boostFor") === k);
    if (cur) await cur.update({ "system.rules": rules, name: `${name} +${full}` });
    else await pc.createEmbeddedDocuments("Item", [{ name: `${name} +${full}`, type: "effect", img: "icons/svg/upgrade.svg", system: { description: { value: `<p>대장간에서 얻은 능력치 상승(절반 ${rec[k]}회 누적 → +${full}).</p>` }, duration: { value: -1, unit: "unlimited", expiry: null, sustained: false }, rules, tokenIcon: { show: false } }, flags: { [ID]: { boostFor: k } } }]);
  }
  return { k, label: ABILITIES[k], count: rec[k], full };
}
/** 부여된 행동 중 사용 횟수가 있는 하나의 횟수를 1 줄이고, 0이 되면 아이템에서 제거합니다. */
async function weakenGrant(host) {
  const { G } = bridge;
  const cands = grantsOn(host).filter(g => g.spec?.frequency?.on);
  if (!cands.length) return "";
  const g = cands[Math.floor(Math.random() * cands.length)];
  const max = Math.floor(num(g.spec.frequency.max, 1));
  if (max - 1 < 1) {
    await G.removeGrant(host, g.id);
    if (host.actor) await G.syncActor(host.actor);
    return `💥 '${g.name}' 액션이 사라졌습니다 (사용 횟수 0)`;
  }
  const r = await raiseFrequency(host, g, -1);
  return `'${g.name}'의 사용 빈도 ${r.before} → ${r.after}`;
}
async function useItem(item) {
  const q = quantityOf(item);
  if (q > 1) await item.update({ "system.quantity": q - 1 }); else await item.delete();
}

/* ---------- 요청 처리 ---------- */
const OUTCOME_KO = { critsuccess: "대성공", success: "성공", fail: "실패", critfail: "대실패" };
export const roll = (odds, rng = Math.random) => {
  const u = rng() * 100;
  return u < odds.great ? "critsuccess" : u < odds.success ? "success" : u >= 100 - odds.crit ? "critfail" : "fail";
};
const GOOD = o => o === "success" || o === "critsuccess";

async function forgeStart({ serviceId, actorId, kind = "action", targetId, materialId, catalystId, actionKey }, user) {
  const b = await loadForge();
  if (!b) fail("Action Forge 모듈을 찾을 수 없거나 불러오지 못했습니다.");
  const service = findService(serviceId, "smith");
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(service.npcId), c = service.config;
  const check = forgeCheck(service, npc, pc, { kind, targetId, materialId, catalystId, actionKey });
  if (!check.ok) fail(check.reason);
  const { target, material, catalyst, action, same, odds, mode } = check;
  const fx = odds.fx;
  return updateState(async state => {
    const limit = Math.floor(num(c.dailyLimit)), key = `forge:${pc.id}:${npc.id}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    if (limit > 0 && used >= limit) fail("오늘은 더 이상 이 대장장이에게 강화를 맡길 수 없습니다.");
    const paid = await charge(state, pc, npc.id, check.feeCp);
    // 특별 연출(이스터에그): 난타 → 기적의 빛(한 번에 성공) → 일반 판정 순으로 굴립니다.
    const er = Math.random() * 100, fz = Math.max(0, num(c.frenzyChance)), mr = Math.max(0, num(c.miracleChance));
    let event = er < fz ? "frenzy" : er < fz + mr ? "miracle" : "";
    const rolled = roll(odds);
    const outcome = event === "frenzy" ? "critsuccess" : event === "miracle" ? "success" : rolled;
    const egg = Math.random() * 100 < Math.max(0, num(c.hammerEggChance)) ? 1 + Math.floor(Math.random() * 6) : 0;
    if (outcome === "critsuccess" && !event) event = Math.random() < 0.5 ? "frenzy" : "burst"; // 대성공 연출: 가속 난타 또는 한 방의 빛무리
    const failEgg = outcome === "fail" && Math.random() * 100 < Math.max(0, num(c.failEggChance, 20)) ? (Math.random() < 0.5 ? "walk" : "slip") : "";
    const great = outcome === "critsuccess";
    const lines = []; // 변화 요약
    const tierBefore = check.tier;
    const protectedItem = fx.protect && outcome === "critfail";
    let destroyed = false;
    // 대성공 보너스: 아래 목록 중 하나만 무작위로 적용됩니다.
    const bonusPool = great ? [target.type === "weapon" && "damage", kind !== "dura" && hpMax(target) > 0 && "hp", bridge && grantsOn(target).length && "dc", kind === "action" && "use", "ability"].filter(Boolean) : [];
    const bonus = bonusPool.length ? bonusPool[Math.floor(Math.random() * bonusPool.length)] : "";
    const kindLabel = KINDS[kind].label;
    const info = { kind, kindLabel, targetName: target.name, targetImg: target.img, materialName: material?.name ?? "", catalystName: catalyst?.name ?? "", actionName: action?.name ?? kindLabel };

    if (kind === "action") {
      if (GOOD(outcome)) {
        const extra = (bonus === "use" ? 1 : 0) + fx.extraUse;
        if (mode === "freq") { const r = await raiseFrequency(target, same, 1 + extra); lines.push(`${action.name}의 사용 빈도 ${r.before} → ${r.after}`); }
        else { const r = await addAction(target, action, extra); lines.push(`${target.name}에 '${action.name}' 액션 부여 (${r.after})`); }
        await useItem(material);
      } else {
        await useItem(material);
        if (outcome === "critfail" && c.destroyOnCrit && !protectedItem) { await target.delete(); destroyed = true; }
      }
    } else if (kind === "tune") {
      const delta = great ? 2 : outcome === "success" ? 1 : outcome === "critfail" ? -1 : 0;
      if (delta) { const n = await shiftDC(target, delta); lines.push(`효과 DC ${delta > 0 ? "+" : ""}${delta} (${n}개 효과)`); }
    } else if (kind === "dura") {
      if (GOOD(outcome)) { const r = await changeHP(target, c, 1); lines.push(`내구도 ${r.before} → ${r.after}`); if (great) { const h = await changeHardness(target, 1); lines.push(`경도 ${h.before} → ${h.after}`); } }
      else if (outcome === "critfail") { const r = await changeHP(target, c, -1); lines.push(`내구도 ${r.before} → ${r.after}`); }
    } else if (kind === "hard") {
      if (GOOD(outcome)) { const h = await changeHardness(target, 1); lines.push(`경도 ${h.before} → ${h.after}`); if (great) { const r = await changeHP(target, c, 1); lines.push(`내구도 ${r.before} → ${r.after}`); } }
      else if (outcome === "critfail") { const h = await changeHardness(target, -1); lines.push(`경도 ${h.before} → ${h.after}`); }
    }
    // 강화 단계: 성공하면 오르고, 6단계 이상에서 실패하면 확률적으로 내려가며 부여된 행동의 횟수도 줄어듭니다.
    let tierAfter = tierBefore;
    if (!destroyed && kind === "action") {
      if (GOOD(outcome)) tierAfter = Math.min(check.transcend ? TIER_TRANSCEND : TIER_MAX, tierBefore + 1);
      else if (tierBefore >= 6 && Math.random() * 100 < clamp(num(c.downgradeChance, 50), 0, 100)) {
        tierAfter = tierBefore - 1;
        if (bridge) { const d = await weakenGrant(target); if (d) lines.push(d); }
      }
      if (tierAfter !== tierBefore || target.getFlag?.(ID, "forgeTier") == null) await target.update({ [`flags.${ID}.forgeTier`]: tierAfter });
      if (tierAfter !== tierBefore) lines.push(`${tierAfter > tierBefore ? "⬆" : "⬇"} 강화 단계 ${tierLabel(tierBefore)} → ${tierLabel(tierAfter)}`);
    }
    if (bonus && !destroyed) {
      if (bonus === "damage") lines.push(`✨ 대성공 보너스: 피해 +${await addDamageBonus(target)} (누적)`);
      else if (bonus === "hp") { const r = await changeHP(target, c, 1); lines.push(`✨ 대성공 보너스: 내구도 ${r.before} → ${r.after}`); }
      else if (bonus === "dc") { const d = await raiseDCToChar(target); lines.push(d ? `✨ 대성공 보너스: 낮은 효과 DC를 캐릭터 DC ${d}로 상향` : "✨ 대성공 보너스: 효과 DC가 이미 충분해 변화 없음"); }
      else if (bonus === "use") lines.push("✨ 대성공 보너스: 액션 사용 횟수 +1 추가");
      else if (bonus === "ability") { const p = await partialBoost(pc); lines.push(`✨ 대성공 보너스: ${p.label} 절반 상승 (누적 ${p.count}회${p.full ? ` → +${p.full}` : ""})`); }
    }
    if (fx.boost && GOOD(outcome)) { const p = await partialBoost(pc); lines.push(`🌸 셸린의 축복: ${p.label} 절반 상승 (누적 ${p.count}회${p.full ? ` → +${p.full}` : ""})`); }
    if (protectedItem) lines.push("신의 가호가 아이템의 파괴를 막아 주었습니다.");
    if (catalyst) { await useItem(catalyst); lines.push(`촉매 '${catalyst.name}' 소모`); }

    state.daily[key] = { day: state.day, count: used + 1 };
    state.daily[`forgeFirst:${pc.id}`] = state.day;
    useImpression(state, pc.id, npc.id);
    const head = GOOD(outcome) ? (great ? "대성공! " : "") : outcome === "fail" ? "강화에 실패했습니다. 아무 변화도 없습니다." : destroyed ? `${target.name}이(가) 산산조각 났습니다.` : "강화가 크게 어긋났습니다.";
    const text = [head, ...lines].filter(Boolean).join(" · ").replace(/^대성공! · /, "대성공! ");
    const session = {
      sid: uid(), serviceId, npcId: npc.id, npcName: npc.name, npcImg: npc.img, actorId: pc.id, actorName: pc.name, owners: ownerIds(pc),
      ...info, mode: mode ?? kind, odds: { success: odds.success, great: odds.great, fail: odds.fail, crit: odds.crit }, outcome, destroyed, text,
      event, failEgg, tierBefore, tierAfter, hammer: egg, seed: Math.floor(Math.random() * 4294967296)
    };
    broadcast("forge.open", session);
    setTimeout(() => notify(pc, "대장장이 강화", [
      `${npc.name} · ${pc.name}`, `${kindLabel}: ${info.targetName}${info.materialName ? ` ← ${info.materialName}의 '${info.actionName}'` : ""}${info.catalystName ? ` (촉매 ${info.catalystName})` : ""}`,
      `결과: ${OUTCOME_KO[outcome]}${event === "miracle" ? " (기적의 빛)" : ""} (대성공 ${odds.great}% / 성공 ${Math.round((odds.success - odds.great) * 10) / 10}% / 실패 ${odds.fail}% / 대실패 ${odds.crit}%)`, text,
      paid.free ? "수수료는 받지 않았습니다." : `수수료 ${fmtGp(paid.paidCp)}`
    ]).catch(err => console.warn(ID, err)), forgeTotalMs(event, failEgg));
    return { sid: session.sid, outcome, event, failEgg, text, paidCp: paid.paidCp, free: paid.free };
  });
}

/** GM: 촉매 아이템을 만들어 PC에게 줍니다(월드 아이템이 아니라 해당 액터 안에 생성). tier 1~5, relic은 abadar/shelyn/torag 또는 "" */
export async function createCatalyst(actor, tier, relic = "") {
  const label = relic && RELIC_CATALYSTS[relic] ? `${RELIC_CATALYSTS[relic].name}의 ${CATALYST_TIERS[tier - 1]} 성유물 촉매` : `${CATALYST_TIERS[tier - 1]} 촉매`;
  const fx = catalystEffects({ tier, relic });
  const html = `<p>대장장이의 강화 확률에 영향을 주는 촉매입니다. 강화할 때 촉매 칸에 올려 사용하며 한 번 쓰면 사라집니다.</p><p><strong>효과:</strong> ${fx.text}</p>`;
  const img = relic ? RELIC_CATALYSTS[relic].img : "icons/commodities/gems/gem-faceted-radiant-red.webp";
  const data = { name: label, type: "treasure", img, system: { description: { value: html }, quantity: 1, level: { value: tier * 2 - 1 }, price: { value: { gp: tier * tier * 10 } }, bulk: { value: 0.1 }, traits: { value: relic ? ["magical"] : [], rarity: relic ? "rare" : "common" } }, flags: { [ID]: { forgeCatalyst: { tier, relic } } } };
  if (actor) return actor.createEmbeddedDocuments("Item", [data]);
  return Item.create(data);
}

export function registerForgeActions() { registerAction("forge.start", forgeStart); }
