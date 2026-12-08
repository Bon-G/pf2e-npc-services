import { ID, esc, uid, num, rows, clamp, fail, getState, updateState, getActor, getPC, assertOwner, findService, flagsOf, toCp, fmtGp, giveCp, takeCp, physicalItems, priceCp, quantityOf, hasContents, itemCopy, registerAction, notify } from "./core.js";
import { LOAN_KINDS } from "../data/defaults.js";
import { createEffect, deleteItems, rollTexts, ICONS } from "./grant.js";

export const UNSETTLED = ["active", "overdue"];
export const STATUS = { active: "미상환", overdue: "연체", repaid: "상환 완료", forfeited: "담보 몰수", forgiven: "탕감" };

/* ---------- 신용 ---------- */
export const groupOf = npcId => game.actors.get(npcId)?.getFlag(ID, "group")?.trim() ?? "";
export function creditOf(state, actorId, npcId) {
  const c = state.credit[actorId] ?? {};
  const g = groupOf(npcId);
  const values = [c.npc?.[npcId], g ? c.group?.[g] : undefined].filter(v => v !== undefined);
  return values.length ? Math.max(...values) : 0;
}
export function adjustCredit(state, actorId, npcId, delta) {
  const c = (state.credit[actorId] ??= { npc: {}, group: {} });
  const g = groupOf(npcId);
  const base = creditOf(state, actorId, npcId);
  c.npc[npcId] = clamp((c.npc[npcId] ?? base) + delta, -100, 1000);
  if (g) c.group[g] = clamp((c.group[g] ?? base) + delta, -100, 1000);
}
/** 반복 대출·대여로 신용을 무한히 올리지 못하도록, 상승은 PC·NPC당 하루 한 번입니다. */
export function gainCredit(state, actorId, npcId, delta) {
  const key = `credit:${actorId}:${npcId}`;
  if (state.daily[key] === state.day || delta <= 0) return 0;
  state.daily[key] = state.day;
  adjustCredit(state, actorId, npcId, delta);
  return delta;
}
export function tableRow(table, score) {
  return rows(table).map(r => [num(r[0]), ...r.slice(1)]).filter(r => score >= r[0]).sort((a, b) => b[0] - a[0])[0] ?? null;
}

export const outstanding = (state, actorId, npcId, kind) => state.loans
  .filter(l => l.actorId === actorId && l.npcId === npcId && l.kind === kind && UNSETTLED.includes(l.status))
  .reduce((sum, l) => sum + Math.max(0, l.principalCp - l.paidCp), 0);

export function loanLimit(service, state, actorId, kind, item) {
  const c = service.config;
  if (kind === "collateral") return item ? Math.floor(priceCp(item) * num(c.collateralPct) / 100) : 0;
  const cap = kind === "credit" ? toCp(tableRow(c.creditTable, creditOf(state, actorId, service.npcId))?.[1] ?? 0) : toCp(c.normalMax);
  return Math.max(0, cap - outstanding(state, actorId, service.npcId, kind));
}

export const collateralCandidates = actor => physicalItems(actor).filter(i =>
  !flagsOf(i).collateral && !flagsOf(i).rental && priceCp(i) > 0 && !hasContents(actor, i));

export async function borrow({ serviceId, actorId, kind, amountGp, itemId }, user) {
  const service = findService(serviceId, "loan");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const npc = getActor(service.npcId);
  const c = service.config;
  if (!LOAN_KINDS[kind] || !c[kind]) fail("이 NPC가 제공하지 않는 대출입니다.");
  const amount = toCp(amountGp);
  if (!(amount > 0)) fail("대출 금액을 입력하세요.");
  return updateState(async state => {
    if (state.loans.some(l => l.actorId === actorId && l.npcId === npc.id && l.status === "overdue"))
      fail("연체 중인 대출을 먼저 갚아야 합니다.");
    let item = null;
    if (kind === "collateral") item = collateralCandidates(actor).find(i => i.id === itemId) ?? fail("담보로 맡길 수 있는 아이템을 선택하세요.");
    const limit = loanLimit(service, state, actorId, kind, item);
    if (amount > limit) fail(`대출 한도는 ${fmtGp(limit)}입니다.`);
    const loan = {
      id: uid(), kind, actorId, actorName: actor.name, npcId: npc.id, npcName: npc.name, serviceId,
      principalCp: amount, dueCp: Math.round(amount * (1 + num(c.interest) / 100)), paidCp: 0,
      startDay: state.day, dueDay: state.day + Math.max(1, Math.floor(num(c.days, 7))), status: "active",
      itemId: item?.id ?? null, itemName: item?.name ?? "",
      terms: { penalty: c.penalty, penaltyName: c.penaltyName, creditGain: num(c.creditGain), creditLoss: num(c.creditLoss) }
    };
    if (item) await item.update({ [`flags.${ID}.collateral`]: loan.id });
    await giveCp(actor, amount);
    state.loans.push(loan);
    await createContract(actor, npc, loan, state.day);
    await notify(actor, `${LOAN_KINDS[kind]} 실행`, [`${actor.name} ← ${npc.name}: ${fmtGp(amount)}`, `상환액 ${fmtGp(loan.dueCp)} · ${loan.dueDay}일차까지`, item ? `담보: ${item.name}` : ""]);
    return loan;
  });
}

/** 대출을 받으면 장착 해제·수정·삭제가 안 되는 '계약서'가 강제로 인베스트됩니다. 완납(또는 GM 탕감) 때 사라집니다. */
export async function createContract(actor, npc, loan, day) {
  const kind = LOAN_KINDS[loan.kind] ?? "대출";
  const html = [
    `채무자 ${actor.name}은(는) 채권자 ${npc.name}에게 ${fmtGp(loan.principalCp)}에 해당하는 금액을 대출하였다.`,
    `(${day}일차)`,
    `${kind} · 상환액 ${fmtGp(loan.dueCp)} · ${loan.dueDay}일차까지${loan.itemName ? ` · 담보: ${loan.itemName}` : ""}`
  ].map((t, i) => (i === 2 ? `<p><small>${esc(t)}</small></p>` : `<p>${esc(t)}</p>`)).join("");
  const [item] = await actor.createEmbeddedDocuments("Item", [{
    name: "계약서", type: "equipment", img: "icons/svg/scroll.svg",
    system: {
      description: { value: html }, level: { value: 0 }, price: { value: { gp: 0 } }, quantity: 1, bulk: { value: 0 },
      usage: { value: "worn" }, equipped: { carryType: "worn", invested: true }, traits: { value: ["invested"], rarity: "common" }, rules: []
    },
    flags: { [ID]: { kind: "contract", loanId: loan.id, locked: true } }
  }]);
  return item;
}

async function releaseLoan(loan) {
  const actor = game.actors.get(loan.actorId);
  if (!actor) return;
  await deleteItems(actor, actor.items.filter(i => ["loan", "contract"].includes(flagsOf(i).kind) && flagsOf(i).loanId === loan.id));
  const item = loan.itemId && actor.items.get(loan.itemId);
  if (item && flagsOf(item).collateral === loan.id) await item.unsetFlag(ID, "collateral");
}

export async function repay({ loanId, amountGp }, user) {
  return updateState(async state => {
    const loan = state.loans.find(l => l.id === loanId && UNSETTLED.includes(l.status)) ?? fail("상환할 대출이 없습니다.");
    const actor = getPC(loan.actorId);
    assertOwner(actor, user);
    const remaining = loan.dueCp - loan.paidCp;
    const pay = Math.min(remaining, toCp(amountGp));
    if (!(pay > 0)) fail("상환 금액을 입력하세요.");
    await takeCp(actor, pay);
    loan.paidCp += pay;
    let gained = 0;
    if (loan.paidCp >= loan.dueCp) {
      if (loan.status === "active") gained = gainCredit(state, loan.actorId, loan.npcId, loan.terms.creditGain);
      else loan.late = true;
      loan.status = "repaid";
      loan.closedDay = state.day;
      await releaseLoan(loan);
    }
    await notify(actor, "대출 상환", [`${loan.npcName}에게 ${fmtGp(pay)} 상환`, loan.status === "repaid" ? "전액 상환했습니다." : `남은 금액 ${fmtGp(loan.dueCp - loan.paidCp)}`, gained ? `신용 +${gained}` : ""]);
    return loan;
  });
}

/** 기한 초과 처리. state는 호출자가 저장합니다. */
export async function defaultLoan(state, loan) {
  const actor = game.actors.get(loan.actorId);
  if (!actor) return null;
  adjustCredit(state, loan.actorId, loan.npcId, -loan.terms.creditLoss);
  if (loan.kind === "collateral") {
    const item = actor.items.get(loan.itemId);
    const npc = game.actors.get(loan.npcId);
    if (item && npc) {
      await npc.createEmbeddedDocuments("Item", [itemCopy(item, quantityOf(item))]);
      await deleteItems(actor, [item]);
      loan.status = "forfeited";
      loan.closedDay = state.day;
      return { actor, text: `${actor.name}: 담보 '${loan.itemName}'이(가) ${loan.npcName}에게 넘어갔습니다.` };
    }
  }
  loan.status = "overdue";
  const ops = rollTexts([loan.terms.penalty], actor.level ?? 1);
  await createEffect(actor, {
    name: loan.terms.penaltyName || "대출 연체", img: ICONS.loan, ops, hidden: true,
    lines: [`${loan.npcName}에게 진 빚 연체`], flags: { kind: "loan", loanId: loan.id, locked: true, expiresDay: null }
  });
  return { actor, text: `${actor.name}: ${loan.npcName}의 대출이 연체되었습니다.` };
}

async function gmLoan({ loanId, op, dueDay }) {
  return updateState(async state => {
    const loan = state.loans.find(l => l.id === loanId) ?? fail("대출 기록이 없습니다.");
    const open = UNSETTLED.includes(loan.status);
    if (op === "forgive" && open) { loan.status = "forgiven"; loan.closedDay = state.day; await releaseLoan(loan); }
    else if (op === "default" && loan.status === "active") await defaultLoan(state, loan);
    else if (op === "due" && loan.status === "active") loan.dueDay = Math.max(state.day, Math.floor(num(dueDay, loan.dueDay)));
    else if (op === "delete" && !open) state.loans = state.loans.filter(l => l !== loan);
    else fail("현재 상태에서는 할 수 없는 작업입니다.");
  });
}

export function registerLoanActions() {
  registerAction("loan.borrow", borrow);
  registerAction("loan.repay", repay);
  registerAction("loan.gm", gmLoan, { gm: true });
}
export const loanRecords = () => getState().loans;
