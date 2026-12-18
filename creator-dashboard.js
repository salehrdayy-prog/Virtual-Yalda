(() => {
"use strict";
const TOKEN="virtual_yalda_token",USER="virtual_yalda_user";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const $=id=>document.getElementById(id);
const PRESENCE_KEY="virtual_yalda_presence_id";
let presenceTimer=null;
function getPresenceId(){let id=localStorage.getItem(PRESENCE_KEY);if(!id){id=crypto.randomUUID();localStorage.setItem(PRESENCE_KEY,id)}return id}
async function sendPresenceHeartbeat(){try{const response=await fetch(API+"/api/presence/heartbeat",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({visitorId:getPresenceId()})});const data=await response.json().catch(()=>({}));if(response.ok&&data.success&&$("creatorPresenceCount"))$("creatorPresenceCount").textContent=new Intl.NumberFormat("fa-IR").format(data.count)}catch{/* Dashboard remains usable when presence is unavailable. */}}
function startPresence(){sendPresenceHeartbeat();clearInterval(presenceTimer);presenceTimer=setInterval(sendPresenceHeartbeat,30000);window.addEventListener("pagehide",()=>clearInterval(presenceTimer),{once:true})}
let busy=false;
function getToken(){return localStorage.getItem(TOKEN)||""}
function exit(){localStorage.removeItem(TOKEN);localStorage.removeItem(USER);location.replace("index.html")}
async function api(path,options={}){const response=await fetch(API+path,{...options,headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json",...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(response.status===401||response.status===403){exit();throw new Error("نشست معتبر نیست یا دسترسی بلاگر فعال نیست.")}if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");return data}
function roomCard(room){
 const type=room.roomType==="audio"?"🎙️ صوتی":"📹 تصویری";
 const status=room.status==="ended"?"پایان‌یافته":room.status==="cancelled"?"لغوشده":"آماده";
 const article=document.createElement("article");article.className="room-item";
 const top=document.createElement("div");top.className="room-top";
 const title=document.createElement("strong");title.textContent=type+" · "+room.title;
 const state=document.createElement("span");state.textContent=status;
 top.append(title,state);article.append(top);
 const meta=document.createElement("div");meta.className="room-meta";meta.textContent="ظرفیت: "+room.capacity+" نفر · ایجاد: "+new Date(room.createdAt).toLocaleString("fa-IR");article.append(meta);
 if(["scheduled","live"].includes(room.status)){const join=document.createElement("button");join.type="button";join.className="room-end";join.textContent="ورود به اتاق زنده";join.addEventListener("click",()=>location.href="creator-room.html?room="+encodeURIComponent(room.id));article.append(join)}if(["scheduled","live","paused"].includes(room.status)){const btn=document.createElement("button");btn.type="button";btn.className="room-end";btn.textContent="پایان‌دادن به اتاق";btn.addEventListener("click",()=>endRoom(room.id,btn));article.append(btn)}
 return article;
}
async function loadRooms(){
 const list=$("roomList");list.replaceChildren();
 const data=await api("/api/creator/rooms");
 if(!data.rooms.length){const p=document.createElement("p");p.textContent="هنوز اتاقی نساخته‌ای.";list.append(p)}
 else data.rooms.forEach(room=>list.append(roomCard(room)));
 const select=$("assistantRoom");select.replaceChildren();
 const openRooms=data.rooms.filter(room=>["scheduled","live","paused"].includes(room.status));
 if(!openRooms.length){
  const option=document.createElement("option");option.value="";option.textContent="ابتدا یک اتاق باز بساز";select.append(option);select.disabled=true;
  $("assistantForm").querySelectorAll("input,button").forEach(el=>el.disabled=true);
  $("assistantStatus").textContent="برای تعیین مدیر کمکی، ابتدا یک اتاق بساز.";
  return;
 }
 select.disabled=false;$("assistantForm").querySelectorAll("input,button").forEach(el=>el.disabled=false);
 for(const room of openRooms){const option=document.createElement("option");option.value=room.id;option.textContent=(room.roomType==="audio"?"صوتی":"تصویری")+" · "+room.title;select.append(option)}
 await loadAssistant(select.value);
}

function setAssistantFields(assistant){
 $("assistantUsername").value=assistant?.username||"";
 $("assistantMute").checked=Boolean(assistant?.canMuteGuests);
 $("assistantStage").checked=Boolean(assistant?.canInviteToStage);
 $("assistantRequests").checked=Boolean(assistant?.canManageSpeechRequests);
 $("assistantChat").checked=Boolean(assistant?.canRestrictChat);
 $("assistantAbsence").checked=Boolean(assistant?.canManageDuringHostAbsence);
 $("removeAssistant").disabled=!assistant;
}
async function loadAssistant(roomId){
 if(!roomId)return;
 $("assistantStatus").textContent="در حال دریافت تنظیمات مدیر کمکی...";
 try{
  const data=await api("/api/creator/rooms/"+encodeURIComponent(roomId)+"/assistant");
  setAssistantFields(data.assistant);
  $("assistantStatus").textContent=data.assistant
   ? "مدیر فعلی: "+data.assistant.displayName+" ("+data.assistant.username+")"
   : "برای این اتاق هنوز مدیر کمکی تعیین نشده است.";
 }catch(error){$("assistantStatus").textContent=error.message}
}
async function saveAssistant(event){
 event.preventDefault();
 const roomId=$("assistantRoom").value;
 if(!roomId)return;
 const button=$("saveAssistant");button.disabled=true;
 const payload={
  username:$("assistantUsername").value.trim(),
  canMuteGuests:$("assistantMute").checked,
  canInviteToStage:$("assistantStage").checked,
  canManageSpeechRequests:$("assistantRequests").checked,
  canRestrictChat:$("assistantChat").checked,
  canManageDuringHostAbsence:$("assistantAbsence").checked
 };
 try{
  const data=await api("/api/creator/rooms/"+encodeURIComponent(roomId)+"/assistant",{method:"PUT",body:JSON.stringify(payload)});
  setAssistantFields(data.assistant);
  $("assistantStatus").textContent=data.message+" مدیر: "+data.assistant.displayName;
 }catch(error){$("assistantStatus").textContent=error.message}
 finally{button.disabled=false}
}
async function removeAssistant(){
 const roomId=$("assistantRoom").value;if(!roomId)return;
 const button=$("removeAssistant");button.disabled=true;
 try{
  const data=await api("/api/creator/rooms/"+encodeURIComponent(roomId)+"/assistant",{method:"DELETE",body:"{}"});
  setAssistantFields(null);$("assistantStatus").textContent=data.message;
 }catch(error){$("assistantStatus").textContent=error.message}
 finally{button.disabled=false}
}
async function endRoom(id,button){if(!confirm("از پایان‌دادن به این اتاق مطمئنی؟"))return;button.disabled=true;try{const data=await api("/api/creator/rooms/"+encodeURIComponent(id)+"/end",{method:"POST",body:"{}"});$("roomStatus").textContent=data.message;await loadRooms()}catch(error){$("roomStatus").textContent=error.message;button.disabled=false}}
async function createRoom(event){event.preventDefault();if(busy)return;busy=true;$("createRoom").disabled=true;$("createRoom").textContent="در حال ساخت...";
try{const payload={roomType:$("roomType").value,title:$("roomTitle").value.trim(),description:$("roomDescription").value.trim(),capacity:Number($("roomCapacity").value)};const data=await api("/api/creator/rooms",{method:"POST",body:JSON.stringify(payload)});$("roomStatus").textContent=data.message;$("roomForm").reset();$("roomCapacity").value="10";await loadRooms()}catch(error){$("roomStatus").textContent=error.message}finally{busy=false;$("createRoom").disabled=false;$("createRoom").textContent="ساخت اتاق"}}
document.addEventListener("DOMContentLoaded",async()=>{$("creatorLogout").addEventListener("click",exit);$("roomForm").addEventListener("submit",createRoom);$("assistantForm").addEventListener("submit",saveAssistant);$("removeAssistant").addEventListener("click",removeAssistant);$("assistantRoom").addEventListener("change",()=>loadAssistant($("assistantRoom").value));if(!getToken()){exit();return}if(!API){$("roomStatus").textContent="نشانی سرور تنظیم نشده است.";return}try{const me=await api("/api/me");if(me.user.role!=="blogger"){exit();return}$("creatorName").textContent=me.user.displayName;startPresence();await loadRooms()}catch(error){$("roomStatus").textContent=error.message}});
})();