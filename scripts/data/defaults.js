export const TYPES = {
  loan: { label: "대출", icon: "fa-sack-dollar" },
  rental: { label: "대여", icon: "fa-box-open" },
  blessing: { label: "축복 (해주 포함)", icon: "fa-hands-praying" },
  uncurse: { label: "저주 해주 전용", icon: "fa-hand-sparkles" },
  fortune: { label: "운세", icon: "fa-eye" },
  harrow: { label: "해로우 카드", icon: "fa-clone" },
  mage: { label: "마법사 (주문 걸기·가르치기)", icon: "fa-hat-wizard" },
  adventurer: { label: "모험가 (아이템 교환)", icon: "fa-compass" },
  merchant: { label: "희귀 상인 (영구 수정치·제거 물약)", icon: "fa-gem" },
  devotee: { label: "헌신자 (헌신 피트 교습)", icon: "fa-graduation-cap" }
};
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
    ["penalty", "연체 페널티 효과", "effect", "일반·신용 대출 연체 시 부과"],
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
  adventurer: [
    ["count", "하루에 제시하는 아이템 수", "number"],
    ["minRarity", "제시하는 아이템의 최소 희귀도", "select", "NPC 소지품 중에서 고릅니다.", { uncommon: "비범 이상", rare: "희귀 이상" }]
  ]
};

export const DEFAULT_CONFIGS = {
  loan: {
    normal: true, collateral: true, credit: true, days: 7, interest: 10, normalMax: 100, collateralPct: 120,
    creditTable: "10:20\n25:50\n50:150\n100:500\n200:1500\n400:5000\n700:20000",
    penaltyName: "연체자의 낙인", penalty: "상태 외교 -1, 상태 사회학 -1", creditGain: 10, creditLoss: 25
  },
  rental: { feePct: 10, days: 3, creditGain: 5, creditTable: "0:2:common\n10:4:common\n25:6:uncommon\n50:9:uncommon\n100:12:rare\n250:16:rare\n500:25:unique" },
  blessing: {
    free: true, allowOwn: true, paid: "15,60,200,700", paidDays: 1, extendPrice: 5, offering: true,
    offeringTable: "0:2:0\n10:3:5\n100:4:15\n1000:5:30", paidRelicChance: 3, relicWeights: "80,15,4,1",
    uncurse: true, uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100, convert: false, convertPrice: 100
  },
  uncurse: { uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100 },
  fortune: { price: 1, changePrice: 5, effectChance: 30, days: 1, game: "crystal" },
  mage: { cast: true, teach: true, tradition: "arcane", maxRarity: "common", maxRank: -1, castTable: "0:3\n1:4\n2:12\n3:30\n4:70\n5:150\n6:300\n7:700\n8:1500\n9:5000\n10:8000", teachMult: 5, dailyLimit: 3 },
  adventurer: { count: 3, minRarity: "uncommon" },
  merchant: { perPc: 1, products: [], purifier: { on: true, name: "제거 물약", gp: 300, karma: 0, credit: 0 } },
  devotee: { pool: "", rotateDays: 7, priceGp: 500, minLevel: 2, minAbility: "", minSkill: "", faith: "" },
  harrow: { price: 5, perDay: 1, draw: 1, applyAll: false, major: true, minor: false, custom: false, days: 1, secret: false }
};

export const SETTING_FIELDS = [
  ["h", "일일 무료 축복"],
  ["freeScope", "무료 축복 횟수 기준", "select", "", { pc: "PC당 하루 1회", npc: "PC당 NPC마다 하루 1회" }],
  ["upUnlock", "상위 단계 해금 신앙도", "text", "2·3·4·5단계 순"],
  ["upChance", "신앙도 1000일 때 상위 단계 확률(%)", "text", "2·3·4·5단계 순. 신앙도에 비례해 줄어듭니다."],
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
  freeScope: "pc", upUnlock: "1,200,400,600", upChance: "40,25,15,8", maxBlessings: 1, offerKarma: 20, paidKarma: 5,
  curseEnabled: true, curseTiers: "1,200,400,600,800", curseChance: "10,20,30,45,60", curseDays: 0,
  uncurseCosts: "5,8,12,18,30,45,65,90,125,180,250,350,500,750,1100,1700,2600,4200,7000,12000",
  uncurseBase: 60, uncurseStep: 8, uncurseMin: 5, uncurseMax: 95, uncurseAny: false,
  gmSeesFortune: true, talkRange: 1, gmIgnoreRange: true, eavesdropRange: 6,
  situation: "normal", situationPrice: "90,100,125", impressionFreeMax: 30, impressionPerUse: 1, hostileImpression: 3,
  chatWeights: "50,25,25", chatPositive: 60, chatImpressionChance: 35, chatImpressionGain: 1, chatDevotionChance: 30, chatDevotionGain: 2, chatDevotionLoss: 2,
  errandImpression: 8, questModuleId: "", giftDaily: 3, giftCredit: 3, giftImpression: 3, giftDevotion: 3,
  eventChance: 25, eventNormal: 55, eventRisky: 20, riskyPenalty: 5, eventDcAdjust: 0, eventRewards: "30,30,25,15", eventGoldPct: 10, eventRelicWeights: "80,15,4,1"
};

export const defaultTemplates = () => [
  ...Object.keys(TYPES).map(type => ({
    id: `default-${type}`, type, name: `기본 ${TYPES[type].label}`, config: structuredClone(DEFAULT_CONFIGS[type]), builtin: true
  })),
  { id: "default-priest", type: "blessing", name: "기본 사제 (축복 + 신앙 변경)", config: { ...structuredClone(DEFAULT_CONFIGS.blessing), uncurse: true, convert: true }, builtin: true }
];
