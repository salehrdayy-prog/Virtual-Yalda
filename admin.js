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
async function login(event){
 event.preventDefault();const button=$("adminLoginButton");button.disabled=true;
 try{
  const response=await fetch(API+"/api/auth/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("adminUsername").value.trim(),password:$("adminPassword").value})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ورود مدیر انجام نشد.");
  localStorage.setItem(KEY,data.token);$("adminPassword").value="";$("adminLoginStatus").textContent="ورود موفق بود.";showPanel(true);await loadRequests();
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
 if(token()){showPanel(true);loadRequests()}else showPanel(false);
});
})();