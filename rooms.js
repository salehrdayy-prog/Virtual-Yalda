(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
function hasAccount(){try{const u=JSON.parse(localStorage.getItem("virtual_yalda_user")||"null");return Boolean(u&&u.id&&u.username&&u.role==="guest")}catch{return false}}
const $=id=>document.getElementById(id);
const type=new URLSearchParams(location.search).get("type")==="audio"?"audio":"video";
let refreshTimer=null,countdownTimer=null,loading=false;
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
  deadline.className="room-wait-note room-countdown";
  deadline.dataset.deadline=room.hostReturnDeadline;
  deadline.textContent="در انتظار بازگشت وبلاگر...";
  card.append(deadline);
 }
 if(room.status==="ended"||room.status==="cancelled"){
  const closed=document.createElement("p");closed.className="room-closed-note";
  closed.textContent="این اتاق پایان یافته و امکان ورود به آن وجود ندارد.";
  card.append(closed);
  if(room.hasParticipated){
   if(room.hasRated){
    const rated=document.createElement("p");rated.className="room-rated-note";rated.textContent="از قبل به این وبلاگر امتیاز داده‌ای.";card.append(rated);
   }else{
    const rating=document.createElement("div");rating.className="room-rating";
    const label=document.createElement("span");label.textContent="به وبلاگر امتیاز بده:";rating.append(label);
    for(let value=1;value<=5;value++){
     const button=document.createElement("button");button.type="button";button.textContent=String(value);button.setAttribute("aria-label","امتیاز "+value+" از ۵");
     button.addEventListener("click",async()=>{
      button.disabled=true;
      try{
       const response=await fetch(API+"/api/rooms/"+encodeURIComponent(room.id)+"/feedback",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify({rating:value})});
       const data=await response.json().catch(()=>({}));
       if(!response.ok||!data.success)throw new Error(data.message||"ثبت امتیاز ممکن نشد.");
       status(data.message||"امتیاز ثبت شد.");await load();
      }catch(error){status(error.message||"ثبت امتیاز ممکن نشد.");button.disabled=false}
     });
     rating.append(button);
    }
    card.append(rating);
   }
  }
 }else if(room.isAssistant){
  const button=document.createElement("button");button.className="join-room";
  button.textContent=room.canAssistantJoin?"ورود به‌عنوان مدیر کمکی":"مجوز ورود مدیر کمکی فعال نیست";
  button.disabled=!room.canAssistantJoin;
  button.addEventListener("click",()=>location.href="assistant-room.html?room="+encodeURIComponent(room.id));
  card.append(button);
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
 if(!token()||!hasAccount()){location.replace("index.html");return}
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
function updateCountdowns(){
 document.querySelectorAll(".room-countdown[data-deadline]").forEach(el=>{
  const remaining=Math.max(0,Date.parse(el.dataset.deadline)-Date.now());
  const seconds=Math.ceil(remaining/1000);
  const minutes=Math.floor(seconds/60),rest=seconds%60;
  el.textContent=remaining>0
   ? "وبلاگر موقتاً خارج شده است · مهلت بازگشت: "+String(minutes).padStart(2,"0")+":"+String(rest).padStart(2,"0")
   : "مهلت بازگشت تمام شده؛ اتاق در حال بسته‌شدن است.";
 });
}
document.addEventListener("DOMContentLoaded",()=>{
 load();
 refreshTimer=setInterval(load,15000);
 countdownTimer=setInterval(updateCountdowns,1000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)load()});
});
})();
