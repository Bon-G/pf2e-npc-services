// 대장간 연출: 모루 위에 올린 아이템에 망치질 세 번(세 번째는 느리게) → 성공(빛남) / 실패(금) / 대실패(검게 변해 산산조각)
// 특별 연출: 기적의 빛(망치질 한 번에 성공) / 난타(대성공). 망치는 가끔 이스터에그 망치로 바뀝니다.
// Foundry에 의존하지 않는 순수 DOM 코드입니다. 팝업(ForgeApp)과 시험용 페이지가 같이 씁니다.
import { FORGE_TIMING } from "../data/forge-timing.js";
import { tierInfo } from "../data/forge-tiers.js";
import { anvilSvg, hammerSvg, HAMMER_NAMES } from "./forge-art.js";

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const T = FORGE_TIMING;
export const OUTCOME_TITLE = { success: "강화 성공!", fail: "강화 실패", critfail: "대실패…", critsuccess: "대성공!!" };

const RING = [[0, 0], [50, 0], [100, 0], [100, 50], [100, 100], [50, 100], [0, 100], [0, 50]];
const CRACKS = [
  "M52 0 L47 18 L56 30 L46 48 L55 62 L48 80 L53 100",
  "M47 48 L26 56 L18 74 L6 80", "M55 62 L74 58 L84 72 L96 70", "M56 30 L72 22 L80 8", "M46 48 L30 36 L22 18"
];

// ── 자막 ── (고르는 값은 session.seed로 정해지므로 보는 사람 모두 같은 문구를 봅니다)
const jong = w => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; };
const eul = w => jong(w) ? "을" : "를";
const iga = w => jong(w) ? "이" : "가";
const SUB = {
  intro: ["{npc}{n·iga} 집게로 {item}{i·eul} 집어 모루 위에 올립니다.", "풀무질에 불씨가 되살아나고, {item}{i·iga} 모루 위에 놓입니다.", "{npc}{n·iga} 소매를 걷고 {item}{i·eul} 살핍니다. 숯불이 낮게 타오릅니다."],
  egg: ["{npc}{n·iga} 비장의 망치 〈{hammer}〉{h·eul} 꺼내 듭니다!", "상자 깊숙이 간직해 둔 〈{hammer}〉… {npc}의 눈이 반짝입니다."],
  w1: ["{npc}{n·iga} 숨을 고르며 망치를 천천히 치켜듭니다…", "망치가 느릿하게 올라갑니다. 대장간이 조용해집니다."],
  i1: ["깡! 맑은 쇳소리와 함께 불꽃이 튑니다. {item}{i·iga} 희미하게 달아오릅니다.", "땅! 첫 일격이 모루를 타고 울립니다. 표면이 붉게 물들기 시작합니다."],
  w2: ["식어 가던 불꽃이 다시 일렁입니다. 망치가 다시 올라갑니다.", "{npc}{n·iga} 손목을 풀고 {item}의 결을 가늠합니다."],
  i2: ["쾅! 더 깊은 울림. {item}{i·iga} 주황빛으로 달아오릅니다.", "카앙! 열기가 번지며 모루 위 공기가 일렁입니다."],
  w3: ["…망치가 높이, 아주 높이 멈춥니다. 대장간이 숨을 죽입니다.", "{item}{i·iga} 새빨갛게 타오릅니다. 마지막 일격이 다가옵니다…"],
  i3: ["콰앙——! 시간이 늘어진 듯한 마지막 일격! 불꽃이 사방으로 흩어집니다.", "쿠웅…! 묵직한 마지막 한 방이 {item}의 속까지 파고듭니다."],
  mir1: ["…어? {item}{i·iga} 심상치 않게 떨립니다.", "열기와는 다른 무언가가 {item} 안에서 깨어납니다."],
  mir2: ["틈새로 새어 나오는 빛… 이건 평범한 열기가 아닙니다!", "{npc}{n·iga} 망치를 든 채 굳어 버립니다. 빛이 점점 강해집니다!"],
  mir3: ["눈부신 빛이 대장간을 집어삼킵니다!!", "더는 눈을 뜰 수 없을 만큼 환한 빛…!"],
  fz1: ["{npc}의 눈빛이 변합니다. 망치를 쥔 손에 핏줄이 섭니다…", "…{npc}{n·iga} 낮게 웃습니다. 무언가에 홀린 듯합니다."],
  fz2: ["깡깡깡깡깡깡깡!!", "망치가 보이지 않을 만큼 빠릅니다!"],
  fz3: ["{item}{i·iga} 하얗게 달아올라 비명을 지릅니다!", "불꽃이 폭우처럼 쏟아집니다!! 대장간이 흔들립니다!"],
  fz4: ["그리고——마지막 일격!!!", "쾅!!! 모든 것이 한순간에 터져 나옵니다!"],
  fz2b: ["점점… 점점 빨라집니다!!", "망치가 잔상만 남깁니다! 더 빨리, 더 빨리!!"],
  bu1: ["{npc}{n·iga} 숨을 멈추고 망치를 하늘 높이 치켜듭니다…", "{item}{i·iga} 낮게 웅웅거리며 떨기 시작합니다."],
  bu2: ["…그리고 단 한 번의 일격!!", "콰아아앙——!!!"],
  bu3: ["세상이 하얗게 물듭니다…!!", "눈을 뜰 수 없을 만큼의 빛무리가 대장간을 삼킵니다!!"],
  slip1: ["미끄덩—! 망치가 빗나가 모루를 스치고 날아갑니다!", "깡— 끼이익! 망치가 옆으로 미끄러집니다!"],
  slip2: ["{npc}{n·iga} 멋쩍게 헛기침을 합니다… 의도한 건 아니었습니다.", "…망치가 바닥에 나뒹굽니다. 대장간에 정적이 흐릅니다."],
  wk1: ["…잠깐, {item}에서 팔다리가 돋아납니다?!", "{item}{i·iga} 부르르 떨더니 작은 팔과 다리가 쑥 튀어나옵니다!"],
  wk2: ["{item}{i·iga} 망치를 휙 빼앗아 듭니다. 그러더니 검지를 좌우로 흔듭니다. 쯧쯧쯧…", "“안 돼, 안 돼.” {item}{i·iga} 검지를 까딱까딱 흔듭니다."],
  wk3: ["{item}{i·iga} 폴짝 뛰어 모루에서 내려옵니다!", "탁! 모루에서 뛰어내린 {item}…!"],
  wk4: ["{item}{i·iga} 망치를 든 채 유유히 걸어 나갑니다. {npc}{n·iga} 멍하니 지켜봅니다.", "…{item}{i·iga} 뒤도 돌아보지 않고 대장간을 떠납니다."],
  r_walk: ["강화는 실패했지만, {item}{i·iga} 제 발로 걸어 나갔습니다… (곧 돌아올 겁니다.)"],
  r_success: ["…{item}{i·iga} 은은한 빛을 내뿜습니다. 강화가 깃들었습니다.", "식어 가는 쇠에서 맑은 기운이 번져 나옵니다."],
  r_fail: ["{item}의 표면에 가느다란 금이 갑니다… 강화가 깃들지 못했습니다.", "탁— 하는 소리와 함께 금이 번집니다. 아쉽게도 실패입니다."],
  r_critfail: ["{item}{i·iga} 검게 식으며 산산이 부서집니다…!", "쩌적— 부서진 조각이 어둠 속으로 흩어집니다…"],
  r_critsuccess: ["전설에 남을 대성공입니다!! {item}{i·iga} 눈부시게 빛납니다!", "대장간의 모든 불이 {item}에 깃들었습니다. 대성공!"],
  r_miracle: ["기적 같은 단 한 번의 망치질로 강화가 끝났습니다!"]
};
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const seedOf = s => {
  if (Number.isFinite(s.seed)) return s.seed;
  let h = 2166136261; for (const c of String(s.sid ?? s.targetName ?? "forge")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

export function stageHtml(s) {
  const shards = RING.map((p, i) => {
    const q = RING[(i + 1) % RING.length];
    return `<i class="shard" style="clip-path:polygon(46% 54%,${p[0]}% ${p[1]}%,${q[0]}% ${q[1]}%);background-image:url('${esc(s.targetImg)}')"></i>`;
  }).join("");
  const kind = Math.max(0, Math.min(HAMMER_NAMES.length - 1, Number(s.hammer) || 0));
  return `<div class="npcs-forge-stage" data-phase="intro" data-event="${esc(s.event ?? "")}">
    <div class="npcs-forge-cam"><div class="npcs-forge-scene">
      ${anvilSvg()}
      <div class="npcs-forge-glow"></div>
      <div class="npcs-forge-rays"></div>
      <div class="npcs-forge-ring"></div>
      <div class="npcs-forge-itemwrap">
        <svg class="npcs-forge-limbs" viewBox="0 0 156 140" aria-hidden="true">
          <g class="leg leg-l"><path d="M62 96 L58 126" /><ellipse cx="54" cy="129" rx="9" ry="4.5"/></g>
          <g class="leg leg-r"><path d="M94 96 L98 126" /><ellipse cx="102" cy="129" rx="9" ry="4.5"/></g>
          <g class="arm arm-l"><path d="M30 58 Q8 60 4 82" /><circle cx="4" cy="85" r="6"/></g>
          <g class="arm arm-r"><path d="M126 58 Q148 58 150 40" /><circle cx="150" cy="36" r="6"/><path class="finger" d="M150 31 L150 8" /></g>
        </svg>
        <img class="npcs-forge-item" src="${esc(s.targetImg)}" alt="${esc(s.targetName)}">
        <svg class="npcs-forge-cracks" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${CRACKS.map(d => `<path d="${d}"/>`).join("")}</svg>
        <div class="npcs-forge-shards">${shards}</div>
      </div>
      <div class="npcs-hammer" data-kind="${kind}">${hammerSvg(kind)}</div>
      <div class="npcs-forge-bubble"></div>
      <div class="npcs-forge-embers"></div>
      <div class="npcs-forge-sparks"></div>
    </div></div>
    <div class="npcs-forge-flash"></div>
  </div>
  <div class="npcs-forge-sub" aria-live="polite"><span></span></div>
  <div class="npcs-forge-result" hidden></div>`;
}

const heatFilter = h => `sepia(${h}) saturate(${1 + h * 5}) hue-rotate(${-18 * h}deg) brightness(${1 + h * 0.35}) drop-shadow(0 0 ${4 + h * 16}px rgba(255, ${Math.round(150 - h * 90)}, 40, ${0.25 + h * 0.65}))`;
const GOLD_FILTER = "brightness(1.35) saturate(1.1) drop-shadow(0 0 22px rgba(255,231,168,.95))";

/**
 * 연출 재생. 반환값의 cancel()로 중단할 수 있습니다.
 * session: { targetImg, targetName, npcName, outcome, event, hammer, seed, destroyed, text, odds }
 */
export function playForge(root, session, { onDone } = {}) {
  const $ = sel => root.querySelector(sel);
  const stage = $(".npcs-forge-stage"), cam = $(".npcs-forge-cam"), scene = $(".npcs-forge-scene"), wrap = $(".npcs-forge-itemwrap"), item = $(".npcs-forge-item");
  const hammer = $(".npcs-hammer"), anvil = $(".npcs-anvil"), glow = $(".npcs-forge-glow"), rays = $(".npcs-forge-rays"), ring = $(".npcs-forge-ring");
  const flash = $(".npcs-forge-flash"), sparks = $(".npcs-forge-sparks"), embers = $(".npcs-forge-embers"), sub = $(".npcs-forge-sub span");
  const cracks = $(".npcs-forge-cracks"), shards = [...root.querySelectorAll(".shard")];
  const timers = new Set(), anims = new Set(), cleanups = new Set();
  let dead = false, heat = 0, emberTimer = 0;
  const rnd = mulberry(seedOf(session));
  const pick = list => list[Math.floor(rnd() * list.length)];
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); };
  const anim = (el, frames, opts) => { const a = el.animate(frames, { fill: "forwards", ...opts }); anims.add(a); return a; };
  const item$ = session.targetName, npc$ = session.npcName ?? "대장장이", hname = HAMMER_NAMES[Number(session.hammer) || 0];
  const fill = t => t.replace(/\{item\}/g, esc(item$)).replace(/\{npc\}/g, esc(npc$)).replace(/\{hammer\}/g, esc(hname))
    .replace(/\{i·eul\}/g, eul(item$)).replace(/\{i·iga\}/g, iga(item$)).replace(/\{n·iga\}/g, iga(npc$)).replace(/\{h·eul\}/g, eul(hname));
  const say = key => {
    const text = key ? fill(Array.isArray(SUB[key]) ? pick(SUB[key]) : key) : "";
    sub.innerHTML = text;
    if (text) anim(sub, [{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 260 });
  };
  const setHeat = h => {
    heat = h;
    item.style.filter = heatFilter(h);
    glow.style.opacity = String(Math.min(1, h * 0.9));
    stage.style.setProperty("--heat", String(h));
  };
  const rest = 50; // 쉬는 자세(망치를 든 각도)
  const rot = a => `rotate(${a}deg)`;

  // 불꽃: 아이템 윗면에서 튀는 불똥
  const burst = (n, power = 1, gold = false) => {
    for (let i = 0; i < n; i++) {
      const dot = document.createElement("i");
      if (gold) dot.className = "gold";
      sparks.append(dot);
      const ang = -Math.PI * (0.04 + rnd() * 0.92), dist = (40 + rnd() * 70) * power;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
      const a = dot.animate([
        { transform: "translate(0,0) scale(1)", opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) scale(.85)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx * 1.2}px,${dy + 70 * power}px) scale(.15)`, opacity: 0 }
      ], { duration: 520 + rnd() * 520, easing: "cubic-bezier(.2,.7,.4,1)" });
      a.onfinish = () => dot.remove();
    }
  };
  // 모루 위로 피어오르는 불씨(열기에 따라 많아짐)
  const emberLoop = () => {
    if (dead) return;
    const n = heat > 0.05 ? 1 + Math.floor(heat * 2.4) : 0;
    for (let i = 0; i < n; i++) {
      const e = document.createElement("i");
      e.style.left = `${150 + rnd() * 190}px`; e.style.top = `${230 + rnd() * 50}px`;
      embers.append(e);
      const dx = (rnd() - 0.5) * 50, rise = 70 + rnd() * 110;
      const a = e.animate([{ transform: "translate(0,0)", opacity: 0 }, { opacity: 0.95, offset: 0.2 }, { transform: `translate(${dx}px,${-rise}px)`, opacity: 0 }], { duration: 1500 + rnd() * 1300, easing: "ease-out" });
      a.onfinish = () => e.remove();
    }
    emberTimer = setTimeout(emberLoop, 230);
  };
  const shake = (px, ms) => {
    const f = [{ transform: "translate(0,0)" }];
    for (let i = 0; i < 7; i++) { const k = (1 - i / 7); f.push({ transform: `translate(${((rnd() - 0.5) * 2 * px * k).toFixed(1)}px,${((rnd() - 0.5) * 2 * px * k).toFixed(1)}px)` }); }
    f.push({ transform: "translate(0,0)" });
    anim(scene, f, { duration: ms });
  };
  const impact = (h, power = 1, slow = false) => {
    setHeat(h);
    burst(Math.round((slow ? 26 : 14) * power), slow ? 1.5 : 1);
    shake(slow ? 7 : 4 * power, slow ? 520 : 300);
    anim(flash, [{ opacity: slow ? 0.8 : 0.32 * power }, { opacity: 0 }], { duration: slow ? 800 : 300 });
    anim(wrap, [{ transform: "scale(1,1)" }, { transform: `scale(${slow ? 1.1 : 1.06},${slow ? 0.86 : 0.92})`, offset: 0.25 }, { transform: "scale(.98,1.04)", offset: 0.6 }, { transform: "scale(1,1)" }], { duration: slow ? 520 : 340, easing: "ease-out" });
    anim(anvil, [{ transform: "translateY(0)" }, { transform: `translateY(${slow ? 4 : 2}px)` }, { transform: "translateY(-1.5px)" }, { transform: "translateY(1px)" }, { transform: "translateY(0)" }], { duration: slow ? 700 : 420 });
    anim(ring, [{ transform: "translateX(-50%) scale(.2,.2)", opacity: slow ? 0.9 : 0.6 }, { transform: `translateX(-50%) scale(${slow ? 2.6 : 1.7},${slow ? 2.6 : 1.7})`, opacity: 0 }], { duration: slow ? 900 : 560, easing: "ease-out" });
  };
  const blur = (px) => `blur(${px}px)`;

  // 일반 망치질 한 번(빌드업 → 정지 → 내려치기 → 반동 → 복귀)
  const strike = (i, then, opt = {}) => {
    const slow = i === 2, ms = slow ? T.slowStrike : T.strike, h = (i + 1) / 3;
    stage.dataset.phase = `strike${i + 1}`;
    say(`w${i + 1}`);
    let frames, at;
    if (!slow) {
      at = 0.6;
      frames = [
        { transform: rot(rest), filter: blur(0), offset: 0, easing: "cubic-bezier(.3,.7,.4,1)" },
        { transform: rot(62), filter: blur(0), offset: 0.36, easing: "ease-in-out" },
        { transform: rot(64), filter: blur(0), offset: 0.5, easing: "cubic-bezier(.65,0,1,.6)" },
        { transform: rot(26), filter: blur(2.4), offset: 0.57, easing: "cubic-bezier(.4,0,1,.8)" },
        { transform: rot(-3), filter: blur(0), offset: at, easing: "cubic-bezier(.2,.8,.4,1)" },
        { transform: rot(17), filter: blur(0), offset: 0.68, easing: "ease-in-out" },
        { transform: rot(rest), filter: blur(0), offset: 1 }
      ];
    } else {
      at = 0.93;
      frames = [
        { transform: rot(rest), filter: blur(0), offset: 0, easing: "cubic-bezier(.25,.6,.35,1)" },
        { transform: rot(70), filter: blur(0), offset: 0.3, easing: "linear" },
        { transform: rot(71.5), offset: 0.38, easing: "linear" }, { transform: rot(69), offset: 0.46, easing: "linear" },
        { transform: rot(71), offset: 0.54, easing: "linear" }, { transform: rot(70), filter: blur(0), offset: 0.6, easing: "cubic-bezier(.55,.05,.9,.5)" },
        { transform: rot(24), filter: blur(1.4), offset: 0.88, easing: "cubic-bezier(.3,0,1,.9)" },
        { transform: rot(-3), filter: blur(0), offset: at, easing: "cubic-bezier(.2,.8,.4,1)" },
        { transform: rot(14), offset: 0.965, easing: "ease-in-out" },
        { transform: rot(26), offset: 1 }
      ];
      // 마지막 망치질: 서서히 화면이 어두워지며 가까워집니다(슬로모션).
      anim(cam, [{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.9 }, { transform: "scale(1.02)" }], { duration: ms, easing: "ease-in-out" });
      anim(wrap, [{ transform: "translate(0,0)" }, { transform: "translate(-1px,0)", offset: 0.62 }, { transform: "translate(1.5px,0)", offset: 0.7 }, { transform: "translate(-1.5px,.5px)", offset: 0.78 }, { transform: "translate(1px,0)", offset: 0.86 }, { transform: "translate(0,0)" }], { duration: ms * 0.9 });
      glow.classList.add("throb");
    }
    anim(hammer, frames, { duration: ms, easing: "linear" });
    const slip = opt.slip ?? (session.failEgg === "slip" && i === 2);
    later(() => {
      glow.classList.remove("throb");
      if (slip) return slipOff();
      impact(h, 1, slow); say(`i${i + 1}`);
      opt.onImpact?.();
    }, ms * at);
    if (then) later(then, ms + (slip ? 1700 : 0));
  };

  // 공통: 성공/대성공/실패/대실패 결과 연출
  const reveal = outcome => {
    stage.dataset.phase = outcome;
    const result = $(".npcs-forge-result");
    const good = outcome === "success" || outcome === "critsuccess";
    const show = () => {
      result.hidden = false;
      const ti = session.kind === "action" && session.tierAfter >= 2 && !session.destroyed ? tierInfo(session.tierAfter) : null;
      if (ti?.color) { const im = $(".npcs-forge-item"); if (im) im.style.filter = `drop-shadow(0 0 8px ${ti.color}) drop-shadow(0 0 20px ${ti.color})`; }
      result.className = `npcs-forge-result ${outcome}`;
      const o = session.odds ?? {};
      const title = session.event === "miracle" ? "기적의 빛!" : OUTCOME_TITLE[outcome];
      const note = session.event === "miracle" ? "※ 확률과 상관없이 단 한 번의 망치질로 성공했습니다."
        : session.failEgg === "walk" ? "※ 아이템은 무사합니다. 제 발로 걸어 나갔다가 돌아옵니다." : session.failEgg === "slip" ? "※ 망치가 미끄러졌지만 결과에는 영향이 없습니다." : "";
      result.innerHTML = `<strong>${esc(title)}</strong><p>${esc(session.text)}</p>${note ? `<small>${esc(note)}</small><br>` : ""}<small>대성공 ${o.great ?? 0}% · 성공 ${Math.round((o.success - (o.great ?? 0)) * 10) / 10}% · 실패 ${o.fail}% · 대실패 ${o.crit}%</small>`;
      anim(result, [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 500 });
      clearTimeout(emberTimer);
      onDone?.();
    };
    if (!(outcome === "fail" && session.failEgg === "walk")) anim(hammer, [{ transform: curT(hammer) }, { transform: rot(70) }], { duration: 900, easing: "ease-out" });
    say(session.event === "miracle" ? "r_miracle" : `r_${outcome}`);
    if (good) {
      anim(item, [{ filter: heatFilter(heat) }, { filter: GOLD_FILTER }], { duration: 900 });
      glow.classList.add("gold"); glow.style.opacity = "1";
      stage.classList.add("shine");
      flash.style.background = "radial-gradient(circle at 50% 55%, rgba(255,244,214,.95), transparent 65%)";
      anim(flash, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 1100 });
      if (outcome === "critsuccess" || session.event === "miracle") { rays.classList.add("on"); burst(36, 1.6, true); later(() => burst(26, 1.3, true), 500); }
      setHeat(0.35); glow.classList.add("gold"); glow.style.opacity = "1";
      later(show, T.reveal * 0.6);
    } else if (outcome === "fail" && session.failEgg === "walk") {
      say("r_walk");
      walkAway(show);
    } else if (outcome === "fail") {
      anim(item, [{ filter: heatFilter(heat) }, { filter: "brightness(.85) saturate(.6) drop-shadow(0 0 3px rgba(0,0,0,.8))" }], { duration: 800 });
      glow.style.opacity = "0";
      cracks.classList.add("show");
      cracks.querySelectorAll("path").forEach((p, k) => {
        const len = p.getTotalLength?.() ?? 120;
        p.style.strokeDasharray = String(len);
        anim(p, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 520, delay: k * 110, easing: "ease-out" });
      });
      shake(5, 320);
      later(show, T.reveal * 0.65);
    } else {
      glow.style.opacity = "0";
      anim(item, [{ filter: heatFilter(heat) }, { filter: "brightness(0) saturate(0) drop-shadow(0 0 2px rgba(0,0,0,.9))" }], { duration: 800 });
      later(() => {
        item.style.visibility = "hidden";
        shards.forEach((sh, k) => {
          sh.classList.add("go");
          const ang = (k / shards.length) * Math.PI * 2 + 0.4, dist = 70 + (k % 3) * 28;
          anim(sh, [
            { transform: "translate(0,0) rotate(0)", opacity: 1 },
            { transform: `translate(${Math.cos(ang) * dist}px,${Math.sin(ang) * dist * 0.7 - 24}px) rotate(${(k % 2 ? 1 : -1) * (80 + k * 14)}deg)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${Math.cos(ang) * dist * 1.2}px,${Math.sin(ang) * dist * 0.7 + 120}px) rotate(${(k % 2 ? 1 : -1) * (200 + k * 20)}deg)`, opacity: 0 }
          ], { duration: 1200, easing: "cubic-bezier(.2,.6,.4,1)" });
        });
        burst(30, 1.4);
        shake(9, 460);
        anim(flash, [{ opacity: 0.55 }, { opacity: 0 }], { duration: 500 });
      }, 800);
      later(show, 800 + T.reveal * 0.7);
    }
  };

  // 기적의 빛: 첫 망치질 뒤 아이템에서 빛이 차올라 눈부시게 터집니다.
  const miracle = () => {
    stage.dataset.phase = "miracle";
    const M = T.miracle;
    say("mir1");
    anim(wrap, [{ transform: "translate(0,0)" }, ...Array.from({ length: 14 }, (_, k) => ({ transform: `translate(${(k % 2 ? 1 : -1) * (0.6 + k * 0.18)}px,${(k % 3 - 1) * 0.5}px)` })), { transform: "translate(0,0)" }], { duration: M * 0.5 });
    anim(item, [{ filter: heatFilter(heat) }, { filter: "brightness(1.5) saturate(.6) drop-shadow(0 0 18px rgba(255,255,255,.9))" }], { duration: M * 0.6, easing: "ease-in" });
    glow.classList.add("gold"); glow.style.opacity = "0.6";
    anim(hammer, [{ transform: rot(rest) }, { transform: rot(rest + 4) }], { duration: M * 0.5 });
    later(() => { say("mir2"); rays.classList.add("on"); anim(rays, [{ opacity: 0 }, { opacity: 1 }], { duration: M * 0.3 }); burst(16, 1.2, true); shake(3, M * 0.3); }, M * 0.32);
    later(() => { say("mir3"); anim(flash, [{ opacity: 0, background: "rgba(255,255,255,.9)" }, { opacity: 1, background: "rgba(255,255,255,1)" }], { duration: M * 0.22, easing: "ease-in" }); shake(8, M * 0.3); }, M * 0.62);
    later(() => {
      anim(flash, [{ opacity: 1 }, { opacity: 0 }], { duration: M * 0.2 });
      reveal("success");
    }, M);
  };

  const curT = el => getComputedStyle(el).transform;
  // 망치가 미끄러져 빗나갑니다: 아이템을 스치고 모루 밖으로 날아가 바닥에 나뒹굽니다.
  function slipOff() {
    say("slip1");
    burst(10, 0.8);
    shake(3, 260);
    anim(ring, [{ transform: "translateX(-50%) scale(.2)", opacity: 0.4 }, { transform: "translateX(-50%) scale(1.2)", opacity: 0 }], { duration: 400 });
    anim(wrap, [{ transform: "translate(0,0) rotate(0)" }, { transform: "translate(3px,0) rotate(2deg)", offset: 0.3 }, { transform: "translate(0,0) rotate(0)" }], { duration: 300 });
    anim(hammer, [
      { transform: "translate(0px,0px) rotate(-3deg)", offset: 0, easing: "ease-out" },
      { transform: "translate(70px,8px) rotate(-18deg)", offset: 0.22, easing: "ease-in" },
      { transform: "translate(120px,120px) rotate(-70deg)", offset: 0.55, easing: "ease-out" },
      { transform: "translate(140px,168px) rotate(-130deg)", offset: 0.7, easing: "ease-in" },
      { transform: "translate(150px,196px) rotate(-170deg)", offset: 0.82, easing: "ease-out" },
      { transform: "translate(158px,190px) rotate(-186deg)", offset: 0.9, easing: "ease-in" },
      { transform: "translate(160px,196px) rotate(-190deg)", offset: 1 }
    ], { duration: 1500, easing: "linear" });
    later(() => burst(8, 0.6), 1000);
    later(() => say("slip2"), 1500);
  }

  // 아이템이 팔다리를 달고 망치를 빼앗아 검지를 흔든 뒤 모루에서 뛰어내려 걸어 나갑니다.
  function walkAway(done) {
    stage.dataset.phase = "walk";
    const limbs = $(".npcs-forge-limbs"), bubble = $(".npcs-forge-bubble");
    glow.style.opacity = "0";
    anim(item, [{ filter: heatFilter(heat) }, { filter: "none" }], { duration: 900 });
    say("wk1");
    limbs.classList.add("on");
    anim(limbs, [{ opacity: 0, transform: "scale(.2)" }, { opacity: 1, transform: "scale(1.08)", offset: 0.6 }, { opacity: 1, transform: "scale(1)" }], { duration: 650, easing: "ease-out" });
    anim(wrap, [{ transform: "translate(0,0) rotate(0)" }, ...Array.from({ length: 10 }, (_, k) => ({ transform: `translate(${(k % 2 ? 1 : -1) * 2}px,0) rotate(${(k % 2 ? 1 : -1) * 3}deg)` })), { transform: "translate(0,0) rotate(0)" }], { duration: 700 });
    // 망치 빼앗기: 왼손 위치로
    const hand = (dx, dy, ang) => `translate(${dx}px,${dy}px) rotate(${ang}deg)`;
    later(() => { anim(hammer, [{ transform: curT(hammer) }, { transform: hand(-172, 112, 82) }], { duration: 650, easing: "cubic-bezier(.3,.8,.4,1)" }); }, 900);
    // 검지 흔들기
    later(() => {
      say("wk2");
      bubble.textContent = "쯧쯧쯧!"; bubble.classList.add("on");
      anim(bubble, [{ opacity: 0, transform: "translateY(8px) scale(.6)" }, { opacity: 1, transform: "translateY(0) scale(1)" }], { duration: 300 });
      const f = $(".npcs-forge-limbs .finger");
      anim(f, Array.from({ length: 9 }, (_, k) => ({ transform: `rotate(${k % 2 ? 26 : -26}deg)` })).concat([{ transform: "rotate(0deg)" }]), { duration: 1600, easing: "ease-in-out" });
      anim(wrap, [{ transform: "rotate(0)" }, { transform: "rotate(-4deg)", offset: 0.2 }, { transform: "rotate(4deg)", offset: 0.5 }, { transform: "rotate(-3deg)", offset: 0.8 }, { transform: "rotate(0)" }], { duration: 1600 });
    }, 1700);
    later(() => { bubble.classList.remove("on"); anim(bubble, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }); }, 3200);
    // 모루에서 뛰어내리기
    const legs = [...root.querySelectorAll(".npcs-forge-limbs .leg")];
    const stepLegs = (ms, n) => legs.forEach((lg, k) => anim(lg, Array.from({ length: n * 2 + 1 }, (_, j) => ({ transform: `rotate(${(j % 2 ? 1 : -1) * (k ? -1 : 1) * 24}deg)` })), { duration: ms, easing: "ease-in-out", iterations: 1 }));
    later(() => {
      say("wk3");
      anim(wrap, [
        { transform: "translate(0,0)", easing: "ease-out" }, { transform: "translate(0,-26px)", offset: 0.15, easing: "ease-in" }, { transform: "translate(0,0)", offset: 0.3, easing: "ease-out" },
        { transform: "translate(8px,-34px)", offset: 0.5, easing: "ease-in" }, { transform: "translate(70px,-50px)", offset: 0.75, easing: "ease-in" }, { transform: "translate(112px,108px)", offset: 1 }
      ], { duration: 1100 });
      anim(hammer, [{ transform: hand(-172, 112, 82) }, { transform: hand(-172, 78, 82), offset: 0.15 }, { transform: hand(-172, 112, 82), offset: 0.3 }, { transform: hand(-164, 78, 80), offset: 0.5 }, { transform: hand(-102, 62, 78), offset: 0.75 }, { transform: hand(-60, 220, 70) }], { duration: 1100 });
      stepLegs(1100, 3);
    }, 3300);
    // 걸어 나가기
    later(() => {
      say("wk4");
      const frames = [{ transform: "translate(112px,108px)" }];
      const hf = [{ transform: hand(-60, 220, 70) }];
      // 모루 앞 바닥을 따라 왼쪽으로 유유히 걸어갑니다.
      for (let k = 1; k <= 14; k++) { const x = 112 - k * 32, y = 108 + (k % 2 ? -5 : 0); frames.push({ transform: `translate(${x}px,${y}px) rotate(${k % 2 ? 2 : -2}deg)` }); hf.push({ transform: hand(x - 172, y + 112, 70) }); }
      anim(wrap, frames, { duration: 3300, easing: "linear" });
      anim(hammer, hf, { duration: 3300, easing: "linear" });
      stepLegs(3300, 8);
    }, 4400);
    later(done, T.walk + T.reveal);
  }

  // 난타: 가속이 붙으며 점점 빨라지는 망치질 → 폭발 → 대성공
  const frenzy = () => {
    stage.dataset.phase = "frenzy";
    const W = T.frenzyWind, F = T.frenzy, B = T.frenzyBoom, n = 36, q = 0.92;
    const g0 = F * (1 - q) / (1 - Math.pow(q, n));
    const starts = []; let acc = 0;
    for (let k = 0; k < n; k++) { starts.push(acc); acc += g0 * Math.pow(q, k); }
    say("fz1");
    anim(hammer, [{ transform: rot(rest) }, { transform: rot(72), offset: 0.5 }, { transform: rot(70), offset: 0.7 }, { transform: rot(72.5), offset: 0.85 }, { transform: rot(71) }], { duration: W, easing: "ease-in-out" });
    later(() => {
      say("fz2");
      const frames = [{ transform: rot(70), filter: blur(0), offset: 0 }];
      starts.forEach((t0, k) => {
        const gap = g0 * Math.pow(q, k), up = 16 + 36 * Math.pow(q, k * 1.4);
        frames.push({ transform: rot(-3), filter: blur(Math.min(3, 1 + k / 12)), offset: Math.min(0.999, (t0 + gap * 0.5) / F) }, { transform: rot(up), filter: blur(Math.min(3, 1 + k / 12)), offset: Math.min(0.9995, (t0 + gap) / F) });
      });
      frames.push({ transform: rot(60), filter: blur(0), offset: 1 });
      anim(hammer, frames, { duration: F, easing: "linear" });
      const sh = [{ transform: "translate(0,0)" }];
      for (let k = 0; k < n * 2; k++) { const amp = 2 + 8 * (k / (n * 2)); sh.push({ transform: `translate(${((rnd() - 0.5) * amp).toFixed(1)}px,${((rnd() - 0.5) * amp).toFixed(1)}px)` }); }
      sh.push({ transform: "translate(0,0)" });
      anim(scene, sh, { duration: F });
      anim(cam, [{ transform: "scale(1)" }, { transform: "scale(1.1)" }], { duration: F, easing: "ease-in" });
      starts.forEach((t0, k) => {
        const gap = g0 * Math.pow(q, k), p = k / n;
        if (gap < 40 && k % 3) return; // 너무 빠르면 효과는 몇 번 건너뜁니다.
        later(() => {
          setHeat(0.4 + p * 0.6);
          burst(3 + Math.round(p * 6), 0.9 + p * 0.6);
          anim(wrap, [{ transform: "scale(1)" }, { transform: "scale(1.05,.93)" }, { transform: "scale(1)" }], { duration: Math.max(50, gap) });
          if (k % 3 === 0) anim(ring, [{ transform: "translateX(-50%) scale(.2)", opacity: 0.5 }, { transform: "translateX(-50%) scale(1.6)", opacity: 0 }], { duration: 380 });
          if (k % 4 === 0) anim(flash, [{ opacity: 0.16 + p * 0.3 }, { opacity: 0 }], { duration: 160 });
          if (k === 8) say("fz2b");
          if (k === 18) say("fz3");
          if (k === 26) rays.classList.add("on");
        }, t0 + gap * 0.5);
      });
    }, W);
    later(() => { say("fz4"); anim(hammer, [{ transform: rot(60) }, { transform: rot(76) }, { transform: rot(-3), offset: 0.7 }, { transform: rot(30) }], { duration: B * 0.8, easing: "ease-in" }); }, W + F);
    later(() => {
      setHeat(1);
      anim(flash, [{ opacity: 1, background: "rgba(255,246,214,1)" }, { opacity: 0 }], { duration: B * 0.8 });
      shake(11, 600); burst(60, 2, true);
      reveal("critsuccess");
    }, W + F + B * 0.5);
  };

  // 빛무리: 한 번의 일격에 화면 전체가 하얗게 물듭니다.
  const lightBurst = () => {
    stage.dataset.phase = "burst";
    const L = T.burst;
    say("bu3");
    const wash = document.createElement("div");
    wash.className = "npcs-screenflash";
    wash.innerHTML = "<i></i>";
    document.body.append(wash);
    cleanups.add(() => wash.remove());
    const core = wash.firstElementChild;
    anim(core, [{ transform: "translate(-50%,-50%) scale(.05)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(6)", opacity: 1 }], { duration: L * 0.3, easing: "cubic-bezier(.2,.7,.2,1)" });
    anim(wash, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: L * 0.92, easing: "ease-in-out" });
    anim(flash, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: L * 0.9 });
    flash.style.background = "#fff";
    rays.classList.add("on"); anim(rays, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "scale(2.2)" }], { duration: L * 0.5 });
    anim(item, [{ filter: heatFilter(heat) }, { filter: "brightness(2.2) saturate(.4) drop-shadow(0 0 30px #fff)" }], { duration: L * 0.4 });
    glow.classList.add("gold"); glow.style.opacity = "1";
    shake(12, 700); burst(70, 2.2, true);
    later(() => burst(40, 1.8, true), 400);
    later(() => { wash.remove(); flash.style.background = ""; reveal("critsuccess"); }, L);
  };

  // 시작: 아이템이 모루 위로 내려앉습니다.
  setHeat(0);
  const egg = Number(session.hammer) > 0;
  say(egg ? "egg" : "intro");
  if (egg) later(() => say("intro"), T.intro * 0.55);
  anim(wrap, [{ transform: "translateY(-150px)", opacity: 0 }, { transform: "translateY(5px)", opacity: 1, offset: 0.62 }, { transform: "translateY(-3px)", offset: 0.78 }, { transform: "translateY(0)", opacity: 1 }], { duration: T.intro * 0.7, easing: "cubic-bezier(.3,.7,.4,1)" });
  later(() => ring.animate([{ transform: "translateX(-50%) scale(.2)", opacity: 0.5 }, { transform: "translateX(-50%) scale(1.8)", opacity: 0 }], { duration: 600 }), T.intro * 0.45);
  anim(hammer, [{ transform: rot(rest + 10) }, { transform: rot(rest) }], { duration: T.intro, easing: "ease-out" });
  later(() => { setHeat(0.08); emberLoop(); }, T.intro * 0.7);
  later(() => {
    if (session.event === "frenzy") frenzy();
    else if (session.event === "burst") strike(2, null, { onImpact: lightBurst });
    else if (session.event === "miracle") strike(0, miracle);
    else strike(0, () => strike(1, () => strike(2, () => reveal(session.outcome))));
  }, T.intro);

  return {
    cancel() { dead = true; cleanups.forEach(fn => { try { fn(); } catch { /* */ } }); cleanups.clear(); clearTimeout(emberTimer); timers.forEach(clearTimeout); timers.clear(); anims.forEach(a => { try { a.cancel(); } catch { /* 이미 끝남 */ } }); }
  };
}
