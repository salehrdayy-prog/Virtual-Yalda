import { Room, RoomEvent, Track, VideoPresets, createLocalAudioTrack } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const roomId=new URLSearchParams(location.search).get("room")||"";
let room=null,mic=null,canSpeak=false,canManageSpeechRequests=false,canRestrictChat=false,canMuteGuests=false,canInviteToStage=false,chatEnabled=true,heartbeatTimer=null,stageQueueTimer=null,participantTimer=null,connected=false;
function status(message){$("assistantRoomStatus").textContent=message}
function validAccount(){try{const u=JSON.parse(localStorage.getItem("virtual_yalda_user")||"null");return Boolean(u&&u.id&&u.username&&u.role==="guest")}catch{return false}}
async function post(path,body={}){
 const response=await fetch(API+path,{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}



async function loadParticipants(){
 if(!connected)return;
 try{
  const response=await fetch(API+"/api/assistant/rooms/"+encodeURIComponent(roomId)+"/participants",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت مهمان‌ها ممکن نشد.");
  const root=$("assistantParticipantList");root.replaceChildren();$("assistantParticipantPanel").hidden=false;
  $("assistantParticipantStatus").textContent="مهمان‌های حاضر: "+data.participants.length;
  if(!data.participants.length){const empty=document.createElement("p");empty.textContent="مهمانی در اتاق نیست.";root.append(empty);return}
  data.participants.forEach(person=>{
   const row=document.createElement("div");row.className="assistant-stage-request";
   const name=document.createElement("strong");name.textContent=person.displayName||person.username||"مهمان";
   const state=document.createElement("span");state.className="assistant-room-meta";state.textContent=person.microphoneAllowed?"اجازه صحبت دارد":"شنونده";
   row.append(name,state);
   if(canMuteGuests&&person.microphoneAllowed){
    const mute=document.createElement("button");mute.type="button";mute.className="reject";mute.textContent="محدودکردن میکروفون";
    mute.addEventListener("click",()=>moderateGuest(person.accountId,"mute",mute));row.append(mute);
   }else if(canInviteToStage&&!person.microphoneAllowed){
    const invite=document.createElement("button");invite.type="button";invite.textContent="دعوت به صحبت";
    invite.addEventListener("click",()=>moderateGuest(person.accountId,"invite",invite));row.append(invite);
   }
   root.append(row);
  });
 }catch(error){$("assistantParticipantStatus").textContent=error.message||"فهرست مهمان‌ها در دسترس نیست."}
}
async function moderateGuest(accountId,action,button){
 button.disabled=true;
 try{
  const data=await post("/api/assistant/rooms/"+encodeURIComponent(roomId)+"/participants/"+encodeURIComponent(accountId)+"/"+action,{});
  $("assistantParticipantStatus").textContent=data.message||"تغییر دسترسی ثبت شد.";
  await loadParticipants();
 }catch(error){$("assistantParticipantStatus").textContent=error.message||"تغییر دسترسی مهمان ممکن نشد.";button.disabled=false}
}

function updateChatControl(){
 if(!canRestrictChat)return;
 $("assistantChatControl").hidden=false;
 $("assistantChatToggle").textContent=chatEnabled?"بستن چت مهمان‌ها":"بازکردن چت مهمان‌ها";
 $("assistantChatNotice").disabled=chatEnabled===false;
}
async function toggleGuestChat(){
 const enabled=!chatEnabled;
 const notice=$("assistantChatNotice").value.trim();
 if(!enabled&&notice.length<5){$("assistantChatStatus").textContent="برای بستن چت، پیام اطلاع‌رسانی حداقل ۵ نویسه‌ای بنویس.";return}
 const button=$("assistantChatToggle");button.disabled=true;
 try{
  const data=await post("/api/creator/rooms/"+encodeURIComponent(roomId)+"/chat-settings",{enabled,notice});
  chatEnabled=Boolean(data.chatEnabled);
  $("assistantChatStatus").textContent=chatEnabled?"چت مهمان‌ها فعال شد.":(data.pausedMessage||"چت مهمان‌ها بسته شد.");
  updateChatControl();
 }catch(error){$("assistantChatStatus").textContent=error.message||"تغییر وضعیت چت ممکن نشد."}
 finally{button.disabled=false}
}

async function loadStageRequests(){
 if(!connected||!canManageSpeechRequests)return;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/stage-requests",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت صف درخواست‌ها ممکن نشد.");
  const root=$("assistantStageList");root.replaceChildren();$("assistantStageRequestPanel").hidden=false;
  if(!data.requests.length){const empty=document.createElement("p");empty.textContent="درخواست در انتظاری وجود ندارد.";root.append(empty);return}
  data.requests.forEach(item=>{
   const row=document.createElement("div");row.className="assistant-stage-request";
   const name=document.createElement("strong");name.textContent=item.displayName||item.username||"مهمان";
   const accept=document.createElement("button");accept.type="button";accept.textContent="اجازه صحبت";accept.addEventListener("click",()=>handleStageDecision(item.id,"accepted",accept));
   const reject=document.createElement("button");reject.type="button";reject.className="reject";reject.textContent="رد درخواست";reject.addEventListener("click",()=>handleStageDecision(item.id,"rejected",reject));
   row.append(name,accept,reject);root.append(row);
  });
 }catch(error){$("assistantStageStatus").textContent=error.message||"صف درخواست‌ها در دسترس نیست."}
}
async function handleStageDecision(id,decision,button){
 button.disabled=true;
 try{
  const data=await post("/api/creator/rooms/"+encodeURIComponent(roomId)+"/stage-requests/"+encodeURIComponent(id)+"/decision",{decision});
  $("assistantStageStatus").textContent=data.message||"تصمیم ثبت شد.";await loadStageRequests();
 }catch(error){$("assistantStageStatus").textContent=error.message||"ثبت تصمیم ممکن نشد.";button.disabled=false}
}

function renderPeople(){
 if(!room)return;
 const root=$("assistantAudioPeople");root.replaceChildren();
 const people=[room.localParticipant,...room.remoteParticipants.values()];
 $("assistantParticipantCount").textContent="شرکت‌کنندگان حاضر: "+people.length;
 for(const person of people){
  const card=document.createElement("div");
  const speaking=Array.isArray(room.activeSpeakers)&&room.activeSpeakers.includes(person);
  card.className="assistant-person"+(speaking?" speaking":"");
  const avatar=document.createElement("span");avatar.className="assistant-avatar";avatar.textContent="🎙️";
  const name=document.createElement("strong");name.textContent=person.name||person.identity||"شرکت‌کننده";
  const micState=document.createElement("small");micState.textContent=person.isMicrophoneEnabled?"میکروفون روشن":"میکروفون خاموش";
  card.append(avatar,name,micState);root.append(card);
 }
}
function attach(track){
 const element=track.attach();
 if(track.kind==="video"){
  element.autoplay=true;element.playsInline=true;element.style.width="100%";element.style.maxHeight="440px";element.style.objectFit="contain";element.style.transform=track.source===Track.Source.Camera?"scaleX(-1)":"none";element.style.transformOrigin="center";
  $("assistantRoomStage").append(element);
 }else{element.autoplay=true;element.style.display="none";$("assistantRoomStage").append(element)}
}
function updateButtons(){
 $("assistantMicButton").disabled=!connected||!canSpeak;
 $("assistantMicButton").textContent=mic?"خاموش‌کردن میکروفون":"فعال‌کردن میکروفون";
 $("assistantLeaveButton").disabled=!connected;
}
async function heartbeat(){
 if(!connected)return;
 try{await post("/api/assistant/rooms/"+encodeURIComponent(roomId)+"/heartbeat")}
 catch(error){status(error.message||"ارتباط حضور مدیر کمکی قطع شد.");clearInterval(heartbeatTimer);heartbeatTimer=null}
}
async function connect(){
 if(!token()||!validAccount()){location.replace("index.html");return}
 if(!API||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)){status("شناسه اتاق یا نشانی سرور معتبر نیست.");return}
 status("در حال بررسی دسترسی مدیر کمکی...");
 try{
  const data=await post("/api/assistant/rooms/"+encodeURIComponent(roomId)+"/livekit-token");
  canSpeak=Boolean(data.permissions&&data.permissions.canSpeak);canManageSpeechRequests=Boolean(data.permissions&&data.permissions.canManageSpeechRequests);canRestrictChat=Boolean(data.permissions&&data.permissions.canRestrictChat);canMuteGuests=Boolean(data.permissions&&data.permissions.canMuteGuests);canInviteToStage=Boolean(data.permissions&&data.permissions.canInviteToStage);chatEnabled=Boolean(data.room.chatEnabled);
  $("assistantRoomTitle").textContent=data.room.title;
  $("assistantRoomMeta").textContent=(data.room.roomType==="audio"?"اتاق صوتی":"اتاق تصویری")+" · مدیر کمکی · ظرفیت "+data.room.capacity;
  if(!canSpeak)status("دسترسی شنونده داری؛ اجازه انتشار میکروفون برایت فعال نیست.");
  room=new Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:VideoPresets.h720.resolution}});
  room.on(RoomEvent.TrackSubscribed,attach);
  room.on(RoomEvent.ParticipantConnected,renderPeople);
  room.on(RoomEvent.ParticipantDisconnected,renderPeople);
  room.on(RoomEvent.ActiveSpeakersChanged,renderPeople);
  room.on(RoomEvent.TrackMuted,renderPeople);
  room.on(RoomEvent.TrackUnmuted,renderPeople);
  room.on(RoomEvent.Disconnected,()=>{
   connected=false;clearInterval(heartbeatTimer);heartbeatTimer=null;clearInterval(stageQueueTimer);stageQueueTimer=null;clearInterval(participantTimer);participantTimer=null;$("assistantStageRequestPanel").hidden=true;$("assistantParticipantPanel").hidden=true;
   status("اتصال اتاق قطع شد.");updateButtons();
  });
  status("در حال اتصال به اتاق...");
  await room.connect(data.serverUrl,data.token);
  connected=true;renderPeople();await heartbeat();heartbeatTimer=setInterval(heartbeat,20000);updateChatControl();if(canManageSpeechRequests){await loadStageRequests();stageQueueTimer=setInterval(loadStageRequests,5000)}if(canMuteGuests||canInviteToStage){await loadParticipants();participantTimer=setInterval(loadParticipants,5000)}
  $("assistantLeaveButton").disabled=false;
  status(canSpeak?"وارد اتاق شدی. میکروفون به‌صورت پیش‌فرض خاموش است.":"وارد اتاق شدی و فقط دسترسی شنیدن داری.");
  updateButtons();
 }catch(error){status(error.message||"ورود مدیر کمکی ممکن نشد.");if(room){await room.disconnect().catch(()=>{});room=null}}
}
async function toggleMic(){
 if(!room||!connected||!canSpeak)return;
 $("assistantMicButton").disabled=true;
 try{
  if(mic){await room.localParticipant.unpublishTrack(mic).catch(()=>{});mic.stop();mic=null;status("میکروفون خاموش شد.")}
  else{mic=await createLocalAudioTrack();await room.localParticipant.publishTrack(mic);status("میکروفون فعال شد.")}
  renderPeople();
 }catch(error){status("تغییر وضعیت میکروفون ممکن نشد: "+error.message);if(mic&&!mic.isPublished){mic.stop();mic=null}}
 finally{updateButtons()}
}
async function leave(){
 clearInterval(heartbeatTimer);heartbeatTimer=null;clearInterval(stageQueueTimer);stageQueueTimer=null;clearInterval(participantTimer);participantTimer=null;
 if(room)await room.disconnect().catch(()=>{});
 if(mic){mic.stop();mic=null}
 try{await post("/api/assistant/rooms/"+encodeURIComponent(roomId)+"/leave")}catch{}
 connected=false;updateButtons();status("از اتاق خارج شدی.");
}
$("assistantMicButton").addEventListener("click",toggleMic);
$("assistantChatToggle").addEventListener("click",toggleGuestChat);
$("assistantLeaveButton").addEventListener("click",leave);
window.addEventListener("pagehide",()=>{if(connected){fetch(API+"/api/assistant/rooms/"+encodeURIComponent(roomId)+"/leave",{method:"POST",keepalive:true,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:"{}"}).catch(()=>{})}});
if(!token()||!validAccount())location.replace("index.html");else connect();
