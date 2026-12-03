import { ID, flagsOf, servicesFor, registerSettings, initSocket, onBroadcast, clone } from "./logic/core.js";
import { registerLoanActions } from "./logic/loans.js";
import { registerRentalActions } from "./logic/rentals.js";
import { registerFaithActions } from "./logic/faith.js";
import { registerReadingActions } from "./logic/readings.js";
import { registerAdminActions, advanceDay } from "./logic/admin.js";

let ui_ = null;
const loadUi = async () => (ui_ ??= {
  ...(await import("./ui/base.js")), ...(await import("./ui/manager.js")),
  ...(await import("./ui/service.js")), ...(await import("./ui/popup.js")), ...(await import("./ui/config-forms.js"))
});

Hooks.once("init", () => {
  registerSettings(() => { ui_?.refreshApps(); });
  registerLoanActions();
  registerRentalActions();
  registerFaithActions();
  registerReadingActions();
  registerAdminActions();
});

/* ---------- NPC 더블클릭 ---------- */
const serviceNpcId = token => {
  const id = token?.document?.actorId;
  return id && game.actors.get(id)?.type === "npc" && servicesFor(id).length ? id : null;
};

function patchTokens() {
  const proto = CONFIG.Token.objectClass.prototype;
  const canView = proto._canView, doubleClick = proto._onClickLeft2;
  // 권한이 없는 플레이어도 서비스 NPC는 더블클릭할 수 있어야 합니다.
  proto._canView = function (user, event) {
    return serviceNpcId(this) ? true : canView.call(this, user, event);
  };
  proto._onClickLeft2 = function (event) {
    const npcId = serviceNpcId(this);
    if (!npcId) return doubleClick.call(this, event);
    const wantsSheet = game.user.isGM && game.settings.get(ID, "config")?.gmSheetShift !== false && event?.shiftKey;
    if (wantsSheet) return doubleClick.call(this, event);
    loadUi().then(u => u.interact(game.actors.get(npcId))).catch(err => ui.notifications.warn(err.message));
  };
}
Hooks.once("setup", patchTokens);

Hooks.once("ready", async () => {
  if (game.system.id !== "pf2e") return ui.notifications.error("PF2e NPC Services는 pf2e 시스템 전용입니다.");
  const u = await loadUi();
  initSocket();
  for (const [type, fn] of Object.entries(u.readingListeners)) onBroadcast(type, fn);
  game.modules.get(ID).api = { openManager: u.openManager, openServices: u.openServiceWindow, advanceDay: days => advanceDay({ days }) };
  ui.actors?.render();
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
    entry("신앙·카르마", "fa-hands-praying", (u, npc) => u.faithDialog(npc))
  );
});

const sheetButton = actor => (game.user.isGM && actor?.type === "npc" ? async () => (await loadUi()).faithDialog(actor) : null);
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const click = sheetButton(sheet.actor);
  if (click) buttons.unshift({ label: "신앙", class: "npcs-faith", icon: "fas fa-hands-praying", onclick: click });
});

/* ---------- 보호: 연체 페널티·저주·담보·대여품 ---------- */
const guarded = item => { const f = flagsOf(item); return item.parent?.documentName === "Actor" && (f.locked || f.collateral || f.rental); };

Hooks.on("preDeleteItem", item => {
  if (game.user.isGM || !guarded(item)) return;
  const f = flagsOf(item);
  if (f.kind !== "loan") ui.notifications.warn(f.rental ? "대여품은 서비스 창에서 반납해야 합니다." : f.collateral ? "담보로 잡힌 아이템입니다." : "저주는 해주를 받아야 사라집니다.");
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
