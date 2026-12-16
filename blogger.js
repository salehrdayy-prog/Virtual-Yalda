(() => {
"use strict";
const $=id=>document.getElementById(id);
const TOKEN_KEY="virtual_yalda_token",USER_KEY="virtual_yalda_user";
const API_BASE=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
let mode="register",busy=false;
function setMode(next){
 mode=next;
 $("registerFields").hidden=mode==="login";
 $("registerTab").classList.toggle("active",mode==="register");
 $("loginTab").classList.toggle("active",mode==="login");
 $("submitBlogger").textContent=mode==="register"?"ساخت حساب بلاگر":"ورود به حساب بلاگر";
 $("password").autocomplete=mode==="register"?"new-password":"current-password";
 $("passwordHint").hidden=mode==="login";
 $("bloggerMessage").textContent="";
}
function showMessage(message,type="error"){
 const el=$("bloggerMessage");el.textContent=message;
 el.style.color=type==="success"?"#8fe0b0":"#f0c982";
}
async function submit(event){
 event.preventDefault();
 if(busy)return;
 if(!API_BASE){showMessage("نشانی سرور تنظیم نشده است. لطفاً بعداً دوباره تلاش کن.");return;}
 const username=$("username").value.trim();
 const password=$("password").value;
 const payload={username,password};
 if(mode==="register")payload.displayName=$("displayName").value.trim();
 if(mode==="register"&&!/^@[A-Za-z0-9_]{4,31}$/.test(username)){showMessage("نام کاربری باید با @ شروع شود و پس از آن حداقل ۴ حرف یا عدد داشته باشد.");return;}
 if(mode==="register"&&payload.displayName.length<2){showMessage("نام و نام خانوادگی را کامل وارد کن.");return;}
 if(password.length<8||password.length>128){showMessage("رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد.");return;}
 busy=true;$("submitBlogger").disabled=true;$("submitBlogger").textContent="در حال اتصال به سرور...";showMessage("در حال ارسال درخواست...");
 try{
  const endpoint=API_BASE+(mode==="register"?"/api/auth/blogger/register":"/api/auth/blogger/login");
  const response=await fetch(endpoint,{method:"POST",mode:"cors",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload)});
  const raw=await response.text();let data={};
  try{data=raw?JSON.parse(raw):{};}catch{}
  if(!response.ok||!data.success){
   if(response.status===404)throw new Error("نسخه جدید سرور هنوز منتشر نشده است. منتظر تکمیل انتشار Render بمان.");
   if(response.status===429)throw new Error("تعداد تلاش‌ها زیاد شده؛ ۱۵ دقیقه بعد دوباره امتحان کن.");
   throw new Error(data.message||("سرور درخواست را نپذیرفت (کد "+response.status+")."));
  }
  if(!data.token||!data.user)throw new Error("پاسخ سرور ناقص بود؛ دوباره تلاش کن.");
  localStorage.setItem(TOKEN_KEY,data.token);
  localStorage.setItem(USER_KEY,JSON.stringify(data.user));
  showMessage("حساب با موفقیت تأیید شد؛ در حال ورود...", "success");
  window.location.replace("creator-dashboard.html");
 }catch(error){
  if(error instanceof TypeError)showMessage("ارتباط با سرور برقرار نشد. ممکن است سرور هنوز در حال انتشار باشد یا اتصال اینترنت قطع شده باشد.");
  else showMessage(error.message||"خطای نامشخص هنگام ثبت‌نام رخ داد.");
 }finally{
  busy=false;$("submitBlogger").disabled=false;
  $("submitBlogger").textContent=mode==="register"?"ساخت حساب بلاگر":"ورود به حساب بلاگر";
 }
}
document.addEventListener("DOMContentLoaded",()=>{
 $("registerTab").addEventListener("click",()=>setMode("register"));
 $("loginTab").addEventListener("click",()=>setMode("login"));
 $("bloggerForm").addEventListener("submit",submit);
 setMode("register");
});
})();