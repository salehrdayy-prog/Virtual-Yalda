(() => {
  "use strict";
  const TOKEN_KEY="virtual_yalda_token";
  const USER_KEY="virtual_yalda_user";
  const API_BASE=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
  const PRESENCE_KEY="virtual_yalda_presence_id";
  const GAME_STORE="virtual_yalda_game_records_v2";
  const $=id=>document.getElementById(id);
  let presenceTimer=null,summaryTimer=null,summaryBusy=false;

  function token(){return localStorage.getItem(TOKEN_KEY)||""}
  function storedUser(){try{return JSON.parse(localStorage.getItem(USER_KEY)||"null")}catch{return null}}
  function getPresenceId(){
    let id=localStorage.getItem(PRESENCE_KEY);
    if(!id){id=crypto.randomUUID();localStorage.setItem(PRESENCE_KEY,id)}
    return id;
  }
  async function api(path,options={}){
    const response=await fetch(API_BASE+path,{...options,headers:{...(options.headers||{}),Authorization:"Bearer "+token()},cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(response.status===401){clearSession();goToEntry();throw new Error("نشست پایان یافته است.")}
    if(!response.ok||!data.success)throw new Error(data.message||"دریافت اطلاعات ممکن نشد.");
    return data;
  }
  async function sendPresenceHeartbeat(){
    try{
      const response=await fetch(API_BASE+"/api/presence/heartbeat",{method:"POST",headers:{"Authorization":"Bearer "+token(),"Content-Type":"application/json"},body:JSON.stringify({visitorId:getPresenceId()})});
      const data=await response.json().catch(()=>({}));
      if(response.ok&&data.success&&$("dashboardPresenceCount"))$("dashboardPresenceCount").textContent=new Intl.NumberFormat("fa-IR").format(data.count);
    }catch{}
  }
  function clearSession(){localStorage.removeItem(TOKEN_KEY);localStorage.removeItem(USER_KEY)}
  function goToEntry(){location.replace(new URL("index.html",location.href).href)}
  function setNumber(id,value){const node=$(id);if(node)node.textContent=new Intl.NumberFormat("fa-IR").format(Number(value)||0)}
  function localGameRecordCount(){
    try{const data=JSON.parse(localStorage.getItem(GAME_STORE)||"{}");return Object.values(data).filter(value=>Number(value)>0).length}catch{return 0}
  }
  async function refreshGuestSummary(){
    if(summaryBusy||!API_BASE)return;summaryBusy=true;
    const jobs=await Promise.allSettled([
      api("/api/rooms/live"),
      api("/api/notifications"),
      api("/api/favorites"),
      api("/api/challenges"),
      api("/api/games/my-results")
    ]);
    const failures=[];
    if(jobs[0].status==="fulfilled"){
      const rooms=Array.isArray(jobs[0].value.rooms)?jobs[0].value.rooms:[];
      const active=rooms.filter(room=>room.status==="live"&&!room.hostAway);
      setNumber("guestVideoRoomCount",active.filter(room=>room.roomType==="video").length);
      setNumber("guestAudioRoomCount",active.filter(room=>room.roomType==="audio").length);
      setNumber("guestWaitingRoomCount",rooms.filter(room=>room.status==="live"&&room.hostAway).length);
      setNumber("guestClosedRoomCount",rooms.filter(room=>["ended","cancelled"].includes(room.status)).length);
    }else failures.push("اتاق‌ها");
    if(jobs[1].status==="fulfilled"){
      const count=Number(jobs[1].value.unreadCount)||0;
      setNumber("guestUnreadCount",count);
      if($("headerUnreadCount"))$("headerUnreadCount").textContent=count>0?"("+new Intl.NumberFormat("fa-IR").format(count)+")":"";
    }else failures.push("اعلان‌ها");
    if(jobs[2].status==="fulfilled"){
      const favorites=Array.isArray(jobs[2].value.favorites)?jobs[2].value.favorites:[];
      setNumber("guestFavoriteCount",favorites.length);
    }else failures.push("علاقه‌مندی‌ها");
    if(jobs[3].status==="fulfilled"){
      const challenges=Array.isArray(jobs[3].value.challenges)?jobs[3].value.challenges:[];
      setNumber("guestChallengeCount",challenges.length);
    }else failures.push("چالش‌ها");
    if(jobs[4].status==="fulfilled"){
      const records=Array.isArray(jobs[4].value.summary)?jobs[4].value.summary:[];
      setNumber("guestGameRecordCount",records.reduce((total,item)=>total+(Number(item.gamesPlayed)||0),0));
    }else failures.push("رکوردهای بازی");
    $("dashboardPanelStatus").textContent=failures.length?"بخشی از اطلاعات موقتاً دریافت نشد: "+failures.join("، "):"همه بخش‌های پنل به‌روز هستند.";
    summaryBusy=false;
  }
  async function initializeDashboard(){
    const authToken=token(),user=storedUser();
    if(!authToken||!user){goToEntry();return}
    if(user.role==="blogger"){location.replace("creator-dashboard.html");return}
    if(user.role!=="guest"){goToEntry();return}
    if(!API_BASE){$("dashboardPanelStatus").textContent="نشانی سرور تنظیم نشده است.";return}
    $("dashboardDisplayName").textContent=user.displayName||"مهمان";
    $("dashboardUserName").textContent=user.displayName||"مهمان";
    try{
      const result=await api("/api/me");
      if(result.user.role==="blogger"){location.replace("creator-dashboard.html");return}
      if(result.user.role!=="guest"){clearSession();goToEntry();return}
      $("dashboardDisplayName").textContent=result.user.displayName||user.displayName||"مهمان";
      $("dashboardUserName").textContent=result.user.displayName||user.displayName||"مهمان";
      await refreshGuestSummary();
      sendPresenceHeartbeat();
      presenceTimer=setInterval(sendPresenceHeartbeat,30000);
      summaryTimer=setInterval(refreshGuestSummary,45000);
    }catch(error){
      if($("dashboardToast")){$("dashboardToast").textContent=error.message||"ارتباط با سرور برقرار نشد."; $("dashboardToast").classList.add("show")}
      $("dashboardPanelStatus").textContent="دریافت اطلاعات پنل ممکن نشد. اتصال اینترنت را بررسی و صفحه را تازه‌سازی کن.";
    }
  }
  document.addEventListener("DOMContentLoaded",()=>{
    $("dashboardLogout").addEventListener("click",()=>{clearSession();goToEntry()});
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshGuestSummary()});
    window.addEventListener("pagehide",()=>{clearInterval(presenceTimer);clearInterval(summaryTimer)},{once:true});
    initializeDashboard();
  });
})();