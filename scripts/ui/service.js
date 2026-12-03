// NPC를 더블클릭하면 열리는 서비스 창
import { esc, num, fmtGp, toCp, walletCp, getState, getConfig, request, servicesFor, typeLabel, flagsOf, quantityOf, priceCp, physicalItems } from "../logic/core.js";
import { TYPES, LOAN_KINDS } from "../data/defaults.js";
import { UNSETTLED, STATUS, creditOf, groupOf, loanLimit, collateralCandidates } from "../logic/loans.js";
import { rentalOffers, rentalLimit, RARITY_KO } from "../logic/rentals.js";
import { npcFaith, pcFaith, getDeity, karmaOf, upgradeChances, blessingChoices, paidPrices, offeringCandidates, offeringResult, freeKey, extendCost, curseCandidates, isCurse, uncurseTerms, offersUncurse } from "../logic/faith.js";
import { fortuneKey, harrowKey } from "../logic/readings.js";
import { moduleEffects } from "../logic/grant.js";
import { NpcsApp, opts, formDialog, confirmDialog } from "./base.js";
import { editService, createServiceFlow, faithDialog } from "./config-forms.js";

const READING = ["fortune", "harrow"];

/** 이 사용자가 서비스에 데려갈 수 있는 캐릭터 */
export function usablePCs(user = game.user) {
  const pcs = game.actors.filter(a => a.type === "character" && (user.isGM || a.testUserPermission(user, "OWNER")));
  return pcs.sort((a, b) => Number(b.hasPlayerOwner) - Number(a.hasPlayerOwner) || a.name.localeCompare(b.name, "ko"));
}
export function preferredPC() {
  const pcs = usablePCs();
  const controlled = canvas?.tokens?.controlled?.map(t => t.actor).find(a => a && pcs.some(p => p.id === a.id));
  return (controlled && pcs.find(p => p.id === controlled.id)) ?? pcs.find(p => p.id === game.user.character?.id) ?? null;
}

export async function startReading(service) {
  const pcs = usablePCs();
  if (!pcs.length) return ui.notifications.warn("이용할 수 있는 플레이어 캐릭터가 없습니다.");
  let actor = preferredPC() ?? (pcs.length === 1 ? pcs[0] : null);
  if (!actor) {
    const d = await formDialog(typeLabel(service.type), `<div class="npcs-field"><label>누구의 점을 볼까요?</label><select data-field="actorId">${opts(Object.fromEntries(pcs.map(a => [a.id, a.name])), pcs[0].id)}</select></div>`, { ok: "시작", width: 360 });
    actor = pcs.find(a => a.id === d?.actorId);
  }
  if (actor) await request("reading.open", { serviceId: service.id, actorId: actor.id });
}

export class ServiceApp extends NpcsApp {
  static DEFAULT_OPTIONS = { position: { width: 640, height: 660 } };
  constructor(npc) {
    super({ id: `npcs-service-${npc.id}`, window: { title: `${npc.name} · 서비스`, icon: "fa-solid fa-store" } });
    this.npcId = npc.id;
    this.actorId = preferredPC()?.id ?? usablePCs()[0]?.id ?? "";
    this.tab = null;
    this.deityId = "";
  }
  get npc() { return game.actors.get(this.npcId); }
  get pc() { return usablePCs().find(a => a.id === this.actorId) ?? null; }

  html() {
    const npc = this.npc;
    if (!npc) return "<p>NPC가 삭제되었습니다.</p>";
    const services = servicesFor(npc.id);
    const service = services.find(s => s.id === this.tab) ?? services[0];
    this.tab = service?.id ?? null;
    const pc = this.pc;
    const faith = getDeity(npcFaith(npc));
    const head = `<header class="npcs-head npcs-npc"><img src="${esc(npc.img)}" alt="">
      <div><strong>${esc(npc.name)}</strong><br><small>${faith ? `신앙: ${esc(faith.name)}` : "신앙 없음"}${groupOf(npc.id) ? ` · ${esc(groupOf(npc.id))}` : ""}</small></div>
      <div class="npcs-who"><select data-change="pc" aria-label="이용할 캐릭터">${opts(Object.fromEntries(usablePCs().map(a => [a.id, a.name])), pc?.id)}</select><small>${pc ? `소지금 ${fmtGp(walletCp(pc))}` : "캐릭터 없음"}</small></div></header>`;
    const gm = game.user.isGM ? `<div class="npcs-bar npcs-gm"><span>GM</span><button type="button" data-act="sheet">시트 열기</button><button type="button" data-act="addService">서비스 추가</button>${service ? '<button type="button" data-act="editService">이 서비스 수정</button>' : ""}<button type="button" data-act="faith">신앙·카르마</button></div>
      ${faith && pc ? `<div class="npcs-bar npcs-gm"><span>${esc(pc.name)}와의 상호작용</span>${[50, 10, -10, -50].map(v => `<button type="button" data-act="karma" data-delta="${v}">${v > 0 ? "긍정 +" : "부정 "}${v}</button>`).join("")}</div>` : ""}` : "";
    const tabs = `<nav class="npcs-tabs">${services.map(s => `<button type="button" data-act="tab" data-id="${esc(s.id)}" class="${s.id === this.tab ? "active" : ""}"><i class="fa-solid ${TYPES[s.type].icon}"></i> ${esc(s.name)}</button>`).join("")}</nav>`;
    let body;
    if (!service) body = '<p class="npcs-empty">제공 중인 서비스가 없습니다.</p>';
    else if (!pc) body = '<p class="npcs-empty">이용할 수 있는 플레이어 캐릭터가 없습니다. GM에게 캐릭터 권한을 요청하세요.</p>';
    else body = this[`${service.type}Html`](service, pc, getState());
    return `${head}${gm}${tabs}<section class="npcs-scroll">${body}</section>`;
  }

  loanHtml(s, pc, state) {
    const c = s.config;
    const kinds = Object.entries(LOAN_KINDS).filter(([k]) => c[k]);
    if (!kinds.some(([k]) => k === this.loanKind)) this.loanKind = kinds[0]?.[0];
    const kind = this.loanKind;
    const candidates = collateralCandidates(pc);
    const item = kind === "collateral" ? candidates.find(i => i.id === this.collateralId) ?? candidates[0] : null;
    this.collateralId = item?.id;
    const limit = kind ? loanLimit(s, state, pc.id, kind, item) : 0;
    const loans = state.loans.filter(l => l.actorId === pc.id && l.npcId === s.npcId)
      .sort((a, b) => Number(UNSETTLED.includes(b.status)) - Number(UNSETTLED.includes(a.status)) || b.startDay - a.startDay);
    const blocked = loans.some(l => l.status === "overdue");
    return `<p>신용 <strong>${creditOf(state, pc.id, s.npcId)}</strong> · 상환 기간 ${esc(c.days)}일 · 이자 ${esc(c.interest)}%</p>
      ${kind ? `<fieldset><legend>대출 받기</legend>
        <div class="npcs-field"><label>대출 종류</label><select data-change="loanKind">${opts(Object.fromEntries(kinds), kind)}</select></div>
        ${kind === "collateral" ? `<div class="npcs-field"><label>담보 아이템 (가치의 ${esc(c.collateralPct)}%까지)</label><select data-change="collateral">${opts(Object.fromEntries(candidates.map(i => [i.id, `${i.name} · ${fmtGp(priceCp(i))}`])), item?.id)}</select><small>기한을 넘기면 담보는 NPC의 소지품이 됩니다.</small></div>` : `<p><small>기한을 넘기면 페널티를 받습니다.</small></p>`}
        <div class="npcs-row"><label>금액(GP)</label><input type="number" data-amount min="0" step="0.01" max="${limit / 100}"><button type="button" data-act="borrow" data-id="${esc(s.id)}" ${limit <= 0 || blocked ? "disabled" : ""}>빌리기</button></div>
        <small>${blocked ? "연체 중에는 추가 대출을 받을 수 없습니다." : `빌릴 수 있는 금액 ${fmtGp(limit)}`}</small></fieldset>` : '<p class="npcs-empty">제공하는 대출 종류가 없습니다.</p>'}
      <h3>거래 기록</h3>${loans.map(l => {
        const left = l.dueCp - l.paidCp;
        return `<div class="npcs-card npcs-loan ${esc(l.status)}"><div><span class="npcs-status">${esc(STATUS[l.status])}</span> ${esc(LOAN_KINDS[l.kind])} ${fmtGp(l.principalCp)}<br><small>${UNSETTLED.includes(l.status) ? `남은 금액 <b>${fmtGp(left)}</b> · ${l.dueDay}일차까지 (현재 ${state.day}일차)` : `${l.startDay}일차 대출`}${l.itemName ? ` · 담보 ${esc(l.itemName)}` : ""}</small></div>
          ${UNSETTLED.includes(l.status) ? `<span class="npcs-tools"><input type="number" class="npcs-short" data-pay="${esc(l.id)}" value="${left / 100}" min="0.01" step="0.01" aria-label="상환액"><button type="button" data-act="repay" data-id="${esc(l.id)}">상환</button></span>` : ""}</div>`;
      }).join("") || '<p class="npcs-empty">거래 기록이 없습니다.</p>'}`;
  }

  rentalHtml(s, pc, state) {
    const score = creditOf(state, pc.id, s.npcId);
    const limit = rentalLimit(s, score);
    const offers = rentalOffers(s, state, pc.id).filter(o => o.stock > 0);
    const mine = state.rentals.filter(r => r.actorId === pc.id && r.npcId === s.npcId && r.status === "active");
    return `<p>신용 <strong>${score}</strong> · ${limit ? `아이템 레벨 ${limit.level} 이하, ${RARITY_KO[limit.rarity]} 등급까지` : "현재 신용으로는 대여할 수 없습니다"} · ${esc(s.config.days)}일 대여</p>
      <h3>빌린 물건</h3>${mine.map(r => `<div class="npcs-card"><div><strong>${esc(r.itemName)}</strong><br><small>${r.dueDay}일차 시작 시 자동 반납 · 그 전에 반납하면 신용 상승(하루 1회)</small></div><button type="button" data-act="giveBack" data-id="${esc(r.id)}">반납</button></div>`).join("") || '<p class="npcs-empty">빌린 물건이 없습니다.</p>'}
      <h3>대여 목록</h3>${offers.map(o => `<div class="npcs-card ${o.allowed ? "" : "npcs-off"}"><img src="${esc(o.item.img)}" alt=""><div><strong>${esc(o.item.name)}</strong>${o.qty > 1 ? ` x${o.qty}` : ""}<br><small>Lv ${o.level} · ${esc(RARITY_KO[o.rarity] ?? o.rarity)} · 재고 ${o.stock} · 대여료 ${fmtGp(o.feeCp)}</small></div><button type="button" data-act="rent" data-id="${esc(o.item.id)}" data-service="${esc(s.id)}" ${o.allowed ? "" : "disabled"}>${o.allowed ? "대여" : "신용 부족"}</button></div>`).join("") || '<p class="npcs-empty">지금 빌릴 수 있는 물건이 없습니다.</p>'}`;
  }

  blessingHtml(s, pc, state) {
    const cfg = getConfig(), c = s.config;
    const choices = blessingChoices(s, pc);
    const deity = choices.find(d => d.id === this.deityId) ?? choices[0];
    this.deityId = deity?.id ?? "";
    const uncurse = c.uncurse ? this.uncurseHtml(s, pc, state) : "";
    if (!deity) return `<p class="npcs-empty">요청할 수 있는 신앙이 없습니다. GM이 NPC의 신앙을 지정해야 합니다.</p>${uncurse}`;
    const karma = karmaOf(state, pc.id, deity.id);
    const up = upgradeChances(karma, cfg);
    const used = state.daily[freeKey(cfg, pc.id, s.npcId)] === state.day;
    const faithId = npcFaith(this.npc), own = pcFaith(pc);
    const offerings = c.offering ? offeringCandidates(pc, deity) : [];
    const offering = offerings.find(i => i.id === this.offeringId) ?? offerings[0];
    this.offeringId = offering?.id;
    const reward = offering ? offeringResult(c.offeringTable, priceCp(offering, 1)) : null;
    const active = moduleEffects(pc, "blessing");
    return `<div class="npcs-field"><label>어느 신앙의 축복을 청할까요?</label><div class="npcs-choices">${choices.map(d => `<button type="button" data-act="deity" data-id="${esc(d.id)}" class="${d.id === deity.id ? "active" : ""}">${esc(d.name)}<small>${[d.id === faithId && "NPC의 신앙", d.id === own && "나의 신앙"].filter(Boolean).join(" · ")}</small></button>`).join("")}</div></div>
      <p>카르마 <strong>${karma}</strong> · 추가 효과: ${[deity.id === faithId && "제공자 신앙", deity.id === own && "내 신앙"].filter(Boolean).join(", ") || "없음"}</p>
      <details><summary>축복 내용 보기</summary><ol>${deity.tiers.map(t => `<li>${esc(t)}</li>`).join("")}</ol></details>
      ${c.free ? `<fieldset><legend>일일 무료 축복 (1일 지속)</legend><small>상위 단계 확률: ${up.map((p, i) => `${i + 2}단계 ${Math.round(p * 10) / 10}%`).join(" · ")}</small>
        <button type="button" data-act="bless" data-mode="free" data-id="${esc(s.id)}" ${used ? "disabled" : ""}>${used ? "오늘은 이미 받았습니다" : "무료 축복 받기"}</button></fieldset>` : ""}
      ${paidPrices(s).length ? `<fieldset><legend>헌금 축복 (${esc(c.paidDays)}일 지속)</legend><div class="npcs-row">${paidPrices(s).map(p => `<button type="button" data-act="bless" data-mode="paid" data-tier="${p.tier}" data-id="${esc(s.id)}">${p.tier}단계 · ${fmtGp(p.cp)}</button>`).join("")}</div></fieldset>` : ""}
      ${c.offering ? `<fieldset><legend>성물·신앙 아이템 봉헌</legend>${offering ? `<div class="npcs-row"><select data-change="offeringItem">${opts(Object.fromEntries(offerings.map(i => [i.id, `${i.name} · ${fmtGp(priceCp(i, 1))}`])), offering.id)}</select><button type="button" data-act="bless" data-mode="offer" data-id="${esc(s.id)}" ${reward ? "" : "disabled"}>1개 봉헌</button></div><small>${reward ? `${reward.tier}단계 이상 축복 · 성물 획득 ${reward.relicChance}%` : "가치가 부족합니다."}</small>` : `<small>${esc(deity.name)}의 성물이나, 이름에 '${esc(deity.name)}'이(가) 들어간 아이템이 필요합니다.</small>`}
        ${game.user.isGM ? `<button type="button" data-act="markOffering">GM: 아이템을 이 신앙의 봉헌물로 지정</button>` : ""}</fieldset>` : ""}
      <h3>받고 있는 축복</h3>${active.map(e => `<div class="npcs-card"><div><strong>${esc(e.name)}</strong><br><small>${flagsOf(e).expiresDay}일차 시작 전까지 · 연장 1일 ${fmtGp(extendCost(s, e, 1))}</small></div><span class="npcs-tools"><input type="number" class="npcs-short" min="1" max="30" value="1" data-days="${esc(e.id)}" aria-label="연장 일수">일 <button type="button" data-act="extend" data-id="${esc(e.id)}" data-service="${esc(s.id)}">연장</button></span></div>`).join("") || '<p class="npcs-empty">받고 있는 축복이 없습니다.</p>'}
      ${uncurse}`;
  }

  uncurseHtml(s, pc, state) {
    const items = curseCandidates(pc);
    return `<h3><i class="fa-solid fa-hand-sparkles"></i> 저주 해주</h3>${items.map(item => {
      const curse = isCurse(item), t = uncurseTerms(s, pc, item, state);
      return `<div class="npcs-card ${curse ? "npcs-curse" : ""}"><img src="${esc(item.img)}" alt=""><div><strong>${esc(item.name)}</strong>${curse ? ' <span class="npcs-tag">저주</span>' : ""}<br><small>성공률 ${t.chance}% · ${t.retry ? "재시도 무료" : `비용 ${fmtGp(t.costCp)}`}</small></div>
        <span class="npcs-tools">${game.user.isGM ? `<button type="button" data-act="markCurse" data-id="${esc(item.id)}" data-value="${flagsOf(item).markedCurse ? "" : "1"}">${flagsOf(item).markedCurse ? "표시 해제" : curse ? "" : "저주로 표시"}</button>` : ""}<button type="button" data-act="uncurse" data-id="${esc(item.id)}" data-service="${esc(s.id)}" ${t.waiting ? "disabled" : ""}>${t.waiting ? "내일 재시도" : "해주 시도"}</button></span></div>`;
    }).join("") || '<p class="npcs-empty">해주할 수 있는 효과가 없습니다.</p>'}`;
  }

  fortuneHtml(s, pc, state) {
    const seen = state.daily[fortuneKey(s.npcId, pc.id)]?.day === state.day;
    return `<div class="npcs-reading-entry"><i class="fa-solid fa-eye"></i><p>${seen ? "오늘의 운세를 이미 확인했습니다. 다시 열면 같은 결과를 보여 주며, 팝업에서 요금을 내고 운세를 바꿀 수 있습니다." : `운세 ${fmtGp(toCp(s.config.price))} · 운세 변경 ${fmtGp(toCp(s.config.changePrice))}`}</p><p><small>팝업은 접속한 모두의 화면에 열립니다.</small></p><button type="button" data-act="reading" data-id="${esc(s.id)}">운세 보기</button></div>`;
  }
  harrowHtml(s, pc, state) {
    const key = state.daily[harrowKey(s.npcId, pc.id)];
    const used = key?.day === state.day ? key.count : 0;
    const left = Math.max(0, Math.max(1, num(s.config.perDay, 1)) - used);
    return `<div class="npcs-reading-entry"><i class="fa-solid fa-clone"></i><p>카드 ${esc(s.config.draw)}장 · ${fmtGp(toCp(s.config.price))} · 오늘 남은 횟수 ${left}</p><p><small>팝업은 접속한 모두의 화면에 열립니다.</small></p><button type="button" data-act="reading" data-id="${esc(s.id)}" ${left ? "" : "disabled"}>카드 펼치기</button></div>`;
  }

  handlers() {
    const need = () => this.pc?.id;
    const value = sel => num(this.element.querySelector(sel)?.value);
    const service = id => servicesFor(this.npcId).find(s => s.id === id);
    return {
      tab: el => { this.tab = el.dataset.id; this._resetScroll = true; this.render(); },
      pc: el => { this.actorId = el.value; this.deityId = ""; this.render(); },
      loanKind: el => { this.loanKind = el.value; this.render(); },
      collateral: el => { this.collateralId = el.value; this.render(); },
      offeringItem: el => { this.offeringId = el.value; this.render(); },
      deity: el => { this.deityId = el.dataset.id; this.render(); },
      sheet: () => this.npc.sheet.render(true),
      addService: () => createServiceFlow(this.npcId),
      editService: () => { const s = service(this.tab); if (s) return editService(s); },
      faith: async () => { await faithDialog(this.npc); this.render(); },
      karma: el => request("faith.karma", { actorId: need(), deityId: npcFaith(this.npc), delta: num(el.dataset.delta), reason: `${this.npc.name}와의 상호작용` }),
      borrow: el => this.once(el, () => request("loan.borrow", { serviceId: el.dataset.id, actorId: need(), kind: this.loanKind, amountGp: value("[data-amount]"), itemId: this.collateralId })),
      repay: el => this.once(el, () => request("loan.repay", { loanId: el.dataset.id, amountGp: value(`[data-pay="${el.dataset.id}"]`) })),
      rent: el => this.once(el, () => request("rental.rent", { serviceId: el.dataset.service, actorId: need(), itemId: el.dataset.id })),
      giveBack: el => this.once(el, () => request("rental.return", { rentalId: el.dataset.id })),
      bless: el => this.once(el, async () => {
        const { mode, tier, id } = el.dataset;
        if (mode === "offer" && !(await confirmDialog("봉헌", "선택한 아이템 1개를 바칩니다. 돌려받을 수 없습니다."))) return;
        const r = await request("faith.bless", { serviceId: id, actorId: need(), deityId: this.deityId, mode, tier: num(tier), itemId: this.offeringId });
        ui.notifications.info(`${r.deity} ${r.tier}단계 축복: ${r.text}${r.relic ? ` · 성물 획득: ${r.relic}` : ""}`);
      }),
      extend: el => this.once(el, () => request("faith.extend", { serviceId: el.dataset.service, actorId: need(), effectId: el.dataset.id, days: value(`[data-days="${el.dataset.id}"]`) })),
      uncurse: el => this.once(el, async () => {
        const r = await request("faith.uncurse", { serviceId: el.dataset.service, actorId: need(), itemId: el.dataset.id });
        ui.notifications.info(r.success ? `${r.name} 해주에 성공했습니다.` : "해주에 실패했습니다. 다음 날 무료로 다시 시도할 수 있습니다.");
      }),
      markCurse: el => request("faith.mark", { actorId: need(), itemId: el.dataset.id, flag: "markedCurse", value: !!el.dataset.value }),
      markOffering: async () => {
        const items = physicalItems(this.pc).filter(i => quantityOf(i) > 0);
        const d = await formDialog("봉헌물 지정", `<div class="npcs-field"><label>${esc(getDeity(this.deityId)?.name)}의 봉헌물</label><select data-field="itemId">${opts(Object.fromEntries(items.map(i => [i.id, i.name])))}</select></div>`);
        if (d?.itemId) await request("faith.mark", { actorId: need(), itemId: d.itemId, flag: "offeringFor", value: this.deityId });
      },
      reading: el => { const s = service(el.dataset.id); if (s) return startReading(s); }
    };
  }

  /** 응답을 기다리는 동안 중복 클릭 방지 */
  async once(el, fn) {
    if (this.busy) return;
    this.busy = true;
    el.disabled = true;
    try { await fn(); } finally { this.busy = false; this.render(); }
  }
}
const windows = new Map();
export function openServiceWindow(npc) {
  let app = windows.get(npc.id);
  if (!app) { app = new ServiceApp(npc); windows.set(npc.id, app); }
  app.render({ force: true });
  return app;
}

/** NPC 더블클릭: 점술만 제공하면 바로 팝업, 그 밖에는 서비스 창 */
export async function interact(npc) {
  const services = servicesFor(npc.id);
  if (services.length === 1 && READING.includes(services[0].type)) return startReading(services[0]);
  return openServiceWindow(npc);
}
