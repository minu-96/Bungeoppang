// 크롬으로 한 판을 실제로 눌러 보고 기준 화면을 찍는다. 꾸러미 없음.
// node tools/shoot.js DEV-003 [너비=390] [높이=844]   → docs/look/S1_DEV-003_after.png …
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [name = "DEV-000", W = 390, H = 844] = process.argv.slice(2);
const root = path.join(__dirname, ".."), look = path.join(root, "docs/look");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const R = require("../src/rules.js");
// 5일째 밤에 그 비법을 고른 저장. 처음으로 그 비법이 나오는 씨앗을 찾는다
function savedWith(id) {
  for (let seed = 0; ; seed++) {
    const s = R.newGame(seed);
    while (s.phase !== "secret") {
      const b = R.best(R.allOptions(s));
      R.open(s, b.place, b.price);
      if (s.phase === "night") R.nextDay(s);
    }
    if (!s.offer.includes(id)) continue;
    R.takeSecret(s, id);
    return JSON.stringify(R.toRecord(s));
  }
}
const TEXT = Number(process.env.TEXT || 100); // 브라우저 글자 크기 %
const checks = [];
const check = (what, ok, more = "") => checks.push(`${ok ? "통과" : "실패"}  ${what} ${more}`) && (ok || (process.exitCode = 1));

async function main() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bungeo-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${home}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const base = await new Promise((ok, no) => {
      let t = "";
      chrome.stderr.on("data", (d) => (t += d) && /ws:\/\/([^/]+)/.test(t) && ok("http://" + t.match(/ws:\/\/([^/]+)/)[1]));
      chrome.on("exit", () => no(new Error("크롬이 켜지지 않음")));
    });
    const page = (await (await fetch(base + "/json")).json()).find((x) => x.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waiting = new Map(), errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) return waiting.get(d.id)(d);
      if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description);
      if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push(d.params.entry.text);
      if (d.method === "Page.javascriptDialogOpening") {
        dialogs.push(d.params.message);
        send("Page.handleJavaScriptDialog", { accept: true });
      }
    };
    const dialogs = [];
    const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
    const js = async (x) => {
      const r = (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
      return r.result.value;
    };
    for (const d of ["Page", "Runtime", "Log"]) await send(d + ".enable");
    await send("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: 2, mobile: +W < 768 });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "Math.random = () => 0.002028;" }); // 늘 같은 씨앗
    if (TEXT !== 100) await send("Page.addScriptToEvaluateOnNewDocument", { source: `document.addEventListener("DOMContentLoaded", () => (document.documentElement.style.fontSize = "${TEXT}%"));` });
    const url = "file://" + path.join(root, "index.html");
    const open = async () => {
      await js("window.old = true"); // 새 화면이 다 열릴 때까지 기다린다
      await send("Page.navigate", { url });
      for (let i = 0; i < 200; i++) {
        if (await js(`!window.old && document.readyState === "complete" && !!document.querySelector("#app > *")`).catch(() => false)) return;
        await wait(25);
      }
      throw new Error("화면이 열리지 않음");
    };
    const shot = async (n) => {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(look, { recursive: true });
      fs.writeFileSync(path.join(look, `${n}_${name}${+W === 390 && +H === 844 && TEXT === 100 ? "" : `_${W}x${H}${TEXT === 100 ? "" : "_" + TEXT}`}_after.png`), Buffer.from(r.result.data, "base64"));
    };
    // 화면에 보이는 그 자리를 마우스로 누른다. 가려져 있으면 실패
    const tap = async (sel) => {
      const p = await js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b||b.disabled)return null;b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return b.contains(document.elementFromPoint(x,y))?{x,y}:null})()`);
      if (!p) throw new Error("누를 수 없음: " + sel);
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...p, button: "left", clickCount: 1 });
    };
    const has = (sel) => js(`!!document.querySelector(${JSON.stringify(sel)})`);
    const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.innerText || ""`);
    const where = [];
    let wide = 0, tall = [], small = 1e9;
    const measure = async (what) => {
      const m = await js(`({x:document.documentElement.scrollWidth-innerWidth,y:document.documentElement.scrollHeight-innerHeight,cut:[...document.querySelectorAll(".hud,.forecast,.btn")].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth).length+[...document.querySelectorAll('.card .row')].filter(e=>${TEXT}===100&&e.getBoundingClientRect().height>30).length+(${TEXT}===100&&document.querySelector(".hud")?.getBoundingClientRect().height>30?1:0),b:Math.min(...[...document.querySelectorAll("button, .menu summary")].map(b=>b.getBoundingClientRect().height))})`);
      wide = Math.max(wide, m.x, m.cut);
      if (m.x > 0 || m.cut) where.push(`${what}: ${await js(`[...document.querySelectorAll(".hud,.card .row,.forecast,.btn")].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth||e.matches(".row,.hud")&&e.getBoundingClientRect().height>30).map(e=>e.innerText.replace(/\\n/g," ")).join(" / ")`)}`);
      if (m.y > 0) tall.push(`${what} +${m.y}`);
      small = Math.min(small, m.b);
    };

    await open();
    await shot("S0");
    await measure("처음");
    await tap("[data-do=start]");
    await shot("S1");
    const hints = {};
    const note = async (when) => {
      const h = await text(".hint");
      if (h && !Object.values(hints).includes(h)) hints[when] = h;
    };
    await note("1일째");
    const seen = async () => TEXT !== 100 || js(`(()=>{const f=document.querySelector(".foot").getBoundingClientRect().top;return [...document.querySelectorAll(".forecast")].every(e=>e.getBoundingClientRect().bottom<=f+1)})()`);
    let hiddenDays = [];
    let last = 0, fast = 0;
    let orderDone = "", missDone = "", orderToggles = false;
    let resumed = true, slowest = 0;
    for (let day = 1; day <= 20; day++) {
      last = day;
      // 예상의 위쪽이 가장 큰 자리를 고른다. 값은 사흘 동안 돌아가며, 그다음은 싸게
      await tap(`[data-price=${day < 4 ? ["fair", "cheap", "dear"][day % 3] : "cheap"}]`);
      const place = await js(`[...document.querySelectorAll("[data-place]")].map(b=>[b.dataset.place,+b.querySelector(".forecast").innerText.match(/(-?[\\d,]+)원 남음/)[1].replace(/,/g,"")]).sort((a,b)=>b[1]-a[1])[0][0]`);
      const ordered = await js(`[...document.querySelectorAll("[data-place]")].find(b=>b.querySelector(".tag")&&!b.querySelector(".tag").innerText.includes("·"))?.dataset.place||""`);
      const elsewhere = ordered === "park" ? "station" : "park";
      await tap(`[data-place=${!ordered ? place : day === 8 ? elsewhere : ordered}]`); // 주문한 날은 그 자리에. 8일째만 일부러 어김
      if (day === 3) await shot("S1o");
      await measure(`${day}일째 아침`);
      await js("scrollTo(0,0)");
      if (!(await seen())) hiddenDays.push(day);
      await note(`${day}일째`);
      if (day === 6) await shot("S1b");
      await tap("[data-do=open]");
      if (day > 3 && day !== 12) await js(`document.querySelector(".result")?.click()`); // 앞의 사흘만 끝까지 기다려 잰다
      const t0 = Date.now();
      while (day < 20 && !(await js(`document.getElementById("rest")?.style.display === "contents" || !!document.querySelector("[data-do=again]")`))) await wait(20);
      if (day === 12) fast = Date.now() - t0;
      else slowest = Math.max(slowest, Date.now() - t0);
      if (await has("[data-do=again]")) break;
      if (day === 3) orderDone = await text(".result");
      if (day === 8) missDone = await text(".result");
      if (await has("[data-secret]")) {
        if (day === 5) await shot("S3");
        await tap("[data-secret]");
        await measure(`${day}일째 비법`);
        await tap("[data-do=secret]");
      }
      if (day === 6) await shot("S2");
      await note(`${day}일째 밤`);
      await measure(`${day}일째 밤`);
      if (day < 16) for (const g of ["pan", "lamp", "filling"]) {
        const ok = await js(`(()=>{const b=document.querySelector("[data-buy=${g}]");if(!b||b.disabled)return false;const n=x=>+x.replace(/[^\\d]/g,"");const need=document.querySelector(".rent").innerText;return n(document.querySelectorAll(".hud b")[1].innerText)-n(b.innerText)>n(need.split("자릿세")[1])*${day % 5 === 0 ? 0 : day < 6 ? 0.5 : 0.8}+20000})()`);
        if (ok) await tap(`[data-buy=${g}]`);
      }
      if (day === 2 && (await has("[data-do=undo]"))) {
        const n = await text(".hud");
        await tap("[data-do=undo]");
        check("무르면 돈이 돌아옴", n !== (await text(".hud")));
      }
      if (await has("[data-do=takeOrder]")) {
        await tap("[data-do=takeOrder]");
        const on = await has(".order.took");
        await tap("[data-do=dropOrder]");
        orderToggles = on && !(await has(".order.took"));
        if (day === 2 || day === 7) await tap("[data-do=takeOrder]");
        if (day === 2) await shot("S2o");
        await measure(`${day}일째 주문`);
      }
      await tap("[data-do=next]");
      if (day % 6 === 0 || day === 2) { // 껐다 켬
        const was = await text("#app");
        await open();
        await tap("[data-do=resume]");
        if (was !== (await text("#app"))) resumed = false;
      }
    }
    await wait(100);
    await shot("S4");
    await measure("결과");
    check("스무 날을 끝까지 누름", last === 20 && (await has("[data-do=again]")), `${last}일째 ` + (await text("h1")) + " " + (await text(".money")));
    check("자리 넷의 예상과 버튼이 한 화면", !hiddenDays.length, hiddenDays.join(","));
    check("주문을 받고 무를 수 있음", orderToggles);
    check("주문한 날의 결과가 나옴", /주문 \d+봉지를 냈습니다/.test(orderDone) && /주문을 못 지켜 [\d,]+원/.test(missDone), [orderDone, missDone].map((x) => x.split("\n").find((l) => l.includes("주문"))).join(" / "));
    const days = Object.keys(hints);
    check("첫 판 도움말이 제때 나옴", days.length >= 6 && /자릿세/.test(hints["4일째 밤"]) && !!hints["2일째 밤"], Object.entries(hints).map((x) => x.join(" ")).join(" | "));
    const inRules = await js(`JSON.parse(localStorage.getItem("bungeo.seen")) && Object.keys(JSON.parse(localStorage.getItem("bungeo.seen"))).length`);
    check("본 도움말을 적어 둠", inRules === days.length, String(inRules));
    check("껐다 켜도 화면이 그대로 (2, 6, 12, 18일째. 2일째는 주문을 받아 둔 채)", resumed);
    check("장사 결과가 1.5초 안", slowest <= 1600, slowest + "ms (재는 틈 포함)");
    await tap("[data-do=copy]");
    await wait(150);
    check("셋째 주부터 0.8초 안", fast > 0 && fast <= 950, fast + "ms (재는 틈 포함)");
    check("기록을 복사했다고 알림", (await text("#copied")).length > 0, await text("#copied"));
    const again = await js(`(async()=>{const t=performance.now();document.querySelector("[data-do=again]").click();while(!document.querySelector("[data-place]"))await new Promise(requestAnimationFrame);return Math.round(performance.now()-t)})()`);
    check("다시 하기 뒤 1초 안에 첫날", again < 1000 && (await text(".hud")).startsWith("1일째"), again + "ms");

    check("다음 판 첫날에 지난 판의 아까운 날", /^지난겨울 가장 아까운 날: \d+일째, /.test(await text(".hint")) && (await seen()), await text(".hint"));
    await shot("S1h");
    check("규칙 보기에 본 도움말이 남음", (await js(`document.querySelectorAll(".menu li").length`)) === 4 + inRules);
    await js(`localStorage.setItem("bungeo.save","{깨짐");localStorage.setItem("bungeo.save.prev","깨짐")`);
    await open();
    check("깨진 저장을 알리고 열림", (await text("[role=alert]")).length > 0 && (await has("[data-do=start]")));
    await tap("[data-do=start]");
    await tap("[data-place=park]");
    await tap("[data-do=restart]");
    const asked = await text(".ask p");
    await shot("S1r");
    await tap("[data-do=stay]");
    const stayed = !(await has(".ask")) && (await has("[data-place=park][aria-pressed=true]"));
    await tap("[data-do=restart]");
    await tap(".ask [data-do=again]");
    check("'처음부터'는 다시 묻고, 무르면 그대로", asked.length > 0 && stayed && !(await has("[data-place][aria-pressed=true]")) && dialogs.length === 0, asked);
    // 첫날 밤에 살 수 있는 만큼 다 사면 경고가 뜨고, 다 무르면 사라진다
    await tap("[data-place=station]");
    await tap("[data-do=open]");
    await js(`document.querySelector(".result").click()`);
    const before = await text(".foot .warn");
    while (await has("[data-buy]:not(:disabled)")) await tap("[data-buy]:not(:disabled)");
    const warned = await text(".foot .warn");
    await shot("S2w");
    while (await has("[data-do=undo]")) await tap("[data-do=undo]");
    const after = await text(".foot .warn");
    check("다 사면 모자란 재료비가 뜨고, 무르면 사라짐", !before && /[\d,]+원/.test(warned) && !after, warned);
    await tap("[data-do=next]");
    // 늘 학교 앞에 서고 아무것도 안 사면 진다
    await js(`(()=>{const go=(q)=>{const b=document.querySelector(q);if(b&&!b.disabled)b.click();return !!b};
      for(let i=0;i<200&&!document.querySelector("[data-do=again]");i++){if(go("[data-place=school]"))go("[data-do=open]");else if(go("[data-secret]"))go("[data-do=secret]");else go("[data-do=next]")}})()`);
    await shot("S4b");
    await measure("진 결과");
    check("진 판도 까닭과 함께 끝남", /모자랐다/.test(await text(".end")), await text(".end .warn"));
    // 한 번 더 지면 규칙 보기에 한 줄이 더 나온다
    const lose = `(()=>{const go=(q)=>{const b=document.querySelector(q);if(b&&!b.disabled)b.click();return !!b};go("[data-do=again]");
      for(let i=0;i<200&&!document.querySelector("[data-do=again]");i++){if(go("[data-place=school]"))go("[data-do=open]");else if(go("[data-secret]"))go("[data-do=secret]");else go("[data-do=next]")}})()`;
    const hard = async () => (await tap("[data-do=again]"), js(`/본전까지 며칠인지/.test(document.querySelector(".menu").textContent)`));
    await js(lose);
    await js(lose);
    check("두 판 잇달아 일찍 지면 규칙 보기에 한 줄", await hard());
    // 소식통이 있으면 글피까지 보인다
    await js(`localStorage.setItem("bungeo.save", ${JSON.stringify(savedWith("scout"))})`);
    await open();
    await tap("[data-do=resume]");
    await tap("[data-do=next]");
    await tap("[data-place=station]");
    await shot("S1s");
    await measure("소식통");
    check("소식통이면 소식 넷과 배율 넷", (await js(`document.querySelectorAll(".news li").length`)) === 4 && /글피 ×/.test(await text("[data-place=park]")) && (await seen()));
    // 움직임 줄이기를 켠 기기에서는 결과가 바로 다 보인다
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await js(`document.querySelector("[data-do=open]").click()`);
    check("움직임 줄이기면 결과가 바로 나옴", await js(`document.getElementById("rest").style.display === "contents"`));
    // 흑백으로 봐도 고른 것과 찬 칸을 아는지는 그림을 열어 본다
    await tap("[data-do=next]");
    await tap("[data-place=market]");
    await js(`document.documentElement.style.filter = "grayscale(1)"`);
    await shot("S1g");
    await js(`document.documentElement.style.filter = ""`);
    check("버튼의 높이 44px 위", small >= 44, Math.round(small) + "px");
    check("가로로 넘치거나 잘린 곳 없음", wide <= 0, where.join(" | "));
    check("콘솔 오류 0개", errors.length === 0, errors.join(" / "));
    console.log(checks.join("\n"));
    console.log("가장 낮은 버튼 " + Math.round(small) + "px. 세로로 넘친 화면: " + (tall.join(", ") || "없음"));
    ws.close();
  } finally {
    const gone = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([gone, wait(3000)]);
    chrome.stderr.destroy();
    try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 임시 폴더라 남아도 됨 */ }
  }
}
main().catch((e) => {
  console.log(checks.join("\n"));
  console.error(e);
  process.exitCode = 1;
}).finally(() => process.exit());
