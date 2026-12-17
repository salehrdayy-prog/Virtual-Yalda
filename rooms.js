(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const $=id=>document.getElementById(id);
const type=new URLSearchParams(location.search).get("type")==="audio"?"audio":"video";
let refreshTimer=null,loading=false;
function status(message){$("roomsStatus").textContent=message}
function makeCard(room){
 const card=document.createElement("article");card.className="live-room-card";
 const top=document.createElement("div");top.className="room-card-top";
 const h=document.createElement("h3");h.textContent=room.title;
 const state=document.createElement("span");state.className="room-state";
 if(room.status==="ended"||room.status==="cancelled"){state.textContent="بسته‌شده";state.dataset.state="closed"}
 else if(room.hostAway){state.textContent="در انتظار بازگشت وبلاگر";state.dataset.state="waiting"}
 else{state.textContent="در حال برگزاری";state.dataset.state="live"}
 top.append(h,state);
 const meta=document.createElement("div");meta.className="live-room-meta";
 meta.textContent="برگزارکننده: "+room.creatorName+" · ظرفیت: "+room.capacity+" نفر";
 card.append(top,meta);
 if(room.hostAway&&room.hostReturnDeadline){
  const deadline=document.createElement("p");deadline.className="room-wait-note";
  deadline.textContent="وبلاگر موقتاً خارج شده است؛ اتاق تا پایان مهلت پنج‌دقیقه‌ای بازگشت فعال می‌ماند.";
  card.append(deadline);
 }
 if(room.status==="ended"||room.status==="cancelled"){
  const closed=document.createElement("p");closed.className="room-closed-note";
  closed.textContent="این اتاق پایان یافته و امکان ورود به آن وجود ندارد.";
  card.append(closed);
 }else{
  const button=document.createElement("button");button.className="join-room";
  button.textContent=room.hostAway?"ورود موقتاً غیرفعال است":"ورود به اتاق";
  button.disabled=!room.canJoin;
  button.addEventListener("click",()=>location.href="guest-room.html?room="+encodeURIComponent(room.id));
  card.append(button);
 }
 return card;
}
async function load(){
 if(loading)return;loading=true;
 if(!token()){location.replace("index.html");return}
 if(!API){status("نشانی سرور تنظیم نشده است.");loading=false;return}
 $("roomsTitle").textContent=type==="audio"?"اتاق‌های صوتی":"اتاق‌های تصویری";
 $("audioTab").classList.toggle("active",type==="audio");$("videoTab").classList.toggle("active",type==="video");
 try{
  const response=await fetch(API+"/api/rooms/live",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(response.status===401){location.replace("index.html");return}
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت اتاق‌ها ناموفق بود.");
  const list=$("roomList");list.replaceChildren();
  const rooms=(data.rooms||[]).filter(r=>r.roomType===type);
  if(!rooms.length){const p=document.createElement("p");p.textContent="فعلاً اتاقی در این بخش ثبت نشده است.";list.append(p)}
  else rooms.forEach(room=>list.append(makeCard(room)));
  status("فهرست اتاق‌ها به‌روز است.");
 }catch(error){status(error.message||"ارتباط با سرور برقرار نشد.")}
 finally{loading=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 load();
 refreshTimer=setInterval(load,15000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)load()});
});
})();
