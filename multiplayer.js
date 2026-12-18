(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const user=()=>{try{return JSON.parse(localStorage.getItem("virtual_yalda_user")||"null")}catch{return null}};
const $=id=>document.getElementById(id);
let rooms=[],current=null,detail=null,busy=false,renderedRoundId=null,renderedAnswered=null;
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function status(message){$("multiStatus").textContent=message||""}
function renderRooms(){
 const list=$("multiRoomList");list.replaceChildren();
 if(!rooms.length){const p=document.createElement("article");p.className="multi-card";p.textContent="فعلاً اتاق بازی فعالی وجود ندارد. می‌توانی اولین اتاق را بسازی.";list.append(p);return}
 rooms.forEach(room=>{
  const card=document.createElement("article");card.className="multi-card";
  const head=document.createElement("div");head.className="multi-card-head";
  const title=document.createElement("h3");title.textContent=room.title;
  const state=document.createElement("span");state.className="multi-meta";state.textContent=room.status==="waiting"?"در انتظار بازیکن":room.status==="completed"?"پایان‌یافته":"در حال بازی";
  head.append(title,state);
  const meta=document.createElement("p");meta.className="multi-meta";meta.textContent=room.gameTitle+" · سازنده: "+room.ownerDisplayName+" · بازیکنان: "+room.playerCount+" از "+room.maxPlayers;
  const button=document.createElement("button");button.type="button";button.className="multi-button";button.textContent=room.status==="completed"?"دیدن نتیجه":room.isJoined?"ورود به اتاق":"مشاهده اتاق";
  button.addEventListener("click",()=>openRoom(room.id));
  card.append(head,meta,button);list.append(card);
 });
}
async function loadRooms(){
 if(busy||document.hidden)return;busy=true;
 try{const data=await request("/api/recreation/rooms");rooms=data.rooms||[];renderRooms();status("فهرست اتاق‌های بازی به‌روز است.")}
 catch(error){status(error.message||"دریافت اتاق‌ها ممکن نشد.")}
 finally{busy=false}
}
async function createRoom(event){
 event.preventDefault();const button=$("multiCreateButton");button.disabled=true;
 try{
  const gameKey=$("multiGameKey").value;
  const maxPlayers=gameKey==="trivia_duel"?2:Number($("multiCapacity").value);
  const data=await request("/api/recreation/rooms","POST",{gameKey,title:$("multiRoomTitle").value.trim(),difficulty:$("multiDifficulty").value,maxPlayers});
  $("multiRoomTitle").value="";await loadRooms();await openRoom(data.roomId);status(data.message);
 }catch(error){status(error.message||"ساخت اتاق ممکن نشد.")}
 finally{button.disabled=false}
}
function renderRound(round){
 renderedRoundId=round?String(round.id):null;renderedAnswered=round?Boolean(round.myAnswered):null;
 const panel=$("multiQuestion");panel.replaceChildren();panel.hidden=!round;
 if(!round)return;
 const title=document.createElement("h3");title.textContent="مرحله "+round.roundNumber+" از ۵ · "+round.question;panel.append(title);
 if(round.status==="completed"){
  const correct=document.createElement("p");correct.textContent="گزینه درست: "+round.options[round.correctIndex];panel.append(correct);
  const note=document.createElement("p");note.textContent="همه پاسخ‌ها ثبت شدند؛ مرحله بعد به‌زودی نمایش داده می‌شود.";panel.append(note);return;
 }
 if(round.myAnswered){
  const note=document.createElement("p");note.textContent="پاسخت ثبت شده است. منتظر بقیه بازیکنان بمان.";panel.append(note);return;
 }
 const options=document.createElement("div");options.className="multi-options";
 round.options.forEach((value,index)=>{
  const label=document.createElement("label");label.className="multi-option";
  const radio=document.createElement("input");radio.type="radio";radio.name="multi-answer";radio.value=String(index);
  const text=document.createElement("span");text.textContent=value;label.append(radio,text);options.append(label);
 });
 const button=document.createElement("button");button.type="button";button.className="multi-button primary";button.textContent="ثبت پاسخ";
 button.addEventListener("click",async()=>{
  const selected=panel.querySelector('input[name="multi-answer"]:checked');
  if(!selected){$("multiDetailStatus").textContent="یک گزینه را انتخاب کن.";return}
  button.disabled=true;
  try{const data=await request("/api/recreation/rooms/"+current+"/answer","POST",{selectedIndex:Number(selected.value)});$("multiDetailStatus").textContent=data.message;await refreshCurrent()}
  catch(error){$("multiDetailStatus").textContent=error.message}
  finally{button.disabled=false}
 });
 panel.append(options,button);
}
async function openRoom(id){
 try{
  const data=await request("/api/recreation/rooms/"+encodeURIComponent(id));
  current=Number(id);detail=data.room;
  $("multiDetailTitle").textContent=detail.title;
  $("multiDetailMeta").textContent=detail.gameTitle+" · سازنده: "+detail.ownerDisplayName+" · ظرفیت: "+detail.maxPlayers;
  const players=$("multiPlayers");players.replaceChildren();
  data.participants.forEach(player=>{
   const card=document.createElement("div");card.className="multi-player";
   card.textContent=player.displayName+" · "+player.score+" امتیاز"+(player.placement?" · رتبه "+player.placement:"");
   players.append(card);
  });
  const mine=data.participants.find(player=>String(player.userId)===String(user()?.id));
  $("multiJoinButton").hidden=Boolean(mine)||detail.status!=="waiting";
  $("multiStartButton").hidden=String(detail.ownerUserId)!==String(user()?.id)||detail.status!=="waiting";
  $("multiLeaveButton").hidden=!mine||!["waiting","in_progress"].includes(detail.status);
  $("multiStartButton").disabled=data.participants.length<Number(detail.minPlayers);
  renderRound(data.currentRound);
  $("multiDetailStatus").textContent=detail.status==="completed"?"بازی پایان یافته است.":detail.status==="in_progress"&&!mine?"این مسابقه شروع شده و پرسش‌ها فقط برای بازیکنان حاضر نمایش داده می‌شود.":detail.status==="waiting"?"برای شروع، بازیکنان لازم باید به اتاق بپیوندند.":"منتظر پاسخ بازیکنان هستیم.";
  $("multiDetail").hidden=false;$("multiRoomList").hidden=true;$("multiCreateForm").parentElement.hidden=true;
 }catch(error){status(error.message||"بازکردن اتاق ممکن نشد.")}
}
async function refreshCurrent(){
 if(current===null||document.hidden)return;
 try{
  const data=await request("/api/recreation/rooms/"+encodeURIComponent(current));
  detail=data.room;
  const players=$("multiPlayers");players.replaceChildren();
  data.participants.forEach(player=>{
   const card=document.createElement("div");card.className="multi-player";
   card.textContent=player.displayName+" · "+player.score+" امتیاز"+(player.placement?" · رتبه "+player.placement:"");
   players.append(card);
  });
  const mine=data.participants.find(player=>String(player.userId)===String(user()?.id));
  $("multiJoinButton").hidden=Boolean(mine)||detail.status!=="waiting";
  $("multiStartButton").hidden=String(detail.ownerUserId)!==String(user()?.id)||detail.status!=="waiting";
  $("multiStartButton").disabled=data.participants.length<Number(detail.minPlayers);
  const round=data.currentRound;
  if(!round||String(round.id)!==String(renderedRoundId)||Boolean(round.myAnswered)!==Boolean(renderedAnswered)||round.status==="completed")renderRound(round);
  if(detail.status==="completed")$("multiDetailStatus").textContent="بازی پایان یافته است.";
  else if(round)$("multiDetailStatus").textContent=round.myAnswered?"پاسخت ثبت شده است. منتظر بقیه بازیکنان بمان.":"پاسخ‌های ثبت‌شده: "+round.answeredCount+" نفر.";
 }catch{}
}
async function joinRoom(){
 $("multiJoinButton").disabled=true;
 try{const data=await request("/api/recreation/rooms/"+current+"/join","POST",{});$("multiDetailStatus").textContent=data.message;await refreshCurrent();await loadRooms()}
 catch(error){$("multiDetailStatus").textContent=error.message}
 finally{$("multiJoinButton").disabled=false}
}
async function leaveRoom(){
 if(!confirm("از اتاق خارج می‌شوی؛ مسابقه برای سایر بازیکنان ادامه خواهد داشت. ادامه می‌دهی؟"))return;
 $("multiLeaveButton").disabled=true;
 try{
  const data=await request("/api/recreation/rooms/"+current+"/leave","POST",{});
  $("multiDetailStatus").textContent=data.message;
  current=null;$("multiDetail").hidden=true;$("multiRoomList").hidden=false;$("multiCreateForm").parentElement.hidden=false;
  await loadRooms();
 }catch(error){$("multiDetailStatus").textContent=error.message}
 finally{$("multiLeaveButton").disabled=false}
}
async function startRoom(){
 $("multiStartButton").disabled=true;
 try{const data=await request("/api/recreation/rooms/"+current+"/start","POST",{});$("multiDetailStatus").textContent=data.message;await refreshCurrent();await loadRooms()}
 catch(error){$("multiDetailStatus").textContent=error.message;$("multiStartButton").disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 if(!token()||user()?.role!=="guest"){location.replace("index.html");return}
 const syncCapacity=()=>{const duel=$("multiGameKey").value==="trivia_duel";$("multiCapacity").value=duel?"2":($("multiCapacity").value==="2"?"4":$("multiCapacity").value);$("multiCapacity").disabled=duel;$("multiCapacity").querySelector("option[value=\"2\"]").disabled=!duel};
 $("multiGameKey").addEventListener("change",syncCapacity);syncCapacity();
 $("multiCreateForm").addEventListener("submit",createRoom);
 $("multiJoinButton").addEventListener("click",joinRoom);
 $("multiStartButton").addEventListener("click",startRoom);
 $("multiLeaveButton").addEventListener("click",leaveRoom);
 $("multiBackButton").addEventListener("click",()=>{$("multiDetail").hidden=true;$("multiRoomList").hidden=false;$("multiCreateForm").parentElement.hidden=false;current=null});
 loadRooms();window.setInterval(()=>{loadRooms();refreshCurrent()},5000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){loadRooms();refreshCurrent()}});
});
})();