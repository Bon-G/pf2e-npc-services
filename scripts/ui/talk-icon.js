// 서비스 NPC 토큰 위의 말걸기(...) 마커.
//  - 퀘스트 저널의 마커와 같은 컨트롤 레이어에 그려 한 번 눌러 대화를 시작합니다.
//  - 같은 토큰에 퀘스트 마커가 있으면 그 오른쪽 옆에 나란히 놓습니다.
//  - 택틱스 뷰(rutz-diorama)에서는 HTML 마커로 같은 위치 규칙을 따릅니다.
import { servicesFor, npcPresentToday } from "../logic/core.js";
import { talkTo } from "./dialogue.js";

const QJ = "fvtt-quest-journal";
const TEX_W = 192;
let texture = null, layer = null, qj = null, qjTried = false;
const icons = new Map(); // tokenId → sprite
let questIds = new Set(), questAt = 0;

function bubbleTexture() {
  if (texture && !texture.destroyed) return texture;
  const c = document.createElement("canvas");
  c.width = TEX_W; c.height = 150;
  const g = c.getContext("2d");
  const body = () => { g.beginPath(); g.roundRect(14, 10, 164, 98, 44); g.moveTo(52, 104); g.lineTo(34, 140); g.lineTo(84, 106); g.closePath(); };
  // 배경은 투명하게, 은은한 반투명 유리 같은 면과 가는 선·문양만 그립니다.
  g.save(); body(); g.strokeStyle = "rgba(24,18,10,.28)"; g.lineWidth = 6; g.lineJoin = "round"; g.stroke(); g.restore();
  g.save(); body();
  const fillG = g.createLinearGradient(0, 10, 0, 140);
  fillG.addColorStop(0, "rgba(255,248,230,.20)"); fillG.addColorStop(1, "rgba(255,248,230,.07)");
  g.fillStyle = fillG; g.fill();
  g.shadowColor = "rgba(255,236,190,.55)"; g.shadowBlur = 8;
  g.strokeStyle = "rgba(255,244,214,.62)"; g.lineWidth = 3; g.lineJoin = "round"; g.stroke();
  g.restore();
  g.strokeStyle = "rgba(255,244,214,.28)"; g.lineWidth = 1.5;
  g.beginPath(); g.roundRect(24, 20, 144, 78, 34); g.stroke();
  g.fillStyle = "rgba(255,244,214,.72)";
  for (const [x, r] of [[66, 5], [96, 8], [126, 5]]) { g.save(); g.translate(x, 59); g.rotate(Math.PI / 4); g.fillRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4); g.restore(); }
  g.strokeStyle = "rgba(255,244,214,.45)"; g.lineWidth = 1.5;
  for (const [x1, x2] of [[40, 56], [136, 152]]) { g.beginPath(); g.moveTo(x1, 59); g.lineTo(x2, 59); g.stroke(); }
  texture = PIXI.Texture.from(c);
  return texture;
}

/* ---------- 대상 판정 ---------- */
function wants(token) {
  const doc = token?.document;
  if (!doc?.actorId || token.isPreview) return false;
  if (doc.hidden && !game.user.isGM) return false;
  const actor = game.actors.get(doc.actorId);
  if (actor?.type !== "npc" || !servicesFor(actor.id).length) return false;
  return game.user.isGM || npcPresentToday(actor);
}

/* ---------- 퀘스트 저널과의 공존 ---------- */
async function loadQuestJournal() {
  if (qjTried) return qj;
  qjTried = true;
  if (!game.modules.get(QJ)?.active) return null;
  try { qj = await import(foundry.utils.getRoute?.(`modules/${QJ}/scripts/markers.js`) ?? `/modules/${QJ}/scripts/markers.js`); } catch (e) { console.warn("pf2e-npc-services | 퀘스트 마커 정보를 읽지 못했습니다.", e); }
  return qj;
}
/** 지금 퀘스트 마커가 붙는 토큰 id 집합 (0.4초마다 갱신) */
export function questTokenIds(now = performance.now()) {
  if (now - questAt < 400) return questIds;
  questAt = now;
  if (!qj) { loadQuestJournal(); return questIds; }
  try {
    const givers = qj.computeGivers();
    const ids = new Set();
    for (const t of canvas.tokens.placeables) {
      const flag = t.document.flags?.[QJ]?.giverUuid;
      if (givers.some(({ giver }) => flag === giver.uuid || qj.actorIsGiver(t.actor, giver))) ids.add(t.id);
    }
    questIds = ids;
  } catch { questIds = new Set(); }
  return questIds;
}

/* ---------- 캔버스 마커 ---------- */
const questSize = () => Math.max(64, canvas.grid.size * 0.8); // 퀘스트 저널의 마커 크기
function ensureLayer() {
  if (layer && !layer.destroyed && layer.parent) return layer;
  layer = canvas.controls.addChild(new PIXI.Container());
  layer.eventMode = "passive";
  layer.sortableChildren = true;
  icons.clear();
  canvas.app.ticker.add(tick);
  return layer;
}
function tick() {
  if (!layer || layer.destroyed) return canvas.app?.ticker.remove(tick);
  const now = performance.now(), quests = questTokenIds(now), size = canvas.grid.size;
  const iconW = Math.min(size * 0.7, Math.max(34, size * 0.55));
  for (const [id, m] of icons) {
    const token = canvas.tokens.get(id);
    if (!token || token.destroyed) { m.visible = false; continue; }
    m.visible = token.visible && wants(token);
    if (!m.visible) continue;
    m.alpha = game.user.isGM && !npcPresentToday(token.actor) ? 0.45 : 1;
    m.scale.set((iconW / TEX_W) * (m._hover ? 1.15 : 1));
    const cx = token.position.x + token.w / 2;
    const half = questSize() * 0.26; // 퀘스트 마커 클릭 영역 반지름
    m.x = quests.has(id) ? cx + half + 6 + iconW * 0.3 : cx - iconW * 0.2;
    m.y = token.position.y - 3 + Math.sin(now / 420) * 2;
  }
}
function build(token) {
  const m = new PIXI.Sprite(bubbleTexture());
  m.name = "npcs-talk";
  m.anchor.set(0.3, 1);
  m.eventMode = "static";
  m.cursor = "pointer";
  m.on("pointerdown", ev => { ev.stopPropagation(); talkTo(token); });
  m.on("pointerover", () => { m._hover = true; });
  m.on("pointerout", () => { m._hover = false; });
  ensureLayer().addChild(m);
  icons.set(token.id, m);
  return m;
}

export function removeTalkIcon(token) {
  const m = icons.get(token?.id);
  if (!m) return;
  icons.delete(token.id);
  if (!m.destroyed) { m.parent?.removeChild(m); m.destroy(); }
}
export function syncTalkIcon(token) {
  if (!canvas?.ready || !token?.document) return;
  if (!wants(token)) return removeTalkIcon(token);
  const m = icons.get(token.id);
  if (!m || m.destroyed) build(token);
}
export function syncAllTalkIcons() {
  if (!canvas?.ready) return;
  if (layer?.destroyed || !layer?.parent) { layer = null; icons.clear(); }
  for (const token of canvas.tokens.placeables) syncTalkIcon(token);
  for (const id of [...icons.keys()]) if (!canvas.tokens.get(id)) removeTalkIcon({ id });
  loadQuestJournal();
}

/* ---------- 택틱스 뷰(3D) ---------- */
const diorama = () => { const m = game.modules.get("rutz-diorama"); return m?.active ? m.api ?? null : null; };
let tacLayer = null, tacRaf = 0;
const tacNodes = new Map();
function dropTac() { tacLayer?.remove(); tacLayer = null; tacNodes.clear(); }
const TAC_SVG = `<svg viewBox="0 0 192 150" aria-hidden="true"><defs><linearGradient id="npcsg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8e6" stop-opacity=".20"/><stop offset="1" stop-color="#fff8e6" stop-opacity=".07"/></linearGradient></defs>
  <path d="M58 10h76a44 44 0 0 1 44 44v10a44 44 0 0 1-44 44H84l-50 36 18-36A44 44 0 0 1 14 64V54A44 44 0 0 1 58 10z" fill="url(#npcsg)" stroke="rgba(255,244,214,.62)" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/>
  <rect x="24" y="20" width="144" height="78" rx="34" fill="none" stroke="rgba(255,244,214,.28)" stroke-width="1.5"/>
  <g fill="rgba(255,244,214,.72)"><rect x="-3.5" y="-3.5" width="7" height="7" transform="translate(66 59) rotate(45)"/><rect x="-5.5" y="-5.5" width="11" height="11" transform="translate(96 59) rotate(45)"/><rect x="-3.5" y="-3.5" width="7" height="7" transform="translate(126 59) rotate(45)"/></g>
  <path d="M40 59h16M136 59h16" stroke="rgba(255,244,214,.45)" stroke-width="1.5"/></svg>`;
function tacMark(token) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "npcs-tac-mark"; b.title = `${token.name} — 대화하기`;
  b.innerHTML = TAC_SVG;
  for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "dblclick", "contextmenu"]) b.addEventListener(t, ev => ev.stopPropagation());
  b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); talkTo(token); });
  return b;
}
function tacFrame() {
  tacRaf = requestAnimationFrame(tacFrame);
  try {
    const api = diorama(), host = document.getElementById("rutz-diorama");
    if (!api?.isOpen || !host || !canvas?.ready || typeof api.tokenTipPoint !== "function") return dropTac();
    if (!tacLayer || tacLayer.parentElement !== host) { dropTac(); tacLayer = Object.assign(document.createElement("div"), { id: "npcs-tactics" }); host.append(tacLayer); }
    const box = tacLayer.getBoundingClientRect(), quests = questTokenIds(), seen = new Set();
    for (const token of canvas.tokens.placeables) {
      if (!wants(token) || !token.visible) continue;
      const p = api.tokenTipPoint(token.id);
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      let node = tacNodes.get(token.id);
      if (!node) { node = tacMark(token); tacNodes.set(token.id, node); tacLayer.append(node); }
      // 카메라가 움직이는 동안은 숨기고, 멈춘 뒤 NPC 머리 위에서 서서히 나타납니다.
      // 퀘스트 마커(72px, 가운데 정렬)가 있으면 그 오른쪽으로 비켜 섭니다.
      const now = performance.now(), prev = node._p;
      node._p = { x: p.x, y: p.y };
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.6) { node._moved = now; node.classList.remove("show"); }
      else if (now - (node._moved ?? 0) > 300) {
        const dx = quests.has(token.id) ? 36 + 4 + 28 : 0;
        node.style.transform = `translate(${(p.x - box.left + dx).toFixed(1)}px, ${(p.y - box.top).toFixed(1)}px) translate(-50%, -88%)`;
        node.classList.add("show");
      }
      seen.add(token.id);
    }
    for (const [id, node] of tacNodes) if (!seen.has(id)) { node.remove(); tacNodes.delete(id); }
  } catch (e) { console.warn("pf2e-npc-services | 택틱스 뷰 마커 오류", e); }
}
export function startTacticsMarks() { if (!tacRaf) tacRaf = requestAnimationFrame(tacFrame); }
