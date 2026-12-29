"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../src/data.js");
const R = require("../src/rules.js");

function at(day, news, over) {
  const s = R.newGame("시험");
  s.day = day;
  s.news[day - 1] = news;
  return Object.assign(s, over);
}
const levels = (pan, filling, lamp) => ({ pan, filling, lamp });
const example1 = () => {
  const s = at(6, "snow", { money: 50000, levels: levels(3, 1, 2) });
  s.seats.park = 4;
  s.regulars.park = 6;
  return s;
};
const example2 = () => {
  const s = at(17, "cold", { money: 200000, levels: levels(4, 3, 4), secrets: ["fancy", "ledger"] });
  s.seats.school = 3;
  s.regulars.school = 12;
  return s;
};

test("검산 예 1: 6일째 눈, 공원, 제값", () => {
  const s = example1();
  const v = R.preview(s, "park", "fair");
  assert.deepEqual([v.low, v.high, v.unit, v.bake, v.mid], [41, 88, 2600, 48, 64]);
  R.open(s, "park", "fair", v.mid);
  assert.deepEqual([s.money, s.regulars.park, s.seats.park], [136400, 4, 0]);
});

test("검산 예 1의 싸게와 비싸게", () => {
  const cheap = R.preview(example1(), "park", "cheap"), dear = R.preview(example1(), "park", "dear");
  assert.deepEqual([cheap.low, cheap.high, cheap.unit], [55, 121, 2400]);
  assert.deepEqual([dear.low, dear.high, dear.unit], [27, 55, 3200]);
});

test("검산 예 2: 17일째 한파, 학교 앞, 싸게", () => {
  const s = example2();
  const v = R.preview(s, "school", "cheap");
  assert.deepEqual([v.low, v.high, v.unit, v.bake, v.mid], [69, 89, 2600, 60, 79]);
  R.open(s, "school", "cheap", v.mid);
  assert.deepEqual([s.money, s.regulars.school, s.seats.school], [308000, 9, 0]);
});

test("기획서의 미리 보기 보기: 첫날 시장 제값 20~24명 24봉지", () => {
  const v = R.preview(at(1, "plain"), "market", "fair");
  assert.deepEqual([v.low, v.high, v.bake], [20, 24, 24]);
  assert.equal(Math.floor(v.gainLow / 1000), 28);
  assert.equal(Math.floor(v.gainHigh / 1000), 36);
});

test("자료 검사: 배율이 다 있고, 값이 0보다 크고, 이름이 겹치지 않음", () => {
  for (const n of Object.values(D.news)) for (const p of R.PLACES) assert.ok(n[p] > 0, n.name + p);
  for (const p of Object.values(D.places)) for (const k of ["guests", "price", "cost", "spread", "regular"]) assert.ok(p[k] > 0);
  for (const g of Object.values(D.goods)) {
    assert.equal(g.steps.length, 7);
    assert.equal(g.costs.length, 6);
    g.costs.forEach((c, i) => c > 0 && i && assert.ok(c > g.costs[i - 1]));
  }
  const names = [D.places, D.news, D.goods, D.secrets, D.prices].flatMap((t) => Object.values(t).map((x) => x.name));
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual([R.PLACES.length, Object.keys(D.news).length, R.GOODS.length, Object.keys(D.secrets).length], [4, 8, 3, 15]);
  for (const [id, x] of Object.entries(D.secrets)) if (x.not) assert.equal(D.secrets[x.not].not, id);
});

test("소식: 같은 씨앗이면 같고, 평소 아닌 것이 이어지지 않고, 대목에는 평소가 없음", () => {
  let plain = 0;
  for (let i = 0; i < 2000; i++) {
    const n = R.makeNews(i);
    assert.deepEqual(n, R.makeNews(i));
    n.forEach((x, d) => {
      if (d && x !== "plain") assert.notEqual(x, n[d - 1]);
      if (d >= 15) assert.notEqual(x, "plain");
      else if (x === "plain") plain++;
    });
  }
  assert.ok(Math.abs(plain / 30000 - 0.25) < 0.01, plain / 30000);
});

test("손님은 늘 보여 준 폭 안", () => {
  for (let i = 0; i < 3000; i++) {
    const s = R.newGame(i), p = R.PLACES[i % 4], c = R.PRICES[i % 3], v = R.preview(s, p, c), e = R.open(s, p, c);
    assert.ok(e.guests >= v.low && e.guests <= v.high);
  }
});

test("자릿세: 외상은 한 번, 1.3배, 밑천 1만 원. 외상을 져도 비법을 고름", () => {
  const s = at(5, "plain", { money: 0 });
  R.open(s, "market", "fair");
  const r = s.log[0].rent;
  assert.deepEqual([r.short, r.credit, s.money, s.phase, s.offer.length], [40000, 52000, 10000, "secret", 3]);
  R.takeSecret(s, s.offer[0]);
  R.nextDay(s);
  assert.equal(R.rentDue(s), 142000);
  s.day = 10;
  s.money = 0;
  R.open(s, "market", "fair");
  assert.deepEqual([s.phase, s.end], ["end", "failed"]);
});

test("자릿세: 마지막에는 외상이 없고, 남긴 돈으로 끝 이름이 정해짐", () => {
  const end = (money) => {
    const s = at(20, "cold", { money });
    s.seats.market = 0;
    R.open(s, "market", "fair", 0);
    return s.end;
  };
  assert.deepEqual([419999, 420000, 820000, 1220000].map(end), ["failed", "done", "warm", "shop"]);
});

test("비법: 넉살, 덤, 보온통, 단골 장부, 중고 틀, 없어서 못 파는 집, 새 얼굴, 대목 값", () => {
  let s = at(2, "plain", { secrets: ["settle"] });
  R.open(s, "market", "fair");
  assert.equal(s.seats.market, 2);

  s = at(2, "plain", { secrets: ["extra"] });
  let e = R.open(s, "market", "dear", 5);
  assert.equal(s.regulars.market, e.left * 2);

  s = at(2, "plain", { secrets: ["warm"], levels: levels(0, 0, 2) });
  assert.equal(R.preview(s, "market", "fair").bake, 30);
  e = R.open(s, "market", "fair", 20);
  assert.equal(s.kept, 10);
  R.nextDay(s);
  s.news[2] = "plain";
  assert.deepEqual([R.preview(s, "school", "fair").bake, R.preview(s, "school", "fair").stock], [20, 30]);

  s = at(2, "plain", { secrets: ["ledger"] });
  s.regulars.park = 10;
  R.open(s, "market", "fair", 20);
  assert.deepEqual([s.regulars.park, s.regulars.market], [10, 9]);

  s = at(2, "plain", { secrets: ["bulk"] });
  assert.equal(R.costOf(s, "pan"), 18000);

  const mean = (o, p = "station") => R.preview(at(2, "train", o), p, "fair");
  assert.ok(Math.abs(mean({ secrets: ["rumor"], soldOut: true }).mean / mean({}).mean - 1.5) < 1e-9);
  assert.ok(Math.abs(mean({ secrets: ["wheel"] }).mean / mean({}).mean - 1.65) < 1e-9);
  assert.equal(mean({ secrets: ["bigday"] }).unit, 2900);
  assert.equal(mean({ secrets: ["bigday"] }, "market").unit, 2000);
});

test("보온통과 덤은 함께 나오지 않고, 가진 비법은 다시 나오지 않음", () => {
  for (let i = 0; i < 500; i++) {
    const s = at(5, "plain", { seed: i, money: 90000, secrets: ["warm", "bulk"] });
    R.open(s, "market", "fair");
    assert.equal(new Set(s.offer).size, 3);
    for (const x of ["extra", "warm", "bulk"]) assert.ok(!s.offer.includes(x));
  }
});

test("밤: 사고 무르면 그대로, 6단계에서 멈춤", () => {
  const s = at(2, "plain");
  R.open(s, "market", "fair");
  s.money = 1e7;
  const was = JSON.stringify(s);
  R.buy(s, "pan");
  R.buy(s, "lamp");
  R.undoBuy(s);
  R.undoBuy(s);
  assert.equal(JSON.stringify(s), was);
  for (let i = 0; i < 6; i++) R.buy(s, "pan");
  assert.equal(R.canBuy(s, "pan"), false);
});

// 정해진 차례로 끝까지. 날마다 저장했다 이어도 같아야 한다
function playThrough(seed, reload) {
  let s = R.newGame(seed);
  while (s.phase !== "end") {
    if (reload) s = JSON.parse(JSON.stringify(s));
    if (s.phase === "morning") {
      const b = R.best(R.allOptions(s));
      R.open(s, b.place, b.price);
    } else if (s.phase === "secret") R.takeSecret(s, s.offer[0]);
    else {
      const g = R.GOODS[s.day % 3];
      if (R.canBuy(s, g) && s.money - R.costOf(s, g) > 20000) R.buy(s, g);
      R.nextDay(s);
    }
    assert.ok(s.money >= 0);
  }
  return s;
}

test("스무 날이 끝까지 돌아가고, 저장했다 이어도 같음", () => {
  let full = 0;
  for (let i = 0; i < 200; i++) {
    const a = playThrough(i, false);
    assert.deepEqual(a, playThrough(i, true));
    if (a.day === 20) full++;
  }
  assert.ok(full > 0);
});

test("저장: 어느 날에 저장해도 똑같이 되살아나고, 깨진 저장은 오류를 냄", () => {
  for (let i = 0; i < 40; i++) {
    const done = playThrough(i, false);
    assert.deepEqual(R.replay(JSON.parse(JSON.stringify(R.toRecord(done)))), done);
  }
  const s = R.newGame(7);
  R.open(s, "market", "fair");
  R.buy(s, "lamp");
  R.nextDay(s);
  const good = R.toRecord(s);
  assert.deepEqual(R.replay(JSON.parse(JSON.stringify(good))), s);
  for (const bad of [null, {}, { ...good, version: 0 }, { ...good, seed: "x" }, { ...good, days: [{ place: "moon", price: "fair", buys: [] }] }, { ...good, phase: "end" }]) {
    assert.throws(() => R.replay(bad));
  }
});

test("돌아보기: 가장 아까운 날은 그날 가장 벌 수 있던 것에서 번 돈을 뺀 것이 가장 큰 날", () => {
  const whys = new Set();
  for (let i = 0; i < 150; i++) {
    const s = R.newGame(i);
    while (s.phase !== "end") { // 소식을 안 보고 아무 데나
      if (s.phase === "morning") R.open(s, R.PLACES[(i + s.day * 3) % 4], R.PRICES[(i + s.day) % 3]);
      else if (s.phase === "secret") R.takeSecret(s, s.offer[0]);
      else R.nextDay(s);
    }
    const record = R.toRecord(s), v = R.review(record), lost = [];
    R.replay(record, (t) => lost.push(R.best(R.allOptions({ ...t, money: t.money + t.spent })).gainMid - s.log[t.day - 1].gain));
    assert.equal(v.missed.missed, Math.max(...lost));
    assert.equal(v.top.gain, Math.max(...s.log.map((e) => e.gain)));
    assert.equal(v.missed.best.gainMid - v.missed.gain, v.missed.missed);
    whys.add(v.missed.why);
  }
  for (const w of ["seats", "price", "news"]) assert.ok(whys.has(w), w + [...whys]);
  for (const w of whys) assert.ok(w === null || D.text.why[w]);
});

test("돌아보기: 장날에 학교 앞이면 소식, 칸이 빈 자리면 칸", () => {
  const seedOf = (first, second) => Array.from({ length: 2000 }, (_, i) => i).find((i) => R.makeNews(i)[0] === first && R.makeNews(i)[1] === second);
  const fair = seedOf("fair", "plain");
  assert.equal(R.review({ version: D.version, seed: fair, phase: "night", days: [{ place: "school", price: "fair", buys: [] }] }).missed.why, "news");
  const again = seedOf("plain", "cold");
  const v = R.review({ version: D.version, seed: again, phase: "night", days: [{ place: "station", price: "fair", buys: [] }, { place: "station", price: "fair", buys: [] }] });
  assert.deepEqual([v.missed.day, v.missed.why], [2, "seats"]);
});

test("기록: 복사한 글에서 같은 판이 다시 됨", () => {
  const s = playThrough(11, false);
  const text = "붕어빵 한 철\n1일째 …\n" + JSON.stringify(R.toRecord(s));
  assert.deepEqual(R.replay(R.parseRecord(text)), s);
  assert.throws(() => R.parseRecord("아무 글"));
});

// 재미 관문에서 사람이 해 본 판
const PLAYED = {"version":D.version,"seed":700427,"phase":"end","days":[{"place":"station","price":"fair","buys":["pan","lamp"]},{"place":"park","price":"fair","buys":["lamp"]},{"place":"market","price":"dear","buys":["pan"]},{"place":"school","price":"fair","buys":["lamp"]},{"place":"station","price":"fair","secret":"wheel","buys":["lamp"]},{"place":"market","price":"fair","buys":[]},{"place":"park","price":"dear","buys":["filling","pan"]},{"place":"school","price":"dear","buys":["pan","filling"]},{"place":"station","price":"fair","buys":[]},{"place":"park","price":"cheap","secret":"ledger","buys":[]},{"place":"market","price":"fair","buys":["filling","pan"]},{"place":"school","price":"fair","buys":[]},{"place":"station","price":"fair","buys":["lamp"]},{"place":"park","price":"cheap","buys":[]},{"place":"market","price":"cheap","secret":"bulk","buys":["filling"]},{"place":"school","price":"cheap","buys":[]},{"place":"station","price":"cheap","buys":["lamp"]},{"place":"park","price":"fair","buys":[]},{"place":"market","price":"cheap","buys":[]},{"place":"station","price":"fair","buys":[]}]};

test("해 본 판: 262,440원, 경고는 여섯 밤, 가장 아까운 날은 16일째 재료비", (t) => {
  // 비법이 아홉이던 때의 판이라 그때의 비법만 두고 되살린다
  const later = Object.entries(D.secrets).slice(9);
  for (const [id] of later) delete D.secrets[id];
  t.after(() => Object.assign(D.secrets, Object.fromEntries(later)));
  const warned = {};
  const s = R.replay(PLAYED, (t) => {
    if (t.day > 1) {
      const short = R.shortTomorrow({ ...t, day: t.day - 1 });
      if (short) warned[t.day - 1] = short;
    }
  });
  assert.equal(s.money, 262440);
  assert.deepEqual(warned, { 5: 15920, 8: 36920, 11: 17120, 12: 12320, 15: 43800, 16: 10200 });
  const v = R.review(PLAYED);
  assert.deepEqual([v.missed.day, v.missed.missed, v.missed.why], [16, 175600, "money"]);
});

test("전날 아무것도 안 샀으면 재료비 탓이 아님", () => {
  for (let i = 0; i < 150; i++) {
    const s = R.newGame(i);
    while (s.phase !== "end") {
      if (s.phase === "morning") R.open(s, R.PLACES[(i + s.day) % 4], "fair");
      else if (s.phase === "secret") R.takeSecret(s, s.offer[0]);
      else R.nextDay(s);
    }
    assert.notEqual(R.review(R.toRecord(s)).missed?.why, "money");
  }
});

// 2일째 밤에 주문을 받은 판
function ordered(seed, change = {}) {
  const s = R.newGame(seed);
  R.open(s, "school", "fair");
  R.nextDay(s);
  R.open(s, "market", "fair");
  Object.assign(s, change);
  return s;
}

test("주문: 정해진 밤에만 오고, 내일 1등 자리는 아니며, 양과 돈이 기획서대로", () => {
  for (let i = 0; i < 300; i++) {
    const s = ordered(i), o = s.offerOrder, news = D.news[s.news[2]];
    assert.equal(o.day, 3);
    assert.notEqual(o.place, R.PLACES.reduce((a, p) => (news[p] > news[a] ? p : a)));
    assert.deepEqual([o.bags, o.pay], [12, Math.round((12 * 2000 * D.places[o.place].price * 1.3) / 1000 + 1e-9) * 1000]);
    assert.equal(o.fine, Math.round(o.pay / 2000 + 1e-9) * 1000);
    R.nextDay(s);
    R.open(s, "station", "fair");
    assert.equal(s.offerOrder, null);
  }
});

test("주문: 지키면 먼저 내고 받을 돈, 다른 자리면 낼 돈, 가진 돈까지만", () => {
  const due = { day: 3, place: "market", bags: 12, pay: 24000, fine: 12000 };
  const day = (over) => at(3, "plain", { order: { ...due }, ...over });
  let s = day({ money: 30000 });
  const v = R.preview(s, "market", "fair");
  assert.deepEqual([v.bake, v.free, v.kept], [24, 12, true]);
  let e = R.open(s, "market", "fair", 20);
  assert.deepEqual([e.sold, e.away, e.order.got, e.gain, s.order], [12, 8, 24000, 12 * 2000 + 24000 - 24 * 480, null]);

  s = day({ money: 30000 });
  e = R.open(s, "station", "fair", 20);
  assert.deepEqual([e.order.kept, e.order.got], [false, -12000]);

  s = day({ money: 12 * 480 - 1 }); // 열한 봉지만 구울 수 있음
  e = R.open(s, "market", "fair", 20);
  assert.deepEqual([e.bake, e.order.kept, e.sold], [11, false, 11]);

  s = day({ money: 0 });
  e = R.open(s, "market", "fair", 20);
  assert.equal(e.order.got, 0);
  assert.equal(s.money, 0);
});

test("주문: 무르면 그대로, 받은 판도 기록으로 되살아남", () => {
  const s = ordered(3), was = JSON.stringify(s);
  R.takeOrder(s);
  R.dropOrder(s);
  assert.equal(JSON.stringify(s), was);
  R.takeOrder(s);
  R.nextDay(s);
  assert.equal(s.order.day, 3);
  assert.deepEqual(R.replay(JSON.parse(JSON.stringify(R.toRecord(s)))), s);
});

test("돌아보기: 받은 주문을 못 지킨 날의 까닭", () => {
  let found = 0;
  for (let i = 0; i < 200; i++) {
    const s = ordered(i);
    R.takeOrder(s);
    const place = s.order.place;
    R.nextDay(s);
    R.open(s, place === "park" ? "station" : "park", "fair");
    const v = R.review(R.toRecord(s));
    if (v.missed.day === 3) {
      found++;
      assert.equal(v.missed.why, "order");
    }
  }
  assert.ok(found > 0);
});

test("새 비법: 소식통, 궂은날 장사, 도매 재료", () => {
  const see = (secrets, news, p = "market") => R.preview(at(2, news, { secrets }), p, "fair");
  assert.deepEqual([R.newsDays(at(2, "plain")), R.newsDays(at(2, "plain", { secrets: ["scout"] }))], [3, 4]);
  assert.ok(Math.abs(see(["scout"], "plain").mean / see([], "plain").mean - 1.2) < 1e-9);
  assert.ok(Math.abs(see(["rough"], "snow").mean - 22 * 1.5) < 1e-9); // 눈 오는 날 시장 0.7 → 1.5
  assert.equal(see(["rough"], "fair").mean, see([], "fair").mean); // 장날 시장 2.4는 그대로
  assert.equal(see(["rough", "bigday"], "snow").unit, 2000); // 대목 값은 원래 배율로
  assert.deepEqual([see(["whole"], "plain").cost, see(["whole"], "plain", "school").cost], [336, 560]);
});

test("새 비법: 단골 세 봉지는 단골이 먼저 사고, 사람과 봉지를 따로 셈", () => {
  const play = (guests, money) => {
    const s = at(2, "plain", { secrets: ["double"], money, levels: levels(3, 0, 0) });
    s.regulars.market = 5;
    const v = R.preview(s, "market", "fair");
    return [v, R.open(s, "market", "fair", guests)];
  };
  const [v, e] = play(25, 1e6); // 단골 5명 × 3 + 20명
  assert.equal(v.stock, Math.min(48, v.high + 10));
  assert.deepEqual([e.sold, e.away], [Math.min(35, v.stock), Math.max(0, 35 - v.stock)]);
  const [, few] = play(25, 480 * 7); // 일곱 봉지: 단골 둘만 다 삼
  assert.deepEqual([few.sold, few.away], [7, 23]);
});

test("새 비법: 번호표는 돌아간 손님이 다음에 그 자리에서 모두 다시 옴", () => {
  const s = at(2, "plain", { secrets: ["ticket"] });
  const e = R.open(s, "market", "fair", 40);
  assert.equal(s.waiting.market, e.away);
  R.nextDay(s);
  R.open(s, "park", "fair", 5);
  assert.equal(s.waiting.market, e.away);
  R.nextDay(s);
  const v = R.preview(s, "market", "fair");
  assert.equal(v.mid, Math.round(v.mean + 1e-9) + s.regulars.market + e.away);
  R.open(s, "market", "fair", 0);
  assert.equal(s.waiting.market, 0);
});

test("새 비법: 단체 전문은 받을 돈 2배, 낼 돈 0", () => {
  for (let i = 0; i < 50; i++) {
    const plain = ordered(i).offerOrder, s = R.newGame(i);
    s.secrets = ["bulkorder"];
    R.open(s, "school", "fair");
    R.nextDay(s);
    R.open(s, "market", "fair");
    assert.ok(Math.abs(s.offerOrder.pay - plain.pay * 2) <= 1000);
    assert.equal(s.offerOrder.fine, 0);
  }
});

test("도움말: 표의 때에 나오고, 아침과 밤에 하나씩, 되풀이되지 않음", () => {
  assert.deepEqual(Object.keys(R.HINTS), Object.keys(D.text.hints));
  const all = Object.keys(R.HINTS), except = (id) => Object.fromEntries(all.filter((x) => x !== id).map((x) => [x, 0]));
  const plain = (day, over) => {
    const s = at(day, "plain", over);
    for (const d of [day, day + 1, day + 2]) s.news[d - 1] = "plain";
    return s;
  };
  assert.equal(R.hint(plain(1), null, "fair", {}), "first");
  assert.equal(R.hint(plain(2), null, "fair", { first: 2 }), "seats");
  assert.equal(R.hint(plain(2), null, "fair", { first: 4 }), null); // 오늘 아침에 이미 나옴
  let s = plain(3);
  assert.equal(R.hint(s, null, "fair", except("ahead")), null);
  s.news[4] = "snow";
  assert.equal(R.hint(s, null, "fair", except("ahead")), "ahead");
  assert.equal(R.hint(plain(3), "school", "fair", except("dear")), "dear"); // 30명, 틀 24
  assert.equal(R.hint(plain(3), "school", "dear", except("dear")), null);
  assert.equal(R.hint(plain(3), "market", "fair", except("dear")), null); // 22명
  s = plain(3);
  s.seats.market = 2;
  assert.equal(R.hint(s, "market", "fair", except("cheap")), "cheap");
  assert.equal(R.hint(s, "market", "cheap", except("cheap")), null);
  s = plain(4);
  R.open(s, "market", "fair");
  assert.equal(R.hint(s, null, "fair", except("rent")), "rent");
  assert.equal(R.hint(s, null, "fair", except("buy")), "buy");
  s = plain(2);
  R.open(s, "market", "fair");
  assert.equal(R.hint(s, null, "fair", except("order")), "order");
  assert.equal(R.hint(s, null, "fair", { ...except("order"), seats: 4 }), "order"); // 아침에 나왔어도 밤에 또 하나
  assert.equal(R.hint(s, null, "fair", { ...except("order"), buy: 5 }), null);
  assert.equal(R.hint(s, null, "fair", Object.fromEntries(all.map((x) => [x, 0]))), null);
});

test("견주기: 첫 주와 넷째 주의 같은 소식. 없으면 null", () => {
  let found = 0;
  for (let i = 0; i < 100; i++) {
    const s = playThrough(i, false), g = R.growth(s);
    const both = s.log.some((a) => a.day <= 5 && s.log.some((b) => b.day > 15 && b.news === a.news));
    assert.equal(!!g, both);
    if (g) {
      found++;
      assert.ok(g[0].day <= 5 && g[1].day > 15 && g[0].news === g[1].news);
    }
  }
  console.log(`견줄 날이 있는 판 ${found}/100`);
});
