import { ID, esc, num, list, rows, clamp, fail, getState, updateState, getConfig, getContent, getActor, getPC, assertOwner, findService, flagsOf, levelOf, toCp, fmtGp, takeCp, physicalItems, priceCp, quantityOf, registerAction, notify } from "./core.js";
import { charge, consumeBonus } from "./impression.js";
import { createEffect, applyInstant, deleteItems, moduleEffects, rollTexts, relicRules, ICONS } from "./grant.js";
import { rollAlternative, resolveOps, mergeOps, invertOps, describeOps } from "./effects.js";
import { RELIC_GRADES, alignSign } from "../data/deities.js";

export const getDeity = id => getContent().deities.find(d => d.id === id);
export const npcFaith = actor => actor?.getFlag(ID, "faith") ?? "";
const squash = s => String(s ?? "").replace(/[\s\-·']/g, "").toLowerCase();
const namesOf = d => [d.name, d.id, ...(d.aliases ?? [])].map(squash).filter(n => n.length > 1);

export function pcFaith(actor) {
  const override = actor.getFlag(ID, "faith");
  if (override) return override;
  const items = actor.items.filter(i => i.type === "deity");
  for (const item of items) {
    const candidates = [item.name, item.slug, item.system?.slug].map(squash);
    const found = getContent().deities.find(d => namesOf(d).some(n => candidates.some(c => c === n || c.includes(n))));
    if (found) return found.id;
  }
  return "";
}

/* ---------- 신앙도(신앙별 점수)와 카르마(선악 축) ----------
 * 신앙도: PC가 신앙마다 따로 갖는 점수(-1000~1000). 음수면 그 신앙의 저주가 걸릴 수 있습니다.
 * 카르마: 선 신앙의 신앙도를 얻으면 선 쪽으로, 악 신앙이면 악 쪽으로 같은 만큼 이동하는 하나의 축(state.karma, 선=+).
 *         PC에게 보이는 카르마는 자기 신앙이 선이면 축 값, 악이면 축 값의 부호를 뒤집은 값입니다(중립 신앙은 0). */
export const devotionOf = (state, actorId, deityId) => state.devotion[actorId]?.[deityId] ?? 0;
export function addDevotion(state, actorId, deityId, delta) {
  const m = (state.devotion[actorId] ??= {});
  const before = m[deityId] ?? 0;
  const after = clamp(before + Math.round(delta), -1000, 1000);
  m[deityId] = after;
  const gain = Math.max(0, after) - Math.max(0, before); // 0 아래를 메우는 만큼은 '획득'으로 치지 않습니다.
  const sign = alignSign(getDeity(deityId));
  if (gain > 0 && sign) state.karma[actorId] = clamp((state.karma[actorId] ?? 0) + sign * gain, -1000, 1000);
  return after;
}
export const karmaAxis = (state, actorId) => state.karma[actorId] ?? 0;
/** PC 자신의 신앙 기준 카르마. 신앙이 중립이거나 없으면 0 */
export function karmaOf(state, actor) {
  const sign = alignSign(getDeity(pcFaith(actor)));
  return sign * karmaAxis(state, actor.id) || 0;
}
export async function spendKarma(state, actor, amount) {
  const sign = alignSign(getDeity(pcFaith(actor)));
  if (!sign) fail("중립이거나 신앙이 없는 캐릭터는 카르마를 쓸 수 없습니다.");
  if (karmaOf(state, actor) < amount) fail(`카르마가 부족합니다. (필요: ${amount})`);
  state.karma[actor.id] = karmaAxis(state, actor.id) - sign * amount;
}
function dailyDevotion(state, actorId, deityId, delta, tag) {
  const key = `devotion-${tag}:${actorId}:${deityId}`;
  if (state.daily[key] === state.day || !delta) return;
  state.daily[key] = state.day;
  addDevotion(state, actorId, deityId, delta);
}
async function devotionAction({ actorId, deityId, delta, set, reason, karma }) {
  const actor = getPC(actorId);
  return updateState(async state => {
    if (karma !== undefined && karma !== null) {
      const sign = alignSign(getDeity(pcFaith(actor))) || 1;
      const before = karmaOf(state, actor);
      state.karma[actorId] = clamp(sign * num(karma), -1000, 1000);
      await notify(actor, "카르마", [`${actor.name}: ${before} → ${karmaOf(state, actor)}`, reason ?? ""]);
      return karmaOf(state, actor);
    }
    const deity = getDeity(deityId) ?? fail("신앙을 선택하세요.");
    const before = devotionOf(state, actorId, deityId);
    const target = set !== undefined && set !== null ? num(set) : before + num(delta);
    const after = addDevotion(state, actorId, deityId, target - before);
    await notify(actor, `${deity.name} 신앙도`, [`${actor.name}: ${before} → ${after}`, reason ?? ""]);
    return after;
  });
}

/* ---------- 축복 ---------- */
export function upgradeChances(points, cfg = getConfig()) {
  const unlock = list(cfg.upUnlock), chance = list(cfg.upChance);
  const result = [0, 1, 2, 3].map(i => (points > 0 && points >= unlock[i] ? chance[i] * Math.min(1000, points) / 1000 : 0));
  const total = result.reduce((a, b) => a + b, 0);
  return total > 100 ? result.map(r => r * 100 / total) : result;
}
export function rollTier(points, cfg = getConfig(), rng = Math.random) {
  const chances = upgradeChances(points, cfg);
  let roll = rng() * 100;
  for (let i = 3; i >= 0; i--) { if (roll < chances[i]) return i + 2; roll -= chances[i]; }
  return 1;
}

export async function grantBlessing(state, actor, deity, tier, { npcDeityId = "", days = 1, source = "축복" } = {}) {
  const own = pcFaith(actor) === deity.id;
  const npcMatch = npcDeityId === deity.id;
  const ops = rollTexts([deity.tiers[tier - 1], npcMatch && deity.npcBonus, own && deity.pcBonus], levelOf(actor));
  const lasting = ops.filter(o => !["gold", "hero"].includes(o.kind));
  const cfg = getConfig();
  let effect = null;
  if (lasting.length) {
    const current = moduleEffects(actor, "blessing");
    const same = current.filter(i => flagsOf(i).deityId === deity.id);
    const others = current.filter(i => !same.includes(i)).sort((a, b) => num(flagsOf(a).order) - num(flagsOf(b).order));
    const overflow = others.slice(0, Math.max(0, others.length - Math.max(1, num(cfg.maxBlessings, 1)) + 1));
    await deleteItems(actor, [...same, ...overflow]);
    effect = await createEffect(actor, {
      name: `축복: ${deity.name} (${tier}단계)`, img: ICONS.blessing, ops,
      lines: [source, npcMatch ? "서비스 제공자의 신앙 일치 추가 효과" : "", own ? "자신의 신앙 일치 추가 효과" : ""],
      flags: { kind: "blessing", deityId: deity.id, tier, expiresDay: state.day + Math.max(1, days), order: Date.now() }
    });
  }
  await applyInstant(actor, ops);
  return { tier, deity: deity.name, text: describeOps(ops), effectId: effect?.id ?? null, npcMatch, own };
}

export async function giveRelic(actor, deity, relic) {
  const rarity = { common: "common", relic: "uncommon", legend: "rare", myth: "unique" }[relic.grade] ?? "common";
  const name = `${relic.name} [${deity.name} ${RELIC_GRADES[relic.grade]} 성물]`;
  const html = [relic.desc, `착용·장비 중 효과: ${relic.effect}`].map(t => `<p>${esc(t)}</p>`).join("");
  await actor.createEmbeddedDocuments("Item", [{
    name, type: "equipment", img: relic.img || ICONS.relic,
    system: {
      description: { value: html }, level: { value: num(relic.level, 1) }, price: { value: { gp: num(relic.price) } }, quantity: 1,
      bulk: { value: 0.1 }, usage: { value: "held-in-one-hand" }, traits: { value: ["magical"], rarity }, rules: relicRules(relic.effect, relic.name)
    },
    flags: { [ID]: { relicOf: deity.id, relicId: relic.id, grade: relic.grade } }
  }]);
  return name;
}
export function pickRelic(deity, weightText, rng = Math.random) {
  const grades = Object.keys(RELIC_GRADES), weights = list(weightText);
  const pool = grades.map((g, i) => ({ items: deity.relics.filter(r => r.grade === g), w: Math.max(0, weights[i] ?? 0) })).filter(p => p.items.length && p.w > 0);
  let roll = rng() * pool.reduce((s, p) => s + p.w, 0);
  for (const p of pool) { if (roll < p.w) return p.items[Math.floor(rng() * p.items.length)]; roll -= p.w; }
  return null;
}
async function maybeRelic(actor, deity, chance, cfg) {
  if (Math.random() * 100 >= chance) return null;
  const relic = pickRelic(deity, cfg.relicWeights);
  return relic ? giveRelic(actor, deity, relic) : null;
}

export function offeringCandidates(actor, deity) {
  const names = namesOf(deity);
  return physicalItems(actor).filter(i => {
    const f = flagsOf(i);
    if (f.collateral || f.rental || quantityOf(i) < 1 || priceCp(i, 1) <= 0) return false;
    return f.relicOf === deity.id || f.offeringFor === deity.id || names.some(n => squash(i.name).includes(n));
  });
}
export function offeringResult(table, valueCp) {
  const row = rows(table).map(r => r.map(Number)).filter(r => valueCp >= toCp(r[0])).sort((a, b) => b[0] - a[0])[0];
  return row ? { tier: clamp(row[1] || 1, 1, 5), relicChance: row[2] || 0 } : null;
}
export const freeKey = (cfg, actorId, npcId) => (cfg.freeScope === "npc" ? `free:${actorId}:${npcId}` : `free:${actorId}`);
export const paidPrices = service => { const p = list(service.config.paid); return [2, 3, 4, 5].map((tier, i) => ({ tier, cp: toCp(p[i] ?? 0) })).filter(x => x.cp > 0); };

/** 요청 가능한 신앙: NPC의 신앙, 허용 시 PC 자신의 신앙 */
export function blessingChoices(service, actor) {
  const ids = [npcFaith(game.actors.get(service.npcId))];
  if (service.config.allowOwn) ids.push(pcFaith(actor));
  return [...new Set(ids)].map(getDeity).filter(Boolean);
}

async function bless({ serviceId, actorId, deityId, mode, tier, itemId }, user) {
  const service = findService(serviceId, "blessing");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const npc = getActor(service.npcId);
  const deity = blessingChoices(service, actor).find(d => d.id === deityId) ?? fail("이 NPC에게 요청할 수 없는 신앙입니다.");
  const cfg = getConfig(), c = service.config;
  return updateState(async state => {
    const options = { npcDeityId: npcFaith(npc), days: num(c.paidDays, 1) };
    let result, relic = null;
    if (mode === "free") {
      if (!c.free) fail("무료 축복을 제공하지 않습니다.");
      const key = freeKey(cfg, actorId, npc.id);
      if (state.daily[key] === state.day) fail("오늘의 무료 축복은 이미 받았습니다.");
      const up0 = consumeBonus(state, actorId, npc.id, "upgrade");
      result = await grantBlessing(state, actor, deity, Math.min(5, rollTier(devotionOf(state, actorId, deityId), cfg) + (up0 ? 1 : 0)), { ...options, days: 1, source: `${npc.name}의 일일 축복` });
      state.daily[key] = state.day;
    } else if (mode === "paid") {
      const price = paidPrices(service).find(p => p.tier === Number(tier)) ?? fail("판매하지 않는 단계입니다.");
      await charge(state, actor, npc.id, price.cp);
      const up1 = consumeBonus(state, actorId, npc.id, "upgrade");
      result = await grantBlessing(state, actor, deity, Math.min(5, price.tier + (up1 ? 1 : 0)), { ...options, source: `${npc.name}에게 ${fmtGp(price.cp)} 납부` });
      relic = await maybeRelic(actor, deity, num(c.paidRelicChance), c);
      dailyDevotion(state, actorId, deityId, num(cfg.paidKarma), "paid");
    } else if (mode === "offer") {
      if (!c.offering) fail("봉헌을 받지 않습니다.");
      const item = offeringCandidates(actor, deity).find(i => i.id === itemId) ?? fail("봉헌할 수 없는 아이템입니다.");
      const reward = offeringResult(c.offeringTable, priceCp(item, 1)) ?? fail("봉헌하기에는 가치가 부족합니다.");
      const offered = item.name;
      if (quantityOf(item) > 1) await item.update({ "system.quantity": quantityOf(item) - 1 });
      else await deleteItems(actor, [item]);
      const rolled = rollTier(devotionOf(state, actorId, deityId), cfg);
      const up2 = consumeBonus(state, actorId, npc.id, "upgrade");
      result = await grantBlessing(state, actor, deity, Math.min(5, Math.max(reward.tier, rolled) + (up2 ? 1 : 0)), { ...options, source: `'${offered}' 봉헌` });
      relic = await maybeRelic(actor, deity, reward.relicChance, c);
      dailyDevotion(state, actorId, deityId, num(cfg.offerKarma), "offer");
    } else fail("알 수 없는 요청입니다.");
    await notify(actor, `${deity.name}의 축복`, [`${actor.name}: ${result.tier}단계`, result.text, relic ? `성물을 받았습니다: ${relic}` : ""]);
    return { ...result, relic };
  });
}

export const extendCost = (service, effect, days) => toCp(num(service.config.extendPrice) * num(flagsOf(effect).tier, 1) * days);
async function extend({ serviceId, actorId, effectId, days }, user) {
  const service = findService(serviceId, "blessing");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const effect = moduleEffects(actor, "blessing").find(e => e.id === effectId) ?? fail("연장할 축복이 없습니다.");
  const n = clamp(Math.floor(num(days, 1)), 1, 30);
  await takeCp(actor, extendCost(service, effect, n));
  const until = flagsOf(effect).expiresDay + n;
  await effect.update({ [`flags.${ID}.expiresDay`]: until });
  await notify(actor, "축복 연장", `${effect.name}: ${until}일차 시작 전까지`);
}

/* ---------- 저주 ---------- */
export function curseTier(points, cfg = getConfig()) {
  if (points >= 0) return 0;
  const starts = list(cfg.curseTiers);
  let tier = 0;
  starts.slice(0, 5).forEach((s, i) => { if (-points >= s) tier = i + 1; });
  return tier;
}
export function curseOps(deity, tier, level) {
  const custom = deity.curses?.[tier - 1]?.trim();
  if (custom) return mergeOps(resolveOps(rollAlternative(custom), level));
  return invertOps(mergeOps(resolveOps(rollAlternative(deity.tiers[tier - 1]), level)));
}
export async function applyCurse(state, actor, deity, tier) {
  const cfg = getConfig();
  const same = moduleEffects(actor, "curse").filter(i => flagsOf(i).deityId === deity.id);
  if (same.some(i => flagsOf(i).tier >= tier)) return null;
  await deleteItems(actor, same);
  const ops = curseOps(deity, tier, levelOf(actor));
  await createEffect(actor, {
    name: `저주: ${deity.name} (${tier}단계)`, img: ICONS.curse, ops, lines: [`${deity.name}의 노여움`],
    flags: { kind: "curse", deityId: deity.id, tier, locked: true, expiresDay: num(cfg.curseDays) > 0 ? state.day + num(cfg.curseDays) : null }
  });
  await applyInstant(actor, ops);
  return `${actor.name}: ${deity.name}의 ${tier}단계 저주 (${describeOps(ops)})`;
}

/* ---------- 해주 ---------- */
export function isCurse(item) {
  const f = flagsOf(item);
  if (f.kind === "curse" || f.markedCurse) return true;
  if (f.kind) return false;
  return !!item.system?.traits?.value?.includes?.("curse") || /저주|curse/i.test(`${item.name} ${item.slug ?? item.system?.slug ?? ""}`);
}
export function curseCandidates(actor, user = game.user) {
  const cfg = getConfig();
  return actor.items.filter(i => {
    if (!["effect", "condition", "affliction"].includes(i.type)) return false;
    if (["loan", "blessing"].includes(flagsOf(i).kind)) return false;
    if (isCurse(i)) return true;
    if (i.system?.unidentified && !user.isGM) return false;
    return user.isGM || !!cfg.uncurseAny;
  }).sort((a, b) => Number(isCurse(b)) - Number(isCurse(a)));
}
export function uncurseTerms(service, actor, item, state = getState()) {
  const cfg = getConfig(), c = service.config;
  const costs = list(cfg.uncurseCosts);
  const level = levelOf(actor);
  const record = state.uncurse[`${service.npcId}:${actor.id}:${item.id}`];
  const curseLevel = flagsOf(item).kind === "curse" ? level : Number(item.system?.level?.value || level);
  const raw = num(c.uncurseFixed, -1) >= 0 ? num(c.uncurseFixed)
    : num(cfg.uncurseBase) + (levelOf(game.actors.get(service.npcId)) - curseLevel) * num(cfg.uncurseStep) + num(c.uncurseBonus);
  const chance = num(c.uncurseFixed, -1) >= 0 ? clamp(raw, 0, 100) : clamp(raw, num(cfg.uncurseMin), num(cfg.uncurseMax));
  const costCp = record?.paid ? 0 : toCp((costs[clamp(level, 1, costs.length) - 1] ?? 0) * num(c.uncurseCostPct, 100) / 100);
  return { chance, costCp, waiting: record?.lastDay === state.day, retry: !!record?.paid };
}
export const offersUncurse = s => s.type === "uncurse" || (s.type === "blessing" && s.config.uncurse);

async function uncurse({ serviceId, actorId, itemId }, user) {
  const service = findService(serviceId, ["blessing", "uncurse"]);
  if (!offersUncurse(service)) fail("해주를 제공하지 않습니다.");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const item = curseCandidates(actor, user).find(i => i.id === itemId) ?? fail("해주할 수 없는 효과입니다.");
  return updateState(async state => {
    const terms = uncurseTerms(service, actor, item, state);
    if (terms.waiting) fail("오늘은 이미 시도했습니다. 다음 날 다시 시도하세요.");
    await charge(state, actor, service.npcId, terms.costCp);
    const key = `${service.npcId}:${actor.id}:${item.id}`;
    const boosted = consumeBonus(state, actor.id, service.npcId, "upgrade");
    const chance = Math.min(100, terms.chance + (boosted ? 25 : 0));
    const success = Math.random() * 100 < chance;
    const name = item.name;
    if (success) { await deleteItems(actor, [item]); delete state.uncurse[key]; }
    else state.uncurse[key] = { paid: true, lastDay: state.day };
    await notify(actor, success ? "해주 성공" : "해주 실패", [`${actor.name}: ${name}`, `성공률 ${chance}%${boosted ? " (상위 보상 +25%)" : ""}${terms.costCp ? ` · 비용 ${fmtGp(terms.costCp)}` : " · 추가 비용 없음"}`, success ? "" : "다음 날 추가 비용 없이 다시 시도할 수 있습니다."]);
    return { success, chance, name };
  });
}

export function registerFaithActions() {
  registerAction("faith.devotion", devotionAction, { gm: true });
  registerAction("faith.bless", bless);
  registerAction("faith.extend", extend);
  registerAction("faith.uncurse", uncurse);
  registerAction("faith.mark", async ({ actorId, itemId, flag, value }) => {
    if (!["markedCurse", "offeringFor"].includes(flag)) fail("잘못된 표시입니다.");
    const item = getActor(actorId).items.get(itemId) ?? fail("아이템이 없습니다.");
    await item.update({ [`flags.${ID}.${flag}`]: value });
  }, { gm: true });
  registerAction("faith.giveRelic", async ({ actorId, deityId, relicId }) => {
    const actor = getActor(actorId), deity = getDeity(deityId);
    const relic = deity?.relics.find(r => r.id === relicId) ?? fail("성물이 없습니다.");
    const name = await giveRelic(actor, deity, relic);
    await notify(actor, "성물 지급", `${actor.name}: ${name}`);
  }, { gm: true });
}
