/* A-BATTLE-COMBO-01: three skills and two combos in the timed battle.
   - picking a skill is not an answer (no settlement, no MP spent, clock untouched)
   - MP is spent only on an independent right answer; wrong / timeout: no MP, the foe attacks as usual, chain broken
   - 火焰 leaves 破甲 (next hits stronger); 護盾 shields the next enemy hit
   - 火焰 → 風刃 = 火風連攜, 護盾 → 火焰 = 守勢強攻 (keeps a shield); one damage settlement, two visual hits
   - assisted answers (one option left) cast nothing; a double tap settles once
   - not in boss seals (question count decides) or the chase; reduced-motion switch shows no effect element
   Placeholder effects only; the coordinator's sheets plug into Battle.registerVfx (checked here with a fake sheet). */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL = process.env.TEST_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event("ended")), 5); return Promise.resolve(); };
    if (window.speechSynthesis) speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 5);
    if (!localStorage.getItem("seeded")) {
      localStorage.setItem("pm-progress", JSON.stringify({ xp: 25, correct: 2, w: 2, s: 0, rounds: 1, modes: ["word"], badges: [], placeDismissed: true }));
      localStorage.setItem("seeded", "1");
    }
  });
  await page.goto(URL);
  await page.waitForSelector(".world-canvas");
  const ev = (f, a) => page.evaluate(f, a);
  const start = (opt = {}) =>
    ev((opt) => {
      window.__ended = null;
      Battle.setMp(20);
      Battle.start(
        { look: { name: "練習稻草人", shape: "slime", colors: ["#e0d6b0", "#8a7a5a"], lv: 1, hp: 900, atk: 4 } },
        { region: "wind", make: () => Learn.wordQuestion(null, null, "battle"), onEnd: (r) => (window.__ended = r), ...(opt.quota ? { quota: { n: 10, need: 6, label: "封印" } } : {}) },
      );
    }, opt);
  const ready = () => page.waitForFunction(() => Battle.ready, null, { timeout: 15000 });
  const answer = async (ok) => {
    await ready();
    const i = await ev((ok) => Battle.state && Learn.last.options.findIndex((o) => !!o.ok === ok), ok);
    await page.locator("#bt-act .qz-o button").nth(i).click();
  };
  const next = async () => {
    // right answers move on by themselves; a wrong one waits for 下一題
    await page.waitForFunction(() => !document.querySelector("#bt-act .bt-q") || document.querySelector("#bt-next") || Battle.ready, null, { timeout: 15000 });
    if (await page.locator("#bt-next").count()) await page.locator("#bt-next").click();
    await page.waitForFunction(() => Battle.ready && !Battle.state.settled, null, { timeout: 15000 });
  };
  const S = () => ev(() => ({ ...Battle.skills, hp: Battle.state.hp, myHp: Battle.state.myHp }));
  const foeHp = () => ev(() => Battle.state.hp);
  // later sections: top up MP, then pick through the same code path the button uses
  const pick = (k) => ev((k) => { Battle.setMp(25); Battle.pickSkill(k); }, k);

  await start();
  await ready();
  // the row: three skills with MP cost and what they do; a plain attack needs none
  assert.equal(await page.locator("#bt-act [data-skill]").count(), 3);
  const row = await page.locator("#bt-act .bt-skills").innerText();
  assert.match(row, /風刃[\s\S]*MP 5[\s\S]*火焰[\s\S]*MP 7[\s\S]*護盾[\s\S]*MP 6/);
  assert.match(row, /答對才放出、才扣 MP/);

  // 1. picking is not answering: nothing settles, no MP, the clock keeps its course
  await page.locator('#bt-act [data-skill="fire"]').click();
  let s = await S();
  assert.equal(s.skill, "fire");
  assert.equal(s.mp, 20, "picking spends nothing");
  assert.equal(await ev(() => Battle.state.settled), false, "picking is not an answer");
  assert.equal(await page.locator('#bt-act [data-skill="fire"]').getAttribute("aria-pressed"), "true");
  // tap again → back to a plain attack
  await page.locator('#bt-act [data-skill="fire"]').click();
  assert.equal((await S()).skill, null);

  // 2. wrong answer with a skill picked: no MP spent, the foe attacks, the chain breaks
  await page.locator('#bt-act [data-skill="fire"]').click();
  const hpBefore = await ev(() => RPG && Battle.state && document.querySelector("#bt-me-hp").parentElement.querySelector("span").textContent);
  await answer(false);
  s = await S();
  assert.equal(s.mp, 20, "a wrong answer spends no MP");
  assert.equal(s.lastSkill, null);
  assert.equal(s.armor, 0);
  assert.notEqual(await ev(() => document.querySelector("#bt-me-hp").parentElement.querySelector("span").textContent), hpBefore, "the foe attacked as usual");
  await next();

  // 3. 火焰 on a right answer: MP spent once, 破甲 left, then 風刃 → 火風連攜 (one settlement, two pops)
  await page.locator('#bt-act [data-skill="fire"]').click();
  const f0 = await foeHp();
  await answer(true);
  s = await S();
  assert.equal(s.cast.skill, "fire");
  assert.equal(s.mp, 20 - 7 + 2, "7 MP for fire, +2 for the right answer");
  assert.equal(s.armor, 2, "破甲 for two hits");
  assert.equal(s.lastSkill, "fire");
  const fireDmg = f0 - (await foeHp());
  assert(fireDmg > 0);
  await next();
  assert.match(await page.locator("#bt-skill-hint").innerText(), /火風連攜/, "the row says which pick makes a combo");
  assert.match(await page.locator('#bt-act [data-skill="wind"]').innerText(), /火風連攜！/);
  await page.locator('#bt-act [data-skill="wind"]').click();
  const w0 = await foeHp();
  const pops0 = await ev(() => (window.__pops = 0, new MutationObserver((m) => m.forEach((r) => r.addedNodes.forEach((n) => n.classList && n.classList.contains("bt-pop") && window.__pops++))).observe(document.getElementById("bt-foe"), { childList: true }), 0));
  await answer(true);
  s = await S();
  assert.equal(s.cast.skill, "wind");
  assert.equal(s.cast.combo.name, "火風連攜");
  const comboDmg = w0 - (await foeHp());
  assert(comboDmg > fireDmg, `the combo hits harder (${comboDmg} > ${fireDmg})`);
  await page.waitForTimeout(500);
  assert(await ev(() => window.__pops) >= 2, "two visual hits");
  assert.equal(s.armor, 1, "one 破甲 hit used");
  assert.equal(await ev(() => Battle.state.settled), true);
  assert.match(await page.locator("#bt-log").innerText(), new RegExp(`火風連攜！造成 ${comboDmg} 點傷害`), "one damage number for the combo");
  await next();

  // 4. 護盾 → takes the next hit; 護盾 then 火焰 → 守勢強攻 keeps a shield
  await pick("ward");
  await answer(true);
  s = await S();
  assert.equal(s.guard, 1);
  assert.equal(s.wardSkill, true);
  await next();
  assert.match(await page.locator("#bt-skill-hint").innerText(), /守勢強攻/);
  await pick("fire");
  await answer(true);
  s = await S();
  assert.equal(s.cast.combo.name, "守勢強攻");
  assert.equal(s.guard, 1, "守勢強攻 keeps a shield");
  await next();
  const me0 = await ev(() => document.querySelector("#bt-me-hp").parentElement.querySelector("span").textContent);
  await answer(false);
  assert.equal(await ev(() => document.querySelector("#bt-me-hp").parentElement.querySelector("span").textContent), me0, "the shield takes the hit");
  assert.equal((await S()).guard, 0);
  await next();

  // 5. assisted (one option left) casts nothing and spends nothing; a double tap settles once
  await pick("wind");
  const mpA = (await S()).mp; // 25, wind picked
  await ev(() => { Learn.last.assisted = true; });
  const before = await ev(() => Battle.state.turn);
  await ready();
  const i = await ev(() => Learn.last.options.findIndex((o) => o.ok));
  await page.locator("#bt-act .qz-o button").nth(i).dblclick();
  s = await S();
  assert.equal(s.cast, null, "assisted: no skill");
  assert.equal(s.mp, Math.min(mpA + 2, 30), "no skill MP spent (only the +2 of a right answer)");
  assert.equal(await ev(() => Battle.state.turn), before, "settled once");
  await next();

  // 6. effects: a placeholder by default; the coordinator's sheet plugs into the same call; reduced motion shows none
  assert.equal(await ev(() => Battle.registerVfx("wind", { src: "data:image/png;base64,iVBORw0KGgo=", frames: [{ x: 0, y: 0, w: 64, h: 64 }, { x: 64, y: 0, w: 64, h: 64 }], ms: 450 })), true);
  assert.equal(await ev(() => Battle.registerVfx("lightning", { src: "x", frames: [] })), false, "unknown kinds are refused");
  await pick("wind");
  await answer(true);
  assert(await page.locator("#bt-foe .bt-fx.fx-wind.sheet").count() >= 1, "the registered sheet plays through the same player");
  await next();
  await page.locator("#bt-fx").click();
  assert.equal(await page.locator("#bt-fx").getAttribute("aria-pressed"), "true");
  await pick("fire");
  await answer(true);
  assert.equal(await page.locator("#bt-foe .bt-fx").count(), 0, "reduced motion: no moving effect");
  assert.match(await page.locator("#bt-foe").innerText(), /🔥|破甲/, "the text feedback stays (hit pops)");
  await ev(() => Battle.flee && Battle.flee());
  await page.waitForTimeout(300);

  // 7. boss seals: no skills (the question count decides, damage cannot shorten it)
  await ev(() => { if (Battle.state) Battle.end && Battle.end("flee"); });
  await page.reload();
  await page.waitForSelector(".world-canvas");
  await start({ quota: true });
  await ready();
  assert.equal(await page.locator("#bt-act [data-skill]").count(), 0, "no skills in a seal fight");
  assert.equal((await S()).on, false);

  assert.deepEqual(errors, []);
  console.log("PASS: 3 skills (風刃 / 火焰 / 護盾) with MP cost shown; picking is not answering; MP only on an independent right answer; wrong = no MP, foe attacks, chain broken; 火焰 破甲; 火焰→風刃 火風連攜 (stronger, two visual hits, one damage number); 護盾 blocks the next hit; 護盾→火焰 守勢強攻 keeps a shield; assisted casts nothing; double tap settles once; coordinator sheets plug into the same player; reduced motion shows no effect; no skills in boss seals");
  await browser.close();
})().catch(async (e) => { console.error(e); process.exit(1); });
