(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const username=new URLSearchParams(location.search).get("user")||"";
let profile=null;
function status(message){$("publicProfileStatus").textContent=message}
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function render(profileData,comments){
 profile=profileData;
 $("publicDisplayName").textContent=profile.displayName||"کاربر";
 $("publicUsername").textContent=profile.username||"";
 $("publicBiography").textContent=profile.biography||"";
 const interests=$("publicInterests");interests.replaceChildren();
 (Array.isArray(profile.interests)?profile.interests:[]).forEach(item=>{const span=document.createElement("span");span.className="profile-interest";span.textContent=item;interests.append(span)});
 const list=$("profileCommentList");list.replaceChildren();
 (comments||[]).forEach(item=>{const article=document.createElement("article");article.className="profile-comment";const name=document.createElement("strong");name.textContent=item.displayName||"کاربر";const body=document.createElement("p");body.textContent=item.body||"";article.append(name,body);list.append(article)});
 if(profile.isPrivate&&!profile.isOwner){$("publicProfileActions").hidden=true;$("profileCommentForm").hidden=true;$("publicBiography").textContent="این پروفایل خصوصی است.";$("publicInterests").replaceChildren()}
 else{
  $("profileCommentForm").hidden=!profile.commentsEnabled;
  $("favoriteProfile").textContent="افزودن به علاقه‌مندی‌ها";
  $("favoriteProfile").classList.toggle("active",Boolean(profile.isFavorite));
  $("favoriteProfile").textContent=profile.isFavorite?"حذف از علاقه‌مندی‌ها":"افزودن به علاقه‌مندی‌ها";
  if(profile.isOwner){$("publicProfileActions").hidden=true;$("profileCommentForm").hidden=true;$("reportProfileForm").hidden=true;$("reportProfileActions").hidden=true}
 }
}
async function load(){
 if(!API||!token()||!username){location.replace("index.html");return}
 try{const data=await request("/api/profiles/"+encodeURIComponent(username));data.profile.isFavorite=Boolean(data.isFavorite);data.profile.isOwner=Boolean(data.isOwner);render(data.profile,data.comments);if(data.profile.isPrivate)status("این حساب پروفایل خود را خصوصی کرده است.");}
 catch(error){status(error.message||"پروفایل بارگذاری نشد.");$("publicDisplayName").textContent="پروفایل در دسترس نیست"}
}
async function submitReport(event){
 event.preventDefault();
 const form=event.currentTarget;
 const button=form.querySelector("button[type=submit]");
 const category=$("reportCategory").value;
 const details=$("reportDetails").value.trim();
 if(details.length<5){status("لطفاً توضیح کوتاهی بنویس.");return}
 button.disabled=true;
 try{
  const data=await request("/api/profiles/"+encodeURIComponent(username)+"/report","POST",{category,details});
  status(data.message||"گزارش ارسال شد.");
  form.reset();form.hidden=true;
  $("reportProfile").hidden=true;
 }catch(error){status(error.message||"ارسال گزارش ممکن نشد.")}
 finally{button.disabled=false}
}
async function react(reaction){
 try{const data=await request("/api/profiles/"+encodeURIComponent(username)+"/reaction","POST",{reaction});status(data.reaction?"واکنش ثبت شد.":"واکنش برداشته شد.");}
 catch(error){status(error.message)}
}
async function favorite(){
 const button=$("favoriteProfile");button.disabled=true;
 try{const data=await request("/api/profiles/"+encodeURIComponent(username)+"/favorite","POST",{});button.textContent=data.isFavorite?"حذف از علاقه‌مندی‌ها":"افزودن به علاقه‌مندی‌ها";button.classList.toggle("active",data.isFavorite);status(data.isFavorite?"به علاقه‌مندی‌ها اضافه شد.":"از علاقه‌مندی‌ها حذف شد.")}
 catch(error){status(error.message)}
 finally{button.disabled=false}
}
async function comment(event){
 event.preventDefault();const body=$("profileCommentText").value.trim();if(body.length<2){status("نظر باید حداقل ۲ نویسه داشته باشد.");return}
 const button=event.currentTarget.querySelector("button");button.disabled=true;
 try{await request("/api/profiles/"+encodeURIComponent(username)+"/comments","POST",{body});$("profileCommentText").value="";status("نظر ثبت شد.");await load()}
 catch(error){status(error.message)}
 finally{button.disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 $("publicProfileActions").querySelectorAll("[data-reaction]").forEach(button=>button.addEventListener("click",()=>react(button.dataset.reaction)));
 $("favoriteProfile").addEventListener("click",favorite);
 $("reportProfile").addEventListener("click",()=>{$("reportProfileForm").hidden=!$("reportProfileForm").hidden});
 $("reportProfileForm").addEventListener("submit",submitReport);
 $("profileCommentForm").addEventListener("submit",comment);
 load();
});
})();