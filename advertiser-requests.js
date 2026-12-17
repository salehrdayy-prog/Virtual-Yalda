(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const labels={pending:"در انتظار بررسی",under_review:"در حال بررسی",approved:"تایید شده",rejected:"رد شده",closed:"بسته شده"};
async function load(){
 if(!API||!token()){location.replace("index.html");return}
 try{
  const response=await fetch(API+"/api/advertising/my-requests",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(response.status===401){location.replace("index.html");return}
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت درخواست‌ها ممکن نشد.");
  const list=$("adRequestList");list.replaceChildren();
  if(!data.requests.length){const p=document.createElement("p");p.textContent="هنوز درخواست تبلیغاتی ثبت نکرده‌ای.";list.append(p)}
  data.requests.forEach(item=>{
   const card=document.createElement("article");card.className="ad-request-card";
   const title=document.createElement("h2");title.textContent="درخواست شماره "+item.id;
   const meta=document.createElement("div");meta.className="ad-request-meta";meta.textContent="تاریخ ثبت: "+new Date(item.createdAt).toLocaleString("fa-IR");
   const details=document.createElement("p");details.textContent=item.details;
   const state=document.createElement("p");state.className="ad-request-status";state.textContent="وضعیت: "+(labels[item.status]||item.status);
   card.append(title,meta,details,state);
   if(item.status==="approved"){
    const payment=document.createElement("div");payment.className="ad-request-payment waiting";
    payment.textContent="مبلغ تاییدشده: "+Number(item.approvedAmountToman||0).toLocaleString("fa-IR")+" تومان · وضعیت پرداخت: "+(item.paymentStatus==="pending"?"در انتظار پرداخت":item.paymentStatus);
    const note=document.createElement("p");note.textContent="درخواست تایید شده است؛ پرداخت فقط پس از اعلام روش پرداخت رسمی انجام می‌شود.";
    card.append(payment,note);
   }else if(item.status==="rejected"){
    const note=document.createElement("p");note.textContent="درخواست رد شده است و پرداختی لازم نیست.";card.append(note);
   }else{
    const note=document.createElement("p");note.textContent="تا پایان بررسی، نیازی به پرداخت نیست.";card.append(note);
   }
   list.append(card);
  });
  $("adRequestsStatus").textContent="تعداد درخواست‌ها: "+data.requests.length;
 }catch(error){$("adRequestsStatus").textContent=error.message||"ارتباط با سرور برقرار نشد."}
}
document.addEventListener("DOMContentLoaded",load);
})();