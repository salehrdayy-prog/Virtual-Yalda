(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const $=id=>document.getElementById(id);
const type=new URLSearchParams(location.search).get("type")==="audio"?"audio":"video";
function status(message){$("roomsStatus").textContent=message}
async function load(){if(!token()){location.replace("index.html");return}if(!API){status("نشانی سرور تنظیم نشده است.");return}
$("roomsTitle").textContent=type==="audio"?"اتاق‌های صوتی":"اتاق‌های تصویری";
$("audioTab").classList.toggle("active",type==="audio");$("videoTab").classList.toggle("active",type==="video");
try{const response=await fetch(API+"/api/rooms/live",{headers:{Authorization:"Bearer "+token()}});const data=await response.json().catch(()=>({}));if(response.status===401){location.replace("index.html");return}if(!response.ok||!data.success)throw new Error(data.message||"دریافت اتاق‌ها ناموفق بود.");
const list=$("roomList");list.replaceChildren();const rooms=(data.rooms||[]).filter(r=>r.roomType===type);
if(!rooms.length){const p=document.createElement("p");p.textContent="فعلاً اتاق زنده‌ای در این بخش وجود ندارد.";list.append(p);return}
for(const room of rooms){const card=document.createElement("article");card.className="live-room-card";const h=document.createElement("h3");h.textContent=room.title;const meta=document.createElement("div");meta.className="live-room-meta";meta.textContent="برگزارکننده: "+room.creatorName+" · ظرفیت: "+room.capacity+" نفر";const button=document.createElement("button");button.className="join-room";button.textContent="ورود به اتاق";button.addEventListener("click",()=>location.href="guest-room.html?room="+encodeURIComponent(room.id));card.append(h,meta,button);list.append(card)}
}catch(error){status(error.message||"ارتباط با سرور برقرار نشد.")}}
document.addEventListener("DOMContentLoaded",load);
})();