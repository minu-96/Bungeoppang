// 그리기와 누르기. 셈은 모두 src/rules.js의 함수를 부른다.
(function () {
  "use strict";
  const R = globalThis.BungeoRules, D = R.D, T = D.text;
  const app = document.getElementById("app");
  const DEV = new URLSearchParams(location.search).has("dev");
  const KEY = { save: "bungeo.save", prev: "bungeo.save.prev", best: "bungeo.best", seen: "bungeo.seen", past: "bungeo.past" };

  let s = null; // 지금 판
  let ui = { place: null, price: "fair", secret: null };
  let noSave = false; // 시험 메뉴로 돈을 더한 판은 저장하지 않는다
  let timers = [];

  const num = (n) => Math.round(n).toLocaleString("ko-KR");
  const say = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, k) => values[k]);
  const won = (n) => say(T.won, { n: num(n) });

  // ── 저장. 막혀 있어도 한 판은 된다 ──
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장을 쓸 수 없음 */ } },
    drop(k) { try { localStorage.removeItem(k); } catch { /* 저장을 쓸 수 없음 */ } },
  };
  function save() {
    if (noSave) return;
    const old = store.get(KEY.save);
    if (old) store.set(KEY.prev, old);
    store.set(KEY.save, JSON.stringify(R.toRecord(s)));
  }
  function clearSave() {
    store.drop(KEY.save);
    store.drop(KEY.prev);
  }
  function load() {
    const texts = [store.get(KEY.save), store.get(KEY.prev)].filter((x) => x !== null);
    for (const x of texts) {
      try { return { game: R.replay(JSON.parse(x)) }; } catch { /* 앞의 저장을 본다 */ }
    }
    return { broken: texts.length > 0 };
  }

  const read = (k, or) => {
    try { return JSON.parse(store.get(k)) || or; } catch { return or; }
  };

  // ── 도움말 ──
  let shown = null; // 지금 화면에 나와 있는 것 { day, phase, id }
  const past = () => read(KEY.past, null); // 지난 판 { day, why, hard }
  const isFirstGame = () => !past() && !bestMoney();
  function hintLine() {
    const old = past();
    if (s.phase === "morning" && s.day === 1 && old && old.why && T.why[old.why]) {
      return `<p class="hint">${say(T.lastWinter, { day: Number(old.day), why: T.why[old.why] })}</p>`;
    }
    if (!isFirstGame()) return "";
    if (!shown || shown.day !== s.day || shown.phase !== s.phase) {
      const seen = read(KEY.seen, {});
      const id = R.hint(s, ui.place, ui.price, seen);
      if (!id) return "";
      shown = { day: s.day, phase: s.phase, id };
      store.set(KEY.seen, JSON.stringify({ ...seen, [id]: R.hintSlot(s) }));
    }
    return `<p class="hint" role="status">${T.hints[shown.id]}</p>`;
  }
  // 끝난 판에서 다음 판으로 가져갈 것
  function remember() {
    const missed = R.review(R.toRecord(s)).missed, early = s.end === D.failed.id && s.day <= D.rent.every * 3;
    store.set(KEY.past, JSON.stringify({ day: missed ? missed.day : 0, why: missed ? missed.why : null, hard: early ? ((past() || {}).hard || 0) + 1 : 0 }));
  }
  const ruleLines = () => [...T.rules, ...Object.keys(T.hints).filter((id) => id in read(KEY.seen, {})).map((id) => T.hints[id]),
    ...((past() || {}).hard >= D.hardLosses ? [T.hardHint] : [])];

  // ── 조각 ──
  const pressed = (on) => `aria-pressed="${on ? "true" : "false"}"`;

  function top() {
    const later = s.phase !== "morning"; // 장사가 끝났으면 다음 자릿세를 본다
    const t = later && s.day < D.days ? { ...s, day: s.day + 1 } : s;
    const day = R.nextRentDay(t), due = R.rentDue(t), short = due - s.money;
    const cells = Array.from({ length: D.days }, (_, i) => {
      const d = i + 1;
      return `<i class="${d < s.day ? "gone" : d === s.day ? "now" : ""} ${d % D.rent.every ? "" : "rentday"}"></i>`;
    }).join("");
    return `<header id="top"><div class="hud">
      <b>${say(T.day, { day: s.day, days: D.days })}</b><b>${won(s.money)}</b>
      <span class="rent">${short > 0 ? say(T.rentShort, { day, n: num(short) }) : say(T.rentReady, { day, n: num(due) })}</span>
    </div><div class="days" aria-hidden="true">${cells}</div></header>`;
  }

  function news(from) {
    const items = [...T.when.keys()].slice(0, R.newsDays(s)).filter((i) => i >= from && s.day + i <= D.days)
      .map((i) => `<li class="${i ? "later" : ""}"><small>${T.when[i]}</small><b>${D.news[R.newsOf(s, s.day + i)].name}</b></li>`);
    const rush = s.day >= D.rush.from ? `<li class="rush later">${T.rush}</li>` : "";
    return items.length ? `<ul class="news">${items.join("")}${rush}</ul>` : "";
  }

  const owned = () => s.secrets.length
    ? `<details class="soft"><summary>${s.secrets.map((id) => D.secrets[id].name).join(" · ")}</summary><ul>${s.secrets.map((id) => `<li><b>${D.secrets[id].name}</b> ${D.secrets[id].line}</li>`).join("")}</ul></details>`
    : "";

  const menu = () => `<div class="menu"><details><summary>${T.rulesTitle}</summary><ul>${ruleLines().map((x) => `<li>${x}</li>`).join("")}</ul></details>
    <button data-do="restart">${T.restart}</button></div>${DEV ? devMenu() : ""}`;

  // ── 화면 ──
  function first() {
    const { game, broken } = load();
    document.body.dataset.week = 1;
    app.innerHTML = `<section class="first"><div><h1>${T.title}</h1><p>${T.ask}</p></div>
      ${broken ? `<p class="warn" role="alert">${T.broken}</p>` : ""}
      <ul>${T.rules.map((x) => `<li>${x}</li>`).join("")}</ul>
      ${bestLine()}
      ${game ? `<button class="btn main" data-do="resume">${say(T.resume, { day: game.day })}</button>` : ""}
      <button class="btn ${game ? "" : "main"}" data-do="${game ? "restart" : "start"}">${T.start}</button></section>${DEV ? devMenu() : ""}`;
    if (broken) clearSave();
  }

  function morning() {
    const range = (a, b) => (a === b ? num(a) : `${num(a)}~${num(b)}`);
    const thousand = (n) => Math.round(n / 1000) * 1000;
    const cards = R.PLACES.map((p) => {
      const v = R.preview(s, p, ui.price), P = D.places[p];
      const ahead = [...T.when.keys()].slice(0, R.newsDays(s)).filter((i) => s.day + i <= D.days).map((i) => `${T.when[i]} ×${R.newsRate(s, p, s.day + i)}`).join(" · ");
      return `<button class="card pick" data-place="${p}" ${pressed(ui.place === p)}>
        <span class="row"><span class="name">${P.name}</span><span class="soft">${ahead}</span></span>
        <span class="row"><span>${T.seats} <span class="seats">${"●".repeat(s.seats[p])}${"○".repeat(D.seats.max - s.seats[p])}</span></span>${s.order && s.order.place === p ? `<b class="tag">${s.order.day === s.day ? "" : `${T.when[s.order.day - s.day]} · `}${say(T.orderTag, { n: s.order.bags })}</b>` : ""}<span>${say(T.regular, { n: s.regulars[p] })}</span></span>
        <span class="forecast">${say(T.forecast, { guests: range(v.low, v.high), stock: v.stock, money: range(thousand(v.gainLow), thousand(v.gainHigh)) })}</span>
        <span class="soft line">${P.line}</span></button>`;
    }).join("");
    app.innerHTML = `${top()}${news(0)}${owned()}${cards}
      <div class="foot">${hintLine()}<div class="prices">${R.PRICES.map((c) => `<button class="price" data-price="${c}" ${pressed(ui.price === c)}>${D.prices[c].name}</button>`).join("")}</div>
      <button class="btn main" data-do="open" ${ui.place ? "" : "disabled"}>${T.open}</button></div>${menu()}`;
  }

  function resultLines() {
    const e = s.log[s.log.length - 1];
    const out = [`<p>${say(T.sold, { guests: e.guests, sold: e.sold })}</p>`];
    if (e.away) out.push(`<p>${say(T.away, { n: e.away })}</p>`);
    if (e.left) out.push(`<p>${say(T.left, { n: e.left })}</p>`);
    if (e.order) out.push(`<p class="${e.order.kept ? "" : "warn"}">${e.order.kept ? say(T.orderKept, { n: e.order.bags }) : say(T.orderMissed, { n: num(-e.order.got) })}</p>`);
    out.push(`<p class="gain">${e.gain >= 0 ? "+" : ""}${won(e.gain)}</p>`);
    if (e.regular) out.push(`<p>${say(e.regular > 0 ? T.regularUp : T.regularDown, { n: Math.abs(e.regular) })}</p>`);
    return out;
  }

  function rentLines() {
    const r = s.log[s.log.length - 1].rent;
    if (!r) return "";
    const lines = [r.short ? say(T.rentCredit, { n: num(r.credit) }) : say(T.rentPaid, { n: num(r.due) })];
    if (r.filled) lines.push(say(T.filled, { n: num(D.rent.floor) }));
    return `<section class="card notice">${lines.map((x) => `<p>${x}</p>`).join("")}</section>`;
  }

  function shop() {
    const show = { pan: (n) => num(n), filling: (n) => won(n), lamp: (n) => `×${n}` };
    const rows = R.GOODS.map((g) => {
      const G = D.goods[g], lv = s.levels[g], cost = R.costOf(s, g);
      const days = cost === null ? null : R.payback(s, g);
      const note = cost === null ? "" : s.money < cost ? say(T.lacking, { n: num(cost - s.money) }) : days ? say(T.payback, { n: days }) : "";
      return `<section class="card goods"><div><p><span class="name">${G.name}</span> <span class="soft">${say(T.level, { n: lv })}</span></p>
        <p>${G.does} ${show[g](G.steps[lv])}${cost === null ? "" : ` → <b>${show[g](G.steps[lv + 1])}</b>`}</p>
        <p class="soft">${note}</p></div>
        ${cost === null ? "" : `<button class="btn" data-buy="${g}" aria-label="${G.name} ${won(cost)}" ${R.canBuy(s, g) ? "" : "disabled"}>${won(cost)}</button>`}</section>`;
    }).join("");
    const short = Math.ceil(R.shortTomorrow(s) / 1000) * 1000;
    return `${news(1)}${orderCard()}${rows}<div class="foot">${hintLine()}${short ? `<p class="warn" role="status">${say(T.runShort, { n: num(short) })}</p>` : ""}
      <div class="pair">${s.bought.length ? `<button class="btn" data-do="undo">${T.undo}</button>` : ""}<button class="btn main" data-do="next">${T.next}</button></div></div>${menu()}`;
  }

  function secrets() {
    const cards = s.offer.map((id) => {
      const x = D.secrets[id];
      return `<button class="card pick" data-secret="${id}" ${pressed(ui.secret === id)}><span class="row"><span class="name">${x.name}</span><span class="soft">${x.kind}</span></span><span>${x.line}</span></button>`;
    }).join("");
    return `<p class="notice">${T.secretAsk}</p>${cards}<div class="foot"><button class="btn main" data-do="secret" ${ui.secret ? "" : "disabled"}>${T.secretTake}</button></div>${menu()}`;
  }

  function evening(slow) {
    const lines = resultLines();
    app.innerHTML = `${top()}<section class="card result" aria-live="polite">${lines.join("")}</section>
      <div id="rest" style="display:contents">${rentLines()}${owned()}${s.phase === "secret" ? secrets() : shop()}</div>`;
    if (!slow || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // 온 손님 → 판 것 → 돈 → 단골. 누르면 바로 넘긴다
    const hidden = [...app.querySelectorAll(".result p")].slice(1), rest = document.getElementById("rest");
    hidden.forEach((x) => (x.style.visibility = "hidden"));
    rest.style.display = "none";
    const all = () => {
      stopTimers();
      hidden.forEach((x) => (x.style.visibility = ""));
      rest.style.display = "contents";
    };
    const gap = Math.min(D.ui.lineGap, (s.day >= D.ui.fastFrom ? D.ui.fastTotal : D.ui.total) / lines.length);
    hidden.forEach((x, i) => timers.push(setTimeout(() => (x.style.visibility = ""), gap * (i + 1))));
    timers.push(setTimeout(all, gap * lines.length));
    app.querySelector(".result").addEventListener("click", all);
  }
  const stopTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  const endName = () => (s.end === D.failed.id ? D.failed : D.ends.find((e) => e.id === s.end)).name;
  const bestMoney = () => Number(store.get(KEY.best)) || 0;
  const bestLine = () => (bestMoney() ? `<p class="soft">${T.bestMoney} ${won(bestMoney())}</p>` : "");
  // 받아 둔 주문이나 오늘 밤 온 주문
  const orderAt = (o) => say(T.orderAt, { when: T.when[o.day - s.day], place: D.places[o.place].name, n: o.bags });
  function orderCard() {
    const o = s.offerOrder || s.order;
    if (!o) return "";
    const took = s.order === o || !!s.log.at(-1).took;
    const terms = s.offerOrder ? `<p>${say(T.orderTerms, { pay: num(o.pay), fine: num(o.fine) })}</p>` : "";
    const button = s.offerOrder ? `<button class="btn" data-do="${took ? "dropOrder" : "takeOrder"}">${took ? T.undo : T.orderTake}</button>` : "";
    return `<section class="card order${took ? " took" : ""}"><p class="row"><span><span class="soft">${T.order}</span> <b class="name">${orderAt(o)}</b></span></p>
      <div class="goods"><div>${terms}</div>${button}</div></section>`;
  }

  const signed = (n) => `${n >= 0 ? "+" : ""}${won(n)}`;
  const spot = (place, price) => `${D.places[place].name} · ${D.prices[price].name}`;
  const dayName = (d) => `${say(T.dayOnly, { day: d.day })} · ${D.news[d.news].name}`;

  function ending() {
    const failed = s.end === D.failed.id;
    const v = R.review(R.toRecord(s)), row = (title, body) => `<section class="card"><p class="soft">${title}</p>${body}</section>`;
    const m = v.missed, t = v.tight, g = R.growth(s);
    app.innerHTML = `<section class="end"><div><h1>${endName()}</h1>
      ${failed ? `<p class="warn">${say(T.lost, { week: s.day / D.rent.every, n: num(s.log.at(-1).rent.short) })}</p>` : ""}</div>
      <div><p class="soft">${T.savedMoney}</p><p class="money">${won(s.money)}</p>${bestLine()}</div>
      ${m ? row(T.missedDay, `<p class="row"><span class="name">${dayName(m)}</span><b class="warn">${m.why ? T.why[m.why] : ""}</b></p>
        <p>${spot(m.place, m.price)} ${signed(m.gain)}</p><p>→ <b>${spot(m.best.place, m.best.price)} ${signed(m.best.gainMid)}</b></p>`) : ""}
      ${row(T.topDay, `<p class="row"><span class="name">${dayName(v.top)}</span><b>${signed(v.top.gain)}</b></p><p>${spot(v.top.place, v.top.price)}</p>`)}
      ${g ? row(D.news[g[0].news].name, `<p><span class="name">${say(T.dayOnly, { day: g[0].day })}</span> ${signed(g[0].gain)} → <span class="name">${say(T.dayOnly, { day: g[1].day })}</span> <b>${signed(g[1].gain)}</b></p>`) : ""}
      ${t ? row(T.tightDay, `<p class="row"><span class="name">${say(T.dayOnly, { day: t.day })}</span><b>${won(t.rent.had)} / ${won(t.rent.due)}</b></p>`) : ""}
      ${s.secrets.length ? row(T.chosen, `<p>${s.secrets.map((id) => D.secrets[id].name).join(" · ")}</p>`) : ""}
      </section><div class="foot"><div class="pair"><button class="btn" data-do="copy">${T.copy}</button><button class="btn main" data-do="again">${T.again}</button></div></div>
      <div class="menu"><span id="copied" role="status"></span><span>${s.seed}</span></div>`;
  }

  // 사람이 읽을 줄과, 붙여 넣으면 같은 판이 다시 되는 줄
  function recordText() {
    const lines = s.log.map((e) => [dayName(e), spot(e.place, e.price), `${T.seats} ${e.guests}`, `${e.sold}/${e.sold + e.left}`, signed(e.gain),
      ...e.buys.map((g) => D.goods[g].name), ...(e.secret ? [D.secrets[e.secret].name] : []), ...(e.took ? [T.orderTake] : []), ...(e.order ? [e.order.kept ? say(T.orderTag, { n: e.order.bags }) : T.why.order] : [])].join(" · "));
    return [T.title, `${endName()} ${won(s.money)}`, ...lines, JSON.stringify(R.toRecord(s))].join("\n");
  }
  async function toClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { // 파일로 열었거나 http라 막힌 브라우저
      const box = document.createElement("textarea");
      box.value = text;
      box.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
      document.body.append(box);
      box.select();
      const ok = document.execCommand("copy");
      box.remove();
      return ok;
    }
  }

  function draw(slow) {
    stopTimers();
    document.body.dataset.week = Math.ceil(s.day / D.rent.every);
    if (s.phase === "morning") morning();
    else if (s.phase === "end") ending();
    else evening(slow);
  }
  function drawTop(slow) {
    draw(slow);
    scrollTo(0, 0);
  }

  // ── 누르기 ──
  function begin(seed = Math.floor(Math.random() * 1e6)) {
    clearSave();
    noSave = false;
    s = R.newGame(seed);
    ui = { place: null, price: "fair", secret: null };
    drawTop();
  }
  const doing = {
    start: () => begin(),
    again: () => begin(),
    async copy() {
      const ok = await toClipboard(recordText());
      if (ok) document.getElementById("copied").textContent = T.copied;
    },
    restart() { // 창을 띄울 수 없는 곳(아티팩트)에서도 되게 화면 안에서 묻는다
      app.querySelector(".ask")?.remove();
      app.insertAdjacentHTML("beforeend", `<div class="ask" role="alertdialog" aria-label="${T.restart}"><p>${T.restartAsk}</p>
        <div class="pair"><button class="btn" data-do="stay">${T.undo}</button><button class="btn main" data-do="again">${T.restart}</button></div></div>`);
      app.querySelector(".ask .btn").focus();
    },
    stay: () => app.querySelector(".ask")?.remove(),
    resume() {
      s = load().game;
      drawTop();
    },
    open() {
      R.open(s, ui.place, ui.price);
      ui = { place: null, price: "fair", secret: null };
      if (s.phase === "end") {
        clearSave();
        if (!noSave) {
          remember();
          if (s.money > bestMoney()) store.set(KEY.best, s.money);
        }
      }
      drawTop(true);
    },
    secret() {
      R.takeSecret(s, ui.secret);
      save();
      drawTop();
    },
    undo() {
      R.undoBuy(s);
      draw();
    },
    takeOrder() {
      R.takeOrder(s);
      draw();
    },
    dropOrder() {
      R.dropOrder(s);
      draw();
    },
    next() {
      R.nextDay(s);
      save();
      drawTop();
    },
  };
  app.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const { place, price, secret, buy } = b.dataset;
    if (b.dataset.do) doing[b.dataset.do]();
    else if (place) { ui.place = place; draw(); }
    else if (price) { ui.price = price; draw(); }
    else if (secret) { ui.secret = secret; draw(); }
    else if (buy) { R.buy(s, buy); draw(); }
  });

  // ── 시험 메뉴. 주소 끝에 ?dev ──
  const devMenu = () => `<div class="dev"><button data-do="devSkip">날 건너뛰기</button><button data-do="devMoney">돈 +100,000</button><button data-do="devSeed">씨앗 정하기</button><button data-do="devFirst">첫 판으로</button></div>`;
  if (DEV) {
    doing.devSkip = () => {
      if (!s || s.phase === "end") return;
      if (s.phase === "morning") {
        const b = R.best(R.allOptions(s));
        R.open(s, b.place, b.price);
      }
      if (s.phase === "secret") R.takeSecret(s, s.offer[0]);
      if (s.phase === "night") R.nextDay(s);
      ui.place = null;
      drawTop();
    };
    doing.devMoney = () => {
      if (!s) return;
      s.money += 100000;
      noSave = true;
      clearSave();
      draw();
    };
    doing.devFirst = () => { // 기록과 본 도움말을 지우고 처음 하는 사람처럼
      for (const k of Object.values(KEY)) store.drop(k);
      shown = null;
      begin();
    };
    doing.devSeed = () => {
      const x = prompt("씨앗이나 복사한 기록") || "";
      if (/^\d+$/.test(x)) return begin(Number(x));
      const at = x.indexOf("{"); // 한 줄로 붙어 들어온 기록도 읽는다
      if (at < 0) return;
      s = R.replay(R.parseRecord(x.slice(at)));
      noSave = true;
      drawTop();
    };
  }

  first();
})();
