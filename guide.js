(() => {
"use strict";
const steps=[
 {title:"به پنل مهمان خوش آمدی",text:"از داشبورد می‌توانی به بازی‌ها، چالش‌ها، اتاق‌های صوتی و تصویری و چت عمومی دسترسی داشته باشی."},
 {title:"پروفایل و حریم خصوصی",text:"نام نمایشی تو برای دیگران دیده می‌شود. از صفحه پروفایل مشخص کن معرفی و علاقه‌مندی‌هایت نمایش داده شوند یا نه."},
 {title:"بازی و چالش",text:"در بازی‌های انفرادی رکورد بگیر. برای چالش‌های برگزارکنندگان پاسخ‌ها را ذخیره کن و وقتی آماده شدی تحویل نهایی بده."},
 {title:"بازی گروهی",text:"می‌توانی داستان مشترک بسازی، به دوئل اطلاعاتی دونفره یا مسابقه گروهی بپیوندی. امتیاز مسابقه چندنفره در سرور محاسبه می‌شود."},
 {title:"اتاق زنده",text:"اتاق صوتی یا تصویری را انتخاب کن. قبل از فعال‌کردن میکروفون یا دوربین، اجازه مرورگر را بررسی کن؛ کنترل روشن‌کردن با خود توست."},
 {title:"چت و گزارش",text:"نام افراد در چت قابل انتخاب است. با بازکردن پروفایل می‌توانی واکنش ثبت کنی، نظر بگذاری یا رفتار نامناسب را گزارش بدهی."},
 {title:"اعلان‌ها و پیگیری",text:"اعلان‌های تازه، علاقه‌مندی‌ها و وضعیت گزارش‌های ارسالی را از بخش حساب پیگیری کن."}
];
let index=0;
const $=id=>document.getElementById(id);
function render(){
 const step=steps[index];$("guideTourTitle").textContent=step.title;$("guideTourText").textContent=step.text;
 $("guideStepCount").textContent="مرحله "+(index+1)+" از "+steps.length;
 $("guideProgress").style.width=((index+1)/steps.length*100)+"%";
 $("guidePrevious").disabled=index===0;
 $("guideNext").textContent=index===steps.length-1?"پایان":"مرحله بعد";
}
function close(){$("guideTour").hidden=true}
document.addEventListener("DOMContentLoaded",()=>{
 $("startGuideTour").addEventListener("click",()=>{index=0;$("guideTour").hidden=false;render();$("guideTour").scrollIntoView({behavior:"auto",block:"start"})});
 $("guidePrevious").addEventListener("click",()=>{if(index>0){index--;render()}});
 $("guideNext").addEventListener("click",()=>{if(index<steps.length-1){index++;render()}else close()});
 $("guideClose").addEventListener("click",close);
});
})();