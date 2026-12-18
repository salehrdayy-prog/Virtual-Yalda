(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const user=()=>{try{return JSON.parse(localStorage.getItem("virtual_yalda_user")||"null")}catch{return null}};
const $=id=>document.getElementById(id);
let rooms=[],current=null,detail=null,busy=false;
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function status(message){$("storyStatus").textContent=message||""}
function renderRooms(){
 const list=$("storyList");list.replaceChildren();
 if(!rooms.length){const p=document.createElement("article");p.className="story-card";p.textContent="هنوز داستان گروهی بازی برای پیوستن وجود ندارد. می‌توانی اولین داستان را بسازی.";list.append(p);return}
 rooms.forEach(room=>{
  const card=document.createElement("article");card.className="story-card";
  const head=document.createElement("div");head.className="story-card-head";
  const title=document.createElement("h3");title.textContent=room.title||"داستان گروهی";
  const state=document.createElement("span");state.className="story-meta";state.textContent=room.status==="paused"?"متوقف‌شده":"در حال نوشتن";
  head.append(title,state);
  const meta=document.createElement("p");meta.className="story-meta";meta.textContent="شرکت‌کنندگان: "+room.playerCount+" از "+room.maxPlayers+" · بخش‌های داستان: "+room.currentTurn;
  const button=document.createElement("button");button.type="button";button.className="story-button";button.textContent=room.isJoined?"ادامه داستان":"مشاهده و پیوستن";button.addEventListener("click",()=>openRoom(room.id));
  card.append(head,meta,button);list.append(card);
 });
}
async function loadRooms(){
 if(busy)return;busy=true;
 try{const data=await request("/api/story-rooms");rooms=data.rooms||[];renderRooms();status("فهرست داستان‌های گروهی به‌روز است.")}
 catch(error){status(error.message||"دریافت داستان‌ها ممکن نشد.")}
 finally{busy=false}
}
async function createStory(event){
 event.preventDefault();const button=$("createStoryButton");button.disabled=true;
 try{
  const data=await request("/api/story-rooms","POST",{title:$("storyTitle").value.trim(),maxPlayers:Number($("storyMaxPlayers").value),turnLimit:Number($("storyTurnLimit").value)});
  $("storyTitle").value="";await loadRooms();await openRoom(data.roomId);status(data.message||"داستان ساخته شد.");
 }catch(error){status(error.message||"ساخت داستان ممکن نشد.")}
 finally{button.disabled=false}
}
function renderContributions(items){
 const list=$("storyContributions");list.replaceChildren();
 if(!items.length){const p=document.createElement("p");p.className="story-meta";p.textContent="داستان هنوز شروع نشده است؛ اولین بخش را بنویس.";list.append(p);return}
 items.forEach(item=>{
  const card=document.createElement("article");card.className="story-contribution";
  const name=document.createElement("strong");name.textContent="بخش "+item.turnNumber+" · "+item.displayName;
  const body=document.createElement("p");body.textContent=item.contribution;
  card.append(name,body);list.append(card);
 });
}
async function openRoom(id){
 try{
  const data=await request("/api/story-rooms/"+encodeURIComponent(id));
  current=Number(id);detail=data.room;
  $("storyDetailTitle").textContent=detail.title||"داستان گروهی";
  $("storyDetailMeta").textContent="سازنده: "+detail.ownerDisplayName+" · شرکت‌کنندگان: "+detail.playerCount+" از "+detail.maxPlayers+" · نوبت‌های باقی‌مانده تو: "+Math.max(0,Number(detail.turnLimit)-Number(detail.myContributionCount||0));
  renderContributions(data.contributions||[]);
  const canJoin=!detail.isJoined&&detail.status==="open";
  const canContribute=Boolean(detail.canContribute)&&detail.status==="open"&&Number(detail.myContributionCount)<Number(detail.turnLimit);
  $("storyJoinButton").hidden=!canJoin;
  $("storyComposeForm").hidden=!canContribute;
  $("storyCloseButton").hidden=String(detail.ownerUserId)!==String(user()?.id)||detail.status==="completed";
  $("storyDetailStatus").textContent=detail.status==="completed"?"این داستان پایان یافته است.":canContribute?"نوبت توست؛ بخش بعدی را اضافه کن.":canJoin?"برای نوشتن در داستان ابتدا بپیوند.":"در حال حاضر امکان افزودن بخش جدید برای تو وجود ندارد.";
  $("storyDetail").hidden=false;$("storyList").hidden=true;$("storyCreateForm").parentElement.hidden=true;
 }catch(error){status(error.message||"بازکردن داستان ممکن نشد.")}
}
async function refreshCurrentStory(){
 if(current===null||document.hidden)return;
 try{
  const data=await request("/api/story-rooms/"+encodeURIComponent(current));
  detail=data.room;
  $("storyDetailMeta").textContent="سازنده: "+detail.ownerDisplayName+" · شرکت‌کنندگان: "+detail.playerCount+" از "+detail.maxPlayers+" · نوبت‌های باقی‌مانده تو: "+Math.max(0,Number(detail.turnLimit)-Number(detail.myContributionCount||0));
  renderContributions(data.contributions||[]);
  const canContribute=Boolean(detail.canContribute)&&detail.status==="open"&&Number(detail.myContributionCount)<Number(detail.turnLimit);
  $("storyComposeForm").hidden=!canContribute;
  $("storyCloseButton").hidden=String(detail.ownerUserId)!==String(user()?.id)||detail.status==="completed";
  if(detail.status==="completed")$("storyDetailStatus").textContent="این داستان پایان یافته است.";
 }catch{}
}
async function joinRoom(){
 $("storyJoinButton").disabled=true;
 try{const data=await request("/api/story-rooms/"+current+"/join","POST",{});$("storyDetailStatus").textContent=data.message;await openRoom(current);await loadRooms()}
 catch(error){$("storyDetailStatus").textContent=error.message}
 finally{$("storyJoinButton").disabled=false}
}
async function addContribution(event){
 event.preventDefault();const button=$("storyComposeForm").querySelector("button");button.disabled=true;
 try{
  const data=await request("/api/story-rooms/"+current+"/contributions","POST",{contribution:$("storyContribution").value.trim()});
  $("storyContribution").value="";$("storyDetailStatus").textContent=data.message;await openRoom(current);await loadRooms();
 }catch(error){$("storyDetailStatus").textContent=error.message}
 finally{button.disabled=false}
}
async function closeRoom(){
 if(!confirm("داستان پایان یابد؟ دیگر امکان افزودن بخش جدید وجود نخواهد داشت."))return;
 $("storyCloseButton").disabled=true;
 try{const data=await request("/api/story-rooms/"+current+"/close","POST",{});$("storyDetailStatus").textContent=data.message;await openRoom(current);await loadRooms()}
 catch(error){$("storyDetailStatus").textContent=error.message}
 finally{$("storyCloseButton").disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 if(!token()||user()?.role!=="guest"){location.replace("index.html");return}
 $("storyCreateForm").addEventListener("submit",createStory);
 $("storyJoinButton").addEventListener("click",joinRoom);
 $("storyComposeForm").addEventListener("submit",addContribution);
 $("storyCloseButton").addEventListener("click",closeRoom);
 $("storyBackButton").addEventListener("click",()=>{$("storyDetail").hidden=true;$("storyList").hidden=false;$("storyCreateForm").parentElement.hidden=false;current=null});
 loadRooms();
 window.setInterval(()=>{loadRooms();refreshCurrentStory()},12000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){loadRooms();refreshCurrentStory()}});
});
})();