// 규칙. 화면을 모른다. 무작위는 판의 씨앗에서만 나온다.
(function (root) {
  "use strict";
  const D = typeof module !== "undefined" && module.exports ? require("./data.js") : root.BungeoData;
  const PLACES = Object.keys(D.places);
  const PRICES = Object.keys(D.prices);
  const GOODS = Object.keys(D.goods);

  const round = (x, unit = 1) => Math.round(x / unit + 1e-9) * unit;
  const cut = (x) => Math.floor(x + 1e-9);

  // 씨앗, 줄기 이름, 날로 정해지는 무작위. 줄기가 달라 서로 영향을 주지 않는다
  function stream(seed, name, day) {
    let h = 2166136261;
    for (const c of `${seed}|${name}|${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeNews(seed) {
    const r = stream(seed, "news", 0);
    const special = Object.keys(D.news).filter((n) => n !== "plain");
    const out = [];
    for (let day = 1; day <= D.days; day++) {
      if (day < D.rush.from && r() < D.plainChance) out.push("plain");
      else {
        const can = special.filter((n) => n !== out[out.length - 1]);
        out.push(can[Math.floor(r() * can.length)]);
      }
    }
    return out;
  }

  const each = (keys, f) => Object.fromEntries(keys.map((k) => [k, f(k)]));

  function newGame(seed) {
    return {
      version: D.version, seed, day: 1, phase: "morning", // morning → (secret) → night → morning … → end
      money: D.startMoney,
      levels: each(GOODS, () => 0),
      seats: each(PLACES, () => D.seats.max),
      regulars: each(PLACES, () => 0),
      secrets: [], offer: [],
      news: makeNews(seed),
      waiting: each(PLACES, () => 0), // 번호표를 들고 돌아간 손님
      kept: 0, // 보온통에 남은 봉지
      soldOut: false, // 어제 하나도 남기지 않았는지
      credits: 0, debt: 0,
      log: [], bought: [], end: null,
      offerOrder: null, order: null, // 오늘 밤 온 주문, 받아 둔 주문
      spent: 0, // 어젯밤 살 것에 쓴 돈
    };
  }

  const having = (s, key) => s.secrets.map((id) => D.secrets[id]).filter((x) => x[key] !== undefined);
  const times = (s, key) => having(s, key).reduce((a, x) => a * x[key], 1);
  const newsOf = (s, day = s.day) => s.news[day - 1];
  const step = (s, g) => D.goods[g].steps[s.levels[g]];
  const panSize = (s) => step(s, "pan") + having(s, "panPlus").reduce((a, x) => a + x.panPlus, 0);

  const newsDays = (s) => 3 + having(s, "newsAhead").reduce((a, x) => a + x.newsAhead, 0); // 오늘부터 며칠 치가 보이는지
  const newsRate = (s, place, day = s.day) => having(s, "floorNews").reduce((a, x) => Math.max(a, x.floorNews), D.news[newsOf(s, day)][place]);

  // 고르기 전에 보이는 것. 판을 바꾸지 않는다
  function preview(s, place, price, pan = panSize(s)) {
    const P = D.places[place], V = D.prices[price];
    const news = D.news[newsOf(s)][place]; // 대목 값은 원래 배율로 본다
    let mean = P.guests * newsRate(s, place) * step(s, "lamp") * (s.seats[place] / D.seats.max) * V.guests * times(s, "guests");
    for (const x of having(s, "freshGuests")) if (s.seats[place] >= x.freshSeats) mean *= x.freshGuests;
    if (s.soldOut) mean *= times(s, "soldOutGuests");
    if (s.day >= D.rush.from) mean *= D.rush.guests;

    let unit = step(s, "filling") * P.price * V.price * times(s, "price");
    for (const x of having(s, "bigPrice")) if (news >= x.bigNews) unit *= x.bigPrice;
    unit = round(unit, 100);

    const reg = s.regulars[place];
    const sure = reg + s.waiting[place]; // 흔들리지 않고 오는 손님
    const low = round(mean * (1 - P.spread)) + sure;
    const high = round(mean * (1 + P.spread)) + sure;
    const mid = round(mean) + sure;
    const more = reg * (having(s, "regularBags").reduce((a, x) => Math.max(a, x.regularBags), 1) - 1); // 단골이 더 사는 봉지
    const cost = round(D.baseCost * P.cost * times(s, "cost"));
    const due = s.order && s.order.day === s.day ? s.order : null, here = !!due && due.place === place;
    const bake = Math.max(0, Math.min(Math.min(pan, high + more + (here ? due.bags : 0)) - s.kept, Math.floor(s.money / cost)));
    const stock = s.kept + bake;
    const kept = here && stock >= due.bags; // 주문에 먼저 내고 남은 것을 손님에게
    const free = stock - (kept ? due.bags : 0);
    const extra = !due ? 0 : kept ? due.pay : -due.fine;
    const gain = (guests) => Math.min(guests + more, free) * unit - bake * cost + extra;
    return { place, price, mean, unit, low, high, mid, sure, more, bake, stock, free, cost, due, kept, gainLow: gain(low), gainHigh: gain(high), gainMid: gain(mid) };
  }

  // 장사. guests를 주면 흔들림 대신 그 손님 수를 쓴다(시험용)
  function open(s, place, price, guests) {
    if (s.phase !== "morning") throw new Error("아침이 아님");
    const v = preview(s, place, price);
    const P = D.places[place], V = D.prices[price];
    if (guests === undefined) {
      const shake = (stream(s.seed, "guests", s.day)() * 2 - 1) * P.spread;
      guests = round(v.mean * (1 + shake)) + v.sure;
    }
    s.money -= v.bake * v.cost; // ① 재료비 ② 손님
    const sold = Math.min(guests + v.more, v.free), left = v.free - sold;
    // 단골이 먼저 산다. 세 봉지를 다 못 산 단골도 그냥 돌아간 것으로 센다
    const perOne = s.regulars[place] ? 1 + v.more / s.regulars[place] : 1, forReg = s.regulars[place] * perOne;
    const away = sold >= forReg ? guests + v.more - sold : guests - Math.floor(sold / perOne);
    s.money += sold * v.unit; // ③
    let order = null;
    if (v.due) {
      const got = v.kept ? v.due.pay : 0 - Math.min(v.due.fine, s.money);
      s.money += got;
      order = { bags: v.due.bags, kept: v.kept, got };
      s.order = null;
    }

    const before = s.regulars[place];
    let reg = before; // ④
    if (away > 0) reg = cut(reg * D.regular.turnedAway);
    else reg += round((guests - before) * Math.min(1, P.regular * V.regular * times(s, "newRegular")));
    reg = Math.min(reg, D.regular.max);
    reg = cut(reg * V.keep); // ⑤
    for (const x of having(s, "leftRegular")) reg += left * x.leftRegular; // ⑥
    s.regulars[place] = Math.min(reg, D.regular.max);
    s.waiting[place] = having(s, "comeBack").length ? away : 0;
    const keepAway = having(s, "keepAway").length > 0;
    for (const p of PLACES) if (p !== place && !keepAway) s.regulars[p] = cut(s.regulars[p] * D.regular.away); // ⑦

    const use = having(s, "seatUse").reduce((a, x) => Math.min(a, x.seatUse), D.seats.use); // ⑧
    for (const p of PLACES) {
      s.seats[p] = p === place ? Math.max(0, s.seats[p] - use) : Math.min(D.seats.max, s.seats[p] + D.seats.rest);
    }
    s.kept = having(s, "keepLeft").length ? left : 0;
    s.soldOut = left === 0;

    const entry = {
      day: s.day, news: newsOf(s), place, price, guests, unit: v.unit, bake: v.bake, sold, away, left,
      earned: sold * v.unit, paid: v.bake * v.cost, regular: s.regulars[place] - before, order, buys: [], took: false,
    };
    entry.gain = entry.earned - entry.paid + (order ? order.got : 0);
    s.log.push(entry);
    s.bought = [];
    s.offerOrder = D.order.nights.includes(s.day) ? makeOrder(s) : null;
    if (s.day % D.rent.every === 0) payRent(s, entry);
    else s.phase = "night";
    return entry;
  }

  // 그날 배율이 가장 높은 자리를 뺀 셋 가운데 하나에서 온다
  function makeOrder(s) {
    const O = D.order, day = s.day + O.ahead, news = D.news[newsOf(s, day)];
    const top = PLACES.reduce((a, p) => (news[p] > news[a] ? p : a));
    const can = PLACES.filter((p) => p !== top);
    const place = can[Math.floor(stream(s.seed, "orders", s.day)() * can.length)];
    const bags = round(step(s, "pan") * O.share);
    const pay = round(bags * step(s, "filling") * D.places[place].price * O.pay * times(s, "orderPay"), 1000);
    return { day, place, bags, pay, fine: round(pay * O.fine * times(s, "orderFine"), 1000) };
  }
  function takeOrder(s) {
    if (s.phase !== "night" || !s.offerOrder) throw new Error("받을 주문이 없음");
    s.order = s.offerOrder;
    s.log[s.log.length - 1].took = true;
  }
  function dropOrder(s) {
    if (s.phase !== "night" || !s.log[s.log.length - 1].took) return;
    s.order = null;
    s.log[s.log.length - 1].took = false;
  }

  const nextRentDay = (s) => Math.ceil(s.day / D.rent.every) * D.rent.every;
  const rentDue = (s) => D.rent.amounts[nextRentDay(s) / D.rent.every - 1] + s.debt;

  function payRent(s, entry) {
    const due = rentDue(s), last = s.day === D.days, had = s.money;
    entry.rent = { due, had, short: Math.max(0, due - had), credit: 0, filled: false };
    if (had >= due) {
      s.money -= due;
      s.debt = 0;
    } else if (!last && s.credits < D.rent.credits) {
      s.credits++;
      s.debt = entry.rent.credit = round((due - had) * D.rent.creditRate, 1000);
      s.money = 0;
    } else {
      s.money = 0;
      finish(s, D.failed.id);
      return;
    }
    if (last) {
      finish(s, D.ends.find((e) => s.money >= e.from).id);
      return;
    }
    if (s.money < D.rent.floor) {
      s.money = D.rent.floor;
      entry.rent.filled = true;
    }
    s.offer = drawSecrets(s);
    s.phase = "secret";
  }

  function finish(s, id) {
    s.phase = "end";
    s.end = id;
  }

  function drawSecrets(s) {
    const r = stream(s.seed, "secrets", s.day);
    const can = Object.keys(D.secrets).filter((id) => !s.secrets.includes(id) && !s.secrets.some((h) => D.secrets[h].not === id));
    const out = [];
    while (out.length < D.secretChoices && can.length) out.push(can.splice(Math.floor(r() * can.length), 1)[0]);
    return out;
  }

  function takeSecret(s, id) {
    if (s.phase !== "secret" || !s.offer.includes(id)) throw new Error("고를 수 없는 비법: " + id);
    s.secrets.push(id);
    s.log[s.log.length - 1].secret = id;
    s.offer = [];
    s.phase = "night";
  }

  function costOf(s, g) {
    const base = D.goods[g].costs[s.levels[g]];
    if (base === undefined) return null; // 다 키움
    return g === "pan" && having(s, "panCost").length ? round(base * times(s, "panCost"), 1000) : base;
  }

  const canBuy = (s, g) => s.phase === "night" && costOf(s, g) !== null && s.money >= costOf(s, g);

  function buy(s, g) {
    if (!canBuy(s, g)) throw new Error("살 수 없음: " + g);
    const cost = costOf(s, g);
    s.money -= cost;
    s.levels[g]++;
    s.bought.push({ g, cost });
    s.log[s.log.length - 1].buys.push(g);
  }

  function undoBuy(s) {
    if (s.phase !== "night" || !s.bought.length) return false;
    const { g, cost } = s.bought.pop();
    s.money += cost;
    s.levels[g]--;
    s.log[s.log.length - 1].buys.pop();
    return true;
  }

  function nextDay(s) {
    if (s.phase !== "night") throw new Error("밤이 아님");
    s.spent = s.bought.reduce((a, x) => a + x.cost, 0);
    s.bought = [];
    s.offerOrder = null;
    s.day++;
    s.phase = "morning";
  }

  // 첫 판 도움말의 때. 말은 src/data.js의 hints. 위의 것이 먼저다
  const HINTS = {
    first: (s) => s.phase === "morning" && s.day === 1,
    seats: (s) => s.phase === "morning" && s.day === 2,
    ahead: (s) => s.phase === "morning" && [1, 2].some((i) => s.day + i <= D.days && PLACES.some((p) => D.news[newsOf(s, s.day + i)][p] > 2)),
    dear: (s, v) => !!v && v.price !== "dear" && v.mid > panSize(s),
    cheap: (s, v) => !!v && v.price !== "cheap" && v.mid < panSize(s) / 2,
    buy: (s) => s.phase === "night" && GOODS.some((g) => canBuy(s, g)),
    rent: (s) => s.phase === "night" && s.day === D.rent.every - 1,
    order: (s) => s.phase === "night" && !!s.offerOrder,
  };
  // seen: { 도움말: 나온 때 }. 아침에 하나, 밤에 하나까지
  const hintSlot = (s) => s.day * 2 + (s.phase === "morning" ? 0 : 1);
  function hint(s, place, price, seen) {
    if (Object.values(seen).includes(hintSlot(s))) return null;
    const v = s.phase === "morning" && place ? preview(s, place, price) : null;
    return Object.keys(HINTS).find((id) => !(id in seen) && HINTS[id](s, v)) || null;
  }

  // 저장과 기록: 씨앗과 고른 것만 남기고, 처음부터 다시 풀어 같은 판을 만든다
  function toRecord(s) {
    return {
      version: s.version, seed: s.seed, phase: s.phase,
      days: s.log.map((e) => ({ place: e.place, price: e.price, secret: e.secret, buys: [...e.buys], ...(e.took ? { order: true } : {}) })),
    };
  }

  // 읽을 수 없으면 오류를 낸다. before(s, 날)는 그날 장사를 하기 전에 불린다
  function replay(record, before) {
    if (!record || record.version !== D.version || !Number.isSafeInteger(record.seed)) throw new Error("판 번호나 씨앗이 다름");
    const s = newGame(record.seed);
    record.days.forEach((d, i) => {
      if (i) nextDay(s);
      if (!PLACES.includes(d.place) || !PRICES.includes(d.price)) throw new Error("모르는 자리나 값");
      if (before) before(s, d);
      open(s, d.place, d.price);
      if (d.secret) takeSecret(s, d.secret);
      for (const g of d.buys) buy(s, g);
      if (d.order) takeOrder(s);
    });
    if (record.phase === "morning" && s.phase === "night") nextDay(s);
    if (s.phase !== record.phase) throw new Error("끊긴 기록");
    return s;
  }

  // 내일 가장 많이 벌 수 있는 것을 다 구우려면 모자란 돈. 밤에 부른다
  function shortTomorrow(s) {
    const top = best(allOptions({ ...s, day: s.day + 1, money: 1e9 }));
    return Math.max(0, top.bake * top.cost - s.money);
  }

  const allOptions = (s) => PLACES.flatMap((p) => PRICES.map((v) => preview(s, p, v)));
  const best = (list) => list.reduce((a, b) => (b.gainMid > a.gainMid ? b : a));

  // 며칠이면 본전인지. 보통 날(모든 자리 4칸, 소식은 나오는 비율대로)의 가장 좋은 벌이가 얼마나 느는지로 셈한다
  function typicalGain(s) {
    const t = { ...s, day: Math.min(s.day + 1, D.days), seats: each(PLACES, () => D.seats.max - 1), money: 1e9, kept: 0, soldOut: false, order: null, waiting: each(PLACES, () => 0) };
    const plain = t.day < D.rush.from ? D.plainChance : 0;
    const names = Object.keys(D.news);
    return names.reduce((sum, n) => {
      const w = n === "plain" ? plain : (1 - plain) / (names.length - 1);
      return w ? sum + w * best(allOptions({ ...t, news: Array(D.days).fill(n) })).gainMid : sum;
    }, 0);
  }

  function payback(s, g) {
    const cost = costOf(s, g);
    if (cost === null) return null;
    const more = typicalGain({ ...s, levels: { ...s.levels, [g]: s.levels[g] + 1 } }) - typicalGain(s);
    return more > 0 ? Math.ceil(cost / more) : null;
  }

  // 어젯밤 아무것도 안 샀다면 있었을 돈. 산 것은 그대로 둔다
  const unspent = (t) => ({ ...t, money: t.money + t.spent });

  // 판을 돌아본다. 처음부터 다시 풀며 그날 보이던 예상의 가운데로 견준다
  function review(record) {
    const seen = [];
    const s = replay(record, (t, d) => seen.push({ best: best(allOptions(unspent(t))), why: reason(t, d) }));
    const days = s.log.map((e, i) => ({ ...e, best: seen[i].best, missed: seen[i].best.gainMid - e.gain }));
    const most = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a));
    const missed = most(days, (d) => d.missed);
    const rents = days.filter((d) => d.rent);
    return {
      top: most(days, (d) => d.gain),
      missed: missed.missed > 0 ? { ...missed, why: seen[missed.day - 1].why(missed.missed) } : null,
      tight: rents.length ? most(rents, (d) => d.rent.due - d.rent.had) : null,
    };
  }

  // 왜 아까웠는지. 그 자리에서 재료비, 칸, 틀, 값 하나만 좋았다면 얼마나 더 벌었을지 견준다.
  // 넷 다 놓친 돈의 절반이 안 되고 다른 자리가 1등이었으면 소식을 놓친 것
  function reason(t, d) {
    const v = preview(t, d.place, d.price);
    if (v.due && !v.kept) return () => "order"; // 그날 받은 주문을 못 지켰으면 이것이 먼저
    const now = v.gainMid;
    const gains = {
      money: preview(unspent(t), d.place, d.price).gainMid - now,
      seats: preview({ ...t, seats: { ...t.seats, [d.place]: D.seats.max } }, d.place, d.price).gainMid - now,
      pan: preview(t, d.place, d.price, 1e6).gainMid - now,
      price: best(PRICES.map((c) => preview(t, d.place, c))).gainMid - now,
    };
    const other = best(allOptions(unspent(t))).place !== d.place;
    return (lost) => {
      const top = Object.keys(gains).reduce((a, b) => (gains[b] > gains[a] ? b : a));
      if (other && gains[top] < lost / 2) return "news";
      return gains[top] > 0 ? top : null;
    };
  }

  // 첫 주와 넷째 주에 같은 소식이 있던 날 [앞, 뒤]. 없으면 null
  function growth(s) {
    const last = D.days - D.rent.every;
    for (const early of s.log.filter((e) => e.day <= D.rent.every)) {
      const late = s.log.filter((e) => e.day > last && e.news === early.news).pop();
      if (late) return [early, late];
    }
    return null;
  }

  // 붙여 넣은 글에서 기록 줄을 찾는다
  function parseRecord(text) {
    const line = String(text).split("\n").find((x) => x.trim().startsWith("{"));
    if (!line) throw new Error("기록이 없음");
    return JSON.parse(line);
  }

  const API = {
    hint, hintSlot, HINTS,
    D, PLACES, PRICES, GOODS, stream, makeNews, newGame, newsOf, newsDays, newsRate, preview, open, nextRentDay, rentDue, takeSecret,
    costOf, canBuy, buy, undoBuy, nextDay, takeOrder, dropOrder, shortTomorrow, allOptions, best, typicalGain, payback, panSize, step, toRecord, replay, review, growth, parseRecord,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.BungeoRules = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
