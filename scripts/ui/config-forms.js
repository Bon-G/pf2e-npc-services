// 서비스 생성·편집, 신앙·카르마 대화창
import { ID, esc, clone, getContent, getServices, request, typeLabel, physicalItems } from "../logic/core.js";
import { TYPES, SERVICE_FIELDS } from "../data/defaults.js";
import { npcFaith, getDeity } from "../logic/faith.js";
import { newService } from "../logic/admin.js";
import { groupOf } from "../logic/loans.js";
import { opts, formFields, readForm, checkedValues, formDialog, warn } from "./base.js";
import { createCustomDeity } from "./content.js";

const npcs = () => game.actors.filter(a => a.type === "npc").sort((a, b) => a.name.localeCompare(b.name, "ko"));
export const deityOptions = selected => opts({ "": "— 없음 —", ...Object.fromEntries(getContent().deities.map(d => [d.id, d.custom ? `${d.name} (커스텀)` : d.name])) }, selected);

const actorPicker = selected => `<div class="npcs-field"><label>NPC 검색</label><input type="search" data-actor-search placeholder="이름 입력"></div>
  <div class="npcs-field"><label>서비스를 부여할 액터</label><select data-field="npcId" size="7">${opts(Object.fromEntries(npcs().map(a => [a.id, a.name])), selected)}</select></div>`;
const bindSearch = root => root.querySelector("[data-actor-search]")?.addEventListener("input", ev => {
  const q = ev.target.value.trim().toLowerCase();
  for (const o of root.querySelector('[data-field="npcId"]').options) o.hidden = !!q && !o.textContent.toLowerCase().includes(q);
});

export async function createServiceFlow(presetNpcId = "") {
  if (!npcs().length) return warn(new Error("액터 목록에 NPC가 없습니다. 먼저 NPC를 만드세요."));
  const templates = getContent().templates;
  const templateOptions = type => opts(Object.fromEntries(templates.filter(t => t.type === type).map(t => [t.id, t.name])));
  const picked = await formDialog("서비스 만들기", `${actorPicker(presetNpcId || npcs()[0].id)}
    <div class="npcs-field"><label>서비스 종류</label><select data-field="type">${opts(Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v.label])), "loan")}</select></div>
    <div class="npcs-field"><label>템플릿</label><select data-field="templateId">${templateOptions("loan")}</select></div>`, {
    ok: "다음",
    onRender: root => {
      bindSearch(root);
      root.querySelector('[data-field="type"]').addEventListener("change", ev => { root.querySelector('[data-field="templateId"]').innerHTML = templateOptions(ev.target.value); });
    }
  });
  if (!picked?.npcId) return;
  await editService(newService(picked.npcId, picked.templateId, picked.type), { isNew: true });
}

export async function editService(service, { isNew = false } = {}) {
  const npc = game.actors.get(service.npcId);
  if (!npc) return warn(new Error("서비스를 제공하는 액터가 없습니다. 삭제하거나 다른 NPC에게 복사하세요."));
  const type = service.type;
  const rentalList = () => {
    const items = physicalItems(npc);
    if (!items.length) return `<p class="npcs-empty">${esc(npc.name)}의 소지품이 없습니다. NPC 시트에 아이템을 넣은 뒤 다시 편집하세요.</p>`;
    return `<div class="npcs-checklist">${items.map(i => `<label><input type="checkbox" data-group="items" value="${esc(i.id)}" ${service.config.items?.includes(i.id) ? "checked" : ""}> ${esc(i.name)} <small>Lv ${esc(i.system.level?.value ?? 0)} · ${esc(i.system.traits?.rarity ?? "common")} · ${esc(i.system.quantity ?? 1)}개</small></label>`).join("")}</div>`;
  };
  const html = `<p><strong>${esc(npc.name)}</strong> · ${esc(typeLabel(type))}</p>
    <div class="npcs-field"><label>서비스 이름</label><input data-meta="name" value="${esc(service.name)}"></div>
    <div class="npcs-field npcs-check"><label><input type="checkbox" data-meta="enabled" ${service.enabled !== false ? "checked" : ""}> 서비스 사용</label></div>
    <div class="npcs-field"><label>NPC의 신앙</label><div class="npcs-row"><select data-meta="faith">${deityOptions(npcFaith(npc))}</select>
      <button type="button" data-new-deity>커스텀 신앙 만들기</button></div><small>NPC 단위 설정입니다. 어떤 NPC에게든 부여할 수 있습니다.</small></div>
    <div class="npcs-field"><label>NPC 소속 그룹</label><input data-meta="group" value="${esc(groupOf(npc.id))}"><small>같은 그룹 이름을 쓰는 NPC끼리 신용을 공유합니다.</small></div>
    <hr><div data-config>${formFields(SERVICE_FIELDS[type], service.config)}</div>
    ${type === "rental" ? `<h3>대여해 줄 아이템</h3>${rentalList()}` : ""}`;
  const data = await formDialog(isNew ? "새 서비스 설정" : "서비스 수정", html, {
    width: 620,
    onRender: root => root.querySelector("[data-new-deity]").addEventListener("click", async () => {
      const id = await createCustomDeity();
      if (id) root.querySelector('[data-meta="faith"]').innerHTML = deityOptions(id);
    }),
    collect: root => {
      const meta = {};
      for (const el of root.querySelectorAll("[data-meta]")) meta[el.dataset.meta] = el.type === "checkbox" ? el.checked : el.value;
      const config = readForm(root.querySelector("[data-config]"));
      if (type === "rental") config.items = checkedValues(root, "items");
      return { meta, config };
    }
  });
  if (!data) return;
  const { faith, group, name, enabled } = data.meta;
  try {
    await request("admin.saveService", { service: { ...clone(service), name: name.trim() || typeLabel(type), enabled, config: { ...service.config, ...data.config } }, faith, group });
  } catch (err) {
    warn(err);
    // 입력한 내용을 잃지 않도록 같은 값으로 다시 엽니다.
    return editService({ ...service, name, enabled, config: { ...service.config, ...data.config } }, { isNew });
  }
}

export async function copyServiceFlow(id) {
  const service = getServices().find(s => s.id === id);
  if (!service) return;
  const data = await formDialog("서비스 복사", actorPicker(service.npcId), { ok: "복사", onRender: bindSearch });
  if (data?.npcId) await request("admin.copyService", { id, npcId: data.npcId }).catch(warn);
}

/** 신앙 부여와 카르마 상호작용 (GM) */
export async function faithDialog(npc) {
  const pcs = game.actors.filter(a => a.type === "character");
  const data = await formDialog(`${npc.name} · 신앙`, `
    <div class="npcs-field"><label>NPC의 신앙</label><div class="npcs-row"><select data-field="faith">${deityOptions(npcFaith(npc))}</select><button type="button" data-new-deity>커스텀 신앙 만들기</button></div></div>
    <div class="npcs-field"><label>NPC 소속 그룹</label><input data-field="group" value="${esc(groupOf(npc.id))}"></div>
    <hr><h3>상호작용으로 카르마 변경 (선택)</h3>
    <div class="npcs-field"><label>대상 PC</label><select data-field="actorId">${opts({ "": "— 변경 안 함 —", ...Object.fromEntries(pcs.map(a => [a.id, a.name])) }, "")}</select></div>
    <div class="npcs-field"><label>카르마 변화 (긍정은 +, 부정은 -)</label><input type="number" data-field="delta" value="10"></div>
    <div class="npcs-field"><label>사유</label><input data-field="reason"></div>`, {
    onRender: root => root.querySelector("[data-new-deity]").addEventListener("click", async () => {
      const id = await createCustomDeity();
      if (id) root.querySelector('[data-field="faith"]').innerHTML = deityOptions(id);
    })
  });
  if (!data) return;
  await npc.setFlag(ID, "faith", data.faith);
  await npc.setFlag(ID, "group", data.group.trim());
  if (data.actorId && data.delta) {
    if (!getDeity(data.faith)) return warn(new Error("신앙이 없는 NPC는 카르마를 바꿀 수 없습니다."));
    await request("faith.karma", { actorId: data.actorId, deityId: data.faith, delta: data.delta, reason: data.reason }).catch(warn);
  }
}
