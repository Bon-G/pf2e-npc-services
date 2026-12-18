// 엿듣기: 다른 PC가 NPC와 대화하는 동안 두 토큰 사이에 말풍선이 뜨고, 누르면 대화를 관전하며 선택지를 추천할 수 있습니다.
// 대화하는 쪽(DialogueApp)이 상태를 방송하고, 관전하는 쪽은 그 사본을 읽기만 합니다. 추천한 관전자는 '도움 굴림' 대상이 됩니다.
import { ID, esc, getConfig, broadcast, onBroadcast } from "../logic/core.js";
import { rectOf, rectGap, inRange } from "../logic/talk.js";
import { NpcsApp, opts } from "./base.js";
import { usablePCs, preferredPC } from "./service.js";

export const sessions = new Map(); // sid → { ...open 정보, view, recs: Map(userId → rec), bubble }
export const localApps = new Map(); // sid → 이 클라이언트에서 열린 DialogueApp
const spectators = new Map(); // sid → SpectatorApp

/* ---------- 방송 (대화하는 쪽) ---------- */
export const sessionStart = info => broadcast("talk.open", { ...info, userId: game.user.id });
export const sessionView = (sid, view) => broadcast("talk.view", { sid, ...view });
export const sessionEnd = sid => broadcast("talk.close", { sid });
export const sendRec = (sid, actor, index) => broadcast("talk.rec", { sid, userId: game.user.id, actorId: actor.id, name: actor.name, img: actor.img, index });
export const recsOf = sid => sessions.get(sid)?.recs ?? new Map();
/** 이 NPC의 대화를 엿듣는 창을 내가 열어 두었는가 (대장간 연출 등을 함께 보기 위해) */
export const isSpectating = npcId => [...spectators.keys()].some(sid => sessions.get(sid)?.npcId === npcId);

/* ---------- 들리는 거리 ---------- */
export function canHear(actor, session) {
  if (game.user.isGM) return { ok: true };
  const range = Number(getConfig().eavesdropRange);
  if (!(range > 0)) return { ok: true };
  const npcToken = canvas.tokens.get(session.npcTokenId);
  const mine = canvas.tokens.placeables.find(t => t.actor?.id === actor?.id && !t.document.hidden);
  if (!npcToken || !mine) return { ok: false, message: "대화를 엿들으려면 내 캐릭터 토큰이 같은 장면에 있어야 합니다." };
  if (!inRange(rectGap(rectOf(mine), rectOf(npcToken)), range)) return { ok: false, message: `너무 멀어서 들리지 않습니다. (엿듣기 거리 ${range}칸)` };
  return { ok: true };
}

/* ---------- 말풍선 ---------- */
let texture = null;
function bubbleTexture() {
  if (texture && !texture.destroyed) return texture;
  const c = document.createElement("canvas");
  c.width = 160; c.height = 140;
  const g = c.getContext("2d");
  const body = () => { g.beginPath(); g.roundRect(10, 8, 140, 88, 22); };
  const tail = () => { g.beginPath(); g.moveTo(66, 90); g.lineTo(80, 130); g.lineTo(96, 90); g.closePath(); };
  g.lineJoin = "round"; g.strokeStyle = "#1d2b3f"; g.lineWidth = 12;
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 8; g.shadowOffsetY = 3;
  body(); g.stroke(); tail(); g.stroke();
  g.shadowColor = "transparent"; g.fillStyle = "#e8f1ff";
  body(); g.fill(); tail(); g.fill();
  g.fillStyle = "#3c5f8f";
  for (const [x, y, w] of [[34, 30, 92], [34, 50, 70], [34, 70, 82]]) { g.beginPath(); g.roundRect(x, y, w, 9, 4); g.fill(); }
  texture = PIXI.Texture.from(c);
  return texture;
}
const removeBubble = s => {
  const m = s?.bubble;
  if (!m) return;
  canvas.app?.ticker.remove(m._tick);
  if (!m.destroyed) { m.parent?.removeChild(m); m.destroy(); }
  s.bubble = null;
};
function syncBubble(s) {
  removeBubble(s);
  if (!canvas?.ready || s.userId === game.user.id) return;
  const a = canvas.tokens.get(s.npcTokenId), b = canvas.tokens.get(s.speakerTokenId);
  if (!a || !b || (a.document.hidden && !game.user.isGM)) return;
  const m = new PIXI.Sprite(bubbleTexture());
  m.name = "npcs-eavesdrop"; m.anchor.set(0.5, 1); m.eventMode = "static"; m.cursor = "pointer"; m.zIndex = 1000;
  m.on("pointerover", () => { m._hover = true; });
  m.on("pointerout", () => { m._hover = false; });
  // 퀘스트 저널 마커와 같은 방식(컨트롤 레이어 + pointerdown)으로 받아야 캔버스 조작에 가려지지 않습니다.
  m.on("pointerdown", ev => {
    ev.stopPropagation();
    try { openSpectator(s.sid); } catch (err) { console.error("pf2e-npc-services | 엿듣기 창을 열지 못했습니다.", err); ui.notifications.error(`엿듣기 창을 열지 못했습니다: ${err.message}`); }
  });
  m._tick = () => {
    if (m.destroyed || !m.parent) return canvas.app?.ticker.remove(m._tick);
    const size = canvas.grid.size, ca = a.center, cb = b.center;
    m.scale.set((Math.min(size * 0.7, 56) / 160) * (m._hover ? 1.15 : 1));
    m.x = (ca.x + cb.x) / 2;
    m.y = (ca.y + cb.y) / 2 + Math.sin(performance.now() / 380) * 2;
  };
  canvas.controls.addChild(m);
  canvas.app.ticker.add(m._tick);
  m._tick();
  s.bubble = m;
}
export const syncAllBubbles = () => { for (const s of sessions.values()) syncBubble(s); };

/* ---------- 관전 창 ---------- */
class SpectatorApp extends NpcsApp {
  constructor(sid, actorId) {
    const s = sessions.get(sid);
    super({ id: `npcs-spectate-${sid}`, window: { title: `엿듣기: ${s?.speakerName ?? ""} ↔ ${s?.npcName ?? ""}`, resizable: true }, position: { width: 520, height: "auto" } });
    this.sid = sid;
    this.actorId = actorId;
  }
  static DEFAULT_OPTIONS = { classes: ["npcs-app", "npcs-spectate"] };
  get actor() { return game.actors.get(this.actorId); }
  refresh() { this.render(); }
  html() {
    const s = sessions.get(this.sid);
    if (!s) return '<p class="npcs-empty">대화가 끝났습니다.</p>';
    const v = s.view, pcs = usablePCs();
    const mine = s.recs.get(game.user.id)?.index ?? null;
    const last = v && v.index >= v.lines.length - 1;
    const picker = pcs.length > 1 ? `<div class="npcs-bar"><label>내 캐릭터</label><select data-change="actor">${opts(Object.fromEntries(pcs.map(a => [a.id, a.name])), this.actorId)}</select></div>` : "";
    return `<div class="npcs-scroll"><div class="npcs-spec-head"><img src="${esc(s.npcImg)}" alt=""><div><strong>${esc(s.npcName)}</strong><br><small>${esc(s.speakerName)}와(과) 대화 중</small></div></div>${picker}
      <div class="npcs-spec-lines" aria-live="polite">${(v?.lines ?? []).slice(0, (v?.index ?? -1) + 1).map(l => `<p>${esc(l)}</p>`).join("") || "<p><em>…</em></p>"}</div>
      <div class="npcs-spec-choices">${(v?.choices ?? []).map((c, i) => {
        const marks = [...s.recs.values()].filter(r => r.index === i);
        return `<button type="button" data-act="rec" data-i="${i}" aria-pressed="${mine === i}" ${last ? "" : "disabled"} class="${mine === i ? "active" : ""}">
          ${marks.length ? `<span class="npcs-spec-marks">${marks.map(r => `<img src="${esc(r.img)}" alt="${esc(r.name)}" title="${esc(r.name)}">`).join("")}</span>` : ""}
          ${c.tag ? `<span class="npcs-vn-tag">${esc(c.tag)}</span>` : ""}${esc(c.label)}</button>`;
      }).join("")}</div>
      <p class="npcs-spec-note"><small>선택지를 누르면 내 캐릭터의 토큰이 그 위에 나타나 추천이 됩니다. 기술 판정이 필요한 선택지는 대화하는 쪽이 고르면 같은 기술로 도움 굴림이 자동으로 이루어집니다.</small></p></div>`;
  }
  handlers() {
    return {
      actor: el => { this.clearRec(); this.actorId = el.value; this.render(); },
      rec: el => {
        const actor = this.actor;
        if (!actor) return ui.notifications.warn("추천할 캐릭터가 없습니다. GM은 캐릭터를 선택해 주세요.");
        const s = sessions.get(this.sid);
        const heard = canHear(actor, s);
        if (!heard.ok) return ui.notifications.warn(heard.message);
        const i = Number(el.dataset.i), now = s.recs.get(game.user.id)?.index ?? null;
        sendRec(this.sid, actor, now === i ? null : i);
      }
    };
  }
  clearRec() {
    const s = sessions.get(this.sid), actor = this.actor;
    if (s?.recs.has(game.user.id) && actor) sendRec(this.sid, actor, null);
  }
  async close(options) { this.clearRec(); spectators.delete(this.sid); return super.close(options); }
}

export function openSpectator(sid) {
  const s = sessions.get(sid);
  if (!s) return;
  const actor = preferredPC() ?? usablePCs()[0] ?? null;
  if (!game.user.isGM || actor) {
    if (!actor) return ui.notifications.warn("엿들을 캐릭터가 없습니다.");
    const heard = canHear(actor, s);
    if (!heard.ok) return ui.notifications.warn(heard.message);
  }
  let app = spectators.get(sid);
  if (!app) { app = new SpectatorApp(sid, actor?.id ?? null); spectators.set(sid, app); }
  app.render({ force: true });
  return app;
}

/* ---------- 방송 수신 ---------- */
export function registerEavesdrop() {
  onBroadcast("talk.open", p => {
    const s = { ...p, view: null, recs: new Map(), bubble: null };
    sessions.set(p.sid, s);
    syncBubble(s);
  });
  onBroadcast("talk.view", p => {
    const s = sessions.get(p.sid);
    if (!s) return;
    if (s.view?.seq !== p.seq) s.recs.clear(); // 선택지가 바뀌면 추천은 무효
    s.view = p;
    spectators.get(p.sid)?.render();
    localApps.get(p.sid)?.renderRecs();
  });
  onBroadcast("talk.rec", p => {
    const s = sessions.get(p.sid);
    if (!s) return;
    if (p.index === null || p.index === undefined) s.recs.delete(p.userId); else s.recs.set(p.userId, { userId: p.userId, actorId: p.actorId, name: p.name, img: p.img, index: p.index });
    spectators.get(p.sid)?.render();
    localApps.get(p.sid)?.renderRecs();
  });
  onBroadcast("talk.close", p => {
    const s = sessions.get(p.sid);
    removeBubble(s);
    sessions.delete(p.sid);
    const app = spectators.get(p.sid);
    if (app) { app.render(); setTimeout(() => app.close(), 1500); }
  });
}
