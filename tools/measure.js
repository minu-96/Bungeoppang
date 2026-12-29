// 사람 일곱을 흉내 내 돌려 잰다. 규칙과 숫자는 건드리지 않는다.
// node tools/measure.js [판 수=400]
"use strict";
const os = require("node:os");
const { Worker, isMainThread, parentPort } = require("node:worker_threads");
const R = require("../src/rules.js");
const { D, PLACES, PRICES, GOODS } = R;
const N = Number(process.argv[2]) || 400;
const SEED = 100000; // 재는 씨앗. 1등을 추릴 때는 다른 씨앗을 쓴다

// 기획서 RISK-08의 표 [겨울을 남, 40만, 80만, 남긴 돈의 가운데(만)]
const PLAN = {
  "넘기기만": [0, 0, 0, 0], "아무렇게나": [0, 0, 0, 0], "늘 같은 방법": [96, 10, 0, 21], "서툼": [30, 3, 1, 0],
  "보통": [83, 14, 3, 15], "소식만": [98, 87, 39, 70], "계획": [100, 100, 98, 152],
};

const pick = (r, list) => list[Math.floor(r() * list.length)];
const rentAhead = (s) => R.rentDue({ ...s, day: Math.min(s.day + 1, D.days) }); // 밤에 보는 다음 자릿세
const daysToRent = (s) => R.nextRentDay({ ...s, day: s.day + 1 }) - s.day;
const cash = (s) => R.panSize(s) * D.baseCost; // 내일 재료비

// ── 사람: { open(s, r) → [자리, 값], night(s, r), secret(s, r) } ──
const randomSecret = (s, r) => pick(r, s.offer);

function buyRandom(s, r, keep) {
  for (;;) {
    const can = GOODS.filter((g) => R.canBuy(s, g) && s.money - R.costOf(s, g) >= keep);
    if (!can.length) return;
    R.buy(s, pick(r, can));
  }
}

// 차례대로 산다. 다음 차례를 못 사면 기다린다. 자릿세의 남은 몫과 재료비는 남긴다
function buyInOrder(s, order, stop) {
  if (s.day > stop) return;
  for (;;) {
    const g = order[(s.levels.pan + s.levels.filling + s.levels.lamp) % order.length];
    if (!R.canBuy(s, g) || s.money - R.costOf(s, g) < reserve(s)) return;
    R.buy(s, g);
  }
}
// 남길 돈: 자릿세를 남은 날로 나눈 몫 + 재료비
const reserve = (s) => Math.max(cash(s), (rentAhead(s) * (D.rent.every - daysToRent(s) + 1)) / D.rent.every);

const pass = { open: () => ["school", "fair"], night() {}, secret: (s) => s.offer[0] };
const anyhow = { open: (s, r) => [pick(r, PLACES), pick(r, PRICES)], night: (s, r) => buyRandom(s, r, 0), secret: randomSecret };
const clumsy = {
  open(s, r) {
    const price = pick(r, PRICES);
    const place = r() < 0.7 ? PLACES.reduce((a, p) => (R.preview(s, p, price).mid > R.preview(s, a, price).mid ? p : a)) : pick(r, PLACES);
    return [place, price];
  },
  night: (s, r) => buyRandom(s, r, cash(s)),
  secret: randomSecret,
};
const normal = {
  open(s, r) {
    const price = r() < 0.5 ? "fair" : pick(r, PRICES);
    const place = r() < 0.85 ? R.best(PLACES.map((p) => R.preview(s, p, price))).place : pick(r, PLACES);
    return [place, price];
  },
  night: (s, r) => buyRandom(s, r, reserve(s)),
  secret: randomSecret,
};

const ORDERS = [["pan"], ["pan", "lamp"], ["pan", "filling"], ["pan", "lamp", "filling"], ["lamp", "pan", "filling"], ["filling", "pan", "lamp"], ["pan", "filling", "lamp"]];
const STOPS = [9, 13, 17];
const ROUTES = [
  ...PLACES.map((p) => [p]),
  ["school", "market"], ["market", "station"], ["station", "park"],
  ["school", "market", "station"], ["market", "station", "park"], ["school", "station", "park"],
  ["school", "market", "station", "park"], ["school", "station", "market", "park"], ["school", "market", "park", "station"],
];
// 비법은 정해 둔 차례에서 나온 것
const LIKES = ["fancy", "bulk", "wheel", "settle", "rumor", "bigday", "ledger", "warm", "extra", "whole", "scout", "rough", "bulkorder", "double", "ticket"];
const liked = (s) => LIKES.find((x) => s.offer.includes(x));
const same = (route, price, order, stop) => ({
  name: `${route.map((p) => D.places[p].name).join("·")} / ${D.prices[price].name} / ${order.map((g) => D.goods[g].name).join("·")} / ${stop}일째까지`,
  open: (s) => [route[(s.day - 1) % route.length], price], night: (s) => buyInOrder(s, order, stop), secret: liked,
});
const follow = (price, order, stop) => ({
  name: `${D.prices[price].name} / ${order.map((g) => D.goods[g].name).join("·")} / ${stop}일째까지`,
  open: (s) => [R.best(PLACES.map((p) => R.preview(s, p, price))).place, price], night: (s) => buyInOrder(s, order, stop), secret: liked,
});
const SAMES = ROUTES.flatMap((w) => PRICES.flatMap((v) => ORDERS.flatMap((o) => STOPS.map((d) => same(w, v, o, d)))));
const FOLLOWS = PRICES.flatMap((v) => ORDERS.flatMap((o) => STOPS.map((d) => follow(v, o, d))));

// 모레까지의 벌이를 더해 고른다. ahead 1이면 오늘만
function lookAhead(s, ahead, score) {
  const use = s.secrets.includes("settle") ? D.secrets.settle.seatUse : D.seats.use;
  let top = -Infinity, choice = null;
  (function go(t, depth, sum, first) {
    if (depth === 0 || t.day > D.days) {
      if (sum > top) [top, choice] = [sum, first];
      return;
    }
    for (const p of PLACES) {
      const v = R.best(PRICES.map((c) => R.preview(t, p, c)));
      const seats = {};
      for (const q of PLACES) seats[q] = q === p ? Math.max(0, t.seats[q] - use) : Math.min(D.seats.max, t.seats[q] + D.seats.rest);
      go({ ...t, waiting: { ...t.waiting, [p]: 0 }, order: t.order && t.order.day === t.day ? null : t.order, day: t.day + 1, seats, money: t.money + v.gainMid, kept: 0, soldOut: v.mid >= v.stock }, depth - 1, sum + v.gainMid, first || [p, v.price]);
    }
  })(s, Math.min(ahead, D.days - s.day + 1), 0, null);
  return score ? top : choice;
}
// 받았을 때와 안 받았을 때 모레까지의 벌이를 견준다
function judgeOrder(s) {
  const t = { ...s, day: s.day + 1 };
  return lookAhead({ ...t, order: s.offerOrder }, 3, true) > lookAhead({ ...t, order: null }, 3, true);
}
const ORDER = { "안 받음": () => false, "늘 받음": () => true, "보고 고름": judgeOrder };
const planner = (ahead = 3, first = null) => ({
  open: (s) => lookAhead(s, ahead),
  night(s) {
    for (;;) {
      const left = D.days - s.day;
      const now = R.typicalGain(s);
      let bestG = null, bestV = 0;
      for (const g of GOODS) {
        const cost = R.costOf(s, g);
        if (!R.canBuy(s, g) || s.money - cost < cash(s)) continue;
        const more = R.typicalGain({ ...s, levels: { ...s.levels, [g]: s.levels[g] + 1 } }) - now;
        // 자릿세 날까지 벌 돈을 어림해 모자라지 않을 때만
        const until = daysToRent(s);
        if (s.money - cost + (now + more) * until * 0.6 < rentAhead(s)) continue;
        const net = (more * left - cost) / cost;
        if (net > bestV) [bestV, bestG] = [net, g];
      }
      if (!bestG) return;
      R.buy(s, bestG);
    }
  },
  // 가진 채로 남은 날의 보통 벌이가 가장 큰 것. 숫자로 안 보이는 것은 어림값
  secret(s) {
    if (first && s.day === 5) return first;
    const guess = { double: 1.15, ticket: 1.12, bulkorder: 1.1, ledger: 1.08, settle: 1.12, extra: 1.06, warm: 1.06, rumor: 1.15, wheel: 1.1 };
    const worth = (id) => R.typicalGain({ ...s, secrets: [...s.secrets, id] }) * (guess[id] || 1);
    return s.offer.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  },
});

function play(who, seed, force) {
  const s = R.newGame(seed), r = R.stream(seed, "person", 0);
  while (s.phase !== "end") {
    if (s.phase === "morning") R.open(s, ...who.open(s, r));
    else if (s.phase === "secret") {
      if (force && s.day === 5 && !s.offer.includes(force)) s.offer[0] = force; // 비법끼리 견줄 때만
      R.takeSecret(s, who.secret(s, r));
    } else {
      who.night(s, r);
      if (s.offerOrder && who.order && who.order(s)) R.takeOrder(s);
      R.nextDay(s);
    }
  }
  return s;
}
const run = (who, n = N, from = SEED, force) => Array.from({ length: n }, (_, i) => play(who, from + i, force));
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const middle = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const share = (games, f) => (100 * games.filter(f).length) / games.length;
const saved = (games) => mean(games.map((s) => s.money));

// ── 여러 코어에서 나눠 돌리기. 일감은 { who, n, from, force }, who는 이름과 번호 ──
const WHO = {
  pass: () => pass, anyhow: () => anyhow, clumsy: () => clumsy, normal: () => normal,
  same: (i) => SAMES[i], follow: (i) => FOLLOWS[i], plan: (ahead, first) => planner(ahead, first),
  recipe: (id) => ({ ...planner(3, id), order: judgeOrder }),
  order: (kind, how) => ({ ...(kind === "plan" ? planner() : normal), order: ORDER[how] }),
};
const make = ([kind, ...args]) => WHO[kind](...args);

function runAll(jobs) {
  const pieces = [];
  jobs.forEach((job, at) => {
    for (let k = 0; k < job.n; k += 50) pieces.push({ ...job, at, from: job.from + k, n: Math.min(50, job.n - k), k });
  });
  const out = jobs.map(() => []);
  const crew = Math.max(1, Math.min(8, os.cpus().length - 2));
  let next = 0;
  return Promise.all(Array.from({ length: crew }, () => new Promise((done, fail) => {
    const w = new Worker(__filename);
    const feed = () => (next < pieces.length ? w.postMessage(pieces[next++]) : w.terminate().then(done));
    w.on("message", ({ at, k, games }) => {
      games.forEach((g, i) => (out[at][k + i] = g));
      feed();
    });
    w.on("error", fail);
    feed();
  }))).then(() => out);
}
if (!isMainThread) {
  parentPort.on("message", ({ who, n, from, force, at, k, small }) => {
    const games = run(make(who), n, from, force).map((s) => (small ? { money: s.money } : s));
    parentPort.postMessage({ at, k, games });
  });
}

// 넓게 추리고, 위의 10개만 다른 씨앗으로 다시 잰다
async function winner(kind, count) {
  const score = async (list, n, from) => {
    const got = await runAll(list.map((i) => ({ who: [kind, i], n, from, small: true })));
    return got.map((g, x) => [saved(g), list[x]]).sort((a, b) => b[0] - a[0]);
  };
  const rough = await score(Array.from({ length: count }, (_, i) => i), 30, 1);
  return (await score(rough.slice(0, 10).map((x) => x[1]), 200, 5000))[0][1];
}

async function main() {
  const began = Date.now();
  const iSame = await winner("same", SAMES.length), iFollow = await winner("follow", FOLLOWS.length);
  const bestSame = SAMES[iSame], bestFollow = FOLLOWS[iFollow];
  const people = { "넘기기만": ["pass"], "아무렇게나": ["anyhow"], "늘 같은 방법": ["same", iSame], "서툼": ["clumsy"], "보통": ["normal"], "소식만": ["follow", iFollow], "계획": ["plan", 3] };
  const M = Math.max(50, Math.round(N / 2)), ids = Object.keys(D.secrets), names = Object.keys(people);
  const ORDERED = [["보통", "normal"], ["계획", "plan"]].flatMap(([n, k]) => Object.keys(ORDER).map((how) => [n, k, how]));
  const got = await runAll([
    ...names.map((x) => ({ who: people[x], n: N, from: SEED })),
    ...ids.map((id) => ({ who: ["recipe", id], n: M, from: SEED + 50000, force: id, small: true })),
    ...[1, 3].map((ahead) => ({ who: ["plan", ahead], n: M, from: SEED, small: true })),
    ...ORDERED.map(([, kind, how]) => ({ who: ["order", kind, how], n: M, from: SEED + 70000 })),
  ]);
  const out = [];
  const say = (x = "") => out.push(x);
  const man = (x) => Math.round(x / 10000), pct = (x) => Math.round(x);
  const games = {};

  say(`# 자동으로 돌린 값: 사람 일곱 × ${N}판`);
  say();
  say("사람이 해 본 값이 아니다. 괄호 안은 기획서 RISK-08의 값. ±10%p를 벗어나면 `다름`.");
  say();
  say("| 사람 | 겨울을 남 | 40만 | 80만 | 남긴 돈(가운데, 만) | 남긴 돈(평균, 만) | |");
  say("|---|---|---|---|---|---|---|");
  for (const [i, name] of names.entries()) {
    const g = (games[name] = got[i]);
    const v = [share(g, (s) => s.end !== "failed"), share(g, (s) => s.money >= 400000), share(g, (s) => s.money >= 800000)];
    const p = PLAN[name], far = v.some((x, i) => Math.abs(x - p[i]) > 10);
    say(`| ${name} | ${v.map((x, i) => `${pct(x)}% (${p[i]})`).join(" | ")} | ${man(middle(g.map((s) => s.money)))} (${p[3]}) | ${man(saved(g))} | ${far ? "다름" : ""} |`);
  }
  say();
  say(`- 늘 같은 방법 ${SAMES.length}가지의 1등: ${bestSame.name}`);
  say(`- 소식만 ${FOLLOWS.length}가지의 1등: ${bestFollow.name}`);

  say();
  say("## 자릿세를 내는 비율과 주마다 하루 이득");
  say();
  say("| 사람 | 자릿세 1~4 (외상 포함) | 하루 이득 1~4주 (만) | 외상을 진 판 가운데 겨울을 남 |");
  say("|---|---|---|---|");
  for (const name of ["서툼", "보통", "계획"]) {
    const g = games[name];
    const paid = [5, 10, 15, 20].map((d) => pct(share(g, (s) => s.day > d || (s.day === d && s.end !== "failed"))));
    const week = [0, 1, 2, 3].map((w) => (mean(g.flatMap((s) => s.log.filter((e) => Math.ceil(e.day / 5) === w + 1).map((e) => e.gain))) / 10000).toFixed(1));
    const owed = g.filter((s) => s.credits);
    say(`| ${name} | ${paid.join(" → ")}% | ${week.join(" → ")} | ${owed.length ? `${pct(share(owed, (s) => s.end !== "failed"))}% (${owed.length}판)` : "없음"} |`);
  }
  say();
  say("기획서: 보통 100 → 98 → 94 → 83%, 이득 3.7 → 5.2 → 8.7 → 16.9. 계획 4.7 → 8.2 → 17.4 → 36.6. 외상 67%. 서툰 사람의 셋째 자릿세 87%.");

  const days = games["계획"].flatMap((s) => s.log);
  say();
  say("## 자리와 값 (계획하는 사람)");
  say();
  say("| 자리 | 서는 비율 (기획서) | 하루 이득, 만 (기획서) |");
  say("|---|---|---|");
  const PP = { school: [20, 15], market: [29, 16.1], station: [26, 18.3], park: [25, 17.1] };
  for (const p of PLACES) {
    const e = days.filter((x) => x.place === p);
    say(`| ${D.places[p].name} | ${pct((100 * e.length) / days.length)}% (${PP[p][0]}) | ${(mean(e.map((x) => x.gain)) / 10000).toFixed(1)} (${PP[p][1]}) |`);
  }
  say();
  say("| 주 | 싸게 | 제값 | 비싸게 |");
  say("|---|---|---|---|");
  for (let w = 1; w <= 4; w++) {
    const e = days.filter((x) => Math.ceil(x.day / 5) === w);
    say(`| ${w} | ${PRICES.map((c) => pct((100 * e.filter((x) => x.price === c).length) / e.length) + "%").join(" | ")} |`);
  }
  say();
  say("기획서: 주마다 15~60% 사이.");

  say();
  say("## 첫 비법에 따른 남긴 돈 (계획하는 사람)");
  say();
  const by = ids.map((id, i) => [D.secrets[id].name, saved(got[names.length + i])]);
  const avg = mean(by.map((x) => x[1]));
  say(`| 비법 | 남긴 돈 (만, ${M}판) | 평균 = 1.0 |`);
  say("|---|---|---|");
  for (const [n, v] of by.sort((a, b) => b[1] - a[1])) say(`| ${n} | ${man(v)} | ${(v / avg).toFixed(2)} |`);
  say();
  say("기획서: 평균의 ±10% 안. 단체 주문은 보고 고름.");

  say();
  say("## 앞을 보는 날 수");
  say();
  say(`- 오늘만: ${man(saved(got[names.length + ids.length]))}만, 모레까지: ${man(saved(got[names.length + ids.length + 1]))}만 (기획서: 140만, 156만)`);
  say();
  say("## 단체 주문 (위의 표는 모두 주문을 안 받은 값)");
  say();
  say("| 사람 | 주문을 | 남긴 돈(평균, 만) | 받은 비율 | 지킨 비율 | 겨울을 남 |");
  say("|---|---|---|---|---|---|");
  ORDERED.forEach(([n, , how], i) => {
    const g = got[names.length + ids.length + 2 + i], e = g.flatMap((s) => s.log);
    const offered = e.filter((x) => D.order.nights.includes(x.day)).length, took = e.filter((x) => x.took).length;
    say(`| ${n} | ${how} | ${man(saved(g))} | ${pct((100 * took) / offered)}% | ${took ? pct((100 * e.filter((x) => x.order?.kept).length) / took) + "%" : "-"} | ${pct(share(g, (s) => s.end !== "failed"))}% |`);
  });
  say();
  say(`걸린 시간 ${((Date.now() - began) / 1000).toFixed(0)}초`);
  console.log(out.join("\n"));
}

if (isMainThread && require.main === module) main();
module.exports = { run, play, planner, normal, clumsy, SAMES, FOLLOWS };
