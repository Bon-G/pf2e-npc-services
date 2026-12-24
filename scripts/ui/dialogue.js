// 서비스 NPC와의 대화창 (비주얼 노벨풍)
import { ID, esc, getConfig, getState, servicesFor, request, typeLabel, npcPresentToday } from "../logic/core.js";
import { TYPES } from "../data/defaults.js";
import { ranksOf } from "../logic/guild.js";
import { findSpeaker, lineFor, rectOf, rectGap, inRange, infoLine } from "../logic/talk.js";
import { getDeity, npcFaith } from "../logic/faith.js";
import { situationOf, impressionOf } from "../logic/impression.js";
import { seedOf, giftCandidates } from "../logic/talk-actions.js";
import {
  profileOf, limitLines, buildCasual, casualReaction, buildFaith, faithReaction, buildErrand, errandAcceptLines, errandDoneLines, buildEvent, eventReaction, giftLines, situationLine
} from "../logic/talk-text.js";
import { guildLines, TOPICS } from "../data/guild-lines.js";
import { opts, formDialog } from "./base.js";
import { sessionStart, sessionView, sessionEnd, localApps, recsOf } from "./eavesdrop.js";
import { NpcsApp } from "./base.js";
import { interact } from "./service.js";
import { faithDialog } from "./config-forms.js";

let current = null;
const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export class DialogueApp extends NpcsApp {
  static DEFAULT_OPTIONS = {
    id: "npcs-dialogue", classes: ["npcs-vn"], tag: "div",
    window: { frame: false, positioned: false, resizable: false }, position: { width: "auto", height: "auto" }
  };

  constructor(npc, { speaker = null, tokenId = null } = {}) {
    super({});
    this.npcId = npc.id;
    this.tokenId = tokenId;
    this.speaker = speaker;
    this.index = 0;
    this.phase = "typing";
    const vars = { pc: speaker?.actor?.name ?? "여행자", npc: npc.name };
    const personality = npc.getFlag(ID, "personality");
    const sit = Math.random() < 0.5 ? situationLine(situationOf(npc), `${Date.now()}`) : "";
    this.lines = [lineFor("greet", personality, vars), ...(sit ? [sit] : []), lineFor("ask", personality, vars)];
    this.choiceList = [];
    this.info = null;
    this.sid = foundry.utils.randomID();
    this.seq = 0;
    this.sessionOpen = false;
  }
  get actorId() { return this.speaker?.actor?.id ?? null; }
  profile() {
    const npc = this.npc;
    return profileOf({ personality: npc.getFlag(ID, "personality") || "polite", job: npc.getFlag(ID, "job") ?? "", deityName: getDeity(npcFaith(npc))?.name ?? "", pc: this.speaker?.actor?.name ?? "여행자" });
  }
  get seed() { return seedOf(this.actorId, this.npcId); }
  get npc() { return game.actors.get(this.npcId); }
  refresh() {}

  html() {
    const npc = this.npc;
    if (!npc) return "";
    const auto = game.settings.get(ID, "autoRead");
    return `<div class="npcs-vn-stage" data-state="${this.phase}">
      <div class="npcs-vn-portrait"><img src="${esc(npc.img)}" alt="" draggable="false" onload="const w=this.parentElement;w.style.height=Math.round(this.offsetHeight/3)+'px'"></div>
      <div class="npcs-vn-choices"></div>
      <div class="npcs-vn-name">
        <strong>${esc(npc.name)}</strong><small>${esc(infoLine(npc, this.speaker?.actor))}</small>
        <button type="button" class="npcs-vn-voice ${auto ? "on" : ""}" data-act="toggleAuto" role="switch" aria-checked="${auto}" aria-label="자동 읽기" title="자동 읽기 ${auto ? "켬" : "끔"}"><i class="fa-solid fa-bullhorn"></i></button>
      </div>
      <div class="npcs-vn-box" data-act="advance" tabindex="0" role="button" aria-label="다음 대사">
        <p class="npcs-vn-text" aria-live="polite"></p>
        <i class="fa-solid fa-diamond npcs-vn-next" aria-hidden="true"></i>
      </div>
    </div>`;
  }

  afterRender(root) {
    this.root = root;
    if (this.started) return;
    this.started = true;
    document.addEventListener("keydown", this._onKey);
    const stage = root.querySelector(".npcs-vn-stage");
    stage.addEventListener("dragover", ev => ev.preventDefault());
    stage.addEventListener("drop", ev => this.onDrop(ev));
    const npc = this.npc;
    if (this.speaker?.token && this.tokenId) {
      this.sessionOpen = true;
      localApps.set(this.sid, this);
      sessionStart({ sid: this.sid, npcId: npc.id, npcName: npc.name, npcImg: npc.img, npcTokenId: this.tokenId, speakerTokenId: this.speaker.token.id, speakerActorId: this.actorId, speakerName: this.speaker.actor?.name ?? "" });
    }
    this.say(this.lines, this.mainChoices(), false, true);
    this.loadStatus();
  }

  /* ---------- 엿듣기 ---------- */
  publish() {
    if (!this.sessionOpen) return;
    sessionView(this.sid, { seq: this.seq, lines: this.lines, index: this.index, stack: !!this.stack, choices: this.choiceList.map(c => ({ label: c.label, tag: c.tag ?? "", icon: c.icon ?? "" })) });
  }
  /** 관전자가 추천한 선택지 위에 그 캐릭터의 토큰을 띄웁니다. */
  renderRecs() {
    const buttons = [...(this.root?.querySelectorAll(".npcs-vn-choices button") ?? [])];
    for (const b of buttons) b.querySelector(".npcs-vn-rec")?.remove();
    for (const r of recsOf(this.sid).values()) {
      const b = buttons[r.index];
      if (!b) continue;
      let box = b.querySelector(".npcs-vn-rec");
      if (!box) { box = document.createElement("span"); box.className = "npcs-vn-rec"; b.prepend(box); }
      const img = document.createElement("img");
      img.src = r.img; img.alt = r.name; img.title = `${r.name}의 추천`;
      box.append(img);
    }
  }
  helpersFor(i) {
    return [...recsOf(this.sid).values()].filter(r => r.index === i && r.userId !== game.user.id).map(r => r.actorId);
  }

  /* ---------- 대사와 선택지 ---------- */
  say(lines, choices = [], stack = false, main = false) {
    this.lines = lines.filter(Boolean);
    this.index = 0;
    this.atMain = main;
    this.choiceList = choices;
    this.stack = stack;
    this.seq += 1;
    this.renderChoices();
    this.startLine();
  }
  renderChoices() {
    const box = this.root?.querySelector(".npcs-vn-choices");
    if (!box) return;
    box.classList.toggle("stack", !!this.stack);
    box.innerHTML = this.choiceList.map((c, i) => `<button type="button" data-act="choice" data-i="${i}" class="${c.cls ?? ""}">${c.icon ? `<i class="fa-solid ${c.icon}"></i> ` : ""}${c.tag ? `<span class="npcs-vn-tag">${esc(c.tag)}</span>` : ""}${esc(c.label)}</button>`).join("");
  }
  showMain(lines) {
    this.say(lines ?? [lineFor("ask", this.npc.getFlag(ID, "personality"), { pc: this.speaker?.actor?.name ?? "여행자", npc: this.npc.name })], this.mainChoices(), false, true);
  }
  mainChoices() {
    const npc = this.npc, actor = this.speaker?.actor, list = [];
    if (servicesFor(npc.id).length) list.push({ label: "서비스 요청", icon: "fa-store", run: () => this.showServices() });
    if (servicesFor(npc.id).some(s => s.type === "guild")) list.push({ label: "모험가 조합 안내", icon: "fa-shield-halved", run: () => this.guildGuide() });
    if (actor) {
      list.push({ label: "가벼운 대화", icon: "fa-comments", run: () => this.guard(() => this.chat()) });
      list.push({ label: "아이템 제공", icon: "fa-gift", run: () => this.guard(() => this.giveFlow()) });
      if (this.info?.errand) list.push({ label: "의뢰 보고", icon: "fa-scroll", run: () => this.guard(() => this.report()) });
      if (this.info?.event) list.push({ label: "색다른 화제", icon: "fa-wand-sparkles", cls: "npcs-vn-new", run: () => this.event() });
    }
    if (game.user.isGM) list.push({ label: "NPC 설정", icon: "fa-gear", cls: "npcs-vn-gm", run: () => this.handlers().npcSettings() });
    list.push({ label: "대화 종료", icon: "fa-xmark", run: () => this.close() });
    return list;
  }
  back = { label: "그만 이야기한다", icon: "fa-arrow-left", cls: "npcs-vn-gm", run: () => this.showMain() };
  async guard(fn) {
    if (this.busy) return;
    this.busy = true;
    try { await fn(); } catch (err) { ui.notifications.warn(err.message); this.showMain(); } finally { this.busy = false; }
  }
  async loadStatus() {
    if (!this.actorId) return;
    this.info = await request("talk.status", { npcId: this.npcId, actorId: this.actorId }).catch(() => null);
    if (this.atMain) { this.choiceList = this.mainChoices(); this.renderChoices(); this.publish(); }
  }
  refreshInfo() {
    setTimeout(() => {
      const small = this.root?.querySelector(".npcs-vn-name small");
      if (small) small.textContent = infoLine(this.npc, this.speaker?.actor);
    }, 400);
  }

  /* ---------- 모험가 조합 안내 ---------- */
  guildGuide() {
    const p = this.npc.getFlag(ID, "personality");
    const g = servicesFor(this.npc.id).find(s => s.type === "guild"), ranks = g ? ranksOf(g) : [];
    const topics = ["intro", "member", "potion"];
    if (ranks.some(r => r.perk === "random")) topics.push("random");
    if (ranks.some(r => r.perk === "choose")) topics.push("choose");
    for (const t of ["basic", "pro", "elite"]) if (ranks.some(r => r.rescue > 0 && r.team === t)) topics.push(t);
    const list = topics.map(t => ({ label: TOPICS[t], icon: "fa-circle-info", run: () => this.say(guildLines(t, p), [{ label: "다른 안내", icon: "fa-list", run: () => this.guildGuide() }, this.back], true) }));
    list.push({ ...this.back, label: "돌아간다" });
    this.say(["무엇이 궁금하십니까?"], list, true);
  }

  /* ---------- 서비스 요청 ---------- */
  showServices() {
    const npc = this.npc;
    const list = servicesFor(npc.id).map(s => ({ label: s.name || typeLabel(s.type), icon: TYPES[s.type]?.icon, run: () => interact(npc, this.actorId, s.id) }));
    list.push({ ...this.back, label: "돌아간다" });
    this.say([lineFor("ask", npc.getFlag(ID, "personality"), { pc: this.speaker?.actor?.name ?? "여행자", npc: npc.name })], list, true);
  }

  /* ---------- 가벼운 대화 ---------- */
  async chat() {
    const { npcId, actorId } = this, profile = this.profile(), seed = this.seed;
    const r = await request("talk.pick", { npcId, actorId });
    if (r.kind === "limit") return this.showMain(limitLines(profile, seed, { pester: r.pester, attempt: r.attempt }));
    if (r.learned) this.refreshInfo();
    const ask = (built, run) => this.say(built.lines, [...built.choices.map((c, i) => ({ label: c.label, run: () => this.guard(() => run(i)) })), this.back], true);
    if (r.kind === "casual") {
      const b = buildCasual(r.topicId, profile, seed);
      return ask(b, async i => {
        const a = await request("talk.answer", { npcId, actorId, kind: "casual", topicId: r.topicId, choice: i });
        this.showMain(casualReaction(profile, a.positive, seed, r.topicId));
      });
    }
    if (r.kind === "faith") {
      const [deityId, idx] = r.topicId.split(":");
      const b = buildFaith(deityId, Number(idx), profile, seed);
      return ask(b, async i => {
        const a = await request("talk.answer", { npcId, actorId, kind: "faith", topicId: r.topicId, choice: i });
        this.showMain(faithReaction(deityId, profile, a.positive, seed, r.topicId));
      });
    }
    const b = buildErrand(r.topicId, profile, seed);
    this.say(b.lines, [
      { label: `${b.accept} (${b.need})`, icon: "fa-scroll", run: () => this.guard(async () => {
        const a = await request("talk.errand.accept", { npcId, actorId, errandId: r.topicId });
        ui.notifications.info(`의뢰를 받았습니다: ${b.title}${a.linked ? " (퀘스트 모듈에 등록)" : ""}`);
        await this.loadStatus();
        this.showMain(errandAcceptLines(profile, seed));
      }) },
      { ...this.back, label: b.decline }
    ], true);
  }
  async report() {
    const { npcId, actorId } = this;
    const r = await request("talk.errand.report", { npcId, actorId });
    ui.notifications.info(`'${r.itemName}'을(를) 전달했습니다.`);
    await this.loadStatus();
    this.showMain(errandDoneLines(this.profile(), `${this.seed}|${r.itemName}`));
  }

  /* ---------- 아이템 제공 ---------- */
  async giveFlow() {
    const actor = this.speaker?.actor;
    const items = giftCandidates(actor);
    if (!items.length) return ui.notifications.info("건넬 수 있는 아이템이 없습니다.");
    const d = await formDialog("아이템 제공", `<div class="npcs-field"><label>건넬 아이템</label><select data-field="itemId">${opts(Object.fromEntries(items.map(i => [i.id, `${i.name}${Number(i.system?.quantity) > 1 ? ` x${i.system.quantity}` : ""}`])))}</select></div><p><small>선택한 아이템 1개를 건넵니다. 돌려받을 수 없습니다. 인벤토리에서 대화창으로 끌어다 놓아도 됩니다.</small></p>`, { ok: "건네기" });
    if (d?.itemId) await this.giveItem(d.itemId);
  }
  async giveItem(itemId) {
    const r = await request("talk.gift", { npcId: this.npcId, actorId: this.actorId, itemId });
    ui.notifications.info(`'${r.itemName}'을(를) 건넸습니다.`);
    this.showMain(giftLines(this.profile(), r.matched, `${this.seed}|${itemId}`));
  }
  async onDrop(ev) {
    ev.preventDefault();
    const actor = this.speaker?.actor;
    if (!actor) return;
    let data;
    try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
    if (data?.type !== "Item" || !data.uuid) return;
    const item = await fromUuid(data.uuid);
    if (!item || item.parent?.id !== actor.id) return ui.notifications.warn("내 캐릭터의 아이템만 건넬 수 있습니다.");
    if (!giftCandidates(actor).some(i => i.id === item.id)) return ui.notifications.warn("건넬 수 없는 아이템입니다.");
    this.guard(() => this.giveItem(item.id));
  }

  /* ---------- 색다른 화제 ---------- */
  event() {
    const { npcId, actorId } = this, profile = this.profile(), seed = this.seed;
    const b = buildEvent(this.info.event.eventId, profile, seed);
    const DEG = ["대실패", "실패", "성공", "대성공"];
    this.say(b.lines, [...b.options.map((o, i) => ({ label: o.label, tag: o.tag, run: () => this.guard(async () => {
      const helpers = o.key === "expert" ? this.helpersFor(i) : [];
      const r = await request("talk.event.answer", { npcId, actorId, choice: o.key, helpers });
      this.info.event = null;
      const lines = eventReaction(profile, r.positive, seed, b.eventId);
      for (const h of r.aid?.helpers ?? []) lines.push(`(${h.name}의 도움 굴림: ${DEG[h.degree]})`);
      if (r.degree !== null && r.degree !== undefined) lines.push(`(${b.skillName} 판정: ${DEG[r.degree]}${r.aid?.bonus ? `, 도움 ${r.aid.bonus > 0 ? "+" : ""}${r.aid.bonus}` : ""})`);
      if (r.rewards.length) lines.push(`(보상: ${r.rewards.join(", ")})`);
      this.showMain(lines);
    }) })), { ...this.back, label: "나중에 이야기하자" }], true);
  }

  _onKey = ev => {
    if (ev.target?.matches?.("input,textarea,select,[contenteditable]")) return;
    if (ev.key === "Escape") { ev.preventDefault(); this.close(); return; }
    if ((ev.key === " " || ev.key === "Enter") && (ev.target === document.body || this.root?.contains(ev.target))) {
      ev.preventDefault();
      this.advance();
    }
  };

  setState(state) {
    this.phase = state;
    const stage = this.root?.querySelector(".npcs-vn-stage");
    if (stage) stage.dataset.state = state;
  }

  startLine() {
    const el = this.root?.querySelector(".npcs-vn-text");
    if (!el) return;
    clearInterval(this.timer);
    this.full = this.lines[this.index];
    this.chars = [...this.full];
    this.pos = 0;
    el.textContent = "";
    this.setState("typing");
    this.publish();
    if (game.settings.get(ID, "autoRead")) this.speak(this.full);
    if (reduced()) return this.finishLine();
    this.timer = setInterval(() => {
      this.pos += 1;
      el.textContent = this.chars.slice(0, this.pos).join("");
      if (this.pos >= this.chars.length) this.finishLine();
    }, 32);
  }

  finishLine() {
    clearInterval(this.timer);
    const el = this.root?.querySelector(".npcs-vn-text");
    if (el) el.textContent = this.full;
    this.setState(this.index < this.lines.length - 1 ? "more" : "done");
  }

  advance() {
    if (this.phase === "typing") return this.finishLine();
    if (this.phase === "more") { this.index += 1; this.startLine(); }
  }

  speak(text) {
    if (!("speechSynthesis" in globalThis)) return ui.notifications.info("이 브라우저는 음성 읽기를 지원하지 않습니다.");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/…+/g, ", "));
    u.lang = game.i18n?.lang === "ko" || !game.i18n?.lang ? "ko-KR" : game.i18n.lang;
    speechSynthesis.speak(u);
  }

  /** 대화 도중 멀어지면 끝냅니다. */
  checkRange() {
    const cfg = getConfig();
    if (game.user.isGM && cfg.gmIgnoreRange) return;
    const a = this.speaker?.token, b = canvas.tokens.get(this.tokenId);
    if (!a || !b) return;
    if (!inRange(rectGap(rectOf(a), rectOf(b)), cfg.talkRange)) {
      ui.notifications.info(`${this.npc?.name ?? "NPC"}에게서 멀어져 대화가 끝났습니다.`);
      this.close();
    }
  }

  stop() {
    clearInterval(this.timer);
    document.removeEventListener("keydown", this._onKey);
    globalThis.speechSynthesis?.cancel();
    if (current === this) current = null;
  }
  async close(options) {
    if (this.sessionOpen) { this.sessionOpen = false; sessionEnd(this.sid); }
    localApps.delete(this.sid);
    this.stop();
    return super.close(options);
  }

  handlers() {
    return {
      advance: () => this.advance(),
      toggleAuto: async el => {
        const on = !game.settings.get(ID, "autoRead");
        await game.settings.set(ID, "autoRead", on);
        el.classList.toggle("on", on);
        el.setAttribute("aria-checked", String(on));
        el.title = `자동 읽기 ${on ? "켬" : "끔"}`;
        if (on) this.speak(this.full); else globalThis.speechSynthesis?.cancel();
      },
      choice: el => this.choiceList[Number(el.dataset.i)]?.run(),
      npcSettings: async () => {
        await faithDialog(this.npc);
        const small = this.root.querySelector(".npcs-vn-name small");
        if (small) small.textContent = infoLine(this.npc, this.speaker?.actor);
      },
      close: () => this.close()
    };
  }
}

export function openDialogue(npc, options) {
  current?.close();
  current = new DialogueApp(npc, options);
  current.render({ force: true });
  return current;
}

/** 말걸기 아이콘을 눌렀을 때 */
export function talkTo(token) {
  const npc = game.actors.get(token.document.actorId);
  if (!npc) return;
  if (!game.user.isGM && !npcPresentToday(npc)) return ui.notifications.info(`${npc.name}은(는) 오늘 자리에 없습니다.`);
  const speaker = findSpeaker(token);
  if (!speaker.ok) return ui.notifications.warn(speaker.message);
  return openDialogue(npc, { speaker, tokenId: token.id });
}

export function onTokenMoved(doc, changes) {
  if (!current || !("x" in changes || "y" in changes)) return;
  if (doc.id === current.tokenId || doc.id === current.speaker?.token?.id) current.checkRange();
}
