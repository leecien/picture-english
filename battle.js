/* Hero stats, items, recovery, and the turn-based English battle.
   Saved under pm-rpg-v1.hero (rpg.js owns the key). Stats grow with the learning tier.
   Fighting itself never writes learning records: only English answered in battle does, through Learn.grade. */
const Battle = (() => {
  const ITEMS = {
    berry: { name: "小紅莓", icon: "🍓", hp: 35, desc: "回復 35 HP" },
    dew: { name: "藍露珠", icon: "💧", mp: 20, desc: "回復 20 MP" },
    frosting: { name: "糖霜", icon: "🧁", mat: true, desc: "美食市場的掉落物" },
    shell: { name: "橡實殼", icon: "🌰", mat: true, desc: "動物森林的掉落物" },
    crystal: { name: "雨滴晶", icon: "💎", mat: true, desc: "自然湖畔的掉落物" },
    feather: { name: "紙羽毛", icon: "🪶", mat: true, desc: "風之群島、旅行車站的掉落物" },
    tealeaf: { name: "茶葉", icon: "🍃", mat: true, desc: "生活小鎮的掉落物" },
    bubble: { name: "音節泡泡", icon: "🫧", mat: true, desc: "KK 新手村的掉落物" },
  };
  const MAT = { food: "frosting", animal: "shell", nature: "crystal", transport: "feather", things: "tealeaf", wind: "feather", kk: "bubble" };
  const TRADE = 3;
  // Legacy-map monster strength, in unlock order.
  const MOBS = [
    { lv: 1, hp: 30, atk: 4, aggressive: false },
    { lv: 3, hp: 44, atk: 6, aggressive: false },
    { lv: 6, hp: 60, atk: 9, aggressive: true },
    { lv: 9, hp: 78, atk: 12, aggressive: true },
    { lv: 12, hp: 96, atk: 15, aggressive: true },
  ];
  let st = null,
    saveFn = null,
    acc = 0,
    statusFn = () => {};
  const rnd = () => Math.random();

  function stats() {
    const t = tierIdx(P.xp);
    return { lv: t + 1, maxHp: 80 + t * 12, maxMp: 30 + t * 6, atk: 7 + t * 2 };
  }
  function init(store, save, status) {
    st = store;
    saveFn = save;
    statusFn = status || statusFn;
    st.items = st.items && typeof st.items === "object" && !Array.isArray(st.items) ? st.items : { berry: 3, dew: 2 };
    for (const k of Object.keys(st.items)) if (!ITEMS[k] || !(st.items[k] >= 0)) delete st.items[k];
    st.kills = st.kills | 0;
    st.downs = st.downs | 0;
  }
  /* Levels load asynchronously, so HP/MP are defaulted and clamped once the field is shown. */
  function sync() {
    const s = stats();
    if (!Number.isFinite(st.hp)) st.hp = s.maxHp;
    if (!Number.isFinite(st.mp)) st.mp = s.maxMp;
    clamp();
    paint();
  }
  function clamp() {
    const s = stats();
    st.hp = Math.max(0, Math.min(s.maxHp, Math.round(st.hp)));
    st.mp = Math.max(0, Math.min(s.maxMp, Math.round(st.mp)));
    if (st.hp === 0) st.hp = Math.ceil(s.maxHp / 2);
  }
  /* Save at once: a phone can close the page right after a fight, and the save is a small JSON write. */
  function persist() {
    paint();
    if (saveFn) saveFn();
  }
  const count = (k) => st.items[k] || 0;
  function give(k, n = 1) {
    st.items[k] = count(k) + n;
    persist();
  }
  const mobFor = (i) => MOBS[Math.min(i, MOBS.length - 1)];
  function revive() {
    const s = stats();
    st.hp = Math.ceil(s.maxHp / 2);
    st.mp = Math.max(st.mp, Math.ceil(s.maxMp / 2));
    persist();
    toast("🌱", "在入口醒來了", "HP、MP 恢復一半，坐下休息可以更快回滿");
  }
  /* Recovery on the field: sitting heals fast; walking around heals slowly. */
  function tick(dt) {
    const s = stats(),
      h = World.hero;
    if (!h || h.down || World.paused) return;
    acc += dt;
    const every = h.sit ? 2 : 6;
    if (acc < every) return;
    acc = 0;
    const hp0 = st.hp,
      mp0 = st.mp;
    st.hp = Math.min(s.maxHp, st.hp + (h.sit ? Math.max(4, Math.round(s.maxHp * 0.08)) : Math.max(1, Math.round(s.maxHp * 0.02))));
    st.mp = Math.min(s.maxMp, st.mp + (h.sit ? Math.max(2, Math.round(s.maxMp * 0.07)) : 1));
    if (st.hp !== hp0 || st.mp !== mp0) {
      if (h.sit && st.hp > hp0) World.heroFloat("+" + (st.hp - hp0), "#8dffa0");
      persist();
    }
  }
  function useItem(k, onField = true) {
    const it = ITEMS[k],
      s = stats();
    if (!it || it.mat) return false;
    if (!count(k)) {
      statusFn(`沒有 ${it.name} 了。打倒怪物或找居民用素材交換。`);
      return false;
    }
    if ((it.hp && st.hp >= s.maxHp) || (it.mp && st.mp >= s.maxMp)) {
      statusFn(it.hp ? "HP 已經是滿的。" : "MP 已經是滿的。");
      return false;
    }
    st.items[k]--;
    if (it.hp) st.hp = Math.min(s.maxHp, st.hp + it.hp);
    if (it.mp) st.mp = Math.min(s.maxMp, st.mp + it.mp);
    if (onField) World.heroFloat(it.hp ? "+" + it.hp : "+" + it.mp + " MP", it.hp ? "#8dffa0" : "#9fd0ff");
    SND.play("tap");
    persist();
    return true;
  }
  function toggleSit() {
    const on = !World.hero.sit;
    if (!World.sit(on)) return;
    acc = 0;
    statusFn(on ? "坐下休息中：HP、MP 回復較快。移動就會站起來。" : "站起來了。");
    paint();
  }
  const mats = () => Object.keys(ITEMS).filter((k) => ITEMS[k].mat);
  const matTotal = () => mats().reduce((n, k) => n + count(k), 0);
  function trade(k) {
    if (matTotal() < TRADE) return false;
    for (let left = TRADE; left > 0; left--) {
      const top = mats().sort((a, b) => count(b) - count(a))[0];
      st.items[top]--;
    }
    give(k);
    toast(ITEMS[k].icon, "補給交換成功", `${ITEMS[k].name} ×1`);
    return true;
  }
  function rollDrops(look, region) {
    const out = [];
    if (look.drop) out.push(look.drop);
    if (rnd() < 0.7) out.push(MAT[region] || "feather");
    if (rnd() < 0.3) out.push("berry");
    if (rnd() < 0.2) out.push("dew");
    return out;
  }

  /* ---------- status bar (always on top of the scene) ---------- */
  function paint() {
    if (!st || !$("hud-hp")) return;
    const s = stats();
    $("hud-lv").textContent = "Lv." + s.lv;
    [
      ["hud-hp", st.hp, s.maxHp, "HP"],
      ["hud-mp", st.mp, s.maxMp, "MP"],
    ].forEach(([id, v, m, n]) => {
      const b = $(id);
      b.querySelector("i").style.width = (v / m) * 100 + "%";
      b.querySelector("b").textContent = `${n} ${v}/${m}`;
      b.setAttribute("aria-valuenow", v);
      b.setAttribute("aria-valuemax", m);
      b.classList.toggle("low", v / m < 0.3);
    });
    $("hud-berry").querySelector("small").textContent = count("berry");
    $("hud-dew").querySelector("small").textContent = count("dew");
    $("hud-sit").setAttribute("aria-pressed", String(!!(World.hero && World.hero.sit)));
  }
  function bagHTML() {
    const s = stats(),
      rows = Object.entries(ITEMS)
        .filter(([k]) => count(k) || !ITEMS[k].mat)
        .map(
          ([k, it]) =>
            `<li><span class="bag-i">${it.icon}</span><span><b>${it.name} ×${count(k)}</b><small>${it.desc}</small></span>${it.mat ? "" : `<button data-use="${k}" ${count(k) ? "" : "disabled"}>使用</button>`}</li>`,
        )
        .join("");
    return `<h3>🎒 背包</h3><p class="bag-stat">Lv.${s.lv} · 攻擊 ${s.atk} · HP ${st.hp}/${s.maxHp} · MP ${st.mp}/${s.maxMp} · 打倒 ${st.kills} 隻</p><p class="fine">角色等級跟著學習程度成長：多答對英文，打怪就更輕鬆。</p><ul class="bag-list">${rows}</ul><p class="fine">素材 ${matTotal()} 個：任何 ${TRADE} 個素材可以向居民換 1 個小紅莓或藍露珠。</p>`;
  }
  function tradeHTML() {
    const n = matTotal();
    return `<p class="trade-note">🧺 補給交換：素材 ${n} 個（${TRADE} 個換 1 個）</p><div class="dlg-row"><button data-trade="berry" ${n >= TRADE ? "" : "disabled"}>🍓 換小紅莓</button><button data-trade="dew" ${n >= TRADE ? "" : "disabled"}>💧 換藍露珠</button></div>`;
  }

  /* ---------- timed English battle (#6) ----------
     Each turn is one question with at most three options and a countdown:
       right -> the hero attacks;  wrong or time out -> the foe attacks.  Settled exactly once per question.
     Listening questions start the clock only after the audio has finished and the options are usable.
     Hidden page, window blur (permission dialogs) and the pause button stop the clock; "準備好了" resumes.
     MP pays for optional help (heal / shield / +5 s) and never blocks answering; right answers restore a little MP.
     ctx: { region, make(B) -> question, tutorial, phases:[{until, label}], chase:{start,max}, companion, onEnd(result, drops) } */
  let B = null;
  /* ---------- A-BATTLE-COMBO-01: skills and combos ----------
     A skill is picked before answering (picking is not an answer) and goes off only on an independent right answer;
     only then is its MP spent. Wrong / timeout: nothing is spent, the foe attacks as usual, the chain breaks.
     Assisted (hint to one option / companion fix): no skill, no combo. One settlement per question: the animation is
     only shown, damage / XP / drops are decided once in heroHits. Not used in boss seals (the question count decides)
     or the gull chase. Numbers are a first tunable set. */
  const SKILLS = {
    wind: { name: "風刃", icon: "🌀", mp: 5, mult: 1.3, fx: "wind", desc: "快攻" },
    fire: { name: "火焰", icon: "🔥", mp: 7, mult: 1.15, fx: "fire", desc: "攻擊，留下破甲" },
    ward: { name: "護盾", icon: "💠", mp: 6, mult: 1, fx: "ward", desc: "答對後擋下一次攻擊" },
  };
  const COMBOS = {
    "fire>wind": { name: "火風連攜", fx: "combo-fw", mult: 1.6, desc: "上一招火焰 → 這次風刃" },
    "ward>fire": { name: "守勢強攻", fx: "combo-wf", mult: 1.4, keepGuard: true, desc: "護盾還在 → 這次火焰" },
  };
  const ARMOR_TURNS = 2, ARMOR_MULT = 1.25;
  const skillsOn = () => B && !B.quota && !B.chase;
  /* Effect player. Placeholder CSS effects now; the coordinator's sheets plug in with BattleVfx.register(kind,
     {src, frames:[{x,y,w,h}], ms}) and play through the same call. Reduced motion (the battle's ✨ switch or the
     system setting) shows no moving effect, only the text pops and hit feedback. Effects stay inside the
     fighter areas, never over the question, options or buttons. Durations: wind .45 s, fire .55 s, ward .6 s, combo .8 s. */
  const VFX_MS = { wind: 450, fire: 550, ward: 600, "combo-fw": 800, "combo-wf": 800 };
  const sheets = {};
  const lowMotion = () => !!(st.pref && st.pref.lowfx) || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  function vfx(kind, side) {
    if (lowMotion()) return 0;
    const host = $(side === "me" ? "bt-me" : "bt-foe");
    if (!host) return 0;
    const el = document.createElement("i"),
      sh = sheets[kind],
      ms = (sh && sh.ms) || VFX_MS[kind] || 500;
    el.className = "bt-fx fx-" + kind;
    el.setAttribute("aria-hidden", "true");
    host.appendChild(el);
    if (sh && sh.frames && sh.frames.length) {
      el.classList.add("sheet");
      let i = 0;
      const step = () => {
        const f = sh.frames[i++];
        if (!f || !el.isConnected) return el.remove();
        Object.assign(el.style, { backgroundImage: `url(${sh.src})`, backgroundPosition: `-${f.x}px -${f.y}px`, width: f.w + "px", height: f.h + "px" });
        setTimeout(step, ms / sh.frames.length);
      };
      step();
    } else setTimeout(() => el.remove(), ms);
    return ms;
  }
  const BOSS_PHASES = [
    { until: 0.66, label: "第一階段：看清招式", intents: ["attack", "charge", "guard"], timeScale: 1, attackScale: 1 },
    { until: 0.30, label: "第二階段：共鳴解放", intents: ["charge", "drain", "attack"], timeScale: 0.9, attackScale: 1.15 },
    { until: -1, label: "最終階段：決勝時刻", intents: ["charge", "guard", "charge"], timeScale: 0.8, attackScale: 1.3 },
  ];
  const phaseConfig = () => B && B.ctx.phases && B.ctx.phases[B.phaseIdx || 0] || {};
  const intentText = () => B.intent === "charge" ? "💨 蓄力衝刺：答對打斷，答錯受重擊" : B.intent === "drain" ? "🔮 汲取：答錯還會失去 2 MP，護盾可擋" : B.intent === "mend" ? "🌿 回復準備：答錯時怪物會補血，答對打斷" : B.foeShield ? "🛡️ 防禦中：答對先破盾，再找機會攻擊" : "⚔️ 抓準時機，答對就攻擊";
  const PREF = () => (st.pref = { practice: false, relaxed: false, ...(st.pref || {}) });
  const bar = (id, v, m) => {
    const el = $(id);
    el.style.width = Math.max(0, Math.min(100, (v / m) * 100)) + "%";
    el.parentElement.querySelector("span").textContent = `${Math.max(0, Math.round(v))}/${m}`;
  };
  function pop(side, text, cls) {
    const el = document.createElement("span");
    el.className = "bt-pop " + (cls || "");
    el.textContent = text;
    $(side === "foe" ? "bt-foe" : "bt-me").appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
  function shake(side) {
    const el = $(side === "foe" ? "bt-foe-cv" : "bt-me-cv");
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
  }
  const log = (t) => ($("bt-log").textContent = t);
  const live = (tok) => B && B.tok === tok;
  function paintBattle() {
    if (!B) return;
    const s = stats();
    if (B.chase) {
      bar("bt-foe-hp", B.chase.max - B.dist, B.chase.max);
      $("bt-foe-hp").parentElement.querySelector("span").textContent = `距離 ${B.dist}`;
    } else bar("bt-foe-hp", B.hp, B.maxHp);
    bar("bt-me-hp", st.hp, s.maxHp);
    bar("bt-me-mp", st.mp, s.maxMp);
    const tags = [];
    if (B.foeShield) tags.push(`${(B.look.shield || {}).icon || "🛡️"} ${(B.look.shield || {}).name || "護盾"}：下一次答對只會破盾`);
    if (B.intent === "charge") tags.push("💨 準備衝刺：答錯會受到加倍傷害，答對就擋下");
    if (B.intent === "drain" || B.intent === "mend") tags.push(intentText());
    if (B.phase) tags.push(B.phase);
    $("bt-foe-shield").textContent = tags.join("　");
    $("bt-foe-shield").hidden = !tags.length;
    const me = [];
    if (B.combo) me.push(`🔥 連答 ${B.combo}`);
    if (B.power) me.push("⚡ 下一擊強化");
    if (B.guard) me.push(B.wardSkill ? "💠 護盾（技能）" : "🛡️ 護盾");
    if (B.skill) me.push(`已選：${SKILLS[B.skill].icon}${SKILLS[B.skill].name}${comboFor(B.skill) ? "（" + comboFor(B.skill).name + "）" : ""}`);
    if (B.armor) me.push(`🔥 破甲 ${B.armor}`);
    if (B.comp) me.push(`🧚 能量 ${B.comp.energy}/3`);
    $("bt-me-tags").textContent = me.join("　");
    paint();
  }
  function start(mob, ctx) {
    const s = stats();
    const tok = Math.random();
    const boss = !ctx.chase && (mob.look.boss || mob.look.shape === "guardian");
    if (boss) ctx = { ...ctx, phases: ctx.phases ? ctx.phases.map((p, i) => ({ ...BOSS_PHASES[Math.min(i, 2)], ...p })) : BOSS_PHASES };
    B = {
      tok, mob, look: mob.look, hp: mob.look.hp || 30, maxHp: mob.look.hp || 30, ctx, turn: 0, combo: 0, power: false, guard: 0,
      skill: null, lastSkill: null, armor: 0, wardSkill: false, cast: null,
      foeShield: !!mob.look.shield, intent: "", phase: "", q: null, settled: true, paused: false, timer: null,
      boss, chase: ctx.chase || null, dist: ctx.chase ? ctx.chase.start : 0,
      comp: ctx.companion ? { ...ctx.companion, energy: 0, hintLeft: 1, healed: false } : null,
      // quota (boss seals): the phase ends after n questions and passes on `need` first-try right answers;
      // HP only shows seal progress, so strong attacks cannot end it early.
      quota: ctx.quota ? { ...ctx.quota, asked: 0, first: 0 } : null,
    };
    PREF();
    if (typeof Bilingual !== "undefined") Bilingual.battleStart();
    World.paused = true;
    World.clearKeys();
    const el = $("battle");
    el.hidden = false;
    el.dataset.region = ctx.region || "";
    el.dataset.boss = boss ? "true" : "false";
    el.dataset.phase = "0";
    $("bt-foe-name").textContent = mob.look.name;
    $("bt-foe-lv").textContent = "Lv." + (mob.look.lv || 1);
    $("bt-me-lv").textContent = "Lv." + s.lv;
    $("bt-pause").hidden = true;
    requestAnimationFrame(() => {
      World.portrait($("bt-foe-cv"), "mob", mob.look, { dir: "down", zoom: 1.1 });
      World.portrait($("bt-me-cv"), "hero", World.heroLook, { dir: "up" });
      $("bt-buddy").hidden = !B || !B.comp;
      if (B && B.comp) World.portrait($("bt-buddy"), "pet", B.comp.look, { zoom: 1 });
    });
    paintBattle();
    log(ctx.intro || `Lv.${mob.look.lv || 1} ${mob.look.name} 擋住了去路！答對就攻擊，答錯或時間到會被攻擊。`);
    setTimeout(() => live(tok) && ask(), ctx.intro || ctx.tutorial ? 900 : 500);
  }
  /* Seconds for a question: 10 by default, 14 for sentences, more for long options and the tutorial. */
  function timeFor(q) {
    let t = q.time || (q.recK === "s" ? 14 : 10);
    if (q.options.some((o) => String(o.html).replace(/<[^>]+>/g, "").length > 28)) t += 4;
    if (B.ctx.tutorial && B.turn <= 3) t *= 1.5;
    if (st.pref.relaxed) t *= 1.5;
    if (B.boss) t = Math.max(q.recK === "s" ? 10 : 7, t * (phaseConfig().timeScale || 1));
    return Math.round(t);
  }
  /* Three clear options at most: the right one plus up to two wrong ones. */
  function trim(q) {
    const right = q.options.filter((o) => o.ok),
      wrong = q.options.filter((o) => !o.ok).slice(0, 2);
    q.options = shuffle([...right, ...wrong]);
    if (q.cols) q.cols = Math.min(q.cols, 3);
    return q;
  }
  function nextIntent() {
    const seq = B.boss ? phaseConfig().intents || B.look.intents : B.look.intents;
    if (!seq || B.chase) return "";
    const it = seq[B.turn % seq.length];
    if (it === "guard") B.foeShield = true;
    return ["charge", "drain", "mend"].includes(it) ? it : "";
  }
  function ask() {
    if (!B) return;
    if (!B.quota && (B.chase ? B.dist <= 0 : B.hp <= 0)) return victory(); // a seal is decided by its question count
    if (st.hp <= 0) return defeat();
    B.turn++;
    if (B.ctx.phases) {
      const f = B.hp / B.maxHp,
        ph = B.ctx.phases.find((p) => f > p.until) || B.ctx.phases[B.ctx.phases.length - 1];
      B.phase = ph.label;
      B.phaseIdx = B.ctx.phases.indexOf(ph);
      $("battle").dataset.phase = String(B.phaseIdx);
    }
    if (B.quota) B.phase = `${B.quota.label}（第 ${B.quota.asked + 1}/${B.quota.n} 題，首次答對 ${B.quota.first}/${B.quota.need}）`;
    B.intent = nextIntent();
    // A-BILINGUAL-REVIEW-01: a due retest of an earlier missed word (another battle, some questions on) comes first
    let made = null;
    if (typeof Bilingual !== "undefined" && !B.quota && !B.chase && B.ctx.region !== "kk") {
      Bilingual.tick();
      made = Bilingual.retestQuestion();
    }
    if (!made) made = B.ctx.make(B);
    // A-BATTLE-NOREPEAT-02: every sentence of this situation has been shown lately → say so, switch to a word
    // question instead of repeating an old line (the history is not cleared quietly)
    if (made && made.exhausted) {
      B.exhausted = true;
      made = Learn.wordQuestion(null, null, "battle");
      made.note = "這個情境的句子最近都出過了，這一題改練單字，不重複舊句。";
    }
    const q = trim(made);
    if (Learn.noteBattle) Learn.noteBattle(q);
    B.q = q;
    B.settled = false;
    B.used = {};
    Learn.track(q);
    if (typeof Ability !== "undefined") Ability.begin();
    paintBattle();
    render(q);
  }
  function render(q) {
    const tok = B.tok,
      practice = st.pref.practice,
      m = stats();
    const help = [
      ["heal", "💚 補血", 8, st.hp >= m.maxHp],
      ["shield", "🛡️ 護盾", 6, B.guard > 0],
      ["time", "⏳ +5 秒", 4, practice],
    ];
    $("bt-act").innerHTML = `<div class="bt-q">
      <div class="bt-top"><span class="bt-turn">第 ${B.turn} 題${B.chase ? " · 追海鷗" : ""}</span>${B.quota ? "" : `<button type="button" id="bt-mode" class="bt-mini">${practice ? "🌱 練習（不限時）" : "⏱ 限時"}</button>`}<button type="button" id="bt-hold" class="bt-mini" aria-label="暫停">⏸</button><button type="button" id="bt-run" class="bt-mini">🏃 逃跑</button><button type="button" id="bt-fx" class="bt-mini" aria-pressed="${lowMotion() ? "true" : "false"}">${lowMotion() ? "✨ 特效：減少" : "✨ 特效：開"}</button></div>
      ${B.boss ? `<div class="bt-boss-phase"><b>⚔️ ${esc(B.phase)}</b><small>${esc(intentText())}</small></div>` : ""}
      <div class="bt-clock" ${practice ? "hidden" : ""}><i id="bt-clock-bar"></i><span id="bt-clock-n"></span></div>
      <div class="qz-p">${q.prompt}</div>
      ${q.audio ? `<button class="qz-say" type="button" id="bt-say">🔊 ${esc(q.audio.label || "再聽一次")}</button>` : ""}
      <div class="qz-o${q.options.some((o) => o.wide) ? " wide" : ""}${q.cols ? " c" + q.cols : ""}">${Learn.optionsHTML(q, true)}</div>
      <div class="qz-f" role="status" id="bt-feedback"></div>
      ${skillsOn() ? skillRow() : ""}
      <div class="bt-help">${help.map(([k, label, mp, off]) => `<button type="button" data-help="${k}" ${st.mp < mp || off ? "disabled" : ""}>${label}<small>MP ${mp}</small></button>`).join("")}<button type="button" data-help="berry" ${count("berry") && st.hp < m.maxHp ? "" : "disabled"}>🍓<small>×${count("berry")}</small></button>${B.comp ? `<button type="button" data-help="hint" class="bt-buddy-hint" ${B.comp.hintLeft ? "" : "disabled"}>🧚 提示<small>每場 ${B.comp.hintLeft} 次</small></button>` : ""}</div>
    </div>`;
    if ($("bt-mode")) $("bt-mode").onclick = () => {
      st.pref.practice = !st.pref.practice;
      persist();
      $("bt-mode").textContent = st.pref.practice ? "🌱 練習（不限時）" : "⏱ 限時（下一題起）";
      if (st.pref.practice) stopClock();
    };
    $("bt-hold").onclick = () => hold("已暫停");
    $("bt-fx").onclick = () => {
      st.pref.lowfx = !st.pref.lowfx;
      persist();
      $("bt-fx").textContent = lowMotion() ? "✨ 特效：減少" : "✨ 特效：開";
      $("bt-fx").setAttribute("aria-pressed", lowMotion() ? "true" : "false");
    };
    bindSkills();
    $("bt-run").onclick = flee;
    $("bt-act").querySelectorAll("[data-help]").forEach((b) => (b.onclick = () => helpAct(b.dataset.help)));
    $("bt-act").querySelectorAll(".qz-o button").forEach((b) => (b.onclick = () => settle(q.options[+b.dataset.i].ok ? "right" : "wrong", +b.dataset.i)));
    if (B.ctx.tutorial && B.turn === 1) log(B.ctx.tutorial);
    else if (B.intent === "charge") log(`${B.look.name} 準備衝刺！答對就能擋下。`);
    else if (B.intent === "drain" || B.intent === "mend") log(intentText());
    else if (B.foeShield) log(`${B.look.name} 展開了${(B.look.shield || {}).name || "護盾"}，答對可以破盾。`);
    else if (!B.chase) log(`${B.look.name} 等著你的答案……`);
    if (q.note) log(q.note);
    // Listening: clock starts only after the audio has really played and the options are usable.
    const go = () => {
      if (!live(tok) || B.q !== q || B.settled) return;
      $("bt-act").querySelectorAll(".qz-o button").forEach((b) => (b.disabled = false));
      startClock(timeFor(q));
    };
    const sayBtn = $("bt-say");
    if (sayBtn) sayBtn.onclick = () => playAwait(q.audio);
    if (q.audio && q.autoplay) {
      $("bt-clock-n").textContent = "播放中…";
      playAwait(q.audio).then((ok) => {
        if (!live(tok) || B.q !== q) return;
        if (ok) return go();
        // Audio failed: say so, offer a replay or the written word; the clock waits.
        // A sound question cannot fall back to text (the word would give the answer away): replay only.
        $("bt-feedback").innerHTML = `<b class="bad">聲音沒有播出來</b><span class="dlg-row"><button type="button" id="bt-replay">🔊 點擊播放</button>${q.noText ? "" : '<button type="button" id="bt-read">👀 改看文字</button>'}</span>${q.noText ? "<small>倒數和選項會等聲音播完才開始。</small>" : ""}`;
        $("bt-replay").onclick = () => playAwait(q.audio).then((ok2) => ok2 && ($("bt-feedback").innerHTML = "", go()));
        if ($("bt-read")) $("bt-read").onclick = () => {
          $("bt-feedback").innerHTML = `<b>題目文字：</b>${esc(q.audio.text)}`;
          go();
        };
      });
    } else go();
  }
  /* Resolves true once the clip (or speech) has played to the end, false if it could not play. */
  function playAwait(a) {
    if (typeof AudioBus !== "undefined") return a ? AudioBus.play({ text: a.text, url: a.file || "", lang: "en-US", rate: 0.85 }).then((r) => r.status === "ended") : Promise.resolve(true);
    return new Promise((res) => {
      if (!a) return res(true);
      let done = false;
      const fin = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        res(ok);
      };
      const t = setTimeout(() => fin(false), 8000);
      const tts = () => {
        try {
          if (!window.speechSynthesis) return fin(false);
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(a.text);
          u.lang = "en-US";
          u.rate = 0.85;
          u.onend = () => fin(true);
          u.onerror = () => fin(false);
          speechSynthesis.speak(u);
        } catch (e) {
          fin(false);
        }
      };
      if (!a.file) return tts();
      try {
        VOICE.onended = () => fin(true);
        VOICE.onerror = () => tts();
        VOICE.src = a.file;
        VOICE.currentTime = 0;
        const p = VOICE.play();
        if (p) p.catch(tts);
      } catch (e) {
        tts();
      }
    });
  }
  function startClock(sec) {
    stopClock();
    if (st.pref.practice) {
      $("bt-clock-n") && ($("bt-clock-n").textContent = "");
      return;
    }
    const tok = B.tok;
    B.timer = { left: sec, total: sec };
    const paintClock = () => {
      if (!$("bt-clock-bar")) return;
      $("bt-clock-bar").style.width = (B.timer.left / B.timer.total) * 100 + "%";
      $("bt-clock-bar").classList.toggle("low", B.timer.left <= 3);
      $("bt-clock-n").textContent = `${Math.ceil(B.timer.left)} 秒`;
    };
    paintClock();
    B.timer.iv = setInterval(() => {
      if (!live(tok) || !B.timer) return;
      if (B.paused || B.anim || B.hearing || reading()) return;
      B.timer.left = Math.max(0, B.timer.left - 0.1);
      paintClock();
      if (B.timer.left <= 0) settle("timeout");
    }, 100);
  }
  // a line's Chinese is open (「看中文」): reading is not answering, the clock waits
  const reading = () => !!document.querySelector("#bt-act .zh-line:not([hidden])");
  /* The chosen sentence option, played once as a whole line (right or wrong). Resolves when it has finished. */
  function sayChoice(q, idx) {
    const o = q.options[idx],
      s = o && typeof Pron !== "undefined" && Pron.optionText(o);
    if (!s || !/\s/.test(s.text)) return null; // single words and pictures: unchanged
    return Pron.play(s.text, s.file || "");
  }
  // after a settled question: the next one waits until the chosen line has finished playing
  const whenQuiet = (fn) => (B && B.voice ? B.voice.then(fn) : fn());
  function stopClock() {
    if (B && B.timer) {
      clearInterval(B.timer.iv);
      B.timer = null;
    }
  }
  /* Pause (button, hidden page, blur): freeze the clock and the fight until the player taps "準備好了". */
  function hold(why) {
    if (!B || B.paused || B.settled) return;
    B.paused = true;
    $("bt-pause").hidden = false;
    $("bt-pause-why").textContent = why || "已暫停";
    $("bt-ready").onclick = () => {
      if (!B) return;
      B.paused = false;
      $("bt-pause").hidden = true;
    };
  }
  document.addEventListener("visibilitychange", () => document.hidden && hold("畫面切換了，已暫停"));
  /* Tapping 🔊 or a word card (pron.js) stops the clock while it plays or stays open; no answer, no damage. */
  window.addEventListener("pron:busy", (e) => {
    if (B) B.hearing = !!e.detail;
  });
  window.addEventListener("blur", () => hold("已暫停"));
  /* Short animations (companion help) stop the clock while they play. */
  function anim(ms, fn) {
    B.anim = true;
    const tok = B.tok;
    setTimeout(() => {
      if (!live(tok)) return;
      B.anim = false;
      fn && fn();
    }, ms);
  }
  function helpAct(k) {
    if (!B || B.settled) return;
    const s = stats();
    if (k === "heal" && st.mp >= 8 && st.hp < s.maxHp) {
      st.mp -= 8;
      const h = Math.round(s.maxHp * 0.35);
      st.hp = Math.min(s.maxHp, st.hp + h);
      pop("me", "+" + h, "heal");
    } else if (k === "shield" && st.mp >= 6 && !B.guard) {
      st.mp -= 6;
      B.guard = 1;
      pop("me", "🛡️", "heal");
    } else if (k === "time" && st.mp >= 4 && B.timer) {
      st.mp -= 4;
      B.timer.left += 5;
      B.timer.total = Math.max(B.timer.total, B.timer.left);
    } else if (k === "berry" && count("berry") && st.hp < s.maxHp) {
      useItem("berry", false);
      pop("me", "+" + ITEMS.berry.hp, "heal");
    } else if (k === "hint" && B.comp && B.comp.hintLeft) return companionHint();
    else return;
    persist();
    paintBattle();
    refreshHelp();
  }
  function refreshHelp() {
    const s = stats(),
      need = { heal: 8, shield: 6, time: 4 };
    $("bt-act").querySelectorAll("[data-help]").forEach((b) => {
      const k = b.dataset.help;
      if (need[k]) b.disabled = st.mp < need[k] || (k === "heal" && st.hp >= s.maxHp) || (k === "shield" && B.guard > 0) || (k === "time" && !B.timer);
      if (k === "berry") {
        b.disabled = !count("berry") || st.hp >= s.maxHp;
        b.querySelector("small").textContent = "×" + count("berry");
      }
    });
  }
  /* Skill row: MP cost, whether it can be used now, and which pick would make a combo. Picking is not answering. */
  function comboFor(k) {
    if (!B || !k) return null;
    if (k === "wind" && B.lastSkill === "fire") return COMBOS["fire>wind"];
    if (k === "fire" && B.guard && B.wardSkill) return COMBOS["ward>fire"];
    return null;
  }
  function skillRow() {
    const nextHint = B.lastSkill === "fire" ? "下一步：選🌀風刃並答對 → 火風連攜" : B.guard && B.wardSkill ? "護盾還在：選🔥火焰並答對 → 守勢強攻" : "選一招再作答；答對才放出、才扣 MP。不選就是普通攻擊（不耗 MP）";
    return `<div class="bt-skills" role="group" aria-label="技能"><p class="bt-skill-hint" id="bt-skill-hint">${esc(nextHint)}</p>${Object.entries(SKILLS)
      .map(([k, sk]) => {
        const c = comboFor(k);
        return `<button type="button" data-skill="${k}" aria-pressed="${B.skill === k}" ${st.mp < sk.mp ? "disabled" : ""}>${sk.icon} ${sk.name}<small>MP ${sk.mp}・${esc(c ? c.name + "！" : sk.desc)}</small></button>`;
      })
      .join("")}</div>`;
  }
  function bindSkills() {
    $("bt-act").querySelectorAll("[data-skill]").forEach((b) => (b.onclick = () => pickSkill(b.dataset.skill)));
  }
  function pickSkill(k) {
    if (!B || B.settled || !skillsOn() || !SKILLS[k]) return;
    if (B.skill === k) B.skill = null; // tap again: back to a plain attack
    else if (st.mp >= SKILLS[k].mp) B.skill = k;
    else return;
    const row = $("bt-act").querySelector(".bt-skills");
    if (row) {
      row.outerHTML = skillRow();
      bindSkills();
    }
    paintBattle();
  }
  /* Companion hint: removes one wrong option. If only one option is left, the question becomes assisted practice. */
  function companionHint() {
    const q = B.q,
      bs = [...$("bt-act").querySelectorAll(".qz-o button")],
      wrong = bs.filter((b) => !q.options[+b.dataset.i].ok && !b.classList.contains("gone"));
    if (!wrong.length) return;
    B.comp.hintLeft--;
    const b = wrong[Math.floor(Math.random() * wrong.length)];
    log(`🧚 ${B.comp.name}：「不是這個喔！」`);
    anim(600, () => {
      b.classList.add("gone");
      b.disabled = true;
      const left = bs.filter((x) => !x.classList.contains("gone")).length;
      if (left <= 1) {
        q.assisted = true;
        $("bt-feedback").innerHTML = "<small>只剩一個選項：這題算輔助練習，不列入掌握評估。</small>";
      }
      const h = $("bt-act").querySelector('[data-help="hint"]');
      if (h) {
        h.disabled = true;
        h.querySelector("small").textContent = "每場 0 次";
      }
    });
  }
  /* One settlement per question: double taps, an answer racing the timeout and replayed audio cannot repeat it. */
  function settle(kind, idx) {
    if (!B || B.settled || B.paused) return;
    const q = B.q,
      tok = B.tok;
    B.settled = true;
    const spent = B.timer ? (B.timer.total - B.timer.left) * 1000 : 0;
    stopClock();
    const bs = [...$("bt-act").querySelectorAll(".qz-o button")];
    // Listen-first sound questions reveal nothing on a miss (no lit-up answer, no word, no recording of it).
    const hide = q.reveal === "right-only" && kind !== "right";
    bs.forEach((b, i) => {
      b.disabled = true;
      if (q.options[i].ok && !hide) b.classList.add("right");
    });
    if (!hide) Learn.revealKK(q, bs), Learn.revealZh(q, bs);
    if (kind === "wrong" && bs[idx]) bs[idx].classList.add("wrong");
    const ok = kind === "right";
    SND.play(ok ? "correct" : "wrong");
    // a sentence option: the chosen line plays in full, right or wrong (one sound at a time, no second answer)
    const voice = kind !== "timeout" ? sayChoice(q, idx) : null;
    B.voice = voice ? voice.then(() => {}) : null;
    // Records: answers through Learn; a timeout is metadata, not a language error; hinted-to-one is practice.
    if (B.ctx.onSettle) B.ctx.onSettle(q, kind);
    if (B.quota) {
      B.quota.asked++;
      if (ok && !q.assisted) B.quota.first++;
    }
    let graded = null;
    if (kind === "timeout") Learn.timeout(q);
    else if (q.assisted && ok) Learn.assisted(q);
    else graded = Learn.grade(q, ok, "battle");
    // ability log: one event; timeout apart from a wrong answer; a hint that left one option is assisted
    if (typeof Ability !== "undefined") Ability.log(q, { result: kind === "timeout" ? "timeout" : ok ? "correct" : "wrong", assisted: !!q.assisted, ms: spent, ctx: q.ctx || "battle", via: "battle" });
    // the picked skill goes off only on an independent right answer; then and only then its MP is spent
    B.cast = null;
    if (ok && !q.assisted && B.skill && skillsOn() && st.mp >= SKILLS[B.skill].mp) {
      const k = B.skill;
      st.mp -= SKILLS[k].mp;
      B.cast = { skill: k, combo: comboFor(k) };
    }
    // a first answer wrong on a meaning / word / sentence question: an optional bilingual card after the battle
    if (!ok && kind !== "timeout" && typeof Bilingual !== "undefined" && B.ctx.region !== "kk") Bilingual.noteMiss(q, B.ctx.region || "battle");
    if (ok) heroHits();
    else foeHits(kind === "timeout");
    // the chain: the next combo looks at this cast; a wrong / timed-out / assisted / plain answer breaks it
    B.lastSkill = B.cast ? B.cast.skill : null;
    B.skill = null;
    paintBattle();
    const a = q.answer || {};
    if (ok) {
      $("bt-feedback").innerHTML = `<b class="good">✓ 答對了！</b> ${Learn.answerHTML(a)} <span class="qz-zh">${esc(a.zh || "")}</span>`;
      const n = cardCount(q, graded);
      // the first three independent right answers of a word show its memory card; the attack has already landed
      if (n) setTimeout(() => live(tok) && memoryCard(q, n, tok).then((go) => go && live(tok) && whenQuiet(() => live(tok) && after())), 450);
      else setTimeout(() => live(tok) && whenQuiet(() => live(tok) && after()), 900);
    } else {
      // The explanation is not timed: read it, then continue.
      if (hide)
        $("bt-feedback").innerHTML = `<b class="bad">${kind === "timeout" ? "時間到" : "✕ 不是這個音"}</b><small>這題記下來了，之後換別的字再出現。答案不在這裡公布。</small>${kind === "timeout" ? "<small>時間到不算辨音答錯。</small>" : ""}`;
      else $("bt-feedback").innerHTML = `<b class="bad">${kind === "timeout" ? "時間到" : "正確答案"}</b> ${Learn.answerHTML(a)}${a.kk ? ` <span class="qz-kk">${esc(a.kk)}</span>` : ""} <span class="qz-zh">${esc(a.zh || "")}</span>${q.explain ? `<small>${esc(q.explain)}</small>` : ""}${kind === "timeout" ? "<small>時間到不算英文答錯，這題會在之後的複習再出現。</small>" : ""}`;
      if (a.en && !hide && !voice) speak(a.en, a.file || ""); // a chosen sentence is already playing: no overlap
      const go = document.createElement("button");
      go.type = "button";
      go.className = "qz-next";
      go.id = "bt-next";
      go.textContent = "下一題";
      go.onclick = () => {
        if (!live(tok) || go.dataset.wait) return;
        go.dataset.wait = "1"; // one tap is enough; the next question starts when the chosen line has finished
        whenQuiet(() => live(tok) && after());
      };
      $("bt-act").querySelector(".bt-q").insertBefore(go, $("bt-act").querySelector(".bt-help"));
      if (hide && B.comp && kind === "wrong") {
        // the companion corrects the wrong pick and lets the player choose again: an assisted answer, never an independent one
        const fix = document.createElement("button");
        fix.type = "button";
        fix.className = "qz-say";
        fix.id = "bt-buddy-fix";
        fix.textContent = `🧚 請${B.comp.name}幫忙看看`;
        fix.onclick = () => {
          if (!live(tok)) return;
          fix.remove();
          go.hidden = true;
          const picked = q.options[idx] || {},
            done = (right) => {
              bs.forEach((b) => (b.disabled = true));
              bs.forEach((b, i) => q.options[i].ok && b.classList.add("right"));
              Learn.revealKK(q, bs);
              $("bt-feedback").innerHTML = `<b>🧚 ${esc(B.comp.name)}：</b>${right ? "對了，就是這個！" : "是這個。"}${Learn.answerHTML(a)}${a.kk ? ` <span class="qz-kk">${esc(a.kk)}</span>` : ""}${q.explain ? `<small>${esc(q.explain)}</small>` : ""}<small>這題記為「夥伴補正」，不算獨立答對，也不會再造成傷害。</small>`;
              if (a.en) speak(a.en, a.file || "");
              if (B.ctx.onAssist) B.ctx.onAssist(q);
              if (typeof Ability !== "undefined") Ability.markAssist(q);
              go.hidden = false;
              go.focus({ preventScroll: true });
            };
          $("bt-feedback").innerHTML = `<b>🧚 ${esc(B.comp.name)}：</b>你選的 ${esc(picked.label || "")} 不是這個字裡的音。再聽一次，換一個選。<small>這次選對也算「夥伴補正」，不算獨立答對。</small>`;
          bs.forEach((b, i) => {
            if (i === idx) return;
            b.disabled = false;
            b.onclick = () => live(tok) && done(!!q.options[i].ok);
          });
          if (q.audio) playAwait(q.audio);
        };
        $("bt-act").querySelector(".bt-q").insertBefore(fix, go);
      }
      go.focus({ preventScroll: true });
    }
  }
  /* Memory card (after a right answer): a word's first 2–4 independent right answers (the number fixed per word), counted by the card book
     (pm-cards .c, which only grows on a fresh first-try right answer: not on wrong, timeout, assisted, a retry or the
     same word again within the cool-down). Stays in the battle view for about 3 s or until "繼續戰鬥"; the countdown
     waits while its sound plays, a word card is open, or the page is hidden (then it waits for the button).
     Showing, replaying or closing it gives no XP and no attack. */
  const CARD_MS = 3000;
  // how many right answers show the card: 2, 3 or 4, picked per word from its spelling (so the same word always
  // gets the same number, across reloads and devices, with nothing new saved)
  function cardLimit(w) {
    let h = 5381;
    for (const ch of String(w)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
    return 2 + (h % 3);
  }
  function cardCount(q, graded) {
    if (!graded || !graded.fresh || q.assisted || q.recK !== "w" || !q.item || !q.item.w || q.item.sup) return 0;
    const c = typeof CARDS !== "undefined" && CARDS[q.item.w];
    return c && c.c >= 1 && c.c <= cardLimit(q.item.w) ? c.c : 0;
  }
  function memoryCard(q, n, tok) {
    return new Promise((res) => {
      const it = q.item,
        host = $("bt-act").querySelector(".bt-q");
      if (!host) return res(true);
      const el = document.createElement("div");
      el.className = "bt-card";
      el.id = "bt-card";
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", `記憶卡：${it.w}`);
      el.innerHTML = `<div class="bt-card-pic">${pic(it)}</div>
        <div class="bt-card-txt"><b class="bt-card-w">${esc(it.w)}</b>${it.kk ? `<span class="qz-kk">${esc(it.kk)}</span>` : ""}<span class="bt-card-z">${esc(it.z || "")}</span>
        <small class="bt-card-n">記憶卡 ${n}/${cardLimit(it.w)}・第 ${n} 次獨立答對</small></div>
        <div class="bt-card-row"><button type="button" class="bt-mini" id="bt-card-say">🔊 發音</button><button type="button" class="qz-next" id="bt-card-go">繼續戰鬥 ▶</button></div>
        <i class="bt-card-bar"><i id="bt-card-left"></i></i>`;
      // at the top of the panel, right under pause / flee, and scrolled into view (the panel scrolls on a phone)
      const top = host.querySelector(".bt-top");
      host.insertBefore(el, top ? top.nextSibling : host.firstChild);
      $("bt-act").scrollTop = 0;
      B.card = { word: it.w, n, held: false };
      let left = CARD_MS,
        last = Date.now(),
        playing = false,
        closed = false;
      const finish = (go) => {
        if (closed) return;
        closed = true;
        clearInterval(iv);
        if (B && B.tok === tok) B.card = null;
        el.remove();
        res(go);
      };
      const holdCard = (why) => {
        if (!B || !B.card || B.card.held) return;
        B.card.held = true;
        el.querySelector(".bt-card-n").textContent = why;
      };
      const iv = setInterval(() => {
        if (!live(tok)) return finish(false); // fled, ended or a new battle: never pull the player back
        const now = Date.now(),
          dt = now - last;
        last = now;
        if (document.hidden) return holdCard("已停住：按「繼續戰鬥」再回到戰鬥");
        if (B.card.held || playing || B.hearing || B.paused) return;
        left -= dt;
        $("bt-card-left").style.width = `${Math.max(0, (100 * left) / CARD_MS)}%`;
        if (left <= 0) finish(true);
      }, 100);
      el.querySelector("#bt-card-say").onclick = () => {
        if (playing || !live(tok)) return; // no overlapping playback
        playing = true;
        playAwait({ text: it.w, file: it.au || "" }).then(() => (playing = false));
      };
      el.querySelector("#bt-card-go").onclick = () => finish(true);
      // tapping the card itself keeps it open (reading it); the button continues
      el.addEventListener("click", (e) => !e.target.closest("button") && holdCard("看完按「繼續戰鬥」"));
    });
  }
  function heroHits() {
    const s = stats();
    B.combo++;
    st.mp = Math.min(s.maxMp, st.mp + 2);
    if (B.chase) {
      B.dist = Math.max(0, B.dist - 1);
      pop("foe", "拉近！", "crit");
      log(B.dist ? `追上了一點！還差 ${B.dist}。` : "抓到海鷗了！");
    } else if (B.quota) {
      // seal progress, not damage
      B.hp = Math.round(B.maxHp * (1 - Math.min(1, B.quota.first / B.quota.need)));
      shake("foe");
      pop("foe", `封印 ${Math.min(B.quota.first, B.quota.need)}/${B.quota.need}`, "crit");
      log(B.hp > 0 ? `封印前進！首次答對 ${B.quota.first}/${B.quota.need}。` : `封印條已滿，但本階段還要完成 ${B.quota.n - B.quota.asked} 題才能鎖上封印。`);
    } else if (B.foeShield) {
      B.foeShield = false;
      pop("foe", `${(B.look.shield || {}).icon || "🛡️"} 破盾！`, "crit");
      log(`答對了，${(B.look.shield || {}).name || "護盾"}被破除！`);
      if (B.cast) castEffects(B.cast, 0);
    } else {
      const c = B.cast,
        sk = c && SKILLS[c.skill];
      let dmg = s.atk * 2 * (0.9 + rnd() * 0.2) * (B.power ? 1.5 : 1) * (sk ? sk.mult : 1) * (c && c.combo ? c.combo.mult : 1) * (B.armor ? ARMOR_MULT : 1);
      if (B.comp && B.comp.bond >= 3) dmg += 4;
      dmg = Math.max(1, Math.round(dmg));
      if (B.armor) B.armor--;
      B.hp = Math.max(0, B.hp - dmg); // one settlement, whatever the animation shows
      shake("foe");
      if (c && c.combo) {
        // a combo shows two visual hits that add up to the one damage number
        const a = Math.ceil(dmg / 2);
        pop("foe", `${c.combo.name} ${a}`, "crit");
        setTimeout(() => B && pop("foe", "+" + (dmg - a), "crit"), 380);
      } else pop("foe", (sk ? sk.icon + " " : "") + (B.power ? "強化 " : "") + dmg, B.power || sk ? "crit" : "");
      SND.play("hit");
      log(`${B.intent === "charge" ? "擋下衝刺，並且" : ""}${c && c.combo ? c.combo.name + "！" : sk ? sk.name + "命中！" : "命中！"}造成 ${dmg} 點傷害${B.comp && B.comp.bond >= 3 ? `（${B.comp.name}追擊 +4）` : ""}。`);
      B.power = false;
      if (c) castEffects(c, dmg);
    }
    B.intent = "";
    if (B.combo % 3 === 0) {
      B.power = true;
      log(`連答 ${B.combo} 題！下一擊強化。`);
    }
    if (B.comp) {
      B.comp.energy++;
      if (B.comp.energy >= 3) {
        B.comp.energy = 0;
        B.guard = 1;
        pop("me", "🧚🛡️", "heal");
        log(`🧚 ${B.comp.name}放出風之護盾，擋下下一次攻擊！`);
      }
    }
  }
  /* What a cast leaves behind (after the one damage settlement): fire marks 破甲, ward (or 守勢強攻) shields. */
  function castEffects(c, dmg) {
    const sk = SKILLS[c.skill];
    vfx(c.combo ? c.combo.fx : sk.fx, c.skill === "ward" ? "me" : "foe");
    if (c.skill === "fire") {
      B.armor = ARMOR_TURNS;
      pop("foe", "破甲", "crit");
    }
    if (c.skill === "ward" || (c.combo && c.combo.keepGuard)) {
      B.guard = 1;
      B.wardSkill = true;
      pop("me", "💠", "heal");
    }
    if (c.skill === "ward" && !dmg) log(`💠 護盾展開：擋下下一次攻擊。`);
  }
  function foeHits(timeout) {
    const s = stats();
    B.combo = 0;
    if (B.chase) {
      B.dist = Math.min(B.chase.max, B.dist + 1);
      pop("foe", "飛遠了", "miss");
      log(timeout ? "時間到，海鷗飛遠了一點。" : `海鷗飛遠了一點（距離 ${B.dist}）。`);
      return;
    }
    let dmg = (B.look.atk || 4) * (0.8 + rnd() * 0.4) * (B.intent === "charge" ? 1.8 : 1) * (phaseConfig().attackScale || 1);
    if (B.ctx.tutorial && B.turn <= 3) dmg *= 0.5;
    dmg = Math.max(1, Math.round(dmg));
    if (B.guard) {
      B.guard = 0;
      B.wardSkill = false;
      pop("me", "擋下", "heal");
      log(`${timeout ? "時間到。" : ""}${B.look.name} 的攻擊被護盾擋下了。`);
    } else {
      st.hp = Math.max(0, st.hp - dmg);
      shake("me");
      pop("me", dmg, "hurt");
      log(`${timeout ? "時間到。" : ""}${B.look.name} ${B.intent === "charge" ? "衝刺撞來" : "發動攻擊"}，你受到 ${dmg} 點傷害。`);
      if (B.intent === "drain") { st.mp = Math.max(0, st.mp - 2); pop("me", "MP −2", "hurt"); log(`${B.look.name}汲取了 2 MP！下一次可以答對打斷，或使用護盾。`); }
      if (B.intent === "mend") { const healed = Math.min(Math.ceil(B.maxHp * .10), B.maxHp - B.hp); B.hp += healed; pop("foe", "+" + healed, "heal"); log(`${B.look.name}趁機回復 ${healed} HP。答對可以打斷回復準備。`); }
    }
    B.intent = "";
    // Companion heal (bond 2+): once per battle when HP runs low.
    if (B.comp && B.comp.bond >= 2 && !B.comp.healed && st.hp > 0 && st.hp / s.maxHp < 0.35) {
      B.comp.healed = true;
      const h = Math.round(s.maxHp * 0.25);
      st.hp = Math.min(s.maxHp, st.hp + h);
      pop("me", "🧚+" + h, "heal");
      log(`🧚 ${B.comp.name}用微風幫你回復 ${h} HP。`);
    }
    persist();
  }
  function after() {
    if (!B) return;
    if (B.quota) {
      if (B.quota.asked >= B.quota.n) return quotaEnd();
      if (st.hp <= 0) return defeat();
      return ask();
    }
    if (B.chase && B.dist >= B.chase.max) return escaped();
    if (B.chase ? B.dist <= 0 : B.hp <= 0) return victory();
    if (st.hp <= 0) return defeat();
    ask();
  }
  function flee() {
    if (!B) return;
    stopClock();
    log("成功離開了戰鬥。");
    end("flee");
  }
  function escaped() {
    stopClock();
    $("bt-act").innerHTML = `<div class="bt-end"><h3>💨 海鷗飛走了</h3><p>牠飛遠了，等一下再去追。練到的英文都已經記錄。</p><button id="bt-claim" class="qz-next">回到原地</button></div>`;
    $("bt-claim").onclick = () => end("escape");
  }
  /* End of a quota phase: passes on enough first-try answers; otherwise the same phase is tried again later. */
  function quotaEnd() {
    stopClock();
    const qt = B.quota,
      pass = qt.first >= qt.need;
    SND.play(pass ? "roundend" : "wrong");
    $("bt-act").innerHTML = `<div class="bt-end"><h3>${pass ? "🔒 封印完成" : "🔓 封印沒有完成"}</h3><p>${esc(qt.label)}：${qt.n} 題中首次答對 <b>${qt.first}</b> 題（需要 ${qt.need} 題）。</p><p class="fine">${pass ? "這個階段已存檔，下次從下一個封印開始。" : "這個階段沒有過關，已完成的階段不受影響；回來時換新的題目重挑這一階段。"}</p><button id="bt-claim" class="qz-next">${pass ? "繼續" : "回到原地"}</button></div>`;
    $("bt-claim").onclick = () => end(pass ? "win" : "fail");
    $("bt-claim").focus({ preventScroll: true });
  }
  function victory() {
    stopClock();
    st.kills++;
    const drops = B.chase ? [] : rollDrops(B.look, B.ctx.region);
    SND.play("roundend");
    log(B.chase ? "抓到海鷗了！" : `打倒了 ${B.look.name}！`);
    $("bt-act").innerHTML = `<div class="bt-end"><h3>🎉 ${B.chase ? "搶回行李了" : "勝利"}</h3><p>${drops.length ? "獲得：" + drops.map((d) => `${ITEMS[d].icon} ${ITEMS[d].name}`).join("、") : B.chase ? "行李箱回到你手上了。" : "沒有掉落物"}</p><p class="fine">學習經驗只來自答對的英文題。</p><button id="bt-claim" class="qz-next">收下並回到原地</button></div>`;
    $("bt-claim").onclick = () => {
      drops.forEach((d) => give(d));
      end("win", drops);
    };
    $("bt-claim").focus({ preventScroll: true });
    cardsButton();
  }
  /* A-BILINGUAL-REVIEW-01: after the fight, an optional button for the missed words' cards (skipping is fine) */
  function cardsButton() {
    if (typeof Bilingual === "undefined" || !Bilingual.pending()) return;
    const box = $("bt-act").querySelector(".bt-end");
    if (!box) return;
    const b = document.createElement("button");
    b.type = "button";
    b.id = "bt-bilingual";
    b.className = "qz-say";
    b.textContent = `🧩 錯詞小卡（${Bilingual.pending()} 張，可略過）`;
    b.onclick = () => {
      b.disabled = true;
      Bilingual.open(() => {
        b.remove();
        const f = box.querySelector("button");
        if (f) f.focus({ preventScroll: true });
      });
    };
    box.insertBefore(b, box.querySelector("button"));
  }
  function defeat() {
    stopClock();
    st.downs++;
    persist();
    log("你倒下了……");
    $("bt-act").innerHTML = `<div class="bt-end"><h3>💫 倒下了</h3><p>會在這張地圖的入口醒來，HP、MP 恢復一半。卡片和學習紀錄都不受影響。</p><button id="bt-wake" class="qz-next">在入口醒來</button></div>`;
    $("bt-wake").onclick = () => end("down");
    cardsButton();
  }
  function end(result, drops) {
    const b = B;
    stopClock();
    B = null; // invalidates every pending timer and audio callback of this battle
    if (typeof AudioBus !== "undefined") AudioBus.stop();
    $("battle").hidden = true;
    $("bt-act").innerHTML = "";
    $("bt-pause").hidden = true;
    try {
      VOICE.onended = null;
    } catch (e) {}
    Learn.flush("battle", b.look.name);
    World.paused = false;
    persist();
    if (b.ctx.onEnd) b.ctx.onEnd(result, drops || []);
  }

  return {
    ITEMS, init, sync, stats, mobFor, revive, tick, toggleSit, trade, tradeHTML, bagHTML, paint, count, give, start, matTotal,
    use: (k) => useItem(k, true),
    get active() {
      return !!B;
    },
    /* true while a question is waiting for an answer (options usable, not paused) */
    get ready() {
      return !!B && !B.settled && !B.paused && !!document.querySelector(".qz-o button:not([disabled])");
    },
    get hp() {
      return st.hp;
    },
    get mp() {
      return st.mp;
    },
    get pref() {
      return PREF();
    },
    bars() {
      const s = stats();
      return { hp: st.hp, maxHp: s.maxHp, mp: st.mp, maxMp: s.maxMp };
    },
    /* Test hooks */
    setHp(v) {
      st.hp = v;
      persist();
    },
    setMp(v) {
      st.mp = v;
      persist();
    },
    get state() {
      return B && { card: B.card ? { ...B.card } : null, quota: B.quota ? { ...B.quota } : null, hp: B.hp, maxHp: B.maxHp, name: B.look.name, shield: B.foeShield, combo: B.combo, power: B.power, guard: B.guard, intent: B.intent, dist: B.dist, turn: B.turn, paused: B.paused, settled: B.settled, left: B.timer ? B.timer.left : null, phase: B.phase, energy: B.comp ? B.comp.energy : null, hint: B.comp ? B.comp.hintLeft : null };
    },
    get foe() {
      return B && { hp: B.hp, maxHp: B.maxHp, name: B.look.name, shield: B.foeShield };
    },
    settleForTest: (k) => settle(k),
    cardLimit,
    /* A-BATTLE-COMBO-01 */
    SKILLS, COMBOS,
    get skills() {
      return B && { skill: B.skill, lastSkill: B.lastSkill, armor: B.armor, guard: B.guard, wardSkill: B.wardSkill, cast: B.cast, mp: st.mp, on: skillsOn() };
    },
    pickSkill: (k) => pickSkill(k),
    /* the coordinator's effect sheets (C-BATTLE-ANIMATION-01) plug in here: kind = wind | fire | ward | combo-fw | combo-wf */
    registerVfx(kind, sheet) {
      if (!VFX_MS[kind] || !sheet || !sheet.src || !Array.isArray(sheet.frames)) return false;
      sheets[kind] = { src: String(sheet.src), frames: sheet.frames.map((f) => ({ x: +f.x || 0, y: +f.y || 0, w: +f.w || 0, h: +f.h || 0 })), ms: +sheet.ms || VFX_MS[kind] };
      return true;
    },
    /* tests only: keep a fight alive long enough to check every rule, or end it quickly */
    setFoeHp(n) {
      if (B) B.hp = B.maxHp = Math.max(1, n);
    },
    get mob() {
      return B && B.mob;
    },
  };
})();
