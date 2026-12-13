const translations = {
  fa: {
    brand:"شب یلدای مجازی",navFeatures:"امکانات",navGatherings:"دورهمی‌ها",navAbout:"درباره ما",login:"ورود",
    eyebrow:"بلندترین شب، نزدیک‌ترین دل‌ها",heroTitle:'یلدا؛ حتی اگر<br><span>فرسنگ‌ها دور باشیم</span>',heroDescription:"از هر گوشه دنیا به یک جشن ایرانی بپیوند؛ گپ بزن، بازی کن و خاطره بساز.",
    enterAsGuest:"ورود به جشن به‌عنوان مهمان",discover:"آشنایی با امکانات",guestNote:"برای گشت‌وگذار در بخش‌های عمومی، ثبت‌نام لازم نیست.",
    artCaptionTop:"یک شب به‌یادماندنی",artCaptionBottom:"با هم، از هر جا",statWorld:"از هر جای دنیا",statGames:"بازی و سرگرمی",statGather:"دورهمی آنلاین",statCulture:"حال‌وهوای یلدایی",
    featuresKicker:"برای یک شب متفاوت",featuresTitle:"در جشن یلدای ما چه خبر است؟",featuresDescription:"یک فضای دوستانه برای دیدار، خنده و زنده نگه‌داشتن رسم‌های قشنگ ایرانی.",
    featureChatTitle:"گپ و گفت",featureChatText:"در فضای عمومی یا دورهمی‌های کوچک با دیگران گفتگو کن.",featureGameTitle:"بازی‌های یلدایی",featureGameText:"چیستان، حافظه و بازی‌های سرگرم‌کننده گروهی.",
    featureCultureTitle:"فرهنگ و حافظ",featureCultureText:"با شعر، قصه و رسم‌های شب یلدا همراه شو.",featureGiftTitle:"هدیه و یادگاری",featureGiftText:"کارت تبریک و یادگاری دیجیتال برای دوستانت بساز.",
    gatherKicker:"کنار هم، بدون شلوغی",gatherTitle:"هر جمع، جای خودش",gatherDescription:"به سالن اصلی جشن سر بزن، سریع وارد یک دورهمی شو یا با دوستانت اتاق خصوصی بساز. اتاق‌های عمومی فقط هنگام نیاز ایجاد می‌شوند.",
    gatherPoint1:"سالن اصلی برای برنامه مشترک همه",gatherPoint2:"ورود سریع به دورهمی دارای ظرفیت",gatherPoint3:"اتاق خصوصی با دعوت دوستان",previewLabel:"پیش‌نمایش دورهمی‌ها",liveLabel:"سالن اصلی",mainHall:"جشن بزرگ یلدا",mainHallSub:"برنامه و گفت‌وگوی عمومی",
    roomOne:"دورهمی دوستانه",roomOneSub:"ورود سریع",roomTwo:"اتاق خصوصی",roomTwoSub:"با کد دعوت",
    ctaKicker:"جشن از همین‌جا شروع می‌شود",ctaTitle:"برای ساختن یک خاطره یلدایی آماده‌ای؟",ctaDescription:"فعلاً نسخه آغازین در حال آماده‌سازی است. به‌زودی دورهمی‌ها را با هم تجربه می‌کنیم.",ctaButton:"ورود آزمایشی به صفحه جشن",
    footerText:"ساخته‌شده برای نزدیک‌تر شدن دل‌ها، در هر جای دنیا.",toastGuest:"حساب مهمان در مرحله بعد فعال می‌شود. این نسخه، پیش‌نمایش رابط کاربری است.",toastLogin:"ورود و ثبت‌نام در مرحله دوم توسعه اضافه می‌شود."
  },
  en: {
    brand:"Virtual Yalda",navFeatures:"Features",navGatherings:"Gatherings",navAbout:"About",login:"Log in",
    eyebrow:"The longest night, the closest hearts",heroTitle:'Yalda, even when<br><span>miles apart</span>',heroDescription:"Join an Iranian celebration from anywhere in the world. Chat, play, and make memories.",
    enterAsGuest:"Join the celebration as a guest",discover:"Explore features",guestNote:"No account is needed to explore public areas.",
    artCaptionTop:"A night to remember",artCaptionBottom:"Together, from anywhere",statWorld:"From anywhere",statGames:"Games & fun",statGather:"Online gatherings",statCulture:"Yalda traditions",
    featuresKicker:"Make this night different",featuresTitle:"What awaits you at Yalda?",featuresDescription:"A welcoming place to meet, laugh, and keep beautiful Iranian traditions alive.",
    featureChatTitle:"Chat together",featureChatText:"Talk with others in the public space or smaller gatherings.",featureGameTitle:"Yalda games",featureGameText:"Riddles, memory games, and fun group activities.",
    featureCultureTitle:"Poetry & culture",featureCultureText:"Enjoy poetry, stories, and Yalda traditions.",featureGiftTitle:"Digital keepsakes",featureGiftText:"Create digital greeting cards and keepsakes for friends.",
    gatherKicker:"Together, without the crowd",gatherTitle:"A place for every group",gatherDescription:"Visit the main celebration hall, quickly join an available gathering, or create a private room with friends. Public rooms are created only when needed.",
    gatherPoint1:"One main hall for the shared program",gatherPoint2:"Quick entry to a gathering with space",gatherPoint3:"Private rooms with friend invitations",previewLabel:"Gatherings preview",liveLabel:"Main hall",mainHall:"The Yalda celebration",mainHallSub:"Main program and public chat",
    roomOne:"Friendly gathering",roomOneSub:"Quick join",roomTwo:"Private room",roomTwoSub:"Invite code",
    ctaKicker:"The celebration starts here",ctaTitle:"Ready to make a Yalda memory?",ctaDescription:"The first version is being prepared. Soon, we will celebrate together.",ctaButton:"Preview the celebration",
    footerText:"Made to bring hearts closer, wherever you are.",toastGuest:"Guest access will be added in the next phase. This is currently a UI preview.",toastLogin:"Login and registration will be added in development phase two."
  }
};

let currentLanguage = "fa";
let toastTimer;

function setLanguage(language) {
  currentLanguage = language;
  const isEnglish = language === "en";
  document.documentElement.lang = language;
  document.documentElement.dir = isEnglish ? "ltr" : "rtl";
  document.body.dir = isEnglish ? "ltr" : "rtl";
  document.querySelectorAll("[data-i18n]").forEach(element => {
    const key = element.dataset.i18n;
    if (translations[language][key]) element.innerHTML = translations[language][key];
  });
  document.getElementById("languageToggle").textContent = isEnglish ? "FA" : "EN";
  document.title = isEnglish ? "Virtual Yalda" : "شب یلدای مجازی | Virtual Yalda";
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3200);
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("languageToggle").addEventListener("click", () => {
    setLanguage(currentLanguage === "fa" ? "en" : "fa");
  });

  const guestMessage = () => showToast(translations[currentLanguage].toastGuest);
  document.getElementById("guestEnter").addEventListener("click", guestMessage);
  document.getElementById("ctaGuest").addEventListener("click", guestMessage);
  document.querySelectorAll(".header-login").forEach(button => {
    button.addEventListener("click", () => showToast(translations[currentLanguage].toastLogin));
  });

  setLanguage("fa");
});