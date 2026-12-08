// 운세와 해로우 카드: 모두의 화면에 같은 팝업을 띄우고, 대상 PC의 소유자만 진행합니다.
import { charge, consumeBonus } from "./impression.js";
import { uid, num, fail, getState, updateState, getConfig, getContent, getActor, getPC, assertOwner, isOwner, findService, flagsOf, levelOf, toCp, fmtGp, registerAction, notify, broadcast, ownerIds, gmIds } from "./core.js";
import { createEffect, applyInstant, deleteItems, moduleEffects, rollTexts, ICONS } from "./grant.js";
import { describeOps } from "./effects.js";

const sessions = new Map();
const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
export function weighted(entries, rng = Math.random) {
  const pool = entries.filter(e => num(e.weight, 1) > 0);
  let roll = rng() * pool.reduce((s, e) => s + num(e.weight, 1), 0);
  for (const e of pool) { if (roll < num(e.weight, 1)) return e; roll -= num(e.weight, 1); }
  return null;
}
export const fortuneKey = (npcId, actorId) => `fortune:${npcId}:${actorId}`;
export const harrowKey = (npcId, actorId) => `harrow:${npcId}:${actorId}`;

export function deckFor(config, cards = getContent().cards) {
  return cards.filter(c => config[c.deck]);
}

async function openSession({ serviceId, actorId }, user) {
  const service = findService(serviceId, ["fortune", "harrow"]);
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const npc = getActor(service.npcId);
  const session = {
    sid: uid(), type: service.type, serviceId, actorId, actorName: actor.name, npcName: npc.name, npcImg: npc.img,
    game: service.config.game ?? "crystal", draw: Number(service.config.draw ?? 1), secret: !!service.config.secret,
    price: toCp(service.config.price), changePrice: toCp(service.config.changePrice),
    owners: ownerIds(actor), gmSees: !!getConfig().gmSeesFortune, done: null
  };
  const state = getState();
  if (session.type === "fortune") {
    const stored = state.daily[fortuneKey(npc.id, actorId)];
    session.repeat = stored?.day === state.day;
  }
  for (const [sid, s] of sessions) if (s.serviceId === serviceId && s.actorId === actorId) sessions.delete(sid);
  sessions.set(session.sid, session);
  broadcast("reading.open", session);
  return session.sid;
}

const sessionFor = (sid, user, type) => {
  const s = sessions.get(sid);
  if (!s || s.type !== type) fail("종료된 점술입니다. NPC를 다시 더블클릭하세요.");
  assertOwner(getActor(s.actorId), user);
  return s;
};

async function rollFortune(state, actor, service) {
  const content = getContent(), c = service.config;
  const message = pick(content.messages)?.text ?? "별이 아무 말도 하지 않습니다.";
  await deleteItems(actor, moduleEffects(actor, "fortune"));
  let effect = null;
  if (Math.random() * 100 < num(c.effectChance)) {
    const chosen = weighted(content.fortuneEffects);
    if (chosen) {
      const ops = rollTexts([chosen.text], levelOf(actor));
      if (ops.some(o => !["gold", "hero"].includes(o.kind)))
        await createEffect(actor, {
          name: `운세: ${chosen.name}`, img: ICONS.fortune, ops, lines: [message],
          flags: { kind: "fortune", expiresDay: state.day + Math.max(1, num(c.days, 1)) }
        });
      await applyInstant(actor, ops);
      effect = { name: chosen.name, text: describeOps(ops) };
    }
  }
  return { day: state.day, message, effect };
}

function publish(session, result) {
  session.done = result;
  broadcast("reading.result", { sid: session.sid, result });
}

async function revealFortune({ sid, change }, user) {
  const session = sessionFor(sid, user, "fortune");
  const service = findService(session.serviceId, "fortune");
  const actor = getPC(session.actorId);
  const result = await updateState(async state => {
    const key = fortuneKey(service.npcId, actor.id);
    const stored = state.daily[key]?.day === state.day ? state.daily[key] : null;
    if (stored && !change) return stored;
    if (change && !stored) fail("먼저 운세를 확인하세요.");
    await charge(state, actor, service.npcId, toCp(change ? service.config.changePrice : service.config.price));
    const boosted = consumeBonus(state, actor.id, service.npcId, "upgrade");
    const fresh = await rollFortune(state, actor, boosted ? { ...service, config: { ...service.config, effectChance: 100 } } : service);
    state.daily[key] = fresh;
    await notify(actor, change ? "운세 변경" : "오늘의 운세", [`${actor.name} · ${session.npcName}`, fresh.message, fresh.effect ? `${fresh.effect.name}: ${fresh.effect.text}` : ""]);
    return fresh;
  });
  publish(session, result);
  return result;
}

async function revealHarrow({ sid }, user) {
  const session = sessionFor(sid, user, "harrow");
  if (session.done) return session.done;
  const service = findService(session.serviceId, "harrow");
  const actor = getPC(session.actorId);
  const c = service.config;
  const result = await updateState(async state => {
    const key = harrowKey(service.npcId, actor.id);
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    if (used >= Math.max(1, num(c.perDay, 1))) fail("오늘은 더 이상 카드를 뽑을 수 없습니다.");
    const count = Number(c.draw) === 3 ? 3 : 1;
    const deck = [...deckFor(c)];
    if (deck.length < count) fail("사용할 수 있는 카드가 부족합니다. 덱 설정을 확인하세요.");
    await charge(state, actor, service.npcId, toCp(c.price));
    const drawn = Array.from({ length: count }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    const active = count === 1 || c.applyAll ? drawn : [drawn[1]];
    const ops = rollTexts(active.map(card => card.effect), levelOf(actor));
    await deleteItems(actor, moduleEffects(actor, "harrow").filter(e => flagsOf(e).npcId === service.npcId));
    if (ops.some(o => !["gold", "hero"].includes(o.kind)))
      await createEffect(actor, {
        name: `해로우: ${active.map(a => a.name.replace(/\s*\(.*\)$/, "")).join(", ")}`, img: active[0].img || ICONS.harrow, ops,
        lines: active.map(a => `${a.name} - ${a.meaning}`),
        flags: { kind: "harrow", npcId: service.npcId, expiresDay: state.day + Math.max(1, num(c.days, 1)) }
      });
    await applyInstant(actor, ops);
    state.daily[key] = { day: state.day, count: used + 1 };
    const cards = drawn.map((card, i) => ({ ...card, position: count === 3 ? ["과거", "현재", "미래"][i] : "", applied: active.includes(card) }));
    await notify(actor, "해로우 점술", [`${actor.name} · ${session.npcName}`, cards.map(x => `${x.position ? x.position + ": " : ""}${x.name}`).join(" / "), describeOps(ops), c.price ? `비용 ${fmtGp(toCp(c.price))}` : ""], { isPublic: !c.secret });
    return { cards, text: describeOps(ops) };
  });
  publish(session, result);
  return result;
}

export const canSeeResult = (session, user = game.user) => {
  if (session.type === "harrow" && !session.secret) return true;
  if (session.owners.includes(user.id)) return true;
  if (!user.isGM) return false;
  // 소유 플레이어가 없는 캐릭터는 GM이 대신 확인합니다.
  return session.gmSees || !session.owners.length;
};
export const canPlay = session => {
  const actor = game.actors.get(session.actorId);
  return !!actor && (session.owners.includes(game.user.id) || (game.user.isGM && isOwner(actor, game.user) && (session.gmSees || !session.owners.length)));
};

export function registerReadingActions() {
  registerAction("reading.open", openSession);
  registerAction("reading.fortune", revealFortune);
  registerAction("reading.harrow", revealHarrow);
}
