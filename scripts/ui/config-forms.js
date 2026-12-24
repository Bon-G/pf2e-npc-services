// 서비스 생성·편집, 신앙 대화창
import { pickNpcImages, usedImages } from "../logic/npc-images.js";
import { ID, esc, clone, WEEKDAYS, npcDays, getContent, getServices, request, typeLabel, physicalItems } from "../logic/core.js";
import { TYPES, SERVICE_FIELDS, availableTypes } from "../data/defaults.js";
import { npcFaith, getDeity } from "../logic/faith.js";
import { newService } from "../logic/admin.js";
import { groupOf } from "../logic/loans.js";
import { opts, formFields, readForm, checkedValues, formDialog, warn, bindSceneDrop } from "./base.js";
import { createCustomDeity } from "./content.js";
import { SITUATIONS } from "../logic/impression.js";
import { PERSONALITIES } from "../logic/talk.js";
import { pickName } from "../data/names.js";

/** 등장 요일 체크박스(NPC 단위) */
const weekdayField = npc => `<div class="npcs-field"><label>등장 요일</label><div class="npcs-row npcs-days">${WEEKDAYS.map((n, i) => `<label class="npcs-check"><input type="checkbox" data-group="days" value="${i}" ${npcDays(npc).includes(i) ? "checked" : ""}> ${n}</label>`).join("")}</div><small>체크한 요일에만 말걸기 마커가 보이고 대화할 수 있습니다. (GM은 항상 보임) 기본은 전부 체크입니다.</small></div>`;
const saveDays = (npc, days) => npc.setFlag(ID, "days", days.map(Number));
const npcs = () => game.actors.filter(a => a.type === "npc").sort((a, b) => a.name.localeCompare(b.name, "ko"));
export const deityOptions = selected => opts({ "": "— 없음 —", ...Object.fromEntries(getContent().deities.map(d => [d.id, d.custom ? `${d.name} (커스텀)` : d.name])) }, selected);

const actorPicker = selected => `<div class="npcs-field"><label>NPC 검색</label><input type="search" data-actor-search placeholder="이름 입력"></div>
  <div class="npcs-field"><label>서비스를 부여할 액터</label><select data-field="npcId" size="7">${opts(Object.fromEntries(npcs().map(a => [a.id, a.name])), selected)}</select></div>`;
const bindSearch = root => root.querySelector("[data-actor-search]")?.addEventListener("input", ev => {
  const q = ev.target.value.trim().toLowerCase();
  for (const o of root.querySelector('[data-field="npcId"]').options) o.hidden = !!q && !o.textContent.toLowerCase().includes(q);
});

/** 서비스 종류별로 자동 생성 NPC에게 붙이는 직업 */
const AUTO_JOB = { loan: "모험가 조합", rental: "모험가 조합", blessing: "사제", fortune: "점술가", harrow: "해로우 점술가", mage: "마법사", adventurer: "모험가", merchant: "희귀 물품 상인", devotee: "교관", smith: "대장장이", informant: "정보상", guild: "모험가 조합" };

const dropPicker = selected => {
  const a = game.actors.get(selected);
  return `<div class="npcs-field"><label>서비스를 부여할 액터</label>
    <div class="npcs-drop" data-npc-drop tabindex="0" role="group" aria-label="액터를 여기로 끌어다 놓기"><span data-npc-label>${a ? `<img src="${esc(a.img)}" alt=""> <strong>${esc(a.name)}</strong>` : "액터 목록에서 NPC를 여기로 끌어다 놓으세요"}</span></div>
    <input type="hidden" data-field="npcId" value="${esc(a?.id ?? "")}">
    <div class="npcs-row"><button type="button" data-npc-clear ${a ? "" : "hidden"}>선택 해제</button></div>
    <small>아무것도 고르지 않으면 서비스 설정을 마칠 때 패스파인더풍 이름의 새 NPC를 만들어 드립니다.</small></div>`;
};
const bindDrop = root => {
  const zone = root.querySelector("[data-npc-drop]"), field = root.querySelector('[data-field="npcId"]'), label = root.querySelector("[data-npc-label]"), clear = root.querySelector("[data-npc-clear]");
  const show = actor => {
    field.value = actor?.id ?? "";
    label.innerHTML = actor ? `<img src="${esc(actor.img)}" alt=""> <strong>${esc(actor.name)}</strong>` : "액터 목록에서 NPC를 여기로 끌어다 놓으세요";
    clear.hidden = !actor;
  };
  zone.addEventListener("dragover", ev => { ev.preventDefault(); zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", async ev => {
    ev.preventDefault(); zone.classList.remove("over");
    let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
    const doc = data?.type === "Actor" && data.uuid ? await fromUuid(data.uuid) : null;
    if (!doc) return warn(new Error("액터를 끌어다 놓아 주세요."));
    if (doc.pack || doc.parent) return warn(new Error("월드 액터 목록에 있는 액터만 사용할 수 있습니다. 컴펜디엄의 액터는 먼저 월드로 가져오세요."));
    if (doc.type !== "npc") return warn(new Error("NPC 액터만 서비스를 제공할 수 있습니다."));
    show(doc);
  });
  clear.addEventListener("click", () => show(null));
};

/** 서비스 종류에 맞는 새 NPC를 만듭니다. 이름은 사전에서 겹치지 않게 고릅니다. */
export async function createAutoNpc(type) {
  const flags = { job: AUTO_JOB[type] ?? "", personality: Object.keys(PERSONALITIES)[Math.floor(Math.random() * Object.keys(PERSONALITIES).length)] };
  if (type === "blessing") { const d = getContent().deities; flags.faith = d[Math.floor(Math.random() * d.length)]?.id; }
  const im = await pickNpcImages(type, Math.random, usedImages());
  const data = { name: pickName(game.actors.map(a => a.name)), type: "npc", img: im.portrait ?? im.token ?? "icons/svg/mystery-man.svg", flags: { [ID]: flags } };
  if (im.token) data.prototypeToken = { texture: { src: im.token } };
  return Actor.create(data);
}

export async function createServiceFlow(presetNpcId = "") {
  const templates = getContent().templates;
  const first = Object.keys(availableTypes())[0];
  const templateOptions = type => opts(Object.fromEntries(templates.filter(t => t.type === type).map(t => [t.id, t.name])));
  const picked = await formDialog("서비스 만들기", `${dropPicker(presetNpcId)}
    <div class="npcs-field"><label>서비스 종류</label><select data-field="type">${opts(Object.fromEntries(Object.entries(availableTypes()).map(([k, v]) => [k, v.label])), first)}</select></div>
    <div class="npcs-field"><label>템플릿</label><select data-field="templateId">${templateOptions(first)}</select></div>`, {
    ok: "다음",
    onRender: root => {
      bindDrop(root);
      root.querySelector('[data-field="type"]').addEventListener("change", ev => { root.querySelector('[data-field="templateId"]').innerHTML = templateOptions(ev.target.value); });
    }
  });
  if (!picked) return;
  let npcId = picked.npcId, created = null;
  if (!npcId) {
    created = await createAutoNpc(picked.type);
    npcId = created.id;
  }
  const saved = await editService(newService(npcId, picked.templateId, picked.type), { isNew: true });
  // 설정을 마치지 않고 닫았다면 방금 만든 NPC는 지웁니다.
  if (created && !saved) await created.delete();
  else if (created) ui.notifications.info(`새 NPC '${created.name}'을(를) 만들어 서비스를 부여했습니다.`);
}

export async function editService(service, { isNew = false } = {}) {
  const npc = game.actors.get(service.npcId);
  if (!npc) { warn(new Error("서비스를 제공하는 액터가 없습니다. 삭제하거나 다른 NPC에게 복사하세요.")); return false; }
  const type = service.type;
  const itemsKey = type === "guild" ? "rental_items" : "items";
  const rentalList = () => {
    const items = physicalItems(npc);
    if (!items.length) return `<p class="npcs-empty">${esc(npc.name)}의 소지품이 없습니다. NPC 시트에 아이템을 넣은 뒤 다시 편집하세요.</p>`;
    return `<div class="npcs-checklist">${items.map(i => `<label><input type="checkbox" data-group="items" value="${esc(i.id)}" ${service.config[itemsKey]?.includes(i.id) ? "checked" : ""}> ${esc(i.name)} <small>Lv ${esc(i.system.level?.value ?? 0)} · ${esc(i.system.traits?.rarity ?? "common")} · ${esc(i.system.quantity ?? 1)}개</small></label>`).join("")}</div>`;
  };
  const html = `<p><strong>${esc(npc.name)}</strong> · ${esc(typeLabel(type))}</p>
    <div class="npcs-field"><label>서비스 이름</label><input data-meta="name" value="${esc(service.name)}"></div>
    <div class="npcs-field npcs-check"><label><input type="checkbox" data-meta="enabled" ${service.enabled !== false ? "checked" : ""}> 서비스 사용</label></div>
    <div class="npcs-field"><label>NPC의 신앙</label><div class="npcs-row"><select data-meta="faith">${deityOptions(npcFaith(npc))}</select>
      <button type="button" data-new-deity>커스텀 신앙 만들기</button></div><small>NPC 단위 설정입니다. 어떤 NPC에게든 부여할 수 있습니다.</small></div>
    <div class="npcs-field"><label>NPC 소속 그룹</label><input data-meta="group" value="${esc(groupOf(npc.id))}"><small>같은 그룹 이름을 쓰는 NPC끼리 신용을 공유합니다.</small></div>
    ${weekdayField(npc)}
    <hr><div data-config>${formFields(SERVICE_FIELDS[type], service.config)}</div>
    ${type === "rental" || type === "guild" ? `<h3>대여해 줄 아이템</h3>${rentalList()}` : ""}`;
  const data = await formDialog(isNew ? "새 서비스 설정" : "서비스 수정", html, {
    width: 620,
    onRender: root => {
      bindSceneDrop(root);
      root.querySelector("[data-new-deity]").addEventListener("click", async () => {
        const id = await createCustomDeity();
        if (id) root.querySelector('[data-meta="faith"]').innerHTML = deityOptions(id);
      });
    },
    collect: root => {
      const meta = {};
      for (const el of root.querySelectorAll("[data-meta]")) meta[el.dataset.meta] = el.type === "checkbox" ? el.checked : el.value;
      const config = readForm(root.querySelector("[data-config]"));
      if (type === "rental" || type === "guild") config[itemsKey] = checkedValues(root, "items");
      meta.days = checkedValues(root, "days");
      return { meta, config };
    }
  });
  if (!data) return false;
  const { faith, group, name, enabled } = data.meta;
  try {
    await saveDays(npc, data.meta.days);
    await request("admin.saveService", { service: { ...clone(service), name: name.trim() || typeLabel(type), enabled, config: { ...service.config, ...data.config } }, faith, group });
    return true;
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

/** 신앙 부여 (GM) */
export async function faithDialog(npc) {
  const pcs = game.actors.filter(a => a.type === "character");
  const data = await formDialog(`${npc.name} · NPC 설정`, `
    <div class="npcs-field"><label>NPC의 신앙</label><div class="npcs-row"><select data-field="faith">${deityOptions(npcFaith(npc))}</select><button type="button" data-new-deity>커스텀 신앙 만들기</button></div></div>
    <div class="npcs-field"><label>NPC 소속 그룹</label><input data-field="group" value="${esc(groupOf(npc.id))}"></div>
    <div class="npcs-field"><label>상황 (외부적 요인: 호재는 가격 인하, 흉재는 인상)</label><select data-field="situation">${opts({ "": "— 모듈 설정을 따름 —", ...SITUATIONS }, npc.getFlag(ID, "situation") ?? "")}</select></div>
    <div class="npcs-field"><label>성격 (대화 말투)</label><select data-field="personality">${opts({ "": "— 미설정 —", ...PERSONALITIES }, npc.getFlag(ID, "personality") ?? "")}</select></div>
    <div class="npcs-field"><label>직업</label><input data-field="job" list="npcs-jobs" value="${esc(npc.getFlag(ID, "job") ?? "")}" placeholder="예: 마법사"><datalist id="npcs-jobs">${["상인", "마법사", "모험가", "사제", "대장장이", "여관주인", "경비병", "학자", "약초상", "음유시인", "점술사"].map(j => `<option value="${j}">`).join("")}</datalist></div>
    ${weekdayField(npc)}
    <hr><h3>상호작용으로 신앙도 변경 (선택)</h3>
    <div class="npcs-field"><label>대상 PC</label><select data-field="actorId">${opts({ "": "— 변경 안 함 —", ...Object.fromEntries(pcs.map(a => [a.id, a.name])) }, "")}</select></div>
    <div class="npcs-field"><label>신앙도 변화 (긍정은 +, 부정은 -)</label><input type="number" data-field="delta" value="10"></div>
    <div class="npcs-field"><label>사유</label><input data-field="reason"></div>`, {
    onRender: root => root.querySelector("[data-new-deity]").addEventListener("click", async () => {
      const id = await createCustomDeity();
      if (id) root.querySelector('[data-field="faith"]').innerHTML = deityOptions(id);
    }),
    collect: root => ({ ...readForm(root), days: checkedValues(root, "days") })
  });
  if (!data) return;
  await saveDays(npc, data.days);
  await npc.setFlag(ID, "faith", data.faith);
  await npc.setFlag(ID, "group", data.group.trim());
  await npc.setFlag(ID, "personality", data.personality);
  await npc.setFlag(ID, "situation", data.situation);
  await npc.setFlag(ID, "job", data.job.trim());
  if (data.actorId && data.delta) {
    if (!getDeity(data.faith)) return warn(new Error("신앙이 없는 NPC는 신앙도를 바꿀 수 없습니다."));
    await request("faith.devotion", { actorId: data.actorId, deityId: data.faith, delta: data.delta, reason: data.reason }).catch(warn);
  }
}
