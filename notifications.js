(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
let busy=false;
function safeActionUrl(value){
 const url=String(value||"").trim();
 if(!url||url.startsWith("http:")||url.startsWith("https:")||url.startsWith("//")||url.includes(".."))return "";
 return /^[A-Za-z0-9._/?=&%-]+$/.test(url)?url:"";
}
function makeCard(item){
 const card=document.createElement("article");card.className="notification-card"+(!item.readAt?" unread":"");
 const body=document.createElement("div");
 const title=document.createElement("h2");title.textContent=item.title||"اعلان جدید";
 const text=document.createElement("p");text.textContent=item.body||"";
 const meta=document.createElement("div");meta.className="notification-meta";meta.textContent=new Date(item.createdAt).toLocaleString("fa-IR");
 body.append(title,text,meta);
 const actions=document.createElement("div");actions.className="notification-actions";
 const actionUrl=safeActionUrl(item.actionUrl);
 if(actionUrl){const link=document.createElement("a");link.href=actionUrl;link.textContent="مشاهده";actions.append(link)}
 if(!item.readAt){const button=document.createElement("button");button.type="button";button.textContent="خوانده شد";button.addEventListener("click",()=>markRead(item.id,button));actions.append(button)}
 card.append(body,actions);return card;
}
async function load(){
 if(!token()||!API){location.replace("index.html");return}
 try{
  const response=await fetch(API+"/api/notifications",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(response.status===401){location.replace("index.html");return}
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت اعلان‌ها ممکن نشد.");
  $("notificationCount").textContent="اعلان خوانده‌نشده: "+(data.unreadCount||0);
  const list=$("notificationList");list.replaceChildren();
  if(!data.notifications.length){const p=document.createElement("p");p.textContent="فعلاً اعلانی نداری.";list.append(p);return}
  data.notifications.forEach(item=>list.append(makeCard(item)));
  $("notificationsStatus").textContent="اعلان‌ها به‌روز هستند.";
 }catch(error){$("notificationsStatus").textContent=error.message||"ارتباط با سرور برقرار نشد."}
}
async function markRead(id,button){
 button.disabled=true;
 try{
  const response=await fetch(API+"/api/notifications/"+encodeURIComponent(id)+"/read",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:"{}"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"به‌روزرسانی اعلان ممکن نشد.");
  await load();
 }catch(error){$("notificationsStatus").textContent=error.message||"به‌روزرسانی اعلان ممکن نشد.";button.disabled=false}
}
async function readAll(){
 if(busy)return;busy=true;$("readAllButton").disabled=true;
 try{
  const response=await fetch(API+"/api/notifications/read-all",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:"{}"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"علامت‌گذاری اعلان‌ها ممکن نشد.");
  await load();
 }catch(error){$("notificationsStatus").textContent=error.message||"درخواست انجام نشد."}
 finally{busy=false;$("readAllButton").disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{$("readAllButton").addEventListener("click",readAll);load()});
})();