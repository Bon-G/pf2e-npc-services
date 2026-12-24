// NPC를 더블클릭하면 열리는 서비스 창
import { esc, num, fmtGp, toCp, walletCp, getState, getConfig, request, servicesFor, guildSub, typeLabel, flagsOf, quantityOf, priceCp, physicalItems } from "../logic/core.js";
import { TYPES, LOAN_KINDS } from "../data/defaults.js";
import { UNSETTLED, STATUS, creditOf, groupOf, loanLimit, collateralCandidates, effectiveCredit, abadarFx } from "../logic/loans.js";
import { rentalOffers, rentalLimit, RARITY_KO } from "../logic/rentals.js";
import { npcFaith, pcFaith, getDeity, devotionOf, upgradeChances, tierChances, blessingChoices, paidPrices, offeringCandidates, offeringResult, freeKey, extendCost, curseCandidates, isCurse, uncurseTerms, offersUncurse } from "../logic/faith.js";
import { fortuneKey, harrowKey } from "../logic/readings.js";
import { moduleEffects } from "../logic/grant.js";
import { searchSpells, offered, castPriceCp, teachPriceCp, learnEntries, learnCheck, mageRankLimit, summarizeSpell } from "../logic/mage.js";
import { todaysOffers, tradeCandidates, tradeCheck, rarityOf, levelOfItem } from "../logic/adventurer.js";
import { CURRENCIES, productsOf, purifierOf, pricesOf, ownedCount, permanentEffects, purifiers } from "../logic/merchant.js";
import { previewConvert, transferOf, convertCost } from "../logic/priest.js";
import { createCatalyst, RELIC_CATALYSTS, CATALYST_TIERS, tierOf } from "../logic/forge.js";
import { tierLabel } from "../data/forge-tiers.js";
import { forgeBridge, loadForge, forgeTargets, forgeMaterials, catalystItems, catalystOf, KINDS, enabledKinds, actionsOf, grantsOn, forgeCheck, freqLabel, TYPE_KO, forgeTotalMs, catalystEffects } from "../logic/forge.js";
import { priceFactor } from "../logic/impression.js";
import { rotation, prerequisites, replaceable, findDedication } from "../logic/devotee.js";
import { NpcsApp, opts, effectField, formDialog, confirmDialog } from "./base.js";
import { membership, claimedToday, consumablePool, feeCp, memberDays, wealthGp, POTIONS, PERKS, TEAMS } from "../logic/guild.js";
import { scenesOf, enabledMethods, methodFee, INFO_METHODS, SKILLS } from "../logic/informant.js";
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

export async function startReading(service, actorId) {
  const pcs = usablePCs();
  if (!pcs.length) return ui.notifications.warn("이용할 수 있는 플레이어 캐릭터가 없습니다.");
  let actor = pcs.find(a => a.id === actorId) ?? preferredPC() ?? (pcs.length === 1 ? pcs[0] : null);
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
      ${faith && pc ? `<div class="npcs-bar npcs-gm"><span>${esc(pc.name)}와의 상호작용</span>${[50, 10, -10, -50].map(v => `<button type="button" data-act="karma" data-delta="${v}">신앙도 ${v > 0 ? "+" : ""}${v}</button>`).join("")}</div>` : ""}` : "";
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
    const eff = effectiveCredit(state, pc, s.npcId, c.creditTable, "loan");
    const limit = kind ? loanLimit(s, state, pc.id, kind, item, kind === "credit" && eff.boosted ? eff.score : null) : 0;
    const loans = state.loans.filter(l => l.actorId === pc.id && l.npcId === s.npcId)
      .sort((a, b) => Number(UNSETTLED.includes(b.status)) - Number(UNSETTLED.includes(a.status)) || b.startDay - a.startDay);
    const blocked = loans.some(l => l.status === "overdue");
    const canWaive = abadarFx(state, pc).waive && state.daily[`abadarWaive:${pc.id}`] !== state.day;
    return `<p>신용 <strong>${creditOf(state, pc.id, s.npcId)}</strong>${kind === "credit" && eff.boosted ? ` <small>(아바다르의 축복: 신용 대출은 ${eff.score}로 취급)</small>` : ""} · 상환 기간 ${esc(c.days)}일 · 이자 ${esc(c.interest)}%</p>
      ${kind ? `<fieldset><legend>대출 받기</legend>
        <div class="npcs-field"><label>대출 종류</label><select data-change="loanKind">${opts(Object.fromEntries(kinds), kind)}</select></div>
        ${kind === "collateral" ? `<div class="npcs-field"><label>담보 아이템 (가치의 ${esc(c.collateralPct)}%까지)</label><select data-change="collateral">${opts(Object.fromEntries(candidates.map(i => [i.id, `${i.name} · ${fmtGp(priceCp(i))}`])), item?.id)}</select><small>기한을 넘기면 담보는 NPC의 소지품이 됩니다.</small></div>` : `<p><small>계약서가 작성되어 인베스트 1칸을 차지하며, 기한까지 갚지 못하면 무작위 기술 ${Math.max(1, Math.floor(num(c.penaltyCount, 1)))}개에 -${Math.max(1, Math.floor(num(c.penaltyAmount, 1)))} 페널티를 받습니다. 상환액은 원금 + 이자 ${esc(c.interest)}%입니다.</small></p>`}
        <div class="npcs-row"><label>금액(GP)</label><input type="number" data-amount min="0" step="0.01" max="${limit / 100}"><button type="button" data-act="borrow" data-id="${esc(s.id)}" ${limit <= 0 || blocked ? "disabled" : ""}>빌리기</button></div>
        <small>${blocked ? "연체 중에는 추가 대출을 받을 수 없습니다." : `빌릴 수 있는 금액 ${fmtGp(limit)}`}</small></fieldset>` : '<p class="npcs-empty">제공하는 대출 종류가 없습니다.</p>'}
      <h3>거래 기록</h3>${loans.map(l => {
        const left = l.dueCp - l.paidCp;
        return `<div class="npcs-card npcs-loan ${esc(l.status)}"><div><span class="npcs-status">${esc(STATUS[l.status])}</span> ${esc(LOAN_KINDS[l.kind])} ${fmtGp(l.principalCp)}<br><small>${UNSETTLED.includes(l.status) ? `남은 금액 <b>${fmtGp(left)}</b> · ${l.dueDay}일차까지 (현재 ${state.day}일차)` : `${l.startDay}일차 대출`}${l.itemName ? ` · 담보 ${esc(l.itemName)}` : ""}</small></div>
          ${UNSETTLED.includes(l.status) ? `<span class="npcs-tools"><input type="number" class="npcs-short" data-pay="${esc(l.id)}" value="${left / 100}" min="0.01" step="0.01" aria-label="상환액"><button type="button" data-act="repay" data-id="${esc(l.id)}">상환</button>${canWaive && l.waivedDay == null ? `<button type="button" data-act="loanWaive" data-id="${esc(l.id)}" title="아바다르의 최상급 축복: 이 계약의 인베스트와 연체 페널티를 오늘 하루 없앱니다">아바다르의 가호</button>` : ""}</span>` : ""}${l.waivedDay === state.day ? "<small>(아바다르의 가호로 오늘은 계약·페널티 없음)</small>" : ""}</div>`;
      }).join("") || '<p class="npcs-empty">거래 기록이 없습니다.</p>'}`;
  }

  rentalHtml(s, pc, state) {
    const eff = effectiveCredit(state, pc, s.npcId, s.config.creditTable, "rental");
    const score = eff.boosted ? eff.score : creditOf(state, pc.id, s.npcId);
    const limit = rentalLimit(s, score);
    const offers = rentalOffers(s, state, pc.id, eff.boosted ? eff.score : null).filter(o => o.stock > 0);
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
    const uncurse = (c.uncurse ? this.uncurseHtml(s, pc, state) : "") + (c.convert ? this.convertHtml(s, pc, state) : "");
    if (!deity) return `<p class="npcs-empty">요청할 수 있는 신앙이 없습니다. GM이 NPC의 신앙을 지정해야 합니다.</p>${uncurse}`;
    const points = devotionOf(state, pc.id, deity.id);
    const up = upgradeChances(points, cfg);
    const used = state.daily[freeKey(cfg, pc.id, s.npcId)] === state.day;
    const faithId = npcFaith(this.npc), own = pcFaith(pc);
    const offerings = c.offering ? offeringCandidates(pc, deity) : [];
    const offering = offerings.find(i => i.id === this.offeringId) ?? offerings[0];
    this.offeringId = offering?.id;
    const reward = offering ? offeringResult(c.offeringTable, priceCp(offering, 1)) : null;
    const active = moduleEffects(pc, "blessing");
    return `<div class="npcs-field"><label>어느 신앙의 축복을 청할까요?</label><div class="npcs-choices">${choices.map(d => `<button type="button" data-act="deity" data-id="${esc(d.id)}" class="${d.id === deity.id ? "active" : ""}">${esc(d.name)}<small>${[d.id === faithId && "NPC의 신앙", d.id === own && "나의 신앙"].filter(Boolean).join(" · ")}</small></button>`).join("")}</div></div>
      <p>신앙도 <strong>${points}</strong> · 추가 효과: ${[deity.id === faithId && "제공자 신앙", deity.id === own && "내 신앙"].filter(Boolean).join(", ") || "없음"}</p>
      <details><summary>축복 내용 보기</summary><ol>${deity.tiers.map(t => `<li>${esc(t)}</li>`).join("")}</ol></details>
      ${c.free ? `<fieldset><legend>일일 무료 축복 (1일 지속)</legend><small>단계별 확률: ${tierChances(points, cfg).map((p, i) => `${i + 1}단계 ${Math.round(p * 10) / 10}%`).join(" · ")} (신앙도로 해금·상승, 1단계가 가장 흔함)</small>
        <button type="button" data-act="bless" data-mode="free" data-id="${esc(s.id)}" ${used ? "disabled" : ""}>${used ? "오늘은 이미 받았습니다" : "무료 축복 받기"}</button></fieldset>` : ""}
      ${paidPrices(s).length ? `<fieldset><legend>헌금 축복 (${esc(c.paidDays)}일 지속)</legend><div class="npcs-row">${paidPrices(s).map(p => `<button type="button" data-act="bless" data-mode="paid" data-tier="${p.tier}" data-id="${esc(s.id)}">${p.tier}단계 · ${fmtGp(p.cp)}</button>`).join("")}</div></fieldset>` : ""}
      ${c.offering ? `<fieldset><legend>성물·신앙 아이템 봉헌</legend>${offering ? `<div class="npcs-row"><select data-change="offeringItem">${opts(Object.fromEntries(offerings.map(i => [i.id, `${i.name} · ${fmtGp(priceCp(i, 1))}`])), offering.id)}</select><button type="button" data-act="bless" data-mode="offer" data-id="${esc(s.id)}" ${reward ? "" : "disabled"}>1개 봉헌</button></div><small>${reward ? `${reward.tier}단계 이상 축복 · 성물 획득 ${reward.relicChance}%` : "가치가 부족합니다."}</small>` : `<small>${esc(deity.name)}의 성물이나, 이름에 '${esc(deity.name)}'이(가) 들어간 아이템이 필요합니다.</small>`}
        ${game.user.isGM ? `<button type="button" data-act="markOffering">GM: 아이템을 이 신앙의 봉헌물로 지정</button>` : ""}</fieldset>` : ""}
      <h3>받고 있는 축복</h3>${active.map(e => `<div class="npcs-card"><div><strong>${esc(e.name)}</strong><br><small>${flagsOf(e).expiresDay}일차 시작 전까지 · 연장 1일 ${fmtGp(extendCost(s, e, 1))}</small></div><span class="npcs-tools"><input type="number" class="npcs-short" min="1" max="30" value="1" data-days="${esc(e.id)}" aria-label="연장 일수">일 <button type="button" data-act="extend" data-id="${esc(e.id)}" data-service="${esc(s.id)}">연장</button></span></div>`).join("") || '<p class="npcs-empty">받고 있는 축복이 없습니다.</p>'}
      ${uncurse}`;
  }
  convertHtml(s, pc, state) {
    const newId = npcFaith(this.npc), deity = getDeity(newId), own = pcFaith(pc);
    if (!deity) return "";
    const moved = transferOf(state, pc, own);
    const same = own === newId;
    return `<fieldset><legend>신앙 변경</legend><p>${esc(this.npc.name)}의 신앙은 <strong>${esc(deity.name)}</strong>입니다. 나의 신앙: ${esc(getDeity(own)?.name ?? "없음")}</p>
      <small>${own ? `이전 신앙도는 사라지고 그 절반(${moved})이 ${esc(deity.name)} 신앙도로 옮겨집니다. ` : ""}헌금 ${fmtGp(convertCost(s))}</small>
      <div class="npcs-row"><button type="button" data-act="convert" data-id="${esc(s.id)}" ${same ? "disabled" : ""}>${same ? "이미 이 신앙을 믿고 있습니다" : `${esc(deity.name)}(으)로 신앙 변경`}</button></div></fieldset>`;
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


  mageHtml(s, pc, state) {
    const c = s.config, npc = this.npc;
    const q = this.mageQuery ?? "", list = this.mageResults?.service === s.id ? this.mageResults.list : null;
    const picked = this.mageSpell?.service === s.id ? this.mageSpell.spell : null;
    const limit = Math.floor(num(c.dailyLimit)), key = `mage:${pc.id}:${npc.id}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    const entries = learnEntries(pc);
    const rows = (list ?? []).map(sp => `<div class="npcs-card ${this.mageSpell?.spell?.uuid === sp.uuid ? "active" : ""}"><img src="${esc(sp.img)}" alt=""><div><strong>${esc(sp.name)}</strong><br><small>${sp.cantrip ? "캔트립" : `${sp.rank}랭크`} · ${esc(RARITY_KO[sp.rarity] ?? sp.rarity)} · 걸기 ${fmtGp(castPriceCp(s, sp))} · 배우기 ${fmtGp(teachPriceCp(s, sp))}</small></div><button type="button" data-act="mageSelect" data-uuid="${esc(sp.uuid)}">고르기</button></div>`).join("");
    let action = "";
    if (picked) {
      const learnable = entries.filter(e => learnCheck(pc, e, picked).ok);
      const left = limit > 0 && used >= limit;
      action = `<fieldset><legend>${esc(picked.name)}</legend><div class="npcs-row">
        ${c.cast ? `<button type="button" data-act="mageUse" data-mode="cast" data-id="${esc(s.id)}" ${left ? "disabled" : ""}>걸어 받기 · ${fmtGp(castPriceCp(s, picked))}</button>` : ""}
        ${c.teach ? (learnable.length ? `<select data-change="mageEntry">${opts(Object.fromEntries(learnable.map(e => [e.id, e.name])), this.mageEntry && learnable.some(e => e.id === this.mageEntry) ? this.mageEntry : learnable[0].id)}</select><button type="button" data-act="mageUse" data-mode="teach" data-id="${esc(s.id)}" ${left ? "disabled" : ""}>배우기 · ${fmtGp(teachPriceCp(s, picked))}</button>` : `<small>배울 수 없는 주문입니다. (전통·랭크·이미 습득 여부)</small>`) : ""}</div></fieldset>`;
    }
    return `<p>${esc(npc.name)}은(는) ${c.tradition && c.tradition !== "any" ? `${esc(c.tradition)} 전통의 ` : ""}${mageRankLimit(s, npc)}랭크까지의 주문을 ${[c.cast && "걸어 주고", c.teach && "가르쳐 줍니다"].filter(Boolean).join(" ") || "다루지 않습니다"}.${limit > 0 ? ` 오늘 남은 횟수 ${Math.max(0, limit - used)}/${limit}` : ""}</p>
      <div class="npcs-row"><input type="search" data-mage-q value="${esc(q)}" placeholder="주문 이름 (영문/한글, 비우면 전체)" aria-label="주문 검색"><button type="button" data-act="mageSearch" data-id="${esc(s.id)}">검색</button></div>
      ${action}${list ? rows || '<p class="npcs-empty">조건에 맞는 주문이 없습니다.</p>' : '<p class="npcs-empty">주문을 검색해 주세요.</p>'}`;
  }
  adventurerHtml(s, pc, state) {
    const offers = todaysOffers(state, s);
    if (!offers) { this.needOffers = s.id; return '<p class="npcs-empty">오늘의 제시품을 살펴보는 중입니다…</p>'; }
    const sel = offers.find(o => o.id === this.advOffer) ?? null;
    const mine = this.advItem ? tradeCandidates(pc).find(i => i.id === this.advItem) : null;
    const check = sel && mine ? tradeCheck(sel, mine) : null;
    const card = o => `<div class="npcs-card ${sel?.id === o.id ? "active" : ""}"><img src="${esc(o.img)}" alt=""><div><strong>${esc(o.name)}</strong><br><small>Lv ${levelOfItem(o)} · ${esc(RARITY_KO[rarityOf(o)] ?? rarityOf(o))} · ${fmtGp(priceCp(o, 1))}</small></div><button type="button" data-act="advPick" data-id="${esc(o.id)}">${sel?.id === o.id ? "선택됨" : "고르기"}</button></div>`;
    return `<h3>오늘의 제시품</h3>${offers.map(card).join("") || '<p class="npcs-empty">오늘 제시한 물건을 모두 교환했습니다.</p>'}
      ${sel ? `<fieldset><legend>${esc(sel.name)}와(과) 바꿀 물건</legend>
        <div class="npcs-drop" data-drop><i class="fa-solid fa-hand-holding"></i> ${mine ? `<strong>${esc(mine.name)}</strong> · Lv ${levelOfItem(mine)} · ${esc(RARITY_KO[rarityOf(mine)] ?? rarityOf(mine))} · ${fmtGp(priceCp(mine, 1))}` : "인벤토리의 아이템을 여기로 끌어다 놓으세요"}</div>
        <div class="npcs-row"><select data-change="advItem"><option value="">또는 목록에서 고르기</option>${opts(Object.fromEntries(tradeCandidates(pc).map(i => [i.id, `${i.name} (Lv ${levelOfItem(i)})`])), this.advItem)}</select><button type="button" data-act="advTrade" data-id="${esc(s.id)}" ${check?.ok ? "" : "disabled"}>교환</button></div>
        <small>${check ? (check.ok ? "교환할 수 있습니다." : esc(check.reason)) : "내놓는 물건은 희귀도나 가격이 더 높고, 레벨이 제시품 이상이어야 합니다."}</small></fieldset>` : ""}`;
  }

  merchantHtml(s, pc, state) {
    const prods = productsOf(s), pur = purifierOf(s), owned = permanentEffects(pc);
    const buttons = (act, item, extra) => pricesOf(item).map(p => `<button type="button" data-act="${act}" data-id="${esc(s.id)}" data-cur="${p.cur}" ${extra}>${p.cur === "gp" ? fmtGp(toCp(p.amount)) : `${CURRENCIES[p.cur]} ${p.amount}`}</button>`).join("");
    const gm = game.user.isGM ? `<div class="npcs-bar npcs-gm"><button type="button" data-act="prodAdd" data-id="${esc(s.id)}">상품 추가</button><button type="button" data-act="purEdit" data-id="${esc(s.id)}">제거 물약 설정</button></div>` : "";
    const card = p => `<div class="npcs-card"><img src="${esc(p.img || "icons/svg/aura.svg")}" alt=""><div><strong>${esc(p.name)}</strong><br><small>${esc(p.desc)}</small><br><small>${esc(p.effect)}</small></div><span class="npcs-tools">${ownedCount(pc, p.id) >= Math.max(1, num(s.config.perPc, 1)) ? "<small>보유 중</small>" : buttons("prodBuy", p, `data-product="${esc(p.id)}"`) || "<small>가격 미설정</small>"}${game.user.isGM ? `<button type="button" data-act="prodEdit" data-id="${esc(s.id)}" data-product="${esc(p.id)}">편집</button><button type="button" data-act="prodDel" data-id="${esc(s.id)}" data-product="${esc(p.id)}">삭제</button>` : ""}</span></div>`;
    const potions = purifiers(pc).reduce((n, i) => n + quantityOf(i), 0);
    return `${gm}<h3>희귀 상품 (영구 효과)</h3>${prods.map(card).join("") || '<p class="npcs-empty">진열된 상품이 없습니다.</p>'}
      ${pur ? `<h3>${esc(pur.name)} (고정 판매)</h3><div class="npcs-row">${buttons("purBuy", pur, "") || "<small>가격 미설정</small>"}</div>` : ""}
      <h3>내가 가진 영구 효과 · 제거 물약 ${potions}개</h3>${owned.map(e => `<div class="npcs-card"><div><strong>${esc(e.name)}</strong></div><button type="button" data-act="purge" data-effect="${esc(e.id)}" ${potions ? "" : "disabled"}>제거 물약 사용</button></div>`).join("") || '<p class="npcs-empty">영구 효과가 없습니다.</p>'}`;
  }
  devoteeHtml(s, pc, state) {
    const rot = rotation(s, state.day, this.npc.name);
    const pre = prerequisites(s, pc), ok = pre.every(p => p.ok);
    const slots = replaceable(pc, Math.max(2, num(s.config.minLevel, 2)));
    if (this.devFeat?.name !== rot.current) { this.devFeat = { name: rot.current, entry: null }; findDedication(rot.current).then(e => { this.devFeat.entry = e ?? false; this.render(); }); }
    const entry = this.devFeat.entry;
    const taken = state.daily[`devotee:${pc.id}:${s.id}`] === rot.index;
    return `<p>이번 교습: <strong>${esc(entry?.name ?? rot.current)}</strong> · ${rot.left}일 뒤 교체 · 수업료 ${fmtGp(toCp(num(s.config.priceGp, 500)))}</p>
      ${entry === false ? '<p class="npcs-empty">해당 헌신 피트를 찾지 못했습니다. GM이 목록 이름을 확인해야 합니다.</p>' : ""}
      <h3>전제조건</h3>${pre.map(p => `<p class="${p.ok ? "" : "npcs-off"}">${p.ok ? "✔" : "✘"} ${esc(p.label)}</p>`).join("")}
      <h3>대신 내줄 클래스 피트 슬롯</h3>${slots.length ? `<select data-change="devSlot">${opts(Object.fromEntries(slots.map(i => [i.id, `${i.name} (Lv ${i.system?.level?.taken ?? i.system?.level?.value})`])), this.devSlot ?? slots[0].id)}</select>` : '<p class="npcs-empty">바꿀 수 있는 클래스 피트가 없습니다.</p>'}
      <div class="npcs-row"><button type="button" data-act="devLearn" data-id="${esc(s.id)}" ${ok && entry && slots.length && !taken ? "" : "disabled"}>${taken ? "이번 기간에는 이미 배웠습니다" : "배우기 (선택한 피트는 사라집니다)"}</button></div>`;
  }


  guildHtml(s, pc, state) {
    const tabs = { member: "멤버십", loan: "대출", rental: "대여" };
    if (!tabs[this.guildTab]) this.guildTab = "member";
    const nav = `<nav class="npcs-tabs npcs-subtabs">${Object.entries(tabs).map(([k, l]) => `<button type="button" data-act="guildTab" data-tab="${k}" class="${k === this.guildTab ? "active" : ""}">${l}</button>`).join("")}</nav>`;
    const body = this.guildTab === "loan" ? this.loanHtml(guildSub(s, "loan"), pc, state) : this.guildTab === "rental" ? this.rentalHtml(guildSub(s, "rental"), pc, state) : this.membershipHtml(s, pc, state);
    return nav + body;
  }

  membershipHtml(s, pc, state) {
    const m = membership(s, state, pc.id), got = claimedToday(state, s, pc.id), lvl = num(pc.level ?? pc.system?.details?.level?.value, 1);
    const r = m.rank, joined = m.joined, fee = feeCp(s, pc), days = memberDays(s);
    const ladder = m.list.map((x, i) => `<li class="${i === m.index ? "on" : ""}"><strong>${i + 1}단계 · ${esc(x.name)}</strong> <small>신용 ${x.min} 이상 · ${esc(POTIONS[x.potion][2])} ${x.count}개/일${x.perk !== "none" ? ` · ${esc(PERKS[x.perk])} 1개` : ""}${x.rescue > 0 ? ` · ${esc(TEAMS[x.team] ?? "구조대")} (구조 ${x.rescue}%)` : ""}</small></li>`).join("");
    let perkHtml = "";
    if (r?.perk === "random") perkHtml = `<p><small>오늘의 추가 혜택: 레벨 ${lvl} 이하 흔한 소모품 1개가 무작위로 지급됩니다.</small></p>`;
    if (r?.perk === "choose") {
      if (this.guildPool?.level !== lvl && !this.guildLoading) { this.guildLoading = true; consumablePool(lvl).then(list => { this.guildPool = { level: lvl, list }; this.guildLoading = false; this.render(); }); }
      const list = (this.guildPool?.level === lvl ? this.guildPool.list : []).filter(e => !this.guildFilter || e.name.toLowerCase().includes(this.guildFilter.toLowerCase())).slice(0, 300);
      if (!list.some(e => e.uuid === this.guildChoice)) this.guildChoice = list[0]?.uuid;
      perkHtml = `<div class="npcs-field"><label>오늘의 추가 혜택: 받을 소모품 (레벨 ${lvl} 이하, 흔한 등급)</label>
        <input type="search" data-change="guildFilter" value="${esc(this.guildFilter ?? "")}" placeholder="이름으로 찾기">
        ${this.guildPool?.level === lvl ? `<select data-change="guildChoice">${opts(Object.fromEntries(list.map(e => [e.uuid, `${e.name} (Lv ${e.level})`])), this.guildChoice)}</select>` : "<small>목록을 불러오는 중…</small>"}</div>`;
    }
    const wealth = wealthGp(s, lvl), pct = num(s.config.memberFeePct, 10);
    const info = `<p><small>회비: 캐릭터 적정 재산 ${fmtGp(toCp(wealth))}의 ${pct}% = <b>${fmtGp(fee)}</b> / ${days}일 · 납부일에 자동 결제되며 낼 수 없으면 자동 탈퇴됩니다.</small></p>`;
    const mem = m.joined;
    const head = `<p>${esc(pc.name)}의 조합 신용 <strong>${m.score}</strong> · ${mem ? `<strong>${esc(r?.name ?? "등급 없음")}</strong>` : "조합원 아님"}${m.next ? ` <small>(다음 등급 '${esc(m.next.name)}'까지 신용 ${m.next.min - m.score})</small>` : ""}</p>`;
    const ladderHtml = `<h3>멤버십 등급</h3><ul class="npcs-guild-ranks">${ladder}</ul>`;
    if (!mem) return `${head}${info}
      <div class="npcs-card"><div><strong>멤버십 가입</strong><br><small>가입하면 매일 회복 물약과 등급별 소모품, 사망 시 구조대의 혜택을 받습니다. 가입 시 첫 회비를 냅니다.</small></div>
        <button type="button" data-act="guildJoin" data-id="${esc(s.id)}" ${walletCp(pc) >= fee ? "" : "disabled"}>${walletCp(pc) >= fee ? `가입 · ${fmtGp(fee)}` : "소지금 부족"}</button></div>${ladderHtml}`;
    return `${head}${info}<p><small>다음 회비 납부: ${m.joined.dueDay}일차 (현재 ${state.day}일차)</small></p>
      <div class="npcs-card"><div><strong>매일 혜택: ${r ? `${esc(POTIONS[r.potion][2])} ${r.count}개` : "신용이 부족해 받을 수 있는 혜택이 없습니다"}</strong>${r?.rescue > 0 ? `<br><small>구조 대상: ${esc(TEAMS[r.team] ?? "구조대")} · 사망 시 ${r.rescue}% 확률로 부활해 이 NPC 곁으로 송환됩니다.</small>` : ""}<br><small>대출·대여를 성실히 이용해 신용을 쌓으면 등급이 오릅니다.</small></div>
        <button type="button" data-act="guildClaim" data-id="${esc(s.id)}" ${r && !got ? "" : "disabled"}>${got ? "오늘은 받았습니다" : r ? "멤버십 혜택 받기" : "혜택 없음"}</button></div>
      ${perkHtml}
      <div class="npcs-row"><button type="button" data-act="guildLeave" data-id="${esc(s.id)}">멤버십 탈퇴</button><small>탈퇴해도 낸 회비는 돌려받지 못합니다.</small></div>
      ${ladderHtml}`;
  }

  informantHtml(s, pc, state) {
    const c = s.config, methods = enabledMethods(c), scenes = scenesOf(c);
    if (!methods.length) return '<p class="npcs-empty">이 정보상은 지금 정보를 팔지 않습니다.</p>';
    if (!methods.includes(this.infoMethod)) this.infoMethod = methods[0];
    if (!scenes.some(x => x.id === this.infoScene)) this.infoScene = scenes[0]?.id ?? "";
    const m = INFO_METHODS[this.infoMethod];
    const key = state.daily[`info:${pc.id}:${s.npcId}`];
    const used = key?.day === state.day ? key.count : 0, limit = Math.floor(num(c.dailyLimit));
    const left = limit > 0 ? Math.max(0, limit - used) : Infinity;
    const r = this.infoLast?.serviceId === s.id ? this.infoLast : null;
    const tabs = methods.map(k => `<button type="button" role="tab" aria-selected="${k === this.infoMethod}" class="${k === this.infoMethod ? "on" : ""}" data-act="infoMethod" data-kind="${k}"><i class="fa-solid ${INFO_METHODS[k].icon ?? "fa-scroll"}"></i> ${esc(INFO_METHODS[k].label)} · ${fmtGp(methodFee(c, k))}</button>`).join("");
    return `<div class="npcs-forge-kinds" role="tablist">${tabs}</div>
      <p><small>${esc(m.hint ?? "")}</small></p>
      <div class="npcs-field"><label>알아볼 장면</label>${scenes.length ? `<select data-change="infoScene">${opts(Object.fromEntries(scenes.map(x => [x.id, x.name])), this.infoScene)}</select>` : "<small>등록된 장면이 없습니다.</small>"}</div>
      <div class="npcs-row"><button type="button" data-act="infoBuy" data-id="${esc(s.id)}" ${left && scenes.length ? "" : "disabled"}>${left ? `정보 구하기 · ${fmtGp(methodFee(c, this.infoMethod))}` : "오늘은 더 이상 살 수 없습니다"}</button><small>${limit > 0 ? `오늘 남은 횟수 ${left}` : ""}</small></div>
      ${r ? `<div class="npcs-card npcs-info-result"><div><small>${esc(r.scene)} · ${esc(INFO_METHODS[r.method]?.label ?? "")}</small><p>${esc(r.text)}</p>${r.effect ? `<strong class="npcs-fx ${r.effect}">${r.effect === "good" ? "행운" : "불운"}</strong> <small>${esc(r.fx)}</small>` : ""}</div></div>` : ""}`;
  }

  smithHtml(s, pc, state) {
    if (!forgeBridge()) {
      if (!this.smithLoading) { this.smithLoading = true; loadForge().then(b => { this.smithFailed = !b; this.render(); }); }
      return this.smithFailed ? '<p class="npcs-empty">Action Forge 모듈의 파일을 불러오지 못했습니다. 모듈이 켜져 있는지, 버전이 맞는지 확인하세요. (F12 콘솔 참고)</p>' : '<p class="npcs-empty">대장간을 준비하는 중입니다…</p>';
    }
    const c = s.config, npc = this.npc;
    const kinds = enabledKinds(s);
    if (!kinds.length) return '<p class="npcs-empty">이 대장장이는 제공하는 강화가 없습니다.</p>';
    if (!kinds.includes(this.smithKind)) this.smithKind = kinds[0];
    const kind = this.smithKind, K = KINDS[kind];
    const targets = forgeTargets(pc);
    const target = targets.find(i => i.id === this.smithTarget) ?? null;
    const materials = kind === "action" ? forgeMaterials(pc, target) : [];
    const material = materials.find(i => i.id === this.smithMaterial) ?? null;
    const cats = catalystItems(pc);
    const catalyst = cats.find(i => i.id === this.smithCatalyst) ?? null;
    const acts = material ? actionsOf(material) : [];
    const action = acts.find(a => a.key === this.smithAction) ?? (acts.length === 1 ? acts[0] : null);
    const check = target ? forgeCheck(s, npc, pc, { kind, targetId: target.id, materialId: material?.id, catalystId: catalyst?.id, actionKey: action?.key }) : null;
    const limit = Math.floor(num(c.dailyLimit)), key = `forge:${pc.id}:${npc.id}`;
    const used = state.daily[key]?.day === state.day ? state.daily[key].count : 0;
    const left = limit > 0 ? Math.max(0, limit - used) : Infinity;
    const lv = i => Number(i.system?.level?.value ?? 0);
    const granted = target ? grantsOn(target) : [];
    const o = check?.odds;
    const sign = v => (v > 0 ? `+${v}` : `${v}`);
    const partName = { base: "기본 성공률", npc: `${npc.name}의 솜씨 (Lv ${num(npc.system?.details?.level?.value)})`, actions: `이미 부여된 액션 ${o?.count ?? 0}개`, material: `재료 레벨 ${o?.materialLevel ?? 0}`, over: `재료가 대상보다 ${o?.over ?? 0}레벨 높음`, item: `아이템 레벨 ${o?.targetLevel ?? 0}`, tool: "촉매", blessing: "토라그의 축복 (오늘 첫 강화)", tier: `강화 단계 ${o ? tierLabel(tierOf(target)) : ""}` };
    const partRows = o ? Object.entries(o.parts).map(([k, v]) => [partName[k] ?? k, v]).filter(([, v]) => v) : [];
    const fee = check?.ok ? Math.round(check.feeCp * priceFactor(npc)) : 0;
    const keep = "성공·실패와 상관없이";
    const catIds = new Set(cats.map(i => i.id)), matIds = new Set(materials.map(i => i.id));
    const slot = (name, label, it, sub, locked, lockText) => `<div class="npcs-slot ${it ? "filled" : ""} ${locked ? "locked" : ""}" data-slot="${name}">
        <small class="npcs-slot-label">${label}</small>
        ${it ? `<img src="${esc(it.img)}" alt=""><strong class="${name === "catalyst" ? "" : `npcs-tier-${tierOf(it)}`}">${esc(it.name)}</strong><small>${esc(sub)}</small><button type="button" class="npcs-slot-x" data-act="smithClear" data-slot="${name}" title="비우기">✕</button>`
          : `<span class="npcs-slot-empty">${locked ? lockText : "여기에 끌어다 놓기"}</span>`}</div>`;
    const tile = i => {
      const isCat = catIds.has(i.id);
      const cls = i.id === target?.id ? "is-target" : i.id === material?.id ? "is-catalyst" : i.id === catalyst?.id ? "is-tool" : isCat ? "tool" : target && kind === "action" && !matIds.has(i.id) ? "dim" : "";
      const info = isCat ? catalystOf(i) : null;
      return `<div class="npcs-bag-item ${cls}" draggable="true" data-bag="${esc(i.id)}" data-uuid="${esc(i.uuid)}" title="${esc(i.name)}"><img src="${esc(i.img)}" alt=""><span class="${isCat ? "" : `npcs-tier-${tierOf(i)}`}">${esc(i.name)}</span><small>${isCat ? `촉매 ${info.tier}단계` : `Lv ${lv(i)} · ✦${actionsOf(i).length} · ${tierLabel(tierOf(i))}`}</small></div>`;
    };
    const bag = [...targets, ...cats.filter(i => !targets.some(t => t.id === i.id))];
    const gmBar = game.user.isGM ? `<div class="npcs-bar npcs-gm"><span>GM</span><button type="button" data-act="smithMakeCat">촉매 만들기 (선택한 캐릭터에게)</button></div>` : "";
    const tabs = gmBar + `<div class="npcs-forge-kinds" role="tablist">${kinds.map(k => `<button type="button" role="tab" aria-selected="${k === kind}" class="${k === kind ? "on" : ""}" data-act="smithKind" data-kind="${k}"><i class="fa-solid ${KINDS[k].icon}"></i> ${KINDS[k].label}</button>`).join("")}</div>`;
    const fx = o?.fx ?? catalystEffects(catalyst ? catalystOf(catalyst) : null);
    const preview = !check?.ok ? "" : kind === "action"
      ? (check.mode === "freq" ? `<strong>${esc(action.name)}</strong>의 사용 빈도가 <b>${esc(freqLabel(check.same.spec.frequency))}</b> → <b>${esc(freqLabel({ ...check.same.spec.frequency, max: num(check.same.spec.frequency.max, 1) + 1 + fx.extraUse }))}</b>로 늘어납니다${fx.extraUse ? " (토라그의 성유물 +1 포함)" : ""}. 대성공이면 1회 더 늘어납니다.` : `<strong>${esc(action.name)}</strong>이(가) ${esc(target.name)}에 새로 부여됩니다. 대성공이면 사용 횟수가 1회 늘어난 채로 부여됩니다.`)
      : kind === "tune" ? `${esc(target.name)}에 부여된 효과 ${granted.length}개의 DC가 오릅니다. (성공 +1, 대성공 +2, 대실패 -1)`
        : kind === "dura" ? `${esc(target.name)}의 내구도가 10% 늘어납니다. (대성공: 경도 +1도 함께 / 대실패: 내구도 -10%)`
          : `${esc(target.name)}의 경도가 1 오릅니다. (대성공: 내구도 +10%도 함께 / 대실패: 경도 -1)`;
    return `<p>${esc(npc.name)}에게 장비 강화를 맡깁니다.${kind === "action" ? ` 재료는 ${keep} 사라집니다.` : ""} 촉매는 쓰면 사라집니다.${limit > 0 ? ` 오늘 남은 횟수 ${left}/${limit}` : ""}</p>
      ${tabs}<p class="npcs-hint">${esc(K.hint)}</p>
      <div class="npcs-forge-bench three">
        ${slot("target", "강화 대상", target, target ? `${TYPE_KO[target.type] ?? target.type} · Lv ${lv(target)} · 액션 ${granted.length}개` : "")}
        ${slot("material", "강화 재료", material, material ? `Lv ${lv(material)} · 액션 ${acts.length}개` : "", kind !== "action" || !target, kind !== "action" ? "이 강화에는 필요 없음" : "대상을 먼저 놓으세요")}
        ${slot("catalyst", "촉매 (선택)", catalyst, catalyst ? catalystOf(catalyst).label : "", false)}
      </div>
      <p class="npcs-hint">아래 가방이나 캐릭터 시트의 아이템을 칸으로 끌어다 놓으세요. 클릭해도 놓입니다.${kind === "action" ? " 재료는 대상과 같은 유형이어야 하고 액션이 담겨 있어야 합니다." : ""} 촉매는 강화 확률에 영향을 줍니다.</p>
      <div class="npcs-forge-bag">${bag.length ? bag.map(tile).join("") : '<p class="npcs-empty">강화할 수 있는 아이템(수량 1개의 무기·방어구·방패·장비)이 없습니다.</p>'}</div>
      ${catalyst ? `<p class="npcs-forge-fx">◆ ${esc(catalystOf(catalyst).label)}: ${esc(fx.secret ? "???" : fx.text)}</p>` : ""}
      ${kind === "action" && target && !materials.length ? `<p class="npcs-empty">액션이 부여된 같은 유형(${TYPE_KO[target.type] ?? target.type})의 아이템이 없습니다.</p>` : ""}
      ${material ? `<fieldset><legend>옮길 액션${acts.length > 1 ? " (하나만 선택)" : ""}</legend><div class="npcs-forge-acts">${acts.map(a => `<div class="npcs-card npcs-pick ${action?.key === a.key ? "active" : ""}"><img src="${esc(a.img || "icons/svg/aura.svg")}" alt=""><div><strong>${esc(a.name)}</strong><br><small>${esc(freqLabel(a.spec?.frequency))}${granted.some(g => g.name === a.name) ? " · 대상에 이미 있는 액션 (사용 빈도 +1회)" : " · 새로 부여"}</small></div><button type="button" data-act="smithAction" data-key="${esc(a.key)}">${action?.key === a.key ? "선택됨" : "고르기"}</button></div>`).join("")}</div></fieldset>` : ""}
      ${check && (check.ok || target) ? `<fieldset><legend>예상 결과</legend>${check.ok ? `
        <div class="npcs-forge-odds four"><span class="great"><b>${o.great}%</b>대성공</span><span><b>${o.plain}%</b>성공</span><span class="bad"><b>${o.fail}%</b>실패</span><span class="worst"><b>${o.crit}%</b>대실패</span></div>
        <ul class="npcs-forge-parts">${partRows.map(([l, v]) => `<li>${esc(l)} ${sign(v)}%p</li>`).join("")}</ul>
        <p>${preview}</p>
        <p class="npcs-forge-fx">${kind !== "action" ? "강화 단계는 액션 강화로만 오르며, 이 강화는 단계에 영향을 주지 않습니다." : ""}${kind !== "action" ? "" : `강화 단계 ${tierLabel(check.tier)}`}${kind !== "action" ? "" : check.tier >= 9 ? " → 초월 강화 시도" : ` → 성공하면 ${tierLabel(check.tier + 1)}`}${kind === "action" && check.tier >= 6 ? ` · 실패하면 ${num(c.downgradeChance, 50)}% 확률로 단계 하락과 행동 횟수 감소` : ""}${check.blessing?.first ? " · 토라그의 축복: 오늘 첫 강화 +" + check.blessing.first + "%p" : ""}</p>
        <p><small>수수료 ${fmtGp(fee)} (상황·호의에 따라 달라질 수 있음)${kind === "action" && c.destroyOnCrit ? ` · 대실패하면 ${esc(target.name)}이(가) 파괴됩니다${fx.protect ? " (아바다르의 성유물이 막아 줍니다)" : ""}.` : ""}</small></p>
        <div class="npcs-row"><button type="button" data-act="smithGo" data-id="${esc(s.id)}" ${left ? "" : "disabled"}>${left ? "강화 의뢰하기" : "오늘은 더 이상 맡길 수 없습니다"}</button></div>` : `<p class="npcs-off">${esc(check.reason)}</p>`}</fieldset>` : ""}`;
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
      karma: el => request("faith.devotion", { actorId: need(), deityId: npcFaith(this.npc), delta: num(el.dataset.delta), reason: `${this.npc.name}와의 상호작용` }),
      borrow: el => this.once(el, () => request("loan.borrow", { serviceId: el.dataset.id, actorId: need(), kind: this.loanKind, amountGp: value("[data-amount]"), itemId: this.collateralId })),
      loanWaive: el => this.once(el, () => request("loan.waive", { loanId: el.dataset.id })),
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
      mageEntry: el => { this.mageEntry = el.value; },
      mageSearch: async el => {
        const sv = service(el.dataset.id);
        this.mageQuery = this.element.querySelector("[data-mage-q]")?.value ?? "";
        this.mageResults = { service: sv.id, list: await searchSpells(sv, this.npc, this.mageQuery) };
        this.mageSpell = null;
        this.render();
      },
      mageSelect: async el => {
        const doc = await fromUuid(el.dataset.uuid);
        if (doc) this.mageSpell = { service: this.tab, spell: summarizeSpell({ uuid: doc.uuid, name: doc.name, img: doc.img, system: doc.system }) };
        this.render();
      },
      mageUse: el => this.once(el, async () => {
        const sel = this.element.querySelector('[data-change="mageEntry"]');
        const r = await request("mage.use", { serviceId: el.dataset.id, actorId: need(), uuid: this.mageSpell.spell.uuid, mode: el.dataset.mode, entryId: sel?.value || this.mageEntry });
        ui.notifications.info(`${r.name}: ${r.result}`);
      }),
      guildClaim: el => this.once(el, () => request("guild.claim", { serviceId: el.dataset.id, actorId: need(), choiceUuid: this.guildChoice })),
      guildTab: el => { this.guildTab = el.dataset.tab; this.render(); },
      guildJoin: el => this.once(el, () => request("guild.join", { serviceId: el.dataset.id, actorId: need() })),
      guildLeave: el => this.once(el, async () => { if (await foundry.applications.api.DialogV2.confirm({ window: { title: "멤버십 탈퇴" }, content: "<p>정말 탈퇴하시겠습니까? 낸 회비는 돌려받지 못하고, 다시 가입하려면 회비를 새로 내야 합니다.</p>", rejectClose: false })) return request("guild.leave", { serviceId: el.dataset.id, actorId: need() }); }),
      guildFilter: el => { this.guildFilter = el.value; this.render(); },
      guildChoice: el => { this.guildChoice = el.value; },
      infoMethod: el => { this.infoMethod = el.dataset.kind; this.render(); },
      infoBuy: el => this.once(el, async () => {
        const sv = service(el.dataset.id);
        const r = await request("info.buy", { serviceId: sv.id, actorId: need(), method: this.infoMethod, sceneId: this.infoScene });
        this.infoLast = { ...r, serviceId: sv.id };
      }),
      smithMakeCat: async () => {
        const pc = this.pc; if (!pc) return;
        const d = await formDialog("촉매 만들기", `<div class="npcs-field"><label>등급</label><select data-field="tier">${opts(Object.fromEntries(CATALYST_TIERS.map((n, i) => [i + 1, n])), 1)}</select></div>
          <div class="npcs-field"><label>성유물 (상급·최상급만 특수 효과)</label><select data-field="relic">${opts({ "": "일반 촉매", ...Object.fromEntries(Object.entries(RELIC_CATALYSTS).map(([k, v]) => [k, v.name])) }, "")}</select></div>`, { ok: "만들기", width: 360 });
        if (!d) return;
        const tier = Number(d.tier);
        if (d.relic && tier < 4) return ui.notifications.warn("성유물은 상급(4) 또는 최상급(5)만 만들 수 있습니다.");
        await createCatalyst(pc, tier, d.relic);
        ui.notifications.info(`${pc.name}에게 촉매를 주었습니다.`);
      },
      smithKind: el => { this.smithKind = el.dataset.kind; this.smithMaterial = this.smithAction = ""; this.render(); },
      smithClear: el => {
        const n = el.dataset.slot;
        if (n === "target") this.smithTarget = this.smithMaterial = this.smithAction = ""; else if (n === "material") this.smithMaterial = this.smithAction = ""; else this.smithCatalyst = "";
        this.render();
      },
      smithAction: el => { this.smithAction = el.dataset.key; this.render(); },
      smithGo: el => this.once(el, async () => {
        const sv = service(el.dataset.id), pc = this.pc;
        const sel = { kind: this.smithKind, targetId: this.smithTarget, materialId: this.smithMaterial, catalystId: this.smithCatalyst, actionKey: this.smithAction };
        const check = forgeCheck(sv, this.npc, pc, sel);
        if (!check.ok) return ui.notifications.warn(check.reason);
        const c = sv.config, o = check.odds;
        const lines = [check.kind === "action" ? `재료 '${check.material.name}'은(는) 결과와 상관없이 사라집니다.` : "", check.catalyst ? `촉매 '${check.catalyst.name}'은(는) 사라집니다.` : "", check.kind === "action" && c.destroyOnCrit ? `대실패(${o.crit}%)하면 '${check.target.name}'이(가) 파괴됩니다${o.fx.protect ? " (촉매가 막아 줌)" : ""}.` : ""].filter(Boolean).join(" ");
        if (!(await confirmDialog("강화 의뢰", `${KINDS[check.kind].label} — 대성공 ${o.great}% / 성공 ${o.plain}% / 실패 ${o.fail}% / 대실패 ${o.crit}%. ${lines} 진행할까요?`))) return;
        // 연출이 끝날 때까지 이 창은 결과를 미리 보여주지 않습니다.
        this.holdRefresh = true;
        try {
          const r = await request("forge.start", { serviceId: sv.id, actorId: need(), ...sel });
          await new Promise(res => setTimeout(res, forgeTotalMs(r?.event, r?.failEgg)));
        } finally { this.holdRefresh = false; }
        this.smithTarget = this.smithMaterial = this.smithCatalyst = this.smithAction = "";
      }),
      advPick: el => { this.advOffer = el.dataset.id; this.advItem = ""; this.render(); },
      infoScene: el => { this.infoScene = el.value; this.render(); },
      advItem: el => { this.advItem = el.value; this.render(); },
      advTrade: el => this.once(el, async () => {
        const r = await request("adv.trade", { serviceId: el.dataset.id, actorId: need(), offerId: this.advOffer, itemId: this.advItem });
        this.advOffer = this.advItem = "";
        ui.notifications.info(`${r.gave}을(를) 내주고 ${r.got}을(를) 받았습니다.`);
      }),
      devSlot: el => { this.devSlot = el.value; },
      devLearn: el => this.once(el, async () => {
        const sel = this.element.querySelector('[data-change="devSlot"]');
        if (!(await confirmDialog("헌신 교습", "선택한 클래스 피트가 헌신 피트로 교체됩니다. 되돌릴 수 없습니다."))) return;
        const r = await request("devotee.learn", { serviceId: el.dataset.id, actorId: need(), replaceId: sel?.value || this.devSlot });
        ui.notifications.info(`${r.name}을(를) 배웠습니다. (${r.replaced} 대체)`);
      }),
      prodBuy: el => this.once(el, async () => { const r = await request("merchant.buy", { serviceId: el.dataset.id, actorId: need(), productId: el.dataset.product, currency: el.dataset.cur }); ui.notifications.info(`${r.name}을(를) 샀습니다.`); }),
      purBuy: el => this.once(el, () => request("merchant.buyPurifier", { serviceId: el.dataset.id, actorId: need(), currency: el.dataset.cur })),
      purge: el => this.once(el, async () => {
        if (!(await confirmDialog("제거 물약", "이 영구 효과를 제거합니다. 물약 1개가 소모됩니다."))) return;
        await request("merchant.purge", { actorId: need(), effectId: el.dataset.effect });
      }),
      prodAdd: el => this.editProduct(el.dataset.id, null),
      prodEdit: el => this.editProduct(el.dataset.id, el.dataset.product),
      prodDel: async el => {
        const sv = service(el.dataset.id);
        if (!(await confirmDialog("상품 삭제", "이 상품을 삭제할까요?"))) return;
        await request("merchant.save", { serviceId: sv.id, products: sv.config.products.filter(p => p.id !== el.dataset.product) });
        this.render();
      },
      purEdit: async el => {
        const sv = service(el.dataset.id), p = sv.config.purifier ?? {};
        const d = await formDialog("제거 물약 설정", `<div class="npcs-field npcs-check"><label><input type="checkbox" data-field="on" ${p.on ? "checked" : ""}> 판매함</label></div>
          <div class="npcs-field"><label>이름</label><input data-field="name" value="${esc(p.name ?? "제거 물약")}"></div>
          ${["gp", "credit"].map(k => `<div class="npcs-field"><label>${CURRENCIES[k]} 가격 (0이면 이 수단 불가)</label><input type="number" data-field="${k}" value="${num(p[k])}"></div>`).join("")}`);
        if (d) { await request("merchant.save", { serviceId: sv.id, products: sv.config.products ?? [], purifier: d }); this.render(); }
      },
      convert: el => this.once(el, async () => {
        const sv = service(el.dataset.id), pc = this.pc;
        const { plan } = await previewConvert(sv, pc);
        let swaps = [];
        if (plan.old.length) {
          if (!plan.options.length) ui.notifications.warn("새 신앙의 도메인 포커스 주문을 찾지 못해 기존 포커스 주문은 그대로 둡니다.");
          else {
            const html = `<p>도메인 포커스 주문을 새 신앙의 것으로 바꿉니다. 바꿀 주문마다 하나씩 고르세요.</p>` + plan.old.map(o => `<div class="npcs-field"><label>${esc(o.name)} →</label><select data-field="${esc(o.id)}">${opts(Object.fromEntries(plan.options.map(x => [x.uuid, `${x.name} (${x.domains.join(", ")})`])), plan.options[0].uuid)}</select></div>`).join("");
            const d = await formDialog("포커스 주문 교체", html, { ok: "신앙 변경" });
            if (!d) return;
            swaps = plan.old.map(o => ({ oldId: o.id, uuid: d[o.id] }));
          }
        } else if (!(await confirmDialog("신앙 변경", "신앙을 바꿉니다. 되돌리려면 다시 사제를 찾아가야 합니다."))) return;
        const r = await request("priest.convert", { serviceId: sv.id, actorId: need(), swaps });
        ui.notifications.info(`${r.deity}을(를) 섬기게 되었습니다. (신앙도 ${r.moved} 이전)`);
      }),
      reading: el => { const s = service(el.dataset.id); if (s) return startReading(s); }
    };
  }

  afterRender(content) {
    const sid = this.needOffers;
    if (sid && !this.fetching) {
      this.needOffers = null; this.fetching = true;
      request("adv.offers", { serviceId: sid }).catch(() => {}).finally(() => { this.fetching = false; this.render(); });
    }
    this.bindForgeDrag(content);
    const drop = content.querySelector("[data-drop]");
    if (drop) {
      drop.addEventListener("dragover", ev => { ev.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", async ev => {
        ev.preventDefault();
        let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
        const item = data?.uuid ? await fromUuid(data.uuid) : null;
        if (!item || item.parent?.id !== this.actorId) return ui.notifications.warn("선택한 캐릭터가 가진 아이템만 내놓을 수 있습니다.");
        if (!tradeCandidates(this.pc).some(i => i.id === item.id)) return ui.notifications.warn("교환에 내놓을 수 없는 아이템입니다.");
        this.advItem = item.id; this.render();
      });
    }
  }

  /** 대장간: 가방 아이템/캐릭터 시트 아이템을 좌(대상)·우(촉매) 칸에 끌어다 놓기 */
  bindForgeDrag(content) {
    const slots = content.querySelectorAll("[data-slot]");
    if (!slots.length) return;
    const assign = async (slotName, id) => {
      const pc = this.pc;
      if (!pc || !id) return;
      const kind = this.smithKind;
      if (slotName === "target") {
        if (!forgeTargets(pc).some(i => i.id === id)) return ui.notifications.warn("강화할 수 없는 아이템입니다. (수량 1개의 무기·방어구·방패·장비만 가능)");
        if (id !== this.smithTarget) { this.smithTarget = id; this.smithMaterial = this.smithAction = ""; }
      } else if (slotName === "material") {
        const target = forgeTargets(pc).find(i => i.id === this.smithTarget);
        if (kind !== "action") return ui.notifications.warn("이 강화에는 재료가 필요 없습니다.");
        if (!target) return ui.notifications.warn("강화 대상을 먼저 놓으세요.");
        if (!forgeMaterials(pc, target).some(i => i.id === id)) return ui.notifications.warn(`재료는 대상과 같은 유형(${TYPE_KO[target.type] ?? target.type})이며 액션이 부여된 다른 아이템이어야 합니다.`);
        const mat = pc.items.get(id), list = actionsOf(mat);
        let key = list[0]?.key ?? "";
        if (list.length > 1) {
          // 활성화 행동이 여러 개인 재료는 그중 '하나만' 골라 등록합니다. (창을 닫으면 등록되지 않음)
          const grantedNames = grantsOn(target).map(g => g.name);
          key = await foundry.applications.api.DialogV2.wait({
            window: { title: `${mat.name}: 부여할 액션 선택` },
            content: `<p>이 재료에는 활성화 행동이 ${list.length}개 있습니다. <strong>그중 하나만</strong> 골라 등록하세요. (재료는 강화 후 모두 사라집니다)</p>`,
            buttons: list.map(a => ({ action: a.key, label: `${a.name} (${freqLabel(a.spec?.frequency)})${grantedNames.includes(a.name) ? " · 사용 빈도 +1회" : ""}`, icon: "fa-solid fa-bolt" })),
            rejectClose: false, close: () => null
          });
          if (!key || !list.some(a => a.key === key)) return;
        }
        this.smithMaterial = id; this.smithAction = key;
      } else {
        if (!catalystItems(pc).some(i => i.id === id)) return ui.notifications.warn("촉매로 쓸 수 있는 아이템이 아닙니다. (○○급 촉매 또는 성유물 촉매)");
        this.smithCatalyst = id;
      }
      this.render();
    };
    content.querySelectorAll("[data-bag]").forEach(el => {
      el.addEventListener("dragstart", ev => {
        ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: el.dataset.uuid, npcsForge: el.dataset.bag }));
        ev.dataTransfer.effectAllowed = "copy";
        el.classList.add("dragging");
        const isCat = catalystItems(this.pc).some(i => i.id === el.dataset.bag);
        content.querySelector('[data-slot="catalyst"]')?.classList.toggle("ready", isCat);
        content.querySelector('[data-slot="target"]')?.classList.toggle("ready", !isCat);
        content.querySelector('[data-slot="material"]:not(.locked)')?.classList.toggle("ready", !isCat);
      });
      el.addEventListener("dragend", () => { el.classList.remove("dragging"); slots.forEach(s => s.classList.remove("ready", "over")); });
      el.addEventListener("click", () => {
        const id = el.dataset.bag, pc = this.pc;
        if (catalystItems(pc).some(i => i.id === id)) return assign("catalyst", id);
        const target = forgeTargets(pc).find(i => i.id === this.smithTarget);
        if (id === this.smithTarget) { this.smithTarget = this.smithMaterial = this.smithAction = ""; return this.render(); }
        if (target && this.smithKind === "action" && forgeMaterials(pc, target).some(i => i.id === id)) return assign("material", id);
        assign("target", id);
      });
    });
    slots.forEach(slot => {
      slot.addEventListener("dragover", ev => { ev.preventDefault(); slot.classList.add("over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("over"));
      slot.addEventListener("drop", async ev => {
        ev.preventDefault(); slot.classList.remove("over");
        let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
        let id = data?.npcsForge;
        if (!id && data?.uuid) {
          const item = await fromUuid(data.uuid);
          if (!item || item.parent?.id !== this.actorId) return ui.notifications.warn("선택한 캐릭터가 가진 아이템만 올릴 수 있습니다.");
          id = item.id;
        }
        assign(slot.dataset.slot, id);
      });
    });
  }

  async editProduct(serviceId, productId) {
    const sv = servicesFor(this.npcId).find(x => x.id === serviceId);
    const list = sv.config.products ?? [], cur = list.find(p => p.id === productId) ?? {};
    const d = await formDialog(productId ? "상품 편집" : "상품 추가", `
      <div class="npcs-field"><label>상품 이름</label><input data-field="name" value="${esc(cur.name ?? "")}"></div>
      <div class="npcs-field"><label>아이콘 경로 (선택)</label><input data-field="img" value="${esc(cur.img ?? "")}"></div>
      <div class="npcs-field"><label>설명</label><textarea data-field="desc" rows="3">${esc(cur.desc ?? "")}</textarea></div>
      ${effectField("effect", cur.effect ?? "", "영구 효과", "예: 지각 +1(아이템), AC -1")}
      ${["gp", "credit"].map(k => `<div class="npcs-field"><label>${CURRENCIES[k]} 가격 (0이면 이 수단 불가)</label><input type="number" data-field="${k}" value="${num(cur[k])}"></div>`).join("")}`, { width: 620 });
    if (!d?.name) return;
    const next = productId ? list.map(p => p.id === productId ? { ...p, ...d } : p) : [...list, d];
    await request("merchant.save", { serviceId, products: next });
    this.render();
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
export function openServiceWindow(npc, actorId, serviceId) {
  let app = windows.get(npc.id);
  if (!app) { app = new ServiceApp(npc); windows.set(npc.id, app); }
  if (actorId && usablePCs().some(a => a.id === actorId)) app.actorId = actorId;
  if (serviceId && servicesFor(npc.id).some(s => s.id === serviceId)) app.tab = serviceId;
  app.render({ force: true });
  return app;
}

/** NPC 더블클릭: 점술만 제공하면 바로 팝업, 그 밖에는 서비스 창 */
export async function interact(npc, actorId, serviceId) {
  const services = servicesFor(npc.id);
  const chosen = services.find(s => s.id === serviceId);
  if (chosen && READING.includes(chosen.type)) return startReading(chosen, actorId);
  if (chosen) return openServiceWindow(npc, actorId, serviceId);
  if (services.length === 1 && READING.includes(services[0].type)) return startReading(services[0], actorId);
  return openServiceWindow(npc, actorId);
}
