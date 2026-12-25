/* VPS_SYNC_V1_OVERRIDE */
function b64eSafe(u){let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}
let ACTIVE_KEY=null;
async function pwKey(pw){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:b64d(SALT),iterations:ITER,hash:'SHA-256'},base,{name:'AES-GCM',length:256},true,['encrypt','decrypt']);
}
async function decryptPacked(key,raw){
  const buf=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},key,raw.slice(12));
  return JSON.parse(new TextDecoder().decode(buf));
}
async function decrypt(key){return decryptPacked(key,b64d(PAYLOAD))}
async function loadCache(key){
  try{
    const packed=store.get('svod_vps_cache');if(!packed)return null;
    const obj=await decryptPacked(key,b64d(packed));
    if(obj&&obj.meta&&Array.isArray(obj.items)&&Array.isArray(obj.journal))return obj;
  }catch(e){}
  return null;
}
async function saveCache(){
  if(!ACTIVE_KEY||!D)return;
  try{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},ACTIVE_KEY,new TextEncoder().encode(JSON.stringify(D))));
    const all=new Uint8Array(iv.length+body.length);all.set(iv,0);all.set(body,iv.length);
    store.set('svod_vps_cache',b64eSafe(all));
  }catch(e){}
}
async function initialData(key){return (await loadCache(key))||await decrypt(key)}
async function tryRemembered(){
  const k=store.get('svod_key');if(!k)return false;
  try{
    const key=await crypto.subtle.importKey('raw',b64d(k),'AES-GCM',false,['encrypt','decrypt']);
    ACTIVE_KEY=key;D=await initialData(key);return true;
  }catch(e){store.del('svod_key');return false}
}
function showLock(msg){
  $('#app').innerHTML=`<div class="lock"><h1>Свод добычи Кузбасса</h1><p>Данные зашифрованы. Введите пароль.</p>
  <input class="q" id="pw" type="password" autocomplete="current-password" placeholder="Пароль" autofocus>
  <label class="chk"><input type="checkbox" id="rem"> Запомнить на этом устройстве</label>
  <button class="btn pri" id="go" style="width:100%">Открыть</button>
  <div class="err" id="er">${esc(msg||'')}</div></div>`;
  const go=async()=>{
    const pw=$('#pw').value;if(!pw){$('#er').textContent='Введите пароль';return}
    $('#er').textContent='Проверяю...';
    try{
      const key=await pwKey(pw);ACTIVE_KEY=key;D=await initialData(key);
      if($('#rem').checked){store.set('svod_key',b64eSafe(new Uint8Array(await crypto.subtle.exportKey('raw',key))))}
      start();
    }catch(e){$('#er').textContent='Неверный пароль'}
  };
  $('#go').onclick=go;$('#pw').onkeydown=e=>{if(e.key==='Enter')go()};
}

const VPS_BASE_DEFAULT='https://177.177.215.243.sslip.io';
let SYNC_BUSY=false,LAST_SYNC_TRY=0,AUTO_SYNC_STARTED=false;
function vpsBase(){return (store.get('svod_vps_base')||VPS_BASE_DEFAULT).replace(/\/+$/, '')}
function showToast(text,bad){
  let el=$('#sync-toast');
  if(!el){el=document.createElement('div');el.id='sync-toast';document.body.appendChild(el)}
  el.textContent=text;
  el.style.cssText='position:fixed;left:12px;right:12px;bottom:14px;z-index:9999;max-width:560px;margin:auto;padding:11px 14px;border-radius:12px;font-size:14px;box-shadow:0 4px 22px #0004;background:'+(bad?'#8c2d2d':'#263d2c')+';color:#fff';
  clearTimeout(showToast.t);showToast.t=setTimeout(()=>{if(el)el.remove()},manualDuration(text));
}
function manualDuration(t){return t.length>80?6500:4000}
async function syncNow(manual){
  const key=store.get('svod_vps_key');
  if(!key){
    S.syncMsg='Введите ключ чтения с VPS — после этого обновления будут автоматическими.';
    if(manual){showToast(S.syncMsg,true);if(location.hash!=='#/about')go('#/about');else vAbout()}
    return false;
  }
  if(SYNC_BUSY)return false;
  SYNC_BUSY=true;LAST_SYNC_TRY=Date.now();
  const version=store.get('svod_vps_version')||'';
  try{
    const headers={'x-svod-app-key':key};
    if(version)headers['If-None-Match']='"'+version+'"';
    const r=await fetch(vpsBase()+'/app-sync/data',{headers,cache:'no-store'});
    if(r.status===304){
      S.syncMsg='Данные актуальны. Проверено: '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
      S.syncAt=Date.now();if(manual)showToast(S.syncMsg,false);
      if(location.hash==='#/about')vAbout();
      return true;
    }
    if(r.status===401||r.status===403)throw new Error('неверный ключ чтения с VPS');
    if(!r.ok)throw new Error('сервер ответил с ошибкой '+r.status);
    const payload=await r.json();
    const nd=payload.data;
    if(!nd||!nd.meta||!Array.isArray(nd.items)||!nd.items.length||!Array.isArray(nd.journal))throw new Error('сервер вернул неполные данные');
    D=nd;S.mi=null;
    store.set('svod_vps_version',payload.version||'');
    await saveCache();
    S.syncMsg='Загружена версия от '+D.meta.built+'. Проектов в журнале: '+D.journal.length;
    S.syncAt=Date.now();
    showToast('Данные обновлены с VPS',false);
    render();
    return true;
  }catch(e){
    S.syncMsg='Обновление не выполнено ('+(e.message||e)+'). Показаны данные от '+D.meta.built+'.';
    if(manual)showToast(S.syncMsg,true);
    if(location.hash==='#/about')vAbout();
    return false;
  }finally{SYNC_BUSY=false}
}

function head(title,sub,back){
  const t=[['list','Список'],['charts','Графики'],['journal','Журнал']];
  return `<div class="hw"><header class="top">${back?`<button class="ib" id="bk" aria-label="Назад">&#8592;</button>`:''}
  <h1>${esc(title)}${sub?`<small>${esc(sub)}</small>`:''}</h1>
  <button class="ib" id="sync" aria-label="Обновить с VPS" title="Обновить данные с VPS">&#8645;</button>
  <button class="ib" id="th" aria-label="Тема">&#9680;</button>
  <button class="ib" id="ab" aria-label="О данных">i</button></header>
  <div class="tabrow">${t.map(x=>`<button data-t="${x[0]}" class="${S.tab===x[0]?'on':''}">${x[1]}</button>`).join('')}</div></div>`;
}
function tabs(){return ''}
function bind(back){
  $('#th').onclick=toggleTheme;
  $('#ab').onclick=()=>go('#/about');
  $('#sync').onclick=()=>syncNow(true);
  if(back)$('#bk').onclick=()=>history.length>1?history.back():go('#/list');
  document.querySelectorAll('.tabrow button').forEach(b=>b.onclick=()=>go('#/'+b.dataset.t));
}
function render(){
  const h=(location.hash||'#/list').slice(2).split('/');
  const p=h[0]||'list';
  window.scrollTo(0,0);
  if(p==='e'){S.tab='list';if(byId(h[1]))S.chart=h[1];return vCard(h[1])}
  if(p==='charts'){S.tab='charts';if(h[1])S.chart=h[1];return vCharts()}
  if(p==='journal'){S.tab='journal';return vJournal()}
  if(p==='about')return vAbout();
  S.tab='list';vList();
}

function vAbout(){
  $('#app').innerHTML=head('О данных','Версия данных от '+D.meta.built,true)+
  `<div class="card note"><b>Автообновление с VPS</b><br>${esc(S.syncMsg||'Синхронизация с VPS ещё не выполнялась в этой сессии.')}</div>
  <div class="card" style="margin:10px 0;padding:14px">
    <div style="font-weight:600;margin-bottom:8px">Подключение к серверу</div>
    <input class="q" id="vbase" type="url" value="${esc(vpsBase())}" aria-label="Адрес VPS" style="margin-bottom:8px">
    <input class="q" id="vkey" type="password" autocomplete="off" placeholder="Ключ чтения с VPS (из /svod_app_key)" value="${esc(store.get('svod_vps_key')||'')}" aria-label="Ключ чтения с VPS">
    <div class="btns" style="margin-top:10px"><button class="btn pri" id="vsave">Сохранить и проверить</button><button class="btn" id="vcheck">Проверить сейчас</button></div>
    <div class="note" style="color:var(--mu);margin-top:8px">Ключ хранится только на этом устройстве и даёт право только скачать данные свода. При нажатии «Сохранить» проверяется новая версия. После первой настройки приложение проверяет сервер само при открытии и появлении в сети.</div>
    <button class="btn" id="vclear" style="margin-top:8px">Удалить ключ с этого устройства</button>
  </div>
  <div class="card note">${esc(D.meta.src)}</div>
  ${D.notes.filter(n=>n.startsWith('•')||/^\d/.test(n)).map(n=>`<div class="note">${esc(n)}</div>`).join('')}
  <div class="btns" style="margin-top:12px"><button class="btn" id="lk">Заблокировать и забыть пароль на этом устройстве</button></div>
  <div class="note" style="color:var(--mu)">Приложение только для просмотра. Источник данных — рабочая книга на VPS; последняя синхронизированная версия доступна офлайн.</div>`+tabs();
  bind(true);
  $('#vsave').onclick=async()=>{
    const k=$('#vkey').value.trim();if(!k){S.syncMsg='Поле ключа пустое.';vAbout();return}
    store.set('svod_vps_key',k);store.set('svod_vps_base',$('#vbase').value.trim()||VPS_BASE_DEFAULT);
    await syncNow(true);
  };
  $('#vcheck').onclick=()=>syncNow(true);
  $('#vclear').onclick=()=>{store.del('svod_vps_key');store.del('svod_vps_version');S.syncMsg='Ключ удалён. Автообновление на этом устройстве выключено; текущие данные остались.';vAbout()};
  $('#lk').onclick=()=>{store.del('svod_key');D=null;location.hash='';location.reload()};
}

function start(){
  if(!location.hash)location.hash='#/list';
  window.onhashchange=render;render();
  if(!AUTO_SYNC_STARTED){AUTO_SYNC_STARTED=true;setTimeout(()=>syncNow(false),900)}
  window.addEventListener('online',()=>setTimeout(()=>syncNow(false),500));
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'&&Date.now()-LAST_SYNC_TRY>15*60*1000)syncNow(false);
  });
}

(async function(){
  theme();
  if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(!(window.crypto&&crypto.subtle)){$('#app').innerHTML='<div class="lock"><h1>Нужно защищённое соединение</h1><p>Откройте приложение по адресу https.</p></div>';return}
  if(await tryRemembered())start();else showLock();
})();
