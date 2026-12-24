// 하루 보내기, 서비스·템플릿 관리, 내보내기/가져오기
import { ID, uid, clone, num, fail, getState, setState, updateState, getConfig, setConfig, getContent, setContent, getServices, setServices, getActor, flagsOf, playerCharacters, registerAction, notify, typeLabel, list } from "./core.js";
import { TYPES, DEFAULT_CONFIGS } from "../data/defaults.js";
import { defaultLoan, restoreWaived } from "./loans.js";
import { giveBack } from "./rentals.js";
import { collectDues } from "./guild.js";
import { getDeity, curseTier, applyCurse } from "./faith.js";
import { deleteItems } from "./grant.js";

export async function advanceDay({ days = 1 } = {}) {
  const total = Math.min(60, Math.max(1, Math.floor(num(days, 1))));
  const log = [];
  for (let n = 0; n < total; n++) {
    const state = getState();
    state.day += 1;
    const events = [];
    const attempt = async (label, fn) => {
      try { await fn(); } catch (err) { console.error(`${ID} | ${label}`, err); events.push({ actor: null, text: `[처리 실패] ${label}: ${err.message}` }); }
    };
    for (const actor of game.actors.filter(a => a.type === "character")) {
      await attempt(`${actor.name} 효과 만료`, async () => {
        const expired = actor.items.filter(i => flagsOf(i).expiresDay != null && flagsOf(i).expiresDay <= state.day);
        if (!expired.length) return;
        const names = expired.map(i => i.name).join(", ");
        await deleteItems(actor, expired);
        events.push({ actor, text: `${actor.name}: 효과 종료 - ${names}` });
      });
    }
    await attempt("아바다르 가호 해제", () => restoreWaived(state));
    await attempt("조합 회비", () => collectDues(state, events));
    for (const loan of state.loans.filter(l => l.status === "active" && state.day > l.dueDay))
      await attempt(`${loan.actorName} 대출`, async () => { const r = await defaultLoan(state, loan); if (r) events.push(r); });
    for (const rental of state.rentals.filter(r => r.status === "active" && state.day >= r.dueDay))
      await attempt(`${rental.actorName} 대여`, async () => { const r = await giveBack(state, rental, false); if (r) events.push(r); });
    const cfg = getConfig();
    if (cfg.curseEnabled) {
      for (const actor of playerCharacters()) {
        for (const [deityId, points] of Object.entries(state.devotion[actor.id] ?? {})) {
          const tier = curseTier(points, cfg), deity = getDeity(deityId);
          if (!tier || !deity || Math.random() * 100 >= (list(cfg.curseChance)[tier - 1] ?? 0)) continue;
          await attempt(`${actor.name} 저주`, async () => { const text = await applyCurse(state, actor, deity, tier); if (text) events.push({ actor, text }); });
        }
      }
    }
    // 지난 날짜의 일일 기록과, 사라진 저주의 해주 기록을 정리합니다.
    for (const [key, value] of Object.entries(state.daily)) if ((value?.day ?? value) < state.day) delete state.daily[key];
    for (const key of Object.keys(state.uncurse)) {
      const [, actorId, itemId] = key.split(":");
      if (!game.actors.get(actorId)?.items.get(itemId)) delete state.uncurse[key];
    }
    await setState(state);
    const byActor = new Map();
    for (const e of events) byActor.set(e.actor, [...(byActor.get(e.actor) ?? []), e.text]);
    for (const [actor, lines] of byActor) await notify(actor, `${state.day}일차 아침`, lines);
    log.push(...events.map(e => e.text));
  }
  await notify(null, "하루 보내기", [`현재 ${getState().day}일차`, log.length ? `처리된 일 ${log.length}건` : "특별한 일은 없었습니다."]);
  return { day: getState().day, log };
}

/* ---------- 서비스 ---------- */
export function newService(npcId, templateId, type) {
  const template = getContent().templates.find(t => t.id === templateId && t.type === type);
  const config = { ...clone(DEFAULT_CONFIGS[type]), ...clone(template?.config ?? {}) };
  if (type === "rental") config.items ??= [];
  if (type === "guild") config.rental_items ??= [];
  return { id: uid(), npcId, type, name: typeLabel(type), enabled: true, config };
}

async function saveService({ service, faith, group }) {
  if (!TYPES[service?.type]) fail("서비스 종류를 선택하세요.");
  const npc = getActor(service.npcId);
  if (npc.type !== "npc") fail("NPC 액터에게만 서비스를 부여할 수 있습니다.");
  if (service.type === "blessing" && !(faith ?? npc.getFlag(ID, "faith"))) fail("축복 서비스는 NPC의 신앙을 선택해야 합니다.");
  // 플레이어 화면에서 NPC의 이름·그림·소지품을 읽으려면 최소한 '제한됨'(1) 권한이 필요합니다.
  if ((npc.ownership?.default ?? 0) < 1) await npc.update({ "ownership.default": 1 });
  const services = getServices();
  const i = services.findIndex(s => s.id === service.id);
  const data = { ...service, npcName: npc.name };
  if (i >= 0) services[i] = data; else services.push(data);
  if (faith !== undefined) await npc.setFlag(ID, "faith", faith);
  if (group !== undefined) await npc.setFlag(ID, "group", String(group).trim());
  await setServices(services);
  return data.id;
}
async function copyService({ id, npcId }) {
  const source = getServices().find(s => s.id === id) ?? fail("서비스가 없습니다.");
  const npc = getActor(npcId);
  const copy = { ...clone(source), id: uid(), npcId, npcName: npc.name };
  // 대여 목록은 NPC마다 소지품이 다르므로, 이름이 같은 아이템만 다시 연결합니다.
  if ((copy.type === "rental" || copy.type === "guild") && npcId !== source.npcId) {
    const key = copy.type === "guild" ? "rental_items" : "items";
    const from = game.actors.get(source.npcId);
    const names = new Set((source.config[key] ?? []).map(i => from?.items.get(i)?.name).filter(Boolean));
    copy.config[key] = npc.items.filter(i => names.has(i.name)).map(i => i.id);
    delete copy.aliases;
  }
  if (copy.type === "blessing" && !npc.getFlag(ID, "faith")) {
    const faith = game.actors.get(source.npcId)?.getFlag(ID, "faith");
    if (faith) await npc.setFlag(ID, "faith", faith);
  }
  await setServices([...getServices(), copy]);
}

/* ---------- 내보내기 / 가져오기 ---------- */
export function exportData({ records = false } = {}) {
  const services = getServices().map(s => {
    const npc = game.actors.get(s.npcId);
    return {
      ...s, npcName: npc?.name ?? s.npcName, faith: npc?.getFlag(ID, "faith") ?? "", group: npc?.getFlag(ID, "group") ?? "",
      itemNames: s.type === "rental" || s.type === "guild" ? (s.config[s.type === "guild" ? "rental_items" : "items"] ?? []).map(i => npc?.items.get(i)?.name).filter(Boolean) : undefined
    };
  });
  return { module: ID, version: 1, config: getConfig(), content: getContent(), services, state: records ? getState() : undefined };
}

export function validateImport(data) {
  if (data?.module !== ID || data.version !== 1) fail("이 모듈에서 내보낸 파일이 아닙니다.");
  if (!Array.isArray(data.services) || typeof data.content !== "object") fail("파일 구조가 올바르지 않습니다.");
  for (const key of ["deities", "messages", "fortuneEffects", "cards", "templates"])
    if (!Array.isArray(data.content[key])) fail(`파일에 ${key} 목록이 없습니다.`);
  if (data.services.some(s => !s?.id || !TYPES[s.type] || typeof s.config !== "object")) fail("서비스 항목이 손상되었습니다.");
  return data;
}

async function importData({ data, mode, records }) {
  validateImport(data);
  const replace = mode === "replace";
  const mergeById = (a, b) => { const m = new Map(a.map(x => [x.id, x])); for (const x of b) m.set(x.id, x); return [...m.values()]; };
  const incoming = [], skipped = [];
  for (const raw of data.services) {
    const { faith, group, itemNames, ...service } = raw;
    let npc = game.actors.get(service.npcId);
    if (!npc || (service.npcName && npc.name !== service.npcName)) npc = game.actors.find(a => a.type === "npc" && a.name === service.npcName) ?? npc;
    if (!npc) { skipped.push(service.npcName ?? service.id); continue; }
    if ((service.type === "rental" || service.type === "guild") && npc.id !== service.npcId)
      service.config[service.type === "guild" ? "rental_items" : "items"] = npc.items.filter(i => itemNames?.includes(i.name)).map(i => i.id);
    service.npcId = npc.id;
    if (faith) await npc.setFlag(ID, "faith", faith);
    if (group) await npc.setFlag(ID, "group", group);
    incoming.push(service);
  }
  await setServices(replace ? incoming : mergeById(getServices(), incoming));
  const current = getContent();
  await setContent(replace ? data.content : Object.fromEntries(Object.keys(current).map(k => [k, mergeById(current[k], data.content[k] ?? [])])));
  if (data.config) await setConfig(replace ? data.config : { ...getConfig(), ...data.config });
  // 기록은 실제 액터의 아이템·효과와 짝을 이루므로, 요청했을 때만 통째로 복원합니다.
  if (records && data.state) await setState(data.state);
  return { imported: incoming.length, skipped };
}

export function registerAdminActions() {
  registerAction("admin.day", advanceDay, { gm: true });
  registerAction("admin.saveService", saveService, { gm: true });
  registerAction("admin.copyService", copyService, { gm: true });
  registerAction("admin.deleteService", ({ id }) => setServices(getServices().filter(s => s.id !== id)), { gm: true });
  registerAction("admin.credit", ({ actorId, kind, key, value, withGroup }) => updateState(s => {
    if (!["npc", "group"].includes(kind) || !key) fail("잘못된 요청입니다.");
    const c = (s.credit[actorId] ??= { npc: {}, group: {} });
    const v = Math.max(-100, Math.min(1000, num(value)));
    c[kind][key] = v;
    const group = withGroup && game.actors.get(key)?.getFlag(ID, "group");
    if (group) c.group[group] = v;
  }), { gm: true });
  registerAction("admin.config", ({ config }) => setConfig(config), { gm: true });
  registerAction("admin.content", ({ key, value }) => {
    const content = getContent();
    if (!(key in content) || !Array.isArray(value)) fail("잘못된 데이터입니다.");
    return setContent({ ...content, [key]: value });
  }, { gm: true });
  registerAction("admin.import", importData, { gm: true });
  registerAction("admin.setDay", ({ day }) => updateState(s => { s.day = Math.max(1, Math.floor(num(day, s.day))); }), { gm: true });
}

/** 예전의 대출·대여 서비스를 같은 NPC의 모험가 조합 서비스로 합칩니다. (여러 번 실행해도 안전) */
export async function migrateGuild() {
  const services = getServices();
  if (!services.some(s => s.type === "loan" || s.type === "rental")) return false;
  const out = [];
  const byNpc = new Map();
  for (const s of services) {
    if (s.type !== "loan" && s.type !== "rental") { out.push(s); continue; }
    if (!byNpc.has(s.npcId)) byNpc.set(s.npcId, []);
    byNpc.get(s.npcId).push(s);
  }
  for (const [npcId, olds] of byNpc) {
    let guild = out.find(s => s.type === "guild" && s.npcId === npcId);
    if (!guild) { guild = { id: uid(), npcId, type: "guild", name: typeLabel("guild").replace(/ \(.*\)$/, ""), enabled: true, npcName: olds[0].npcName, config: clone(DEFAULT_CONFIGS.guild) }; out.push(guild); }
    guild.aliases ??= [];
    for (const old of olds) {
      const pre = old.type === "loan" ? "loan_" : "rental_";
      for (const [k, v] of Object.entries(old.config ?? {})) guild.config[pre + k] = clone(v);
      guild.aliases.push(old.id);
      if (old.enabled === false) guild.config[`${pre}disabled`] = true;
    }
  }
  await setServices(out);
  return true;
}
