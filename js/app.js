/* =========================================================
   SharkMind — логика приложения (v2)
   Режимы: курс · тренировка · профи · марафон · демо-экзамен
========================================================= */
"use strict";

/* ---------- состояние ---------- */
const DEFAULT_STATE = () => ({
  user: null,
  xp: 0, coins: 0,
  streak: { count: 0, last: null },
  correct: 0, answered: 0,
  lessons: 0,
  lastLesson: null,
  skins: ["shark"], skin: "shark",
  ach: [],
  sections: {},          // secId -> {done, best}
  errors: {},            // secId -> счётчик ошибок (адаптивность)
  wrongBank: [],         // uid заданий с ошибками (тренажёр «мои ошибки»)
  fixed: 0,              // исправлено ошибок
  week: {},              // день -> XP
  exams: [],             // итоговые по предмету
  entries: [],           // демо-вступительные {subj,score,pass,date}
  marathonBest: {},      // subjId -> рекорд
  soundLevel: "normal",  // off | normal | full
  soundTheme: "sea",     // sea | classic
  perfectDone: false
});

let S = load();
function load(){
  try{
    const raw = localStorage.getItem("sharkmind");
    if(raw){
      const parsed = JSON.parse(raw);
      if(typeof parsed.sound === "boolean"){ // миграция со старой версии
        parsed.soundLevel = parsed.sound ? "normal" : "off";
        delete parsed.sound;
      }
      return Object.assign(DEFAULT_STATE(), parsed);
    }
  }catch(e){ console.error("Не удалось прочитать сохранение", e); }
  return DEFAULT_STATE();
}
function save(){
  try{ localStorage.setItem("sharkmind", JSON.stringify(S)); }catch(e){ console.error(e); }
  if(typeof fbScheduleSave === "function") fbScheduleSave();
}

/* ---------- индекс заданий (uid) ---------- */
const QINDEX = {};
SUBJECTS.forEach(sub => sub.sections.forEach(sec => sec.questions.forEach((q,i)=>{
  q._uid = sec.id + "#" + i;
  q._sec = sec.id;
  q._secTitle = sec.title;
  q._subj = sub.id;
  QINDEX[q._uid] = q;
})));

/* ---------- утилиты ---------- */
const $ = s => document.querySelector(s);
const todayStr = () => new Date().toISOString().slice(0,10);
const rnd = a => a[Math.floor(Math.random()*a.length)];
const shuffle = a => { a=[...a]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const esc = s => String(s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s).trim().toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").replace(/,/g,".");

function toast(msg){
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._tm); t._tm = setTimeout(()=>t.classList.remove("show"), 2600);
}
function levelOf(xp){ return Math.floor(xp/100)+1; }
function levelTitle(lvl){
  let title = LEVEL_TITLES[0][1];
  for(const [l,t] of LEVEL_TITLES) if(lvl >= l) title = t;
  return title;
}
function skinEmoji(){ return (SHOP_SKINS.find(s=>s.id===S.skin)||SHOP_SKINS[0]).emoji; }

/* =========================================================
   ЗВУКИ (WebAudio, без файлов)
   Уровни: off (тишина) · normal (главные) · full (все)
   Темы: sea (морская) · classic (классическая)
========================================================= */
let AC = null;
function _ctx(){ AC = AC || new (window.AudioContext || window.webkitAudioContext)(); return AC; }
function tone(freq, dur, delay=0, type="sine", vol=0.16){
  try{
    const ac=_ctx(), t0 = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }catch(e){/* звук недоступен */}
}
function sweep(f1, f2, dur, delay=0, type="sine", vol=0.14){
  try{
    const ac=_ctx(), t0 = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(f2,20), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }catch(e){}
}

const SFX_CLASSIC = {
  correct(){ tone(523,.12); tone(784,.16,.09); },
  wrong(){ tone(180,.25,0,"sawtooth",.1); },
  click(){ tone(880,.05,0,"triangle",.08); },
  select(){ tone(660,.04,0,"triangle",.06); },
  coin(){ tone(1319,.07,0,"square",.07); tone(1760,.1,.07,"square",.07); },
  level(){ [523,659,784,1047].forEach((f,i)=>tone(f,.14,i*.09)); },
  finish(){ [392,523,659,784,1047].forEach((f,i)=>tone(f,.18,i*.1)); },
  life(){ tone(300,.18,0,"sawtooth",.1); tone(220,.25,.12,"sawtooth",.1); },
  tick(){ tone(1000,.04,0,"square",.05); },
  nav(){ tone(740,.05,0,"triangle",.06); }
};
const SFX_SEA = {
  correct(){ sweep(350,900,.13); sweep(520,1250,.13,.09); },      // пузырьки вверх
  wrong(){ sweep(240,70,.32,0,"sine",.13); },                      // буль вниз
  click(){ sweep(600,950,.05,0,"sine",.07); },                     // капля
  select(){ sweep(500,780,.04,0,"sine",.05); },
  coin(){ sweep(1000,1900,.09,0,"sine",.09); sweep(1300,2200,.08,.08,"sine",.07); },
  level(){ sweep(150,430,.5,0,"sine",.13); sweep(430,260,.5,.5,"sine",.11); }, // кит
  finish(){ sweep(200,420,.25); sweep(300,650,.25,.18); sweep(450,950,.3,.36); },
  life(){ sweep(420,110,.38,0,"sine",.12); },
  tick(){ tone(950,.035,0,"sine",.05); },
  nav(){ sweep(450,650,.05,0,"sine",.05); }
};
const SFX_EXTRA = new Set(["click","select","tick","nav"]); // играют только в режиме «все звуки»
function sfx(name){
  const lvl = S.soundLevel || "normal";
  if(lvl === "off") return;
  if(lvl === "normal" && SFX_EXTRA.has(name)) return;
  const bank = S.soundTheme === "classic" ? SFX_CLASSIC : SFX_SEA;
  bank[name] && bank[name]();
}

/* ---------- конфетти ---------- */
function confetti(){
  const cv = document.createElement("canvas");
  cv.id="confetti-canvas";
  cv.width = innerWidth; cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d");
  const colors = ["#FFD23F","#2FD3C6","#7FB8E6","#FF6B6B","#3EDC97","#F2F9FE"];
  const parts = Array.from({length:130},()=>({
    x: Math.random()*cv.width, y: -20 - Math.random()*cv.height*0.4,
    vx: (Math.random()-.5)*3, vy: 2+Math.random()*3.5,
    s: 5+Math.random()*7, r: Math.random()*Math.PI, vr:(Math.random()-.5)*.25,
    c: rnd(colors)
  }));
  const t0 = performance.now();
  (function frame(t){
    ctx.clearRect(0,0,cv.width,cv.height);
    parts.forEach(p=>{
      p.x+=p.vx; p.y+=p.vy; p.r+=p.vr;
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.r);
      ctx.fillStyle=p.c; ctx.fillRect(-p.s/2,-p.s/2,p.s,p.s); ctx.restore();
    });
    if(t - t0 < 2200) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}
function xpFloat(n){
  const hud = $("#hud-xp"); if(!hud) return;
  const r = hud.getBoundingClientRect();
  const el = document.createElement("div");
  el.className="xp-float"; el.textContent="+"+n+" XP";
  el.style.left=(r.left-10)+"px"; el.style.top=(r.bottom+6)+"px";
  document.body.appendChild(el);
  setTimeout(()=>el.remove(),1200);
}

/* ---------- серия дней ---------- */
function touchStreak(){
  const today = todayStr();
  if(S.streak.last === today) return;
  const yest = new Date(Date.now()-864e5).toISOString().slice(0,10);
  S.streak.count = (S.streak.last === yest) ? S.streak.count+1 : 1;
  S.streak.last = today; save();
}
function checkStreakBroken(){
  const yest = new Date(Date.now()-864e5).toISOString().slice(0,10);
  if(S.streak.last && S.streak.last !== todayStr() && S.streak.last !== yest){
    S.streak.count = 0; save();
  }
}

/* ---------- начисления ---------- */
function addXP(n){
  if(n<=0) return;
  const before = levelOf(S.xp);
  S.xp += n;
  S.week[todayStr()] = (S.week[todayStr()]||0) + n;
  xpFloat(n);
  if(levelOf(S.xp) > before){
    toast(`🎉 Новый уровень ${levelOf(S.xp)} — «${levelTitle(levelOf(S.xp))}»!`);
    sfx("level"); confetti();
  }
  save(); renderHUD();
}
function addCoins(n){ S.coins += n; if(n>0) sfx("coin"); save(); renderHUD(); }

function unlock(id){
  if(S.ach.includes(id)) return;
  S.ach.push(id); save();
  const a = ACHIEVEMENTS.find(x=>x.id===id);
  if(a){ toast(`${a.icon} Достижение: «${a.title}»!`); sfx("level"); }
}
function checkAchievements(){
  if(S.lessons >= 1) unlock("first");
  if(S.correct >= 50) unlock("q50");
  if(S.correct >= 100) unlock("q100");
  if(S.streak.count >= 7) unlock("streak7");
  if(S.xp >= 1000) unlock("xp1000");
  if(S.coins >= 500) unlock("rich");
  if(S.perfectDone) unlock("perfect");
  if(S.fixed >= 20) unlock("fixer");
  if(Object.values(S.sections).some(x=>x.done)) unlock("section");
  if(S.exams.length) unlock("exam");
  if(S.entries.some(e=>e.pass)) unlock("entry");
  if(S.entries.some(e=>e.score>=90)) unlock("entry90");
  if(Object.values(S.marathonBest).some(v=>v>=15)) unlock("marathon15");
}

/* ---------- HUD и навигация ---------- */
function renderHUD(){
  $("#hud").hidden = !S.user;
  $("#hud-xp").textContent = S.xp;
  $("#hud-coins").textContent = S.coins;
  $("#hud-streak").textContent = S.streak.count;
  $("#hud-skin").textContent = skinEmoji();
  const icons = { off:"🔇", normal:"🔉", full:"🔊" };
  $("#hud-sound").textContent = icons[S.soundLevel] || "🔉";
  $("#hud-sound").title = "Звук: " + ({off:"выкл",normal:"обычный",full:"все звуки"}[S.soundLevel]||"обычный");
}
$("#hud-sound").onclick = ()=>{
  S.soundLevel = S.soundLevel==="off" ? "normal" : S.soundLevel==="normal" ? "full" : "off";
  save(); renderHUD();
  if(S.soundLevel!=="off") sfx("correct");
  toast("Звук: " + ({off:"выключен 🔇",normal:"обычный 🔉",full:"все звуки 🔊"}[S.soundLevel]));
};

const VIEWS = ["auth","dash","map","theory","lesson","result","stats","ach","shop","rating","train","marathon","entry","cheats","settings","treasure"];
function show(view){
  VIEWS.forEach(v => { const el=$("#view-"+v); if(el) el.classList.remove("active"); });
  $("#view-"+view).classList.add("active");
  window.scrollTo({top:0});
  document.querySelectorAll(".app-nav button").forEach(b=>b.classList.toggle("on", b.dataset.nav===view));
}
const NAVFN = {
  dash: ()=>goDash(), stats: ()=>goStats(), ach: ()=>goAch(), shop: ()=>goShop(),
  rating: ()=>goRating(), train: ()=>goTrain(), marathon: ()=>goMarathon(),
  entry: ()=>goEntry(), cheats: ()=>goCheats(), settings: ()=>goSettings(),
  treasure: ()=>goTreasure()
};
document.addEventListener("click", e=>{
  const nav = e.target.closest("[data-nav]");
  if(!nav) return;
  sfx("click");
  NAVFN[nav.dataset.nav]?.();
});

/* ---------- регистрация ---------- */
const AVATARS = ["🦈","🐬","🐋","🐙","🦀","🐢","🐠","🧜"];
let pickedAva = "🦈";
function renderAuth(){
  const box = $("#ava-pick"); box.innerHTML = "";
  AVATARS.forEach(a=>{
    const b = document.createElement("button");
    b.textContent = a; b.type="button";
    b.classList.toggle("sel", a===pickedAva);
    b.onclick = ()=>{ pickedAva=a; renderAuth(); sfx("click"); };
    box.appendChild(b);
  });
}
$("#btn-register").onclick = ()=>{
  const name = $("#reg-name").value.trim();
  if(!name){ toast("🦈 Как тебя зовут? Введи имя!"); return; }
  S.user = { name, avatar: pickedAva };
  touchStreak(); save();
  toast(`Добро пожаловать в океан, ${name}!`);
  sfx("finish");
  goDash();
};

/* ---------- обратный отсчёт до вступительных ---------- */
const EXAM_DATE = new Date("2026-07-21T09:00:00");
function renderCountdown(){
  const el = $("#countdown");
  const days = Math.ceil((EXAM_DATE - Date.now()) / 864e5);
  if(days > 1){
    const secsLeft = SUBJECTS.reduce((n,s)=>n+s.sections.filter(sec=>!S.sections[sec.id]?.done).length,0);
    const perDay = Math.ceil(secsLeft/Math.max(days-1,1));
    el.innerHTML = `<span class="cd-num">🗓 ${days} дн.</span>
      <div>до вступительных испытаний (21 июля)<br>
      <span class="cd-sub">Осталось разделов: ${secsLeft}. План хищника: ${perDay} раздел(а) в день + вечером марафон или демо-экзамен 💪</span></div>`;
  } else if (days >= 0){
    el.innerHTML = `<span class="cd-num">🔥 Экзамен ${days===0?"СЕГОДНЯ":"завтра"}!</span>
      <div><span class="cd-sub">Выспись, позавтракай и просмотри 📜 Шпаргалки. Телефон на экзамен брать нельзя. Ты — хищник, у тебя всё получится! 🦈</span></div>`;
  } else el.innerHTML = `<span class="cd-num">🦈</span><div><span class="cd-sub">Вступительные позади — но океан знаний безграничен!</span></div>`;
}

/* ---------- личный кабинет ---------- */
function goDash(){
  checkStreakBroken(); renderHUD(); renderCountdown();
  const lvl = levelOf(S.xp);
  $("#dash-ava").textContent = S.user.avatar;
  $("#dash-name").textContent = S.user.name;
  $("#dash-lvltitle").textContent = `Уровень ${lvl} · ${levelTitle(lvl)}`;
  $("#dash-xpbar").style.width = (S.xp % 100) + "%";
  $("#dash-xpnote").textContent = `${S.xp % 100} / 100 XP до уровня ${lvl+1}`;
  $("#st-streak").textContent = S.streak.count;
  $("#st-correct").textContent = S.correct;
  $("#st-acc").textContent = S.answered ? Math.round(S.correct/S.answered*100)+"%" : "0%";
  $("#st-lessons").textContent = S.lessons;
  $("#st-last").textContent = S.lastLesson || "—";
  $("#mascot-skin").textContent = skinEmoji();
  const missed = S.streak.last && S.streak.last !== todayStr();
  $("#mascot-say").textContent = missed ? rnd(MASCOT.missed) : rnd(MASCOT.greet);

  const row = $("#subject-row"); row.innerHTML = "";
  SUBJECTS.forEach(sub=>{
    const done = sub.sections.filter(sec=>S.sections[sec.id]?.done).length;
    const pct = Math.round(done / sub.sections.length * 100);
    const card = document.createElement("div");
    card.className = "subj-card";
    card.innerHTML = `<div class="ico">${sub.icon}</div><h3>${esc(sub.title)}</h3><p>${esc(sub.desc)}</p>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="pr-note">${done} / ${sub.sections.length} разделов · ${pct}%</div>`;
    card.onclick = ()=>{ sfx("click"); goMap(sub.id); };
    row.appendChild(card);
  });
  show("dash");
}
$("#btn-continue").onclick = ()=>{
  for(const sub of SUBJECTS){
    const sec = sub.sections.find(s=>!S.sections[s.id]?.done);
    if(sec){ goMap(sub.id); return; }
  }
  goMap(SUBJECTS[0].id);
};

/* ---------- карта разделов ---------- */
let curSubj = null;
const DEPTHS = ["мелководье","10 м","50 м","100 м","300 м","700 м","1000 м","бездна"];
const MAPFISH = ["🐟","🐠","🪼","🐡","🦐","🫧"];
function goMap(subjId){
  curSubj = SUBJECTS.find(s=>s.id===subjId);
  $("#map-title").textContent = `${curSubj.icon} ${curSubj.title}`;
  document.querySelector(".mascot-skin2").textContent = skinEmoji();
  const map = $("#depth-map"); map.innerHTML = "";

  let prevDone = true;
  curSubj.sections.forEach((sec,i)=>{
    const st = S.sections[sec.id];
    const open = prevDone;
    const cls = st?.done ? "done" : (open ? "open" : "locked");
    const node = document.createElement("div");
    node.className = "node " + cls;
    node.innerHTML = `
      <span class="depth-lbl">${DEPTHS[Math.min(i,DEPTHS.length-1)]}</span>
      <div class="knob">${st?.done ? "✅" : (open ? sec.emoji : "🔒")}</div>
      <div class="body" role="button" tabindex="${open?0:-1}">
        <div class="t">${esc(sec.title)}</div>
        <div class="d">${st?.done ? `Пройдено · лучший результат ${st.best}%` : (open ? "Нажми, чтобы нырнуть" : "Открой предыдущий раздел")}</div>
      </div>`;
    if(open){
      const act = ()=>{ sfx("click"); goTheory(sec); };
      node.querySelector(".body").onclick = act;
      node.querySelector(".body").onkeydown = e=>{ if(e.key==="Enter"||e.key===" ") act(); };
    }
    map.appendChild(node);
    prevDone = !!st?.done;
  });

  const allDone = curSubj.sections.every(sec=>S.sections[sec.id]?.done);
  const exam = document.createElement("div");
  exam.className = "node " + (allDone ? "open" : "locked");
  exam.innerHTML = `
    <span class="depth-lbl">дно океана</span>
    <div class="knob">${allDone ? "🎓" : "🔒"}</div>
    <div class="body" role="button" tabindex="${allDone?0:-1}">
      <div class="t">Итоговый экзамен по предмету</div>
      <div class="d">${allDone ? "20 случайных заданий · 15 минут" : "Открывается после всех разделов"}</div>
    </div>`;
  if(allDone) exam.querySelector(".body").onclick = ()=>startSession({mode:"exam"});
  map.appendChild(exam);

  // декоративные рыбки
  for(let i=0;i<4;i++){
    const f=document.createElement("span");
    f.className="fish"; f.textContent=rnd(MAPFISH);
    f.style.right=(Math.random()*12)+"%";
    f.style.top=(12+Math.random()*76)+"%";
    f.style.animationDelay=(Math.random()*5)+"s";
    map.appendChild(f);
  }
  show("map");
}
$("#map-back").onclick = goDash;

/* ---------- теория ---------- */
let curSec = null;
function goTheory(sec){
  curSec = sec;
  $("#th-emoji").textContent = sec.emoji;
  $("#th-title").textContent = sec.title;
  $("#th-text").textContent = sec.theory;
  show("theory");
}
$("#th-back").onclick = ()=>goMap(curSubj.id);
$("#th-start").onclick = ()=>startSession({mode:"lesson", sec:curSec});

/* =========================================================
   ВАРИАТИВНОСТЬ: один вопрос — разные типы
========================================================= */
function morph(q){
  if(Math.random() > 0.35) return q;
  // single → верно/неверно
  if(q.type==="single" && Math.random()<0.6){
    const truth = Math.random()<0.5;
    let idx = q.correct;
    if(!truth){
      const wrong = q.options.map((_,i)=>i).filter(i=>i!==q.correct);
      idx = rnd(wrong);
    }
    return {...q, type:"tf", q:`${q.q} — верный ответ: «${q.options[idx]}»?`, correct: truth, options:undefined};
  }
  // single → ввести ответ (если вариант короткий и простой)
  if(q.type==="single"){
    const ans = String(q.options[q.correct]);
    if(/^[\wа-яё/,.\-²³⁴°]{1,8}$/i.test(ans) && !ans.includes(" ")){
      return {...q, type:"input", q:`${q.q} (введи ответ сам!)`, answer: ans, options:undefined};
    }
  }
  // multi → верно/неверно про один вариант
  if(q.type==="multi"){
    const truth = Math.random()<0.5;
    const rightSet = new Set(q.correct);
    const pool = q.options.map((_,i)=>i).filter(i=> truth ? rightSet.has(i) : !rightSet.has(i));
    if(pool.length){
      const idx = rnd(pool);
      return {...q, type:"tf", q:`${q.q.replace(/^Отметьте|^Какие/i,"Вопрос:")} Подходит ли вариант «${q.options[idx]}»?`, correct: truth, options:undefined};
    }
  }
  return q;
}

/* =========================================================
   УНИВЕРСАЛЬНЫЙ ДВИЖОК СЕССИИ
   mode: lesson | exam | train | marathon | entry
========================================================= */
const XP_BY_DIFF = {1:5, 2:10, 3:20};
let L = null;

function allSubjectQuestions(sub){ return sub.sections.flatMap(s=>s.questions); }

function startSession(opt){
  touchStreak(); sfx("click");
  const mode = opt.mode;
  L = {
    mode, sec: opt.sec||null, pro: !!opt.pro,
    queue: [], reviewQueue: [], inReview: false, idx: 0,
    xp: 0, coins: 0, firstTry: 0, total: 0, mistakes: 0,
    mistakesBySec: {}, streakRun: 0,
    startTime: Date.now(), timerId: null, qTimerId: null, timeLeft: 0,
    lives: 3, score: 0, pool: [], entryLog: [], entryCfg: null
  };

  if(mode==="lesson"){
    const errW = S.errors[opt.sec.id]||0;
    const count = Math.min(opt.sec.questions.length, 7 + Math.min(3, Math.floor(errW/3)));
    L.queue = interleave(shuffle(opt.sec.questions).slice(0,count).map(morph));
  }
  if(mode==="exam"){
    L.queue = shuffle(allSubjectQuestions(curSubj)).slice(0,20);
    L.timeLeft = 15*60; startTimer();
  }
  if(mode==="train"){
    let pool = opt.pool;
    if(L.pro) pool = pool.filter(q=>q.diff>=2);
    if(!pool.length){ toast("В выбранных разделах нет подходящих заданий"); return; }
    L.queue = interleave(shuffle(pool).slice(0, opt.count).map(morph));
  }
  if(mode==="errors"){
    L.mode = "train"; L.isErrors = true;
    L.queue = interleave(shuffle(opt.pool).map(morph));
  }
  if(mode==="marathon"){
    L.pool = shuffle(allSubjectQuestions(curSubj));
  }
  if(mode==="entry"){
    L.entryCfg = ENTRY_CONFIG[curSubj.id];
    // задания по возрастанию сложности — как растут баллы в критериях
    const sorted = shuffle(allSubjectQuestions(curSubj)).sort((a,b)=>a.diff-b.diff);
    // берём равномерно: сначала лёгкие, в конец сложные
    const easy = sorted.filter(q=>q.diff===1), mid = sorted.filter(q=>q.diff===2), hard = sorted.filter(q=>q.diff===3);
    const n = L.entryCfg.tasks;
    const nE = Math.round(n*0.35), nH = Math.max(2, Math.round(n*0.25)), nM = n-nE-nH;
    L.queue = [...shuffle(easy).slice(0,nE), ...shuffle(mid).slice(0,nM), ...shuffle(hard).slice(0,nH)];
    while(L.queue.length < n) L.queue.push(rnd(sorted)); // страховка
    L.queue = L.queue.slice(0,n);
    L.timeLeft = L.entryCfg.minutes*60; startTimer();
  }

  $("#exam-timer").hidden = !(mode==="exam"||mode==="entry"||L.pro);
  $("#exam-timer").classList.remove("hurry");
  updateHeaderInfo();
  show("lesson");
  renderQuestion();
}

function interleave(qs){
  for(let i=1;i<qs.length;i++){
    if(qs[i].type===qs[i-1].type){
      const j = qs.findIndex((q,k)=>k>i && q.type!==qs[i-1].type);
      if(j>0) [qs[i],qs[j]]=[qs[j],qs[i]];
    }
  }
  return qs;
}

function startTimer(){
  tickTimer();
  L.timerId = setInterval(tickTimer, 1000);
}
function tickTimer(){
  L.timeLeft--;
  const m = String(Math.max(0,Math.floor(L.timeLeft/60))).padStart(2,"0");
  const s = String(Math.max(0,L.timeLeft%60)).padStart(2,"0");
  $("#exam-timer").textContent = `⏱ ${m}:${s}`;
  if(L.timeLeft<=60) $("#exam-timer").classList.add("hurry");
  if(L.timeLeft<=10 && L.timeLeft>0) sfx("tick");
  if(L.timeLeft<=0){
    clearInterval(L.timerId);
    toast("⏱ Время вышло!");
    finishSession();
  }
}
/* профи: таймер на вопрос */
function startQTimer(){
  stopQTimer();
  L.qTime = 30;
  $("#exam-timer").hidden = false;
  $("#exam-timer").textContent = "⏱ 0:30";
  $("#exam-timer").classList.remove("hurry");
  L.qTimerId = setInterval(()=>{
    L.qTime--;
    $("#exam-timer").textContent = `⏱ 0:${String(Math.max(0,L.qTime)).padStart(2,"0")}`;
    if(L.qTime<=5){ $("#exam-timer").classList.add("hurry"); sfx("tick"); }
    if(L.qTime<=0){
      stopQTimer();
      settle(currentQ(), {ok:false, partial:0, user:"— (время вышло)", mark:()=>{}, timeout:true});
    }
  },1000);
}
function stopQTimer(){ if(L.qTimerId){ clearInterval(L.qTimerId); L.qTimerId=null; } }

$("#lesson-quit").onclick = ()=>{
  if(confirm("Выйти? Прогресс этой сессии не сохранится.")){
    if(L?.timerId) clearInterval(L.timerId);
    stopQTimer();
    if(L?.mode==="lesson"||L?.mode==="exam") goMap(curSubj.id);
    else if(L?.mode==="marathon") goMarathon();
    else if(L?.mode==="entry") goEntry();
    else goTrain();
  }
};

function currentQ(){
  if(L.mode==="marathon"){
    if(L.idx >= L.pool.length){ L.pool = shuffle(L.pool); L.idx = 0; }
    return L._mq || (L._mq = morph(L.pool[L.idx]));
  }
  return L.inReview ? L.reviewQueue[L.idx] : L.queue[L.idx];
}
function updateBar(){
  if(L.mode==="marathon"){ $("#lesson-bar").style.width="100%"; return; }
  const total = L.queue.length + (L.inReview ? L.reviewQueue.length : 0);
  const done = (L.inReview ? L.queue.length + L.idx : L.idx);
  $("#lesson-bar").style.width = Math.round(done/Math.max(total,1)*100) + "%";
}
function updateHeaderInfo(){
  if(L.mode==="marathon"){
    $("#lesson-xp").innerHTML = `🏃 ${L.score} · ` +
      "❤️".repeat(L.lives) + `<span class="life-lost">${"❤️".repeat(3-L.lives)}</span>`;
  } else if(L.mode==="entry"){
    $("#lesson-xp").textContent = `${Math.min(L.idx+1, L.entryCfg.tasks)} / ${L.entryCfg.tasks}`;
  } else {
    $("#lesson-xp").textContent = `+${L.xp} XP`;
  }
}

/* ---- отрисовка задания ---- */
const TYPE_LABEL = {
  single:"Один правильный ответ", multi:"Несколько правильных ответов",
  gap:"Заполните пропуск", input:"Введите ответ", tf:"Верно или неверно?",
  match:"Соедините пары", order:"Расставьте по порядку"
};

function renderQuestion(){
  updateBar(); updateHeaderInfo();
  const q = currentQ();
  if(!q){
    if(!L.inReview && L.reviewQueue.length){
      L.inReview = true; L.idx = 0;
      interstitial(); return;
    }
    if(L.inReview && L.reviewQueue.some(x=>!x._fixed)){
      L.reviewQueue = L.reviewQueue.filter(x=>!x._fixed);
      L.idx = 0; renderQuestion(); return;
    }
    finishSession(); return;
  }

  const card = $("#q-card");
  card.innerHTML = "";
  let meta;
  if(L.mode==="entry"){
    meta = `Задание ${L.idx+1} из ${L.entryCfg.tasks} · ${L.entryCfg.points[L.idx]} баллов`;
  } else {
    meta = `${TYPE_LABEL[q.type]} · ${q.diff===1?"просто +5 XP":q.diff===2?"средне +10 XP":"сложно +20 XP"}${L.pro?" · ПРОФИ ×1.5":""}`;
  }
  const badge = L.inReview ? `<span class="q-review-badge">🔁 Работа над ошибками</span><br>` : "";
  card.insertAdjacentHTML("beforeend",
    `${badge}<div class="q-type">${meta}</div><div class="q-text">${esc(q.q)}</div>` +
    (q.visual ? `<div class="q-visual">${q.visual}</div>` : ""));

  const R = { get:null };
  if(q.type==="single" || q.type==="tf") renderSingle(card,q,R);
  else if(q.type==="multi") renderMulti(card,q,R);
  else if(q.type==="gap" || q.type==="input") renderInput(card,q,R);
  else if(q.type==="match"){ renderMatch(card,q); if(L.pro) startQTimer(); return; }
  else if(q.type==="order") renderOrder(card,q,R);

  const act = document.createElement("div");
  act.className="q-actions";
  act.innerHTML = `<button class="btn gold" id="q-check">Ответить</button>`;
  card.appendChild(act);
  $("#q-check").onclick = ()=>{
    const res = R.get();
    if(res===null){ toast("Сначала выбери ответ 🦈"); return; }
    settle(q, res);
  };
  if(L.pro) startQTimer();
}

function renderSingle(card,q,R){
  const opts = document.createElement("div"); opts.className="opts";
  const options = q.type==="tf" ? ["Верно","Неверно"] : q.options;
  let sel = -1;
  options.forEach((o,i)=>{
    const b = document.createElement("button");
    b.className="opt"; b.textContent=o;
    b.onclick=()=>{ sel=i; sfx("select"); opts.querySelectorAll(".opt").forEach((x,k)=>x.classList.toggle("sel",k===i)); };
    opts.appendChild(b);
  });
  card.appendChild(opts);
  R.get = ()=>{
    if(sel<0) return null;
    if(q.type==="tf"){
      const ans = sel===0;
      return { ok: ans===q.correct, partial:0, user: options[sel], mark:()=>markOpts(opts,[q.correct?0:1],[sel]) };
    }
    return { ok: sel===q.correct, partial:0, user: options[sel], mark:()=>markOpts(opts,[q.correct],[sel]) };
  };
}
function renderMulti(card,q,R){
  const opts = document.createElement("div"); opts.className="opts";
  const sel = new Set();
  q.options.forEach((o,i)=>{
    const b=document.createElement("button");
    b.className="opt"; b.textContent="☐ "+o;
    b.onclick=()=>{
      sfx("select");
      sel.has(i)?sel.delete(i):sel.add(i);
      b.classList.toggle("sel", sel.has(i));
      b.textContent=(sel.has(i)?"☑ ":"☐ ")+o;
    };
    opts.appendChild(b);
  });
  card.appendChild(opts);
  R.get = ()=>{
    if(!sel.size) return null;
    const right = new Set(q.correct);
    const hit = [...sel].filter(i=>right.has(i)).length;
    const wrongPicked = [...sel].filter(i=>!right.has(i)).length;
    const ok = hit===right.size && wrongPicked===0;
    const partial = ok?0:Math.max(0, Math.round((hit - wrongPicked)/right.size*100));
    const user = [...sel].sort((a,b)=>a-b).map(i=>q.options[i]).join(", ");
    return { ok, partial, user, mark:()=>markOpts(opts,[...right],[...sel]) };
  };
}
function markOpts(opts, rightIdx, pickedIdx){
  opts.querySelectorAll(".opt").forEach((b,i)=>{
    b.disabled=true;
    if(rightIdx.includes(i)) b.classList.add("right");
    else if(pickedIdx.includes(i)) b.classList.add("wrong");
  });
}
function renderInput(card,q,R){
  const inp = document.createElement("input");
  inp.className="gap-input"; inp.placeholder="Твой ответ…";
  inp.autocomplete="off"; inp.spellcheck=false;
  card.appendChild(inp);
  setTimeout(()=>inp.focus(),50);
  inp.addEventListener("keydown",e=>{ if(e.key==="Enter") $("#q-check")?.click(); });
  R.get = ()=>{
    if(!inp.value.trim()) return null;
    const ok = norm(inp.value)===norm(q.answer);
    return { ok, partial:0, user: inp.value.trim(), mark:()=>{
      inp.disabled=true;
      inp.style.borderColor = ok?"var(--ok)":"var(--coral)";
      if(!ok && L.mode!=="entry") inp.value += `  →  правильно: ${q.answer}`;
    }};
  };
}
function renderMatch(card,q){
  const hint=document.createElement("div");
  hint.className="order-hint"; hint.textContent="Нажми элемент слева, затем его пару справа.";
  card.appendChild(hint);
  const grid=document.createElement("div"); grid.className="match-grid";
  const left = q.pairs.map(p=>p[0]);
  const right = shuffle(q.pairs.map(p=>p[1]));
  let selL=null, done=0, miss=0;
  const Lb=[], Rb=[];
  left.forEach(txt=>{
    const b=document.createElement("button"); b.className="opt"; b.textContent=txt;
    b.onclick=()=>{ selL=txt; sfx("select"); Lb.forEach(x=>x.classList.toggle("sel",x===b)); };
    Lb.push(b);
  });
  right.forEach(txt=>{
    const b=document.createElement("button"); b.className="opt"; b.textContent=txt;
    b.onclick=()=>{
      if(!selL){ toast("Сначала выбери элемент слева"); return; }
      const pair=q.pairs.find(p=>p[0]===selL);
      if(pair[1]===txt){
        b.classList.add("paired","right");
        const lb=Lb.find(x=>x.textContent===selL);
        lb.classList.add("paired","right"); lb.classList.remove("sel");
        selL=null; done++;
        if(done===q.pairs.length){
          const ok = miss===0;
          const partial = ok?0:Math.max(0,Math.round((q.pairs.length-miss)/q.pairs.length*100));
          const user = ok ? "все пары собраны без промахов" : `пары собраны, промахов: ${miss}`;
          settle(q,{ok,partial,user,mark:()=>{}});
        }
      }else{
        miss++;
        b.classList.add("wrong");
        setTimeout(()=>b.classList.remove("wrong"),500);
      }
    };
    Rb.push(b);
  });
  for(let i=0;i<q.pairs.length;i++){ grid.appendChild(Lb[i]); grid.appendChild(Rb[i]); }
  card.appendChild(grid);
}
function renderOrder(card,q,R){
  const hint=document.createElement("div");
  hint.className="order-hint"; hint.textContent="Нажимай элементы в правильном порядке — от первого к последнему.";
  card.appendChild(hint);
  const list=document.createElement("div"); list.className="order-list";
  const items = shuffle(q.items);
  const picked=[];
  items.forEach(txt=>{
    const b=document.createElement("button"); b.className="opt";
    b.innerHTML=`<span class="n"></span>${esc(txt)}`;
    b.onclick=()=>{
      sfx("select");
      if(picked.includes(txt)){
        picked.splice(picked.indexOf(txt),1);
        b.classList.remove("sel");
      }else{
        picked.push(txt); b.classList.add("sel");
      }
      list.querySelectorAll(".opt").forEach(x=>{
        const t=x.textContent.replace(/^\d+\.\s*/,"");
        const n=picked.indexOf(t);
        x.querySelector(".n").textContent = n>=0 ? (n+1)+". " : "";
      });
    };
    list.appendChild(b);
  });
  card.appendChild(list);
  R.get=()=>{
    if(picked.length!==q.items.length) return null;
    const ok = picked.every((t,i)=>t===q.items[i]);
    return { ok, partial:0, user: picked.join(" → "), mark:()=>{
      list.querySelectorAll(".opt").forEach(x=>{
        x.disabled=true;
        const t=x.textContent.replace(/^\d+\.\s*/,"");
        x.classList.add(picked.indexOf(t)===q.items.indexOf(t)?"right":"wrong");
      });
    }};
  };
}

/* ---- правильный ответ текстом (для протокола) ---- */
function rightText(q){
  switch(q.type){
    case "single": return q.options[q.correct];
    case "tf":     return q.correct ? "Верно" : "Неверно";
    case "multi":  return q.correct.map(i=>q.options[i]).join(", ");
    case "gap": case "input": return String(q.answer);
    case "match":  return q.pairs.map(p=>p[0]+" → "+p[1]).join(";  ");
    case "order":  return q.items.join(" → ");
  }
  return "";
}

/* ---- банк «мои ошибки» ---- */
function bankAdd(uid){ if(uid && !S.wrongBank.includes(uid)){ S.wrongBank.push(uid); save(); } }
function bankRemove(uid){
  const i = S.wrongBank.indexOf(uid);
  if(i>=0){ S.wrongBank.splice(i,1); S.fixed++; save(); }
}

/* ---- обработка ответа ---- */
function settle(q, res){
  stopQTimer();
  res.mark && res.mark();
  document.querySelectorAll("#q-card .q-actions").forEach(x=>x.remove());
  L.total++;

  /* === ДЕМО-ВСТУПИТЕЛЬНЫЙ: без обратной связи, копим протокол === */
  if(L.mode==="entry"){
    L.entryLog.push({ q, ok: !!res.ok, pts: L.entryCfg.points[L.idx], user: res.user || "—" });
    S.answered++; if(res.ok) S.correct++; else bankAdd(q._uid);
    save();
    L.idx++;
    if(L.idx >= L.entryCfg.tasks){ clearInterval(L.timerId); finishSession(); }
    else renderQuestion();
    return;
  }

  S.answered++;
  const card = $("#q-card");
  const fb = document.createElement("div");
  let cls, title, xpGain = 0;

  if(res.ok){
    S.correct++;
    bankRemove(q._uid);
    L.streakRun++;
    sfx("correct");
    xpGain = XP_BY_DIFF[q.diff] || 5;
    if(L.pro) xpGain = Math.round(xpGain*1.5);
    if(L.inReview) xpGain = Math.ceil(xpGain/2);
    else L.firstTry++;
    L.xp += xpGain; addXP(xpGain);
    cls="good";
    title = (L.streakRun>=3 ? "🔥 " + rnd(MASCOT.streakMsg) : "🦈 " + rnd(MASCOT.correct));
    if(L.inReview) q._fixed = true;
    if(L.mode==="marathon"){ L.score++; }
  } else {
    L.streakRun = 0;
    L.mistakes++;
    bankAdd(q._uid);
    if(q._sec){
      S.errors[q._sec] = (S.errors[q._sec]||0)+1;
      L.mistakesBySec[q._sec] = (L.mistakesBySec[q._sec]||0)+1;
    }
    if(L.mode==="marathon"){
      L.lives--; sfx("life");
    } else {
      sfx("wrong");
      if(!L.inReview && L.mode!=="exam") L.reviewQueue.push({...q});
    }
    if(res.partial>0){
      cls="part";
      title=`⚡ Частично верно — ${res.partial}%`;
      const px = Math.round((XP_BY_DIFF[q.diff]||5) * res.partial/100 / 2);
      if(px>0){ L.xp+=px; addXP(px); xpGain=px; }
    }else{
      cls="bad";
      title = res.timeout ? "⏱ Время на вопрос вышло!" : "🌊 " + rnd(MASCOT.wrong);
    }
  }
  save();
  updateHeaderInfo();

  fb.className = "feedback show " + cls;
  fb.innerHTML = `<div class="fb-title">${title}</div>
    <div class="fb-exp">${esc(q.explain)}</div>
    ${xpGain?`<div class="fb-xp">+${xpGain} XP</div>`:""}
    ${(!res.ok && L.mode!=="exam" && L.mode!=="marathon" && !L.inReview)?`<div class="fb-xp" style="color:var(--coral)">Задание вернётся в конце 🔁</div>`:""}
    ${(L.mode==="marathon" && !res.ok)?`<div class="fb-xp" style="color:var(--coral)">−1 жизнь! Осталось: ${"❤️".repeat(L.lives)||"—"}</div>`:""}`;
  card.appendChild(fb);

  if(L.mode==="marathon" && L.lives<=0){
    const act = document.createElement("div");
    act.className="q-actions";
    act.innerHTML=`<button class="btn gold" id="q-next">Итоги марафона 🏁</button>`;
    card.appendChild(act);
    $("#q-next").onclick = finishSession;
    $("#q-next").focus();
    return;
  }

  const act = document.createElement("div");
  act.className="q-actions";
  act.innerHTML=`<button class="btn" id="q-next">Дальше →</button>`;
  card.appendChild(act);
  $("#q-next").onclick = ()=>{
    L.idx++; L._mq = null;
    renderQuestion();
  };
  $("#q-next").focus();
}

function interstitial(){
  const card=$("#q-card");
  card.innerHTML=`
    <div style="text-align:center;padding:20px 0">
      <div style="font-size:3.4rem;transform:scaleX(-1);display:inline-block">${skinEmoji()}</div>
      <h2 style="margin:14px 0 8px">Отличная работа!</h2>
      <p style="color:var(--mist)">Теперь повторим ошибки — их ${L.reviewQueue.length}. Сессия завершится, когда исправишь все.</p>
      <div class="q-actions" style="justify-content:center;margin-top:22px">
        <button class="btn gold" id="q-review-go">Исправить ошибки 🔁</button>
      </div>
    </div>`;
  $("#q-review-go").onclick=renderQuestion;
}

/* ---- завершение сессии ---- */
function finishSession(){
  if(L.timerId) clearInterval(L.timerId);
  stopQTimer();
  sfx("finish");
  $("#entry-review").innerHTML = "";
  S.lessons++;
  S.lastLesson = new Date().toLocaleDateString("ru-RU");

  /* === ДЕМО-ВСТУПИТЕЛЬНЫЙ === */
  if(L.mode==="entry"){
    const score = L.entryLog.reduce((n,e)=>n+(e.ok?e.pts:0),0);
    const pass = score >= L.entryCfg.pass;
    S.entries.push({ subj: curSubj.title, score, pass, date: S.lastLesson });
    const xp = Math.round(score/2); addXP(xp);
    const coins = pass ? 30 : 10; addCoins(coins);
    save(); checkAchievements();
    if(pass) confetti();

    $("#result-box").innerHTML = `
      <div class="m">${skinEmoji()}</div>
      <h2>${score} / 100 баллов</h2>
      <span class="pass-badge ${pass?"yes":"no"}">${pass ? "✅ Проходной балл набран! (нужно "+L.entryCfg.pass+")" : "❌ Не хватило до проходного ("+L.entryCfg.pass+")"}</span>
      <p style="color:var(--mist)">${esc(curSubj.title)} · формат официальных критериев ЭТИ СГТУ 2026</p>
      <div class="r-grid">
        <div class="r-cell"><div class="v">${L.entryLog.filter(e=>e.ok).length}/${L.entryCfg.tasks}</div><div class="k">верных заданий</div></div>
        <div class="r-cell"><div class="v">+${xp}</div><div class="k">XP</div></div>
        <div class="r-cell"><div class="v">+${coins} 🪙</div><div class="k">монеты</div></div>
      </div>
      <p style="color:var(--mist);font-size:.9rem">${pass ? "Ты готов(а)! Закрепи результат марафоном и шпаргалками." : "Разбери ошибки ниже и потренируй слабые темы в 🎯 Тренировке — время ещё есть!"}</p>
      <div class="q-actions" style="justify-content:center;margin-top:10px">
        <button class="btn ghost" id="res-dash">В кабинет</button>
        <button class="btn gold" id="res-retry">Ещё попытка 🔄</button>
      </div>`;
    // протокол: нажми на задание — увидишь свой ответ, правильный и разбор
    let html = `<h3 style="margin:26px 0 4px;font-size:1.05rem">Протокол экзамена</h3>
      <p style="color:var(--mist);font-size:.85rem;margin-bottom:12px">Нажми на любое задание, чтобы раскрыть подробности: твой ответ, правильный ответ, объяснение и разбор темы в 💎 Сокровище знаний.</p>`;
    L.entryLog.forEach((e,i)=>{
      html += `<div class="er-item ${e.ok?"ok":"bad"}" data-er="${i}">
        <span class="er-pts">${e.ok?"+"+e.pts:"0"} / ${e.pts} б.</span>
        <div class="er-q">№${i+1}. ${esc(e.q.q)} <span class="er-chev">▾</span></div>
        <div class="er-detail">
          ${e.q.visual?`<div class="q-visual">${e.q.visual}</div>`:""}
          <div class="er-row ${e.ok?"good":"bad"}"><b>Твой ответ:</b> ${esc(e.user)} ${e.ok?"✅":"❌"}</div>
          ${e.ok?"":`<div class="er-row good"><b>Правильный ответ:</b> ${esc(rightText(e.q))}</div>`}
          <div class="er-exp">💡 ${esc(e.q.explain)}</div>
          <button class="btn small ghost er-treasure" data-sec="${e.q._sec}">💎 Разобрать тему «${esc(e.q._secTitle)}» в Сокровище знаний</button>
        </div>
      </div>`;
    });
    $("#entry-review").innerHTML = html;
    $("#entry-review").onclick = ev=>{
      const tBtn = ev.target.closest(".er-treasure");
      if(tBtn){ sfx("click"); goTreasure(tBtn.dataset.sec); return; }
      const item = ev.target.closest(".er-item");
      if(item){ item.classList.toggle("open"); sfx("select"); }
    };
    $("#res-dash").onclick=goDash;
    $("#res-retry").onclick=()=>startSession({mode:"entry"});
    show("result");
    return;
  }

  /* === МАРАФОН === */
  if(L.mode==="marathon"){
    const best = S.marathonBest[curSubj.id]||0;
    const isRecord = L.score > best;
    if(isRecord){ S.marathonBest[curSubj.id] = L.score; confetti(); }
    const coins = L.score; addCoins(coins);
    save(); checkAchievements();
    $("#result-box").innerHTML = `
      <div class="m">${skinEmoji()}</div>
      <h2>${isRecord?"🏆 Новый рекорд!":"Марафон окончен"}</h2>
      <p style="color:var(--mist)">${esc(curSubj.title)}</p>
      <div class="r-grid">
        <div class="r-cell"><div class="v">${L.score}</div><div class="k">верных подряд-серий</div></div>
        <div class="r-cell"><div class="v">${Math.max(L.score,best)}</div><div class="k">рекорд</div></div>
        <div class="r-cell"><div class="v">+${coins} 🪙</div><div class="k">монеты</div></div>
      </div>
      <div class="q-actions" style="justify-content:center;margin-top:10px">
        <button class="btn ghost" id="res-dash">В кабинет</button>
        <button class="btn gold" id="res-retry">Ещё забег 🏃</button>
      </div>`;
    $("#res-dash").onclick=goDash;
    $("#res-retry").onclick=()=>startSession({mode:"marathon"});
    show("result");
    return;
  }

  /* === УРОК / ЭКЗАМЕН / ТРЕНИРОВКА === */
  const pct = L.total ? Math.round(L.firstTry / (L.mode==="exam" ? L.total : L.queue.length) * 100) : 0;
  const timeMin = Math.max(1, Math.round((Date.now()-L.startTime)/60000));
  const coins = 10 + Math.round(pct/10) + (pct===100?15:0);
  addCoins(coins);

  if(pct===100 && L.mode==="lesson"){ S.perfectDone = true; addXP(50); confetti(); toast("⭐ Идеальное прохождение: +50 XP!"); }
  if(L.pro) unlock("pro");

  if(L.mode==="exam"){
    S.exams.push({ subj: curSubj.title, pct, date: S.lastLesson });
  } else if(L.mode==="lesson" && L.sec){
    const prev = S.sections[L.sec.id];
    S.sections[L.sec.id] = { done:true, best: Math.max(prev?.best||0, pct) };
    if(pct>=80) S.errors[L.sec.id] = Math.max(0,(S.errors[L.sec.id]||0)-2);
  }
  save(); checkAchievements();

  let recs = "";
  if(L.mode==="exam"){
    const bad = Object.entries(L.mistakesBySec).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([id])=>curSubj.sections.find(s=>s.id===id)?.title).filter(Boolean);
    const grade = pct>=90?"5 (отлично)":pct>=70?"4 (хорошо)":pct>=50?"3 (удовлетворительно)":"2 — нужно ещё готовиться";
    recs = `<p style="margin-top:14px"><b>Оценка: ${grade}</b></p>` +
      (bad.length?`<p style="color:var(--mist);margin-top:8px">Стоит повторить: ${bad.map(esc).join(", ")}</p>`:"");
  }
  const heading = L.isErrors ? "Ошибки разобраны! 🔧" :
    L.mode==="exam" ? "Экзамен завершён!" :
    L.mode==="train" ? (L.pro?"Профи-тренировка пройдена! 😎":"Тренировка завершена!") :
    (pct===100 ? "Идеально! ⭐" : "Урок пройден!");

  $("#result-box").innerHTML = `
    <div class="m">${skinEmoji()}</div>
    <h2>${heading}</h2>
    <p style="color:var(--mist)">${L.mode==="exam"? "Результат по предмету «"+esc(curSubj.title)+"»" : "Все ошибки исправлены — материал закреплён."}</p>
    <div class="r-grid">
      <div class="r-cell"><div class="v">+${L.xp}</div><div class="k">XP</div></div>
      <div class="r-cell"><div class="v">${pct}%</div><div class="k">с первой попытки</div></div>
      <div class="r-cell"><div class="v">+${coins} 🪙</div><div class="k">монеты</div></div>
      <div class="r-cell"><div class="v">${L.total}</div><div class="k">заданий решено</div></div>
      <div class="r-cell"><div class="v">${L.mistakes}</div><div class="k">ошибок разобрано</div></div>
      <div class="r-cell"><div class="v">${timeMin} мин</div><div class="k">время</div></div>
    </div>
    ${recs}
    <div class="q-actions" style="justify-content:center;margin-top:10px">
      <button class="btn ghost" id="res-dash">В кабинет</button>
      <button class="btn gold" id="res-map">${L.mode==="train"?"Ещё тренировка 🎯":(L.mode==="exam"?"К предмету":"Дальше по карте →")}</button>
    </div>`;
  $("#res-dash").onclick=goDash;
  $("#res-map").onclick=()=> L.mode==="train" ? goTrain() : goMap(curSubj.id);
  show("result");
}

/* =========================================================
   СВОБОДНАЯ ТРЕНИРОВКА
========================================================= */
let TR = { subj: SUBJECTS[0].id, secs: new Set(), count: 7, mode: "normal" };
function goTrain(){
  // предметы
  const sr = $("#tr-subjects"); sr.innerHTML="";
  SUBJECTS.forEach(sub=>{
    const b=document.createElement("button");
    b.className="pill"+(TR.subj===sub.id?" on":"");
    b.textContent=`${sub.icon} ${sub.title}`;
    b.onclick=()=>{ TR.subj=sub.id; TR.secs.clear(); sfx("click"); goTrain(); };
    sr.appendChild(b);
  });
  // разделы
  const sub = SUBJECTS.find(s=>s.id===TR.subj);
  const sg = $("#tr-sections"); sg.innerHTML="";
  sub.sections.forEach(sec=>{
    const b=document.createElement("button");
    b.className="check-item"+(TR.secs.has(sec.id)?" on":"");
    b.innerHTML=`${TR.secs.has(sec.id)?"☑":"☐"} ${sec.emoji} ${esc(sec.title)}`;
    b.onclick=()=>{ TR.secs.has(sec.id)?TR.secs.delete(sec.id):TR.secs.add(sec.id); sfx("click"); goTrain(); };
    sg.appendChild(b);
  });
  $("#tr-all").onclick=()=>{
    if(TR.secs.size===sub.sections.length) TR.secs.clear();
    else sub.sections.forEach(s=>TR.secs.add(s.id));
    goTrain();
  };
  // количество и режим
  document.querySelectorAll("#tr-count .pill").forEach(b=>{
    b.classList.toggle("on", +b.dataset.v===TR.count);
    b.onclick=()=>{ TR.count=+b.dataset.v; sfx("click"); goTrain(); };
  });
  document.querySelectorAll("#tr-mode .pill").forEach(b=>{
    b.classList.toggle("on", b.dataset.v===TR.mode);
    b.onclick=()=>{ TR.mode=b.dataset.v; sfx("click"); goTrain(); };
  });
  $("#tr-errcount").textContent = S.wrongBank.length;
  show("train");
}
$("#tr-start").onclick=()=>{
  const sub = SUBJECTS.find(s=>s.id===TR.subj);
  const secs = TR.secs.size ? [...TR.secs] : sub.sections.map(s=>s.id);
  if(!TR.secs.size) toast("Разделы не выбраны — берём все 🌊");
  const pool = sub.sections.filter(s=>secs.includes(s.id)).flatMap(s=>s.questions);
  curSubj = sub;
  startSession({mode:"train", pool, count:TR.count, pro:TR.mode==="pro"});
};
$("#tr-errors").onclick=()=>{
  if(!S.wrongBank.length){ toast("Банк ошибок пуст — так держать! 🦈"); return; }
  const pool = S.wrongBank.map(uid=>QINDEX[uid]).filter(Boolean).slice(0,30);
  curSubj = SUBJECTS.find(s=>s.id===pool[0]._subj) || SUBJECTS[0];
  startSession({mode:"errors", pool});
};

/* =========================================================
   МАРАФОН
========================================================= */
function goMarathon(){
  const row=$("#marathon-row"); row.innerHTML="";
  SUBJECTS.forEach(sub=>{
    const best = S.marathonBest[sub.id]||0;
    const card=document.createElement("div");
    card.className="subj-card";
    card.innerHTML=`<div class="ico">${sub.icon}</div><h3>${esc(sub.title)}</h3>
      <p>Вопросы из всех разделов вперемешку. 3 жизни. Сколько продержишься?</p>
      <div class="rec">🏆 Твой рекорд: ${best}</div>`;
    card.onclick=()=>{ curSubj=sub; startSession({mode:"marathon"}); };
    row.appendChild(card);
  });
  show("marathon");
}

/* =========================================================
   ДЕМО-ВСТУПИТЕЛЬНЫЙ ЭКЗАМЕН
========================================================= */
function goEntry(){
  const row=$("#entry-row"); row.innerHTML="";
  SUBJECTS.forEach(sub=>{
    const cfg = ENTRY_CONFIG[sub.id];
    const bestEntry = S.entries.filter(e=>e.subj===sub.title).sort((a,b)=>b.score-a.score)[0];
    const card=document.createElement("div");
    card.className="subj-card";
    card.innerHTML=`<div class="ico">${sub.icon}</div><h3>${esc(sub.title)}</h3>
      <p>${cfg.note}</p>
      <div class="entry-meta">
        <span class="tag">⏱ ${cfg.minutes} мин</span>
        <span class="tag">📝 ${cfg.tasks} заданий</span>
        <span class="tag">🎯 проходной ${cfg.pass}</span>
        <span class="tag">💯 100-балльная шкала</span>
      </div>
      ${bestEntry?`<div class="rec">Лучшая попытка: ${bestEntry.score}/100 ${bestEntry.pass?"✅":""}</div>`:""}`;
    card.onclick=()=>{
      curSubj=sub;
      if(confirm(`Демо-вступительный: «${sub.title}»\n\n• ${cfg.tasks} заданий, ${cfg.minutes} минут\n• Проходной балл: ${cfg.pass} из 100\n• Обратной связи во время экзамена нет\n• Разбор ошибок — после завершения\n\nНачать?`)){
        startSession({mode:"entry"});
      }
    };
    row.appendChild(card);
  });
  show("entry");
}

/* =========================================================
   ШПАРГАЛКИ
========================================================= */
let CH = { subj: "rus" };
function goCheats(){
  const sr=$("#ch-subjects"); sr.innerHTML="";
  SUBJECTS.forEach(sub=>{
    const b=document.createElement("button");
    b.className="pill"+(CH.subj===sub.id?" on":"");
    b.textContent=`${sub.icon} ${sub.title}`;
    b.onclick=()=>{ CH.subj=sub.id; sfx("click"); goCheats(); };
    sr.appendChild(b);
  });
  const grid=$("#ch-grid"); grid.innerHTML="";
  (CHEATS[CH.subj]||[]).forEach(sheet=>{
    const el=document.createElement("div");
    el.className="cheat";
    el.innerHTML=`<h3>${sheet.emoji} ${esc(sheet.title)}</h3>
      <ul>${sheet.lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul>`;
    grid.appendChild(el);
  });
  show("cheats");
}
function cheatsHTML(subjId){
  const sub = SUBJECTS.find(s=>s.id===subjId);
  const sheets = CHEATS[subjId]||[];
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8">
<title>SharkMind — шпаргалки: ${esc(sub.title)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px;line-height:1.45}
  h1{font-size:18pt;margin:0 0 4px}
  .sub{color:#555;font-size:9pt;margin-bottom:18px}
  .sheet{break-inside:avoid;border:1.5px solid #333;border-radius:8px;padding:12px 14px;margin-bottom:12px}
  .sheet h2{font-size:11pt;margin:0 0 8px;border-bottom:1px solid #999;padding-bottom:4px}
  ul{margin:0;padding-left:16px}
  li{font-size:9pt;margin-bottom:4px}
  .cols{column-count:2;column-gap:14px}
  @media print{ .cols{column-count:2} body{margin:8mm} }
  @page{margin:10mm}
</style></head><body>
<h1>🦈 SharkMind — шпаргалки для подготовки: ${esc(sub.title)}</h1>
<div class="sub">По официальной программе вступительного испытания СГТУ имени Гагарина Ю.А. · Распечатай и учи. На сам экзамен брать нельзя!</div>
<div class="cols">
${sheets.map(sh=>`<div class="sheet"><h2>${sh.emoji} ${esc(sh.title)}</h2><ul>${sh.lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul></div>`).join("")}
</div></body></html>`;
}
$("#ch-print").onclick=()=>{
  const w = window.open("", "_blank");
  if(!w){ toast("Разреши всплывающие окна для печати"); return; }
  w.document.write(cheatsHTML(CH.subj));
  w.document.close();
  setTimeout(()=>w.print(), 400);
};
$("#ch-download").onclick=()=>{
  const blob = new Blob([cheatsHTML(CH.subj)], {type:"text/html;charset=utf-8"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `sharkmind-shpargalki-${CH.subj}.html`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("⬇️ Файл скачан — открой и распечатай (Ctrl+P)");
};

/* =========================================================
   СТАТИСТИКА / ДОСТИЖЕНИЯ / МАГАЗИН / РЕЙТИНГ
========================================================= */
function goStats(){
  const chart=$("#chart-week"); chart.innerHTML="";
  const days=[];
  for(let i=6;i>=0;i--){
    const d=new Date(Date.now()-i*864e5);
    days.push({ key:d.toISOString().slice(0,10), lbl:d.toLocaleDateString("ru-RU",{weekday:"short"}) });
  }
  const max=Math.max(10,...days.map(d=>S.week[d.key]||0));
  days.forEach(d=>{
    const v=S.week[d.key]||0;
    chart.insertAdjacentHTML("beforeend",
      `<div class="col"><div class="bar" style="height:${Math.round(v/max*100)}%" title="${v} XP"></div><div class="day">${d.lbl}</div></div>`);
  });

  const tables=$("#stat-tables");
  let html=`<div class="stat-block"><h3>Освоение предметов</h3>`;
  SUBJECTS.forEach(sub=>{
    const done=sub.sections.filter(s=>S.sections[s.id]?.done).length;
    html+=`<div class="li"><span>${sub.icon} ${esc(sub.title)}</span><b>${Math.round(done/sub.sections.length*100)}%</b></div>`;
  });
  html+=`</div>`;
  const errs=Object.entries(S.errors).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,6);
  html+=`<div class="stat-block"><h3>Ошибки по темам</h3>`;
  html+= errs.length ? errs.map(([id,v])=>{
      let t=id;
      SUBJECTS.forEach(s=>{const f=s.sections.find(x=>x.id===id); if(f) t=f.title;});
      return `<div class="li"><span>${esc(t)}</span><b>${v}</b></div>`;
    }).join("") : `<div class="li"><span>Пока ни одной ошибки — акула гордится 🦈</span></div>`;
  html+=`</div>`;
  html+=`<div class="stat-block"><h3>Общее</h3>
    <div class="li"><span>Решено заданий</span><b>${S.answered}</b></div>
    <div class="li"><span>Правильных</span><b>${S.correct}</b></div>
    <div class="li"><span>Точность</span><b>${S.answered?Math.round(S.correct/S.answered*100):0}%</b></div>
    <div class="li"><span>Исправлено ошибок</span><b>${S.fixed}</b></div>
    <div class="li"><span>В банке ошибок сейчас</span><b>${S.wrongBank.length}</b></div>
    <div class="li"><span>Серия дней</span><b>${S.streak.count} 🔥</b></div></div>`;
  html+=`<div class="stat-block"><h3>Демо-вступительные</h3>`;
  html+= S.entries.length ? S.entries.slice(-6).reverse().map(e=>
      `<div class="li"><span>${esc(e.subj)} · ${e.date}</span><b>${e.score}/100 ${e.pass?"✅":"❌"}</b></div>`).join("")
    : `<div class="li"><span>Ещё не сдавались — кнопка 🏛️ в кабинете!</span></div>`;
  html+=`</div>`;
  html+=`<div class="stat-block"><h3>Рекорды марафона</h3>`;
  const mb = Object.entries(S.marathonBest);
  html+= mb.length ? mb.map(([id,v])=>{
      const sub=SUBJECTS.find(s=>s.id===id);
      return `<div class="li"><span>${sub?.icon} ${esc(sub?.title||id)}</span><b>${v}</b></div>`;
    }).join("") : `<div class="li"><span>Марафоны ещё впереди 🏃</span></div>`;
  html+=`</div>`;
  tables.innerHTML=html;
  show("stats");
}

function goAch(){
  checkAchievements();
  const g=$("#ach-grid"); g.innerHTML="";
  ACHIEVEMENTS.forEach(a=>{
    g.insertAdjacentHTML("beforeend",
      `<div class="ach ${S.ach.includes(a.id)?"":"locked"}">
        <div class="i">${a.icon}</div><div class="t">${esc(a.title)}</div><div class="d">${esc(a.desc)}</div>
      </div>`);
  });
  show("ach");
}

function goShop(){
  const g=$("#shop-grid"); g.innerHTML="";
  SHOP_SKINS.forEach(sk=>{
    const owned=S.skins.includes(sk.id);
    const cur=S.skin===sk.id;
    const el=document.createElement("div");
    el.className="skin"+(owned?" owned":"");
    el.innerHTML=`<div class="e">${sk.emoji}</div><div class="t">${esc(sk.title)}</div>
      <div class="p">${sk.price===0?"бесплатно":sk.price+" 🪙"}</div>`;
    const b=document.createElement("button");
    b.className="btn small"+(cur?" ghost":"");
    b.textContent=cur?"Выбран ✓":(owned?"Выбрать":"Купить");
    b.disabled=cur;
    b.onclick=()=>{
      if(owned){ S.skin=sk.id; save(); renderHUD(); goShop(); toast(`Теперь твой маскот — ${sk.emoji}!`); }
      else if(S.coins>=sk.price){ S.coins-=sk.price; S.skins.push(sk.id); S.skin=sk.id; save(); renderHUD(); goShop(); toast(`${sk.emoji} Куплено!`); sfx("coin"); checkAchievements(); }
      else toast(`Не хватает ${sk.price-S.coins} 🪙 — реши ещё пару уроков!`);
    };
    el.appendChild(b);
    g.appendChild(el);
  });
  show("shop");
}

const FAKE_RATING=[
  {n:"🐬 Марина К.",xp:4380,f:26},{n:"🦈 Тимур С.",xp:3940,f:19},
  {n:"🐙 Алексей В.",xp:3615,f:31},{n:"🐋 Дарья М.",xp:2870,f:12},
  {n:"🦀 Никита П.",xp:2445,f:8},{n:"🐠 Софья Л.",xp:1720,f:5},
  {n:"🐢 Иван Г.",xp:930,f:3},{n:"🧜 Полина Ш.",xp:410,f:2}
];
function goRating(){
  const rows=[...FAKE_RATING,{n:`${S.user.avatar} ${S.user.name} (ты)`,xp:S.xp,f:S.streak.count,me:true}]
    .sort((a,b)=>b.xp-a.xp);
  const b=$("#rating-board"); b.innerHTML="";
  rows.forEach((r,i)=>{
    b.insertAdjacentHTML("beforeend",
      `<div class="row" ${r.me?'style="background:rgba(255,210,63,.08)"':""}>
        <span class="pos">${String(i+1).padStart(2,"0")}</span>
        <span class="nm">${esc(r.n)}</span>
        <span class="pts">${r.xp} XP · 🔥 ${r.f}</span>
      </div>`);
  });
  show("rating");
}

/* =========================================================
   💎 СОКРОВИЩЕ ЗНАНИЙ
========================================================= */
let TRE = { subj:"rus", openSec:null };
function treasureBlock(b){
  if(b.type==="table"){
    return `<div class="tre-block"><h4>📋 ${esc(b.title)}</h4>
      <div class="tre-scroll"><table class="tre-table">
        <thead><tr>${b.head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${b.rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div></div>`;
  }
  if(b.type==="example"){
    return `<div class="tre-block tre-ex"><h4>🧩 ${esc(b.title)}</h4>
      <div class="tre-task">${esc(b.task)}</div>
      <ol class="tre-steps">${b.steps.map(st=>`<li>${esc(st)}</li>`).join("")}</ol>
      <div class="tre-ans">✅ Ответ: ${esc(b.answer)}</div></div>`;
  }
  return `<div class="tre-block"><h4>📖 ${esc(b.title)}</h4>
    <ul class="tre-lines">${b.lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul></div>`;
}
function goTreasure(secId){
  if(secId){
    const owner = SUBJECTS.find(s=>s.sections.some(x=>x.id===secId));
    if(owner){ TRE.subj = owner.id; TRE.openSec = secId; }
  }
  const sr=$("#tre-subjects"); sr.innerHTML="";
  SUBJECTS.forEach(sub=>{
    const b=document.createElement("button");
    b.className="pill"+(TRE.subj===sub.id?" on":"");
    b.textContent=`${sub.icon} ${sub.title}`;
    b.onclick=()=>{ TRE.subj=sub.id; TRE.openSec=null; sfx("click"); goTreasure(); };
    sr.appendChild(b);
  });
  const list=$("#tre-list"); list.innerHTML="";
  const sub = SUBJECTS.find(s=>s.id===TRE.subj);
  sub.sections.forEach(sec=>{
    const t = TREASURE[sec.id];
    if(!t) return;
    const open = TRE.openSec===sec.id;
    const el=document.createElement("div");
    el.className="tre-sec"+(open?" open":"");
    el.innerHTML=`
      <button class="tre-head" type="button">
        <span class="tre-emoji">${sec.emoji}</span>
        <span class="tre-title">${esc(sec.title)}</span>
        <span class="er-chev">▾</span>
      </button>
      <div class="tre-body">
        <p class="tre-intro">${esc(t.intro)}</p>
        ${t.blocks.map(treasureBlock).join("")}
        <div class="q-actions" style="justify-content:flex-start">
          <button class="btn small gold tre-train" data-sec="${sec.id}">🎯 Потренировать эту тему</button>
        </div>
      </div>`;
    el.querySelector(".tre-head").onclick=()=>{
      TRE.openSec = open && TRE.openSec===sec.id ? null : sec.id;
      sfx("select"); goTreasure();
    };
    el.querySelector(".tre-train").onclick=()=>{
      curSubj = sub;
      startSession({mode:"train", pool:[...sec.questions], count:Math.min(10,sec.questions.length)});
    };
    list.appendChild(el);
  });
  show("treasure");
  if(TRE.openSec){
    const openEl = list.querySelector(".tre-sec.open");
    if(openEl) setTimeout(()=>openEl.scrollIntoView({behavior:"smooth",block:"start"}),80);
  }
}

/* =========================================================
   НАСТРОЙКИ: звук, облако, экспорт/импорт, сброс
========================================================= */
function goSettings(){
  // громкость
  const lv = $("#set-sound-level"); lv.innerHTML = "";
  [["off","🔇 Без звука"],["normal","🔉 Обычные"],["full","🔊 Все звуки"]].forEach(([v,t])=>{
    const b=document.createElement("button");
    b.className="pill"+(S.soundLevel===v?" on":"");
    b.textContent=t;
    b.onclick=()=>{ S.soundLevel=v; save(); renderHUD(); goSettings(); if(v!=="off") sfx("correct"); };
    lv.appendChild(b);
  });
  // тема
  const th = $("#set-sound-theme"); th.innerHTML = "";
  [["sea","🌊 Морская"],["classic","🎹 Классическая"]].forEach(([v,t])=>{
    const b=document.createElement("button");
    b.className="pill"+(S.soundTheme===v?" on":"");
    b.textContent=t;
    b.onclick=()=>{ S.soundTheme=v; save(); goSettings(); sfx("finish"); };
    th.appendChild(b);
  });
  $("#set-sound-test").onclick=()=>{
    ["correct","coin","wrong","level"].forEach((n,i)=>setTimeout(()=>sfx(n), i*600));
  };
  if(typeof fbRenderUI === "function") fbRenderUI();
  show("settings");
}

$("#set-export").onclick=()=>{
  const blob = new Blob([JSON.stringify(S)], {type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=`sharkmind-progress-${todayStr()}.json`;
  a.click(); URL.revokeObjectURL(a.href);
  toast("⬇️ Файл прогресса скачан");
};
$("#set-copy").onclick=async ()=>{
  const code = btoa(unescape(encodeURIComponent(JSON.stringify(S))));
  try{ await navigator.clipboard.writeText(code); toast("📋 Код скопирован — вставь его на другом устройстве"); }
  catch(e){ $("#set-import-code").value = code; toast("Код вставлен в поле ниже — скопируй вручную"); }
};
function importState(obj){
  try{
    if(!obj || typeof obj!=="object" || !("xp" in obj)) throw new Error("bad");
    S = Object.assign(DEFAULT_STATE(), obj);
    save(); renderHUD();
    toast("✅ Прогресс загружен!");
    sfx("finish");
    goDash();
  }catch(e){ toast("❌ Не удалось прочитать прогресс — проверь файл/код"); }
}
$("#set-import").onclick=()=>{
  const file = $("#set-import-file").files[0];
  const code = $("#set-import-code").value.trim();
  if(file){
    const r=new FileReader();
    r.onload=()=>{ try{ importState(JSON.parse(r.result)); }catch(e){ toast("❌ Файл повреждён"); } };
    r.readAsText(file);
  } else if(code){
    try{ importState(JSON.parse(decodeURIComponent(escape(atob(code))))); }
    catch(e){ toast("❌ Код не распознан"); }
  } else toast("Выбери файл или вставь код");
};
$("#set-reset").onclick=()=>{
  if(confirm("Точно удалить ВЕСЬ прогресс на этом устройстве?") && confirm("Последний шанс передумать. Удаляем?")){
    localStorage.removeItem("sharkmind");
    S = DEFAULT_STATE();
    location.reload();
  }
};

/* ---------- запуск ---------- */
renderAuth();
renderHUD();
checkStreakBroken();
if(typeof fbInit === "function") fbInit();
if(S.user) goDash(); else show("auth");
