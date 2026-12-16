(() => {
"use strict";
const TOKEN="virtual_yalda_token",USER="virtual_yalda_user";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const $=id=>document.getElementById(id);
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
async function loadRooms(){const list=$("roomList");list.replaceChildren();const data=await api("/api/creator/rooms");if(!data.rooms.length){const p=document.createElement("p");p.textContent="هنوز اتاقی نساخته‌ای.";list.append(p);return}data.rooms.forEach(room=>list.append(roomCard(room)))}
async function endRoom(id,button){if(!confirm("از پایان‌دادن به این اتاق مطمئنی؟"))return;button.disabled=true;try{const data=await api("/api/creator/rooms/"+encodeURIComponent(id)+"/end",{method:"POST",body:"{}"});$("roomStatus").textContent=data.message;await loadRooms()}catch(error){$("roomStatus").textContent=error.message;button.disabled=false}}
async function createRoom(event){event.preventDefault();if(busy)return;busy=true;$("createRoom").disabled=true;$("createRoom").textContent="در حال ساخت...";
try{const payload={roomType:$("roomType").value,title:$("roomTitle").value.trim(),description:$("roomDescription").value.trim(),capacity:Number($("roomCapacity").value)};const data=await api("/api/creator/rooms",{method:"POST",body:JSON.stringify(payload)});$("roomStatus").textContent=data.message;$("roomForm").reset();$("roomCapacity").value="10";await loadRooms()}catch(error){$("roomStatus").textContent=error.message}finally{busy=false;$("createRoom").disabled=false;$("createRoom").textContent="ساخت اتاق"}}
document.addEventListener("DOMContentLoaded",async()=>{$("creatorLogout").addEventListener("click",exit);$("roomForm").addEventListener("submit",createRoom);if(!getToken()){exit();return}if(!API){$("roomStatus").textContent="نشانی سرور تنظیم نشده است.";return}try{const me=await api("/api/me");if(me.user.role!=="blogger"){exit();return}$("creatorName").textContent=me.user.displayName;await loadRooms()}catch(error){$("roomStatus").textContent=error.message}});
})();