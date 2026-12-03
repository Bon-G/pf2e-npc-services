// 모두의 화면에 열리는 운세·해로우 미니게임
import { esc, fmtGp, request, broadcast } from "../logic/core.js";
import { canSeeResult, canPlay } from "../logic/readings.js";
import { GAMES } from "../data/defaults.js";
import { SUITS } from "../data/harrow.js";
import { NpcsApp } from "./base.js";

const NEEDED = 3;
const SPREAD = 9;
const HINTS = { crystal: "수정구를 세 번 어루만지세요.", teacup: "찻잔을 세 번 돌리세요.", star: "떨어지는 별똥별을 세 번 붙잡으세요." };

function stage(game) {
  if (game === "teacup") return `<button type="button" class="npcs-cup" data-act="touch" aria-label="찻잔 돌리기"><span class="steam s1"></span><span class="steam s2"></span><span class="steam s3"></span><span class="rim"><span class="tea">${Array.from({ length: 14 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</span></span><span class="body"></span><span class="handle"></span><span class="saucer"></span></button>`;
  if (game === "star") return `<div class="npcs-sky">${Array.from({ length: 30 }, (_, i) => `<i class="dot" style="left:${(i * 37) % 97}%;top:${(i * 53) % 89}%;animation-delay:${(i % 7) / 3}s"></i>`).join("")}<button type="button" class="npcs-meteor" data-act="touch" aria-label="별똥별 붙잡기"><span></span></button></div>`;
  return `<button type="button" class="npcs-orb" data-act="touch" aria-label="수정구 어루만지기"><span class="mist m1"></span><span class="mist m2"></span><span class="glint"></span></button><div class="npcs-orb-base"></div>`;
}

export class ReadingApp extends NpcsApp {
  static DEFAULT_OPTIONS = { position: { width: 560, height: "auto" } };
  constructor(session) {
    super({ id: `npcs-reading-${session.sid}`, classes: ["npcs-reading"], window: { title: `${session.npcName} · ${session.type === "fortune" ? `운세 (${GAMES[session.game] ?? "수정구"})` : "해로우 점술"}`, icon: "fa-solid fa-star" } });
    this.session = session;
    this.step = 0;
    this.picks = [];
    this.result = null;
    this.waiting = false;
  }
  refresh() {}

  html() {
    const s = this.session, player = canPlay(s);
    const intro = `<p class="npcs-reading-for"><strong>${esc(s.actorName)}</strong>의 ${s.type === "fortune" ? "운세" : "카드 점"}</p>`;
    if (this.result) return `<div class="npcs-reading-body">${intro}${this.resultHtml(player)}</div>`;
    if (s.type === "harrow") {
      return `<div class="npcs-reading-body">${intro}<div class="npcs-spread">${Array.from({ length: SPREAD }, (_, i) => `<button type="button" class="npcs-back ${this.picks.includes(i) ? "picked" : ""}" data-act="pick" data-index="${i}" style="--i:${i}" ${player ? "" : "disabled"} aria-label="${i + 1}번 카드"><span>✦</span></button>`).join("")}</div>
        <p class="npcs-hint">${player ? `카드를 ${s.draw}장 고르세요. (${this.picks.length}/${s.draw})${s.price ? ` · ${fmtGp(s.price)}` : ""}` : `${esc(s.actorName)}의 주인이 카드를 고르고 있습니다.`}</p></div>`;
    }
    return `<div class="npcs-reading-body ${player ? "" : "spectator"}">${intro}<div class="npcs-stage" data-step="${this.step}">${stage(s.game)}</div>
      <div class="npcs-pips">${Array.from({ length: NEEDED }, (_, i) => `<i class="${i < this.step ? "on" : ""}"></i>`).join("")}</div>
      <p class="npcs-hint">${player ? `${HINTS[s.game] ?? HINTS.crystal}${s.repeat ? " (오늘 확인한 운세를 다시 봅니다)" : s.price ? ` · ${fmtGp(s.price)}` : ""}` : `${esc(s.actorName)}의 주인이 점을 보고 있습니다.`}</p></div>`;
  }

  resultHtml(player) {
    const s = this.session, r = this.result;
    if (!canSeeResult(s)) return `<div class="npcs-sealed"><i class="fa-solid fa-lock"></i><p>점괘가 나왔습니다. 결과는 ${esc(s.actorName)}의 소유자만 볼 수 있습니다.</p></div>`;
    if (s.type === "fortune") return `<blockquote class="npcs-message">${esc(r.message)}</blockquote>
      ${r.effect ? `<p class="npcs-granted"><strong>${esc(r.effect.name)}</strong><br>${esc(r.effect.text)}</p>` : '<p class="npcs-hint">이번 점괘에는 따라온 효과가 없습니다.</p>'}
      ${player ? `<button type="button" data-act="change">${fmtGp(s.changePrice)}를 내고 운세 바꾸기</button>` : ""}`;
    return `<div class="npcs-drawn">${r.cards.map((c, i) => `<figure class="${c.applied ? "applied" : ""}" style="--i:${i}">${c.position ? `<small>${c.position}</small>` : ""}${c.img ? `<img src="${esc(c.img)}" alt="">` : `<div class="face suit-${esc(c.suit)}"><b>${esc(c.name)}</b></div>`}<figcaption><strong>${esc(c.name)}</strong><span>${esc(SUITS[c.suit] ?? "")}</span><em>${esc(c.meaning)}</em><span>${esc(c.effect)}</span></figcaption></figure>`).join("")}</div><p class="npcs-granted">부여된 결과: ${esc(r.text)}</p>`;
  }

  setStep(step) {
    this.step = step;
    const el = this.element?.querySelector(".npcs-stage");
    if (!el) return;
    el.dataset.step = step;
    this.element.querySelectorAll(".npcs-pips i").forEach((p, i) => p.classList.toggle("on", i < step));
    el.classList.remove("pulse");
    void el.offsetWidth;
    el.classList.add("pulse");
  }
  setPicks(picks) {
    this.picks = picks;
    this.element?.querySelectorAll(".npcs-back").forEach(b => b.classList.toggle("picked", picks.includes(Number(b.dataset.index))));
  }
  setResult(result) { this.result = result; this.render(); }

  async reveal(name, data) {
    this.waiting = true;
    try { await request(name, { sid: this.session.sid, ...data }); }
    catch (err) {
      this.step = 0;
      this.picks = [];
      if (!this.result) this.render();
      throw err;
    } finally { this.waiting = false; }
  }

  handlers() {
    return {
      touch: async () => {
        if (!canPlay(this.session) || this.waiting || this.step >= NEEDED) return;
        this.setStep(this.step + 1);
        broadcast("reading.progress", { sid: this.session.sid, step: this.step });
        if (this.step >= NEEDED) await this.reveal("reading.fortune", {});
      },
      pick: async el => {
        const i = Number(el.dataset.index);
        if (!canPlay(this.session) || this.waiting || this.picks.includes(i) || this.picks.length >= this.session.draw) return;
        this.setPicks([...this.picks, i]);
        broadcast("reading.progress", { sid: this.session.sid, picks: this.picks });
        if (this.picks.length >= this.session.draw) await this.reveal("reading.harrow", {});
      },
      change: async el => {
        if (this.waiting) return;
        el.disabled = true;
        try { await this.reveal("reading.fortune", { change: true }); } finally { el.disabled = false; }
      }
    };
  }
}

const open = new Map();
export const readingListeners = {
  "reading.open": session => {
    // 같은 캐릭터의 이전 팝업은 닫고 새로 엽니다.
    for (const [sid, app] of open) if (app.session.actorId === session.actorId && app.session.serviceId === session.serviceId) { app.close(); open.delete(sid); }
    const app = new ReadingApp(session);
    open.set(session.sid, app);
    app.render({ force: true });
  },
  "reading.progress": ({ sid, step, picks }) => {
    const app = open.get(sid);
    if (!app || app.result) return;
    if (picks) app.setPicks(picks);
    else if (step !== app.step) app.setStep(step);
  },
  "reading.result": ({ sid, result }) => open.get(sid)?.setResult(result)
};
