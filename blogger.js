(() => {
"use strict";
const $=id=>document.getElementById(id);
const TOKEN_KEY="virtual_yalda_token",USER_KEY="virtual_yalda_user";
const API_BASE=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
let mode="register",busy=false;
function setMode(next){mode=next;$("registerFields").hidden=mode==="login";$("registerTab").classList.toggle("active",mode==="register");$("loginTab").classList.toggle("active",mode==="login");$("submitBlogger").textContent=mode==="register"?"ساخت حساب بلاگر":"ورود به حساب بلاگر";$("password").autocomplete=mode==="register"?"new-password":"current-password";$("passwordHint").hidden=mode==="login";$("bloggerMessage").textContent="";}
async function submit(event){event.preventDefault();if(busy)return;const username=$("username").value.trim();const password=$("password").value;const payload={username,password};if(mode==="register")payload.displayName=$("displayName").value.trim();if(mode==="register"&&!/^@[A-Za-z0-9_]{4,31}$/.test(username)){$("bloggerMessage").textContent="نام کاربری باید با @ شروع شود و پس از آن حداقل ۴ حرف یا عدد داشته باشد.";return}if(password.length<8){$("bloggerMessage").textContent="رمز عبور باید حداقل ۸ نویسه داشته باشد.";return}busy=true;$("submitBlogger").disabled=true;$("submitBlogger").textContent="در حال اتصال...";$("bloggerMessage").textContent="";
try{const response=await fetch(API_BASE+(mode==="register"?"/api/auth/blogger/register":"/api/auth/blogger/login"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const data=await response.json().catch(()=>({}));if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");localStorage.setItem(TOKEN_KEY,data.token);localStorage.setItem(USER_KEY,JSON.stringify(data.user));window.location.assign("creator-dashboard.html");}
catch(error){$("bloggerMessage").textContent=error.message||"ارتباط با سرور برقرار نشد."}
finally{busy=false;$("submitBlogger").disabled=false;$("submitBlogger").textContent=mode==="register"?"ساخت حساب بلاگر":"ورود به حساب بلاگر"}}
document.addEventListener("DOMContentLoaded",()=>{$("registerTab").addEventListener("click",()=>setMode("register"));$("loginTab").addEventListener("click",()=>setMode("login"));$("bloggerForm").addEventListener("submit",submit);setMode("register")});
})();