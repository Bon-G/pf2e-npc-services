// 대화 문장 조립(순수 함수). Foundry에 의존하지 않으므로 서버(GM)와 화면이 같은 시드로 같은 문장을 만듭니다.
//  - 말투(성격)는 추임새·문장 부호·반응 문장으로, 직업은 소재와 곁들이는 이야기로, 신앙은 신앙 소재와 반응으로 반영됩니다.
import { TONES, toneify } from "../data/talk-tones.js";
import {
  CASUAL_TOPICS, CASUAL_ASKS, CASUAL_STANCES, FAITH_ASKS, FAITH_STANCES, FAITH_TALK, GENERIC_FAITH, JOBS, TASTES,
  NEEDS, ERRANDS, ERRAND_ASKS, EVENTS, SITUATION_LINES
} from "../data/talk-topics.js";
import { LIMIT, PESTER } from "../data/talk-limit.js";
import "../data/talk-extra.js";

/* ---------- 도구 ---------- */
export const hashStr = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const seeded = key => {
  let a = hashStr(key);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
export function pickDistinct(list, n, rng) {
  const pool = [...list], out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/** 받침에 맞는 조사: pair는 "은는", "이가", "을를", "와과" */
export function josa(word, pair) {
  const last = String(word).trim().slice(-1);
  const code = last.charCodeAt(0) - 0xAC00;
  const hasJong = code >= 0 && code <= 11171 ? code % 28 !== 0 : false;
  return hasJong ? pair[0] : pair[1];
}
/** {t}, {t:은는} 형태의 자리표시자를 채웁니다. 모르는 이름은 빈 문자열입니다. */
export const fill = (text, vars) => String(text).replace(/\{(\w+)(?::([^}]+))?\}/g, (_, key, pair) => {
  const v = vars[key] ?? "";
  return pair ? `${v}${josa(v, pair)}` : v;
});

/* ---------- 프로필 ---------- */
export const jobGroup = job => {
  const text = String(job ?? "").trim();
  return JOBS.find(j => j.id !== "generic" && j.match.test(text)) ?? JOBS.find(j => j.id === "generic");
};
/** profile: { personality, job, deityName, pc } */
export const profileOf = ({ personality = "polite", job = "", deityName = "", pc = "여행자" } = {}) => ({ personality: TONES[personality] ? personality : "polite", job, group: jobGroup(job), deityName, pc });
const toneOf = p => TONES[p.personality] ?? TONES.polite;
const say = (list, p, rng) => fill(pick(list, rng), { pc: p.pc });
const flavorLine = (p, rng) => pick(p.group.flavor, rng);

/* ---------- 일반 대화 ---------- */
export const casualTopics = group => [
  ...CASUAL_TOPICS.map((t, i) => ({ id: `g${i}`, t })),
  ...group.topics.map((t, i) => ({ id: `${group.id}${i}`, t }))
];
export function buildCasual(topicId, profile, seed) {
  const rng = seeded(`${seed}|casual|${topicId}`);
  const topic = casualTopics(profile.group).find(t => t.id === topicId) ?? casualTopics(profile.group)[0];
  const question = toneify(fill(pick(CASUAL_ASKS, rng), { t: topic.t }), profile.personality, rng);
  const choices = pickDistinct(CASUAL_STANCES, 3, rng).map(s => ({ label: fill(s, { t: topic.t }) }));
  return { topicId: topic.id, topic: topic.t, lines: [question], choices };
}
export function casualReaction(profile, positive, seed, topicId = "") {
  const rng = seeded(`${seed}|casual-r|${topicId}|${positive}`);
  const lines = [say(toneOf(profile)[positive ? "yes" : "no"], profile, rng)];
  if (rng() < 0.5) lines.push(flavorLine(profile, rng));
  return lines;
}

/* ---------- 신앙 대화 ---------- */
export const faithTalkOf = deityId => FAITH_TALK[deityId] ?? GENERIC_FAITH;
export const faithTopics = deityId => faithTalkOf(deityId).aspects.map((a, i) => ({ id: `${deityId}:${i}`, a }));
export function buildFaith(deityId, aspectIndex, profile, seed) {
  const rng = seeded(`${seed}|faith|${deityId}|${aspectIndex}`);
  const a = faithTalkOf(deityId).aspects[aspectIndex] ?? faithTalkOf(deityId).aspects[0];
  const vars = { d: profile.deityName, a };
  const question = toneify(fill(pick(FAITH_ASKS, rng), vars), profile.personality, rng);
  // 공감·중립·회의 세 갈래에서 하나씩 보여 줍니다.
  const bands = [FAITH_STANCES.filter(s => s.w >= 0.6), FAITH_STANCES.filter(s => s.w >= 0.3 && s.w < 0.6), FAITH_STANCES.filter(s => s.w < 0.3)];
  const chosen = bands.map(b => pick(b, rng));
  const order = pickDistinct(chosen, 3, rng);
  return { topicId: `${deityId}:${aspectIndex}`, aspect: a, lines: [question], choices: order.map(s => ({ label: fill(s.t, vars), w: s.w })) };
}
export function faithReaction(deityId, profile, positive, seed, topicId = "") {
  const rng = seeded(`${seed}|faith-r|${topicId}|${positive}`);
  const lines = [say(toneOf(profile)[positive ? "yes" : "no"], profile, rng), pick(faithTalkOf(deityId)[positive ? "yes" : "no"], rng)];
  if (rng() < 0.3) lines.push(flavorLine(profile, rng));
  return lines;
}

/* ---------- 사소한 의뢰 ---------- */
export const errandById = id => {
  const row = ERRANDS.find(e => e[0] === id);
  return row ? { id: row[0], title: row[1], needKey: row[2], need: NEEDS[row[2]], why: row[3] } : null;
};
export const errandList = () => ERRANDS.map(e => errandById(e[0]));
export function buildErrand(errandId, profile, seed) {
  const rng = seeded(`${seed}|errand|${errandId}`);
  const e = errandById(errandId) ?? errandList()[0];
  const ask = toneify(fill(pick(ERRAND_ASKS, rng), { why: e.why, n: e.need.label }), profile.personality, rng);
  return { errandId: e.id, title: e.title, need: e.need.label, lines: [ask], accept: "의뢰를 받아들인다.", decline: "지금은 어렵다고 말한다." };
}
export const errandAcceptLines = (profile, seed) => { const rng = seeded(`${seed}|errand-accept`); return [say(toneOf(profile).yes, profile, rng)]; };
export const errandDoneLines = (profile, seed) => { const rng = seeded(`${seed}|errand-done`); return [say(toneOf(profile).done, profile, rng)]; };

/* ---------- 색다른 화제 ---------- */
export const eventById = id => EVENTS.find(e => e.id === id);
export const eventIds = () => EVENTS.map(e => e.id);
export function buildEvent(eventId, profile, seed) {
  const rng = seeded(`${seed}|event|${eventId}`);
  const e = eventById(eventId) ?? EVENTS[0];
  const lines = [];
  if (rng() < 0.4) lines.push(flavorLine(profile, rng));
  lines.push(toneify(e.q, profile.personality, rng));
  const [skill, skillName, expertText] = e.expert;
  return {
    eventId: e.id, lines, skill, skillName,
    options: [
      { key: "normal", label: e.normal },
      { key: "expert", label: expertText, tag: `${skillName} 판정`, skill },
      { key: "risky", label: e.risky, tag: "무리" }
    ]
  };
}
export function eventReaction(profile, positive, seed, eventId = "") {
  const rng = seeded(`${seed}|event-r|${eventId}|${positive}`);
  return [say(toneOf(profile)[positive ? "yes" : "no"], profile, rng)];
}

/* ---------- 선물 ---------- */
export const giftLines = (profile, matched, seed) => {
  const rng = seeded(`${seed}|gift|${matched}`);
  return [say(toneOf(profile)[matched ? "giftYes" : "giftNo"], profile, rng)];
};
export const tasteOf = personality => TASTES[personality] ?? {};

/** 아이템이 취향(spec)에 맞는지. item: { type, name, traits, priceGp } */
export function matchesSpec(item, spec = {}) {
  if (!spec || (!spec.types && !spec.words && !spec.traits)) return false;
  if (spec.minGp && item.priceGp < spec.minGp) return false;
  if (spec.types?.includes(item.type)) return true;
  const name = String(item.name ?? "").toLowerCase();
  if (spec.words?.some(w => name.includes(String(w).toLowerCase()))) return true;
  return !!spec.traits?.some(t => item.traits?.includes(t));
}

/* ---------- 상황 ---------- */
export const situationLine = (situation, seed) => {
  const list = SITUATION_LINES[situation];
  return list ? pick(list, seeded(`${seed}|situation`)) : "";
};

/* ---------- 하루 대화 제한 ---------- */
/** 성격 대사 1개 + (직업 또는 신앙 대사 1개, 선택). 같은 날 몇 번째인지(attempt)에 따라 문장이 달라집니다. */
export function limitLines(profile, seed, { pester = false, attempt = 0 } = {}) {
  const rng = seeded(`${seed}|limit|${pester}|${attempt}`);
  const set = pester ? PESTER : LIMIT, per = set.personality[profile.personality] ?? set.personality.polite;
  const main = pester ? per : [...per.deny, ...per.ask];
  const lines = [fill(pick(main, rng), { pc: profile.pc, d: profile.deityName })];
  if (rng() < 0.7) {
    const pool = [...(set.job[profile.group.id] ?? set.job.generic)];
    const faith = profile.deityName ? set.faith : [];
    const text = pick([...pool, ...faith], rng);
    lines.push(fill(text, { pc: profile.pc, d: profile.deityName }));
  }
  return lines;
}
/** 한 조합(성격·직업·신앙)에서 만들 수 있는 서로 다른 문장 조합 수 */
export function limitVariants(profile, pester = false) {
  const set = pester ? PESTER : LIMIT, per = set.personality[profile.personality] ?? set.personality.polite;
  const mains = pester ? per.length : per.deny.length + per.ask.length;
  const extra = (set.job[profile.group.id] ?? set.job.generic).length + (profile.deityName ? set.faith.length : 0);
  return mains * (1 + extra);
}
