// 템플릿 설정 탭: 서비스 템플릿, 신앙·축복·성물, 운세, 해로우 카드
import { esc, uid, clone, getContent, request, typeLabel } from "../logic/core.js";
import { TYPES, SERVICE_FIELDS, DEFAULT_CONFIGS, defaultTemplates, availableTypes } from "../data/defaults.js";
import { defaultDeities, RELIC_GRADES, ALIGN_LABEL, alignOf } from "../data/deities.js";
import { defaultMessages, defaultFortuneEffects } from "../data/fortune.js";
import { defaultCards, SUITS, DECKS } from "../data/harrow.js";
import { opts, field, formFields, effectField, formDialog, confirmDialog } from "./base.js";

export const SECTIONS = { templates: "서비스 템플릿", deities: "신앙·축복·성물", messages: "운세 메시지", fortuneEffects: "운세 효과", cards: "해로우 카드" };
const DEFAULT_MAKERS = { templates: defaultTemplates, deities: defaultDeities, messages: defaultMessages, fortuneEffects: defaultFortuneEffects, cards: defaultCards };

const save = (key, value) => request("admin.content", { key, value });
async function upsert(key, entry) {
  const items = getContent()[key];
  const i = items.findIndex(x => x.id === entry.id);
  if (i >= 0) items[i] = entry; else items.push(entry);
  await save(key, items);
}
const find = (key, id) => getContent()[key].find(x => x.id === id);

const button = (act, icon, title, data = "") => `<button type="button" class="npcs-icon" data-act="${act}" ${data} title="${title}" aria-label="${title}"><i class="fa-solid ${icon}"></i></button>`;
const tools = (id, extra = "") => `<span class="npcs-tools">${extra}${button("contentEdit", "fa-pen", "수정", `data-id="${esc(id)}"`)}${button("contentDelete", "fa-trash", "삭제", `data-id="${esc(id)}"`)}</span>`;

export function contentHtml(app) {
  const section = app.section;
  const content = getContent();
  const nav = `<nav class="npcs-subtabs">${Object.entries(SECTIONS).map(([k, l]) => `<button type="button" data-act="section" data-id="${k}" class="${k === section ? "active" : ""}">${l}</button>`).join("")}</nav>`;
  const bar = (extra = "") => `<div class="npcs-bar"><button type="button" data-act="contentAdd"><i class="fa-solid fa-plus"></i> ${section === "deities" ? "커스텀 신앙 만들기" : "추가"}</button>${extra}<button type="button" data-act="contentReset">기본값 복원</button></div>`;
  let body = "";
  if (section === "templates") {
    body = bar() + content.templates.map(t => `<div class="npcs-card"><div><strong>${esc(t.name)}</strong> <span class="npcs-tag">${esc(typeLabel(t.type))}</span></div>${tools(t.id)}</div>`).join("");
  } else if (section === "deities") {
    body = bar() + content.deities.map(d => {
      const open = app.openDeity === d.id;
      const relics = open ? `<div class="npcs-sub">
        <ol>${d.tiers.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
        <p><small>NPC 신앙 일치: ${esc(d.npcBonus)} · PC 신앙 일치: ${esc(d.pcBonus)}</small></p>
        <h4>성물 <button type="button" data-act="relicAdd" data-deity="${esc(d.id)}">성물 제작</button></h4>
        ${d.relics.map(r => `<div class="npcs-card"><div><span class="npcs-grade ${esc(r.grade)}">${esc(RELIC_GRADES[r.grade])}</span> <strong>${esc(r.name)}</strong><br><small>${esc(r.effect)} · Lv ${esc(r.level)} · ${esc(r.price)} GP</small></div>
          <span class="npcs-tools">${button("relicGive", "fa-gift", "캐릭터에게 지급", `data-deity="${esc(d.id)}" data-id="${esc(r.id)}"`)}${button("relicEdit", "fa-pen", "수정", `data-deity="${esc(d.id)}" data-id="${esc(r.id)}"`)}${button("relicDelete", "fa-trash", "삭제", `data-deity="${esc(d.id)}" data-id="${esc(r.id)}"`)}</span></div>`).join("")}
      </div>` : "";
      return `<div class="npcs-card"><button type="button" class="npcs-link" data-act="toggleDeity" data-id="${esc(d.id)}"><i class="fa-solid fa-caret-${open ? "down" : "right"}"></i> ${esc(d.name)}</button>${d.custom ? '<span class="npcs-tag">커스텀</span>' : ""}${tools(d.id)}</div>${relics}`;
    }).join("");
  } else if (section === "messages") {
    body = bar(`<button type="button" data-act="bulkMessages">한꺼번에 편집</button>`) + `<p><small>총 ${content.messages.length}개</small></p>` +
      content.messages.map((m, i) => `<div class="npcs-card"><div><small>${i + 1}.</small> ${esc(m.text)}</div>${tools(m.id)}</div>`).join("");
  } else if (section === "fortuneEffects") {
    body = bar() + content.fortuneEffects.map(e => `<div class="npcs-card"><div><strong>${esc(e.name)}</strong> <small>가중치 ${esc(e.weight ?? 1)}</small><br>${esc(e.text)}</div>${tools(e.id)}</div>`).join("");
  } else {
    body = bar() + `<p><small>메이저·마이너·커스텀 덱의 사용 여부는 서비스(또는 템플릿)마다 설정합니다. 메이저는 공식 54장이며, 마이너 12장은 이 모듈이 추가한 보조 카드입니다.</small></p>` +
      Object.entries(DECKS).map(([deck, label]) => {
        const cards = content.cards.filter(c => c.deck === deck);
        return `<details data-deck="${deck}" ${app.openDecks.has(deck) ? "open" : ""}><summary data-act="toggleDeck" data-id="${deck}">${label} (${cards.length}장)</summary>${cards.map(c => `<div class="npcs-card"><div><strong>${esc(c.name)}</strong> <small>${esc(SUITS[c.suit] ?? "")} · ${esc(c.meaning)}</small><br>${esc(c.effect)}</div>${tools(c.id)}</div>`).join("")}</details>`;
      }).join("");
  }
  return nav + body;
}

/* ---------- 편집 대화창 ---------- */
async function editDeity(deity) {
  const html = `${field(["name", "신앙 이름", "text"], deity.name)}
    ${field(["aliases", "별칭 (PC의 신격 아이템 이름과 비교, 쉼표 구분)", "text"], (deity.aliases ?? []).join(", "))}
    <div class="npcs-field"><label>성향 (선·악·중립. NPC 대화의 신앙 궁합 등에 쓰임)</label><select data-field="align">${Object.entries(ALIGN_LABEL).map(([k, v]) => `<option value="${k}" ${alignOf(deity) === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <p><small>"혹은"으로 나누면 그중 하나가 무작위로 부여됩니다. 쉼표는 함께 적용됩니다. 상태·상황·아이템을 앞에 붙이지 않으면 상태 보너스입니다.</small></p>
    <h3>축복</h3>${[0, 1, 2, 3, 4].map(i => effectField(`tier${i}`, deity.tiers[i] ?? "", `${i + 1}단계 축복`)).join("")}
    <h3>추가 효과</h3>${effectField("npcBonus", deity.npcBonus, "서비스 NPC의 신앙과 일치")}${effectField("pcBonus", deity.pcBonus, "받는 PC의 신앙과 일치")}
    <details><summary>저주 직접 지정 (비워 두면 같은 단계 축복을 자동으로 반전)</summary>${[0, 1, 2, 3, 4].map(i => effectField(`curse${i}`, deity.curses?.[i] ?? "", `${i + 1}단계 저주`, "페널티는 -1처럼 음수로 적습니다.")).join("")}</details>`;
  const d = await formDialog(`신앙 편집`, html, { width: 640 });
  if (!d) return null;
  if (!d.name.trim() || !d.tier0.trim()) { ui.notifications.warn("신앙 이름과 1단계 축복은 필수입니다."); return null; }
  const tiers = [];
  // 비워 둔 상위 단계는 바로 아래 단계를 이어받습니다.
  for (let i = 0; i < 5; i++) tiers.push(d[`tier${i}`].trim() || tiers[i - 1]);
  const entry = {
    ...deity, name: d.name.trim(), align: d.align, aliases: d.aliases.split(",").map(s => s.trim()).filter(Boolean), tiers,
    curses: [0, 1, 2, 3, 4].map(i => d[`curse${i}`].trim()), npcBonus: d.npcBonus.trim(), pcBonus: d.pcBonus.trim()
  };
  await upsert("deities", entry);
  return entry.id;
}
export const createCustomDeity = () => editDeity({ id: `custom-${uid()}`, name: "", aliases: [], custom: true, tiers: ["", "", "", "", ""], curses: [], npcBonus: "", pcBonus: "", relics: [] });

async function editRelic(deityId, relic) {
  const d = await formDialog("성물 편집", formFields([
    ["name", "성물 이름", "text"], ["grade", "등급", "select", "", RELIC_GRADES], ["level", "아이템 레벨", "number"], ["price", "가치(GP)", "number"],
    ["effect", "효과", "effect", "들고 있는 동안 적용됩니다. 골드·영웅 점수·'혹은' 뒤의 선택지는 아이템에 적용되지 않습니다."], ["desc", "설명", "area"], ["img", "이미지 경로 (선택)", "text"]
  ], relic));
  if (!d?.name.trim()) return;
  const deity = find("deities", deityId);
  const i = deity.relics.findIndex(r => r.id === relic.id);
  const entry = { ...relic, ...d };
  if (i >= 0) deity.relics[i] = entry; else deity.relics.push(entry);
  await upsert("deities", deity);
}

async function editTemplate(template) {
  let type = template.type;
  if (!type) {
    const picked = await formDialog("템플릿 종류", field(["type", "서비스 종류", "select", "", Object.fromEntries(Object.entries(availableTypes()).map(([k, v]) => [k, v.label]))], Object.keys(availableTypes())[0]), { ok: "다음" });
    if (!picked) return;
    type = picked.type;
  }
  const config = { ...clone(DEFAULT_CONFIGS[type]), ...template.config };
  const d = await formDialog("서비스 템플릿", `${field(["__name", "템플릿 이름", "text"], template.name ?? `${typeLabel(type)} 템플릿`)}<hr>${formFields(SERVICE_FIELDS[type], config)}`, { width: 620 });
  if (!d) return;
  const { __name, ...values } = d;
  await upsert("templates", { ...template, type, name: __name.trim() || typeLabel(type), config: { ...config, ...values } });
}

const editors = {
  templates: entry => editTemplate(entry ?? { id: uid(), config: {} }),
  deities: entry => (entry ? editDeity(entry) : createCustomDeity()),
  messages: async entry => {
    const d = await formDialog("운세 메시지", field(["text", "메시지", "area"], entry?.text ?? ""));
    if (d?.text.trim()) await upsert("messages", { id: entry?.id ?? uid(), text: d.text.trim() });
  },
  fortuneEffects: async entry => {
    const d = await formDialog("운세 효과", formFields([["name", "이름", "text"], ["weight", "등장 가중치 (0이면 안 나옴)", "number"], ["text", "효과", "effect"]], entry ?? { weight: 1 }));
    if (d?.name.trim()) await upsert("fortuneEffects", { id: entry?.id ?? uid(), ...d });
  },
  cards: async entry => {
    const d = await formDialog("해로우 카드", formFields([
      ["name", "카드 이름", "text"], ["deck", "덱 구분", "select", "", DECKS], ["suit", "문양", "select", "", SUITS],
      ["meaning", "의미", "text"], ["effect", "효과 / 페널티", "effect"], ["img", "카드 이미지 경로 (선택)", "text"]
    ], entry ?? { deck: "custom", suit: "str" }));
    if (d?.name.trim()) await upsert("cards", { id: entry?.id ?? uid(), ...d });
  }
};

export const contentHandlers = {
  section(el) { this.section = el.dataset.id; this._resetScroll = true; this.render(); },
  toggleDeity(el) { this.openDeity = this.openDeity === el.dataset.id ? null : el.dataset.id; this.render(); },
  toggleDeck(el) {
    const k = el.dataset.id;
    if (this.openDecks.has(k)) this.openDecks.delete(k); else this.openDecks.add(k);
    el.parentElement.open = this.openDecks.has(k);
  },
  async contentAdd() { await editors[this.section](null); },
  async contentEdit(el) { const e = find(this.section, el.dataset.id); if (e) await editors[this.section](e); },
  async contentDelete(el) {
    const e = find(this.section, el.dataset.id);
    if (!e) return;
    if (this.section === "templates" && e.builtin) return ui.notifications.warn("기본 템플릿은 삭제할 수 없습니다. 수정은 가능합니다.");
    if (await confirmDialog("삭제", `'${e.name ?? e.text}' 항목을 삭제할까요?`)) await save(this.section, getContent()[this.section].filter(x => x.id !== e.id));
  },
  async contentReset() {
    if (!(await confirmDialog("기본값 복원", `'${SECTIONS[this.section]}' 목록의 수정·추가 내용을 모두 지우고 기본값으로 되돌릴까요?`))) return;
    await save(this.section, DEFAULT_MAKERS[this.section]());
  },
  async bulkMessages() {
    const current = getContent().messages;
    const d = await formDialog("운세 메시지 일괄 편집", `<p>한 줄에 메시지 하나입니다.</p><textarea data-field="text" rows="20">${esc(current.map(m => m.text).join("\n"))}</textarea>`, { width: 700 });
    if (!d) return;
    const lines = d.text.split("\n").map(s => s.trim()).filter(Boolean);
    if (lines.length) await save("messages", lines.map(text => ({ id: uid(), text })));
  },
  async relicAdd(el) { await editRelic(el.dataset.deity, { id: uid(), name: "", grade: "common", level: 1, price: 10, effect: "", desc: "" }); },
  async relicEdit(el) { const r = find("deities", el.dataset.deity)?.relics.find(x => x.id === el.dataset.id); if (r) await editRelic(el.dataset.deity, r); },
  async relicDelete(el) {
    const deity = find("deities", el.dataset.deity);
    if (!deity || !(await confirmDialog("성물 삭제", "이 성물을 목록에서 삭제할까요? 이미 지급한 아이템은 남습니다."))) return;
    deity.relics = deity.relics.filter(r => r.id !== el.dataset.id);
    await upsert("deities", deity);
  },
  async relicGive(el) {
    const pcs = game.actors.filter(a => a.type === "character");
    if (!pcs.length) return ui.notifications.warn("플레이어 캐릭터가 없습니다.");
    const d = await formDialog("성물 지급", field(["actorId", "받을 캐릭터", "select", "", Object.fromEntries(pcs.map(a => [a.id, a.name]))], pcs[0].id), { ok: "지급" });
    if (d) await request("faith.giveRelic", { actorId: d.actorId, deityId: el.dataset.deity, relicId: el.dataset.id });
  }
};
