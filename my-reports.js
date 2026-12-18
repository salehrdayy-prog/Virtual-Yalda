(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const $=id=>document.getElementById(id);
const statusLabels={pending:"در انتظار بررسی",reviewed:"بررسی‌شده",action_taken:"اقدام انجام شد",dismissed:"مختومه"};
const categoryLabels={harassment:"آزار و رفتار توهین‌آمیز",spam:"هرزنامه یا تبلیغات مزاحم",impersonation:"جعل هویت",inappropriate:"محتوای نامناسب",other:"سایر"};
async function load(){
 if(!API||!token()){location.replace("index.html");return}
 try{
  const response=await fetch(API+"/api/profile/reports/mine",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(response.status===401){location.replace("index.html");return}
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت گزارش‌ها ممکن نشد.");
  const list=$("myReportList");list.replaceChildren();
  if(!data.reports.length){$("myReportsStatus").textContent="هنوز گزارشی ارسال نکرده‌ای.";return}
  for(const item of data.reports){
   const card=document.createElement("article");card.className="my-report-card";
   const top=document.createElement("div");top.className="my-report-top";
   const title=document.createElement("h2");title.textContent=item.reportedDisplayName||item.reportedUsername||"کاربر";
   const badge=document.createElement("span");badge.className="my-report-status";badge.textContent=statusLabels[item.status]||item.status;
   top.append(title,badge);
   const category=document.createElement("p");category.textContent="دسته‌بندی: "+(categoryLabels[item.category]||item.category);
   const details=document.createElement("p");details.textContent=item.details||"";
   const date=document.createElement("div");date.className="my-report-meta";date.textContent="تاریخ ارسال: "+new Date(item.createdAt).toLocaleString("fa-IR");
   card.append(top,category,details,date);list.append(card);
  }
  $("myReportsStatus").textContent="تعداد گزارش‌ها: "+data.reports.length;
 }catch(error){$("myReportsStatus").textContent=error.message||"دریافت گزارش‌ها ممکن نشد."}
}
document.addEventListener("DOMContentLoaded",load);
})();