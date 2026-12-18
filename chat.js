(() => {
  "use strict";
  const TOKEN_KEY="virtual_yalda_token";
  const USER_KEY="virtual_yalda_user";
  const API_BASE=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
  const $=id=>document.getElementById(id);
  let newestId=0,polling=false;
  function token(){return localStorage.getItem(TOKEN_KEY)||""}
  function user(){try{return JSON.parse(localStorage.getItem(USER_KEY)||"null")}catch{return null}}
  function returnToEntry(){localStorage.removeItem(TOKEN_KEY);localStorage.removeItem(USER_KEY);location.replace(new URL("index.html",location.href).href)}
  function showFeedback(message){$("chatFeedback").textContent=message||""}
  function formatTime(value){return new Intl.DateTimeFormat("fa-IR",{hour:"2-digit",minute:"2-digit"}).format(new Date(value))}
  function render(messages){
    const box=$("chatMessages"),nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<90;
    if(!messages.length&&!box.querySelector(".chat-message")){box.innerHTML='<p class="chat-empty">هنوز پیامی ثبت نشده است. اولین پیام را تو بنویس!</p>';return}
    const empty=box.querySelector(".chat-empty");if(empty)empty.remove();
    for(const item of messages){
      const id=Number(item.id);if(!Number.isFinite(id)||id<=newestId)continue;
      const article=document.createElement("article");article.className="chat-message"+(item.displayName===user()?.displayName?" own":"");
      const head=document.createElement("div");head.className="chat-message-head";
      const name=item.username?document.createElement("a"):document.createElement("span");
      name.className="chat-message-name";
      name.textContent=item.displayName||"مهمان";
      if(item.username){name.href="public-profile.html?user="+encodeURIComponent(item.username);name.title="مشاهده پروفایل و امکان گزارش کاربر"}
      const time=document.createElement("time");time.className="chat-message-time";time.textContent=formatTime(item.createdAt);
      const body=document.createElement("div");body.className="chat-message-text";body.textContent=item.messageText||"";
      head.append(name,time);article.append(head,body);box.append(article);newestId=Math.max(newestId,id);
    }
    if(nearBottom)box.scrollTop=box.scrollHeight;
  }
  async function loadMessages(){
    if(polling)return;polling=true;
    try{
      const query=newestId>0?"?afterId="+encodeURIComponent(String(newestId)):"";
      const response=await fetch(API_BASE+"/api/chat/messages"+query,{headers:{Authorization:"Bearer "+token()},cache:"no-store"});
      const data=await response.json().catch(()=>({}));
      if(response.status===401){returnToEntry();return}
      if(!response.ok||!data.success)throw new Error(data.message||"دریافت پیام‌ها ناموفق بود.");
      render(data.messages||[]);
    }catch(error){showFeedback(error.message||"اتصال به چت برقرار نشد.")}
    finally{polling=false}
  }
  document.addEventListener("DOMContentLoaded",()=>{
    const activeUser=user();
    if(!token()||!activeUser||!activeUser.id||!activeUser.username){returnToEntry();return}
    $("chatUserName").textContent=activeUser.displayName||"مهمان";
    $("chatForm").addEventListener("submit",async event=>{
      event.preventDefault();
      const input=$("chatInput"),button=$("chatSend"),messageText=input.value.trim();
      if(!messageText)return;
      button.disabled=true;showFeedback("");
      try{
        const response=await fetch(API_BASE+"/api/chat/messages",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token()},body:JSON.stringify({messageText})});
        const data=await response.json().catch(()=>({}));
        if(response.status===401){returnToEntry();return}
        if(!response.ok||!data.success)throw new Error(data.message||"ارسال پیام ناموفق بود.");
        input.value="";render([data.message]);showFeedback("پیامت ارسال شد.");
      }catch(error){showFeedback(error.message||"ارسال پیام ممکن نشد.")}
      finally{button.disabled=false;input.focus()}
    });
    loadMessages();window.setInterval(loadMessages,5000);
  });
})();