'use strict';
const $ = id => document.getElementById(id);
const icon = name => { const s=document.createElementNS('http://www.w3.org/2000/svg','svg');const u=document.createElementNS(s.namespaceURI,'use');u.setAttribute('href',`#i-${name}`);s.append(u);return s; };
const el = (tag,cls,text) => {const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
let me=null, devices=[], messages=new Map(), chat=null, deleteTarget=null, clearRevision=0, clearOperationId=null, lastClearOperationId=null, lastClearNoticeOperation=null, stateGeneration=0, pairing=null, addresses=[], maxFile=512*1024*1024, events=null, online=false, filter='all', queue=[], sending=false, canLoadOlder=false, expiryTimer=null, toastTimer=null, syncing=false, pendingRequests=[], fingerprint='', storage=null, tlsEnabled=false;
let e2eeIdentity=null, e2eeSession='', e2eePromise=null;
let chats=[], activeChatId='legacy', chatKeys=new Map(), safetyNumbers=new Map(), safetyConfirmed=new Set(), invitations=[];
const privateV2Keys=new Map();
const groupKeyCache=new Map(), groupMemberCache=new Map();
const uuid=()=>{if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;return [...b].map((v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');};
const sizeText=n=>n<1024?`${n} Б`:n<1024*1024?`${(n/1024).toFixed(0)} КБ`:`${(n/1024/1024).toFixed(n<10*1024*1024?1:0)} МБ`;
const DEVICE_NAME_KEY='besidebox.device-name';
const defaultDeviceName=()=>/Android/i.test(navigator.userAgent)?'Мой Android':/iPhone|iPad/i.test(navigator.userAgent)?'Мой iPhone':'Мой ноутбук';
function localDeviceName(){
 try{const saved=localStorage.getItem(DEVICE_NAME_KEY);if(saved&&saved.trim())return saved.trim();}catch{}
 try{const bridge=window.ryadom;if(bridge&&typeof bridge.deviceName==='function'){const value=bridge.deviceName();if(value&&String(value).trim())return String(value).trim();}else if(bridge&&bridge.deviceName){return String(bridge.deviceName).trim();}}catch{}
 return '';
}
function rememberDeviceName(value){
 const name=String(value||'').trim().slice(0,40);if(!name)return;
 try{localStorage.setItem(DEVICE_NAME_KEY,name);}catch{}
 try{const bridge=window.ryadom;if(bridge&&typeof bridge.saveDeviceName==='function')bridge.saveDeviceName(name);}catch{}
}
let nameSync=null;
async function applySavedDeviceName(){
 if(nameSync||!me)return;
 const saved=localDeviceName();if(!saved){rememberDeviceName(me.name);return;}
 if(me.name===saved)return;
 nameSync=(async()=>{try{await api('/api/device','PATCH',{name:saved});me.name=saved;renderDevices();}catch{}finally{nameSync=null;}})();
 return nameSync;
}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
let downloadToastTimer=null;
function showDownloadToast(name,status='Скачиваем…',indeterminate=false){
 const node=$('download-toast');if(!node)return;
 node.hidden=false;node.classList.toggle('is-indeterminate',indeterminate);node.classList.remove('is-done','is-error');
 $('download-toast-name').textContent=name||'Файл';
 $('download-toast-status').textContent=status;
 const fill=$('download-toast-fill');fill.style.width=indeterminate?'':'0%';
 clearTimeout(downloadToastTimer);
}
function setDownloadProgress(percent,status='Скачиваем…'){
 const node=$('download-toast');if(!node)return;node.hidden=false;node.classList.remove('is-indeterminate','is-done','is-error');
 const value=Math.max(0,Math.min(100,Number(percent)||0));
 $('download-toast-fill').style.width=value+'%';
 $('download-toast-status').textContent=status;
}
function finishDownloadToast(message,error=false){
 const node=$('download-toast');if(!node)return;node.hidden=false;node.classList.remove('is-indeterminate');node.classList.toggle('is-error',error);node.classList.toggle('is-done',!error);
 $('download-toast-fill').style.width='100%';
 $('download-toast-status').textContent=message;
 clearTimeout(downloadToastTimer);downloadToastTimer=setTimeout(()=>{node.hidden=true;},3200);
}
function beginDirectDownload(name){showDownloadToast(name,'Скачивание началось',true);clearTimeout(downloadToastTimer);downloadToastTimer=setTimeout(()=>{const n=$('download-toast');if(n)n.hidden=true;},2600);}
function saveBlob(blob,name){const a=el('a');a.href=URL.createObjectURL(blob);a.download=name||'file';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
async function fetchDownload(url,name,control){
 showDownloadToast(name,'Скачиваем…');
 control?.classList.add('downloading');control?.setAttribute('aria-busy','true');
 try{
  const response=await fetch(url,{headers:{'X-Ryadom':'1'},cache:'no-store'});
  if(!response.ok)throw new Error(response.status===404?'Файл не найден':'Не удалось скачать файл');
  const type=response.headers.get('Content-Type')||'application/octet-stream';
  const total=Number(response.headers.get('Content-Length'))||0;
  if(!response.body){const blob=await response.blob();saveBlob(blob,name);finishDownloadToast(`Сохранено · ${sizeText(blob.size)}`);return;}
  const reader=response.body.getReader(),chunks=[];let received=0;
  for(;;){const part=await reader.read();if(part.done)break;chunks.push(part.value);received+=part.value.length;if(total)setDownloadProgress(Math.min(99,Math.round(received/total*100)));}
  const blob=new Blob(chunks,{type});saveBlob(blob,name);finishDownloadToast(`Сохранено · ${sizeText(blob.size)}`);
 }catch(e){finishDownloadToast(e.message||'Не удалось скачать файл',true);}
 finally{control?.classList.remove('downloading');control?.removeAttribute('aria-busy');}
}
async function api(route,method='GET',body){
 const r=await fetch(route,{method,headers:method==='GET'?{}:{'Content-Type':'application/json','X-Ryadom':'1'},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await r.json();if(!r.ok){const e=new Error(data.error||'Не удалось выполнить действие');e.status=r.status;throw e;}return data;
}
async function copy(text){try{if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(text);else{const input=el('textarea');input.value=text;input.className='copy-helper';(document.querySelector('dialog[open]')||document.body).append(input);input.select();const ok=document.execCommand('copy');input.remove();if(!ok)throw new Error();}toast('Скопировано');}catch{toast('Не удалось скопировать. Выделите текст вручную.');}}
function nativeIdentity(){const bridge=window.ryadom;if(!bridge)return null;const value=(name)=>{try{return typeof bridge[name]==='function'?bridge[name]():bridge[name];}catch{return '';}};const deviceId=value('deviceId'),deviceToken=value('deviceToken');return deviceId&&deviceToken?{deviceId,deviceToken}:null;}
async function nativeAuth(){const identity=nativeIdentity();if(!identity)return false;try{if(localStorage.getItem('ryadom-left-device')===identity.deviceId)return false;}catch{}try{await api('/api/auth','POST',{...identity,protocol:6});return true;}catch(e){return false;}}
let rosterSavedAt=0;
async function saveTrustRoster(){const bridge=window.ryadom;if(!bridge||typeof bridge.saveRoster!=='function')return;if(Date.now()-rosterSavedAt<5000)return;try{const roster=await api('/api/trust/roster');bridge.saveRoster(JSON.stringify(roster));rosterSavedAt=Date.now();}catch{}}
async function ensureE2EE(){
 if(!chat?.sessionId||!me||!window.RyadomE2EE||!RyadomE2EE.available())return;
 if(e2eeSession===chat.sessionId&&e2eeIdentity)return;
 if(e2eePromise)return e2eePromise;
 const session=chat.sessionId;
 e2eePromise=(async()=>{try{const identity=await RyadomE2EE.ensureIdentity(session,me.id);await api('/api/keys','POST',{publicKey:identity.publicKey,algorithm:'ECDH-P256'});e2eeIdentity=identity;e2eeSession=session;}catch(e){e2eeIdentity=null;e2eeSession='';}finally{e2eePromise=null;}})();
 return e2eePromise;
}
function chatMeta(id=activeChatId){return chats.find(c=>c.id===id)||null;}
function peerOf(chat){return chat&&chat.members?chat.members.find(m=>m.id!==me?.id)||null:null;}
function chatTitle(chat){if(chat?.type==='group')return chat.title||'Группа';const peer=peerOf(chat);return peer?.name||chat?.title||'Личный чат';}
function groupPairContext(room,senderId,recipientId,version){return `ryadom-group-pairwise-v1:${chat.sessionId}:${room.id}:${senderId}:${recipientId}:${version}:text`;}
function groupAad(room,requestId,senderId,recipientId,version){return `ryadom-group-aad-v1:${chat.sessionId}:${room.id}:${requestId}:${senderId}:${recipientId}:${version}:text`;}
function privateV2Aad(room,requestId,senderId,recipientId,contentType,transferId='',chunkIndex=-1,chunkCount=0,plaintextLength=0){return RyadomE2EE.privateAad(chat.sessionId,room.id,requestId,senderId,recipientId,contentType,transferId,chunkIndex,chunkCount,plaintextLength);}
async function ensurePrivateV2Key(room,contentClass='text'){
 if(!room||room.type!=='private')return null;
 const cacheKey=room.id+':'+contentClass;if(privateV2Keys.has(cacheKey))return privateV2Keys.get(cacheKey);
 await ensureE2EE();if(!e2eeIdentity||!window.RyadomE2EE)throw new Error('E2E-ключи недоступны на этом устройстве');
 const peer=peerOf(room);if(!peer)throw new Error('Не найден второй участник диалога');
 const data=await api(`/api/keys?deviceIds=${encodeURIComponent(peer.id)}`);
 const found=data.keys.find(k=>k.deviceId===peer.id);if(!found)throw new Error('Второе устройство ещё не отправило E2E-ключ');
 const key=await RyadomE2EE.derivePrivateV2Key(e2eeIdentity.privateJwk,found.publicKey,chat.sessionId,room.id,contentClass);
 privateV2Keys.set(cacheKey,key);return key;
}
async function groupMembers(room){
 const fresh=await api(`/api/chats/${encodeURIComponent(room.id)}/members`);
 groupMemberCache.set(room.id,fresh);
 return fresh;
}
async function groupPeerKeys(room,members){
 const ids=members.map(m=>m.id).sort().join(',');
 const cacheKey=room.id+':'+ids;
 if(groupKeyCache.has(cacheKey))return groupKeyCache.get(cacheKey);
 const data=await api(`/api/keys?deviceIds=${encodeURIComponent(ids)}`);
 const map=new Map(data.keys.map(k=>[k.deviceId,k.publicKey]));
 for(const member of members)if(!map.has(member.id))throw new Error(`Устройство ${member.name} ещё не отправило E2E-ключ`);
 groupKeyCache.set(cacheKey,map);return map;
}
async function encryptGroupText(room,text,requestId){
 await ensureE2EE();if(!e2eeIdentity)throw new Error('E2E-ключи недоступны на этом устройстве');
 const info=await groupMembers(room);const keys=await groupPeerKeys(room,info.members);
 const boxes=[];
 for(const member of info.members){
  const context=groupPairContext(room,me.id,member.id,info.membershipVersion);
  const key=await RyadomE2EE.derivePairKey(e2eeIdentity.privateJwk,keys.get(member.id),context);
  const box=await RyadomE2EE.encryptWithAad(key,text,groupAad(room,requestId,me.id,member.id,info.membershipVersion));
  boxes.push({recipientDeviceId:member.id,iv:box.iv,data:box.data});
 }
 return { v:2,membershipVersion:info.membershipVersion,boxes };
}
async function decryptGroupMessage(message,room){
 if(!message.encrypted)return message;
 await ensureE2EE();if(!e2eeIdentity)throw new Error('E2E-ключи недоступны на этом устройстве');
 const sender=message.deviceId,version=Number(message.membershipVersion||0);
 const data=await api(`/api/keys?deviceIds=${encodeURIComponent(sender)}`);
 const found=data.keys.find(k=>k.deviceId===sender);if(!found)throw new Error('Нет ключа отправителя');
 const context=groupPairContext(room,sender,me.id,version);
 const key=await RyadomE2EE.derivePairKey(e2eeIdentity.privateJwk,found.publicKey,context);
 message.plain=await RyadomE2EE.decryptWithAad(key,message.text,groupAad(room,message.requestId,sender,me.id,version));
 return message;
}
function renderChats(){
 const box=$('chat-list');if(!box)return;box.replaceChildren();
 for(const room of chats.filter(c=>c.type!=='legacy')){
  const button=el('button','chat-list-room'+(room.id===activeChatId?' selected':''));
  button.type='button';button.onclick=()=>switchChat(room.id);
  const text=el('span','chat-list-text');text.append(el('strong','',chatTitle(room)),el('small','',room.last?.encrypted?'Зашифрованное сообщение':room.last?room.last.text||'Вложение':'Нет сообщений'));
  button.append(text);if(room.unread>0)button.append(el('span','unread',String(room.unread)));
  box.append(button);
 }
 $('all-room').classList.toggle('selected',activeChatId==='legacy');
 $('group-members-button').hidden=!(chatMeta()?.type==='group');updateButtons();
}
async function refreshChats(){
 try{chats=(await api('/api/chats')).chats;if(activeChatId!=='legacy'&&!chats.some(c=>c.id===activeChatId))activeChatId='legacy';renderChats();}catch{}
}
async function refreshInvitations(){
 try{invitations=(await api('/api/invitations')).invitations;const n=invitations.length;$('invitations-banner').hidden=n===0;$('invitation-count').textContent=String(n);if($('invitations-dialog').open)renderInvitations();}catch{}
}
function renderInvitations(){
 const box=$('invitations-list');if(!box)return;box.replaceChildren();
 if(!invitations.length){box.append(el('p','field-hint','Новых приглашений нет.'));return;}
 for(const inv of invitations){const row=el('div','settings-device');const info=el('div','device-detail');info.append(el('strong','',inv.chat?.title||'Группа'),el('small','',`Пригласил(а): ${inv.inviter?.name||'устройство'}`));const actions=el('span');actions.style.display='flex';actions.style.gap='6px';const reject=el('button','button secondary','Отклонить');reject.type='button';reject.onclick=()=>respondInvitation(inv.id,'reject');const accept=el('button','button','Принять');accept.type='button';accept.onclick=()=>respondInvitation(inv.id,'accept');actions.append(reject,accept);row.append(info,actions);box.append(row);}
}
async function respondInvitation(id,decision){
 try{const result=await api(`/api/invitations/${encodeURIComponent(id)}/respond`,'POST',{decision});await refreshInvitations();await refreshChats();if(decision==='accept'&&result.chat){$('invitations-dialog').close();await switchChat(result.chat.id);}else toast(decision==='accept'?'Приглашение принято':'Приглашение отклонено');}catch(e){toast(e.message);}
}
function openInvitations(){$('invitations-dialog').showModal();renderInvitations();}
function openGroupDialog(){
 const box=$('group-devices');box.replaceChildren();$('group-title').value='';
 const peers=devices.filter(d=>d.id!==me?.id);if(!peers.length)box.append(el('p','field-hint','Сначала подключите второе устройство.'));
 for(const peer of peers){const label=el('label','group-choice');const input=el('input');input.type='checkbox';input.value=peer.id;label.append(input,el('span','',peer.name));box.append(label);}
 $('group-dialog').showModal();
}
async function createGroup(){
 const title=$('group-title').value.trim();const ids=[...$('group-devices').querySelectorAll('input:checked')].map(x=>x.value);if(!title){toast('Введите название группы');return;}if(!ids.length){toast('Выберите хотя бы одно устройство');return;}
 try{const requestId=uuid();const result=await api('/api/chats','POST',{type:'group',title,inviteeDeviceIds:ids,requestId});$('group-dialog').close();await refreshChats();await refreshInvitations();await switchChat(result.chat.id);toast('Группа создана, приглашения отправлены');}catch(e){toast(e.message);}
}
async function openMembersDialog(){
 const room=chatMeta();if(!room||room.type!=='group')return;try{const info=await groupMembers(room);$('members-title').textContent=room.title||'Участники';const box=$('members-list');box.replaceChildren();for(const member of info.members){const row=el('div','member-row');row.append(el('span','avatar',(member.name||'?').slice(0,1).toUpperCase()),el('strong','',member.name));if(member.id===info.ownerDeviceId)row.append(el('small','','владелец'));if(member.id===me.id)row.append(el('small','','вы'));box.append(row);}$('members-dialog').showModal();}catch(e){toast(e.message);}
}
function openInviteDialog(){
 const room=chatMeta();if(!room||room.type!=='group')return;const memberIds=new Set((room.members||[]).map(m=>m.id));const box=$('invite-devices');box.replaceChildren();const peers=devices.filter(d=>d.id!==me?.id&&!memberIds.has(d.id));if(!peers.length)box.append(el('p','field-hint','Нет доступных устройств для приглашения.'));for(const peer of peers){const label=el('label','group-choice');const input=el('input');input.type='checkbox';input.value=peer.id;label.append(input,el('span','',peer.name));box.append(label);}$('invite-dialog').showModal();
}
async function sendGroupInvites(){
 const room=chatMeta();if(!room)return;const ids=[...$('invite-devices').querySelectorAll('input:checked')].map(x=>x.value);if(!ids.length){toast('Выберите устройство');return;}try{await api(`/api/chats/${encodeURIComponent(room.id)}/invitations`,'POST',{inviteeDeviceIds:ids,requestId:uuid()});$('invite-dialog').close();await refreshInvitations();toast('Приглашения отправлены');}catch(e){toast(e.message);}
}
async function leaveGroup(){
 const room=chatMeta();if(!room||room.type!=='group')return;if(!confirm('Выйти из группы?'))return;try{await api(`/api/chats/${encodeURIComponent(room.id)}/leave`,'POST',{});$('members-dialog').close();activeChatId='legacy';await refreshChats();await switchChat('legacy');toast('Вы вышли из группы');}catch(e){toast(e.message);}
}
async function ensureChatKey(room){
 if(!room||room.type!=='private')return null;
 if(chatKeys.has(room.id))return chatKeys.get(room.id);
 await ensureE2EE();if(!e2eeIdentity||!window.RyadomE2EE)throw new Error('E2E-ключи недоступны на этом устройстве');
 const peer=peerOf(room);if(!peer)throw new Error('Не найден второй участник диалога');
 const data=await api(`/api/keys?deviceIds=${encodeURIComponent(peer.id)}`);
 const found=data.keys.find(k=>k.deviceId===peer.id);if(!found)throw new Error('Второе устройство ещё не отправило E2E-ключ');
 const key=await RyadomE2EE.deriveChatKey(e2eeIdentity.privateJwk,found.publicKey,room.id,chat.sessionId);
 chatKeys.set(room.id,key);
 safetyNumbers.set(room.id,await RyadomE2EE.safetyNumber(e2eeIdentity.publicKey,found.publicKey));
 return key;
}
async function decryptPrivateMessage(message,key,room){
 if(!message.encrypted)return message;
 try{
  let text;
  if(Number(message.e2eeVersion)>=2){
   if(!room||room.type!=='private')throw new Error('Нет личного чата');
   const peer=peerOf(room);const recipient=message.recipientDeviceId||(message.deviceId===me.id?peer?.id:me.id);
   const contentType=message.contentType==='file'?'file':'text';
   const aad=privateV2Aad(room,message.requestId,message.deviceId,recipient,contentType,contentType==='file'?message.requestId:'');
   const v2=await ensurePrivateV2Key(room);text=new TextDecoder().decode(await RyadomE2EE.decryptPrivateV2(v2,message.text,aad));
  } else text=await RyadomE2EE.decryptText(key,message.text);
  if(message.file){message.fileMeta=JSON.parse(text);message.plain='';}else message.plain=text;
 }catch{message.plain='Не удалось расшифровать сообщение';}
 return message;
}
function safetyStoreKey(room){return 'ryadom-safety:'+(chat?.sessionId||'')+':'+room.id;}
function safetyIsConfirmed(room){try{return safetyConfirmed.has(safetyStoreKey(room))||sessionStorage.getItem(safetyStoreKey(room))==='1';}catch{return safetyConfirmed.has(safetyStoreKey(room));}}
function showSafetyDialog(room){
 const number=safetyNumbers.get(room.id);if(!number)return;
 $('safety-number').textContent=number;$('safety-dialog').dataset.chatId=room.id;
 $('safety-dialog').showModal();
}
function markSafetyConfirmed(room){
 const key=safetyStoreKey(room);safetyConfirmed.add(key);try{sessionStorage.setItem(key,'1');}catch{}
 $('safety-dialog').close();toast('Safety number подтверждён для этого диалога');
}
async function switchChat(id){
 if(id===activeChatId)return;
 activeChatId=id;messages.clear();canLoadOlder=false;stateGeneration++;
 const room=chatMeta(id);
 const title=room&&room.type!=='legacy'?chatTitle(room):'Свои устройства';
 document.querySelector('.chat-header h1').textContent=title;
 $('e2ee-label').textContent=room&&room.type==='private'?'E2E · ключ сессии':room&&room.type==='group'?'E2E · группа':'Личный чат';
 try{
  if(room&&room.type==='private'){
   const key=await ensureChatKey(room);
   const list=await api(`/api/messages?chatId=${encodeURIComponent(id)}`);
   for(const m of list)messages.set(m.id,await decryptPrivateMessage(m,key,room));
   const seq=Math.max(0,...[...messages.values()].map(m=>m.seq));
   if(seq)await api(`/api/chats/${encodeURIComponent(id)}/read`,'POST',{seq});
   $('e2ee-label').textContent='E2E · '+(safetyNumbers.get(id)||'safety number недоступен');$('e2ee-label').title='Показать safety number';
   renderChats();renderMessages(true);
   if(!safetyIsConfirmed(room))showSafetyDialog(room);else return;
  }else if(room&&room.type==='group'){
   const list=await api(`/api/messages?chatId=${encodeURIComponent(id)}`);
   for(const m of list){try{await decryptGroupMessage(m,room);}catch{m.plain='Не удалось расшифровать сообщение';}messages.set(m.id,m);}
   const seq=Math.max(0,...[...messages.values()].map(m=>m.seq));
   if(seq)await api(`/api/chats/${encodeURIComponent(id)}/read`,'POST',{seq});
   $('e2ee-label').textContent=`E2E · группа · ${room.members?.length||0} участн.`;renderChats();renderMessages(true);return;
  }else{
   const list=await api('/api/messages');
   for(const m of list)messages.set(m.id,m);
  }
  renderChats();renderMessages(true);
 }catch(e){toast(e.message);renderChats();}
}
function openPrivateDialog(){
 const box=$('private-devices');box.replaceChildren();
 const peers=devices.filter(d=>d.id!==me?.id);
 if(!peers.length){box.append(el('p','field-hint','Сначала подключите второе устройство.'));}
 for(const peer of peers){
  const row=el('div','settings-device');const info=el('div','device-detail');info.append(el('strong','',peer.name),el('small','',peer.host?'главное устройство':'подключённое устройство'));row.append(info);
  const button=el('button','button secondary','Написать');button.type='button';button.onclick=async()=>{button.disabled=true;try{const result=await api('/api/chats','POST',{type:'private',peerDeviceId:peer.id});$('private-dialog').close();chats=await api('/api/chats').then(x=>x.chats);renderChats();await switchChat(result.chat.id);}catch(e){toast(e.message);button.disabled=false;}};row.append(button);box.append(row);
 }
 $('private-dialog').showModal();
}
function showJoin(){events?.close();events=null;me=null;chat=null;messages.clear();queue=[];pendingRequests=[];fingerprint='';storage=null;e2eeIdentity=null;e2eeSession='';e2eePromise=null;chats=[];activeChatId='legacy';chatKeys.clear();privateV2Keys.clear();safetyNumbers.clear();lastClearOperationId=null;lastClearNoticeOperation=null;$('header-clear-chat-button').hidden=true;$('join-pending').hidden=true;$('join-error').textContent='';$('app').hidden=true;$('join-screen').hidden=false;const savedName=localDeviceName();$('device-name').value=savedName||defaultDeviceName();if($('settings-dialog').open)$('settings-dialog').close();}
function showUpdate(){events?.close();events=null;me=null;$('app').hidden=true;$('join-screen').hidden=false;$('join-error').textContent='Версия главного устройства несовместима. Обновите BesideBox на всех устройствах.';}
function applyState(data,generation=stateGeneration){
 if(generation!==stateGeneration)return;
 if(data.server&&data.server.protocol!==undefined&&data.server.protocol!==6){showUpdate();return;}
 me=data.me;devices=data.devices;pairing=data.pairing;addresses=data.server.addresses;pendingRequests=data.pendingRequests||[];fingerprint=data.server.fingerprint||'';tlsEnabled=!!data.server.tls;storage=data.storage||null;chats=data.chats||[];
 if(activeChatId!=='legacy'&&!chats.some(c=>c.id===activeChatId))activeChatId='legacy';
 const incoming=data.chat||{id:'legacy',revision:0,deletionRevision:0,epoch:0};
 const changedSession=!!chat&&chat.sessionId!==incoming.sessionId;
 if(chat&&!changedSession&&(incoming.revision<chat.revision||(incoming.deletionRevision??0)<(chat.deletionRevision??0)))return;
 const reset=chat&&(changedSession||chat.id!==incoming.id||(chat.deletionRevision??0)!==(incoming.deletionRevision??0)||chat.epoch!==incoming.epoch);chat=incoming;
 if(reset){messages.clear();canLoadOlder=false;stateGeneration++;}
 $('change-role-button').hidden=!data.server.localControls;maxFile=data.maxFile;if(activeChatId==='legacy'){data.messages.forEach(m=>messages.set(m.id,m));canLoadOlder=data.total>messages.size;}$('app').hidden=false;$('join-screen').hidden=true;$('header-clear-chat-button').hidden=!me.host;
 $('app-version').textContent=`Приложение ${(typeof window.ryadom?.appVersion==='function'?window.ryadom.appVersion():window.ryadom?.appVersion)||'—'} · главное ${data.server.version||'—'}`;
 online=true;renderDevices();renderChats();renderMessages();renderPending();updateButtons();saveTrustRoster();ensureE2EE();refreshInvitations();
}
async function sync(){
 if(syncing||!me)return;syncing=true;const generation=stateGeneration;
 try{
  const last=Math.max(0,...[...messages.values()].map(m=>m.seq));
  if(last){let cursor=last;while(true){const page=await api(`/api/messages?after=${cursor}&chatId=${encodeURIComponent(activeChatId)}`);if(generation!==stateGeneration)return;const room=chatMeta();for(const m of page){if(m.encrypted){try{if(room?.type==='group')await decryptGroupMessage(m,room);else await decryptPrivateMessage(m,chatKeys.get(activeChatId),room);}catch{m.plain='Не удалось расшифровать сообщение';}}messages.set(m.id,m);}if(page.length<100)break;cursor=page[page.length-1].seq;}}
  const data=await api('/api/state');if(generation!==stateGeneration)return;applyState(data,generation);online=true;renderConnection();if(!events||events.readyState===EventSource.CLOSED)connectEvents();
 }catch(e){if(e.status===401){if(await nativeAuth()){try{const data=await api('/api/state');applyState(data);connectEvents();return;}catch{}}showJoin();toast('Подключите устройство заново');}}finally{syncing=false;}
}
function connectEvents(){
 const source=new EventSource('/api/events');events?.close();events=source;
 source.onopen=()=>{if(events!==source)return;online=true;renderConnection();sync();};
 source.onerror=()=>{if(events!==source)return;online=false;renderConnection();sync();};
 events.addEventListener('message',async e=>{const m=JSON.parse(e.data);if(chat&&m.sessionId&&chat.sessionId&&m.sessionId!==chat.sessionId)return;if(m.chatId&&m.chatId!==activeChatId){const room=chats.find(c=>c.id===m.chatId);if(room){room.unread=(room.unread||0)+1;renderChats();}return;}if(chat&&activeChatId==='legacy'&&((typeof m.revision==='number'&&m.revision<chat.revision)||(typeof m.epoch==='number'&&m.epoch<chat.epoch)))return;if(activeChatId!=='legacy'&&m.encrypted){const room=chatMeta();try{if(room?.type==='group')await decryptGroupMessage(m,room);else{const key=await ensureChatKey(room);await decryptPrivateMessage(m,key,room);}}catch{m.plain='Не удалось расшифровать сообщение';}}
 if(chat&&typeof m.epoch==='number'&&m.epoch>chat.epoch){messages.clear();canLoadOlder=false;}stateGeneration++;if(chat&&activeChatId==='legacy'){chat.revision=Math.max(chat.revision??0,m.revision??0);if(typeof m.epoch==='number')chat.epoch=Math.max(chat.epoch??0,m.epoch);}messages.set(m.id,m);renderMessages(m.deviceId===me?.id);});
 events.addEventListener('message_deleted',e=>{const d=JSON.parse(e.data);if(chat&&(d.deletionRevision??0)<(chat.deletionRevision??0))return;stateGeneration++;const old=messages.get(d.id);messages.delete(d.id);if(chat){chat.revision=Math.max(chat.revision??0,d.revision??0);chat.deletionRevision=Math.max(chat.deletionRevision??0,d.deletionRevision??0);}if(old?.file&&$('full-image').src.includes(old.file.id)&&$('image-dialog').open)$('image-dialog').close();const node=$('messages').querySelector(`[data-key="${CSS.escape(d.id)}"]`);node?.remove();renderMessages();});
 events.addEventListener('chat_cleared',e=>{applyChatCleared(JSON.parse(e.data),true);});
 events.addEventListener('session_ending',e=>{const d=JSON.parse(e.data);if(chat&&d.sessionId&&chat.sessionId&&d.sessionId!==chat.sessionId)return;messages.clear();canLoadOlder=false;if($('clear-dialog').open)$('clear-dialog').close();if($('image-dialog').open)$('image-dialog').close();renderMessages(true);toast('Главное устройство завершает чат. История очищается у всех устройств.');});
 events.addEventListener('devices',e=>{devices=JSON.parse(e.data);renderDevices();});
 events.addEventListener('pair_request',e=>{if(me?.host){sync();toast('Новый запрос на подключение');if(!$('settings-dialog').open)openSettings();}});
 events.addEventListener('pairing',()=>{if(me?.host)sync();});
 events.addEventListener('pair_decided',()=>{if(me?.host)sync();});
 events.addEventListener('chat_invitation',()=>{refreshInvitations();toast('Новое приглашение в группу');});
 events.addEventListener('chat_invitation_responded',()=>{refreshInvitations();refreshChats();});
 events.addEventListener('chat_member_joined',()=>{refreshChats();refreshInvitations();});
 events.addEventListener('chat_member_left',()=>{refreshChats();refreshInvitations();});
 events.addEventListener('revoked',()=>{showJoin();toast('Доступ устройства отозван на главном устройстве');});
}
$('forget-offline').onclick=async()=>{const stale=devices.filter(d=>!d.host&&!d.online);if(!stale.length)return;if(!confirm(`Забыть ${stale.length} неактивных устройств? Для нового входа им снова понадобится код.`))return;try{for(const device of stale)await api(`/api/host/devices/${device.id}`,'DELETE');toast('Неактивные устройства забыты');await sync();}catch(e){toast(e.message);}};
$('clear-events-button').onclick=clearConnectionLog;
function renderConnection(){
 $('connection-dot').className=`status-dot ${online?'online':'offline'}`;
 const n=devices.filter(d=>d.online).length;
 $('connection-text').textContent=online?`${n} ${n===1?'устройство':n<5?'устройства':'устройств'} в сети`:'Нет связи с компьютером';
 $('connection-banner').hidden=online;updateButtons();
}
function deviceIcon(d){if(/android|телефон|iphone|pixel|galaxy/i.test(d.name))return 'phone';return d.host||/компьютер|ноутбук|pc|mac|desktop/i.test(d.name)?'monitor':'phone';}
function renderDevices(){
 if(!me)return;const current=devices.find(d=>d.id===me.id);if(current)me.name=current.name;
 const ordered=[...devices].sort((a,b)=>(b.online?1:0)-(a.online?1:0)||String(b.lastSeen||'').localeCompare(String(a.lastSeen||''))||String(a.name).localeCompare(String(b.name),'ru'));
 $('device-count').textContent=ordered.length;$('settings-count').textContent=ordered.length;
 $('profile-name').textContent=me.name;$('profile-initial').textContent=me.name.slice(0,1).toUpperCase();
 const list=$('device-list');const settings=$('settings-devices');list.replaceChildren();settings.replaceChildren();
 for(const d of ordered){
  const row=el('div','device-row');row.append(icon(deviceIcon(d)));const detail=el('div','device-detail');detail.append(el('strong','',d.name));const small=el('small');const dot=el('span',`small-dot ${d.online?'online':''}`);dot.style.width=dot.style.height='10px';dot.style.backgroundColor=d.online?'#52a374':'#e0564b';small.append(dot,document.createTextNode(deviceStatus(d)));detail.append(small);row.append(detail);list.append(row);
  const item=el('div','settings-device');item.append(icon(deviceIcon(d)));const info=el('div','device-detail');info.append(el('strong','',d.name),el('small','',`${d.host?'Главное устройство':d.online?'В сети':'Не в сети'}${d.id===me.id?' · Вы':''}${d.lastSeen&&!d.online?' · '+new Date(d.lastSeen).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):''}`));item.append(info);
  if(me.host&&!d.host){const b=el('button','revoke','Отключить');b.type='button';b.onclick=async()=>{if(!confirm(`Отозвать доступ устройства «${d.name}»? Для нового входа понадобится код.`))return;try{await api(`/api/host/devices/${d.id}`,'DELETE');toast('Доступ отозван');await sync();}catch(e){toast(e.message);}};item.append(b);}settings.append(item);
 }
 $('sidebar-connect').hidden=!me.host;$('connect-button').hidden=!me.host;const stale=me.host?ordered.filter(d=>!d.host&&!d.online):[];$('forget-offline').hidden=!stale.length;$('forget-offline').textContent=`Забыть неактивные устройства (${stale.length})…`;renderConnection();
}
function deviceStatus(d){if(d.id===me?.id)return 'Это устройство';if(d.online)return 'В сети';return d.lastSeen?`Не в сети · ${new Date(d.lastSeen).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}`:'Не в сети';}
function renderMessages(forceBottom=false){
 const area=$('scroll-area');const atBottom=area.scrollHeight-area.scrollTop-area.clientHeight<100;const all=[...messages.values()].sort((a,b)=>a.seq-b.seq);const query=$('search').value.trim().toLocaleLowerCase('ru');
 const shown=all.filter(m=>(filter!=='media'||m.file&&(/^(image|video)\//.test(m.file.mime)||m.fileMeta&&/^(image|video)\//.test(m.fileMeta.mime)))&&(!query||`${m.plain??m.text} ${m.file?.name||''} ${m.fileMeta?.name||''} ${m.deviceName}`.toLocaleLowerCase('ru').includes(query)));
 $('empty').hidden=all.length>0||!!query||filter==='media';$('no-results').hidden=shown.length>0||!$('empty').hidden;$('no-results').textContent=filter==='media'&&!query?'Здесь появятся ваши фото и видео':'Ничего не найдено среди загруженных сообщений';$('load-older').hidden=!canLoadOlder;
 const target=$('messages');const existing=new Map([...target.children].map(n=>[n.dataset.key,n]));const desired=[];let day='';
 for(const m of shown){const date=new Date(m.created);const label=date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:date.getFullYear()===new Date().getFullYear()?undefined:'numeric'});if(day!==label){const key=`day-${m.seq}`;const node=existing.get(key)||el('div','day-label',label);node.dataset.key=key;desired.push(node);day=label;}const node=existing.get(m.id)||renderMessage(m);node.dataset.key=m.id;desired.push(node);}
 const keep=new Set(desired);for(const child of [...target.children])if(!keep.has(child))child.remove();desired.forEach((node,i)=>{if(target.children[i]!==node)target.insertBefore(node,target.children[i]||null);});if(atBottom||forceBottom)area.scrollTop=area.scrollHeight;
}
function renderMessage(m){
 const own=m.deviceId===me?.id;const row=el('article',`message-row ${own?'own':''}`);row.dataset.id=m.id;row.append(el('span','message-avatar',m.deviceName.slice(0,1).toUpperCase()));const content=el('div','message-content');content.append(el('div','message-author',own?'Вы':m.deviceName));const bubble=el('div','bubble');
 if(m.plain||m.text)bubble.append(el('p','message-text',m.plain??m.text));
 if(m.file){const f=m.file;
  if(m.encrypted){const meta=m.fileMeta||{};const detail=el('div','file-details');const i=el('span','file-icon');i.append(icon('file'));detail.append(i);const info=el('div','file-info');info.append(el('div','file-name',meta.name||'Зашифрованный файл'),el('div','file-size',meta.size?`${sizeText(meta.size)} · E2E`:'E2E'));const download=el('button','file-download');download.type='button';download.title='Расшифровать и скачать';download.setAttribute('aria-label','Расшифровать и скачать файл');download.append(icon('download'));download.onclick=async()=>{download.disabled=true;download.classList.add('downloading');showDownloadToast(meta.name||'Файл','Расшифровываем…');try{const key=chatKeys.get(activeChatId);const blob=await decryptPrivateFile(m,key,chatMeta(),percent=>setDownloadProgress(percent,'Расшифровываем…'));saveBlob(blob,meta.name||'file');finishDownloadToast(`Сохранено · ${sizeText(blob.size)}`);}catch(e){finishDownloadToast(e.message,true);}finally{download.disabled=false;download.classList.remove('downloading');}};detail.append(info,download);bubble.append(detail);
  }else{const url=`/files/${f.id}`;
   if(f.mime.startsWith('image/')){const b=el('button','media-button');b.type='button';b.setAttribute('aria-label',`Открыть ${f.name}`);const img=el('img','media-preview');img.src=url;img.alt=f.name;img.loading='lazy';b.append(img);b.onclick=()=>{$('full-image').src=url;$('full-image').alt=f.name;$('full-image-download').href=`${url}?download`;$('full-image-download').download=f.name;$('image-dialog').showModal();};bubble.append(b);}
   if(f.mime.startsWith('video/')){const video=el('video','media-preview');video.controls=true;video.preload='metadata';video.playsInline=true;video.src=url;video.setAttribute('aria-label',f.name);bubble.append(video);}
   const detail=el('div','file-details');if(f.mime==='application/octet-stream'){const i=el('span','file-icon');i.append(icon('file'));detail.append(i);}const info=el('div','file-info');info.append(el('div','file-name',f.name),el('div','file-size',`${sizeText(f.size)} · Оригинал`));const download=el('a','file-download');download.href=`${url}?download`;download.download=f.name;download.title='Скачать оригинал';download.setAttribute('aria-label',`Скачать ${f.name}`);download.append(icon('download'));download.addEventListener('click',()=>beginDirectDownload(f.name));detail.append(info,download);bubble.append(detail);
  }
 }
 const footer=el('div','message-footer');if(m.plain||m.text){const c=el('button','message-copy');c.title='Скопировать текст';c.setAttribute('aria-label','Скопировать текст');c.append(icon('copy'));c.onclick=()=>copy(m.plain??m.text);footer.append(c);}if(own||me?.host){const d=el('button','message-delete');d.title='Удалить сообщение';d.setAttribute('aria-label','Удалить сообщение');d.append(icon('trash'));d.onclick=()=>openDeleteDialog(m);footer.append(d);}const time=el('time','',new Date(m.created).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));time.dateTime=m.created;footer.append(time);if(own){const check=icon('check');check.setAttribute('aria-label','Сохранено на компьютере');footer.append(check);}bubble.append(footer);content.append(bubble);row.append(content);return row;
}
function addFiles(files){
 for(const f of files){if(queue.length>=20){toast('За один раз можно добавить до 20 файлов');break;}if(f.size>maxFile||!f.size){toast(`«${f.name}»: нужен файл от 1 байта до 512 МБ`);continue;}queue.push({id:uuid(),file:f,progress:0,status:'ready'});}renderQueue();updateButtons();
}
function renderQueue(){const list=$('attachment-list');list.replaceChildren();list.hidden=!queue.length;for(const item of queue){const row=el('div',`attachment-item ${item.status==='error'?'failed':''}`);row.append(icon(item.file.type.startsWith('image/')?'image':item.file.type.startsWith('video/')?'play':'file'));const info=el('div','attachment-info');info.append(el('div','attachment-name',item.file.name),el('div','attachment-status',item.status==='error'?'Не отправлен · нажмите отправить снова':item.status==='uploading'?`Передаём ${item.progress}%`:`${sizeText(item.file.size)} · Готов к отправке`));if(item.status==='uploading'){const progress=el('progress');progress.max=100;progress.value=item.progress;info.append(progress);}row.append(info);if(item.status!=='uploading'){const remove=el('button','icon-button');remove.setAttribute('aria-label',`Убрать ${item.file.name}`);remove.append(icon('close'));remove.disabled=sending;remove.onclick=()=>{queue=queue.filter(x=>x.id!==item.id);renderQueue();updateButtons();};row.append(remove);}list.append(row);}}
function updateButtons(){$('send-button').disabled=sending||(!$('message-input').value.trim()&&!queue.length);$('attach-button').disabled=sending||chatMeta()?.type==='group';}
function upload(item){return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',`/api/files?name=${encodeURIComponent(item.file.name)}&requestId=${item.id}`);xhr.setRequestHeader('X-Ryadom','1');xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.timeout=30*60*1000;item.status='uploading';renderQueue();xhr.upload.onprogress=e=>{if(e.lengthComputable){item.progress=Math.round(e.loaded/e.total*100);renderQueue();}};xhr.onload=()=>{let data;try{data=JSON.parse(xhr.responseText);}catch{reject(new Error('Не удалось получить подтверждение передачи'));return;}if(xhr.status>=200&&xhr.status<300)resolve(data);else reject(new Error(data.error||'Передача не удалась'));};xhr.onerror=()=>reject(new Error('Связь прервалась. Проверьте домашнюю сеть и повторите отправку'));xhr.ontimeout=()=>reject(new Error('Передача заняла слишком долго. Попробуйте ещё раз'));xhr.send(item.file);});}
async function uploadPrivate(item,room){
 const key=await ensurePrivateV2Key(room,'file');
 const peer=peerOf(room);if(!peer)throw new Error('Не найден второй участник диалога');
 const chunkSize=4*1024*1024;const chunkCount=Math.ceil(item.file.size/chunkSize);
 if(!chunkCount||chunkCount>128)throw new Error('Файл больше 512 МБ');
 const requestId=item.id;
 const manifest={name:item.file.name,mime:item.file.type||'application/octet-stream',size:item.file.size,chunkSize,chunkCount};
 const manifestBox=await RyadomE2EE.encryptPrivateV2(key,JSON.stringify(manifest),privateV2Aad(room,requestId,me.id,peer.id,'file',requestId));
 const init=await api('/api/files/v2/init','POST',{chatId:room.id,requestId,manifest:JSON.stringify(manifestBox),chunkSize,chunkCount,plainSize:item.file.size});
 if(init.complete&&init.message){init.message.fileMeta=manifest;init.message.plain='';return init.message;}
 item.status='uploading';item.progress=0;renderQueue();
 for(let index=0;index<chunkCount;index++){
  const bytes=new Uint8Array(await item.file.slice(index*chunkSize,Math.min(item.file.size,(index+1)*chunkSize)).arrayBuffer());
  const box=await RyadomE2EE.encryptPrivateV2(key,bytes,privateV2Aad(room,requestId,me.id,peer.id,'file-chunk',requestId,index,chunkCount,0));
  const iv=RyadomE2EE.fromB64url(box.iv),ct=RyadomE2EE.fromB64url(box.ct);const payload=new Uint8Array(iv.length+ct.length);payload.set(iv);payload.set(ct,iv.length);
  const response=await fetch(`/api/files/v2/${encodeURIComponent(init.uploadId)}/chunks/${index}`,{method:'PUT',headers:{'X-Ryadom':'1','Content-Type':'application/octet-stream'},body:payload});
  if(!response.ok){let message='Передача не удалась';try{const error=await response.json();message=error.error||message;}catch{}throw new Error(message);}
  item.progress=Math.round((index+1)/chunkCount*100);renderQueue();
 }
 const data=await api(`/api/files/v2/${encodeURIComponent(init.uploadId)}/complete`,'POST',{});
 data.fileMeta=manifest;data.plain='';return data;
}
async function decryptPrivateFile(message,key,room,onProgress){
 const meta=message.fileMeta;if(!meta||!message.file)throw new Error('Нет зашифрованного файла');
 if(Number(message.e2eeVersion)>=2){
  if(!room||room.type!=='private')throw new Error('Нет личного чата');
  const v2=await ensurePrivateV2Key(room,'file');const peer=peerOf(room);
  const recipient=message.recipientDeviceId||(message.deviceId===me.id?peer?.id:me.id);
  const parts=[];
  for(let index=0;index<meta.chunkCount;index++){
   const response=await fetch(`/api/files/v2/${encodeURIComponent(message.file.id)}/chunks/${index}`);if(!response.ok)throw new Error('Файл недоступен');
   const raw=new Uint8Array(await response.arrayBuffer());if(raw.length<17)throw new Error('Чанк повреждён');
   const aad=privateV2Aad(room,message.requestId,message.deviceId,recipient,'file-chunk',message.requestId,index,meta.chunkCount,0);
   const box={v:2,alg:'A256GCM',iv:RyadomE2EE.b64url(raw.subarray(0,12)),ct:RyadomE2EE.b64url(raw.subarray(12))};
   parts.push(await RyadomE2EE.decryptPrivateV2(v2,box,aad));
  }
  return new Blob(parts,{type:meta.mime||'application/octet-stream'});
 }
 const response=await fetch(`/files/${encodeURIComponent(message.file.id)}`);if(!response.ok)throw new Error('Файл недоступен');
 const bytes=new Uint8Array(await response.arrayBuffer());const plain=await RyadomE2EE.decryptBytes(key,meta.iv,bytes);if(onProgress)onProgress(100);
 return new Blob([plain],{type:meta.mime||'application/octet-stream'});
}
function openDeleteDialog(message){
 deleteTarget=message;
 $('delete-summary').textContent=message.file?`Сообщение и вложение «${message.file.name}» будут удалены у всех устройств.`:'Сообщение будет удалено у всех устройств.';
 $('delete-dialog').showModal();
}
async function deleteMessage(){
 const message=deleteTarget;if(!message)return;
 const button=$('delete-confirm');button.disabled=true;let done=false;
 try{
  const result=await api(`/api/messages/${encodeURIComponent(message.id)}`,'DELETE');
  stateGeneration++;messages.delete(message.id);if(chat){chat.revision=Math.max(chat.revision??0,result.revision??0);chat.deletionRevision=Math.max(chat.deletionRevision??0,result.deletionRevision??0);}
  if(message.file&&$('full-image').src.includes(message.file.id)&&$('image-dialog').open)$('image-dialog').close();
  $('delete-dialog').close();renderMessages();toast(result.freedBytes?`Удалено, освобождено ${sizeText(result.freedBytes)}`:'Сообщение удалено');done=true;
 }catch(e){toast(e.message);}
 finally{button.disabled=false;if(done)deleteTarget=null;}
}
async function openClearDialog(){
 if(!me?.host)return;
 try{
  const preview=await api('/api/chat/clear/preview');clearRevision=preview.revision;clearOperationId=uuid();
  $('clear-summary').textContent=`Будет удалено ${preview.activeMessages} сообщений и ${preview.activeFiles} файлов (${sizeText(preview.bytes)}). Незавершённых передач: ${preview.tempFiles}.`;
  $('clear-dialog').showModal();
 }catch(e){toast(e.message);}
}
function clearResultText(result){return result.cleanupPending?`История очищена, но не все файлы удалены (${sizeText(result.freedBytes||0)}). Повторите очистку позже.`:`История и файлы очищены. Освобождено ${sizeText(result.freedBytes||0)}.`;}
function finishClearUi(result){const operation=result.operationId||'';if($('clear-dialog').open)$('clear-dialog').close();if($('image-dialog').open)$('image-dialog').close();if(!operation||operation!==lastClearNoticeOperation){lastClearNoticeOperation=operation||null;toast(clearResultText(result));}}
function applyChatCleared(result,fromEvent=false){
 if(!result)return false;
 if(chat&&result.sessionId&&chat.sessionId&&result.sessionId!==chat.sessionId)return false;
 const operation=result.operationId||'';
 if(operation&&operation===lastClearOperationId)return false;
 if(!chat){lastClearOperationId=operation||null;finishClearUi(result);return false;}
 if(typeof result.deletionRevision==='number')chat.deletionRevision=Math.max(chat.deletionRevision??0,result.deletionRevision);
 const stale=(result.epoch??0)<chat.epoch||(result.revision??0)<chat.revision;
 lastClearOperationId=operation||null;
 if(stale){finishClearUi(result);return false;}
 stateGeneration++;messages.clear();canLoadOlder=false;
 chat={...chat,revision:result.revision??chat.revision,deletionRevision:result.deletionRevision??chat.deletionRevision??0,epoch:result.epoch??chat.epoch};
 clearOperationId=null;
 finishClearUi(result);
 renderMessages(true);
 return true;
}
async function clearChat(){
 const button=$('clear-confirm');button.disabled=true;const operationId=clearOperationId||uuid();clearOperationId=operationId;
 try{
  const result=await api('/api/chat/clear','POST',{confirm:true,revision:clearRevision,operationId});
  applyChatCleared(result);
 }catch(e){
  $('clear-dialog').close();
  toast(e.status===409?'История изменилась. Откройте очистку и подтвердите снова.':e.message);
 }
 finally{button.disabled=false;}
}
$('delete-confirm').onclick=deleteMessage;$('delete-cancel').onclick=()=>$('delete-dialog').close();$('delete-cancel-x').onclick=()=>$('delete-dialog').close();
$('header-clear-chat-button').onclick=openClearDialog;$('clear-chat-button').onclick=openClearDialog;$('clear-confirm').onclick=clearChat;$('clear-cancel').onclick=()=>$('clear-dialog').close();$('clear-cancel-x').onclick=()=>$('clear-dialog').close();
$('downloads-button').onclick=()=>{if(window.ryadom&&typeof window.ryadom.openDownloads==='function')window.ryadom.openDownloads();else toast('Папка загрузок доступна в приложении BesideBox для Windows или Android');};
let pendingText=null;
$('message-form').onsubmit=async e=>{e.preventDefault();if(sending)return;const input=$('message-input');const text=input.value.trim();if(!text&&!queue.length)return;sending=true;updateButtons();
 try{if(text){if(!pendingText||pendingText.text!==text||pendingText.chatId!==activeChatId){const room=chatMeta();const out={text,requestId:uuid(),chatId:activeChatId};if(room?.type==='private'){const key=await ensurePrivateV2Key(room);const peer=peerOf(room);const aad=privateV2Aad(room,out.requestId,me.id,peer.id,'text');out.text=JSON.stringify(await RyadomE2EE.encryptPrivateV2(key,text,aad));out.encrypted=true;out.e2eeVersion=2;out.contentType='text';}else if(room?.type==='group'){const envelope=await encryptGroupText(room,text,out.requestId);out.text=JSON.stringify(envelope);out.encrypted=true;}pendingText=out;}const m=await api('/api/messages','POST',pendingText);if(m.encrypted&&activeChatId!=='legacy'){try{if(chatMeta()?.type==='group')await decryptGroupMessage(m,chatMeta());else await decryptPrivateMessage(m,chatKeys.get(activeChatId),chatMeta());}catch{}}messages.set(m.id,m);pendingText=null;if(input.value.trim()===text)input.value='';input.style.height='auto';renderMessages(true);}if(queue.length&&chatMeta()?.type==='private'){const room=chatMeta();for(const item of [...queue]){try{const m=await uploadPrivate(item,room);messages.set(m.id,m);queue=queue.filter(x=>x.id!==item.id);renderMessages(true);renderQueue();}catch(e){item.status='error';renderQueue();throw e;}}}else if(queue.length&&chatMeta()?.type==='group'){toast('Вложения в группах появятся в следующем обновлении');queue=[];renderQueue();}else for(const item of [...queue]){try{const m=await upload(item);messages.set(m.id,m);queue=queue.filter(x=>x.id!==item.id);renderMessages(true);renderQueue();}catch(e){item.status='error';renderQueue();throw e;}}}catch(e){toast(e.message||'Не удалось отправить. Проверьте соединение');}finally{sending=false;renderQueue();updateButtons();input.focus();}
};
$('message-input').oninput=()=>{const t=$('message-input');t.style.height='auto';t.style.height=`${Math.min(t.scrollHeight,140)}px`;updateButtons();};
$('message-input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();$('message-form').requestSubmit();}};
$('message-input').onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();addFiles(e.clipboardData.files);}};
$('attach-button').onclick=()=>$('file-input').click();$('file-input').onchange=()=>{addFiles($('file-input').files);$('file-input').value='';};
let dragCount=0;document.addEventListener('dragenter',e=>{if(me&&e.dataTransfer.types.includes('Files')){e.preventDefault();dragCount++;$('drop-overlay').hidden=false;}});document.addEventListener('dragleave',()=>{if(--dragCount<=0){dragCount=0;$('drop-overlay').hidden=true;}});document.addEventListener('dragover',e=>{if(me&&e.dataTransfer.types.includes('Files'))e.preventDefault();});document.addEventListener('drop',e=>{if(!me)return;e.preventDefault();dragCount=0;$('drop-overlay').hidden=true;if(!sending)addFiles(e.dataTransfer.files);});
$('join-form').onsubmit=async e=>{e.preventDefault();$('join-error').textContent='';$('join-pending').hidden=true;$('join-button').disabled=true;try{const identity=nativeIdentity()||{};const deviceName=$('device-name').value.trim();rememberDeviceName(deviceName);const pending=await api('/api/pair','POST',{name:deviceName,code:$('pair-code').value,protocol:6,...identity});if(pending&&pending.pending){$('join-pending').hidden=false;$('join-button').textContent='Ожидаем подтверждения…';const deadline=Date.now()+120000;let approved=false;while(Date.now()<deadline){await new Promise(r=>setTimeout(r,1000));const r=await fetch('/api/pair/status?requestId='+encodeURIComponent(pending.requestId));if(r.status===200){approved=true;break;}if(r.status===202)continue;let msg='Подключение не подтверждено';try{const d=await r.json();msg=d.error||msg;}catch{}throw new Error(msg);}if(!approved)throw new Error('Главное устройство не подтвердило подключение. Попробуйте снова.');}try{localStorage.removeItem('ryadom-left-device');}catch{}const data=await api('/api/state');applyState(data);connectEvents();await saveTrustRoster();$('pair-code').value='';}catch(e){$('join-error').textContent=e.message==='Failed to fetch'?'Нет связи. Проверьте домашнюю сеть и главное устройство.':e.message;}finally{$('join-button').disabled=false;$('join-button').textContent='Подключиться';$('join-pending').hidden=true;}};
$('pair-code').oninput=()=>{const s=$('pair-code').value.replace(/\D/g,'').slice(0,8);$('pair-code').value=s.length>4?`${s.slice(0,4)} ${s.slice(4)}`:s;};
function setFilter(next){filter=next;$('tab-all').classList.toggle('active',next==='all');$('tab-media').classList.toggle('active',next==='media');$('tab-all').setAttribute('aria-pressed',next==='all');$('tab-media').setAttribute('aria-pressed',next==='media');renderMessages(true);}
$('tab-all').onclick=()=>setFilter('all');$('all-room').onclick=()=>{setFilter('all');switchChat('legacy');};$('tab-media').onclick=()=>setFilter('media');
$('new-private-chat').onclick=openPrivateDialog;$('private-cancel').onclick=()=>$('private-dialog').close();$('private-cancel-x').onclick=()=>$('private-dialog').close();$('new-group-chat').onclick=openGroupDialog;$('group-cancel').onclick=()=>$('group-dialog').close();$('group-cancel-x').onclick=()=>$('group-dialog').close();$('group-create').onclick=createGroup;
$('invitations-close').onclick=()=>$('invitations-dialog').close();$('open-invitations').onclick=openInvitations;
$('group-members-button').onclick=openMembersDialog;$('members-close').onclick=()=>$('members-dialog').close();$('members-invite').onclick=openInviteDialog;$('members-leave').onclick=leaveGroup;$('invite-cancel').onclick=()=>$('invite-dialog').close();$('invite-cancel-x').onclick=()=>$('invite-dialog').close();$('invite-send').onclick=sendGroupInvites;
$('safety-confirm').onclick=()=>{const room=chatMeta($('safety-dialog').dataset.chatId);if(room)markSafetyConfirmed(room);else $('safety-dialog').close();};$('safety-later').onclick=()=>$('safety-dialog').close();$('safety-close').onclick=()=>$('safety-dialog').close();$('safety-copy').onclick=()=>copy($('safety-number').textContent);$('e2ee-label').onclick=()=>{const room=chatMeta();if(room&&room.type==='private')showSafetyDialog(room);};
$('search-toggle').onclick=()=>{$('search-bar').hidden=!$('search-bar').hidden;if(!$('search-bar').hidden)$('search').focus();else{$('search').value='';renderMessages();}};$('search-close').onclick=()=>{$('search-bar').hidden=true;$('search').value='';renderMessages();};$('search').oninput=()=>renderMessages();
$('load-older').onclick=async()=>{const a=$('scroll-area');const before=Math.min(...[...messages.values()].map(m=>m.seq));const previous=a.scrollHeight;const generation=stateGeneration;$('load-older').disabled=true;try{const page=await api(`/api/messages?before=${before}&chatId=${encodeURIComponent(activeChatId)}`);if(generation!==stateGeneration)return;const room=chatMeta();for(const m of page){if(m.encrypted){try{if(room?.type==='group')await decryptGroupMessage(m,room);else await decryptPrivateMessage(m,chatKeys.get(activeChatId),room);}catch{m.plain='Не удалось расшифровать сообщение';}}messages.set(m.id,m);}canLoadOlder=page.length===100;renderMessages();a.scrollTop+=a.scrollHeight-previous;}catch(e){toast(e.message);}finally{$('load-older').disabled=false;}};
function eventName(type){return {host_login:'вход главного',pair_request:'запрос на подключение',pair_approved:'подключение подтверждено',pair_rejected:'подключение отклонено',device_revoked:'устройство отозвано',logout:'выход',logout_all:'выход на всех'}[type]||type;}
function renderPending(){const section=$('pending-section');if(!section)return;const host=!!me?.host;section.hidden=!host||!pendingRequests.length;if(section.hidden)return;const list=$('pending-list');list.replaceChildren();for(const p of pendingRequests){const row=el('div','settings-device');const info=el('div','device-detail');info.append(el('strong','',p.name),el('small','',`${p.ip} · ${new Date(p.created).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}`));row.append(info);const ok=el('button','button secondary','Подтвердить');ok.type='button';ok.onclick=async()=>{ok.disabled=true;try{await api('/api/host/pair/approve','POST',{requestId:p.requestId});toast('Устройство подключено');await sync();}catch(e){toast(e.message);ok.disabled=false;}};const no=el('button','text-button danger','Отклонить');no.type='button';no.onclick=async()=>{try{await api('/api/host/pair/reject','POST',{requestId:p.requestId});await sync();}catch(e){toast(e.message);}};row.append(ok,no);list.append(row);}}
async function renderHostSecurity(){if(!me)return;const host=!!me.host;$('host-security').hidden=!host;if(!host)return;$('tls-fingerprint').textContent=fingerprint||'ещё не сформирован';$('storage-info').textContent=storage?`Занято ${sizeText(storage.usedBytes)} из ${sizeText(storage.totalBytes)}`:' ';try{const data=await api('/api/host/events');const box=$('host-events');box.replaceChildren();if(!data.events.length)box.append(el('p','field-hint','Журнал пуст.'));for(const ev of data.events.slice(0,12)){box.append(el('div','field-hint',`${new Date(ev.created).toLocaleString('ru-RU')} · ${eventName(ev.type)}${ev.detail?' · '+ev.detail:''}`));}$('clear-events-button').hidden=!data.events.length;}catch{$('clear-events-button').hidden=true;}try{const p=await api('/api/chat/clear/preview');$('chat-stats').textContent=`${p.activeMessages} сообщений · ${p.activeFiles} файлов · ${sizeText(p.bytes)}`;}catch{$('chat-stats').textContent='Не удалось получить размер истории';}}
async function clearConnectionLog(){if(!confirm('Очистить журнал подключений? Сообщения и настройки останутся на месте.'))return;try{const result=await api('/api/host/events','DELETE');toast(`Журнал очищен: ${result.cleared} записей`);await renderHostSecurity();}catch(e){toast(e.message);}}
function renderPairing(){if(!pairing)return;const seconds=Math.max(0,Math.ceil((pairing.expires-Date.now())/1000));$('pairing-code').textContent=seconds?`${pairing.code.slice(0,4)} ${pairing.code.slice(4)}`:'•••• ••••';$('pairing-expiry').textContent=seconds?`Действует ещё ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'Подключение закрыто';$('copy-code').disabled=!seconds;$('disable-pairing').hidden=!seconds;}
async function checkUpdatesFromApp(){const bridge=window.ryadom;if(!bridge||typeof bridge.checkUpdates!=='function'){toast('Проверка обновлений доступна в приложении BesideBox');return;}$('update-status').textContent='Проверяем обновления…';bridge.checkUpdates();setTimeout(()=>{if($('update-status').textContent==='Проверяем обновления…')$('update-status').textContent='Проверка выполняется в фоновом режиме.';},4000);}
async function openSettings(){try{await sync();if(!me)return;$('pairing-section').hidden=!me.host;$('client-info').hidden=me.host;$('logout-button').hidden=me.host;$('stop-button').hidden=!me.host;$('tls-state').hidden=me.host;$('tls-state').textContent=tlsEnabled?'Соединение с главным защищено (TLS)':'Соединение с главным без шифрования. Обновите главное устройство.';$('rename-input').value=me.name;$('server-addresses').replaceChildren();$('no-address').hidden=addresses.length>0;for(const address of addresses){const row=el('div','server-address');row.append(el('code','',address));const c=el('button','icon-button');c.append(icon('copy'));c.setAttribute('aria-label','Скопировать адрес');c.onclick=()=>copy(address);row.append(c);$('server-addresses').append(row);}renderPairing();renderPending();renderHostSecurity();clearInterval(expiryTimer);expiryTimer=setInterval(renderPairing,1000);$('settings-dialog').showModal();}catch(e){toast(e.message);}}
for(const id of ['sidebar-connect','connect-button','profile-button','mobile-settings'])$(id).onclick=openSettings;
$('close-settings').onclick=()=>$('settings-dialog').close();$('settings-dialog').addEventListener('close',()=>clearInterval(expiryTimer));$('check-updates-button').onclick=checkUpdatesFromApp;
$('new-code').onclick=async()=>{try{pairing=await api('/api/host/pairing','POST',{enabled:true});renderPairing();toast('Новый код готов');}catch(e){toast(e.message);}};
$('disable-pairing').onclick=async()=>{try{pairing=await api('/api/host/pairing','POST',{enabled:false});renderPairing();}catch(e){toast(e.message);}};
$('copy-code').onclick=()=>copy(pairing.code);
$('rename-form').onsubmit=async e=>{e.preventDefault();try{const deviceName=$('rename-input').value.trim();await api('/api/device','PATCH',{name:deviceName});rememberDeviceName(deviceName);await sync();toast('Имя сохранено');}catch(e){toast(e.message);}};
$('logout-button').onclick=async()=>{if(!confirm('Выйти из чата на этом устройстве? Для входа понадобится новый код.'))return;const button=$('logout-button');button.disabled=true;try{await Promise.race([api('/api/logout','POST',{}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),3000))]);}catch(e){toast('Главное устройство недоступно. Вы вышли локально.');}finally{try{const id=nativeIdentity()?.deviceId;if(id)localStorage.setItem('ryadom-left-device',id);}catch{}showJoin();button.disabled=false;}};
$('logout-all').onclick=async()=>{if(!confirm('Выйти на всех устройствах и вернуться к выбору главного? Текущий чат закроется, история будет очищена у всех. Продолжить?'))return;try{await api('/api/host/logout-all','POST',{});events?.close();$('settings-dialog').close();try{await api('/api/local/choose-role','POST',{});toast('Открываем выбор главного устройства…');}catch{if(window.ryadom&&typeof window.ryadom.chooseRole==='function'){window.ryadom.chooseRole();toast('Открываем выбор главного устройства…');}else showJoin();}}catch(e){toast(e.message);}};
$('change-role-button').onclick=async()=>{if(!confirm('Вернуться к выбору главного устройства? Текущий чат закроется, история будет очищена у всех. Продолжить?'))return;try{await api('/api/local/choose-role','POST',{});events?.close();$('settings-dialog').close();toast('Открываем выбор главного устройства…');}catch(e){toast(e.message);}};
$('stop-button').onclick=async()=>{if(!confirm('Выключить чат? Другие устройства потеряют соединение. История текущего чата будет очищена у всех. Продолжить?'))return;try{await api('/api/host/stop','POST',{});events?.close();const box=el('main','stopped');box.append(el('h1','','До встречи.'),el('p','','Чат выключен. История очищена. Чтобы продолжить, запустите BesideBox на компьютере.'));document.body.replaceChildren(box);}catch(e){toast(e.message);}};
$('close-image').onclick=()=>$('image-dialog').close();$('image-dialog').addEventListener('close',()=>{$('full-image').removeAttribute('src');});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me)sync();});
window.addEventListener('online',()=>{if(me){connectEvents();sync();}});
let reconnectTimer=null;
function ensureReconnectLoop(){
 if(reconnectTimer)return;
 reconnectTimer=setInterval(()=>{
  if(!me)return;
  if(!online)sync();
  if(events&&events.readyState===EventSource.CLOSED)connectEvents();
 },4000);
}
ensureReconnectLoop();
(async()=>{try{const connect=new URLSearchParams(location.search).get('connect')==='1';const hash=new URLSearchParams(location.hash.slice(1));const token=hash.get('t');if(token){history.replaceState(null,'',location.pathname);await api('/api/host-login','POST',{token});}else await nativeAuth();applyState(await api('/api/state'));connectEvents();await saveTrustRoster();await applySavedDeviceName();if(connect)openSettings();}catch(e){showJoin();if(e.status!==401)$('join-error').textContent=e.message==='Failed to fetch'?'Нет связи с главным компьютером.':e.message;}})();

$('download-toast-close')?.addEventListener('click',()=>{clearTimeout(downloadToastTimer);const node=$('download-toast');if(node)node.hidden=true;});
$('full-image-download')?.addEventListener('click',()=>beginDirectDownload('Изображение'));
$('join-back')?.addEventListener('click',()=>{
 try{if(window.ryadom&&typeof window.ryadom.chooseRole==='function'){window.ryadom.chooseRole();return;}}catch{}
 try{if(window.chrome&&window.chrome.webview&&typeof window.chrome.webview.postMessage==='function'){window.chrome.webview.postMessage('chooseRole');return;}}catch{}
 toast('Выбор главного устройства доступен в приложении BesideBox');
});