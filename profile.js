(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
function status(message){$("profileStatus").textContent=message}
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function fill(profile){
 $("profileUsername").value=profile.username||"";
 $("openPublicProfile").href="public-profile.html?user="+encodeURIComponent(profile.username||"");
 $("profileDisplayName").value=profile.displayName||"";
 $("profileBiography").value=profile.biography||"";
 $("profileInterests").value=Array.isArray(profile.interests)?profile.interests.join("، "):"";
 $("isPrivate").checked=Boolean(profile.isPrivate);
 $("profileVisible").checked=profile.profileVisible!==false;
 $("isHidden").checked=Boolean(profile.isHidden);
 $("commentsEnabled").checked=profile.commentsEnabled!==false;
 $("showBiography").checked=profile.showBiography!==false;
 $("showInterests").checked=profile.showInterests!==false;
}
async function load(){
 if(!token()||!API){location.replace("index.html");return}
 try{const data=await request("/api/profile/me");fill(data.profile);status("پروفایل بارگذاری شد.")}
 catch(error){status(error.message||"دریافت پروفایل ممکن نشد.")}
}
async function save(){
 const button=$("saveProfile");button.disabled=true;
 const interests=$("profileInterests").value.split(/[،,]/).map(x=>x.trim()).filter(Boolean).slice(0,10);
 const payload={
  biography:$("profileBiography").value,
  interests,
  isPrivate:$("isPrivate").checked,
  profileVisible:$("profileVisible").checked,
  isHidden:$("isHidden").checked,
  commentsEnabled:$("commentsEnabled").checked,
  showBiography:$("showBiography").checked,
  showInterests:$("showInterests").checked
 };
 try{const data=await request("/api/profile/me","PUT",payload);fill({...data.profile,username:$("profileUsername").value,displayName:$("profileDisplayName").value});status(data.message||"پروفایل ذخیره شد.")}
 catch(error){status(error.message||"ذخیره پروفایل ممکن نشد.")}
 finally{button.disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{$("saveProfile").addEventListener("click",save);load()});
})();