import { DEFAULT_SETTINGS, DEFAULT_CONFIGS, GUILD_SUB, defaultTemplates, TYPES, typeAvailable } from "../data/defaults.js";
import { defaultDeities } from "../data/deities.js";
import { defaultMessages, defaultFortuneEffects } from "../data/fortune.js";
import { defaultCards } from "../data/harrow.js";

export const ID = "pf2e-npc-services";
export const uid = () => foundry.utils.randomID();
export const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const num = (v, fallback = 0) => (v === "" || v === null || !Number.isFinite(Number(v)) ? fallback : Number(v));
export const list = s => String(s ?? "").split(",").map(x => Number(x.trim()) || 0);
export const rows = s => String(s ?? "").split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => l.split(":").map(x => x.trim()));
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export const fail = msg => { throw new Error(msg); };

/* ---------- 월드 저장소 ---------- */
const emptyState = () => ({
  day: 1, loans: [], rentals: [], devotion: {}, credit: {}, members: {}, daily: {}, uncurse: {}, known: {},
  impression: {}, talked: {}, events: {}, errands: [], bonus: {}
});
/** 1.1 이하의 월드: 신앙별 점수를 신앙도로 옮깁니다. 카르마 기록은 더 이상 쓰지 않으므로 버립니다. */
function normalizeState(raw) {
  const s = { ...emptyState(), ...raw };
  const old = raw.karma ?? {};
  if (raw.devotion === undefined && Object.values(old).some(v => v && typeof v === "object")) s.devotion = old;
  delete s.karma;
  return s;
}
const defaultContent = () => ({
  deities: defaultDeities(), messages: defaultMessages(), fortuneEffects: defaultFortuneEffects(),
  cards: defaultCards(), templates: defaultTemplates()
});
const DEFAULTS = { config: () => ({}), content: () => ({}), services: () => [], state: emptyState };

export function registerSettings(onChange) {
  for (const key of Object.keys(DEFAULTS))
    game.settings.register(ID, key, {
      scope: "world", config: false, type: Object,
      default: key === "services" ? { list: [] } : DEFAULTS[key](), onChange: () => onChange(key)
    });
}
const read = key => clone(game.settings.get(ID, key) ?? {});
export const getConfig = () => ({ ...DEFAULT_SETTINGS, ...read("config") });
export const setConfig = v => game.settings.set(ID, "config", clone(v));
export function getContent() {
  const content = { ...defaultContent(), ...read("content") };
  // 새 버전에서 추가된 기본 템플릿(마법사 등)이 이미 저장된 월드에도 보이도록 합니다.
  const have = new Set(content.templates.map(t => t.id));
  content.templates = [...content.templates, ...defaultTemplates().filter(t => !have.has(t.id))].filter(t => !TYPES[t.type]?.hidden);
  return content;
}
export const setContent = v => game.settings.set(ID, "content", clone(v));
export const getServices = () => read("services").list ?? [];
export const setServices = v => game.settings.set(ID, "services", { list: clone(v) });
export const getState = () => normalizeState(read("state"));
export const setState = v => game.settings.set(ID, "state", clone(v));
export async function updateState(fn) { const s = getState(); const r = await fn(s); await setState(s); return r; }
export const today = () => getState().day;

export const servicesFor = npcId => getServices().filter(s => s.npcId === npcId && s.enabled !== false && typeAvailable(s.type));
/** 모험가 조합 서비스에서 대출/대여 설정만 꺼내, 예전의 대출·대여 서비스처럼 보이게 합니다. */
export function guildSub(service, sub) {
  const pre = GUILD_SUB[sub], config = { ...structuredClone(DEFAULT_CONFIGS[sub]) };
  for (const [k, v] of Object.entries(service.config ?? {})) if (k.startsWith(pre)) config[k.slice(pre.length)] = v;
  return { ...service, type: sub, config, guildId: service.id };
}
export const serviceIs = (s, id) => s.id === id || (s.aliases ?? []).includes(id);
export const findService = (id, type) => {
  let s = getServices().find(x => serviceIs(x, id) && x.enabled !== false && typeAvailable(x.type)) ?? fail("서비스를 찾을 수 없습니다. (필요한 모듈이 꺼져 있을 수 있습니다.)");
  const want = [type].flat();
  if (type && s.type === "guild" && !want.includes("guild")) { const sub = want.find(t => GUILD_SUB[t]); if (sub) s = guildSub(s, sub); }
  if (type && !want.includes(s.type)) fail("서비스 종류가 맞지 않습니다.");
  return s;
};
export const typeLabel = t => TYPES[t]?.label ?? t;

/* ---------- 액터 ---------- */
export const getActor = id => game.actors.get(id) ?? fail("액터를 찾을 수 없습니다.");
export const getPC = id => { const a = getActor(id); if (a.type !== "character") fail("플레이어 캐릭터만 이용할 수 있습니다."); return a; };
export const isOwner = (actor, user) => user.isGM || actor.testUserPermission(user, "OWNER");
export const assertOwner = (actor, user) => { if (!isOwner(actor, user)) fail("이 캐릭터의 권한이 없습니다."); };
export const levelOf = a => Number(a?.system?.details?.level?.value ?? a?.level ?? 1);
export const playerCharacters = () => game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
export const ownerIds = actor => game.users.filter(u => !u.isGM && actor.testUserPermission(u, "OWNER")).map(u => u.id);
export const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
export const flagsOf = item => item?.flags?.[ID] ?? {};

/* ---------- 화폐 (내부 단위: 동화) ---------- */
export const coins = cp => { const v = Math.max(0, Math.round(cp)); return { gp: Math.floor(v / 100), sp: Math.floor((v % 100) / 10), cp: v % 10 }; };
export const fmtGp = cp => `${(Math.round(cp) / 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 })} GP`;
export const toCp = gp => Math.round(num(gp) * 100);
export const walletCp = actor => (actor.inventory.currency ?? actor.inventory.coins)?.copperValue ?? 0;
export async function giveCp(actor, cp) {
  if (cp <= 0) return;
  const inv = actor.inventory;
  await (inv.addCurrency ?? inv.addCoins).call(inv, coins(cp));
}
export async function takeCp(actor, cp) {
  if (cp <= 0) return;
  if (walletCp(actor) < cp) fail(`소지금이 부족합니다. (필요: ${fmtGp(cp)})`);
  const inv = actor.inventory;
  const ok = await (inv.removeCurrency ?? inv.removeCoins).call(inv, coins(cp));
  if (ok === false) fail("화폐를 차감하지 못했습니다.");
}

/* ---------- 아이템 ---------- */
export const PHYSICAL = ["weapon", "armor", "shield", "equipment", "consumable", "treasure", "backpack", "ammo", "book"];
export const isCoin = i => i.type === "treasure" && (i.isCurrency || i.isCoinage || i.system?.category === "coin" || i.system?.stackGroup === "coins");
export const physicalItems = actor => actor.items.filter(i => PHYSICAL.includes(i.type) && !isCoin(i));
export const quantityOf = i => Number(i.system?.quantity ?? 1);
export const perOf = i => Math.max(1, Number(i.system?.price?.per ?? 1));
export function priceCp(item, qty = quantityOf(item)) {
  const v = item.system?.price?.value ?? {};
  const base = (v.pp ?? 0) * 1000 + (v.gp ?? 0) * 100 + (v.sp ?? 0) * 10 + (v.cp ?? 0);
  return Math.round((base * qty) / perOf(item));
}
export const hasContents = (actor, item) => actor.items.some(i => i.system?.containerId === item.id);
export function itemCopy(item, qty) {
  const data = clone(item.toObject());
  delete data._id;
  delete data.folder;
  if (data.flags?.[ID]) delete data.flags[ID];
  data.system.quantity = qty;
  data.system.containerId = null;
  if (data.system.equipped) data.system.equipped = { carryType: "worn", handsHeld: 0, invested: null };
  return data;
}

/* ---------- GM 대행 요청 ---------- */
const actions = new Map();
const pending = new Map();
const listeners = new Map();
let queue = Promise.resolve();
const CHANNEL = `module.${ID}`;

export const registerAction = (name, fn, { gm = false } = {}) => actions.set(name, { fn, gm });
export const onBroadcast = (type, fn) => listeners.set(type, fn);
export function broadcast(type, payload) {
  game.socket.emit(CHANNEL, { kind: "cast", type, payload });
  listeners.get(type)?.(payload);
}

/** GM의 처리 대기열에서 순서대로 실행합니다(동시 요청으로 인한 중복 지급 방지). */
export function execute(name, data, user) {
  const run = async () => {
    const a = actions.get(name) ?? fail("알 수 없는 요청입니다.");
    if (a.gm && !user.isGM) fail("GM만 사용할 수 있습니다.");
    return a.fn(clone(data ?? {}), user);
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

export function request(name, data) {
  const gm = game.users.activeGM;
  if (!gm) return Promise.reject(new Error("접속 중인 GM이 없어 처리할 수 없습니다."));
  if (gm.id === game.user.id) return execute(name, data, game.user);
  return new Promise((resolve, reject) => {
    const reqId = uid();
    const timer = setTimeout(() => { pending.delete(reqId); reject(new Error("GM의 응답이 없습니다. 처리 여부를 확인한 뒤 다시 시도하세요.")); }, 30000);
    pending.set(reqId, { resolve, reject, timer });
    game.socket.emit(CHANNEL, { kind: "req", reqId, name, data, userId: game.user.id });
  });
}

export function initSocket() {
  game.socket.on(CHANNEL, async (msg, senderId) => {
    if (msg.kind === "cast") return listeners.get(msg.type)?.(msg.payload);
    if (msg.kind === "res") {
      if (msg.to !== game.user.id) return;
      const p = pending.get(msg.reqId);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(msg.reqId);
      return msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
    }
    if (msg.kind === "req" && game.users.activeGM?.id === game.user.id) {
      const userId = typeof senderId === "string" ? senderId : msg.userId;
      const res = { kind: "res", reqId: msg.reqId, to: userId };
      try {
        const user = game.users.get(userId) ?? fail("사용자를 확인할 수 없습니다.");
        res.result = await execute(msg.name, msg.data, user);
      } catch (err) { console.warn(`${ID} |`, err); res.error = err.message; }
      game.socket.emit(CHANNEL, res);
    }
  });
}

/* ---------- 채팅 알림 ---------- */
export async function notify(actor, title, lines, { isPublic = false } = {}) {
  const body = [lines].flat().filter(Boolean).map(l => `<p>${esc(l)}</p>`).join("");
  const data = { content: `<div class="npcs-chat"><h3>${esc(title)}</h3>${body}</div>`, speaker: { alias: "NPC 서비스" } };
  if (!isPublic) data.whisper = [...new Set([...gmIds(), ...(actor ? ownerIds(actor) : [])])];
  await ChatMessage.create(data);
}

/* ---------- 요일 (골라리온) ---------- */
export const WEEKDAYS = ["문데이", "토일데이", "윌데이", "오스데이", "파이어데이", "스타데이", "선데이"];
/** 오늘의 요일 번호(0=문데이 … 6=선데이). PF2e 월드 시계가 있으면 그 날짜를, 없으면 모듈의 일수를 따릅니다. */
export function weekdayIndex() {
  const w = Number(globalThis.game?.pf2e?.worldClock?.worldTime?.weekday);
  if (w >= 1 && w <= 7) return w - 1;
  const day = Number(getState().day) || 1;
  return (((day - 1) % 7) + 7) % 7;
}
/** NPC가 등장하는 요일 목록. 설정이 없으면 전부입니다. */
export const npcDays = npc => {
  const d = npc?.getFlag?.(ID, "days");
  return Array.isArray(d) ? d.map(Number) : [0, 1, 2, 3, 4, 5, 6];
};
export const npcPresentToday = npc => npcDays(npc).includes(weekdayIndex());
