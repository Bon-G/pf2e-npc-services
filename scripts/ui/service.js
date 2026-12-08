// NPC를 더블클릭하면 열리는 서비스 창
import { esc, num, fmtGp, toCp, walletCp, getState, getConfig, request, servicesFor, typeLabel, flagsOf, quantityOf, priceCp, physicalItems } from "../logic/core.js";
import { TYPES, LOAN_KINDS } from "../data/defaults.js";
import { UNSETTLED, STATUS, creditOf, groupOf, loanLimit, collateralCandidates } from "../logic/loans.js";
import { rentalOffers, rentalLimit, RARITY_KO } from "../logic/rentals.js";
import { npcFaith, pcFaith, getDeity, devotionOf, karmaOf, upgradeChances, blessingChoices, paidPrices, offeringCandidates, offeringResult, freeKey, extendCost, curseCandidates, isCurse, uncurseTerms, offersUncurse } from "../logic/faith.js";
import { fortuneKey, harrowKey } from "../logic/readings.js";
import { moduleEffects } from "../logic/grant.js";
import { searchSpells, offered, castPriceCp, teachPriceCp, learnEntries, learnCheck, mageRankLimit, summarizeSpell } from "../logic/mage.js";
import { todaysOffers, tradeCandidates, tradeCheck, rarityOf, levelOfItem } from "../logic/adventurer.js";
import { CURRENCIES, productsOf, purifierOf, pricesOf, ownedCount, permanentEffects, purifiers } from "../logic/merchant.js";
import { previewConvert, transferOf, convertCost } from "../logic/priest.js";
import { rotation, prerequisites, replaceable, findDedication } from "../logic/devotee.js";
import { NpcsApp, opts, effectField, formDialog, confirmDialog } from "./base.js";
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
      ${c.free ? `<fieldset><legend>일일 무료 축복 (1일 지속)</legend><small>상위 단계 확률: ${up.map((p, i) => `${i + 2}단계 ${Math.round(p * 10) / 10}%`).join(" · ")}</small>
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
      advPick: el => { this.advOffer = el.dataset.id; this.advItem = ""; this.render(); },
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
          ${["gp", "karma", "credit"].map(k => `<div class="npcs-field"><label>${CURRENCIES[k]} 가격 (0이면 이 수단 불가)</label><input type="number" data-field="${k}" value="${num(p[k])}"></div>`).join("")}`);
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

  async editProduct(serviceId, productId) {
    const sv = servicesFor(this.npcId).find(x => x.id === serviceId);
    const list = sv.config.products ?? [], cur = list.find(p => p.id === productId) ?? {};
    const d = await formDialog(productId ? "상품 편집" : "상품 추가", `
      <div class="npcs-field"><label>상품 이름</label><input data-field="name" value="${esc(cur.name ?? "")}"></div>
      <div class="npcs-field"><label>아이콘 경로 (선택)</label><input data-field="img" value="${esc(cur.img ?? "")}"></div>
      <div class="npcs-field"><label>설명</label><textarea data-field="desc" rows="3">${esc(cur.desc ?? "")}</textarea></div>
      ${effectField("effect", cur.effect ?? "", "영구 효과", "예: 지각 +1(아이템), AC -1")}
      ${["gp", "karma", "credit"].map(k => `<div class="npcs-field"><label>${CURRENCIES[k]} 가격 (0이면 이 수단 불가)</label><input type="number" data-field="${k}" value="${num(cur[k])}"></div>`).join("")}`, { width: 620 });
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
