(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const KEY="virtual_yalda_admin_token";
const token=()=>localStorage.getItem(KEY)||"";
function status(message){$("adminStatus").textContent=message}
function showPanel(visible){$("adminLoginPanel").hidden=visible;$("adminPanel").hidden=!visible}
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){localStorage.removeItem(KEY);showPanel(false);throw new Error(data.message||"نشست مدیر پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function makeRequest(item){
 const card=document.createElement("article");card.className="admin-request";
 const title=document.createElement("h2");title.textContent="#"+item.id+" · "+(item.advertiserName||item.contactName||"درخواست‌دهنده");
 const meta=document.createElement("div");meta.className="admin-meta";meta.textContent=(item.advertiserUsername||"بدون حساب") +" · "+item.status+" · "+new Date(item.createdAt).toLocaleString("fa-IR");
 const contact=document.createElement("p");contact.textContent="راه ارتباطی: "+item.contact;
 const details=document.createElement("p");details.textContent=item.details;
 card.append(title,meta,contact,details);
 if(item.status==="pending"||item.status==="under_review"){
  const actions=document.createElement("div");actions.className="admin-actions";
  const amount=document.createElement("input");amount.type="number";amount.min="1000";amount.max="1000000000";amount.step="1000";amount.placeholder="مبلغ تایید (تومان)";
  const approve=document.createElement("button");approve.type="button";approve.textContent="تایید و تعیین مبلغ";approve.addEventListener("click",()=>review(item.id,"approved",amount.value,approve));
  const reject=document.createElement("button");reject.type="button";reject.className="reject";reject.textContent="رد درخواست";reject.addEventListener("click",()=>review(item.id,"rejected",0,reject));
  actions.append(amount,approve,reject);card.append(actions);
 }else{
  const payment=document.createElement("p");payment.textContent=item.status==="approved"?"مبلغ تاییدشده: "+Number(item.approvedAmountToman||0).toLocaleString("fa-IR")+" تومان · وضعیت پرداخت: "+item.paymentStatus:"این درخواست رد شده است.";
  card.append(payment);
 }
 return card;
}
async function loadRequests(){
 if(!token()){showPanel(false);return}
 status("در حال دریافت درخواست‌ها...");
 try{
  const filter=$("adminStatusFilter").value;
  const data=await request("/api/admin/advertising/requests"+(filter?"?status="+encodeURIComponent(filter):""));
  const list=$("adminRequestList");list.replaceChildren();
  if(!data.requests.length){const p=document.createElement("p");p.textContent="درخواستی برای نمایش وجود ندارد.";list.append(p)}
  else data.requests.forEach(item=>list.append(makeRequest(item)));
  status("تعداد درخواست‌ها: "+data.requests.length);
  showPanel(true);
 }catch(error){status(error.message||"دریافت درخواست‌ها ممکن نشد.")}
}
async function review(id,decision,amount,button){
 if(decision==="approved"&&(!Number.isSafeInteger(Number(amount))||Number(amount)<1000)){status("برای تایید، مبلغ معتبر به تومان وارد کن.");return}
 button.disabled=true;
 try{
  const data=await request("/api/admin/advertising/requests/"+encodeURIComponent(id)+"/review","POST",{status:decision,approvedAmountToman:Number(amount)||0});
  status(data.message||"بررسی ثبت شد.");await loadRequests();
 }catch(error){status(error.message||"ثبت تصمیم ممکن نشد.");button.disabled=false}
}

async function loadRoomMonitor(){
 const list=$("adminRoomList");if(!list)return;list.replaceChildren();
 try{
  const data=await request("/api/admin/rooms/monitor");
  if(!data.rooms.length){const p=document.createElement("p");p.textContent="اتاق فعالی وجود ندارد.";list.append(p)}
  data.rooms.forEach(room=>{
   const card=document.createElement("article");card.className="admin-request";
   const title=document.createElement("h2");title.textContent=(room.roomType==="audio"?"صوتی":"تصویری")+" · "+room.title;
   const meta=document.createElement("p");meta.textContent="وبلاگر: "+room.creatorName+" · وضعیت: "+room.status+" · مهمان‌ها: "+room.activeGuests+" از "+room.capacity;
   const away=document.createElement("p");away.textContent=room.hostAway?"وبلاگر خارج از اتاق است · زمان بازگشت: "+Math.floor(room.hostReturnSeconds/60)+":"+String(room.hostReturnSeconds%60).padStart(2,"0"):"وبلاگر در مهلت غیبت نیست.";
   const button=document.createElement("button");button.type="button";button.textContent="رویدادهای اتاق";button.addEventListener("click",()=>loadRoomEvents(room.id,card));
   card.append(title,meta,away,button);list.append(card);
  });
  $("roomMonitorStatus").textContent="اتاق‌های فعال: "+data.rooms.length;
 }catch(error){$("roomMonitorStatus").textContent=error.message||"پایش اتاق‌ها ممکن نشد."}
}
async function loadRoomEvents(roomId,container){
 try{
  const data=await request("/api/admin/rooms/"+encodeURIComponent(roomId)+"/events");
  const box=document.createElement("div");box.className="admin-meta";
  data.events.forEach(item=>{const p=document.createElement("p");p.textContent=(item.eventType||"رویداد")+" · "+(item.actorName||"سامانه")+" · "+new Date(item.createdAt).toLocaleString("fa-IR");box.append(p)});
  const old=container.querySelector(".room-events");if(old)old.remove();box.className="room-events";container.append(box);
 }catch(error){status(error.message||"گزارش رویدادها دریافت نشد.")}
}
async function loadUserReports(){
 const list=$("adminUserReportsList");if(!list)return;list.replaceChildren();
 try{
  const filter=$("userReportStatusFilter").value;
  const data=await request("/api/admin/users/reports"+(filter?"?status="+encodeURIComponent(filter):""));
  if(!data.reports.length){const p=document.createElement("p");p.textContent="گزارشی برای نمایش وجود ندارد.";list.append(p)}
  data.reports.forEach(item=>{
   const card=document.createElement("article");card.className="admin-request";
   const title=document.createElement("h2");title.textContent="#"+item.id+" · "+item.reportedName+" ("+item.reportedUsername+")";
   const meta=document.createElement("p");meta.className="admin-meta";meta.textContent="گزارش‌دهنده: "+item.reporterName+" ("+item.reporterUsername+") · "+item.category+" · "+new Date(item.createdAt).toLocaleString("fa-IR");
   const details=document.createElement("p");details.textContent=item.details;
   card.append(title,meta,details);
   if(item.status==="pending"){
    const actions=document.createElement("div");actions.className="admin-actions";
    [["reviewed","ثبت بررسی"],["action_taken","اقدام انجام شد"],["dismissed","رد گزارش"]].forEach(([value,label])=>{
     const button=document.createElement("button");button.type="button";button.textContent=label;
     if(value==="dismissed")button.className="reject";
     button.addEventListener("click",()=>reviewUserReport(item.id,value,button));actions.append(button);
    });
    card.append(actions);
   }else{const state=document.createElement("p");state.textContent="وضعیت: "+item.status;card.append(state)}
   list.append(card);
  });
  $("userReportsStatus").textContent="تعداد گزارش‌ها: "+data.reports.length;
 }catch(error){$("userReportsStatus").textContent=error.message||"دریافت گزارش کاربران ممکن نشد."}
}
async function reviewUserReport(id,statusValue,button){
 button.disabled=true;
 try{await request("/api/admin/users/reports/"+encodeURIComponent(id)+"/review","POST",{status:statusValue});await loadUserReports()}
 catch(error){$("userReportsStatus").textContent=error.message||"ثبت نتیجه ممکن نشد.";button.disabled=false}
}

async function loadAudit(){
 const list=$("adminAuditList");if(!list)return;list.replaceChildren();
 try{
  const data=await request("/api/admin/audit/recent");
  if(!data.logs.length){const p=document.createElement("p");p.textContent="هنوز رویداد مدیریتی ثبت نشده است.";list.append(p)}
  data.logs.forEach(item=>{
   const card=document.createElement("article");card.className="admin-request";
   const title=document.createElement("h2");title.textContent=item.actionKey;
   const meta=document.createElement("p");meta.className="admin-meta";meta.textContent=(item.actorName||"مدیر")+" · "+item.outcome+" · "+new Date(item.createdAt).toLocaleString("fa-IR");
   const target=document.createElement("p");target.textContent=(item.targetType||"")+" "+(item.targetId||"");
   card.append(title,meta,target);list.append(card);
  });
  $("auditStatus").textContent="رویدادهای نمایش‌داده‌شده: "+data.logs.length;
 }catch(error){$("auditStatus").textContent=error.message||"گزارش مدیریتی دریافت نشد."}
}

async function login(event){
 event.preventDefault();const button=$("adminLoginButton");button.disabled=true;
 try{
  const response=await fetch(API+"/api/auth/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("adminUsername").value.trim(),password:$("adminPassword").value})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ورود مدیر انجام نشد.");
  localStorage.setItem(KEY,data.token);$("adminPassword").value="";$("adminLoginStatus").textContent="ورود موفق بود.";showPanel(true);await loadRequests();loadRoomMonitor();loadAudit();loadUserReports();
 }catch(error){$("adminLoginStatus").textContent=error.message||"ورود ممکن نشد."}
 finally{button.disabled=false}
}
async function logout(){
 try{if(token())await request("/api/auth/admin/logout","POST",{})}catch{}
 localStorage.removeItem(KEY);showPanel(false);$("adminLoginStatus").textContent="از پنل خارج شدی.";
}
document.addEventListener("DOMContentLoaded",()=>{
 $("adminLoginForm").addEventListener("submit",login);
 $("adminLogout").addEventListener("click",logout);
 $("adminStatusFilter").addEventListener("change",loadRequests);
 $("refreshRooms").addEventListener("click",loadRoomMonitor);$("refreshAudit").addEventListener("click",loadAudit);\n  $("refreshUserReports").addEventListener("click",loadUserReports);$("userReportStatusFilter").addEventListener("change",loadUserReports);
 if(token()){showPanel(true);loadRequests();loadRoomMonitor();loadAudit();loadUserReports()}else showPanel(false);
});
})();