(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const user=()=>{try{return JSON.parse(localStorage.getItem("virtual_yalda_user")||"null")}catch{return null}};
const $=id=>document.getElementById(id);
let currentRoomId=null,currentRoom=null,pollTimer=null,loading=false,answeredRound=null;
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function status(message){$("recreationStatus").textContent=message||""}
function makeMeta(value){const span=document.createElement("span");span.textContent=value;return span}
function difficulty(value){return ({easy:"آسان",medium:"متوسط",hard:"سخت"})[value]||value}
function gameTitle(key){return key==="trivia_duel"?"دوئل اطلاعاتی":"مسابقه گروهی"}
async function loadRooms(){
 try{
  const data=await request("/api/recreation/rooms");
  const list=$("recreationRoomList");list.replaceChildren();
  if(!data.rooms.length){const p=document.createElement("p");p.className="recreation-muted";p.textContent="فعلاً اتاق بازی بازی‌باز وجود ندارد. می‌توانی اولین اتاق را بسازی.";list.append(p);return}
  data.rooms.forEach(room=>{
   const card=document.createElement("article");card.className="recreation-room";
   const title=document.createElement("h3");title.textContent=room.title;
   const desc=document.createElement("p");desc.className="recreation-muted";desc.textContent=room.gameTitle+" · میزبان: "+room.ownerDisplayName;
   const meta=document.createElement("div");meta.className="recreation-meta";
   [room.status==="in_progress"?"در حال بازی":room.status==="completed"?"پایان‌یافته":"در انتظار بازیکن",difficulty(room.difficulty),room.playerCount+" / "+room.maxPlayers+" نفر"].forEach(x=>meta.append(makeMeta(x)));
   const button=document.createElement("button");button.type="button";button.className="recreation-button primary";button.textContent=room.isJoined?"ورود به اتاق":room.status==="waiting"?"پیوستن":"مشاهده نتیجه";button.disabled=(room.status==="completed"&&!room.isJoined)||(room.status==="in_progress"&&!room.isJoined);
   button.addEventListener("click",()=>enterRoom(room.id,room.isJoined));
   card.append(title,desc,meta,button);list.append(card);
  });
 }catch(error){status(error.message||"دریافت اتاق‌ها ممکن نشد.")}
}
async function createRoom(event){
 event.preventDefault();
 const button=$("recreationCreateButton");button.disabled=true;
 const gameKey=$("recreationGameKey").value;
 const maxPlayers=Number($("recreationMaxPlayers").value);
 const payload={gameKey,title:$("recreationTitle").value.trim(),difficulty:$("recreationDifficulty").value,maxPlayers:gameKey==="trivia_duel"?2:maxPlayers};
 try{
  const data=await request("/api/recreation/rooms","POST",payload);
  status(data.message||"اتاق ساخته شد.");$("recreationTitle").value="";await loadRooms();await enterRoom(data.roomId,true);
 }catch(error){status(error.message||"ساخت اتاق ممکن نشد.")}
 finally{button.disabled=false}
}
async function enterRoom(id,alreadyJoined){
 try{
  if(!alreadyJoined)await request("/api/recreation/rooms/"+encodeURIComponent(id)+"/join","POST",{});
  currentRoomId=id;$("recreationLobby").hidden=true;$("recreationGamePanel").hidden=false;
  await refreshRoom();startPolling();
 }catch(error){status(error.message||"پیوستن به اتاق ممکن نشد.")}
}
function startPolling(){clearInterval(pollTimer);pollTimer=setInterval(refreshRoom,2500)}
async function refreshRoom(){
 if(!currentRoomId||loading)return;loading=true;
 try{
  const data=await request("/api/recreation/rooms/"+encodeURIComponent(currentRoomId));
  currentRoom=data.room;
  $("recreationRoomTitle").textContent=currentRoom.title;
  $("recreationRoomMeta").replaceChildren(
   makeMeta(gameTitle(currentRoom.gameKey)),makeMeta(difficulty(currentRoom.difficulty)),
   makeMeta(data.participants.length+" / "+currentRoom.maxPlayers+" نفر"),
   makeMeta(currentRoom.status==="waiting"?"در انتظار شروع":currentRoom.status==="in_progress"?"در حال اجرا":"پایان‌یافته")
  );
  const players=$("recreationPlayers");players.replaceChildren();
  data.participants.forEach(player=>{
   const row=document.createElement("div");row.className="recreation-player";
   const name=document.createElement("span");name.textContent=player.displayName+(player.role==="owner"?" · سازنده":"");
   const score=document.createElement("strong");score.textContent=Number(player.score||0).toLocaleString("fa-IR")+" امتیاز";
   row.append(name,score);players.append(row);
  });
  const isOwner=String(currentRoom.ownerUserId)===String(user()?.id);
  $("recreationStart").hidden=!(isOwner&&currentRoom.status==="waiting");
  $("recreationLeave").hidden=!["waiting","in_progress"].includes(currentRoom.status);
  const round=data.currentRound;
  if(currentRoom.status==="waiting"){
   $("recreationRound").hidden=true;
   $("recreationGameStatus").textContent=isOwner?"وقتی تعداد بازیکنان به حداقل برسد، می‌توانی مسابقه را شروع کنی.":"منتظر شروع مسابقه توسط سازنده اتاق بمان.";
  }else if(currentRoom.status==="in_progress"&&round){
   $("recreationRound").hidden=false;
   $("recreationQuestion").textContent="مرحله "+round.roundNumber+" از ۵ · "+round.question;
   const options=$("recreationOptions");options.replaceChildren();
   (round.options||[]).forEach((option,index)=>{
    const label=document.createElement("label");label.className="recreation-option";
    const radio=document.createElement("input");radio.type="radio";radio.name="recreation-answer";radio.value=index;radio.disabled=round.myAnswered;
    const text=document.createElement("span");text.textContent=option;label.append(radio,text);options.append(label);
   });
   $("recreationAnswer").disabled=Boolean(round.myAnswered);
   $("recreationAnswer").hidden=Boolean(round.myAnswered);
   $("recreationGameStatus").textContent=round.myAnswered?"پاسخت ثبت شد. منتظر بقیه بازیکنان بمان.":"یک گزینه را انتخاب و ثبت کن. امتیاز پاسخ درست توسط سرور محاسبه می‌شود.";
  }else if(currentRoom.status==="completed"){
   $("recreationRound").hidden=true;$("recreationGameStatus").textContent="مسابقه به پایان رسید. رتبه و امتیاز بازیکنان در فهرست بالا نمایش داده شده است.";
  }else{
   $("recreationRound").hidden=true;$("recreationGameStatus").textContent="این اتاق بسته شده است.";
  }
 }catch(error){$("recreationGameStatus").textContent=error.message||"به‌روزرسانی وضعیت بازی ممکن نشد."}
 finally{loading=false}
}
async function startGame(){
 const button=$("recreationStart");button.disabled=true;
 try{const data=await request("/api/recreation/rooms/"+encodeURIComponent(currentRoomId)+"/start","POST",{});$("recreationGameStatus").textContent=data.message||"بازی شروع شد.";await refreshRoom()}
 catch(error){$("recreationGameStatus").textContent=error.message||"شروع بازی ممکن نشد."}
 finally{button.disabled=false}
}
async function submitAnswer(){
 const selected=document.querySelector('input[name="recreation-answer"]:checked');
 if(!selected){$("recreationGameStatus").textContent="یک گزینه را انتخاب کن.";return}
 const button=$("recreationAnswer");button.disabled=true;
 try{const data=await request("/api/recreation/rooms/"+encodeURIComponent(currentRoomId)+"/answer","POST",{selectedIndex:Number(selected.value)});$("recreationGameStatus").textContent=data.message||"پاسخت ثبت شد.";await refreshRoom()}
 catch(error){$("recreationGameStatus").textContent=error.message||"ثبت پاسخ ممکن نشد.";button.disabled=false}
}
async function leaveRoom(){
 if(!currentRoomId)return;
 const button=$("recreationLeave");button.disabled=true;
 try{const data=await request("/api/recreation/rooms/"+encodeURIComponent(currentRoomId)+"/leave","POST",{});$("recreationGameStatus").textContent=data.message||"از اتاق خارج شدی.";clearInterval(pollTimer);pollTimer=null;currentRoomId=null;$("recreationGamePanel").hidden=true;$("recreationLobby").hidden=false;await loadRooms()}
 catch(error){$("recreationGameStatus").textContent=error.message||"خروج از اتاق ممکن نشد."}
 finally{button.disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 if(!token()||user()?.role!=="guest"){location.replace("index.html");return}
 $("recreationGameKey").addEventListener("change",()=>{$("recreationMaxPlayers").disabled=$("recreationGameKey").value==="trivia_duel";if($("recreationMaxPlayers").disabled)$("recreationMaxPlayers").value="2";else $("recreationMaxPlayers").value="5"});
 $("recreationCreateForm").addEventListener("submit",createRoom);
 $("recreationRefresh").addEventListener("click",loadRooms);
 $("recreationStart").addEventListener("click",startGame);
 $("recreationAnswer").addEventListener("click",submitAnswer);
 $("recreationLeave").addEventListener("click",leaveRoom);
 $("recreationBack").addEventListener("click",()=>{clearInterval(pollTimer);pollTimer=null;currentRoomId=null;$("recreationGamePanel").hidden=true;$("recreationLobby").hidden=false;loadRooms()});
 $("recreationMaxPlayers").disabled=true;
 loadRooms();
});
})();