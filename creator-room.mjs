import { Room, RoomEvent, Track, VideoPresets, createLocalAudioTrack, createLocalVideoTrack, createLocalScreenTracks } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";

const $ = (id) => document.getElementById(id);
const API = String(window.VIRTUAL_YALDA_API_BASE || "").replace(/\/+$/, "");
const TOKEN_KEY = "virtual_yalda_token";

let room = null;
let micTrack = null;
let cameraTrack = null;
let screenTracks = [];
let roomId = "";
let roomType = "audio";
let busy = false;
let hostHeartbeatTimer = null;
let hostDisconnectSent = false;
let hostIdentity = "";
let chatTimer = null;
let chatSeenIds = new Set();
let roomChatEnabled = true;
let stageQueueTimer = null;
let hostParticipantTimer = null;
let hostPollTimer = null;
let cameraFacingMode = "user";
let callStartedAt = 0;
let callTimer = null;
let remoteAudioEnabled = true;


async function hostHeartbeat() {
  if (!room || hostDisconnectSent) return;
  try {
    const response = await fetch(API + "/api/creator/rooms/" + encodeURIComponent(roomId) + "/heartbeat", {
      method: "POST",
      headers: { Authorization: "Bearer " + getToken(), "Content-Type": "application/json" },
      body: "{}"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      status(data.message || "وضعیت حضور برگزارکننده تأیید نشد.");
      if (response.status === 409) {
        clearInterval(hostHeartbeatTimer);
        hostHeartbeatTimer = null;
      }
    }
  } catch {
    status("ارتباط با سرور ناپایدار است؛ تلاش برای اتصال مجدد ادامه دارد.");
  }
}
function startHostHeartbeat() {
  hostDisconnectSent = false;
  clearInterval(hostHeartbeatTimer);
  hostHeartbeat();
  hostHeartbeatTimer = setInterval(hostHeartbeat, 15000);
}
async function notifyHostDisconnect() {
  if (hostDisconnectSent || !room || !getToken()) return;
  hostDisconnectSent = true;
  clearInterval(hostHeartbeatTimer);
  hostHeartbeatTimer = null;
  try {
    await fetch(API + "/api/creator/rooms/" + encodeURIComponent(roomId) + "/disconnect", {
      method: "POST",
      keepalive: true,
      headers: { Authorization: "Bearer " + getToken(), "Content-Type": "application/json" },
      body: JSON.stringify({ identity: hostIdentity })
    });
  } catch {}
}


function renderRoomChat(messages){
 const box=$("roomChatMessages");if(!box)return;
 for(const item of messages||[]){
  const id=String(item.id||"");if(!id||chatSeenIds.has(id))continue;chatSeenIds.add(id);
  const article=document.createElement("article");article.className="room-chat-message";
  const name=document.createElement("strong");name.textContent=item.displayName||"شرکت‌کننده";
  const body=document.createElement("span");body.textContent=item.messageText||"";
  article.append(name,body);box.append(article);while(box.children.length>100)box.firstElementChild.remove();
 }
 box.scrollTop=box.scrollHeight;
}
async function loadRoomChat(){
 if(!room)return;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/chat",{headers:{Authorization:"Bearer "+getToken()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"گفت‌وگوی اتاق در دسترس نیست.");
  $("roomChatPanel").hidden=false;roomChatEnabled=Boolean(data.chatEnabled);
  $("chatToggleButton").textContent=roomChatEnabled?"بستن چت مهمان‌ها":"فعال‌کردن چت مهمان‌ها";
  $("roomChatInput").disabled=!roomChatEnabled;$("roomChatSend").disabled=!roomChatEnabled;
  $("roomChatNotice").textContent=roomChatEnabled?"چت اتاق فعال است.":(data.pausedMessage||"چت مهمان‌ها بسته است.");
  renderRoomChat(data.messages||[]);
 }catch(error){$("roomChatNotice").textContent=error.message||"دریافت پیام‌ها ممکن نشد."}
}
async function sendRoomChat(event){
 event.preventDefault();const input=$("roomChatInput"),button=$("roomChatSend"),messageText=input.value.trim();
 if(!messageText||!room||!roomChatEnabled)return;
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/rooms/"+encodeURIComponent(roomId)+"/chat",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({messageText})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ارسال پیام ممکن نشد.");
  input.value="";renderRoomChat([data.message]);
 }catch(error){$("roomChatNotice").textContent=error.message||"ارسال پیام ممکن نشد."}
 finally{button.disabled=!roomChatEnabled}
}
async function toggleRoomChat(){
 if(!room)return;
 const enabled=!roomChatEnabled;
 const notice=$("chatPauseNotice").value.trim();
 if(!enabled&&notice.length<5){$("roomChatNotice").textContent="برای بستن چت، پیام اطلاع‌رسانی حداقل ۵ نویسه‌ای بنویس.";return}
 $("chatToggleButton").disabled=true;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/chat-settings",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({enabled,notice})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"تغییر وضعیت چت ممکن نشد.");
  roomChatEnabled=Boolean(data.chatEnabled);$("chatPauseNotice").value="";await loadRoomChat();
 }catch(error){$("roomChatNotice").textContent=error.message||"تغییر وضعیت چت ممکن نشد."}
 finally{$("chatToggleButton").disabled=false}
}




async function loadHostPolls(){
 if(!room)return;
 $("hostPollPanel").hidden=false;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/polls",{headers:{Authorization:"Bearer "+getToken()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"نظرسنجی‌ها دریافت نشدند.");
  const root=$("hostPollList");root.replaceChildren();
  if(!data.polls.length){const empty=document.createElement("p");empty.className="live-note";empty.textContent="هنوز نظرسنجی‌ای نساخته‌ای.";root.append(empty);return}
  data.polls.forEach(poll=>{
   const card=document.createElement("div");card.className="stage-request-card";
   const title=document.createElement("strong");title.textContent=poll.question;
   const state=document.createElement("span");state.className="live-note";state.textContent=poll.status==="open"?"باز · "+poll.voteCount+" رأی":"بسته‌شده · "+poll.voteCount+" رأی";
   card.append(title,state);
   const counts=new Map();
   (poll.votes||[]).forEach(v=>counts.set(Number(v.optionIndex),(counts.get(Number(v.optionIndex))||0)+1));
   (poll.options||[]).forEach((option,index)=>{const line=document.createElement("p");line.className="live-note";line.textContent=option+" · "+(counts.get(index)||0)+" رأی";card.append(line)});
   if(poll.status==="open"){
    const close=document.createElement("button");close.type="button";close.className="secondary";close.textContent="بستن نظرسنجی";close.addEventListener("click",()=>closeHostPoll(poll.id,close));card.append(close);
   }
   root.append(card);
  });
 }catch(error){$("hostPollStatus").textContent=error.message||"نظرسنجی‌ها دریافت نشدند."}
}
async function createHostPoll(event){
 event.preventDefault();
 const question=$("hostPollQuestion").value.trim();
 const options=[...document.querySelectorAll(".host-poll-option")].map(input=>input.value.trim()).filter(Boolean);
 const button=$("hostPollCreate");button.disabled=true;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/polls",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({question,options,resultsVisibleToGuests:$("hostPollResultsVisible").checked})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ساخت نظرسنجی ممکن نشد.");
  $("hostPollForm").reset();$("hostPollResultsVisible").checked=true;
  $("hostPollStatus").textContent=data.message||"نظرسنجی منتشر شد.";await loadHostPolls();
 }catch(error){$("hostPollStatus").textContent=error.message||"ساخت نظرسنجی ممکن نشد."}
 finally{button.disabled=false}
}
async function closeHostPoll(pollId,button){
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/polls/"+encodeURIComponent(pollId)+"/close",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:"{}"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"بستن نظرسنجی ممکن نشد.");
  $("hostPollStatus").textContent=data.message||"نظرسنجی بسته شد.";await loadHostPolls();
 }catch(error){$("hostPollStatus").textContent=error.message||"بستن نظرسنجی ممکن نشد.";button.disabled=false}
}

async function loadHostParticipants(){
 if(!room||roomType!=="video")return;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/participants",{headers:{Authorization:"Bearer "+getToken()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت مهمان‌ها ممکن نشد.");
  const root=$("hostParticipantList");root.replaceChildren();$("hostParticipantPanel").hidden=false;
  $("hostParticipantStatus").textContent="حاضر: "+data.participants.length;
  if(!data.participants.length){const empty=document.createElement("p");empty.className="live-note";empty.textContent="هنوز مهمانی وارد اتاق نشده است.";root.append(empty);return}
  data.participants.forEach(person=>{
   const row=document.createElement("div");row.className="stage-request-card";
   const name=document.createElement("strong");name.textContent=person.displayName||person.username||"مهمان";
   const state=document.createElement("span");state.className="live-note";state.textContent=person.cameraAllowed?"اجازه دوربین دارد":"دوربین مسدود است";
   const button=document.createElement("button");button.type="button";button.textContent=person.cameraAllowed?"مسدودکردن دوربین":"اجازه فعال‌کردن دوربین";
   button.addEventListener("click",()=>setGuestCameraPermission(person.accountId,!person.cameraAllowed,button));
   row.append(name,state,button);root.append(row);
  });
 }catch(error){$("hostParticipantStatus").textContent=error.message||"فهرست مهمان‌ها در دسترس نیست."}
}
async function setGuestCameraPermission(accountId,allowed,button){
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/participants/"+encodeURIComponent(accountId)+"/camera-permission",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({allowed})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"تغییر اجازه دوربین ممکن نشد.");
  $("hostParticipantStatus").textContent=data.message||"دسترسی دوربین تغییر کرد.";
  await loadHostParticipants();
 }catch(error){$("hostParticipantStatus").textContent=error.message||"تغییر اجازه دوربین ممکن نشد.";button.disabled=false}
}

async function loadStageRequests() {
  if (!room) return;
  try {
    const response = await fetch(API + "/api/creator/rooms/" + encodeURIComponent(roomId) + "/stage-requests", {
      headers: { Authorization: "Bearer " + getToken() },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.message || "دریافت درخواست‌های صحبت ممکن نشد.");
    const root = $("stageRequestList");
    root.replaceChildren();
    $("stageRequestPanel").hidden = false;
    if (!data.requests.length) {
      const empty = document.createElement("p");
      empty.textContent = "درخواست در انتظاری وجود ندارد.";
      root.append(empty);
      return;
    }
    data.requests.forEach(item => {
      const card = document.createElement("div");
      card.className = "stage-request-card";
      const name = document.createElement("strong");
      name.textContent = item.displayName || item.username || "مهمان";
      const accept = document.createElement("button");
      accept.type = "button"; accept.textContent = "اجازه صحبت";
      accept.addEventListener("click", () => handleStageDecision(item.id, "accepted", accept));
      const reject = document.createElement("button");
      reject.type = "button"; reject.textContent = "رد درخواست";
      reject.className = "secondary";
      reject.addEventListener("click", () => handleStageDecision(item.id, "rejected", reject));
      card.append(name, accept, reject);
      root.append(card);
    });
  } catch (error) {
    $("stageRequestStatus").textContent = error.message || "صف درخواست‌ها در دسترس نیست.";
  }
}
async function handleStageDecision(requestId, decision, button) {
  button.disabled = true;
  try {
    const response = await fetch(API + "/api/creator/rooms/" + encodeURIComponent(roomId) + "/stage-requests/" + encodeURIComponent(requestId) + "/decision", {
      method: "POST",
      headers: { Authorization: "Bearer " + getToken(), "Content-Type": "application/json" },
      body: JSON.stringify({ decision })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.message || "ثبت تصمیم ممکن نشد.");
    $("stageRequestStatus").textContent = data.message;
    await loadStageRequests();
  } catch (error) {
    $("stageRequestStatus").textContent = error.message || "ثبت تصمیم ممکن نشد.";
    button.disabled = false;
  }
}

function status(message) {
  $("liveStatus").textContent = message;
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function renderAudioParticipants() {
  const root = $("audioParticipants");
  if (!root || !room) return;
  root.replaceChildren();
  const people = [room.localParticipant, ...room.remoteParticipants.values()];
  const count = $("audioParticipantCount");
  if (count) count.textContent = "شرکت‌کنندگان حاضر: " + people.length;
  if (!people.length) {
    const empty = document.createElement("span");
    empty.className = "audio-empty";
    empty.textContent = "هنوز کسی به گفت‌وگو نپیوسته است.";
    root.append(empty);
    return;
  }
  for (const participant of people) {
    const card = document.createElement("div");
    const speaking = Array.isArray(room.activeSpeakers) && room.activeSpeakers.includes(participant);
    card.className = "audio-person" + (speaking ? " is-speaking" : "");
    const avatar = document.createElement("div");
    avatar.className = "audio-avatar";
    avatar.textContent = "🎙️";
    const name = document.createElement("span");
    name.className = "audio-person-name";
    name.textContent = participant.name || participant.identity || "شرکت‌کننده";
    const mic = document.createElement("span");
    mic.className = "audio-mic-state";
    mic.textContent = participant.isMicrophoneEnabled ? "میکروفون روشن" : "میکروفون خاموش";
    card.append(avatar, name, mic);
    root.append(card);
  }
}
function showCallReaction(emoji,who="شرکت‌کننده"){const root=$("callReactionOverlay");if(!root)return;const item=document.createElement("span");item.className="call-reaction-pop";item.textContent=emoji;item.title=who;root.append(item);setTimeout(()=>item.remove(),2500)}
async function sendCallReaction(emoji){if(!room)return;try{const payload=new TextEncoder().encode(JSON.stringify({type:"reaction",emoji}));await room.localParticipant.publishData(payload,{reliable:false,topic:"call-reaction"});showCallReaction(emoji,"تو")}catch(error){status("ارسال واکنش ممکن نشد: "+(error.message||"خطا"))}}
function receiveCallReaction(payload,participant,kind,topic){if(topic!=="call-reaction")return;try{const data=JSON.parse(new TextDecoder().decode(payload));if(data.type==="reaction"&&["❤️","👏","😂","👍"].includes(data.emoji))showCallReaction(data.emoji,participant?.name||"شرکت‌کننده")}catch{}}
function updateCallStatus() {
  if (!room) return;
  const people=[room.localParticipant,...room.remoteParticipants.values()];
  $("callStatusBar").hidden=false;
  $("callParticipantCount").textContent=people.length+" نفر";
  const q=room.localParticipant.connectionQuality;
  $("callConnectionStatus").textContent=q==="excellent"?"اتصال عالی":q==="good"?"اتصال خوب":q==="poor"?"اتصال ضعیف":q==="lost"?"اتصال قطع‌شده":"متصل";
  const root=$("callParticipantsList");
  if(!$("callParticipantsPanel").hidden){root.replaceChildren();for(const p of people){const row=document.createElement("div");row.className="call-person-row";const name=document.createElement("strong");name.textContent=p.name||p.identity||"شرکت‌کننده";const state=document.createElement("small");state.textContent=(p.isMicrophoneEnabled?"🎙 روشن":"🎙 خاموش")+" · "+(p.isCameraEnabled?"📷 روشن":"📷 خاموش");row.append(name,state);root.append(row)}}
}
function startCallClock(){callStartedAt=Date.now();clearInterval(callTimer);callTimer=setInterval(()=>{if(!callStartedAt)return;const s=Math.floor((Date.now()-callStartedAt)/1000);$("callDuration").textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")},1000);updateCallStatus()}
function stopCallClock(){clearInterval(callTimer);callTimer=null;callStartedAt=0;$("callStatusBar").hidden=true;$("callParticipantsPanel").hidden=true}
function toggleParticipants(){const panel=$("callParticipantsPanel");panel.hidden=!panel.hidden;if(!panel.hidden)updateCallStatus()}
function toggleRemoteAudio(){remoteAudioEnabled=!remoteAudioEnabled;document.querySelectorAll(".remote-audio-track").forEach(el=>{el.muted=!remoteAudioEnabled});$("speakerButton").textContent=remoteAudioEnabled?"صدای دیگران: روشن":"صدای دیگران: خاموش";status(remoteAudioEnabled?"صدای دریافتی فعال شد.":"صدای دریافتی فقط برای خودت خاموش شد.")}
async function togglePictureInPicture(){const video=$("liveStage").querySelector("video");if(!video){status("هنوز ویدئویی برای نمایش شناور وجود ندارد.");return}try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await video.requestPictureInPicture()}catch(error){status("تصویر شناور در این مرورگر/دستگاه پشتیبانی نمی‌شود: "+(error.message||"خطا"))}}
function updateRoomPresentation() {
  const audio = roomType === "audio";
  $("liveStage").hidden = audio;
  $("audioRoomPanel").hidden = !audio;
  if (audio) renderAudioParticipants();
  updateCallStatus();
}

function updateButtons() {
  const connected = Boolean(room);
  $("connectButton").disabled = connected || busy;
  $("micButton").disabled = !connected || busy;
  $("cameraButton").disabled = !connected || roomType !== "video" || busy;
  $("cameraButton").hidden = roomType === "audio";
  $("switchCameraButton").hidden = roomType !== "video";
  $("switchCameraButton").disabled = !connected || !cameraTrack || busy;
  $("layoutButton").hidden = roomType !== "video";
  $("layoutButton").disabled = !connected || busy;
  $("fullscreenButton").hidden = roomType !== "video";
  $("fullscreenButton").disabled = !connected || busy;
  $("pipButton").hidden = roomType !== "video"; $("pipButton").disabled = !connected || !document.pictureInPictureEnabled;
  $("participantsButton").hidden = !connected; $("participantsButton").disabled = !connected;
  $("speakerButton").hidden = !connected; $("speakerButton").disabled = !connected;
  $("callReactionButtons").hidden = !connected;
  $("leaveButton").disabled = !connected || busy;
  $("micButton").textContent = micTrack ? "خاموش‌کردن میکروفون" : "فعال‌کردن میکروفون";
  $("cameraButton").textContent = cameraTrack ? "خاموش‌کردن دوربین" : "فعال‌کردن دوربین";
}

function attachTrack(track, participant = null) {
  const element = track.attach();
  if (track.kind === "video") {
    element.autoplay = true;
    element.playsInline = true;
    element.style.width = "100%";
    element.style.height = "100%";
    element.style.maxWidth = "100%";
    element.style.maxHeight = "100%";
    element.style.objectFit = "contain";
    element.style.objectPosition = "center";
    const isLocalCamera = track.source === Track.Source.Camera && participant === room?.localParticipant;
    element.classList.toggle("local-camera-preview", Boolean(isLocalCamera));
    const tile = document.createElement("div");
    tile.className = "live-video-tile";
    tile.dataset.trackSid = String(track.sid || "");
    const label = document.createElement("span");
    label.className = "live-video-label";
    label.textContent = track.source === Track.Source.ScreenShare ? "اشتراک صفحه" : (participant && (participant.name || participant.identity) || "تصویر شرکت‌کننده");
    tile.append(element, label);
    $("liveStage").append(tile);
  } else {
    element.autoplay = true;
    if (participant && participant !== room?.localParticipant) { element.classList.add("remote-audio-track"); element.muted = !remoteAudioEnabled; }
    element.style.display = "none";
    $("liveStage").append(element);
  }
}
function removeTrack(track) {
  try {
    for (const element of track.detach()) element.remove();
  } catch {}
  if (track.sid) {
    const tile = $("liveStage").querySelector('[data-track-sid="' + CSS.escape(String(track.sid)) + '"]');
    if (tile) tile.remove();
  }
}
async function stopScreenShare() {
  const tracks = [...screenTracks];
  screenTracks = [];
  for (const track of tracks) {
    await room?.localParticipant.unpublishTrack(track).catch(() => {});
    removeTrack(track);
    track.stop();
  }
  $("shareScreenButton").textContent = "اشتراک صفحه";
  $("shareScreenButton").disabled = !room || roomType !== "video";
  status("اشتراک صفحه متوقف شد.");
}
async function toggleScreenShare() {
  if (!room || roomType !== "video" || busy) return;
  if (screenTracks.length) {
    $("shareScreenButton").disabled = true;
    try { await stopScreenShare(); }
    finally { $("shareScreenButton").disabled = false; }
    return;
  }
  $("shareScreenButton").disabled = true;
  let tracks = [];
  try {
    tracks = await createLocalScreenTracks({ audio: false, resolution: VideoPresets.h720.resolution });
    for (const track of tracks) {
      await room.localParticipant.publishTrack(track);
      screenTracks.push(track);
      attachTrack(track, room.localParticipant);
      track.mediaStreamTrack.addEventListener("ended", () => {
        if (screenTracks.includes(track)) void stopScreenShare();
      }, { once: true });
    }
    $("shareScreenButton").textContent = "توقف اشتراک صفحه";
    status("صفحه‌نمایش با شرکت‌کنندگان به اشتراک گذاشته شد.");
  } catch (error) {
    for (const track of tracks || []) {
      await room.localParticipant.unpublishTrack(track).catch(() => {});
      removeTrack(track);
      track.stop();
    }
    screenTracks = [];
    status("شروع اشتراک صفحه ممکن نشد: " + (error.message || "خطای مرورگر"));
  } finally {
    $("shareScreenButton").disabled = !room || roomType !== "video";
  }
}

async function connect() {
  if (!getToken()) {
    location.replace("blogger.html");
    return;
  }
  if (!API) {
    status("نشانی سرور تنظیم نشده است.");
    return;
  }

  busy = true;
  updateButtons();
  status("در حال دریافت مجوز اتصال از سرور...");

  try {
    const response = await fetch(
      API + "/api/creator/rooms/" + encodeURIComponent(roomId) + "/livekit-token",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + getToken(),
          "Content-Type": "application/json"
        },
        body: "{}"
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.message || "دریافت مجوز اتصال ناموفق بود.");
    }

    hostIdentity = String(data.identity || "");
    roomType = data.room.roomType;
    document.querySelector(".live-panel")?.classList.toggle("video-call-active", roomType === "video");
    $("liveTitle").textContent = data.room.title;
    $("liveMeta").textContent =
      (roomType === "audio" ? "اتاق صوتی" : "اتاق تصویری") +
      " · ظرفیت " + data.room.capacity + " نفر";

    room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
      publishDefaults: {
        simulcast: true,
        videoSimulcastLayers: [VideoPresets.h360, VideoPresets.h540]
      }
    });
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => attachTrack(track, participant));
    room.on(RoomEvent.TrackUnsubscribed, (track) => removeTrack(track));
    room.on(RoomEvent.ParticipantConnected, () => { updateRoomPresentation(); updateCallStatus(); });
    room.on(RoomEvent.ParticipantDisconnected, () => { updateRoomPresentation(); updateCallStatus(); });
    room.on(RoomEvent.ActiveSpeakersChanged, updateRoomPresentation);
    room.on(RoomEvent.TrackMuted, updateRoomPresentation);
    room.on(RoomEvent.TrackUnmuted, updateRoomPresentation);
    room.on(RoomEvent.ConnectionQualityChanged, updateCallStatus);
    room.on(RoomEvent.DataReceived, receiveCallReaction);
    room.on(RoomEvent.Disconnected, () => {
      void notifyHostDisconnect();
      clearInterval(hostHeartbeatTimer);
      hostHeartbeatTimer = null;
      room = null;
      stopCallClock();
      clearInterval(chatTimer);
      chatTimer = null;
      clearInterval(stageQueueTimer);
      stageQueueTimer = null;
      clearInterval(hostParticipantTimer);
      hostParticipantTimer = null;
      clearInterval(hostPollTimer);
      hostPollTimer = null;
      $("stageRequestPanel").hidden = true;
      $("hostParticipantPanel").hidden = true;
      $("hostPollPanel").hidden = true;
      $("roomChatPanel").hidden = true;
      $("audioRoomPanel").hidden = true;
      $("liveStage").hidden = false;
      $("liveStage").replaceChildren();
      micTrack = null;
      if (cameraTrack) { removeTrack(cameraTrack); cameraTrack.stop(); cameraTrack = null; }
      for (const track of screenTracks) { removeTrack(track); track.stop(); }
      screenTracks = [];
      $("liveStage").replaceChildren();
      $("shareScreenButton").textContent = "اشتراک صفحه";
      clearInterval(hostParticipantTimer);
      hostParticipantTimer = null;
      status("اتصال قطع شد.");
      updateButtons();
    });

    status("در حال اتصال به سرور زنده...");
    await room.connect(data.serverUrl, data.token);
    startCallClock();
    updateRoomPresentation();
    startHostHeartbeat();
    loadHostPolls();
    clearInterval(hostPollTimer);
    hostPollTimer=setInterval(loadHostPolls,5000);
    loadStageRequests();
    clearInterval(stageQueueTimer);
    stageQueueTimer = setInterval(loadStageRequests, 5000);
    if(roomType==="video"){loadHostParticipants();hostParticipantTimer=setInterval(loadHostParticipants,5000)}
    chatSeenIds = new Set();
    loadRoomChat();
    clearInterval(chatTimer);
    chatTimer = setInterval(loadRoomChat, 5000);
    status(roomType === "audio" ? "وارد گفت‌وگوی صوتی شدی. میکروفونت خاموش است." : "وارد اتاق تصویری شدی. میکروفون و دوربین خاموش‌اند؛ در صورت تمایل آن‌ها را روشن کن.");
  } catch (error) {
    if (room) {
      await room.disconnect().catch(() => {});
      room = null;
    }
    status(error.message || "اتصال برقرار نشد.");
  } finally {
    busy = false;
    updateButtons();
  }
}

async function toggleMicrophone() {
  if (!room || busy) return;
  busy = true;
  updateButtons();

  try {
    if (micTrack) {
      await room.localParticipant.unpublishTrack(micTrack);
      micTrack.stop();
      micTrack = null;
      status("میکروفون خاموش شد.");
      updateRoomPresentation();
    } else {
      micTrack = await createLocalAudioTrack();
      await room.localParticipant.publishTrack(micTrack);
      status("میکروفون روشن شد.");
      updateRoomPresentation();
    }
  } catch (error) {
    if (micTrack && !micTrack.isPublished) {
      micTrack.stop();
      micTrack = null;
    }
    status("تغییر وضعیت میکروفون انجام نشد: " + error.message);
  } finally {
    busy = false;
    updateButtons();
  }
}

async function toggleCamera() {
  if (!room || roomType !== "video" || busy) return;
  busy = true;
  updateButtons();

  try {
    if (cameraTrack) {
      await room.localParticipant.unpublishTrack(cameraTrack);
      removeTrack(cameraTrack);
      cameraTrack.stop();
      cameraTrack = null;
      status("دوربین خاموش شد.");
    } else {
      cameraTrack = await createLocalVideoTrack({
        facingMode: "user",
        resolution: VideoPresets.h720.resolution
      });
      await room.localParticipant.publishTrack(cameraTrack);
      attachTrack(cameraTrack, room.localParticipant);
      status("دوربین روشن شد.");
    }
  } catch (error) {
    if (cameraTrack && !cameraTrack.isPublished) {
      cameraTrack.stop();
      cameraTrack = null;
    }
    status("تغییر وضعیت دوربین انجام نشد: " + error.message);
  } finally {
    busy = false;
    updateButtons();
  }
}

async function switchCamera() {
  if (!room || roomType !== "video" || !cameraTrack || busy) return;
  busy = true; updateButtons();
  const nextMode = cameraFacingMode === "user" ? "environment" : "user";
  try { await cameraTrack.restartTrack({ facingMode: nextMode, resolution: VideoPresets.h720.resolution }); cameraFacingMode = nextMode; status(nextMode === "user" ? "دوربین جلو فعال شد." : "دوربین عقب فعال شد."); }
  catch (error) { status("تعویض دوربین در این دستگاه پشتیبانی نشد: " + (error.message || "خطای دوربین")); }
  finally { busy = false; updateButtons(); }
}
function toggleVideoLayout() { const stage=$("liveStage"); stage.classList.toggle("focus-layout"); $("layoutButton").textContent=stage.classList.contains("focus-layout")?"نمای شبکه‌ای":"نمای متمرکز"; }
async function toggleVideoFullscreen() { const stage=$("liveStage"); try { if(document.fullscreenElement) await document.exitFullscreen(); else if(stage.requestFullscreen) await stage.requestFullscreen(); else status("تمام‌صفحه در این مرورگر پشتیبانی نمی‌شود."); } catch(error) { status("تمام‌صفحه فعال نشد: "+(error.message||"خطای مرورگر")); } }

async function leave() {
  if (!room || busy) return;
  busy = true;
  updateButtons();

  try {
    if (micTrack) {
      await room.localParticipant.unpublishTrack(micTrack).catch(() => {});
      micTrack.stop();
      micTrack = null;
    }
    if (cameraTrack) {
      await room.localParticipant.unpublishTrack(cameraTrack).catch(() => {});
      removeTrack(cameraTrack);
      cameraTrack.stop();
      cameraTrack = null;
    }
    if (screenTracks.length) await stopScreenShare();
    await notifyHostDisconnect();
    await room.disconnect();
    room = null;
    stopCallClock();
    clearInterval(chatTimer);
    chatTimer = null;
    clearInterval(stageQueueTimer);
    stageQueueTimer = null;
    clearInterval(hostParticipantTimer);
    hostParticipantTimer = null;
    clearInterval(hostPollTimer);
    hostPollTimer = null;
    clearInterval(hostHeartbeatTimer);
    hostHeartbeatTimer = null;
    $("stageRequestPanel").hidden = true;
    $("hostParticipantPanel").hidden = true;
    $("hostPollPanel").hidden = true;
    $("roomChatPanel").hidden = true;
    $("liveStage").replaceChildren(
      Object.assign(document.createElement("p"), {
        className: "live-note",
        textContent: "از اتاق خارج شدی."
      })
    );
    status("اتصال قطع شد.");
  } finally {
    busy = false;
    updateButtons();
  }
}

$("hostPollForm").addEventListener("submit", createHostPoll);
$("roomChatForm").addEventListener("submit", sendRoomChat);
$("chatToggleButton").addEventListener("click", toggleRoomChat);
$("connectButton").addEventListener("click", connect);
$("micButton").addEventListener("click", toggleMicrophone);
$("cameraButton").addEventListener("click", toggleCamera);
$("switchCameraButton").addEventListener("click", switchCamera);
$("layoutButton").addEventListener("click", toggleVideoLayout);
$("fullscreenButton").addEventListener("click", toggleVideoFullscreen);
$("pipButton").addEventListener("click", togglePictureInPicture);
$("participantsButton").addEventListener("click", toggleParticipants);
$("closeParticipantsButton").addEventListener("click", toggleParticipants);
$("speakerButton").addEventListener("click", toggleRemoteAudio);
document.querySelectorAll("[data-reaction]").forEach(button=>button.addEventListener("click",()=>sendCallReaction(button.dataset.reaction)));
$("shareScreenButton").addEventListener("click", toggleScreenShare);
$("leaveButton").addEventListener("click", leave);

roomId = new URLSearchParams(location.search).get("room") || "";
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
  status("شناسه اتاق معتبر نیست.");
  $("connectButton").disabled = true;
}

if (!getToken()) {
  location.replace("blogger.html");
}

updateButtons();

window.addEventListener("pagehide", () => { void notifyHostDisconnect(); });
window.addEventListener("beforeunload", () => { void notifyHostDisconnect(); });
