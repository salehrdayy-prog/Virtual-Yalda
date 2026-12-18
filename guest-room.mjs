import { Room, RoomEvent, Track, VideoPresets, createLocalAudioTrack, createLocalVideoTrack } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
function hasAccount(){try{const u=JSON.parse(localStorage.getItem("virtual_yalda_user")||"null");return Boolean(u&&u.id&&u.username&&u.role==="guest")}catch{return false}}
const roomId=new URLSearchParams(location.search).get("room")||"";
let room=null,roomType="audio",mic=null,camera=null,cameraFacingMode="user",heartbeatTimer=null,chatTimer=null,permissionTimer=null,hostStatusTimer=null,pollTimer=null,chatSeenIds=new Set(),joined=false,micAllowed=false,cameraAllowed=false,stageRequestPending=false,hostWasAway=false,endingFromServer=false,callStartedAt=0,callTimer=null,remoteAudioEnabled=true;
function status(message){$("guestStatus").textContent=message}

function renderRoomChat(messages){
 const box=$("roomChatMessages");if(!box)return;
 for(const item of messages||[]){
  const id=String(item.id||"");if(!id||chatSeenIds.has(id))continue;chatSeenIds.add(id);
  const article=document.createElement("article");article.className="room-chat-message";
  const name=document.createElement("strong");name.textContent=item.displayName||"مهمان";
  const body=document.createElement("span");body.textContent=item.messageText||"";
  article.append(name,body);box.append(article);while(box.children.length>100)box.firstElementChild.remove();
 }
 box.scrollTop=box.scrollHeight;
}
async function loadRoomChat(){
 if(!joined)return;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/chat",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"گفت‌وگوی اتاق در دسترس نیست.");
  $("roomChatPanel").hidden=false;
  $("roomChatInput").disabled=!data.chatEnabled;
  $("roomChatSend").disabled=!data.chatEnabled;
  $("roomChatNotice").textContent=data.chatEnabled?"چت اتاق فعال است.":(data.pausedMessage||"گفت‌وگو موقتاً توسط برگزارکننده بسته شده است.");
  renderRoomChat(data.messages||[]);
 }catch(error){$("roomChatNotice").textContent=error.message||"دریافت پیام‌ها ممکن نشد."}
}
async function sendRoomChat(event){
 event.preventDefault();const input=$("roomChatInput"),button=$("roomChatSend"),messageText=input.value.trim();
 if(!messageText||!joined)return;
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/chat",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify({messageText})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ارسال پیام ممکن نشد.");
  input.value="";renderRoomChat([data.message]);
 }catch(error){$("roomChatNotice").textContent=error.message||"ارسال پیام ممکن نشد."}
 finally{button.disabled=!joined}
}

function renderAudioParticipants(){const root=$("audioParticipants");if(!root||!room)return;root.replaceChildren();const people=[room.localParticipant,...room.remoteParticipants.values()];const count=$("audioParticipantCount");if(count)count.textContent="شرکت‌کنندگان حاضر: "+people.length;if(!people.length){const empty=document.createElement("span");empty.className="audio-empty";empty.textContent="هنوز کسی به گفت‌وگو نپیوسته است.";root.append(empty);return}for(const participant of people){const card=document.createElement("div");const speaking=Array.isArray(room.activeSpeakers)&&room.activeSpeakers.includes(participant);card.className="audio-person"+(speaking?" is-speaking":"");const avatar=document.createElement("div");avatar.className="audio-avatar";avatar.textContent="🎙️";const name=document.createElement("span");name.className="audio-person-name";name.textContent=participant.name||participant.identity||"شرکت‌کننده";const micState=document.createElement("span");micState.className="audio-mic-state";micState.textContent=participant.isMicrophoneEnabled?"میکروفون روشن":"میکروفون خاموش";card.append(avatar,name,micState);root.append(card)}}function updateRoomPresentation(){const audio=roomType==="audio";$("guestStage").hidden=audio;$("audioRoomPanel").hidden=!audio;if(audio)renderAudioParticipants();updateCallStatus()}function updateButtons(){$("joinButton").disabled=joined;$("leaveButton").disabled=!joined;$("micButton").disabled=!joined||!micAllowed;$("cameraButton").disabled=!joined||roomType!=="video"||!cameraAllowed;$("cameraButton").hidden=roomType==="audio";$("switchCameraButton").hidden=roomType!=="video";$("switchCameraButton").disabled=!joined||!camera||!cameraAllowed;$("layoutButton").hidden=roomType!=="video";$("layoutButton").disabled=!joined;$("fullscreenButton").hidden=roomType!=="video";$("fullscreenButton").disabled=!joined;$("pipButton").hidden=roomType!=="video";$("pipButton").disabled=!joined||!document.pictureInPictureEnabled;$("participantsButton").hidden=!joined;$("participantsButton").disabled=!joined;$("speakerButton").hidden=!joined;$("speakerButton").disabled=!joined;$("callReactionButtons").hidden=!joined;$("stageRequestButton").hidden=!joined||micAllowed;$("stageRequestButton").disabled=stageRequestPending;$("stageRequestButton").textContent=stageRequestPending?"درخواست صحبت ارسال شد":"درخواست صحبت";$("micButton").textContent=mic?"خاموش‌کردن میکروفون":"فعال‌کردن میکروفون";$("cameraButton").textContent=camera?"خاموش‌کردن دوربین":"فعال‌کردن دوربین"}
function showCallReaction(emoji,who="شرکت‌کننده"){const root=$("callReactionOverlay");if(!root)return;const item=document.createElement("span");item.className="call-reaction-pop";item.textContent=emoji;item.title=who;root.append(item);setTimeout(()=>item.remove(),2500)}
async function sendCallReaction(emoji){if(!room)return;try{const payload=new TextEncoder().encode(JSON.stringify({type:"reaction",emoji}));await room.localParticipant.publishData(payload,{reliable:false,topic:"call-reaction"});showCallReaction(emoji,"تو")}catch(error){status("ارسال واکنش ممکن نشد: "+(error.message||"خطا"))}}
function receiveCallReaction(payload,participant,kind,topic){if(topic!=="call-reaction")return;try{const data=JSON.parse(new TextDecoder().decode(payload));if(data.type==="reaction"&&["❤️","👏","😂","👍"].includes(data.emoji))showCallReaction(data.emoji,participant?.name||"شرکت‌کننده")}catch{}}
function updateCallStatus(){if(!room||!joined)return;const people=[room.localParticipant,...room.remoteParticipants.values()];$("callStatusBar").hidden=false;$("callParticipantCount").textContent=people.length+" نفر";const q=room.localParticipant.connectionQuality;$("callConnectionStatus").textContent=q==="excellent"?"اتصال عالی":q==="good"?"اتصال خوب":q==="poor"?"اتصال ضعیف":q==="lost"?"اتصال قطع‌شده":"متصل";const root=$("callParticipantsList");if(!$("callParticipantsPanel").hidden){root.replaceChildren();for(const p of people){const row=document.createElement("div");row.className="call-person-row";const name=document.createElement("strong");name.textContent=p.name||p.identity||"شرکت‌کننده";const state=document.createElement("small");state.textContent=(p.isMicrophoneEnabled?"🎙 روشن":"🎙 خاموش")+" · "+(p.isCameraEnabled?"📷 روشن":"📷 خاموش");row.append(name,state);root.append(row)}}}
function startCallClock(){callStartedAt=Date.now();clearInterval(callTimer);callTimer=setInterval(()=>{if(!callStartedAt)return;const s=Math.floor((Date.now()-callStartedAt)/1000);$("callDuration").textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")},1000);updateCallStatus()}
function stopCallClock(){clearInterval(callTimer);callTimer=null;callStartedAt=0;$("callStatusBar").hidden=true;$("callParticipantsPanel").hidden=true}
function toggleParticipants(){const panel=$("callParticipantsPanel");panel.hidden=!panel.hidden;if(!panel.hidden)updateCallStatus()}
function toggleRemoteAudio(){remoteAudioEnabled=!remoteAudioEnabled;document.querySelectorAll(".remote-audio-track").forEach(el=>{el.muted=!remoteAudioEnabled});$("speakerButton").textContent=remoteAudioEnabled?"صدای دیگران: روشن":"صدای دیگران: خاموش";status(remoteAudioEnabled?"صدای دریافتی فعال شد.":"صدای دریافتی فقط برای خودت خاموش شد.")}
async function togglePictureInPicture(){const video=$("guestStage").querySelector("video");if(!video){status("هنوز ویدئویی برای نمایش شناور وجود ندارد.");return}try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await video.requestPictureInPicture()}catch(error){status("تصویر شناور در این مرورگر/دستگاه پشتیبانی نمی‌شود: "+(error.message||"خطا"))}}
async function refreshPermissions(){
 if(!joined)return;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/permissions",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت دسترسی‌ها ممکن نشد.");
  const p=data.permissions||{};
  micAllowed=Boolean(p.microphoneAllowed);
  cameraAllowed=Boolean(p.cameraAllowed);
  if(!micAllowed&&mic){await room.localParticipant.unpublishTrack(mic).catch(()=>{});mic.stop();mic=null;}
  if(!cameraAllowed&&camera){await room.localParticipant.unpublishTrack(camera).catch(()=>{});camera.stop();camera=null;}
  stageRequestPending=p.stageStatus==="requested";
  if(micAllowed){stageRequestPending=false;status("اجازه صحبت برایت فعال شد.");}
  updateButtons();
 }catch(error){status(error.message||"بررسی دسترسی میکروفون ممکن نشد.")}
}
async function requestStage(){
 if(!joined||micAllowed||stageRequestPending)return;
 const button=$("stageRequestButton");button.disabled=true;
 try{
  const data=await post("/api/rooms/"+encodeURIComponent(roomId)+"/stage-request",{});
  stageRequestPending=true;status(data.message||"درخواست صحبت ارسال شد.");updateButtons();
 }catch(error){status(error.message||"ارسال درخواست صحبت ممکن نشد.");button.disabled=false}
}
function attach(track,participant=null){const el=track.attach();if(track.kind==="video"){el.autoplay=true;el.playsInline=true;el.style.width="100%";el.style.height="100%";el.style.maxWidth="100%";el.style.maxHeight="100%";el.style.objectFit="contain";el.style.objectPosition="center";const isLocalCamera=track.source===Track.Source.Camera&&participant===room?.localParticipant;if(isLocalCamera)el.classList.add("local-camera-preview");const tile=document.createElement("div");tile.className="guest-video-tile";tile.dataset.trackSid=String(track.sid||"");const label=document.createElement("span");label.className="guest-video-label";label.textContent=track.source===Track.Source.ScreenShare?"اشتراک صفحه":(participant&&(participant.name||participant.identity)||"تصویر شرکت‌کننده");tile.append(el,label);$("guestStage").append(tile)}else{if(participant&&participant!==room?.localParticipant){el.classList.add("remote-audio-track");el.muted=!remoteAudioEnabled}el.style.display="none";$("guestStage").append(el)}}
function removeTrack(track){try{for(const el of track.detach())el.remove()}catch{}if(track.sid){const tile=$("guestStage").querySelector('[data-track-sid="'+CSS.escape(String(track.sid))+'"]');if(tile)tile.remove()}}
async function post(path,body={}){let response;try{response=await fetch(API+path,{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify(body)})}catch(error){throw new Error("ارتباط با سرور برقرار نشد: "+(error.message||"خطای شبکه"))}const data=await response.json().catch(()=>({}));if(!response.ok||!data.success){const detail=data.code?(" ["+data.code+"]"):"";const stage=data.diagnostic?(" — "+data.diagnostic):"";throw new Error((data.message||"درخواست انجام نشد.")+" (HTTP "+response.status+")"+detail+stage)}return data}


async function loadGuestPolls(){
 if(!joined)return;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/polls",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"نظرسنجی‌ها دریافت نشدند.");
  const root=$("guestPollList");root.replaceChildren();$("guestPollPanel").hidden=false;
  if(!data.polls.length){const empty=document.createElement("p");empty.className="guest-room-note";empty.textContent="هنوز نظرسنجی‌ای در این اتاق منتشر نشده است.";root.append(empty);return}
  data.polls.forEach(poll=>{
   const card=document.createElement("article");card.className="guest-poll-card";
   const question=document.createElement("h3");question.textContent=poll.question;card.append(question);
   const results=Array.isArray(poll.results)?poll.results:[];
   const counts=new Map(results.map(item=>[Number(item.optionIndex),Number(item.votes)||0]));
   const total=results.reduce((sum,item)=>sum+(Number(item.votes)||0),0);
   (poll.options||[]).forEach((option,index)=>{
    const chosen=Number(poll.myVote)===index;
    if(poll.status==="open"&&!poll.hasVoted){
     const button=document.createElement("button");button.type="button";button.className="guest-poll-option";button.textContent=option;
     button.addEventListener("click",()=>voteGuestPoll(poll.id,index,button));card.append(button);
    }else if(poll.resultsVisibleToGuests||poll.status==="closed"){
     const count=counts.get(index)||0,percent=total?Math.round(count/total*100):0;
     const row=document.createElement("div");row.className="guest-poll-result";
     const head=document.createElement("div");head.className="guest-poll-result-head";
     const label=document.createElement("span");label.textContent=(chosen?"✓ ":"")+option;
     const number=document.createElement("strong");number.textContent=count+" رأی · "+percent+"٪";
     head.append(label,number);
     const bar=document.createElement("div");bar.className="guest-poll-bar";
     const fill=document.createElement("span");fill.style.width=percent+"%";bar.append(fill);
     row.append(head,bar);card.append(row);
    }else{
     const line=document.createElement("p");line.className="guest-room-note";line.textContent=option;card.append(line);
    }
   });
   const meta=document.createElement("p");meta.className="guest-room-note";meta.textContent=poll.status==="closed"?"نظرسنجی بسته شده است.":poll.hasVoted?"رأی تو ثبت شده است.":"برای ثبت رأی یکی از گزینه‌ها را انتخاب کن.";card.append(meta);
   root.append(card);
  });
 }catch(error){$("guestPollStatus").textContent=error.message||"نظرسنجی‌ها دریافت نشدند."}
}
async function voteGuestPoll(pollId,optionIndex,button){
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/polls/"+encodeURIComponent(pollId)+"/vote",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify({optionIndex})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ثبت رأی ممکن نشد.");
  $("guestPollStatus").textContent=data.message||"رأی ثبت شد.";await loadGuestPolls();
 }catch(error){$("guestPollStatus").textContent=error.message||"ثبت رأی ممکن نشد.";button.disabled=false}
}

async function refreshHostStatus(){
 if(!joined||endingFromServer)return;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/status",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"وضعیت برگزارکننده دریافت نشد.");
  const current=data.room;
  if(current.status==="ended"||current.status==="cancelled"){
   endingFromServer=true;
   clearInterval(hostStatusTimer);hostStatusTimer=null;
   await leave();
   status("برگزارکننده اتاق را به پایان رساند. برای ثبت امتیاز می‌توانی به فهرست اتاق‌ها برگردی.");
   return;
  }
  const note=$("guestHostNotice");
  if(current.hostAway){
   hostWasAway=true;
   const seconds=Math.max(0,Number(current.hostReturnSeconds)||0);
   const mm=String(Math.floor(seconds/60)).padStart(2,"0");
   const ss=String(seconds%60).padStart(2,"0");
   note.textContent="وبلاگر موقتاً از اتاق خارج شده است. اتاق تا پایان مهلت پنج‌دقیقه‌ای باز می‌ماند · زمان باقی‌مانده: "+mm+":"+ss;
   note.hidden=false;
  }else if(hostWasAway){
   hostWasAway=false;
   note.textContent="وبلاگر به اتاق برگشت؛ گفت‌وگو ادامه دارد.";
   note.hidden=false;
   status("وبلاگر دوباره به اتاق برگشت.");
  }else{
   note.hidden=true;
   note.textContent="";
  }
 }catch(error){
  $("guestHostNotice").textContent=error.message||"وضعیت اتاق موقتاً در دسترس نیست.";
  $("guestHostNotice").hidden=false;
 }
}

async function heartbeat(){try{await post("/api/rooms/"+roomId+"/heartbeat")}catch(error){status("ارتباط حضور ناپایدار است: "+error.message)}}
async function join(){if(joined)return;if(!token()){location.replace("index.html");return}if(!API){status("نشانی سرور تنظیم نشده است.");return}$("joinButton").disabled=true;status("در حال دریافت مجوز ورود...");
try{const data=await post("/api/rooms/"+roomId+"/join");roomType=data.room.roomType;document.querySelector(".guest-live-panel")?.classList.toggle("video-call-active",roomType==="video");$("guestRoomTitle").textContent=data.room.title;$("guestRoomMeta").textContent=(roomType==="audio"?"اتاق صوتی":"اتاق تصویری")+" · ظرفیت "+data.room.capacity+" نفر";room=new Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:VideoPresets.h720.resolution},publishDefaults:{simulcast:true,videoSimulcastLayers:[VideoPresets.h360,VideoPresets.h540]}});room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>attach(track,participant));room.on(RoomEvent.TrackUnsubscribed,track=>removeTrack(track));room.on(RoomEvent.ParticipantConnected,()=>{updateRoomPresentation();updateCallStatus()});room.on(RoomEvent.ParticipantDisconnected,()=>{updateRoomPresentation();updateCallStatus()});room.on(RoomEvent.ActiveSpeakersChanged,updateRoomPresentation);room.on(RoomEvent.TrackMuted,updateRoomPresentation);room.on(RoomEvent.TrackUnmuted,updateRoomPresentation);room.on(RoomEvent.ConnectionQualityChanged,updateCallStatus);room.on(RoomEvent.DataReceived,receiveCallReaction);room.on(RoomEvent.Disconnected,()=>{joined=false;clearInterval(heartbeatTimer);heartbeatTimer=null;clearInterval(chatTimer);chatTimer=null;clearInterval(permissionTimer);permissionTimer=null;clearInterval(hostStatusTimer);hostStatusTimer=null;clearInterval(pollTimer);pollTimer=null;stopCallClock();$("guestPollPanel").hidden=true;status("اتصال اتاق قطع شد.");updateButtons()});await room.connect(data.serverUrl,data.token);joined=true;startCallClock();updateRoomPresentation();await refreshPermissions();heartbeat();heartbeatTimer=setInterval(heartbeat,20000);permissionTimer=setInterval(refreshPermissions,8000);refreshHostStatus();hostStatusTimer=setInterval(refreshHostStatus,5000);$("roomChatPanel").hidden=false;chatSeenIds=new Set();loadRoomChat();chatTimer=setInterval(loadRoomChat,5000);loadGuestPolls();pollTimer=setInterval(loadGuestPolls,5000);status(roomType==="audio"?"وارد گفت‌وگوی صوتی شدی. میکروفونت خاموش است.":"وارد اتاق تصویری شدی. میکروفون و دوربین خاموش هستند.");updateButtons()}catch(error){if(room){await room.disconnect().catch(()=>{});room=null}status(error.message||"ورود به اتاق ممکن نشد.");$("joinButton").disabled=false}}
async function toggleMic(){if(!room||!joined||!micAllowed){status("برای صحبت ابتدا درخواست صحبت بده و منتظر تایید بمان.");return}$("micButton").disabled=true;try{if(mic){await room.localParticipant.unpublishTrack(mic).catch(()=>{});mic.stop();mic=null;$("micButton").textContent="فعال‌کردن میکروفون";status("میکروفون خاموش شد.")}else{mic=await createLocalAudioTrack();await room.localParticipant.publishTrack(mic);$("micButton").textContent="خاموش‌کردن میکروفون";status("میکروفون فعال شد.")}updateRoomPresentation()}catch(error){if(mic&&!mic.isPublished){mic.stop();mic=null}status("تغییر وضعیت میکروفون ممکن نشد: "+error.message)}finally{$("micButton").disabled=!joined||!micAllowed}}
async function toggleCamera(){if(!room||!joined||roomType!=="video"||!cameraAllowed)return;$("cameraButton").disabled=true;try{if(camera){await room.localParticipant.unpublishTrack(camera).catch(()=>{});removeTrack(camera);camera.stop();camera=null;$("cameraButton").textContent="فعال‌کردن دوربین";status("دوربین خاموش شد.")}else{camera=await createLocalVideoTrack({facingMode:"user",resolution:VideoPresets.h720.resolution});await room.localParticipant.publishTrack(camera);attach(camera,room.localParticipant);$("cameraButton").textContent="خاموش‌کردن دوربین";status("دوربین فعال شد.")}}catch(error){if(camera&&!camera.isPublished){camera.stop();camera=null}status("تغییر وضعیت دوربین ممکن نشد: "+error.message)}finally{$("cameraButton").disabled=!joined||roomType!=="video"||!cameraAllowed}}
async function switchCamera(){if(!room||!joined||!camera||!cameraAllowed)return;$("switchCameraButton").disabled=true;const nextMode=cameraFacingMode==="user"?"environment":"user";try{await camera.restartTrack({facingMode:nextMode,resolution:VideoPresets.h720.resolution});cameraFacingMode=nextMode;status(nextMode==="user"?"دوربین جلو فعال شد.":"دوربین عقب فعال شد.")}catch(error){status("تعویض دوربین در این دستگاه پشتیبانی نشد: "+(error.message||"خطای دوربین"))}finally{updateButtons()}}
function toggleVideoLayout(){const stage=$("guestStage");stage.classList.toggle("focus-layout");$("layoutButton").textContent=stage.classList.contains("focus-layout")?"نمای شبکه‌ای":"نمای متمرکز"}
async function toggleVideoFullscreen(){const stage=$("guestStage");try{if(document.fullscreenElement)await document.exitFullscreen();else if(stage.requestFullscreen)await stage.requestFullscreen();else status("تمام‌صفحه در این مرورگر پشتیبانی نمی‌شود.")}catch(error){status("تمام‌صفحه فعال نشد: "+(error.message||"خطای مرورگر"))}}
async function leave(){stopCallClock();clearInterval(heartbeatTimer);heartbeatTimer=null;clearInterval(chatTimer);chatTimer=null;clearInterval(permissionTimer);permissionTimer=null;clearInterval(hostStatusTimer);hostStatusTimer=null;clearInterval(pollTimer);pollTimer=null;$("guestPollPanel").hidden=true;if(room)await room.disconnect().catch(()=>{});$("roomChatPanel").hidden=true;$("audioRoomPanel").hidden=true;$("guestStage").hidden=false;if(mic){mic.stop();mic=null}if(camera){removeTrack(camera);camera.stop();camera=null}try{await post("/api/rooms/"+roomId+"/leave")}catch{}joined=false;micAllowed=false;cameraAllowed=false;stageRequestPending=false;status("از اتاق خارج شدی.");updateButtons()}
$("roomChatForm").addEventListener("submit",sendRoomChat);$("joinButton").addEventListener("click",join);$("leaveButton").addEventListener("click",leave);$("micButton").addEventListener("click",toggleMic);$("cameraButton").addEventListener("click",toggleCamera);$("switchCameraButton").addEventListener("click",switchCamera);$("layoutButton").addEventListener("click",toggleVideoLayout);$("fullscreenButton").addEventListener("click",toggleVideoFullscreen);$("pipButton").addEventListener("click",togglePictureInPicture);$("participantsButton").addEventListener("click",toggleParticipants);$("closeParticipantsButton").addEventListener("click",toggleParticipants);$("speakerButton").addEventListener("click",toggleRemoteAudio);document.querySelectorAll("[data-reaction]").forEach(button=>button.addEventListener("click",()=>sendCallReaction(button.dataset.reaction)));$("stageRequestButton").addEventListener("click",requestStage);
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)){$("joinButton").disabled=true;status("شناسه اتاق معتبر نیست.")}
if(!token()||!hasAccount())location.replace("index.html");updateButtons();window.addEventListener("beforeunload",()=>{clearInterval(heartbeatTimer);clearInterval(chatTimer);clearInterval(permissionTimer);clearInterval(hostStatusTimer);clearInterval(pollTimer);if(room)room.disconnect()});
