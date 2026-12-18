// 대화로 일어나는 일들(GM이 대신 실행): 가벼운 대화, 사소한 의뢰, 아이템 제공, 색다른 화제
import {
  ID, uid, num, list, clamp, fail, getState, updateState, getConfig, getActor, getPC, assertOwner, levelOf, flagsOf, giveCp, toCp, fmtGp,
  physicalItems, priceCp, quantityOf, hasContents, registerAction, notify
} from "./core.js";
import { getDeity, npcFaith, pcFaith, addDevotion, pickRelic, giveRelic } from "./faith.js";
import { adjustCredit } from "./loans.js";
import { addImpression, setBonus, bonusOf } from "./impression.js";
import { deleteItems } from "./grant.js";
import { createQuest, completeQuest } from "./quest-bridge.js";
import {
  profileOf, casualTopics, faithTopics, faithTalkOf, errandList, errandById, eventIds, eventById, buildCasual, buildFaith, matchesSpec, tasteOf
} from "./talk-text.js";
import { alignOf } from "../data/deities.js";
import { NEEDS } from "../data/talk-topics.js";

const pair = (a, n) => `${a}:${n}`;
const weighted = (items, weights, rng = Math.random) => {
  const ws = items.map((_, i) => Math.max(0, weights[i] ?? 0));
  let roll = rng() * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i++) { if (roll < ws[i]) return items[i]; roll -= ws[i]; }
  return items[items.length - 1];
};
export const seedOf = (actorId, npcId) => `${actorId}:${npcId}`;
export function profileFor(npc, pc) {
  const deity = getDeity(npcFaith(npc));
  return profileOf({ personality: npc.getFlag(ID, "personality") || "polite", job: npc.getFlag(ID, "job") ?? "", deityName: deity?.name ?? "", pc: pc?.name ?? "여행자" });
}
/** PC와 NPC 신앙의 성향이 정반대(선↔악)인가 */
export function isHostile(pc, npc) {
  const a = alignOf(getDeity(pcFaith(pc))), b = alignOf(getDeity(npcFaith(npc)));
  return (a === "good" && b === "evil") || (a === "evil" && b === "good");
}
const talkedOf = (state, actorId, npcId) => (state.talked[actorId] ??= {})[npcId] ??= {};
export const activeErrand = (state, actorId, npcId) => state.errands.find(e => e.actorId === actorId && e.npcId === npcId && e.status === "active") ?? null;

/* ---------- 상태(대화창을 열 때): 색다른 화제 등장 여부를 하루 한 번 정합니다 ---------- */
async function status({ npcId, actorId }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  return updateState(state => {
    const key = pair(actorId, npcId);
    let rec = state.events[key];
    if (!rec || rec.day !== state.day) {
      const ids = eventIds();
      rec = state.events[key] = { day: state.day, available: Math.random() * 100 < num(cfg.eventChance), eventId: ids[Math.floor(Math.random() * ids.length)], done: false };
    }
    const errand = activeErrand(state, actorId, npcId);
    return {
      event: rec.available && !rec.done ? { eventId: rec.eventId } : null,
      errand: errand ? { errandId: errand.errandId } : null,
      known: !!state.known[actorId]?.[npcId],
      day: state.day
    };
  });
}

/* ---------- 가벼운 대화: 종류와 소재 고르기 ---------- */
async function pickChat({ npcId, actorId }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  const profile = profileFor(npc, pc);
  const deity = getDeity(npcFaith(npc));
  return updateState(state => {
    // 같은 날 가벼운 대화는 PC마다 NPC당 정해진 횟수만 가능합니다. 넘기면 다른 대화 대신 거절·조언 대사가 나옵니다.
    const limit = Math.max(0, Math.floor(num(cfg.chatDailyLimit, 1)));
    const log = ((state.chatDay ??= {})[actorId] ??= {})[npcId];
    const today = log && log.day === state.day ? log : (state.chatDay[actorId][npcId] = { day: state.day, count: 0, refused: 0 });
    if (limit > 0 && today.count >= limit) {
      const attempt = today.refused++;
      const pester = attempt >= 3 || (attempt >= 1 && Math.random() < 0.4);
      return { kind: "limit", pester, attempt };
    }
    today.count += 1;
    const done = talkedOf(state, actorId, npcId);
    const doneErrands = new Set(state.errands.filter(e => e.actorId === actorId && e.npcId === npcId).map(e => e.errandId));
    const kinds = ["casual"], weights = [list(cfg.chatWeights)[0] ?? 50];
    if (!activeErrand(state, actorId, npcId) && errandList().some(e => !doneErrands.has(e.id))) { kinds.push("errand"); weights.push(list(cfg.chatWeights)[1] ?? 25); }
    if (deity) { kinds.push("faith"); weights.push(list(cfg.chatWeights)[2] ?? 25); }
    const kind = weighted(kinds, weights);
    let topicId, replay = false, learned = false;
    if (kind === "casual") {
      const all = casualTopics(profile.group), fresh = all.filter(t => !done[`casual:${t.id}`]);
      replay = !fresh.length;
      topicId = (fresh.length ? fresh : all)[Math.floor(Math.random() * (fresh.length || all.length))].id;
    } else if (kind === "faith") {
      const all = faithTopics(deity.id), fresh = all.filter(t => !done[`faith:${t.id}`]);
      replay = !fresh.length;
      topicId = (fresh.length ? fresh : all)[Math.floor(Math.random() * (fresh.length || all.length))].id;
      const known = (state.known[actorId] ??= {});
      if (!known[npcId]) {
        known[npcId] = true; learned = true;
        if (isHostile(pc, npc)) addImpression(state, actorId, npcId, -Math.abs(num(cfg.hostileImpression)));
      }
    } else {
      const fresh = errandList().filter(e => !doneErrands.has(e.id));
      topicId = fresh[Math.floor(Math.random() * fresh.length)].id;
    }
    return { kind, topicId, replay, learned };
  });
}

/* ---------- 일반·신앙 대화: 대답 ---------- */
async function answerChat({ npcId, actorId, kind, topicId, choice }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  const profile = profileFor(npc, pc);
  const idx = Math.floor(num(choice, -1));
  if (!["casual", "faith"].includes(kind) || idx < 0 || idx > 2) fail("잘못된 대답입니다.");
  return updateState(state => {
    const done = talkedOf(state, actorId, npcId), key = `${kind}:${topicId}`;
    if (done[key]) return { positive: done[key].positive, replay: true };
    let positive, stance;
    if (kind === "casual") {
      if (!casualTopics(profile.group).some(t => t.id === topicId)) fail("알 수 없는 소재입니다.");
      positive = Math.random() * 100 < num(cfg.chatPositive);
      if (positive && Math.random() * 100 < num(cfg.chatImpressionChance)) addImpression(state, actorId, npcId, num(cfg.chatImpressionGain, 1));
    } else {
      const deity = getDeity(npcFaith(npc)) ?? fail("이 NPC에게는 신앙이 없습니다.");
      const [deityId, ai] = topicId.split(":");
      if (deityId !== deity.id) fail("알 수 없는 소재입니다.");
      stance = buildFaith(deity.id, Number(ai), profile, seedOf(actorId, npcId)).choices[idx];
      let p = stance.w;
      if (pcFaith(pc) === deity.id) p += 0.1;
      if (isHostile(pc, npc)) p -= 0.15;
      positive = Math.random() < clamp(p, 0.05, 0.95);
      if (positive) { if (Math.random() * 100 < num(cfg.chatDevotionChance)) addDevotion(state, actorId, deity.id, num(cfg.chatDevotionGain, 2)); }
      else addDevotion(state, actorId, deity.id, -Math.abs(num(cfg.chatDevotionLoss, 2)));
    }
    done[key] = { positive, choice: idx, day: state.day };
    return { positive, replay: false };
  });
}

/* ---------- 사소한 의뢰 ---------- */
const questData = (pc, npc, errand) => ({
  title: `${npc.name}의 부탁: ${errand.title}`,
  description: `<p>${npc.name}이(가) ${errand.need}을(를) 구해다 달라고 부탁했습니다.</p><p>${errand.why}</p>`,
  giver: { actorId: npc.id, name: npc.name, img: npc.img }, assignees: [pc.id], instant: true,
  objectives: [{ text: `${errand.need} 1개를 ${npc.name}에게 전달한다.` }],
  rewards: [{ type: "text", text: `${npc.name}의 호감` }], source: ID, errandId: errand.id
});
async function errandAccept({ npcId, actorId, errandId }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId);
  const errand = errandById(errandId) ?? fail("알 수 없는 의뢰입니다.");
  return updateState(async state => {
    if (activeErrand(state, actorId, npcId)) fail("이미 진행 중인 의뢰가 있습니다.");
    if (state.errands.some(e => e.actorId === actorId && e.npcId === npcId && e.errandId === errandId)) fail("이미 받았던 의뢰입니다.");
    const q = await createQuest(questData(pc, npc, errand));
    state.errands.push({ id: uid(), actorId, npcId, errandId, status: "active", day: state.day, questId: q.id });
    await notify(pc, "의뢰 수락", [`${pc.name} ← ${npc.name}: ${errand.title}`, `${errand.need} 1개를 전달하세요.${q.linked ? " (퀘스트 모듈에 등록됨)" : ""}`]);
    return { linked: q.linked };
  });
}
const factsOf = item => ({ type: item.type, name: item.name, traits: item.system?.traits?.value ?? [], priceGp: priceCp(item, 1) / 100, level: Number(item.system?.level?.value ?? 0) });
const giftable = item => {
  const f = flagsOf(item);
  return !f.collateral && !f.rental && !f.contract && quantityOf(item) >= 1 && !item.system?.equipped?.invested;
};
export function errandCandidates(actor, need) {
  return physicalItems(actor).filter(i => giftable(i) && !hasContents(actor, i) && matchesSpec(factsOf(i), need) && priceCp(i, 1) >= toCp(need.minGp ?? 0));
}
async function consumeOne(actor, item) {
  if (quantityOf(item) > 1) await item.update({ "system.quantity": quantityOf(item) - 1 });
  else await deleteItems(actor, [item]);
}
async function errandReport({ npcId, actorId, itemId }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  return updateState(async state => {
    const rec = activeErrand(state, actorId, npcId) ?? fail("진행 중인 의뢰가 없습니다.");
    const errand = errandById(rec.errandId);
    const items = errandCandidates(pc, errand.need);
    const item = (itemId ? items.find(i => i.id === itemId) : items[0]) ?? fail(`필요한 물건이 없습니다: ${errand.need.label}`);
    const name = item.name;
    await consumeOne(pc, item);
    rec.status = "done";
    addImpression(state, actorId, npcId, num(cfg.errandImpression, 8));
    await completeQuest(rec.questId, { actorId, npcId, errandId: rec.errandId });
    await notify(pc, "의뢰 완료", [`${pc.name}: ${errand.title}`, `'${name}'을(를) 전달했고, ${npc.name}의 호감을 얻었습니다.`]);
    return { itemName: name };
  });
}

/* ---------- 아이템 제공 ---------- */
export function giftMatches(item, npc, pc) {
  const f = factsOf(item), flags = flagsOf(item), deity = getDeity(npcFaith(npc));
  const profile = profileFor(npc, pc);
  const faithWords = deity ? [deity.name, ...(deity.aliases ?? []), ...(faithTalkOf(deity.id).gift ?? [])] : [];
  return {
    job: matchesSpec(f, profile.group.gift),
    personality: matchesSpec(f, tasteOf(npc.getFlag(ID, "personality"))),
    faith: !!deity && (flags.relicOf === deity.id || flags.offeringFor === deity.id || matchesSpec(f, { words: faithWords }))
  };
}
export const giftCandidates = actor => physicalItems(actor).filter(i => giftable(i) && !hasContents(actor, i) && priceCp(i, 1) > 0);
async function gift({ npcId, actorId, itemId }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  const item = giftCandidates(pc).find(i => i.id === itemId) ?? fail("줄 수 없는 아이템입니다.");
  return updateState(async state => {
    const key = `gift:${pair(actorId, npcId)}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    if (used >= Math.max(1, num(cfg.giftDaily, 3))) fail("오늘은 이 NPC에게 더 이상 선물할 수 없습니다.");
    const match = giftMatches(item, npc, pc);
    const scale = 1 + Math.min(20, Number(item.system?.level?.value ?? 0)) / 10;
    const gains = { credit: 0, impression: 0, devotion: 0 };
    if (match.job) { gains.credit = Math.max(1, Math.round(num(cfg.giftCredit, 3) * scale)); adjustCredit(state, actorId, npcId, gains.credit); }
    if (match.personality) { gains.impression = Math.max(1, Math.round(num(cfg.giftImpression, 3) * scale)); addImpression(state, actorId, npcId, gains.impression); }
    const deity = getDeity(npcFaith(npc));
    if (match.faith && deity) { gains.devotion = Math.max(1, Math.round(num(cfg.giftDevotion, 3) * scale)); addDevotion(state, actorId, deity.id, gains.devotion); }
    const name = item.name;
    await consumeOne(pc, item);
    state.daily[key] = { day: state.day, count: used + 1 };
    await notify(pc, "선물", [`${pc.name} → ${npc.name}: ${name}`]);
    return { match, matched: match.job || match.personality || match.faith, itemName: name };
  });
}

/* ---------- 색다른 화제 ---------- */
export const DC_BY_LEVEL = [14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];
export const dcForLevel = (level, adjust = 0) => DC_BY_LEVEL[clamp(Math.floor(level), 0, 25)] + num(adjust);
// PF2e 파티 보물표의 레벨별 화폐(GP)
export const CURRENCY_BY_LEVEL = [0, 40, 70, 120, 200, 320, 500, 720, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 12000, 17000, 25000, 35000, 50000, 70000];
export const goldForLevel = (level, pct) => Math.max(1, Math.round(CURRENCY_BY_LEVEL[clamp(Math.floor(level), 1, 20)] * num(pct) / 100));

export function degreeFrom(total, dc, natural) {
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (natural === 20) d = Math.min(3, d + 1);
  if (natural === 1) d = Math.max(0, d - 1);
  return d;
}
async function rollSkill(actor, slug, dc, bonus = 0) {
  const stat = actor.skills?.[slug] ?? actor.getStatistic?.(slug);
  if (stat?.roll) {
    try {
      const r = await stat.roll({ dc: { value: dc }, skipDialog: true });
      const natural = r?.dice?.[0]?.total;
      const base = r?.degreeOfSuccess;
      if (base !== undefined && base !== null) return { degree: bonus ? degreeFrom(r.total + bonus, dc, natural) : base, total: r.total + bonus };
    } catch (err) { console.warn(`${ID} | 기술 굴림 실패, 직접 굴립니다.`, err); }
  }
  const roll = await new Roll("1d20").evaluate();
  const mod = Number(stat?.mod ?? stat?.check?.mod ?? 0);
  const natural = roll.dice?.[0]?.total ?? roll.total;
  return { degree: degreeFrom(roll.total + mod + bonus, dc, natural), total: roll.total + mod + bonus };
}
/** 도움 굴림(PF2e '도움'): 같은 기술로 DC 20. 성공 +1, 대성공 +2, 대실패 -1. 상황 보너스는 겹치지 않으므로 가장 큰 값 하나만 씁니다. */
export const AID_DC = 20;
export const aidBonus = degrees => {
  const best = Math.max(0, ...degrees.map(d => (d === 3 ? 2 : d === 2 ? 1 : 0)));
  return best > 0 ? best : degrees.includes(0) ? -1 : 0;
};
async function rollAid(helpers, slug, mainActorId) {
  const out = [];
  for (const id of [...new Set(helpers ?? [])].slice(0, 4)) {
    const a = game.actors.get(id);
    if (!a || a.type !== "character" || a.id === mainActorId) continue;
    const r = await rollSkill(a, slug, AID_DC);
    out.push({ name: a.name, degree: r.degree });
  }
  return { helpers: out, bonus: aidBonus(out.map(h => h.degree)) };
}
const REWARD_KINDS = ["free", "upgrade", "gold", "relic"];
async function applyReward(state, pc, npc, kind, cfg) {
  const level = levelOf(pc);
  if ((kind === "free" || kind === "upgrade") && bonusOf(state, pc.id, npc.id)) kind = "gold";
  const deity = getDeity(npcFaith(npc));
  if (kind === "relic") {
    const relic = deity ? pickRelic(deity, cfg.eventRelicWeights) : null;
    if (relic) return `신앙 아이템 '${await giveRelic(pc, deity, relic)}'`;
    kind = "gold";
  }
  if (kind === "gold") { const gp = goldForLevel(level, cfg.eventGoldPct); await giveCp(pc, toCp(gp)); return `${fmtGp(toCp(gp))}`; }
  setBonus(state, pc.id, npc.id, kind);
  return kind === "free" ? "다음 서비스 한 번 무료" : "다음 서비스 한 단계 높은 보상";
}
async function eventAnswer({ npcId, actorId, choice, helpers }, user) {
  const pc = getPC(actorId);
  assertOwner(pc, user);
  const npc = getActor(npcId), cfg = getConfig();
  if (!["normal", "expert", "risky"].includes(choice)) fail("잘못된 대답입니다.");
  return updateState(async state => {
    const rec = state.events[pair(actorId, npcId)];
    if (!rec || rec.day !== state.day || !rec.available || rec.done) fail("지금은 색다른 화제가 없습니다.");
    rec.done = true; // 한 번 대답하면 오늘은 끝
    const ev = eventById(rec.eventId);
    let positive, degree = null, aid = null;
    if (choice === "normal") positive = Math.random() * 100 < num(cfg.eventNormal);
    else if (choice === "risky") positive = Math.random() * 100 < num(cfg.eventRisky);
    else {
      aid = await rollAid(helpers, ev.expert[0], actorId);
      const r = await rollSkill(pc, ev.expert[0], dcForLevel(levelOf(pc), cfg.eventDcAdjust), aid.bonus);
      degree = r.degree;
      positive = degree >= 2;
    }
    const rewards = [];
    if (positive) {
      const count = degree === 3 || choice === "risky" ? 2 : 1;
      const pool = [...REWARD_KINDS], ws = list(cfg.eventRewards);
      for (let i = 0; i < count; i++) {
        const k = weighted(pool, pool.map(p => ws[REWARD_KINDS.indexOf(p)] ?? 0));
        pool.splice(pool.indexOf(k), 1);
        rewards.push(await applyReward(state, pc, npc, k, cfg));
      }
    } else {
      const loss = choice === "risky" ? Math.abs(num(cfg.riskyPenalty, 5)) : choice === "expert" ? (degree === 0 ? 3 : 1) : 0;
      if (loss) addImpression(state, actorId, npcId, -loss);
    }
    await notify(pc, "색다른 화제", [`${pc.name} · ${npc.name}`, aid?.helpers.length ? `도움 굴림: ${aid.helpers.map(h => `${h.name} ${["대실패", "실패", "성공", "대성공"][h.degree]}`).join(", ")} (보너스 ${aid.bonus})` : "", positive ? `긍정적인 반응: ${rewards.join(", ")}` : "부정적인 반응"]);
    return { positive, degree, rewards, eventId: rec.eventId, aid };
  });
}

export function registerTalkActions() {
  registerAction("talk.impression", ({ actorId, npcId, value }) => updateState(st => { (st.impression[actorId] ??= {})[npcId] = clamp(Math.round(num(value)), -100, 100); }), { gm: true });
  registerAction("talk.status", status);
  registerAction("talk.pick", pickChat);
  registerAction("talk.answer", answerChat);
  registerAction("talk.errand.accept", errandAccept);
  registerAction("talk.errand.report", errandReport);
  registerAction("talk.gift", gift);
  registerAction("talk.event.answer", eventAnswer);
}
