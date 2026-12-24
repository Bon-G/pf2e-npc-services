import { ID, esc, num, getServices, getState, getConfig, getContent, request, typeLabel, fmtGp } from "../logic/core.js";
import { TYPES, SETTING_FIELDS, DEFAULT_SETTINGS, LOAN_KINDS, availableTypes } from "../data/defaults.js";
import { UNSETTLED, STATUS } from "../logic/loans.js";
import { RENTAL_STATUS } from "../logic/rentals.js";
import { impressionLabel } from "../logic/impression.js";
import { getDeity, curseTier, devotionOf } from "../logic/faith.js";
import { exportData, validateImport } from "../logic/admin.js";
import { NpcsApp, opts, formFields, readForm, formDialog, confirmDialog } from "./base.js";
import { createServiceFlow, editService, copyServiceFlow, deityOptions } from "./config-forms.js";
import { contentHtml, contentHandlers } from "./content.js";
import { openServiceWindow } from "./service.js";

const TABS = { list: "서비스 목록", templates: "템플릿 설정", records: "대출·대여 기록", karma: "신앙도·신용", settings: "설정" };

function summary(s) {
  const c = s.config;
  switch (s.type) {
    case "loan": return `${Object.entries(LOAN_KINDS).filter(([k]) => c[k]).map(([, l]) => l).join(", ")} · ${c.days}일 · 이자 ${c.interest}%`;
    case "rental": return `아이템 ${c.items?.length ?? 0}종 · 대여료 ${c.feePct}% · ${c.days}일`;
    case "blessing": return `${getDeity(game.actors.get(s.npcId)?.getFlag(ID, "faith"))?.name ?? "신앙 미지정"} · ${c.free ? "일일 무료" : "유료만"}${c.uncurse ? " · 해주" : ""}`;
    case "smith": return `기본 ${c.baseChance}% · 수수료 액션 ${c.feeActionPct ?? 20}% · 조정 ${c.feeTunePct ?? 50}% · 내구 ${c.feeDuraPct ?? 10}% · 경도 ${c.feeHardPct ?? 50}%${globalThis.game?.modules?.get("pf2e-action-forge")?.active ? "" : " · Action Forge 꺼짐(숨김)"}`;
    case "guild": return `멤버십 회비 ${c.memberFeePct ?? 10}%/${c.memberDays ?? 30}일 · 등급 ${(c.ranks ?? "").split("\n").filter(Boolean).length}단계 · 대출 이자 ${c.loan_interest ?? 10}% · 대여 ${c.rental_feePct ?? 10}%`;
    case "informant": return `장면 ${(() => { try { return JSON.parse(c.scenes || "[]").length; } catch { return 0; } })() || "활성"}개 · 행운/불운 ${c.fortuneChance}%`;
    case "uncurse": return `비용 ${c.uncurseCostPct}%`;
    case "fortune": return `${c.price} GP · 효과 ${c.effectChance}% · ${{ crystal: "수정구", teacup: "찻잔", star: "별똥별" }[c.game]}`;
    default: return `${c.price} GP · ${c.draw}장 · ${[c.major && "메이저", c.minor && "마이너", c.custom && "커스텀"].filter(Boolean).join("+") || "덱 없음"}`;
  }
}

export class ManagerApp extends NpcsApp {
  static DEFAULT_OPTIONS = { id: "npcs-manager", window: { title: "NPC 서비스 관리", icon: "fa-solid fa-handshake" }, position: { width: 780, height: 680 } };
  tab = "list"; section = "templates"; openDeity = null; openDecks = new Set(["major"]); filter = ""; karmaActor = "";

  get holdRefresh() { return this.tab === "settings"; }

  html() {
    const state = getState();
    return `<header class="npcs-head">
        <span class="npcs-day"><i class="fa-solid fa-sun"></i> ${state.day}일차</span>
        <button type="button" data-act="advance"><i class="fa-solid fa-forward"></i> 하루 보내기</button>
        <button type="button" data-act="export"><i class="fa-solid fa-file-export"></i> Export</button>
        <button type="button" data-act="import"><i class="fa-solid fa-file-import"></i> Import</button>
      </header>
      <nav class="npcs-tabs">${Object.entries(TABS).map(([k, l]) => {
        const open = k === "records" ? state.loans.filter(x => UNSETTLED.includes(x.status)).length : 0;
        return `<button type="button" data-act="tab" data-id="${k}" class="${k === this.tab ? "active" : ""}">${l}${open ? ` <b class="npcs-badge">${open}</b>` : ""}</button>`;
      }).join("")}</nav>
      <section class="npcs-scroll">${this[`${this.tab}Html`](state)}</section>`;
  }

  listHtml() {
    const services = getServices().filter(s => !this.filter || s.type === this.filter);
    return `<div class="npcs-bar"><button type="button" data-act="create"><i class="fa-solid fa-plus"></i> 서비스 만들기</button>
      <select data-change="filter" aria-label="종류 필터">${opts({ "": "모든 종류", ...Object.fromEntries(Object.entries(availableTypes()).map(([k, v]) => [k, v.label])) }, this.filter)}</select></div>
      ${services.length ? services.map(s => {
        const npc = game.actors.get(s.npcId);
        return `<div class="npcs-card ${s.enabled === false ? "npcs-off" : ""}">
          <img src="${esc(npc?.img ?? "icons/svg/mystery-man.svg")}" alt="">
          <div><strong>${esc(npc?.name ?? `${s.npcName} (삭제된 액터)`)}</strong> <span class="npcs-tag"><i class="fa-solid ${TYPES[s.type]?.icon}"></i> ${esc(typeLabel(s.type))}</span>${s.enabled === false ? ' <span class="npcs-tag">중지</span>' : ""}<br>
          <small>${esc(s.name)} · ${esc(summary(s))}</small></div>
          <span class="npcs-tools">
            <button type="button" class="npcs-icon" data-act="open" data-id="${esc(s.npcId)}" title="서비스 창 열기"><i class="fa-solid fa-store"></i></button>
            <button type="button" class="npcs-icon" data-act="edit" data-id="${esc(s.id)}" title="수정"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="npcs-icon" data-act="copy" data-id="${esc(s.id)}" title="복사"><i class="fa-solid fa-copy"></i></button>
            <button type="button" class="npcs-icon" data-act="remove" data-id="${esc(s.id)}" title="삭제"><i class="fa-solid fa-trash"></i></button>
          </span></div>`;
      }).join("") : '<p class="npcs-empty">부여한 서비스가 없습니다. "서비스 만들기"로 NPC에게 첫 서비스를 부여하세요.</p>'}`;
  }

  templatesHtml() { return contentHtml(this); }

  recordsHtml(state) {
    const order = { overdue: 0, active: 1 };
    const loans = [...state.loans].sort((a, b) => (order[a.status] ?? 2) - (order[b.status] ?? 2) || b.startDay - a.startDay);
    const rentals = [...state.rentals].sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || b.startDay - a.startDay);
    const act = (name, op, id, label) => `<button type="button" data-act="${name}" data-op="${op}" data-id="${esc(id)}">${label}</button>`;
    return `<h3>대출 기록</h3>${loans.map(l => `<div class="npcs-card npcs-loan ${esc(l.status)}">
        <div><span class="npcs-status">${esc(STATUS[l.status])}</span> <strong>${esc(l.actorName)}</strong> ← ${esc(l.npcName)} · ${esc(LOAN_KINDS[l.kind])}<br>
        원금 ${fmtGp(l.principalCp)} · 상환 ${fmtGp(l.paidCp)} / ${fmtGp(l.dueCp)} · ${l.startDay}일차 대출, ${l.dueDay}일차 기한${l.itemName ? ` · 담보 ${esc(l.itemName)}` : ""}${l.late ? " · 연체 후 상환" : ""}</div>
        <span class="npcs-tools">${l.status === "active" ? act("loanGm", "due", l.id, "기한 변경") + act("loanGm", "default", l.id, "즉시 연체") : ""}${UNSETTLED.includes(l.status) ? act("loanGm", "forgive", l.id, "탕감") : act("loanGm", "delete", l.id, "기록 삭제")}</span></div>`).join("") || '<p class="npcs-empty">대출 기록이 없습니다.</p>'}
      <h3>대여 기록</h3>${rentals.map(r => `<div class="npcs-card npcs-rental ${esc(r.status)}">
        <div><span class="npcs-status">${esc(RENTAL_STATUS[r.status])}</span> <strong>${esc(r.actorName)}</strong> ← ${esc(r.npcName)} · ${esc(r.itemName)}${r.qty > 1 ? ` x${r.qty}` : ""}<br>대여료 ${fmtGp(r.feeCp)} · ${r.startDay}일차 대여, ${r.dueDay}일차 반납</div>
        <span class="npcs-tools">${r.status === "active" ? act("rentalReturn", "", r.id, "반납 처리") : act("rentalDelete", "", r.id, "기록 삭제")}</span></div>`).join("") || '<p class="npcs-empty">대여 기록이 없습니다.</p>'}`;
  }

  karmaHtml(state) {
    const pcs = game.actors.filter(a => a.type === "character");
    if (!pcs.length) return '<p class="npcs-empty">플레이어 캐릭터가 없습니다.</p>';
    const actor = pcs.find(a => a.id === this.karmaActor) ?? pcs[0];
    this.karmaActor = actor.id;
    const credit = state.credit[actor.id] ?? { npc: {}, group: {} };
    const creditRows = [
      ...Object.entries(credit.group ?? {}).map(([k, v]) => ["group", k, `그룹: ${k}`, v]),
      ...Object.entries(credit.npc ?? {}).map(([k, v]) => ["npc", k, game.actors.get(k)?.name ?? "삭제된 NPC", v])
    ];
    return `<div class="npcs-bar"><label>캐릭터</label><select data-change="karmaActor">${opts(Object.fromEntries(pcs.map(a => [a.id, a.name])), actor.id)}</select></div>
      <h3>신앙도 (-1000 ~ 1000, 음수면 저주 위험)</h3><div class="npcs-grid">${getContent().deities.map(d => {
        const k = devotionOf(state, actor.id, d.id), t = curseTier(k);
        return `<label class="${k < 0 ? "negative" : k > 0 ? "positive" : ""}">${esc(d.name)}${t ? ` <small>저주 ${t}단계 위험</small>` : ""}<input type="number" min="-1000" max="1000" value="${k}" data-change="setKarma" data-id="${esc(d.id)}"></label>`;
      }).join("")}</div>
      <h3>인상도 (-100 ~ 100)</h3>${Object.entries(state.impression[actor.id] ?? {}).map(([npcId, v]) => `<div class="npcs-card"><div>${esc(game.actors.get(npcId)?.name ?? "삭제된 NPC")} <small>${esc(impressionLabel(v))}</small></div><input type="number" class="npcs-short" min="-100" max="100" value="${v}" data-change="setImpression" data-id="${esc(npcId)}"></div>`).join("") || '<p class="npcs-empty">아직 인상도 기록이 없습니다. 대화하거나 서비스를 이용하면 생깁니다.</p>'}
      <h3>신용</h3>${creditRows.map(([kind, key, label, v]) => `<div class="npcs-card"><div>${esc(label)}</div><input type="number" class="npcs-short" value="${v}" data-change="setCredit" data-kind="${kind}" data-id="${esc(key)}"></div>`).join("") || '<p class="npcs-empty">아직 신용 기록이 없습니다. 대출·대여를 이용하면 생깁니다.</p>'}
      <div class="npcs-bar"><button type="button" data-act="addCredit">신용 직접 지정</button></div>`;
  }

  settingsHtml(state) {
    return `<div class="npcs-settings"><div class="npcs-field"><label>현재 일차</label><input type="number" data-day value="${state.day}"></div>
      ${formFields(SETTING_FIELDS, getConfig())}</div>
      <div class="npcs-bar"><button type="button" data-act="saveSettings"><i class="fa-solid fa-floppy-disk"></i> 설정 저장</button><button type="button" data-act="resetSettings">기본값 복원</button></div>`;
  }

  handlers() {
    return {
      ...contentHandlers,
      tab(el) { this.tab = el.dataset.id; this._resetScroll = true; this.render(); },
      filter(el) { this.filter = el.value; this.render(); },
      create: () => createServiceFlow(),
      open: el => { const npc = game.actors.get(el.dataset.id); if (npc) openServiceWindow(npc); },
      edit: el => { const s = getServices().find(x => x.id === el.dataset.id); if (s) return editService(s); },
      copy: el => copyServiceFlow(el.dataset.id),
      remove: async el => { if (await confirmDialog("서비스 삭제", "이 서비스를 삭제할까요? 이미 실행한 대출·대여 기록은 남습니다.")) await request("admin.deleteService", { id: el.dataset.id }); },
      advance: async () => {
        const d = await formDialog("하루 보내기", `<p>효과 만료, 대출 연체, 대여 반납, 저주 판정을 처리합니다. 되돌릴 수 없습니다.</p><div class="npcs-field"><label>보낼 일수</label><input type="number" data-field="days" value="1" min="1" max="60"></div>`, { ok: "진행" });
        if (!d) return;
        const result = await request("admin.day", d);
        ui.notifications.info(`${result.day}일차가 되었습니다. 처리 ${result.log.length}건`);
      },
      export: async () => {
        const d = await formDialog("Export", formFields([["records", "진행 기록 포함 (일차, 대출, 대여, 신용)", "check"]], { records: false }), { ok: "내보내기" });
        if (!d) return;
        const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
        save(JSON.stringify(exportData(d), null, 2), "application/json", `npc-services-${game.world.id}.json`);
      },
      import: async () => {
        const d = await formDialog("Import", `<div class="npcs-field"><label>JSON 파일</label><input type="file" accept=".json,application/json" data-file></div>
          ${formFields([["mode", "방식", "select", "", { merge: "병합 (같은 ID는 덮어씀)", replace: "전체 교체 (현재 서비스·콘텐츠 삭제)" }], ["records", "파일의 진행 기록으로 교체 (같은 월드의 백업일 때만)", "check"]], { mode: "merge" })}`, {
          ok: "가져오기", collect: root => ({ ...readForm(root), file: root.querySelector("[data-file]").files[0] })
        });
        if (!d) return;
        if (!d.file) throw new Error("파일을 선택하세요.");
        let data;
        try { data = JSON.parse(await d.file.text()); } catch { throw new Error("JSON을 읽을 수 없습니다."); }
        validateImport(data);
        const result = await request("admin.import", { data, mode: d.mode, records: d.records });
        ui.notifications.info(`서비스 ${result.imported}개를 가져왔습니다.`);
        if (result.skipped.length) ui.notifications.warn(`같은 NPC를 찾지 못해 건너뜀: ${result.skipped.join(", ")}`);
      },
      loanGm: async el => {
        const { op, id } = el.dataset;
        let dueDay;
        if (op === "due") {
          const loan = getState().loans.find(l => l.id === id);
          const d = await formDialog("기한 변경", formFields([["dueDay", "상환 기한(일차)", "number"]], loan));
          if (!d) return;
          dueDay = d.dueDay;
        } else if (!(await confirmDialog("확인", { default: "이 대출을 지금 연체 처리할까요?", forgive: "이 대출을 탕감할까요?", delete: "이 기록을 삭제할까요?" }[op]))) return;
        await request("loan.gm", { loanId: id, op, dueDay });
      },
      rentalReturn: el => request("rental.return", { rentalId: el.dataset.id }),
      rentalDelete: el => request("rental.delete", { rentalId: el.dataset.id }),
      karmaActor(el) { this.karmaActor = el.value; this.render(); },
      setKarma(el) { return request("faith.devotion", { actorId: this.karmaActor, deityId: el.dataset.id, set: num(el.value), reason: "GM 조정" }); },
      setImpression(el) { return request("talk.impression", { actorId: this.karmaActor, npcId: el.dataset.id, value: num(el.value) }); },
      setCredit(el) { return request("admin.credit", { actorId: this.karmaActor, kind: el.dataset.kind, key: el.dataset.id, value: num(el.value) }); },
      async addCredit() {
        const npcs = game.actors.filter(a => a.type === "npc");
        const d = await formDialog("신용 지정", formFields([["key", "NPC", "select", "", Object.fromEntries(npcs.map(a => [a.id, a.name]))], ["value", "신용 점수", "number"]], { key: npcs[0]?.id, value: 10 }));
        if (d?.key) await request("admin.credit", { actorId: this.karmaActor, kind: "npc", key: d.key, value: d.value, withGroup: true });
      },
      async saveSettings() {
        const root = this.element.querySelector(".npcs-settings");
        await request("admin.config", { config: readForm(root) });
        await request("admin.setDay", { day: num(root.querySelector("[data-day]").value, 1) });
        ui.notifications.info("설정을 저장했습니다.");
      },
      async resetSettings() {
        if (!(await confirmDialog("기본값 복원", "설정을 기본값으로 되돌릴까요?"))) return;
        await request("admin.config", { config: DEFAULT_SETTINGS });
        this.render();
      }
    };
  }
}

let manager;
export function openManager() {
  if (!game.user.isGM) return;
  manager ??= new ManagerApp();
  manager.render({ force: true });
  return manager;
}
