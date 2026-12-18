(() => {
"use strict";
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const token=()=>localStorage.getItem("virtual_yalda_token")||"";
const $=id=>document.getElementById(id);
let challengeCache=[],teamCache=[],currentChallenge=null,submitted=false;
async function request(path,method="GET",body){
 const response=await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
 const data=await response.json().catch(()=>({}));
 if(response.status===401){location.replace("index.html");throw new Error("نشست پایان یافته است.")}
 if(!response.ok||!data.success)throw new Error(data.message||"درخواست انجام نشد.");
 return data;
}
function status(message){$("challengeStatus").textContent=message||""}
function makeMeta(text){const span=document.createElement("span");span.textContent=text;return span}
function teamsFor(id){return teamCache.filter(team=>String(team.challengeId)===String(id))}
function renderList(){
 const list=$("challengeList");list.replaceChildren();
 if(!challengeCache.length){const p=document.createElement("p");p.className="challenge-card";p.textContent="فعلاً چالش منتشرشده و فعالی وجود ندارد. پس از انتشار چالش توسط برگزارکنندگان، اینجا نمایش داده می‌شود.";list.append(p);return}
 for(const challenge of challengeCache){
  const card=document.createElement("article");card.className="challenge-card";
  const head=document.createElement("div");head.className="challenge-card-head";
  const title=document.createElement("h2");title.textContent=challenge.title;
  const badge=document.createElement("span");badge.className="challenge-pill";badge.textContent=challenge.isJoined?(challenge.participationStatus==="submitted"?"پاسخ تحویل داده شد":"عضو چالش هستی"):(challenge.challengeType==="team"?"گروهی":"انفرادی");
  head.append(title,badge);
  const description=document.createElement("p");description.textContent=challenge.description||"توضیحی برای این چالش ثبت نشده است.";
  const meta=document.createElement("div");meta.className="challenge-meta";
  meta.append(makeMeta(challenge.category||"عمومی"),makeMeta("سطح: "+({easy:"آسان",medium:"متوسط",hard:"سخت"}[challenge.difficulty]||challenge.difficulty)),makeMeta("پرسش‌ها: "+challenge.questionCount),makeMeta("شرکت‌کنندگان: "+challenge.participantCount));
  card.append(head,description,meta);
  const actions=document.createElement("div");actions.className="challenge-card-actions";
  if(challenge.challengeType==="team"&&!challenge.isJoined){
   const select=document.createElement("select");select.setAttribute("aria-label","انتخاب گروه");
   const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="انتخاب گروه";select.append(placeholder);
   teamsFor(challenge.id).forEach(team=>{const option=document.createElement("option");option.value=team.id;option.textContent=team.teamName+" ("+team.memberCount+" نفر)";select.append(option)});
   actions.append(select);
   if(select.options.length===1){select.disabled=true;const note=document.createElement("span");note.className="challenge-pill";note.textContent="هنوز گروهی ساخته نشده است";actions.append(note)}
   card.dataset.teamSelect="true";
   card._teamSelect=select;
  }
  const button=document.createElement("button");button.type="button";button.className="challenge-button primary";
  button.textContent=challenge.isJoined?(challenge.participationStatus==="submitted"?"مشاهده پاسخ‌های تحویل‌شده":"ادامه چالش"):"پیوستن به چالش";
  button.disabled=challenge.challengeType==="team"&&!challenge.isJoined&&!teamsFor(challenge.id).length;
  button.addEventListener("click",()=>joinOrOpen(challenge,card._teamSelect));
  actions.append(button);card.append(actions);list.append(card);
 }
}
async function loadChallenges(){
 if(!API||!token()){location.replace("index.html");return}
 try{
  const data=await request("/api/challenges");
  challengeCache=data.challenges||[];teamCache=data.teams||[];
  renderList();
  status(challengeCache.length?"چالش‌های فعال به‌روز هستند.":"فعلاً چالش فعالی برای شرکت وجود ندارد.");
 }catch(error){status(error.message||"دریافت چالش‌ها ممکن نشد.")}
}
async function joinOrOpen(challenge,teamSelect){
 try{
  if(!challenge.isJoined){
   const teamId=teamSelect?teamSelect.value:"";
   if(challenge.challengeType==="team"&&!teamId){status("ابتدا یک گروه را انتخاب کن.");return}
   const data=await request("/api/challenges/"+encodeURIComponent(challenge.id)+"/join","POST",teamId?{teamId}:{});
   status(data.message||"به چالش پیوستی.");
  }
  await openChallenge(challenge.id);
  await loadChallenges();
 }catch(error){status(error.message||"ورود به چالش ممکن نشد.")}
}
function makeQuestion(question,index){
 const card=document.createElement("article");card.className="challenge-question";
 const title=document.createElement("h3");title.textContent=(index+1)+". "+question.questionText;card.append(title);
 let inputValue=null;
 if(question.questionType==="multiple_choice"){
  const options=document.createElement("div");options.className="challenge-options";
  question.options.forEach(option=>{
   const label=document.createElement("label");label.className="challenge-option";
   const radio=document.createElement("input");radio.type="radio";radio.name="challenge-question-"+question.id;radio.value=option.id;radio.checked=String(question.selectedOptionId||"")===String(option.id);radio.disabled=submitted;
   const text=document.createElement("span");text.textContent=option.optionText;label.append(radio,text);options.append(label);
  });
  card.append(options);
 }else{
  const area=document.createElement("textarea");area.maxLength=3000;area.placeholder="پاسخت را بنویس...";area.value=question.answerText||"";area.disabled=submitted;area.id="answer-text-"+question.id;card.append(area);
 }
 const save=document.createElement("button");save.type="button";save.className="challenge-button";save.textContent=submitted?"تحویل داده شده":"ذخیره پاسخ";save.disabled=submitted;
 save.addEventListener("click",async()=>{
  save.disabled=true;
  try{
   const payload={questionId:question.id};
   if(question.questionType==="multiple_choice"){
    const selected=card.querySelector('input[type="radio"]:checked');
    if(!selected)throw new Error("یک گزینه را انتخاب کن.");
    payload.selectedOptionId=selected.value;
   }else{
    payload.answerText=card.querySelector("textarea").value.trim();
    if(!payload.answerText)throw new Error("پاسخت را بنویس.");
   }
   const data=await request("/api/challenges/"+encodeURIComponent(currentChallenge.id)+"/answers","POST",payload);
   $("challengeDetailStatus").textContent=data.message||"پاسخت ذخیره شد.";
  }catch(error){$("challengeDetailStatus").textContent=error.message||"ذخیره پاسخ ممکن نشد."}
  finally{save.disabled=submitted}
 });
 card.append(save);return card;
}
async function openChallenge(id){
 try{
  const data=await request("/api/challenges/"+encodeURIComponent(id));
  currentChallenge=data.challenge;submitted=data.participation.status==="submitted";
  $("challengeDetailTitle").textContent=currentChallenge.title;
  $("challengeDetailDescription").textContent=currentChallenge.description||"";
  const list=$("challengeQuestions");list.replaceChildren();
  if(!data.questions.length){const p=document.createElement("p");p.textContent="هنوز پرسشی برای این چالش ثبت نشده است.";list.append(p)}
  else data.questions.forEach((question,index)=>list.append(makeQuestion(question,index)));
  $("submitChallenge").hidden=submitted;$("submitChallenge").disabled=submitted;
  $("challengeDetailStatus").textContent=submitted?"پاسخ‌ها قبلاً تحویل داده شده‌اند.":"پاسخ هر پرسش را ذخیره کن و در پایان تحویل نهایی را بزن.";
  $("challengeDetail").hidden=false;$("challengeList").hidden=true;
  $("challengeDetail").scrollIntoView({behavior:"auto",block:"start"});
 }catch(error){status(error.message||"بازکردن چالش ممکن نشد.")}
}
async function submitChallenge(){
 const button=$("submitChallenge");if(!currentChallenge||submitted)return;
 if(!confirm("پس از تحویل نهایی، دیگر نمی‌توانی پاسخ‌ها را تغییر بدهی. ادامه می‌دهی؟"))return;
 button.disabled=true;
 try{
  const data=await request("/api/challenges/"+encodeURIComponent(currentChallenge.id)+"/submit","POST",{});
  submitted=true;$("challengeDetailStatus").textContent=data.message||"پاسخ‌ها تحویل داده شدند.";
  await openChallenge(currentChallenge.id);await loadChallenges();
 }catch(error){$("challengeDetailStatus").textContent=error.message||"تحویل پاسخ‌ها ممکن نشد.";button.disabled=false}
}
document.addEventListener("DOMContentLoaded",()=>{
 $("closeChallenge").addEventListener("click",()=>{$("challengeDetail").hidden=true;$("challengeList").hidden=false;currentChallenge=null});
 $("submitChallenge").addEventListener("click",submitChallenge);
 loadChallenges();
});
})();