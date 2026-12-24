import { ID, flagsOf, servicesFor, registerSettings, initSocket, onBroadcast, clone } from "./logic/core.js";
import { registerLoanActions } from "./logic/loans.js";
import { registerRentalActions } from "./logic/rentals.js";
import { registerFaithActions } from "./logic/faith.js";
import { registerTalkActions } from "./logic/talk-actions.js";
import { registerMageActions } from "./logic/mage.js";
import { registerAdventurerActions } from "./logic/adventurer.js";
import { registerPriestActions, registerPriestHooks } from "./logic/priest.js";
import { registerMerchantActions } from "./logic/merchant.js";
import { registerDevoteeActions } from "./logic/devotee.js";
import { registerReadingActions } from "./logic/readings.js";
import { registerForgeActions, loadForge, forgeActive } from "./logic/forge.js";
import { paintTiers } from "./ui/tier-glow.js";
import { registerGuildActions } from "./logic/guild.js";
import { registerRescueHook } from "./logic/rescue.js";
import { registerInformantActions } from "./logic/informant.js";
import { registerAdminActions, advanceDay, migrateGuild } from "./logic/admin.js";

let ui_ = null;
const loadUi = async () => (ui_ ??= {
  ...(await import("./ui/base.js")), ...(await import("./ui/manager.js")),
  ...(await import("./ui/service.js")), ...(await import("./ui/popup.js")), ...(await import("./ui/config-forms.js")),
  ...(await import("./ui/dialogue.js")), ...(await import("./ui/eavesdrop.js")), ...(await import("./ui/talk-icon.js")), ...(await import("./ui/forge.js"))
});

Hooks.once("init", () => {
  registerSettings(() => { ui_?.refreshApps(); ui_?.syncAllTalkIcons(); });
  game.settings.register(ID, "tokenDir", {
    name: "임의 NPC 토큰 이미지 폴더", hint: "임의 NPC를 만들 때 토큰 이미지를 가져올 폴더입니다. 안에 서비스별 하위 폴더(대장장이, 사제, 모험가조합, 점술가, 해로우점술가, 마법사, 모험가, 희귀물품상인, 교관, 정보상)를 두면 해당 서비스 NPC에 맞는 이미지를 씁니다. 비워 두면 모듈 기본 폴더(modules/pf2e-npc-services/assets/tokens)를 씁니다. 토큰과 초상화는 파일 이름이 같은 것끼리 짝지어집니다.",
    scope: "world", config: true, type: String, default: "", filePicker: "folder"
  });
  game.settings.register(ID, "portraitDir", {
    name: "임의 NPC 초상화 이미지 폴더", hint: "임의 NPC의 초상화를 가져올 폴더입니다. 하위 폴더 구성과 이름 규칙은 토큰 폴더와 같습니다. 서비스 하위 폴더에 짝이 맞는 이미지가 없으면 상위 폴더, 그래도 없으면 다른 서비스 하위 폴더의 이미지를 씁니다. 비워 두면 modules/pf2e-npc-services/assets/portraits 입니다.",
    scope: "world", config: true, type: String, default: "", filePicker: "folder"
  });
  game.settings.register(ID, "autoRead", {
    name: "대화 지문 자동 읽기 (TTS)", hint: "NPC와 대화할 때 나오는 모든 지문을 소리 내어 읽습니다. 대화창 메뉴에서도 바꿀 수 있습니다.",
    scope: "client", config: true, type: Boolean, default: false
  });
  registerLoanActions();
  registerRentalActions();
  registerFaithActions();
  registerTalkActions();
  registerMageActions();
  registerAdventurerActions();
  registerMerchantActions();
  registerDevoteeActions();
  registerPriestActions();
  registerPriestHooks();
  registerReadingActions();
  registerForgeActions();
  registerInformantActions();
  registerGuildActions();
  registerRescueHook();
  registerAdminActions();
});

/* ---------- 말걸기 아이콘 ---------- */
// NPC 토큰의 기본 더블클릭(시트 열기)은 건드리지 않고, 토큰 위 아이콘을 더블클릭해야 대화가 시작됩니다.
Hooks.on("refreshToken", token => ui_?.syncTalkIcon(token));
Hooks.on("destroyToken", token => ui_?.removeTalkIcon(token));
Hooks.on("canvasReady", () => { ui_?.syncAllTalkIcons(); ui_?.syncAllBubbles(); });
Hooks.on("updateToken", (doc, changes) => ui_?.onTokenMoved(doc, changes));

/* 창 머리의 옵션(…) 버튼: 이 모듈이 넣은 항목이 없고 '창 분리'뿐이면 숨깁니다. */
Hooks.on("renderApplicationV2", (app, html) => {
  try { paintTiers(app, html); } catch (err) { console.warn("pf2e-npc-services", err); }
  const root = html instanceof HTMLElement ? html : app.element;
  if (!root?.classList?.contains("npcs-app") && !root?.classList?.contains("npcs-dialog")) return;
  const own = app.options?.window?.controls ?? [];
  if (own.length) return;
  root.querySelector('.window-header [data-action="toggleControls"]')?.classList.add("npcs-hidden");
});

Hooks.once("ready", async () => {
  if (game.system.id !== "pf2e") return ui.notifications.error("PF2e NPC Services는 pf2e 시스템 전용입니다.");
  if (game.user.isGM) { try { if (await migrateGuild()) console.log(`${ID} | 대출·대여 서비스를 모험가 조합으로 합쳤습니다.`); } catch (err) { console.error(`${ID} | 조합 이전 실패`, err); } }
  const u = await loadUi();
  initSocket();
  for (const [type, fn] of Object.entries({ ...u.readingListeners, ...u.forgeListeners })) onBroadcast(type, fn);
  if (forgeActive()) loadForge(); // 대장장이 서비스: Action Forge 파일을 미리 불러 둡니다.
  u.registerEavesdrop();
  game.modules.get(ID).api = { openManager: u.openManager, openServices: u.openServiceWindow, advanceDay: days => advanceDay({ days }) };
  ui.actors?.render();
  u.syncAllTalkIcons();
  u.startTacticsMarks();
});

/* ---------- 액터 탭 ---------- */
Hooks.on("renderActorDirectory", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root || root.querySelector(".npcs-directory-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "npcs-directory-button";
  button.innerHTML = '<i class="fa-solid fa-handshake"></i> 서비스';
  button.addEventListener("click", async () => (await loadUi()).openManager());
  (root.querySelector(".header-actions") ?? root.querySelector(".directory-header") ?? root).append(button);
});

const npcFromEntry = li => {
  const el = li instanceof HTMLElement ? li : li?.[0];
  const actor = game.actors.get(el?.dataset.entryId ?? el?.dataset.documentId);
  return actor?.type === "npc" ? actor : null;
};
Hooks.on("getActorContextOptions", (app, options) => {
  const entry = (label, icon, fn) => {
    const visible = li => game.user.isGM && !!npcFromEntry(li);
    const run = async li => fn(await loadUi(), npcFromEntry(li));
    const base = { icon: `<i class="fa-solid ${icon}"></i>` };
    return game.release.generation >= 14
      ? { ...base, label, visible, onClick: (event, li) => run(li) }
      : { ...base, name: label, condition: visible, callback: run };
  };
  options.push(
    entry("NPC 서비스 부여", "fa-handshake", (u, npc) => u.createServiceFlow(npc.id)),
    entry("NPC 설정 (신앙·성격·직업)", "fa-hands-praying", (u, npc) => u.faithDialog(npc))
  );
});

const sheetButton = actor => (game.user.isGM && actor?.type === "npc" ? async () => (await loadUi()).faithDialog(actor) : null);
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const click = sheetButton(sheet.actor);
  if (click) buttons.unshift({ label: "NPC 설정", class: "npcs-faith", icon: "fas fa-hands-praying", onclick: click });
});

/* ---------- 보호: 연체 페널티·저주·담보·대여품 ---------- */
const guarded = item => { const f = flagsOf(item); return item.parent?.documentName === "Actor" && (f.locked || f.collateral || f.rental); };

Hooks.on("preDeleteItem", item => {
  if (game.user.isGM || !guarded(item)) return;
  const f = flagsOf(item);
  if (f.kind !== "loan") ui.notifications.warn(f.kind === "contract" ? "계약서는 대출을 모두 갚아야 사라집니다." : f.rental ? "대여품은 서비스 창에서 반납해야 합니다." : f.collateral ? "담보로 잡힌 아이템입니다." : "저주는 해주를 받아야 사라집니다.");
  return false;
});

Hooks.on("preUpdateItem", (item, changes) => {
  if (game.user.isGM) return;
  const data = foundry.utils.expandObject(clone(changes));
  if (data.flags && ID in data.flags) return false;
  if (data.flags?.[`-=${ID}`] !== undefined) return false;
  if (!guarded(item)) return;
  if (flagsOf(item).locked) return false;
  if (data.system?.quantity !== undefined && data.system.quantity !== item.system.quantity) {
    ui.notifications.warn("담보·대여품의 수량은 바꿀 수 없습니다.");
    return false;
  }
});

// 위 검사를 우회해 지워진 잠긴 효과는 GM 쪽에서 되살립니다.
Hooks.on("deleteItem", (item, options, userId) => {
  if (game.users.activeGM?.id !== game.user.id || options?.[ID] || game.users.get(userId)?.isGM) return;
  if (!flagsOf(item).locked || !item.parent || !game.actors.get(item.parent.id)) return;
  const data = item.toObject();
  delete data._id;
  item.parent.createEmbeddedDocuments("Item", [data]);
});

/* ---------- 연체 페널티는 플레이어 화면에서 숨깁니다 ---------- */
function hideLoanEffects(root, actor) {
  if (game.user.isGM || !root || !actor) return;
  for (const item of actor.items)
    if (flagsOf(item).kind === "loan") root.querySelectorAll(`[data-item-id="${item.id}"]`).forEach(el => el.remove());
}
const elementOf = html => (html instanceof HTMLElement ? html : html?.[0]);
for (const hook of ["renderActorSheet", "renderActorSheetV2"])
  Hooks.on(hook, (app, html) => hideLoanEffects(elementOf(html), app.actor ?? app.document));
Hooks.on("renderEffectsPanel", (app, html) => {
  const actor = app.actor ?? canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character;
  hideLoanEffects(elementOf(html), actor);
});

// 시트가 열려 있을 때 소지금·아이템이 바뀌면 서비스 창도 갱신합니다.
for (const hook of ["createItem", "updateItem", "deleteItem", "updateActor"]) Hooks.on(hook, () => ui_?.refreshApps());

// 구형 시트(v1)도 같은 효과를 받도록 합니다.
for (const h of ["renderActorSheet", "renderItemSheet"]) Hooks.on(h, (app, html) => { try { paintTiers(app, html); } catch (err) { console.warn("pf2e-npc-services", err); } });
