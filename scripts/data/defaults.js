export const TYPES = {
  loan: { label: "대출 (모험가 조합에 통합)", icon: "fa-sack-dollar", hidden: true },
  rental: { label: "대여 (모험가 조합에 통합)", icon: "fa-box-open", hidden: true },
  blessing: { label: "사제 (축복·저주 해주·개종)", icon: "fa-hands-praying" },
  uncurse: { label: "저주 해주 (사제에 통합)", icon: "fa-hand-sparkles", hidden: true },
  fortune: { label: "운세", icon: "fa-eye" },
  harrow: { label: "해로우 카드", icon: "fa-clone" },
  mage: { label: "마법사 (주문 걸기·가르치기)", icon: "fa-hat-wizard" },
  adventurer: { label: "모험가 (아이템 교환)", icon: "fa-compass" },
  merchant: { label: "희귀 상인 (영구 수정치·제거 물약)", icon: "fa-gem" },
  devotee: { label: "헌신자 (헌신 피트 교습)", icon: "fa-graduation-cap" },
  informant: { label: "정보상 (소문·정보)", icon: "fa-user-secret" },
  guild: { label: "모험가 조합 (대출·대여·멤버십)", icon: "fa-id-card" },
  smith: { label: "대장장이 (강화)", icon: "fa-hammer", requires: "pf2e-action-forge" }
};
/** 다른 모듈이 필요한 서비스는 그 모듈이 켜져 있을 때만 쓸 수 있습니다. */
export const typeAvailable = t => { const r = TYPES[t]?.requires; return !r || !!globalThis.game?.modules?.get(r)?.active; };
export const availableTypes = () => Object.fromEntries(Object.entries(TYPES).filter(([k, v]) => !v.hidden && typeAvailable(k)));
export const TRADITIONS = { any: "제한 없음", arcane: "비전", divine: "신성", occult: "오컬트", primal: "원시" };
export const RARITY_LIMITS = { common: "일반만", uncommon: "비범까지", rare: "희귀까지" };
export const LOAN_KINDS = { normal: "일반 대출", collateral: "담보 대출", credit: "신용 대출" };
export const GAMES = { crystal: "수정구", teacup: "찻잔", star: "별똥별" };

// 입력 화면 정의: [키, 이름, 종류, 도움말, 선택지]
const UNCURSE_FIELDS = [
  ["uncurseBonus", "해주 성공률 보정(%)", "number", "기본 성공률에 더합니다."],
  ["uncurseFixed", "해주 성공률 고정(%)", "number", "0 이상이면 NPC 레벨 계산 대신 이 값을 씁니다. -1은 사용 안 함."],
  ["uncurseCostPct", "해주 비용 배율(%)", "number"]
];
export const SERVICE_FIELDS = {
  loan: [
    ["normal", "일반 대출 사용", "check"], ["collateral", "담보 대출 사용", "check"], ["credit", "신용 대출 사용", "check"],
    ["days", "상환 기간(일)", "number"], ["interest", "이자(%)", "number"],
    ["normalMax", "일반 대출 한도(GP)", "number", "미상환 원금 합계 기준"],
    ["collateralPct", "담보 대출 비율(%)", "number", "아이템 가치 대비 빌려주는 금액. 100을 넘으면 아이템 가치보다 많이 빌려줍니다."],
    ["creditTable", "신용 대출 한도표", "area", "한 줄에 '필요 신용:한도GP'"],
    ["penaltyName", "연체 페널티 이름", "text"],
    ["penaltyCount", "연체 시 페널티를 받는 무작위 기술 수", "number", "기한까지 상환하지 못하면 무작위 기술 N개에 감소를 받습니다. 계약서(인베스트 1칸)가 함께 만들어지며 완납 시 사라집니다."],
    ["penaltyAmount", "연체 기술 감소량", "number"],
    ["penalty", "연체 시 추가 페널티 효과(선택)", "effect", "무작위 기술 페널티에 더해 부과할 효과. 비워 두면 없음"],
    ["creditGain", "기한 내 상환 시 신용 증가", "number"], ["creditLoss", "연체 시 신용 하락", "number"]
  ],
  rental: [
    ["feePct", "대여료(아이템 가치의 %)", "number"], ["days", "대여 기간(일)", "number"],
    ["creditGain", "조기 반납 시 신용 증가", "number"],
    ["creditTable", "신용별 대여 제한표", "area", "한 줄에 '필요 신용:최대 아이템 레벨:최대 희귀도(common/uncommon/rare/unique)'"]
  ],
  blessing: [
    ["free", "일일 무료 축복 제공", "check"], ["allowOwn", "플레이어 자신의 신앙 축복 허용", "check"],
    ["paid", "유료 축복 단계별 가격(GP)", "text", "2·3·4·5단계 순, 쉼표 구분. 0은 판매 안 함"],
    ["paidDays", "축복 지속(일)", "number"], ["extendPrice", "1일 연장 가격(GP, 단계당)", "number"],
    ["offering", "성물·신앙 아이템 봉헌 허용", "check"],
    ["offeringTable", "봉헌 가치별 단계", "area", "한 줄에 '최소 아이템 가치GP:축복 단계:성물 획득 확률%'"],
    ["paidRelicChance", "유료 축복 시 성물 획득 확률(%)", "number"],
    ["relicWeights", "획득 성물 등급 가중치", "text", "일반,유물,전설,신화"],
    ["uncurse", "저주 해주 제공", "check"], ...UNCURSE_FIELDS,
    ["convert", "신앙 변경(개종) 제공", "check", "PC가 이 NPC의 신앙으로 바꿉니다. 이전 신앙도의 절반이 새 신앙도로 옮겨지고 이전 신앙도는 사라집니다. 클레릭 등은 도메인 포커스 주문도 새 신앙의 것으로 고릅니다."],
    ["convertPrice", "신앙 변경 헌금(GP)", "number"]
  ],
  uncurse: UNCURSE_FIELDS,
  fortune: [
    ["price", "운세 가격(GP)", "number"], ["changePrice", "운세 변경 가격(GP)", "number"],
    ["effectChance", "효과 발생 확률(%)", "number"], ["days", "효과 지속(일)", "number"],
    ["game", "미니게임", "select", "", GAMES]
  ],
  harrow: [
    ["price", "점술 가격(GP)", "number"], ["perDay", "PC당 하루 횟수", "number"],
    ["draw", "뽑는 카드 수", "select", "", { 1: "1장", 3: "3장 (과거·현재·미래)" }],
    ["applyAll", "3장 모두의 효과 적용", "check", "끄면 '현재' 카드만 적용"],
    ["major", "메이저 카드 사용", "check"], ["minor", "마이너 카드 사용", "check"], ["custom", "커스텀 카드 사용", "check"],
    ["days", "효과 지속(일)", "number"], ["secret", "결과를 소유자와 GM에게만 공개", "check"]
  ],
  mage: [
    ["cast", "주문 걸어주기 제공", "check"], ["teach", "주문 가르쳐주기 제공", "check"],
    ["tradition", "다루는 전통", "select", "이 전통의 주문만 걸어주거나 가르칩니다.", TRADITIONS],
    ["maxRarity", "다루는 희귀도", "select", "", RARITY_LIMITS],
    ["maxRank", "다룰 수 있는 최대 랭크", "number", "-1이면 NPC 레벨로 계산(레벨의 절반, 올림)"],
    ["castTable", "랭크별 걸어주기 가격(GP)", "area", "한 줄에 '랭크:GP' (0은 캔트립). 기본값은 주문 두루마리 가격입니다."],
    ["teachMult", "가르치기 가격 배율", "number", "걸어주기 가격에 곱합니다."],
    ["dailyLimit", "PC당 하루 이용 횟수", "number", "걸어주기와 가르치기를 합친 횟수. 0이면 제한 없음"]
  ],
  merchant: [
    ["perPc", "PC당 같은 상품 보유 한도", "number", "상품 목록은 서비스 창의 'GM: 상품 편집'에서 만듭니다."]
  ],
  devotee: [
    ["pool", "가르칠 헌신 목록", "area", "한 줄에 하나(영문 피트 이름 일부, 예: Duelist). 비우면 NPC 액터 이름을 씁니다."],
    ["rotateDays", "교체 주기(일)", "number", "이 일수마다 목록의 다음 헌신으로 바뀝니다."],
    ["priceGp", "수업료(GP)", "number"], ["minLevel", "최소 캐릭터 레벨", "number", "헌신 피트는 보통 2레벨부터입니다."],
    ["minAbility", "능력치 전제조건", "area", "한 줄에 '능력:수정치' 예) str:2"],
    ["minSkill", "기술 전제조건", "area", "한 줄에 '기술:숙련도' 예) athletics:trained"],
    ["faith", "신앙 전제조건", "text", "신앙 ID를 쉼표로 (비우면 제한 없음). 예) sarenrae,iomedae"]
  ],
  smith: [
    ["h", "제공하는 강화"],
    ["kindAction", "액션 부여", "check", "재료의 액션을 대상에 부여(같은 액션이면 사용 횟수 +1)"],
    ["kindTune", "아이템 조정", "check", "부여된 효과의 DC +1"],
    ["kindDura", "내구도 강화", "check", "내구도(최대 HP) +10%"],
    ["kindHard", "경도 강화", "check", "경도 +1"],
    ["h", "성공률 (액션 부여)"],
    ["baseChance", "기본 성공률(%)", "number", "성공률 = 기본 + NPC 레벨 보정 - 대상의 액션 수 감점 - 재료 레벨 감점 - 레벨 초과 감점 + 촉매"],
    ["npcLevelBonus", "NPC 레벨 1당 성공률 증가(%p)", "number"],
    ["perActionPenalty", "대상에 이미 부여된 액션 1개당 감소(%p)", "number", "같은 액션을 한 번 더 부여하는 경우도 부여된 액션 수에 포함됩니다."],
    ["catalystLevelPenalty", "재료 레벨 1당 감소(%p)", "number"],
    ["overLevelPenalty", "재료가 대상보다 높은 레벨일 때, 차이 1당 추가 감소(%p)", "number"],
    ["h", "성공률 (조정·내구도·경도)"],
    ["statBase", "기본 성공률(%)", "number", "조정·내구도·경도 강화 전용. 액션 강화·강화 단계와 별개이며 훨씬 쉽습니다. 성공률 = 기본 + NPC 레벨 보정 - 아이템 레벨 감점 + 촉매"],
    ["statLevelPenalty", "아이템 레벨 1당 감소(%p)", "number"],
    ["minChance", "최소 성공률(%)", "number"], ["maxChance", "최대 성공률(%)", "number"],
    ["h", "대성공·실패"],
    ["greatChance", "성공 중 대성공 확률(%p)", "number", "전체 굴림에서 대성공이 나올 확률입니다. 대성공: 피해 +1(무기), 액션 횟수 +1 추가, 낮은 효과 DC를 캐릭터 DC로, 내구도 증가 등"],
    ["durabilityPct", "내구도 증감 비율(%)", "number"],
    ["critShare", "실패 중 대실패 비율(%)", "number", "실패 확률 중 이 비율이 대실패가 됩니다."],
    ["tierPenalty", "강화 단계당 성공률 감점(%p, 액션 강화만)", "number", "3단계(보라)부터 단계마다 이만큼 성공률이 내려갑니다. (9단계면 7단계분)"],
    ["downgradeChance", "강화 단계 하락 확률(%)", "number", "6단계(초록)에서 7단계로 가려다 실패한 경우를 포함해, 6단계 이상 아이템이 실패·대실패하면 이 확률로 단계가 1 내려가고 부여된 행동 하나의 횟수가 1 줄어듭니다(0이 되면 행동 제거)."],
    ["destroyOnCrit", "(액션 부여) 대실패 시 대상 아이템 파괴", "check", "끄면 대실패도 재료만 잃습니다. 조정·내구도·경도 대실패는 수치만 감소하며 파괴되지 않습니다."],
    ["h", "비용"],
    ["feeActionPct", "액션 강화 수수료(아이템 가치의 %)", "number", "대상 아이템의 가치를 기준으로 합니다."],
    ["feeTunePct", "아이템 조정 수수료(아이템 가치의 %)", "number"],
    ["feeDuraPct", "내구도 강화 수수료(아이템 가치의 %)", "number"],
    ["feeHardPct", "경도 강화 수수료(아이템 가치의 %)", "number"],
    ["tierValuePct", "강화 단계당 아이템 가치 증가(%)", "number", "액션 강화로 오른 단계마다 아이템 가치를 이만큼(%) 더 높게 쳐서 수수료를 계산합니다. (1단계 기준, 3단계면 2단계분)"],
    ["dailyLimit", "PC당 하루 강화 횟수", "number", "0이면 제한 없음"],
    ["h", "이스터에그(%)"],
    ["miracleChance", "기적의 빛 확률", "number", "망치질 한 번에 눈부신 빛이 나며 확률과 상관없이 성공합니다."],
    ["frenzyChance", "난타(대성공) 확률", "number", "엄청난 속도로 가속하며 난타합니다. 판정과 상관없이 대성공으로 처리합니다."],
    ["hammerEggChance", "특별 망치 등장 확률", "number", "기본 망치 대신 숨겨진 여섯 종 중 하나가 나옵니다(연출만 바뀝니다)."],
    ["failEggChance", "실패 이스터에그 확률", "number", "실패했을 때 아이템이 걸어 나가거나, 망치가 미끄러지는 연출이 나옵니다(연출만 바뀝니다)."]
  ],
  guild: [
    ["ranks", "멤버십 등급표", "area", "한 줄에 '필요 신용:등급명:물약:물약 수(1~3):구조 확률%:구조대:소모품 혜택'. 물약은 minor/lesser/moderate/greater/major(최하급~최상급), 구조대는 basic/pro/elite(기본/전문/특급), 소모품 혜택은 none/random/choose(없음/무작위/지정). 신용은 이 NPC(또는 같은 그룹)에 대한 신용이며, 가장 낮은 등급의 필요 신용보다 낮으면 조합원이 아닙니다."]
  ],
  informant: [
    ["h", "정보 출처"],
    ["scenes", "정보를 파는 장면", "scenes", "장면을 끌어다 놓으면 그 장면 안의 액터·오브젝트(메모)가 정보의 소재가 됩니다. 비워 두면 현재 활성 장면을 씁니다."],
    ["includeHidden", "숨겨진 토큰도 소재로 사용", "check"],
    ["includeNotes", "장면의 메모(노트)도 소재로 사용", "check"],
    ["h", "정보 제공 방식"],
    ["newsOn", "신문사 방식", "check", "정리된 기사. 단서 2개."], ["feeNews", "신문사 가격(GP)", "number"],
    ["tavernOn", "술집 방식", "check", "취객의 헛소리. 단서 1개."], ["feeTavern", "술집 가격(GP)", "number"],
    ["alleyOn", "뒷골목 방식", "check", "은밀한 귀띔. 단서 3개, 행운·불운 확률 1.5배."], ["feeAlley", "뒷골목 가격(GP)", "number"],
    ["h", "행운·불운 소식"],
    ["fortuneChance", "행운/불운 소식 확률(%)", "number", "소식이 효과를 띠면 하루 동안 관련 기술 판정을 두 번 굴립니다."],
    ["goodShare", "그중 행운(긍정) 비율(%)", "number", "행운: 두 번 굴려 높은 값 / 불운: 두 번 굴려 낮은 값"],
    ["dailyLimit", "PC당 하루 구매 횟수", "number", "0이면 제한 없음"]
  ],
  adventurer: [
    ["count", "하루에 제시하는 아이템 수", "number"],
    ["minRarity", "제시하는 아이템의 최소 희귀도", "select", "NPC 소지품 중에서 고릅니다.", { uncommon: "비범 이상", rare: "희귀 이상" }]
  ]
};

export const DEFAULT_CONFIGS = {
  loan: {
    normal: true, collateral: true, credit: true, days: 7, interest: 10, normalMax: 100, collateralPct: 120,
    creditTable: "10:20\n25:50\n50:150\n100:500\n200:1500\n400:5000\n700:20000",
    penaltyName: "연체자의 낙인", penaltyCount: 1, penaltyAmount: 1, penalty: "", creditGain: 10, creditLoss: 25
  },
  rental: { feePct: 10, days: 3, creditGain: 5, creditTable: "0:2:common\n10:4:common\n25:6:uncommon\n50:9:uncommon\n100:12:rare\n250:16:rare\n500:25:unique" },
  blessing: {
    free: true, allowOwn: true, paid: "15,60,200,700", paidDays: 1, extendPrice: 5, offering: true,
    offeringTable: "0:2:0\n10:3:5\n100:4:15\n1000:5:30", paidRelicChance: 3, relicWeights: "80,15,4,1",
    uncurse: true, uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100, convert: true, convertPrice: 100
  },
  uncurse: { uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100 },
  fortune: { price: 1, changePrice: 5, effectChance: 30, days: 1, game: "crystal" },
  mage: { cast: true, teach: true, tradition: "arcane", maxRarity: "common", maxRank: -1, castTable: "0:3\n1:4\n2:12\n3:30\n4:70\n5:150\n6:300\n7:700\n8:1500\n9:5000\n10:8000", teachMult: 5, dailyLimit: 3 },
  adventurer: { count: 3, minRarity: "uncommon" },
  guild: { ranks: "0:신입 모험가:minor:1:10:basic:none\n25:정식 모험가:lesser:1:10:basic:random\n50:숙련 모험가:moderate:2:20:pro:random\n150:정예 모험가:greater:2:20:pro:choose\n400:영웅 모험가:major:3:25:elite:choose" },
  informant: { scenes: "[]", includeHidden: true, includeNotes: true, newsOn: true, feeNews: 5, tavernOn: true, feeTavern: 2, alleyOn: true, feeAlley: 15, fortuneChance: 10, goodShare: 50, dailyLimit: 3 },
  smith: { baseChance: 80, npcLevelBonus: 1, perActionPenalty: 12, catalystLevelPenalty: 2, overLevelPenalty: 6, minChance: 5, maxChance: 95, critShare: 25, destroyOnCrit: true, feeActionPct: 20, feeTunePct: 50, feeDuraPct: 10, feeHardPct: 50, tierValuePct: 20, dailyLimit: 3, miracleChance: 3, frenzyChance: 1, hammerEggChance: 15, failEggChance: 20, kindAction: true, kindTune: true, kindDura: true, kindHard: true, tierPenalty: 5, downgradeChance: 50, statBase: 95, statLevelPenalty: 2, greatChance: 8, durabilityPct: 10 },
  merchant: { perPc: 1, products: [], purifier: { on: true, name: "제거 물약", gp: 300, credit: 0 } },
  devotee: { pool: "", rotateDays: 7, priceGp: 500, minLevel: 2, minAbility: "", minSkill: "", faith: "" },
  harrow: { price: 5, perDay: 1, draw: 1, applyAll: false, major: true, minor: false, custom: false, days: 1, secret: false }
};

export const SETTING_FIELDS = [
  ["h", "일일 무료 축복"],
  ["freeScope", "무료 축복 횟수 기준", "select", "", { pc: "PC당 하루 1회", npc: "PC당 NPC마다 하루 1회" }],
  ["upUnlock", "상위 단계 해금 신앙도", "text", "2·3·4·5단계 순"],
  ["upChance", "신앙도 1000일 때 상위 단계 확률(%)", "text", "2·3·4·5단계 순. 신앙도에 비례해 늘어나지만, 어떤 신앙도에서도 1단계가 가장 잘 나오도록 합계가 자동으로 조절됩니다."],
  ["maxBlessings", "PC가 동시에 유지할 수 있는 축복 수", "number", "넘으면 오래된 축복부터 사라집니다."],
  ["offerKarma", "봉헌 시 신앙도 증가", "number"], ["paidKarma", "유료 축복 시 신앙도 증가", "number"],
  ["h", "저주"],
  ["curseEnabled", "하루 시작 시 저주 판정", "check"],
  ["curseTiers", "저주 단계 기준(음수 신앙도의 절댓값)", "text", "1·2·3·4·5단계 시작값"],
  ["curseChance", "단계별 저주 발생 확률(%)", "text", "1~5단계 순"],
  ["curseDays", "저주 지속(일)", "number", "0이면 해주하기 전까지 지속"],
  ["h", "해주"],
  ["uncurseCosts", "PC 레벨별 해주 비용(GP)", "text", "1~20레벨 순, 쉼표 구분"],
  ["uncurseBase", "NPC와 저주의 레벨이 같을 때 성공률(%)", "number"],
  ["uncurseStep", "레벨 차이 1당 성공률 변화(%)", "number"],
  ["uncurseMin", "최소 성공률(%)", "number"], ["uncurseMax", "최대 성공률(%)", "number"],
  ["uncurseAny", "플레이어가 저주로 인식되지 않은 효과도 선택 가능", "check", "기본은 끔: 저주 특성, 이름의 '저주/curse', GM 표시만 선택 가능"],
  ["h", "대화"],
  ["talkRange", "대화 가능 거리(칸)", "number", "1 = 토큰이 맞닿아 있어야 함, 2 = 한 칸 떨어져도 가능"],
  ["gmIgnoreRange", "GM은 거리 제한 없이 대화", "check"],
  ["eavesdropRange", "엿듣기·추천이 가능한 거리(칸)", "number", "NPC 토큰과 내 캐릭터 토큰 사이. 0이면 제한 없음. GM은 항상 가능합니다."],
  ["h", "인상도·상황"],
  ["situation", "현재 상황(외부적 요인)", "select", "NPC 설정에서 NPC마다 따로 정할 수도 있습니다.", { normal: "평범함", good: "호재", bad: "흉재" }],
  ["situationPrice", "상황별 서비스 가격 배율(%)", "text", "호재, 평범함, 흉재 순"],
  ["impressionFreeMax", "인상도 100일 때 서비스 무료 확률(%)", "number", "인상도에 비례합니다. 대출은 제외"],
  ["impressionPerUse", "서비스 이용 시 인상도 증가(하루 1회)", "number"],
  ["hostileImpression", "적대 신앙임을 알게 됐을 때 인상도 감소", "number"],
  ["h", "가벼운 대화"],
  ["chatDailyLimit", "PC가 NPC마다 하루에 할 수 있는 가벼운 대화 횟수", "number", "0이면 제한 없음. 넘기면 거절·조언·안부 대사가 나옵니다."],
  ["chatWeights", "대화 종류 확률 가중치", "text", "일반 대화, 사소한 의뢰, 신앙 대화 순. 불가능한 종류는 제외됩니다."],
  ["chatPositive", "일반 대화 긍정 반응 확률(%)", "number"],
  ["chatImpressionChance", "긍정 반응 시 인상도 증가 확률(%)", "number"], ["chatImpressionGain", "인상도 증가량", "number"],
  ["chatDevotionChance", "신앙 대화 긍정 시 신앙도 증가 확률(%)", "number"], ["chatDevotionGain", "신앙도 증가량", "number"], ["chatDevotionLoss", "신앙 대화 부정 시 신앙도 감소량", "number"],
  ["errandImpression", "사소한 의뢰 완료 시 인상도 증가", "number"],
  ["questModuleId", "퀘스트 모듈 ID", "text", "비워 두면 자동으로 찾습니다."],
  ["h", "아이템 제공"],
  ["giftDaily", "PC가 NPC마다 하루에 줄 수 있는 선물 수", "number"],
  ["giftCredit", "직업에 맞는 선물: 신용 증가", "number"], ["giftImpression", "성격에 맞는 선물: 인상도 증가", "number"], ["giftDevotion", "신앙에 맞는 선물: 신앙도 증가", "number"],
  ["h", "색다른 화제"],
  ["eventChance", "PC가 NPC마다 하루에 한 번 등장할 확률(%)", "number"],
  ["eventNormal", "일반적인 대답의 긍정 확률(%)", "number"], ["eventRisky", "무리한 대답의 긍정 확률(%)", "number"], ["riskyPenalty", "무리한 대답 실패 시 인상도 감소", "number"],
  ["eventDcAdjust", "전문적인 대답 DC 보정", "number", "PC 레벨의 표준 DC에 더합니다."],
  ["eventRewards", "보상 가중치", "text", "무료 서비스, 상위 보상, 골드, 신앙 아이템 순"],
  ["eventGoldPct", "골드 보상(PC 레벨의 파티 화폐 보상 대비 %)", "number"],
  ["eventRelicWeights", "신앙 아이템 등급 가중치", "text", "일반, 유물, 전설, 신화 순"],
  ["h", "기타"],
  ["gmSeesFortune", "GM에게도 운세 결과 표시", "check"]
];

export const DEFAULT_SETTINGS = {
  freeScope: "pc", upUnlock: "1,200,400,600", upChance: "20,12,7,3", maxBlessings: 1, offerKarma: 20, paidKarma: 5,
  curseEnabled: true, curseTiers: "1,200,400,600,800", curseChance: "10,20,30,45,60", curseDays: 0,
  uncurseCosts: "5,8,12,18,30,45,65,90,125,180,250,350,500,750,1100,1700,2600,4200,7000,12000",
  uncurseBase: 60, uncurseStep: 8, uncurseMin: 5, uncurseMax: 95, uncurseAny: false,
  gmSeesFortune: true, talkRange: 1, gmIgnoreRange: true, eavesdropRange: 6,
  situation: "normal", situationPrice: "90,100,125", impressionFreeMax: 30, impressionPerUse: 1, hostileImpression: 3,
  chatDailyLimit: 1, chatWeights: "50,25,25", chatPositive: 60, chatImpressionChance: 35, chatImpressionGain: 1, chatDevotionChance: 30, chatDevotionGain: 2, chatDevotionLoss: 2,
  errandImpression: 8, questModuleId: "", giftDaily: 3, giftCredit: 3, giftImpression: 3, giftDevotion: 3,
  eventChance: 25, eventNormal: 55, eventRisky: 20, riskyPenalty: 5, eventDcAdjust: 0, eventRewards: "30,30,25,15", eventGoldPct: 10, eventRelicWeights: "80,15,4,1"
};

export const defaultTemplates = () => [
  ...Object.keys(TYPES).filter(type => !TYPES[type].hidden).map(type => ({
    id: `default-${type}`, type, name: `기본 ${TYPES[type].label.replace(/ \(.*\)$/, "")}`, config: structuredClone(DEFAULT_CONFIGS[type]), builtin: true
  })),
]; 

/* ---------- 모험가 조합: 대출·대여·멤버십을 한 서비스로 묶습니다 ---------- */
export const GUILD_SUB = { loan: "loan_", rental: "rental_" };
const prefixed = (type, title) => [["h", title], ...SERVICE_FIELDS[type].map(([k, label, ...rest]) => [GUILD_SUB[type] + k, label, ...rest])];
const prefixedDefaults = type => Object.fromEntries(Object.entries(DEFAULT_CONFIGS[type]).map(([k, v]) => [GUILD_SUB[type] + k, structuredClone(v)]));
/** 적정 재산: PF2e 캐릭터 레벨별 총 재산(GP) */
export const WEALTH_TABLE = "1:175\n2:300\n3:500\n4:850\n5:1350\n6:2000\n7:2900\n8:4000\n9:5700\n10:8000\n11:11500\n12:16500\n13:25000\n14:36500\n15:54500\n16:82500\n17:128000\n18:208000\n19:355000\n20:490000";
const guildRanks = DEFAULT_CONFIGS.guild.ranks;
SERVICE_FIELDS.guild = [
  ["h", "멤버십"],
  ["memberFeePct", "회비(캐릭터 적정 재산의 %)", "number", "가입할 때와 기간이 끝날 때마다 캐릭터 개인의 적정 재산(레벨별 표) 중 이 비율을 냅니다. 낼 수 없으면 자동 탈퇴됩니다."],
  ["memberDays", "회비 납부 주기(일)", "number"],
  ["wealthTable", "레벨별 적정 재산표(GP)", "area", "한 줄에 '레벨:GP'"],
  ["ranks", "신용 등급표", "area", "한 줄에 '필요신용:등급명:물약(minor|lesser|moderate|greater|major):물약 수(1~3):구조확률%:구조대(basic|pro|elite):소모품 혜택(none|random|choose)'"],
  ...prefixed("loan", "대출"),
  ...prefixed("rental", "대여")
];
DEFAULT_CONFIGS.guild = { memberFeePct: 10, memberDays: 30, wealthTable: WEALTH_TABLE, ranks: guildRanks, ...prefixedDefaults("loan"), ...prefixedDefaults("rental"), rental_items: [] };
