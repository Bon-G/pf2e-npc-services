// 대장장이 강화 팝업: 대장간 연출을 접속한 쪽에 띄웁니다. 강화하는 PC의 소유자·GM·그 NPC의 대화를 엿듣는 사람이 함께 봅니다.
import { esc } from "../logic/core.js";
import { NpcsApp } from "./base.js";
import { stageHtml, playForge } from "./forge-stage.js";
import { isSpectating } from "./eavesdrop.js";

const open = new Map();

export class ForgeApp extends NpcsApp {
  static DEFAULT_OPTIONS = { position: { width: 520, height: "auto" } };
  constructor(session) {
    super({ id: `npcs-forge-${session.sid}`, classes: ["npcs-reading", "npcs-forge"], window: { title: `${session.npcName} · 대장간`, icon: "fa-solid fa-hammer" } });
    this.session = session;
    this.ctl = null;
  }
  refresh() {}
  html() {
    const s = this.session;
    return `<div class="npcs-reading-body"><p class="npcs-reading-for"><strong>${esc(s.actorName)}</strong>의 강화 의뢰 · <small>${esc(s.kindLabel ?? "강화")}: ${esc(s.targetName)}${s.materialName ? ` ← ${esc(s.materialName)}의 '${esc(s.actionName)}'` : ""}${s.catalystName ? ` · 촉매 ${esc(s.catalystName)}` : ""}</small></p>${stageHtml(s)}</div>`;
  }
  afterRender(content) { if (!this.ctl) this.ctl = playForge(content, this.session); }
  async close(options) {
    this.ctl?.cancel();
    open.delete(this.session.sid);
    return super.close(options);
  }
}

/** 이 사용자가 연출을 봐야 하는가 */
export const watchesForge = session => game.user.isGM || session.owners.includes(game.user.id) || isSpectating(session.npcId);

export const forgeListeners = {
  "forge.open": session => {
    if (!watchesForge(session)) return;
    const app = new ForgeApp(session);
    open.set(session.sid, app);
    app.render({ force: true });
  }
};
