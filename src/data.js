// 모든 숫자와 화면에 나오는 말. 숫자는 docs/plan.md의 표와 같다. 묻지 않고 바꾸지 않는다.
(function (root) {
  "use strict";
  const DATA = {
    version: 3, // 저장과 기록의 판 번호. 규칙이나 숫자가 바뀌면 올린다

    days: 20,
    startMoney: 30000,
    baseCost: 800, // 한 봉지 재료비

    seats: { max: 5, use: 4, rest: 1 },
    regular: { max: 60, turnedAway: 0.8, away: 0.9 },
    rush: { from: 16, guests: 1.2 }, // 대목

    places: {
      school: { name: "학교 앞", guests: 30, price: 0.85, cost: 1, spread: 0.15, regular: 0.25, line: "많이 오고 금방 단골이 됨. 싸게 팔림" },
      market: { name: "시장", guests: 22, price: 1, cost: 0.6, spread: 0.1, regular: 0.15, line: "재료가 쌈. 손님이 고름" },
      station: { name: "역 앞", guests: 22, price: 1.25, cost: 1, spread: 0.15, regular: 0.05, line: "비싸게 팔림. 지나가는 사람이라 단골이 잘 안 됨" },
      park: { name: "공원", guests: 21, price: 1.2, cost: 1, spread: 0.4, regular: 0.12, line: "어떤 날은 텅 비고 어떤 날은 줄을 섬" },
    },

    plainChance: 0.25,
    news: {
      plain: { name: "평소", school: 1, market: 1, station: 1, park: 1 },
      cold: { name: "한파", school: 1.4, market: 0.8, station: 1.6, park: 0.5 },
      train: { name: "지하철 지연", school: 1, market: 1, station: 2.4, park: 0.8 },
      snow: { name: "눈", school: 1.5, market: 0.7, station: 0.7, park: 2.4 },
      xmas: { name: "불빛 축제", school: 0.6, market: 1.4, station: 1.5, park: 1.7 },
      rain: { name: "겨울비", school: 0.7, market: 1.6, station: 1.3, park: 0.4 },
      fair: { name: "장날", school: 0.8, market: 2.4, station: 0.8, park: 1.1 },
      exam: { name: "시험 끝", school: 2.4, market: 1.2, station: 1.1, park: 1 },
    },

    prices: {
      cheap: { name: "싸게", price: 0.9, guests: 1.4, regular: 2, keep: 1 },
      fair: { name: "제값", price: 1, guests: 1, regular: 1, keep: 1 },
      dear: { name: "비싸게", price: 1.2, guests: 0.6, regular: 0, keep: 0.8 },
    },

    // steps[0]은 처음 값. costs[0]은 1단계로 올리는 값
    goods: {
      pan: { name: "틀", does: "하루에 굽는 봉지", steps: [24, 30, 38, 48, 60, 76, 96], costs: [25000, 35000, 49000, 69000, 96000, 134000] },
      filling: { name: "속", does: "한 봉지 값", steps: [2000, 2200, 2500, 2800, 3200, 3600, 4000], costs: [30000, 42000, 59000, 82000, 115000, 161000] },
      lamp: { name: "등불", does: "손님 배율", steps: [1, 1.2, 1.45, 1.75, 2.1, 2.5, 3], costs: [20000, 28000, 39000, 55000, 77000, 108000] },
    },

    rent: { every: 5, amounts: [40000, 90000, 190000, 420000], credits: 1, creditRate: 1.3, floor: 10000 },

    // 이름이 붙은 값을 src/rules.js가 읽는다
    secrets: {
      wheel: { name: "새 얼굴", kind: "떠돌이", line: "4칸 넘게 찬 자리(4칸 포함)에 서면 손님 +65%", freshSeats: 4, freshGuests: 1.65 },
      bigday: { name: "대목 값", kind: "떠돌이", line: "소식 배율이 1.5 이상인 자리에서 값 +15%", bigNews: 1.5, bigPrice: 1.15 },
      ledger: { name: "단골 장부", kind: "터줏대감", line: "새 단골 3배. 안 간 자리의 단골이 줄지 않음", newRegular: 3, keepAway: true },
      settle: { name: "넉살", kind: "터줏대감", line: "선 자리가 4칸이 아니라 3칸만 줄어듦", seatUse: 3 },
      extra: { name: "덤", kind: "터줏대감", line: "남은 봉지 하나마다 그 자리 단골 +2", leftRegular: 2, not: "warm" },
      rumor: { name: "없어서 못 파는 집", kind: "장사꾼", line: "어제 하나도 남기지 않았으면 오늘 손님 +50%", soldOutGuests: 1.5 },
      warm: { name: "보온통", kind: "장사꾼", line: "남은 것을 다음 날 그대로 팖(그만큼 덜 구움). 굽는 양 +6", keepLeft: true, panPlus: 6, not: "extra" },
      bulk: { name: "중고 틀", kind: "장사꾼", line: "틀 값 30% 할인. 손님 +15%", panCost: 0.7, guests: 1.15 },
      fancy: { name: "고급 팥", kind: "장사꾼", line: "값 +20%, 손님 -25%", price: 1.2, guests: 0.75 },
      scout: { name: "소식통", kind: "떠돌이", line: "글피 소식까지 보임. 손님 +20%", newsAhead: 1, guests: 1.2 },
      rough: { name: "궂은날 장사", kind: "떠돌이", line: "소식 배율이 1.5보다 낮은 자리도 1.5로 침('대목 값'은 원래 배율로 봄)", floorNews: 1.5 },
      double: { name: "단골 세 봉지", kind: "터줏대감", line: "단골이 한 사람에 세 봉지씩 삼", regularBags: 3 },
      ticket: { name: "번호표", kind: "터줏대감", line: "못 사고 돌아간 손님이 다음에 그 자리에 설 때 모두 다시 옴", comeBack: true },
      bulkorder: { name: "단체 전문", kind: "장사꾼", line: "단체 주문의 값 2배. 못 지켜도 돈을 내지 않음", orderPay: 2, orderFine: 0 },
      whole: { name: "도매 재료", kind: "장사꾼", line: "재료비 -30%", cost: 0.7 },
    },
    secretChoices: 3,

    // 단체 주문. 양은 틀의, 받을 돈은 제값의, 낼 돈은 받을 돈의 몇 배인지
    order: { nights: [2, 7, 12, 17], ahead: 1, share: 0.5, pay: 1.3, fine: 0.5 },

    ends: [
      { id: "shop", from: 800000, name: "봄에 가게를 연다" },
      { id: "warm", from: 400000, name: "따뜻한 겨울" },
      { id: "done", from: 0, name: "겨울을 났다" },
    ],
    failed: { id: "failed", name: "자릿세를 내지 못했다" },

    // 화면에 나오는 말. {이름}에 값이 들어간다. 기획서 TELL-01과 DEV-003, DEV-004에서 정한 것만
    text: {
      title: "붕어빵 한 철",
      ask: "겨울 스무 날, 어디에 설까요?",
      start: "새로 시작",
      resume: "{day}일째부터 이어서",
      rulesTitle: "규칙 보기",
      rules: ["하루에 한 자리에만 섭니다.", "선 자리는 손님이 줄고, 쉬면 다시 찹니다.", "모레까지의 소식이 보입니다.", "닷새마다 자릿세를 냅니다."],
      // 첫 판에서만, 위에서부터. 때는 src/rules.js의 HINTS
      hints: {
        first: "자리를 누르고 값을 바꿔 보면 예상이 바뀝니다.",
        seats: "어제 선 자리는 손님이 4칸 줄었습니다.",
        ahead: "좋은 소식이 올 자리는 비워 두면 찹니다.",
        dear: "틀이 모자란 날은 비싸게 팔아 봅니다.",
        cheap: "손님이 적은 날은 싸게 팔아 봅니다.",
        buy: "본전이 빠를수록 오늘 살 만합니다.",
        rent: "내일 장사가 끝나면 자릿세를 냅니다.",
        order: "주문을 받으면 내일 그 자리에 서야 합니다.",
      },
      lastWinter: "지난겨울 가장 아까운 날: {day}일째, {why}",
      hardHint: "밤에 살 때 본전까지 며칠인지 보세요",
      broken: "저장된 판을 읽을 수 없어 처음부터 시작합니다.",
      restart: "처음부터",
      restartAsk: "지금 판이 사라집니다. 처음부터 할까요?",
      day: "{day}일째 / {days}",
      dayOnly: "{day}일째",
      won: "{n}원",
      rentShort: "{day}일째 자릿세까지 {n}원 모자람",
      rentReady: "{day}일째 자릿세 {n}원",
      rush: "대목",
      when: ["오늘", "내일", "모레", "글피"],
      seats: "손님",
      regular: "단골 {n}",
      forecast: "손님 {guests}명 · {stock}봉지 · {money}원 남음",
      open: "장사 시작",
      sold: "손님 {guests}명, {sold}봉지를 팔았습니다.",
      away: "{n}명이 그냥 돌아갔습니다.",
      left: "{n}봉지가 남았습니다.",
      regularUp: "단골이 {n}명 늘었습니다.",
      regularDown: "단골이 {n}명 줄었습니다.",
      order: "단체 주문",
      orderAt: "{when} {place}에서 {n}봉지",
      orderTerms: "지키면 {pay}원을 받고, 못 지키면 {fine}원을 냅니다.",
      orderTake: "주문 받기",
      orderTag: "주문 {n}봉지",
      orderKept: "주문 {n}봉지를 냈습니다.",
      orderMissed: "주문을 못 지켜 {n}원을 냈습니다.",
      rentPaid: "자릿세 {n}원을 냈습니다.",
      rentCredit: "모자란 돈은 외상으로 달아 둡니다. 다음에 {n}원을 더 냅니다.",
      filled: "밑천이 모자라 {n}원으로 채웠습니다.",
      secretAsk: "비법 하나를 고르세요. 바꿀 수 없습니다.",
      secretTake: "비법 고르기",
      level: "{n}단계",
      payback: "약 {n}일이면 본전",
      lacking: "{n}원 모자람",
      undo: "무르기",
      runShort: "내일 재료비가 {n}원 모자랄 수 있습니다",
      next: "다음 날",
      again: "다시 하기",
      savedMoney: "남긴 돈",
      bestMoney: "가장 많이 남긴 기록",
      lost: "{week}주 자릿세에 {n}원 모자랐다",
      topDay: "가장 많이 번 날",
      missedDay: "가장 아까운 날",
      tightDay: "자릿세가 가장 빠듯했던 날",
      chosen: "고른 비법",
      why: { money: "재료비가 모자랐음", seats: "칸이 비었음", pan: "틀이 모자랐음", price: "값이 맞지 않았음", news: "소식을 놓쳤음", order: "주문을 못 지켰음" },
      copy: "기록 복사",
      copied: "복사했습니다.",
    },

    hardLosses: 2, // 셋째 주까지 못 넘긴 판이 잇달아 이만큼이면 규칙 보기에 한 줄을 더한다

    // 장사 결과(1000분의 1초): 한 줄의 간격, 다 나오는 시간, 셋째 주부터 다 나오는 시간
    ui: { lineGap: 300, total: 1450, fastFrom: 11, fastTotal: 800 },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = DATA;
  else root.BungeoData = DATA;
})(typeof globalThis !== "undefined" ? globalThis : this);
