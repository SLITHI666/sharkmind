/* =========================================================
   SharkMind — облачное сохранение через Firebase
   ─────────────────────────────────────────────────────────
   КАК ВКЛЮЧИТЬ (подробная инструкция в README.md):
   1. Создай проект на https://console.firebase.google.com
   2. Добавь веб-приложение (</>) и скопируй firebaseConfig
   3. Вставь значения ниже вместо "ВСТАВЬ_СЮДА_..."
   4. Включи Authentication → Google
   5. Создай Cloud Firestore и вставь правила из README
   6. В Authentication → Settings → Authorized domains
      добавь свой домен: ЛОГИН.github.io
   Пока конфиг не заполнен — сайт работает как обычно,
   просто без облака (кнопка входа подскажет про README).
========================================================= */
"use strict";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDkwkQf99SaxHurUI7PAtFmzLq1ch8qXtQ",
  authDomain: "sharkmind-6f7c3.firebaseapp.com",
  projectId: "sharkmind-6f7c3",
  storageBucket: "sharkmind-6f7c3.firebasestorage.app",
  messagingSenderId: "721357734163",
  appId: "1:721357734163:web:aba96a24488c3b00ff5ae6",
 };

const FB = { ready:false, user:null, db:null, timer:null, lastSync:null };

function fbConfigured(){
  return typeof firebase !== "undefined" &&
         FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.includes("ВСТАВЬ");
}

/* вызывается из app.js при старте */
function fbInit(){
  if(!fbConfigured()) { fbRenderUI(); return; }
  try{
    firebase.initializeApp(FIREBASE_CONFIG);
    FB.db = firebase.firestore();
    FB.ready = true;
    firebase.auth().onAuthStateChanged(async user=>{
      FB.user = user;
      fbRenderUI();
      if(user) await fbLoadCloud();
    });
  }catch(e){ console.error("Firebase init:", e); }
  fbRenderUI();
}

async function fbLogin(){
  if(!FB.ready){
    toast("☁️ Firebase не настроен — открой README.md, там пошаговая инструкция");
    return;
  }
  try{
    const provider = new firebase.auth.GoogleAuthProvider();
    await firebase.auth().signInWithPopup(provider);
    toast("☁️ Вход выполнен!");
  }catch(e){
    console.error(e);
    if(e.code==="auth/unauthorized-domain")
      toast("❌ Домен сайта не добавлен в Authorized domains (см. README, шаг 6)");
    else if(e.code!=="auth/popup-closed-by-user")
      toast("❌ Не удалось войти: " + (e.code||e.message));
  }
}
async function fbLogout(){
  if(!FB.ready) return;
  await firebase.auth().signOut();
  toast("Вышел из аккаунта. Прогресс остался на этом устройстве.");
}

/* загрузка из облака при входе */
async function fbLoadCloud(){
  try{
    const snap = await FB.db.collection("users").doc(FB.user.uid).get();
    if(snap.exists){
      const remote = snap.data().state;
      if(remote && typeof remote.xp === "number" && JSON.stringify(remote) !== JSON.stringify(S)){
        const useCloud = remote.xp >= S.xp ||
          confirm(`В облаке найден прогресс: ${remote.xp} XP (на этом устройстве ${S.xp} XP).\n\nОК — загрузить облачный.\nОтмена — оставить локальный (он перезапишет облако).`);
        if(remote.xp >= S.xp && S.xp > 0 && remote.xp !== S.xp){
          if(!confirm(`☁️ В облаке прогресс: ${remote.xp} XP, здесь: ${S.xp} XP.\nЗагрузить облачный (ОК) или оставить этот (Отмена)?`)){
            fbScheduleSave(); fbRenderUI(); return;
          }
        } else if(!useCloud){ fbScheduleSave(); fbRenderUI(); return; }
        S = Object.assign(DEFAULT_STATE(), remote);
        save(); renderHUD();
        if(S.user) goDash();
        toast("☁️ Прогресс загружен из облака!");
      }
    } else {
      fbScheduleSave(); // первый вход — заливаем локальный
    }
    FB.lastSync = new Date();
    fbRenderUI();
  }catch(e){
    console.error(e);
    toast("❌ Не удалось прочитать облако. Проверь правила Firestore (README, шаг 5)");
  }
}

/* отложенное сохранение — вызывается из save() */
function fbScheduleSave(){
  if(!FB.ready || !FB.user) return;
  clearTimeout(FB.timer);
  FB.timer = setTimeout(fbSaveNow, 1500);
}
async function fbSaveNow(){
  if(!FB.ready || !FB.user) return;
  try{
    await FB.db.collection("users").doc(FB.user.uid).set({
      state: S,
      name: S.user ? S.user.name : "",
      updated: firebase.firestore.FieldValue.serverTimestamp()
    });
    FB.lastSync = new Date();
    fbRenderUI();
  }catch(e){
    console.error(e);
    toast("❌ Ошибка сохранения в облако (правила Firestore? интернет?)");
  }
}

/* интерфейс блока «Аккаунт» в настройках */
function fbRenderUI(){
  const box = document.querySelector("#cloud-box");
  if(!box) return;
  if(!fbConfigured()){
    box.innerHTML = `
      <p class="set-note">Облачная синхронизация выключена: Firebase ещё не настроен.
      Это бесплатно и занимает ~10 минут — пошаговая инструкция в <b>README.md</b> (раздел «Firebase»).
      После настройки здесь появится кнопка «Войти через Google», и прогресс будет автоматически
      сохраняться в облако и подхватываться на любом устройстве.</p>
      <p class="set-note">А пока переносить прогресс можно файлом или кодом — блок ниже. 👇</p>`;
    return;
  }
  if(FB.user){
    box.innerHTML = `
      <p class="set-note">Вошёл как <b>${(FB.user.displayName||FB.user.email||"пользователь").replace(/</g,"&lt;")}</b> ✅<br>
      Прогресс автоматически сохраняется в облако после каждого действия.<br>
      ${FB.lastSync ? "Последняя синхронизация: " + FB.lastSync.toLocaleTimeString("ru-RU") : ""}</p>
      <div class="q-actions" style="justify-content:flex-start">
        <button class="btn small" id="cloud-save">☁️ Сохранить сейчас</button>
        <button class="btn small ghost" id="cloud-logout">Выйти</button>
      </div>`;
    document.querySelector("#cloud-save").onclick = ()=>{ fbSaveNow(); toast("☁️ Сохранено!"); };
    document.querySelector("#cloud-logout").onclick = fbLogout;
  } else {
    box.innerHTML = `
      <p class="set-note">Войди через Google — и прогресс будет жить в облаке:
      начал на компьютере, продолжил с телефона.</p>
      <button class="btn small gold" id="cloud-login">Войти через Google</button>`;
    document.querySelector("#cloud-login").onclick = fbLogin;
  }
}
