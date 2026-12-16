(() => {
"use strict";
const $=id=>document.getElementById(id);
const STORE="virtual_yalda_game_records_v1";
const questions=[
{q:"شب یلدا در تقویم ایرانی با کدام رویداد شناخته می‌شود؟",a:["آغاز زمستان","آغاز بهار","آغاز تابستان"],c:0},
{q:"کدام خوراکی از نمادهای رایج شب یلداست؟",a:["هندوانه","نارگیل","آناناس"],c:0},
{q:"کدام شاعر با فال شب یلدا پیوند شناخته‌شده‌ای دارد؟",a:["فردوسی","حافظ","ناصرخسرو"],c:1},
{q:"شب یلدا معمولاً کدام شب سال است؟",a:["کوتاه‌ترین شب","بلندترین شب","یکی از شب‌های بهاری"],c:1},
{q:"انار در سفره یلدا بیشتر نماد چیست؟",a:["شادابی و برکت","سرما","باران"],c:0}
];
const riddles=[
{q:"آن چیست که دندان دارد اما غذا نمی‌خورد؟",a:["شانه","انار","کتاب"],c:0},
{q:"هرچه از آن برداری بزرگ‌تر می‌شود؛ چیست؟",a:["کیسه","گودال","شمع"],c:1},
{q:"بی‌زبان است و قصه‌های بسیار دارد؛ چیست؟",a:["کتاب","پنجره","ساعت"],c:0},
{q:"در زمستان می‌آید و با گرما آب می‌شود؛ چیست؟",a:["برف","سنگ","برگ"],c:0},
{q:"همیشه جلو می‌رود و هرگز برنمی‌گردد؛ چیست؟",a:["سایه","زمان","باد"],c:1}
];
let mode="quiz",index=0,score=0,locked=false,moves=0,first=null,matched=0,memory=[];
function records(){try{return JSON.parse(localStorage.getItem(STORE)||"{}")}catch{return {}}}
function saveRecord(key,value){const all=records();all[key]=Math.max(Number(all[key]||0),value);localStorage.setItem(STORE,JSON.stringify(all))}
function showTabs(){document.querySelectorAll(".game-tab").forEach(b=>b.classList.toggle("active",b.dataset.game===mode))}
function startQuiz(){index=0;score=0;locked=false;drawQuestion()}
function drawQuestion(){
 const list=mode==="quiz"?questions:riddles;
 if(index>=list.length){saveRecord(mode,score);$("gamePanel").innerHTML='<div class="game-result"><h2>آفرین! بازی تمام شد 🎉</h2><strong>'+score+' از ۵</strong><p>رکورد این بازی: '+records()[mode]+' امتیاز</p><button class="game-action" id="restart">بازی دوباره</button></div>';$("restart").onclick=startQuiz;return}
 const item=list[index];
 $("gamePanel").innerHTML='<div class="game-meta"><span>پرسش '+(index+1)+' از '+list.length+'</span><span>امتیاز: '+score+'</span></div><h2>'+(mode==="quiz"?"مسابقه اطلاعات یلدا":"چیستان")+'</h2><p class="game-question"></p><div class="answer-list"></div><p class="game-feedback" id="feedback"></p>';
 $("gamePanel").querySelector(".game-question").textContent=item.q;
 const wrap=$("gamePanel").querySelector(".answer-list");
 item.a.forEach((answer,i)=>{const b=document.createElement("button");b.className="answer-btn";b.textContent=answer;b.onclick=()=>choose(i,b,item.c);wrap.append(b)});
}
function choose(choice,button,correct){
 if(locked)return;locked=true;const buttons=[...$("gamePanel").querySelectorAll(".answer-btn")];
 buttons.forEach((b,i)=>{b.disabled=true;if(i===correct)b.classList.add("correct")});
 if(choice===correct){score++;$("feedback").textContent="درست گفتی! یک امتیاز گرفتی."}else{button.classList.add("wrong");$("feedback").textContent="این بار درست نبود؛ پاسخ صحیح مشخص شده است."}
 const next=document.createElement("button");next.className="game-action";next.textContent=index===4?"دیدن نتیجه":"پرسش بعدی";next.onclick=()=>{index++;locked=false;drawQuestion()};$("gamePanel").append(next);
}
function startMemory(){
 const symbols=["🍉","🍎","🌰","🕯️","📚","⭐","🍇","🎁"];memory=[...symbols,...symbols].sort(()=>Math.random()-.5);first=null;matched=0;moves=0;
 $("gamePanel").innerHTML='<div class="game-meta"><span>حرکت‌ها: <b id="moves">0</b></span><span>جفت‌های پیدا شده: <b id="pairs">0 از ۸</b></span></div><h2>بازی حافظه</h2><p>دو کارت را باز کن و جفت‌های یکسان را پیدا کن.</p><div class="memory-grid" id="memoryGrid"></div><p class="game-feedback" id="memoryFeedback"></p><button class="game-action" id="memoryRestart">شروع دوباره</button>';
 const grid=$("memoryGrid");
 memory.forEach((symbol,i)=>{const b=document.createElement("button");b.className="memory-card";b.textContent="؟";b.dataset.symbol=symbol;b.onclick=()=>flip(b);grid.append(b)});
 $("memoryRestart").onclick=startMemory;
}
function flip(card){
 if(card.classList.contains("open")||card.classList.contains("matched")||first?.dataset.busy)return;
 card.textContent=card.dataset.symbol;card.classList.add("open");
 if(!first){first=card;return}
 moves++;$("moves").textContent=String(moves);
 if(first.dataset.symbol===card.dataset.symbol){first.classList.add("matched");card.classList.add("matched");first=null;matched++;$("pairs").textContent=matched+" از ۸";if(matched===8){const points=Math.max(0,100-moves*3);saveRecord("memory",points);$("memoryFeedback").textContent="تمام جفت‌ها پیدا شد! امتیاز این دور: "+points+" | رکورد: "+records().memory}}
 else{const prev=first;first={dataset:{busy:true}};setTimeout(()=>{prev.textContent="؟";card.textContent="؟";prev.classList.remove("open");card.classList.remove("open");first=null},700)}
}
function selectGame(next){mode=next;showTabs();if(mode==="memory")startMemory();else startQuiz()}
document.addEventListener("DOMContentLoaded",()=>{document.querySelectorAll(".game-tab").forEach(b=>b.addEventListener("click",()=>selectGame(b.dataset.game)));selectGame("quiz")});
})();