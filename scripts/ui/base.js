import { ID, esc, num } from "../logic/core.js";
import { TARGETS, DAMAGE_TYPES, previewEffect } from "../logic/effects.js";

export const opts = (map, selected) => Object.entries(map)
  .map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected) ? "selected" : ""}>${esc(l)}</option>`).join("");

export const warn = err => { console.warn(`${ID} |`, err); ui.notifications.warn(err?.message ?? String(err)); };

/* ---------- 효과 선택기 ---------- */
const KINDS = {
  status: "상태 보너스", circumstance: "상황 보너스", item: "아이템 보너스", untyped: "무유형 보너스",
  pstatus: "상태 페널티", pcircumstance: "상황 페널티", maxhp: "임시 최대 체력", temphp: "임시 HP",
  resist: "피해 저항", weak: "피해 약점", gold: "골드(GP)", hero: "영웅 점수"
};
const firstNames = table => Object.fromEntries(Object.values(table).map(v => [v[0], v[0]]));
const targetsFor = kind => (["resist", "weak"].includes(kind) ? firstNames(DAMAGE_TYPES)
  : ["maxhp", "temphp", "gold", "hero"].includes(kind) ? null : firstNames(TARGETS));
const QUICK = ["상태 지각 +1", "상태 모든 내성 +1", "상태 공격 +1", "상태 AC +1", "상태 모든 기술 +1", "상태 이동속도 +5", "상황 외교 +1", "임시 HP 레벨x1", "최대 체력 +레벨x1", "화염 저항 레벨x0.5", "영웅 점수 +1", "상태 지각 -1"];

export function buildEffect({ kind, target, mode, value }) {
  const v = Math.abs(num(value, 1)) || 1;
  const amount = mode === "level" ? `레벨x${v}` : `${v}`;
  if (kind === "gold") return `${amount}GP`;
  if (kind === "hero") return `영웅 점수 +${amount}`;
  if (kind === "maxhp") return `최대 체력 +${amount}`;
  if (kind === "temphp") return `임시 HP ${amount}`;
  if (kind === "resist" || kind === "weak") return `${target} ${kind === "resist" ? "저항" : "약점"} ${amount}`;
  const penalty = kind.startsWith("p");
  const type = { status: "상태", circumstance: "상황", item: "아이템", untyped: "무유형" }[penalty ? kind.slice(1) : kind];
  return `${type} ${target} ${penalty ? "-" : "+"}${amount}`;
}
export const joinEffect = (text, part, mode) => (text.trim() ? `${text.trim()}${mode === "or" ? " 혹은 " : ", "}${part}` : part);

const previewHtml = text => {
  if (!String(text ?? "").trim()) return "<em>효과 없음</em>";
  const p = previewEffect(text);
  return `레벨 5 기준: ${esc(p.line)}${p.notes.length ? `<br><span class="npcs-warn">수치로 적용되지 않고 설명에만 남음: ${esc(p.notes.join(" / "))}</span>` : ""}`;
};

export function effectField(key, value, label, hint = "") {
  return `<div class="npcs-effect">
    <label>${esc(label)}</label>
    <textarea data-field="${esc(key)}" rows="2">${esc(value)}</textarea>
    ${hint ? `<small>${esc(hint)}</small>` : ""}
    <div class="npcs-preview">${previewHtml(value)}</div>
    <details><summary><i class="fa-solid fa-wand-magic-sparkles"></i> 목록에서 효과 선택</summary>
      <div class="npcs-builder">
        <select data-eb="kind">${opts(KINDS, "status")}</select>
        <select data-eb="target">${opts(targetsFor("status"), "지각")}</select>
        <select data-eb="mode">${opts({ flat: "절대값", level: "레벨 비례" }, "flat")}</select>
        <input data-eb="value" type="number" step="0.5" min="0.5" value="1" aria-label="수치">
        <select data-eb="join">${opts({ and: "함께 적용 (,)", or: "무작위 택1 (혹은)" }, "and")}</select>
        <button type="button" data-eb="add">추가</button>
      </div>
      <div class="npcs-chips">${QUICK.map(q => `<button type="button" data-eb="quick" data-text="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    </details>
  </div>`;
}

export function bindEffectBuilders(root) {
  if (!root || root.dataset.npcsEb) return;
  root.dataset.npcsEb = "1";
  const refresh = box => { box.querySelector(".npcs-preview").innerHTML = previewHtml(box.querySelector("textarea").value); };
  root.addEventListener("input", ev => { if (ev.target.matches?.(".npcs-effect textarea")) refresh(ev.target.closest(".npcs-effect")); });
  root.addEventListener("change", ev => {
    if (ev.target.dataset?.eb !== "kind") return;
    const select = ev.target.closest(".npcs-builder").querySelector('[data-eb="target"]');
    const targets = targetsFor(ev.target.value);
    select.hidden = !targets;
    select.innerHTML = targets ? opts(targets) : "";
  });
  root.addEventListener("click", ev => {
    const button = ev.target.closest?.('button[data-eb]');
    if (!button) return;
    ev.preventDefault();
    const box = button.closest(".npcs-effect");
    const area = box.querySelector("textarea");
    const get = k => box.querySelector(`.npcs-builder [data-eb="${k}"]`).value;
    const part = button.dataset.eb === "quick" ? button.dataset.text
      : buildEffect({ kind: get("kind"), target: get("target"), mode: get("mode"), value: get("value") });
    area.value = joinEffect(area.value, part, get("join"));
    refresh(box);
  });
}

/* ---------- 입력 폼 ---------- */
export function field([key, label, type, hint = "", choices], value) {
  if (type === "h") return "";
  if (type === "scenes") {
    let list = []; try { list = JSON.parse(value || "[]"); } catch { list = []; }
    return `<div class="npcs-field" data-scenes><label>${esc(label)}</label>
      <div class="npcs-scene-drop" data-scene-drop>장면을 여기로 끌어다 놓으세요 (씬 디렉터리에서 드래그)</div>
      <div class="npcs-scene-chips" data-scene-chips></div>
      <input type="hidden" data-field="${esc(key)}" value="${esc(JSON.stringify(list))}">${hint ? `<small>${esc(hint)}</small>` : ""}</div>`;
  }
  if (type === "effect") return effectField(key, value ?? "", label, hint);
  const help = hint ? `<small>${esc(hint)}</small>` : "";
  if (type === "check") return `<div class="npcs-field npcs-check"><label><input type="checkbox" data-field="${esc(key)}" ${value ? "checked" : ""}> ${esc(label)}</label>${help}</div>`;
  const control = type === "select" ? `<select data-field="${esc(key)}">${opts(choices, value)}</select>`
    : type === "area" ? `<textarea data-field="${esc(key)}" rows="4">${esc(value)}</textarea>`
    : `<input type="${type === "number" ? "number" : "text"}" step="any" data-field="${esc(key)}" value="${esc(value)}">`;
  return `<div class="npcs-field"><label>${esc(label)}</label>${control}${help}</div>`;
}
export const formFields = (defs, values) => defs.map(d => (d[1] === undefined || d[0] === "h" ? `<h3>${esc(d[1])}</h3>` : field(d, values?.[d[0]]))).join("");

export function readForm(root) {
  const out = {};
  for (const el of root.querySelectorAll("[data-field]"))
    out[el.dataset.field] = el.type === "checkbox" ? el.checked : el.type === "number" ? num(el.value) : el.value;
  return out;
}
export const checkedValues = (root, name) => [...root.querySelectorAll(`[data-group="${name}"]:checked`)].map(e => e.value);

/* ---------- 대화창 ---------- */
export async function formDialog(title, html, { ok = "저장", width = 560, onRender, collect } = {}) {
  const gather = collect ?? readForm;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title, resizable: true }, position: { width }, classes: ["npcs-dialog"], rejectClose: false,
    content: `<div class="npcs-form">${html}</div>`,
    render: (event, dialog) => {
      const root = dialog?.element ?? dialog;
      const form = root.querySelector(".npcs-form");
      bindEffectBuilders(form);
      onRender?.(form);
    },
    buttons: [
      { action: "ok", label: ok, icon: "fa-solid fa-check", default: true, callback: (ev, button, dialog) => ({ data: gather((dialog?.element ?? button.form).querySelector(".npcs-form")) }) },
      { action: "cancel", label: "취소", icon: "fa-solid fa-xmark", callback: () => null }
    ]
  });
  return result && typeof result === "object" ? result.data : null;
}
export const confirmDialog = async (title, text) => !!(await foundry.applications.api.DialogV2.confirm({
  window: { title }, content: `<p>${esc(text)}</p>`, rejectClose: false
}));

/* ---------- 기본 창 ---------- */
export const openApps = new Set();
export class NpcsApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { classes: ["npcs-app"], window: { resizable: true }, position: { width: 720, height: 640 } };

  html() { return ""; }
  handlers() { return {}; }
  async _renderHTML() { return this.html(); }
  _replaceHTML(result, content) {
    const scroll = content.querySelector(".npcs-scroll")?.scrollTop ?? 0;
    content.innerHTML = result;
    const next = content.querySelector(".npcs-scroll");
    if (next) next.scrollTop = this._resetScroll ? 0 : scroll;
    this._resetScroll = false;
    if (!content.dataset.npcsBound) {
      content.dataset.npcsBound = "1";
      const dispatch = attr => async ev => {
        const el = ev.target.closest?.(`[data-${attr}]`);
        if (!el || !content.contains(el) || el.disabled) return;
        if (attr === "act") ev.preventDefault();
        try { await this.handlers()[el.dataset[attr]]?.call(this, el, ev); } catch (err) { warn(err); }
      };
      content.addEventListener("click", dispatch("act"));
      content.addEventListener("change", dispatch("change"));
      content.addEventListener("input", dispatch("live"));
    }
    this.afterRender(content);
  }
  afterRender() {}
  _onRender(context, options) { super._onRender?.(context, options); openApps.add(this); }
  _onClose(options) { super._onClose?.(options); openApps.delete(this); }
  /** 데이터가 바뀌었을 때. 입력 중인 화면은 건드리지 않습니다. */
  refresh() { if (!this.holdRefresh) this.render(); }
}
export const refreshApps = foundry.utils.debounce(() => { for (const app of openApps) app.refresh(); }, 100);

/** 서비스 설정의 '장면 끌어다 놓기' 칸을 동작시킵니다. */
export function bindSceneDrop(root) {
  const box = root.querySelector("[data-scenes]");
  if (!box) return;
  const input = box.querySelector("[data-field]"), chips = box.querySelector("[data-scene-chips]"), drop = box.querySelector("[data-scene-drop]");
  const read = () => { try { return JSON.parse(input.value || "[]"); } catch { return []; } };
  const paint = () => {
    chips.innerHTML = read().map(sc => `<span class="npcs-chip" data-id="${esc(sc.id)}">${esc(sc.name)} <button type="button" data-rm="${esc(sc.id)}" title="빼기">✕</button></span>`).join("") || "<small>(등록된 장면 없음 — 활성 장면 사용)</small>";
  };
  chips.addEventListener("click", ev => { const id = ev.target.dataset?.rm; if (id) { input.value = JSON.stringify(read().filter(x => x.id !== id)); paint(); } });
  drop.addEventListener("dragover", ev => { ev.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", async ev => {
    ev.preventDefault(); drop.classList.remove("over");
    let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
    const doc = data?.type === "Scene" ? (data.uuid ? await fromUuid(data.uuid) : game.scenes.get(data.id)) : null;
    if (!doc) return ui.notifications.warn("장면(Scene)만 끌어다 놓을 수 있습니다.");
    const list = read();
    if (!list.some(x => x.id === doc.id)) list.push({ id: doc.id, name: doc.name });
    input.value = JSON.stringify(list); paint();
  });
  paint();
}
