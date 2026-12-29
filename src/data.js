// 모든 숫자와 화면에 나오는 말. 숫자는 docs/plan.md의 표와 같다. 묻지 않고 바꾸지 않는다.
(function (root) {
  "use strict";
  const DATA = {
    version: 1, // 저장과 기록의 판 번호. 규칙이나 숫자가 바뀌면 올린다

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
    },
    secretChoices: 3,

    ends: [
      { id: "shop", from: 800000, name: "봄에 가게를 연다" },
      { id: "warm", from: 400000, name: "따뜻한 겨울" },
      { id: "done", from: 0, name: "겨울을 났다" },
    ],
    failed: { id: "failed", name: "자릿세를 내지 못했다" },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = DATA;
  else root.BungeoData = DATA;
})(typeof globalThis !== "undefined" ? globalThis : this);
