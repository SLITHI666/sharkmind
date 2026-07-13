/* =========================================================
   SharkMind — логика приложения
   Прогресс хранится локально (localStorage)
========================================================= */
"use strict";

/* ---------- состояние ---------- */
const DEFAULT_STATE = () => ({
  user: null,                      // {name, avatar}
  xp: 0, coins: 0,
  streak: { count: 0, last: null },
  correct: 0, answered: 0,
  lessons: 0,
  lastLesson: null,
  skins: ["shark"], skin: "shark",
  ach: [],
  sections: {},                    // secId -> {done:true, best:pct}
  errors: {},                      // secId -> число ошибок (для адаптивности)
  week: {},                        // 'YYYY-MM-DD' -> xp за день
  exams: [],                       // {subj, pct, date}
  perfectDone: false
});

let S = load();
function load(){
  try{
    const raw = localStorage.getItem("sharkmind");
    if(raw) return Object.assign(DEFAULT_STATE(), JSON.parse(raw));
  }catch(e){ console.error("Не удалось прочитать сохранение", e); }
  return DEFAULT_STATE();
}
function save(){ try{ localStorage.setItem("sharkmind", JSON.stringify(S)); }catch(e){ console.error(e); } }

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

/* ---------- серия дней ---------- */
function touchStreak(){
  const today = todayStr();
  if(S.streak.last === today) return;
  const yest = new Date(Date.now()-864e5).toISOString().slice(0,10);
  S.streak.count = (S.streak.last === yest) ? S.streak.count+1 : 1;
  S.streak.last = today;
  save();
}
function checkStreakBroken(){
  const today = todayStr();
  const yest = new Date(Date.now()-864e5).toISOString().slice(0,10);
  if(S.streak.last && S.streak.last !== today && S.streak.last !== yest){
    S.streak.count = 0; save();
  }
}

/* ---------- начисления ---------- */
function addXP(n){
  const before = levelOf(S.xp);
  S.xp += n;
  S.week[todayStr()] = (S.week[todayStr()]||0) + n;
  const after = levelOf(S.xp);
  if(after > before) toast(`🎉 Новый уровень ${after} — «${levelTitle(after)}»!`);
  save(); renderHUD();
}
function addCoins(n){ S.coins += n; save(); renderHUD(); }

function unlock(id){
  if(S.ach.includes(id)) return;
  S.ach.push(id); save();
  const a = ACHIEVEMENTS.find(x=>x.id===id);
  if(a) toast(`${a.icon} Достижение: «${a.title}»!`);
}
function checkAchievements(){
  if(S.lessons >= 1) unlock("first");
  if(S.correct >= 50) unlock("q50");
  if(S.correct >= 100) unlock("q100");
  if(S.streak.count >= 7) unlock("streak7");
  if(S.xp >= 1000) unlock("xp1000");
  if(S.coins >= 500) unlock("rich");
  if(S.perfectDone) unlock("perfect");
  if(Object.values(S.sections).some(x=>x.done)) unlock("section");
  if(S.exams.length) unlock("exam");
}

/* ---------- HUD и навигация ---------- */
function renderHUD(){
  $("#hud").hidden = !S.user;
  $("#hud-xp").textContent = S.xp;
  $("#hud-coins").textContent = S.coins;
  $("#hud-streak").textContent = S.streak.count;
  $("#hud-skin").textContent = skinEmoji();
}

const VIEWS = ["auth","dash","map","theory","lesson","result","stats","ach","shop","rating"];
function show(view){
  VIEWS.forEach(v => $("#view-"+v).classList.remove("active"));
  $("#view-"+view).classList.add("active");
  window.scrollTo({top:0});
  document.querySelectorAll(".app-nav button").forEach(b=>b.classList.toggle("on", b.dataset.nav===view));
}

/* ---------- регистрация ---------- */
const AVATARS = ["🦈","🐬","🐋","🐙","🦀","🐢","🐠","🧜"];
let pickedAva = "🦈";
function renderAuth(){
  const box = $("#ava-pick"); box.innerHTML = "";
  AVATARS.forEach(a=>{
    const b = document.createElement("button");
    b.textContent = a; b.type="button";
    b.classList.toggle("sel", a===pickedAva);
    b.onclick = ()=>{ pickedAva=a; renderAuth(); };
    box.appendChild(b);
  });
}
$("#btn-register").onclick = ()=>{
  const name = $("#reg-name").value.trim();
  if(!name){ toast("🦈 Как тебя зовут? Введи имя!"); return; }
  S.user = { name, avatar: pickedAva };
  touchStreak(); save();
  toast(`Добро пожаловать в океан, ${name}!`);
  goDash();
};

/* ---------- личный кабинет ---------- */
function goDash(){
  checkStreakBroken(); renderHUD();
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
  $("#st-last").textContent = S.lastLesson ? S.lastLesson : "—";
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
    card.onclick = ()=>goMap(sub.id);
    row.appendChild(card);
  });
  show("dash");
}
$("#btn-continue").onclick = ()=>{
  // продолжить с первого незавершённого раздела
  for(const sub of SUBJECTS){
    const sec = sub.sections.find(s=>!S.sections[s.id]?.done);
    if(sec){ goMap(sub.id); return; }
  }
  goMap(SUBJECTS[0].id);
};
document.addEventListener("click", e=>{
  const nav = e.target.closest("[data-nav]");
  if(!nav) return;
  const v = nav.dataset.nav;
  if(v==="dash") goDash();
  if(v==="stats") goStats();
  if(v==="ach") goAch();
  if(v==="shop") goShop();
  if(v==="rating") goRating();
});

/* ---------- карта разделов ---------- */
let curSubj = null;
const DEPTHS = ["мелководье","10 м","50 м","100 м","300 м","700 м","1000 м","бездна"];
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
      const act = ()=>goTheory(sec);
      node.querySelector(".body").onclick = act;
      node.querySelector(".body").onkeydown = e=>{ if(e.key==="Enter"||e.key===" ") act(); };
    }
    map.appendChild(node);
    prevDone = !!st?.done;
  });

  // финальный экзамен
  const allDone = curSubj.sections.every(sec=>S.sections[sec.id]?.done);
  const exam = document.createElement("div");
  exam.className = "node " + (allDone ? "open" : "locked");
  exam.innerHTML = `
    <span class="depth-lbl">дно океана</span>
    <div class="knob">${allDone ? "🎓" : "🔒"}</div>
    <div class="body" role="button" tabindex="${allDone?0:-1}">
      <div class="t">Итоговый экзамен</div>
      <div class="d">${allDone ? "20 случайных заданий · 15 минут · без подсказок" : "Открывается после всех разделов"}</div>
    </div>`;
  if(allDone) exam.querySelector(".body").onclick = ()=>startLesson(null, true);
  map.appendChild(exam);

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
$("#th-start").onclick = ()=>startLesson(curSec, false);

/* =========================================================
   ДВИЖОК УРОКА
========================================================= */
const XP_BY_DIFF = {1:5, 2:10, 3:20};
let L = null; // текущий урок

function pickQuestions(sec, isExam){
  if(isExam){
    // экзамен: случайные задания из всех разделов предмета
    const pool = curSubj.sections.flatMap(s=>s.questions.map(q=>({...q,_sec:s.id,_secTitle:s.title})));
    return shuffle(pool).slice(0,20);
  }
  // адаптивность: если по разделу много ошибок — берём больше заданий
  const errW = S.errors[sec.id]||0;
  const count = Math.min(sec.questions.length, 7 + Math.min(3, Math.floor(errW/3)));
  const qs = shuffle(sec.questions).slice(0,count).map(q=>({...q,_sec:sec.id,_secTitle:sec.title}));
  // чередование типов: избегаем длинных серий однотипных
  qs.sort(()=>0); // stable
  for(let i=1;i<qs.length;i++){
    if(qs[i].type===qs[i-1].type){
      const j = qs.findIndex((q,k)=>k>i && q.type!==qs[i-1].type);
      if(j>0) [qs[i],qs[j]]=[qs[j],qs[i]];
    }
  }
  return qs;
}

function startLesson(sec, isExam){
  touchStreak();
  L = {
    sec, isExam,
    queue: pickQuestions(sec, isExam),
    reviewQueue: [],
    inReview: false,
    idx: 0,
    xp: 0, coins: 0,
    firstTry: 0, total: 0, mistakes: 0,
    mistakesBySec: {},
    streakRun: 0,
    startTime: Date.now(),
    timerId: null, timeLeft: 15*60
  };
  $("#lesson-xp").textContent = "+0 XP";
  $("#exam-timer").hidden = !isExam;
  if(isExam){
    tickTimer();
    L.timerId = setInterval(tickTimer, 1000);
  }
  show("lesson");
  renderQuestion();
}
function tickTimer(){
  L.timeLeft--;
  const m = String(Math.floor(L.timeLeft/60)).padStart(2,"0");
  const s = String(L.timeLeft%60).padStart(2,"0");
  $("#exam-timer").textContent = `⏱ ${m}:${s}`;
  if(L.timeLeft<=0){ clearInterval(L.timerId); finishLesson(); }
}
$("#lesson-quit").onclick = ()=>{
  if(confirm("Выйти из урока? Прогресс урока не сохранится.")){
    if(L?.timerId) clearInterval(L.timerId);
    L.sec ? goMap(curSubj.id) : goDash();
  }
};

function currentQ(){
  return L.inReview ? L.reviewQueue[L.idx] : L.queue[L.idx];
}
function updateBar(){
  const total = L.queue.length + (L.inReview ? L.reviewQueue.length : 0);
  const done = (L.inReview ? L.queue.length + L.idx : L.idx);
  $("#lesson-bar").style.width = Math.round(done/Math.max(total,1)*100) + "%";
}

/* ---- отрисовка задания ---- */
const TYPE_LABEL = {
  single:"Один правильный ответ", multi:"Несколько правильных ответов",
  gap:"Заполните пропуск", input:"Введите ответ", tf:"Верно или неверно?",
  match:"Соедините пары", order:"Расставьте по порядку"
};

function renderQuestion(){
  updateBar();
  const q = currentQ();
  if(!q){ // очередь кончилась
    if(!L.inReview && L.reviewQueue.length){
      L.inReview = true; L.idx = 0;
      interstitial(); return;
    }
    if(L.inReview && L.reviewQueue.some(x=>!x._fixed)){
      L.reviewQueue = L.reviewQueue.filter(x=>!x._fixed);
      L.idx = 0; renderQuestion(); return;
    }
    finishLesson(); return;
  }

  const card = $("#q-card");
  card.innerHTML = "";
  const badge = L.inReview ? `<span class="q-review-badge">🔁 Работа над ошибками</span><br>` : "";
  card.insertAdjacentHTML("beforeend",
    `${badge}<div class="q-type">${TYPE_LABEL[q.type]} · ${q.diff===1?"просто +5 XP":q.diff===2?"средне +10 XP":"сложно +20 XP"}</div>
     <div class="q-text">${esc(q.q)}</div>`);

  const R = { get:null }; // функция получения ответа
  if(q.type==="single" || q.type==="tf") renderSingle(card,q,R);
  else if(q.type==="multi") renderMulti(card,q,R);
  else if(q.type==="gap" || q.type==="input") renderInput(card,q,R);
  else if(q.type==="match"){ renderMatch(card,q); return; }   // match сам управляет ответом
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
}

function renderSingle(card,q,R){
  const opts = document.createElement("div"); opts.className="opts";
  const options = q.type==="tf" ? ["Верно","Неверно"] : q.options;
  let sel = -1;
  options.forEach((o,i)=>{
    const b = document.createElement("button");
    b.className="opt"; b.textContent=o;
    b.onclick=()=>{ sel=i; opts.querySelectorAll(".opt").forEach((x,k)=>x.classList.toggle("sel",k===i)); };
    opts.appendChild(b);
  });
  card.appendChild(opts);
  R.get = ()=>{
    if(sel<0) return null;
    if(q.type==="tf"){
      const ans = sel===0;
      return { ok: ans===q.correct, partial:0, mark:()=>markOpts(opts,[q.correct?0:1],[sel]) };
    }
    return { ok: sel===q.correct, partial:0, mark:()=>markOpts(opts,[q.correct],[sel]) };
  };
}
function renderMulti(card,q,R){
  const opts = document.createElement("div"); opts.className="opts";
  const sel = new Set();
  q.options.forEach((o,i)=>{
    const b=document.createElement("button");
    b.className="opt"; b.textContent="☐ "+o;
    b.onclick=()=>{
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
    return { ok, partial, mark:()=>markOpts(opts,[...right],[...sel]) };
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
    return { ok, partial:0, mark:()=>{
      inp.disabled=true;
      inp.style.borderColor = ok?"var(--ok)":"var(--coral)";
      if(!ok) inp.value += `  →  правильно: ${q.answer}`;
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
  const Lbtns=[], Rbtns=[];
  left.forEach(txt=>{
    const b=document.createElement("button"); b.className="opt"; b.textContent=txt;
    b.onclick=()=>{ selL=txt; Lbtns.forEach(x=>x.classList.toggle("sel",x===b)); };
    Lbtns.push(b);
  });
  right.forEach(txt=>{
    const b=document.createElement("button"); b.className="opt"; b.textContent=txt;
    b.onclick=()=>{
      if(!selL){ toast("Сначала выбери элемент слева"); return; }
      const pair=q.pairs.find(p=>p[0]===selL);
      if(pair[1]===txt){
        b.classList.add("paired","right");
        const lb=Lbtns.find(x=>x.textContent===selL);
        lb.classList.add("paired","right"); lb.classList.remove("sel");
        selL=null; done++;
        if(done===q.pairs.length){
          const ok = miss===0;
          const partial = ok?0:Math.max(0,Math.round((q.pairs.length-miss)/q.pairs.length*100));
          settle(q,{ok,partial,mark:()=>{}});
        }
      }else{
        miss++;
        b.classList.add("wrong");
        setTimeout(()=>b.classList.remove("wrong"),500);
      }
    };
    Rbtns.push(b);
  });
  // колонки: чередуем left/right для сетки 2xN
  for(let i=0;i<q.pairs.length;i++){ grid.appendChild(Lbtns[i]); grid.appendChild(Rbtns[i]); }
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
      if(picked.includes(txt)){ // отмена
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
    return { ok, partial:0, mark:()=>{
      list.querySelectorAll(".opt").forEach(x=>{
        x.disabled=true;
        const t=x.textContent.replace(/^\d+\.\s*/,"");
        x.classList.add(picked.indexOf(t)===q.items.indexOf(t)?"right":"wrong");
      });
    }};
  };
}

/* ---- обработка ответа ---- */
function settle(q, res){
  res.mark && res.mark();
  document.querySelectorAll("#q-card .q-actions").forEach(x=>x.remove());
  L.total++;
  S.answered++;

  const card = $("#q-card");
  const fb = document.createElement("div");
  let cls, title, xpGain = 0;

  if(res.ok){
    S.correct++;
    L.streakRun++;
    xpGain = XP_BY_DIFF[q.diff] || 5;
    if(L.inReview) xpGain = Math.ceil(xpGain/2); // повтор — половина XP
    else L.firstTry++;
    L.xp += xpGain; addXP(xpGain);
    cls="good";
    title = (L.streakRun>=3 ? "🔥 " + rnd(MASCOT.streakMsg) : "🦈 " + rnd(MASCOT.correct));
    if(L.inReview) q._fixed = true;
  } else {
    L.streakRun = 0;
    L.mistakes++;
    if(q._sec){
      S.errors[q._sec] = (S.errors[q._sec]||0)+1;
      L.mistakesBySec[q._sec] = (L.mistakesBySec[q._sec]||0)+1;
    }
    if(!L.inReview && !L.isExam) L.reviewQueue.push({...q});
    if(res.partial>0){
      cls="part";
      title=`⚡ Частично верно — ${res.partial}%`;
      const px = Math.round((XP_BY_DIFF[q.diff]||5) * res.partial/100 / 2);
      if(px>0){ L.xp+=px; addXP(px); xpGain=px; }
    }else{
      cls="bad";
      title="🌊 " + rnd(MASCOT.wrong);
    }
  }
  save();

  fb.className = "feedback show " + cls;
  fb.innerHTML = `<div class="fb-title">${title}</div>
    <div class="fb-exp">${esc(q.explain)}</div>
    ${xpGain?`<div class="fb-xp">+${xpGain} XP</div>`:""}
    ${(!res.ok && !L.isExam)?`<div class="fb-xp" style="color:var(--coral)">Задание вернётся в конце урока 🔁</div>`:""}`;
  card.appendChild(fb);

  $("#lesson-xp").textContent = `+${L.xp} XP`;

  const act = document.createElement("div");
  act.className="q-actions";
  act.innerHTML=`<button class="btn" id="q-next">Дальше →</button>`;
  card.appendChild(act);
  $("#q-next").onclick = ()=>{ L.idx++; renderQuestion(); };
  $("#q-next").focus();
}

/* ---- экран между основной частью и повторением ---- */
function interstitial(){
  const card=$("#q-card");
  card.innerHTML=`
    <div style="text-align:center;padding:20px 0">
      <div style="font-size:3.4rem;transform:scaleX(-1);display:inline-block">${skinEmoji()}</div>
      <h2 style="margin:14px 0 8px">Отличная работа!</h2>
      <p style="color:var(--mist)">Теперь повторим ошибки — их ${L.reviewQueue.length}. Урок завершится, когда исправишь все.</p>
      <div class="q-actions" style="justify-content:center;margin-top:22px">
        <button class="btn gold" id="q-review-go">Исправить ошибки 🔁</button>
      </div>
    </div>`;
  $("#q-review-go").onclick=renderQuestion;
}

/* ---- завершение урока / экзамена ---- */
function finishLesson(){
  if(L.timerId) clearInterval(L.timerId);
  const pct = L.total ? Math.round(L.firstTry / (L.isExam ? L.total : L.queue.length) * 100) : 0;
  const timeMin = Math.max(1, Math.round((Date.now()-L.startTime)/60000));
  const coins = 10 + Math.round(pct/10) + (pct===100?15:0);
  addCoins(coins);
  L.coins = coins;

  S.lessons++;
  S.lastLesson = new Date().toLocaleDateString("ru-RU");
  if(pct===100 && !L.isExam){ S.perfectDone = true; addXP(50); toast("⭐ Идеальное прохождение: +50 XP!"); }

  if(L.isExam){
    S.exams.push({ subj: curSubj.title, pct, date: S.lastLesson });
  } else if(L.sec){
    const prev = S.sections[L.sec.id];
    S.sections[L.sec.id] = { done:true, best: Math.max(prev?.best||0, pct) };
    // тема освоена — снижаем её "вес ошибок"
    if(pct>=80) S.errors[L.sec.id] = Math.max(0,(S.errors[L.sec.id]||0)-2);
  }
  save();
  checkAchievements();

  // рекомендации для экзамена
  let recs = "";
  if(L.isExam){
    const bad = Object.entries(L.mistakesBySec).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([id])=>curSubj.sections.find(s=>s.id===id)?.title).filter(Boolean);
    const grade = pct>=90?"5 (отлично)":pct>=70?"4 (хорошо)":pct>=50?"3 (удовлетворительно)":"2 — нужно ещё готовиться";
    recs = `<p style="margin-top:14px"><b>Оценка: ${grade}</b></p>` +
      (bad.length?`<p style="color:var(--mist);margin-top:8px">Стоит повторить: ${bad.map(esc).join(", ")}</p>`:"");
  }

  const box=$("#result-box");
  box.innerHTML=`
    <div class="m">${skinEmoji()}</div>
    <h2>${L.isExam ? "Экзамен завершён!" : (pct===100 ? "Идеально! ⭐" : "Урок пройден!")}</h2>
    <p style="color:var(--mist)">${L.isExam? "Вот твой результат по предмету «"+esc(curSubj.title)+"»" : "Все ошибки исправлены — тема закреплена."}</p>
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
      <button class="btn gold" id="res-map">${L.isExam?"К предмету":"Дальше по карте →"}</button>
    </div>`;
  $("#res-dash").onclick=goDash;
  $("#res-map").onclick=()=>goMap(curSubj.id);
  show("result");
}

/* ---------- статистика ---------- */
function goStats(){
  // график недели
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

  const tables=$("#stat-tables"); tables.innerHTML="";
  // прогресс по предметам
  let html=`<div class="stat-block"><h3>Освоение предметов</h3>`;
  SUBJECTS.forEach(sub=>{
    const done=sub.sections.filter(s=>S.sections[s.id]?.done).length;
    html+=`<div class="li"><span>${sub.icon} ${esc(sub.title)}</span><b>${Math.round(done/sub.sections.length*100)}%</b></div>`;
  });
  html+=`</div>`;
  // ошибки по темам
  const errs=Object.entries(S.errors).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,6);
  html+=`<div class="stat-block"><h3>Ошибки по темам</h3>`;
  html+= errs.length ? errs.map(([id,v])=>{
      let t=id;
      SUBJECTS.forEach(s=>{const f=s.sections.find(x=>x.id===id); if(f) t=f.title;});
      return `<div class="li"><span>${esc(t)}</span><b>${v}</b></div>`;
    }).join("") : `<div class="li"><span>Пока ни одной ошибки — акула гордится 🦈</span></div>`;
  html+=`</div>`;
  // общее
  html+=`<div class="stat-block"><h3>Общее</h3>
    <div class="li"><span>Решено заданий</span><b>${S.answered}</b></div>
    <div class="li"><span>Правильных</span><b>${S.correct}</b></div>
    <div class="li"><span>Точность</span><b>${S.answered?Math.round(S.correct/S.answered*100):0}%</b></div>
    <div class="li"><span>Уроков</span><b>${S.lessons}</b></div>
    <div class="li"><span>Лучшая серия дней</span><b>${S.streak.count} 🔥</b></div></div>`;
  // экзамены
  html+=`<div class="stat-block"><h3>Пробные экзамены</h3>`;
  html+= S.exams.length ? S.exams.slice(-6).reverse().map(e=>
      `<div class="li"><span>${esc(e.subj)} · ${e.date}</span><b>${e.pct}%</b></div>`).join("")
    : `<div class="li"><span>Ещё не сдавались — пройди все разделы предмета</span></div>`;
  html+=`</div>`;
  tables.innerHTML=html;
  show("stats");
}

/* ---------- достижения ---------- */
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

/* ---------- магазин ---------- */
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
      else if(S.coins>=sk.price){ S.coins-=sk.price; S.skins.push(sk.id); S.skin=sk.id; save(); renderHUD(); goShop(); toast(`${sk.emoji} Куплено!`); checkAchievements(); }
      else toast(`Не хватает ${sk.price-S.coins} 🪙 — реши ещё пару уроков!`);
    };
    el.appendChild(b);
    g.appendChild(el);
  });
  show("shop");
}

/* ---------- рейтинг ---------- */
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

/* ---------- запуск ---------- */
renderAuth();
renderHUD();
checkStreakBroken();
if(S.user) goDash(); else show("auth");
