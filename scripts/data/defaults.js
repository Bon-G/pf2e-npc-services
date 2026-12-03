export const TYPES = {
  loan: { label: "대출", icon: "fa-sack-dollar" },
  rental: { label: "대여", icon: "fa-box-open" },
  blessing: { label: "축복 (해주 포함)", icon: "fa-hands-praying" },
  uncurse: { label: "저주 해주 전용", icon: "fa-hand-sparkles" },
  fortune: { label: "운세", icon: "fa-eye" },
  harrow: { label: "해로우 카드", icon: "fa-clone" }
};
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
    ["uncurse", "저주 해주 제공", "check"], ...UNCURSE_FIELDS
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
    uncurse: true, uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100
  },
  uncurse: { uncurseBonus: 0, uncurseFixed: -1, uncurseCostPct: 100 },
  fortune: { price: 1, changePrice: 5, effectChance: 30, days: 1, game: "crystal" },
  harrow: { price: 5, perDay: 1, draw: 1, applyAll: false, major: true, minor: false, custom: false, days: 1, secret: false }
};

export const SETTING_FIELDS = [
  ["h", "일일 무료 축복"],
  ["freeScope", "무료 축복 횟수 기준", "select", "", { pc: "PC당 하루 1회", npc: "PC당 NPC마다 하루 1회" }],
  ["upUnlock", "상위 단계 해금 카르마", "text", "2·3·4·5단계 순"],
  ["upChance", "카르마 1000일 때 상위 단계 확률(%)", "text", "2·3·4·5단계 순. 카르마에 비례해 줄어듭니다."],
  ["maxBlessings", "PC가 동시에 유지할 수 있는 축복 수", "number", "넘으면 오래된 축복부터 사라집니다."],
  ["offerKarma", "봉헌 시 카르마 증가", "number"], ["paidKarma", "유료 축복 시 카르마 증가", "number"],
  ["h", "저주"],
  ["curseEnabled", "하루 시작 시 저주 판정", "check"],
  ["curseTiers", "저주 단계 기준(음수 카르마의 절댓값)", "text", "1·2·3·4·5단계 시작값"],
  ["curseChance", "단계별 저주 발생 확률(%)", "text", "1~5단계 순"],
  ["curseDays", "저주 지속(일)", "number", "0이면 해주하기 전까지 지속"],
  ["h", "해주"],
  ["uncurseCosts", "PC 레벨별 해주 비용(GP)", "text", "1~20레벨 순, 쉼표 구분"],
  ["uncurseBase", "NPC와 저주의 레벨이 같을 때 성공률(%)", "number"],
  ["uncurseStep", "레벨 차이 1당 성공률 변화(%)", "number"],
  ["uncurseMin", "최소 성공률(%)", "number"], ["uncurseMax", "최대 성공률(%)", "number"],
  ["uncurseAny", "플레이어가 저주로 인식되지 않은 효과도 선택 가능", "check", "기본은 끔: 저주 특성, 이름의 '저주/curse', GM 표시만 선택 가능"],
  ["h", "기타"],
  ["gmSeesFortune", "GM에게도 운세 결과 표시", "check"],
  ["gmSheetShift", "GM은 Shift+더블클릭으로 NPC 시트 열기", "check"]
];

export const DEFAULT_SETTINGS = {
  freeScope: "pc", upUnlock: "1,200,400,600", upChance: "40,25,15,8", maxBlessings: 1, offerKarma: 20, paidKarma: 5,
  curseEnabled: true, curseTiers: "1,200,400,600,800", curseChance: "10,20,30,45,60", curseDays: 0,
  uncurseCosts: "5,8,12,18,30,45,65,90,125,180,250,350,500,750,1100,1700,2600,4200,7000,12000",
  uncurseBase: 60, uncurseStep: 8, uncurseMin: 5, uncurseMax: 95, uncurseAny: false,
  gmSeesFortune: true, gmSheetShift: true
};

export const defaultTemplates = () => Object.keys(TYPES).map(type => ({
  id: `default-${type}`, type, name: `기본 ${TYPES[type].label}`, config: structuredClone(DEFAULT_CONFIGS[type]), builtin: true
}));
