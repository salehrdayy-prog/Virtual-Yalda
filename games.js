(() => {
"use strict";
const $=id=>document.getElementById(id);
const STORE="virtual_yalda_game_records_v2";
const banks={
quiz:{
easy:[
["شب یلدا با کدام فصل آغاز می‌شود؟",["زمستان","بهار","تابستان","پاییز"],0],
["کدام میوه از نمادهای سفره یلداست؟",["هندوانه","موز","نارگیل","آناناس"],0],
["فال یلدا بیشتر با نام کدام شاعر شناخته می‌شود؟",["حافظ","سعدی","خیام","مولانا"],0],
["یلدا در نیم‌کره شمالی نزدیک به کدام پدیده است؟",["انقلاب زمستانی","اعتدال بهاری","انقلاب تابستانی","اعتدال پاییزی"],0],
["کدام میوه دانه‌های قرمز فراوان دارد؟",["انار","سیب","به","گلابی"],0]
],
medium:[
["واژه یلدا ریشه در کدام زبان دارد؟",["سریانی","لاتین","چینی","ترکی"],0],
["پس از شب یلدا طول روزها در نیم‌کره شمالی چه تغییری می‌کند؟",["به‌تدریج بلندتر می‌شود","کوتاه‌تر می‌شود","ثابت می‌ماند","ناگهان دو برابر می‌شود"],0],
["کدام اثر از نظامی گنجوی است؟",["خمسه","شاهنامه","بوستان","مثنوی"],0],
["کدام گزینه از آیین‌های رایج شب یلداست؟",["قصه‌گویی و شعرخوانی","خانه‌تکانی نوروز","سیزده‌به‌در","آب‌پاشان"],0],
["در تقویم میلادی، انقلاب زمستانی معمولاً در کدام ماه رخ می‌دهد؟",["دسامبر","مارس","ژوئن","سپتامبر"],0],
["کدام شاعر سراینده شاهنامه است؟",["فردوسی","حافظ","عطار","باباطاهر"],0],
["کدام گزینه میوه خشک نیست؟",["هندوانه تازه","کشمش","توت خشک","برگه زردآلو"],0]
],
hard:[
["انقلاب زمستانی در نیم‌کره شمالی نتیجه کدام عامل اصلی است؟",["کجی محور زمین نسبت به صفحه مدار","دورتر شدن ناگهانی زمین از خورشید","توقف چرخش زمین","تغییر اندازه خورشید"],0],
["پس از انقلاب زمستانی، نیم‌کره شمالی بیشتر به کدام سمتِ تابش مستقیم خورشید متمایل می‌شود؟",["به‌تدریج رو به خورشید","به‌تدریج دور از خورشید","بدون تغییر","فقط در شب"],0],
["کدام اثر از عطار نیشابوری است؟",["منطق‌الطیر","گلستان","لیلی و مجنون","حدیقه"],0],
["کدام گزینه درباره طول شب یلدا دقیق‌تر است؟",["در هر نقطه با توجه به عرض جغرافیایی فرق دارد","در همه کشورها دقیقاً برابر است","در استوا بلندترین شب سال است","در نیم‌کره جنوبی بلندترین شب است"],0],
["کدام شاعر اثر «حدیقه‌الحقیقه» را سروده است؟",["سنایی","حافظ","سعدی","نیما"],0],
["کدام گزینه پدیده نجومیِ مقابل انقلاب زمستانی در نیم‌کره شمالی است؟",["انقلاب تابستانی","اعتدال بهاری","ماه‌گرفتگی","خورشیدگرفتگی"],0],
["کدام گزینه از آثار سعدی است؟",["بوستان","شاهنامه","منطق‌الطیر","هفت‌پیکر"],0],
["علت اینکه زمان انقلاب زمستانی هر سال دقیقاً در یک ساعت ثابت نیست چیست؟",["تقویم سال و حرکت مداری زمین کاملاً با روزهای صحیح هماهنگ نیست","زمین هر سال متوقف می‌شود","خورشید هر سال کوچک‌تر می‌شود","ماه مدار زمین را تغییر می‌دهد"],0],
["کدام یک از این‌ها منظومه‌ای از مولاناست؟",["مثنوی معنوی","خمسه","گرشاسپ‌نامه","ویس و رامین"],0],
["در نیم‌کره جنوبی، هم‌زمان با انقلاب زمستانی نیم‌کره شمالی چه فصلی آغاز می‌شود؟",["تابستان","زمستان","پاییز","بهار"],0]
]
},
riddle:{
easy:[["آن چیست که دندان دارد اما غذا نمی‌خورد؟",["شانه","انار","کتاب"],0],["هرچه از آن برداری بزرگ‌تر می‌شود؛ چیست؟",["گودال","کیسه","شمع"],0],["بی‌زبان است و قصه‌های بسیار دارد؛ چیست؟",["کتاب","پنجره","ساعت"],0],["همیشه جلو می‌رود و برنمی‌گردد؛ چیست؟",["زمان","سایه","باد"],0]],
medium:[["سه کلید داری و بیرون اتاق سه لامپ خاموش است. فقط یک بار اجازه ورود داری؛ چطور لامپ مربوط به هر کلید را تشخیص می‌دهی؟",["با روشن‌کردن و بررسی گرمای لامپ‌ها","با حدس‌زدن","با شمردن کلیدها"],0],["چه چیزی مال توست اما دیگران بیشتر از تو از آن استفاده می‌کنند؟",["نامت","کفشت","ساعتت"],0],["اگر دیروز فردا بود، امروز جمعه می‌شد؛ امروز چه روزی است؟",["یکشنبه","چهارشنبه","شنبه"],0],["دو پدر و دو پسر سه سیب را طوری تقسیم کردند که هرکدام یک سیب گرفتند؛ چند نفر بودند؟",["سه نفر","چهار نفر","پنج نفر"],0]],
hard:[["چهار نفر باید از پلی باریک در شب عبور کنند؛ زمان‌ها ۱،۲،۷،۱۰ دقیقه است و چراغ‌قوه فقط یکی است. کمترین زمان عبور همه چقدر است؟",["۱۷ دقیقه","۲۰ دقیقه","۱۹ دقیقه","۲۲ دقیقه"],0],["عددی دو رقمی است؛ مجموع رقم‌ها ۹ و رقم دهگان دو برابر یکان است. عدد چیست؟",["۶۳","۷۲","۸۱","۵۴"],0],["سه جعبه با برچسب سیب، پرتقال و مخلوط داریم و همه برچسب‌ها اشتباه‌اند. با برداشتن فقط یک میوه از یک جعبه، از کدام شروع می‌کنی؟",["جعبه برچسب مخلوط","جعبه سیب","جعبه پرتقال"],0],["اگر ۵ ماشین در ۵ دقیقه ۵ قطعه بسازند، ۱۰۰ ماشین در ۵ دقیقه چند قطعه می‌سازند؟",["۱۰۰","۲۰","۵۰۰","۵"],0]]
},
truth:{
easy:[["شب یلدا در آغاز زمستان است.",["درست","نادرست"],0],["حافظ شاعر ایرانی است.",["درست","نادرست"],0],["در نیم‌کره شمالی، یلدا معمولاً بلندترین شب سال است.",["درست","نادرست"],0],["انار از میوه‌های رایج سفره یلداست.",["درست","نادرست"],0]],
medium:[["واژه یلدا معمولاً به معنی زایش دانسته می‌شود.",["درست","نادرست"],0],["در روز انقلاب زمستانی، طول روز در نیم‌کره شمالی بیشترین مقدار سال است.",["درست","نادرست"],1],["زمین به دور خورشید می‌گردد.",["درست","نادرست"],0],["فردوسی سراینده شاهنامه است.",["درست","نادرست"],0],["در نیم‌کره جنوبی، فصل‌ها با نیم‌کره شمالی یکسان‌اند.",["درست","نادرست"],1]],
hard:[["فاصله زمین تا خورشید علت اصلی فصل‌هاست.",["درست","نادرست"],1],["در استوا، تفاوت طول روز و شب در طول سال معمولاً کمتر از عرض‌های جغرافیایی بالاست.",["درست","نادرست"],0],["انقلاب زمستانی به معنی نزدیک‌ترین فاصله زمین از خورشید است.",["درست","نادرست"],1],["در قطب شمال، شب قطبی می‌تواند چندین ماه ادامه داشته باشد.",["درست","نادرست"],0],["انقلاب زمستانی و ماه‌گرفتگی یک پدیده‌اند.",["درست","نادرست"],1]]
},
sequence:{
easy:[["۲، ۴، ۶، ۸، ؟",["۱۰","۱۲","۹","۱۴"],0],["۱، ۲، ۴، ۸، ؟",["۱۶","۱۲","۱۰","۱۴"],0],["۵، ۱۰، ۱۵، ۲۰، ؟",["۲۵","۳۰","۲۲","۲۴"],0]],
medium:[["۳، ۶، ۱۱، ۱۸، ۲۷، ؟",["۳۸","۳۶","۳۷","۴۰"],0],["۱، ۱، ۲، ۳، ۵، ۸، ؟",["۱۳","۱۲","۱۴","۱۵"],0],["۸۱، ۲۷، ۹، ۳، ؟",["۱","۰","۲","۶"],0],["۲، ۵، ۱۰، ۱۷، ۲۶، ؟",["۳۷","۳۵","۳۶","۳۸"],0]],
hard:[["۲، ۶، ۱۲، ۲۰، ۳۰، ؟",["۴۲","۴۰","۴۴","۴۸"],0],["۱، ۴، ۹، ۱۶، ۲۵، ؟",["۳۶","۳۵","۴۹","۴۲"],0],["۲، ۳، ۵، ۹، ۱۷، ؟",["۳۳","۳۱","۳۵","۳۴"],0],["۱۰۰، ۹۶، ۸۸، ۷۶، ۶۰، ؟",["۴۰","۴۲","۴۴","۴۸"],0],["۴، ۷، ۱۳، ۲۵، ۴۹، ؟",["۹۷","۹۵","۹۸","۹۹"],0]]
}
};
const words={easy:[["تارنا","انار"],["داوه","هوا"],["بش","شب"],["باکت","کتاب"]],medium:[["فحاظ","حافظ"],["ماتسز","زمستان"],["دروخ","خورد"],["دیرما","امید"]],hard:[["بلاقنا","انقلاب"],["یگدزنا","زندگی"],["رواش","شعرو؟"],["تسار","ستاره"]]};
const seqWord={easy:[["رانا","انار"],["بش","شب"],["باکت","کتاب"],["وتت","توت"]],medium:[["فحاظ","حافظ"],["ماتسزن","زمستان"],["دروخ","خورد"],["ربص","صبر"]],hard:[["بلاقنا","انقلاب"],["یگدزن","زندگی"],["تارهس","ستاره"]]};
let mode="quiz",difficulty="easy",index=0,score=0,locked=false,round=[],timer=null,timeLeft=0,first=null,matched=0,moves=0,memory=[],roundStartedAt=Date.now(),memorySaved=false;
const labels={quiz:"مسابقه اطلاعات",riddle:"چیستان",memory:"بازی حافظه",word:"کلمه‌سازی",truth:"درست یا نادرست",sequence:"الگویابی",fortune:"فال حافظ"};
function records(){try{return JSON.parse(localStorage.getItem(STORE)||"{}")}catch{return {}}}
function saveRecord(key,value){const all=records();all[key]=Math.max(Number(all[key]||0),value);localStorage.setItem(STORE,JSON.stringify(all))}
function key(){return mode+"_"+difficulty}
function stopTimer(){if(timer){clearInterval(timer);timer=null}}
function shuffle(a){return [...a].sort(()=>Math.random()-.5)}
function showTabs(){document.querySelectorAll(".game-tab").forEach(b=>b.classList.toggle("active",b.dataset.game===mode));document.querySelectorAll(".difficulty-btn").forEach(b=>b.classList.toggle("active",b.dataset.difficulty===difficulty));const difficultyRow=document.querySelector(".difficulty-row");if(difficultyRow)difficultyRow.hidden=mode==="fortune"}
function setMode(m){mode=m;showTabs();start();loadLeaderboard()}
function start(){stopTimer();roundStartedAt=Date.now();memorySaved=false;if(mode==="fortune")return drawFortune();if(mode==="memory")return startMemory();index=0;score=0;locked=false;
 if(mode==="word"){round=shuffle(seqWord[difficulty]).slice(0,difficulty==="hard"?3:4);drawWord();return}
 round=shuffle(banks[mode][difficulty]).slice(0,mode==="quiz"&&difficulty==="hard"?10:mode==="quiz"?5:mode==="riddle"&&difficulty==="hard"?4:5);drawQuestion()}
function drawFortune(){
 const fortunes=[
  {verse:"یوسف گمگشته بازآید به کنعان غم مخور\\nکلبه احزان شود روزی گلستان غم مخور",meaning:"این فال یادآوری می‌کند که روزهای دشوار همیشگی نیستند. با امید، صبر و تلاش، برای بهترشدن اوضاع قدم بردار."},
  {verse:"رسید مژده که ایام غم نخواهد ماند\\nچنان نماند و چنین نیز هم نخواهد ماند",meaning:"تغییر بخشی از زندگی است. اگر امروز شرایط مطابق میل تو نیست، ناامید نشو و فرصت‌های تازه را ببین."},
  {verse:"دوش وقت سحر از غصه نجاتم دادند\\nو اندر آن ظلمت شب آب حیاتم دادند",meaning:"گاهی یک نگاه تازه یا کمک به‌موقع می‌تواند راهی تازه پیش پایت بگذارد. برای شنیدن تجربه‌های خوب آماده باش."},
  {verse:"بر سر آنم که گر ز دست برآید\\nدست به کاری زنم که غصه سرآید",meaning:"به‌جای منتظرماندن، یک قدم کوچک و عملی بردار. پشتکار و تصمیم درست می‌تواند شرایط را تغییر دهد."}
 ];
 const item=fortunes[Math.floor(Math.random()*fortunes.length)];
 $("gamePanel").innerHTML='<div class="game-result"><span class="section-kicker">🍉 فال شب یلدا</span><h2>فال حافظ</h2><blockquote class="fortune-verse"></blockquote><p class="game-feedback fortune-meaning"></p><p class="local-note">برداشت کوتاه و نمادین برای سرگرمی و تأمل؛ تصمیم‌های مهم را بر پایه فال نگیر.</p><button class="game-action" id="newFortune">گرفتن فال تازه</button></div>';
 $("gamePanel").querySelector(".fortune-verse").textContent=item.verse;
 $("gamePanel").querySelector(".fortune-meaning").textContent=item.meaning;
 $("newFortune").addEventListener("click",drawFortune);
}
function drawQuestion(){
 if(index>=round.length){finish();return}
 const q=round[index],answers=shuffle(q[1].map((text,answerIndex)=>({text,correct:answerIndex===q[2]}))),correctIndex=answers.findIndex(answer=>answer.correct),limit=difficulty==="hard"?15:difficulty==="medium"?22:30;
 $("gamePanel").innerHTML='<div class="game-meta"><span>مرحله '+(index+1)+' از '+round.length+'</span><span>امتیاز: '+score+'</span><span id="clock">⏱ '+limit+' ثانیه</span></div><h2>'+labels[mode]+' | '+({easy:"آسان",medium:"متوسط",hard:"سخت"}[difficulty])+'</h2><p class="game-question"></p><div class="answer-list"></div><p class="game-feedback" id="feedback"></p>';
 $("gamePanel").querySelector(".game-question").textContent=q[0];const wrap=$("gamePanel").querySelector(".answer-list");
 answers.forEach((answer,i)=>{const b=document.createElement("button");b.className="answer-btn";b.textContent=answer.text;b.onclick=()=>choose(i,b,correctIndex);wrap.append(b)});
 timeLeft=limit;timer=setInterval(()=>{timeLeft--;$("clock").textContent="⏱ "+timeLeft+" ثانیه";if(timeLeft<=0){stopTimer();choose(-1,null,q[2],true)}},1000);
}
function choose(choice,button,correct,expired=false){if(locked)return;locked=true;stopTimer();const bs=[...$("gamePanel").querySelectorAll(".answer-btn")];bs.forEach((b,i)=>{b.disabled=true;if(i===correct)b.classList.add("correct")});
 const good=choice===correct;if(good){score+=difficulty==="hard"?3:difficulty==="medium"?2:1;$("feedback").textContent="درست است! امتیاز گرفتی."}else{$("feedback").textContent=expired?"زمان تمام شد!":"پاسخ درست مشخص شد؛ دفعه بعد بهتر می‌شود." ;if(button)button.classList.add("wrong")}
 const next=document.createElement("button");next.className="game-action";next.textContent=index===round.length-1?"دیدن نتیجه":"مرحله بعد";next.onclick=()=>{index++;locked=false;drawQuestion()};$("gamePanel").append(next)}
function finish(){stopTimer();saveRecord(key(),score);saveGameResult(score);$("gamePanel").innerHTML='<div class="game-result"><h2>چالش تمام شد! 🏆</h2><strong>'+score+' امتیاز</strong><p>رکورد این سطح: '+records()[key()]+'</p><p>سطح دشواری: '+({easy:"آسان",medium:"متوسط",hard:"سخت"}[difficulty])+'</p><button class="game-action" id="shareResult">اشتراک نتیجه</button><button class="game-action" id="again">تکرار چالش</button><p id="gameSaveStatus" class="game-feedback">در حال ذخیره رکورد...</p></div>';$("again").onclick=start;$("shareResult").onclick=()=>shareGameResult(score);loadLeaderboard()}
function drawWord(){if(index>=round.length){finish();return}const item=round[index],scrambled=shuffle([...item[0]]).join("‌");$("gamePanel").innerHTML='<div class="game-meta"><span>کلمه '+(index+1)+' از '+round.length+'</span><span>امتیاز: '+score+'</span></div><h2>کلمه‌سازی | سطح '+difficulty+'</h2><div class="challenge-banner">حروف را مرتب کن و واژه درست را بنویس. برای پاسخ درست در سطح سخت ۳ امتیاز می‌گیری.</div><p class="game-question" style="text-align:center;font-size:27px;letter-spacing:5px"></p><div class="word-area"><input class="word-input" id="wordAnswer" autocomplete="off" placeholder="پاسخ را بنویس..."><button class="game-action" id="wordSubmit" style="margin:0">بررسی</button></div><p class="game-feedback" id="feedback"></p>';$("gamePanel").querySelector(".game-question").textContent=scrambled;
 const submit=()=>{if(locked)return;const value=$("wordAnswer").value.trim().replace(/\s/g,"");locked=true;const correct=item[1];if(value===correct){score+=difficulty==="hard"?3:difficulty==="medium"?2:1;$("feedback").textContent="آفرین! پاسخ درست است."}else{$("feedback").textContent="پاسخ درست: "+correct}const b=document.createElement("button");b.className="game-action";b.textContent=index===round.length-1?"دیدن نتیجه":"کلمه بعدی";b.onclick=()=>{index++;locked=false;drawWord()};$("gamePanel").append(b)};$("wordSubmit").onclick=submit;$("wordAnswer").addEventListener("keydown",e=>{if(e.key==="Enter")submit()})}
function startMemory(){stopTimer();roundStartedAt=Date.now();memorySaved=false;const symbols=["🍉","🍎","🌰","🕯️","📚","⭐","🍇","🎁","🍊","🧿"];const count=difficulty==="hard"?10:difficulty==="medium"?8:6;memory=shuffle([...symbols.slice(0,count),...symbols.slice(0,count)]);first=null;matched=0;moves=0;
 $("gamePanel").innerHTML='<div class="game-meta"><span>حرکت‌ها: <b id="moves">0</b></span><span>جفت‌ها: <b id="pairs">0 از '+count+'</b></span><span>رکورد: '+(records()[key()]||0)+'</span></div><h2>بازی حافظه | سطح '+({easy:"آسان",medium:"متوسط",hard:"سخت"}[difficulty])+'</h2><p>جفت کارت‌ها را پیدا کن؛ در سطح سخت کارت‌های بیشتری وجود دارد.</p><div class="memory-grid" id="memoryGrid"></div><p class="game-feedback" id="memoryFeedback"></p><button class="game-action" id="memoryRestart">شروع دوباره</button>';
 memory.forEach(symbol=>{const b=document.createElement("button");b.className="memory-card";b.textContent="؟";b.dataset.symbol=symbol;b.onclick=()=>flip(b);$("memoryGrid").append(b)});$("memoryRestart").onclick=startMemory}
function flip(card){if(card.classList.contains("open")||card.classList.contains("matched")||first?.busy)return;card.textContent=card.dataset.symbol;card.classList.add("open");if(!first){first=card;return}moves++;$("moves").textContent=String(moves);if(first.dataset.symbol===card.dataset.symbol){first.classList.add("matched");card.classList.add("matched");first=null;matched++;$("pairs").textContent=matched+" از "+memory.length/2;if(matched===memory.length/2){const points=Math.max(0,200-moves*5);saveRecord(key(),points);if(!memorySaved){memorySaved=true;saveGameResult(points)}$("memoryFeedback").textContent="همه جفت‌ها پیدا شد! امتیاز: "+points+" | رکورد: "+records()[key()];const share=document.createElement("button");share.className="game-action";share.textContent="اشتراک نتیجه";share.onclick=()=>shareGameResult(points);$("gamePanel").append(share);loadLeaderboard()}}else{const previous=first;first={busy:true};setTimeout(()=>{previous.textContent="؟";card.textContent="؟";previous.classList.remove("open");card.classList.remove("open");first=null},650)}}

async function saveGameResult(finalScore){
 const api=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
 const token=localStorage.getItem("virtual_yalda_token")||"";
 if(!api||!token)return;
 const durationSeconds=Math.max(0,Math.floor((Date.now()-roundStartedAt)/1000));
 try{
  const response=await fetch(api+"/api/games/results",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({gameKey:mode,difficulty:difficulty,score:finalScore,durationSeconds:durationSeconds})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"ذخیره آنلاین رکورد ممکن نشد.");
  const status=document.getElementById("gameSaveStatus");
  if(status)status.textContent="رکوردت در حساب کاربری ذخیره شد.";
  loadLeaderboard();loadMyRecords();
 }catch(error){
  const status=document.getElementById("gameSaveStatus");
  if(status)status.textContent=error.message||"ذخیره آنلاین رکورد ممکن نشد.";
 }
}
async function loadMyRecords(){
 const summaryPanel=document.getElementById("myGameSummary"),recentPanel=document.getElementById("myGameRecent");
 if(!summaryPanel||!recentPanel)return;
 const api=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
 const token=localStorage.getItem("virtual_yalda_token")||"";
 if(!api||!token){summaryPanel.textContent="برای دیدن رکوردها وارد حساب شو.";recentPanel.replaceChildren();return}
 try{
  const response=await fetch(api+"/api/games/my-results",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت رکوردهای تو ممکن نشد.");
  summaryPanel.replaceChildren();recentPanel.replaceChildren();
  const gameNames={quiz:"مسابقه اطلاعات",riddle:"چیستان",memory:"بازی حافظه",word:"کلمه‌سازی",truth:"درست یا نادرست",sequence:"الگویابی"};
  const levels={easy:"آسان",medium:"متوسط",hard:"سخت"};
  if(!data.summary.length){summaryPanel.textContent="هنوز رکوردی ثبت نکرده‌ای.";recentPanel.textContent="بازی کن تا نتیجه‌هایت اینجا نمایش داده شوند.";return}
  data.summary.forEach(item=>{
   const row=document.createElement("div");row.className="leaderboard-row";
   const name=document.createElement("span");name.textContent=(gameNames[item.gameKey]||item.gameKey)+" · "+(levels[item.difficulty]||item.difficulty);
   const best=document.createElement("b");best.textContent=Number(item.bestScore)+" امتیاز";
   const count=document.createElement("small");count.textContent=Number(item.gamesPlayed)+" بار";
   row.append(name,best,count);summaryPanel.append(row);
  });
  (data.recent||[]).slice(0,10).forEach(item=>{
   const row=document.createElement("div");row.className="leaderboard-row";
   const name=document.createElement("span");name.textContent=(gameNames[item.gameKey]||item.gameKey)+" · "+(levels[item.difficulty]||item.difficulty);
   const score=document.createElement("b");score.textContent=Number(item.score)+" امتیاز";
   const date=document.createElement("small");date.textContent=new Date(item.completedAt).toLocaleDateString("fa-IR");
   row.append(name,score,date);recentPanel.append(row);
  });
 }catch(error){summaryPanel.textContent=error.message||"رکوردها در دسترس نیستند.";recentPanel.replaceChildren()}
}
async function loadLeaderboard(){
 const panel=document.getElementById("leaderboardList");
 if(!panel)return;
 if(mode==="fortune"){panel.textContent="فال حافظ امتیاز و رتبه‌بندی ندارد.";return;}
 const api=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
 const token=localStorage.getItem("virtual_yalda_token")||"";
 if(!api||!token){panel.textContent="برای دیدن رتبه‌بندی آنلاین وارد حساب شو.";return}
 try{
  const response=await fetch(api+"/api/games/leaderboard?gameKey="+encodeURIComponent(mode)+"&difficulty="+encodeURIComponent(difficulty),{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.success)throw new Error(data.message||"دریافت رتبه‌بندی ممکن نشد.");
  panel.replaceChildren();
  if(!data.leaderboard.length){panel.textContent="هنوز رکوردی برای این بازی ثبت نشده است.";return}
  data.leaderboard.slice(0,10).forEach((item,index)=>{
   const row=document.createElement("div");row.className="leaderboard-row";
   const rank=document.createElement("strong");rank.textContent=String(index+1);
   const name=document.createElement("span");name.textContent=item.displayName||"بازیکن";
   const score=document.createElement("b");score.textContent=String(Number(item.bestScore))+" امتیاز";
   row.append(rank,name,score);panel.append(row);
  });
 }catch(error){panel.textContent=error.message||"رتبه‌بندی در دسترس نیست."}
}
async function shareGameResult(finalScore){
 const text="من در بازی "+labels[mode]+" سطح "+({easy:"آسان",medium:"متوسط",hard:"سخت"}[difficulty])+" شب یلدای مجازی "+finalScore+" امتیاز گرفتم!";
 try{
  if(navigator.share){await navigator.share({title:"نتیجه بازی یلدایی",text:text});}
  else if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(text);const status=document.getElementById("gameSaveStatus");if(status)status.textContent="نتیجه کپی شد؛ می‌توانی آن را به اشتراک بگذاری.";}
  else {const status=document.getElementById("gameSaveStatus");if(status)status.textContent=text;}
 }catch(error){if(error.name!=="AbortError"){const status=document.getElementById("gameSaveStatus");if(status)status.textContent="اشتراک‌گذاری انجام نشد."}}
}

document.addEventListener("DOMContentLoaded",()=>{document.querySelectorAll(".game-tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.game)));document.querySelectorAll(".difficulty-btn").forEach(b=>b.addEventListener("click",()=>{difficulty=b.dataset.difficulty;showTabs();start();loadLeaderboard()}));showTabs();start();loadLeaderboard();loadMyRecords()});
})();