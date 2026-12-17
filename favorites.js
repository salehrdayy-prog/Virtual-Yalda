(() => {
"use strict";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
async function load(){
 if(!API||!token()){location.replace("index.html");return}
 try{
  const response=await fetch(API+"/api/favorites",{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(response.status===401){location.replace("index.html");return}
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت علاقه‌مندی‌ها ممکن نشد.");
  const list=$("favoritesList");list.replaceChildren();
  if(!data.favorites.length){$("favoritesStatus").textContent="هنوز پروفایلی به علاقه‌مندی‌ها اضافه نکرده‌ای.";return}
  data.favorites.forEach(item=>{
   const card=document.createElement("article");card.className="favorite-card";
   const body=document.createElement("div");const title=document.createElement("h2");title.textContent=item.displayName||"کاربر";
   const username=document.createElement("p");username.textContent=item.username||"";
   body.append(title,username);
   const link=document.createElement("a");link.href="public-profile.html?user="+encodeURIComponent(item.username);link.textContent="مشاهده پروفایل";
   card.append(body,link);list.append(card);
  });
  $("favoritesStatus").textContent="پروفایل‌های ذخیره‌شده: "+data.favorites.length;
 }catch(error){$("favoritesStatus").textContent=error.message||"ارتباط با سرور برقرار نشد."}
}
document.addEventListener("DOMContentLoaded",load);
})();