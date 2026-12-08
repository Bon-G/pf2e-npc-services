// 모두의 화면에 열리는 운세·해로우 미니게임
import { esc, fmtGp, request, broadcast } from "../logic/core.js";
import { canSeeResult, canPlay } from "../logic/readings.js";
import { GAMES } from "../data/defaults.js";
import { SUITS } from "../data/harrow.js";
import { NpcsApp } from "./base.js";
import { emblemSvg, symbolSvg, TEA_SYMBOLS, hashOf } from "../data/harrow-art.js";

const NEEDED = 3;
const SPREAD = 9;
const HINTS = { crystal: "수정구를 세 번 어루만지세요.", teacup: "찻잔을 세 번 돌려 차 위에 떠오르는 모양을 읽으세요.", star: "별을 차례로 눌러 별자리를 이으세요." };

// 별자리: 별 좌표(0~100)와 이름. 세션 id로 하나가 정해집니다.
export const CONSTELLATIONS = [
  { name: "방랑자의 지팡이", stars: [[14, 78], [30, 56], [46, 40], [62, 30], [82, 18], [70, 56]] },
  { name: "잠든 용", stars: [[10, 60], [26, 40], [44, 48], [60, 30], [78, 40], [90, 64], [58, 70]] },
  { name: "황금 저울", stars: [[50, 12], [50, 46], [18, 56], [82, 56], [26, 80], [74, 80]] },
  { name: "여우의 꼬리", stars: [[16, 24], [34, 44], [52, 36], [70, 52], [86, 40], [60, 78]] }
];
export const constellationFor = sid => CONSTELLATIONS[hashOf(sid) % CONSTELLATIONS.length];
export const teaSymbolFor = sid => TEA_SYMBOLS[hashOf(`tea${sid}`) % TEA_SYMBOLS.length];

function skyHtml(c, links) {
  const pts = c.stars.map(([x, y]) => `${x},${y}`);
  const lines = links.slice(1).map((n, k) => `<line x1="${c.stars[links[k]][0]}" y1="${c.stars[links[k]][1]}" x2="${c.stars[n][0]}" y2="${c.stars[n][1]}"/>`).join("");
  const dust = Array.from({ length: 36 }, (_, i) => `<i class="dot" style="left:${(i * 37 + 11) % 97}%;top:${(i * 53 + 7) % 91}%;animation-delay:${(i % 7) / 3}s"></i>`).join("");
  return `${dust}<svg class="npcs-lines" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>
    ${c.stars.map(([x, y], i) => `<button type="button" class="npcs-star ${links.includes(i) ? "lit" : ""} ${links.at(-1) === i ? "last" : ""}" data-act="star" data-index="${i}" style="left:${x}%;top:${y}%" aria-label="${i + 1}번 별"><b></b></button>`).join("")}
    <span class="npcs-meteor-slot"></span>`;
}
function stage(s, step, links) {
  if (s.game === "teacup") {
    return `<button type="button" class="npcs-cup2" data-act="touch" aria-label="찻잔 돌리기">
      <span class="saucer"></span><span class="handle"></span><span class="rim"><span class="tea"><span class="swirl"></span>${symbolSvg(teaSymbolFor(s.sid))}</span></span><span class="steam"></span></button>`;
  }
  if (s.game === "star") return `<div class="npcs-sky">${skyHtml(constellationFor(s.sid), links)}</div>`;
  return `<button type="button" class="npcs-orb" data-act="touch" aria-label="수정구 어루만지기"><span class="mist m1"></span><span class="mist m2"></span><span class="glint"></span></button><div class="npcs-orb-base"></div>`;
}

export class ReadingApp extends NpcsApp {
  static DEFAULT_OPTIONS = { position: { width: 560, height: "auto" } };
  constructor(session) {
    super({ id: `npcs-reading-${session.sid}`, classes: ["npcs-reading"], window: { title: `${session.npcName} · ${session.type === "fortune" ? `운세 (${GAMES[session.game] ?? "수정구"})` : "해로우 점술"}`, icon: "fa-solid fa-star" } });
    this.session = session;
    this.step = 0;
    this.picks = [];
    this.links = [];
    this.result = null;
    this.waiting = false;
  }
  refresh() {}

  needed() { return this.session.game === "star" ? constellationFor(this.session.sid).stars.length : NEEDED; }
  progress() { return this.session.game === "star" ? this.links.length : this.step; }
  afterRender() { this.scheduleMeteor(); }
  close(o) { clearTimeout(this._meteor); return super.close(o); }
  /** 가끔 떨어지는 별똥별 (이스터 에그: 누르면 소원 문구만 나옵니다) */
  scheduleMeteor() {
    clearTimeout(this._meteor);
    if (this.session.game !== "star" || this.result) return;
    this._meteor = setTimeout(() => {
      const slot = this.element?.querySelector(".npcs-sky");
      if (slot && !slot.querySelector(".npcs-meteor")) {
        const m = document.createElement("button");
        m.type = "button"; m.className = "npcs-meteor"; m.setAttribute("aria-label", "별똥별");
        m.style.top = `${5 + Math.random() * 25}%`;
        m.innerHTML = "<span></span>";
        m.addEventListener("click", () => { m.classList.add("wished"); this.wish(); setTimeout(() => m.remove(), 900); });
        m.addEventListener("animationend", () => m.remove());
        slot.append(m);
      }
      this.scheduleMeteor();
    }, 9000 + Math.random() * 14000);
  }
  wish() {
    const n = this.element?.querySelector(".npcs-wish");
    if (!n) return;
    n.textContent = ["소원을 빌었습니다… 이루어질지는 별만이 알겠지요.", "별똥별이 스쳐 갔습니다.", "작은 소원이 하늘 끝으로 떠났습니다."][Math.floor(Math.random() * 3)];
    n.classList.remove("show"); void n.offsetWidth; n.classList.add("show");
  }

  html() {
    const s = this.session, player = canPlay(s);
    const intro = `<p class="npcs-reading-for"><strong>${esc(s.actorName)}</strong>의 ${s.type === "fortune" ? "운세" : "카드 점"}</p>`;
    if (this.result) return `<div class="npcs-reading-body">${intro}${this.resultHtml(player)}</div>`;
    if (s.type === "harrow") {
      return `<div class="npcs-reading-body">${intro}<div class="npcs-spread">${Array.from({ length: SPREAD }, (_, i) => `<button type="button" class="npcs-back ${this.picks.includes(i) ? "picked" : ""}" data-act="pick" data-index="${i}" style="--i:${i}" ${player ? "" : "disabled"} aria-label="${i + 1}번 카드"><span>✦</span></button>`).join("")}</div>
        <p class="npcs-hint">${player ? `카드를 ${s.draw}장 고르세요. (${this.picks.length}/${s.draw})${s.price ? ` · ${fmtGp(s.price)}` : ""}` : `${esc(s.actorName)}의 주인이 카드를 고르고 있습니다.`}</p></div>`;
    }
    return `<div class="npcs-reading-body ${player ? "" : "spectator"}">${intro}<div class="npcs-stage" data-step="${this.step}" data-game="${esc(s.game)}">${stage(s, this.step, this.links)}</div>
      <div class="npcs-pips">${Array.from({ length: this.needed() }, (_, i) => `<i class="${i < this.progress() ? "on" : ""}"></i>`).join("")}</div>
      ${s.game === "star" ? `<p class="npcs-wish"></p>` : ""}<p class="npcs-hint">${player ? `${HINTS[s.game] ?? HINTS.crystal}${s.repeat ? " (오늘 확인한 운세를 다시 봅니다)" : s.price ? ` · ${fmtGp(s.price)}` : ""}` : `${esc(s.actorName)}의 주인이 점을 보고 있습니다.`}</p></div>`;
  }

  resultHtml(player) {
    const s = this.session, r = this.result;
    if (!canSeeResult(s)) return `<div class="npcs-sealed"><i class="fa-solid fa-lock"></i><p>점괘가 나왔습니다. 결과는 ${esc(s.actorName)}의 소유자만 볼 수 있습니다.</p></div>`;
    if (s.type === "fortune") return `<blockquote class="npcs-message">${esc(r.message)}</blockquote>
      ${r.effect ? `<p class="npcs-granted"><strong>${esc(r.effect.name)}</strong><br>${esc(r.effect.text)}</p>` : '<p class="npcs-hint">이번 점괘에는 따라온 효과가 없습니다.</p>'}
      ${player ? `<button type="button" data-act="change">${fmtGp(s.changePrice)}를 내고 운세 바꾸기</button>` : ""}`;
    return `<div class="npcs-drawn">${r.cards.map((c, i) => `<figure class="${c.applied ? "applied" : ""}" style="--i:${i}">${c.position ? `<small>${esc(c.position)}</small>` : ""}${c.img ? `<div class="npcs-tarot custom"><img src="${esc(c.img)}" alt=""><span class="nm">${esc(c.name)}</span></div>` : `<div class="npcs-tarot suit-${esc(c.suit)}"><span class="inner"></span><span class="suit">${esc(SUITS[c.suit] ?? "")}</span>${emblemSvg(c.name, c.suit)}<span class="nm">${esc(c.name)}</span></div>`}<figcaption><em>${esc(c.meaning)}</em><span>${esc(c.effect)}</span></figcaption></figure>`).join("")}</div><p class="npcs-granted">부여된 결과: ${esc(r.text)}</p>`;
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
  setLinks(links) {
    this.links = links;
    const sky = this.element?.querySelector(".npcs-sky");
    if (!sky) return;
    const c = constellationFor(this.session.sid);
    sky.querySelector(".npcs-lines").innerHTML = links.slice(1).map((n, k) => `<line x1="${c.stars[links[k]][0]}" y1="${c.stars[links[k]][1]}" x2="${c.stars[n][0]}" y2="${c.stars[n][1]}"/>`).join("");
    sky.querySelectorAll(".npcs-star").forEach(b => { const i = Number(b.dataset.index); b.classList.toggle("lit", links.includes(i)); b.classList.toggle("last", links.at(-1) === i); });
    this.element.querySelectorAll(".npcs-pips i").forEach((p, i) => p.classList.toggle("on", i < links.length));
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
      this.links = [];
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
      star: async el => {
        const i = Number(el.dataset.index), n = this.needed();
        if (!canPlay(this.session) || this.waiting || this.links.includes(i) || this.links.length >= n) return;
        this.setLinks([...this.links, i]);
        broadcast("reading.progress", { sid: this.session.sid, links: this.links });
        if (this.links.length >= n) await this.reveal("reading.fortune", {});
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
  "reading.progress": ({ sid, step, picks, links }) => {
    const app = open.get(sid);
    if (!app || app.result) return;
    if (links) app.setLinks(links);
    else if (picks) app.setPicks(picks);
    else if (step !== app.step) app.setStep(step);
  },
  "reading.result": ({ sid, result }) => open.get(sid)?.setResult(result)
};
