const translations = {
  fa: {
    brand:"شب یلدای مجازی",navFeatures:"امکانات",navGatherings:"دورهمی‌ها",navAbout:"درباره ما",login:"ورود",
    eyebrow:"بلندترین شب، نزدیک‌ترین دل‌ها",heroTitle:'یلدا؛ حتی اگر<br><span>فرسنگ‌ها دور باشیم</span>',heroDescription:"از هر گوشه دنیا به یک جشن ایرانی بپیوند؛ گپ بزن، بازی کن و خاطره بساز.",
    enterAsGuest:"ورود به جشن به‌عنوان مهمان",discover:"آشنایی با امکانات",guestNote:"برای گشت‌وگذار در بخش‌های عمومی، ثبت‌نام لازم نیست.",
    artCaptionTop:"یک شب به‌یادماندنی",artCaptionBottom:"با هم، از هر جا",statWorld:"از هر جای دنیا",statGames:"بازی و سرگرمی",statGather:"دورهمی آنلاین",statCulture:"حال‌وهوای یلدایی",
    featuresKicker:"برای یک شب متفاوت",featuresTitle:"در جشن یلدای ما چه خبر است؟",featuresDescription:"یک فضای دوستانه برای دیدار، خنده و زنده نگه‌داشتن رسم‌های قشنگ ایرانی.",
    featureChatTitle:"گپ و گفت",featureChatText:"در فضای عمومی یا دورهمی‌های کوچک با دیگران گفتگو کن.",featureGameTitle:"بازی‌های یلدایی",featureGameText:"چیستان، حافظه و بازی‌های سرگرم‌کننده گروهی.",featureCultureTitle:"فرهنگ و حافظ",featureCultureText:"با شعر، قصه و رسم‌های شب یلدا همراه شو.",featureGiftTitle:"هدیه و یادگاری",featureGiftText:"کارت تبریک و یادگاری دیجیتال برای دوستانت بساز.",
    gatherKicker:"کنار هم، بدون شلوغی",gatherTitle:"هر جمع، جای خودش",gatherDescription:"به سالن اصلی جشن سر بزن، سریع وارد یک دورهمی شو یا با دوستانت اتاق خصوصی بساز. اتاق‌های عمومی فقط هنگام نیاز ایجاد می‌شوند.",
    gatherPoint1:"سالن اصلی برای برنامه مشترک همه",gatherPoint2:"ورود سریع به دورهمی دارای ظرفیت",gatherPoint3:"اتاق خصوصی با دعوت دوستان",previewLabel:"پیش‌نمایش دورهمی‌ها",liveLabel:"سالن اصلی",mainHall:"جشن بزرگ یلدا",mainHallSub:"برنامه و گفت‌وگوی عمومی",roomOne:"دورهمی دوستانه",roomOneSub:"ورود سریع",roomTwo:"اتاق خصوصی",roomTwoSub:"با کد دعوت",
    ctaKicker:"جشن از همین‌جا شروع می‌شود",ctaTitle:"برای ساختن یک خاطره یلدایی آماده‌ای؟",ctaDescription:"نسخه آغازین جشن در حال آماده‌سازی است.",ctaButton:"ورود به جشن",
    footerText:"ساخته‌شده برای نزدیک‌تر شدن دل‌ها، در هر جای دنیا."
  },
  en: {
    brand:"Virtual Yalda",navFeatures:"Features",navGatherings:"Gatherings",navAbout:"About",login:"Log in",eyebrow:"The longest night, the closest hearts",heroTitle:'Yalda, even when<br><span>miles apart</span>',heroDescription:"Join an Iranian celebration from anywhere in the world. Chat, play, and make memories.",enterAsGuest:"Join as a guest",discover:"Explore features",guestNote:"No account is needed to enter as a guest.",artCaptionTop:"A night to remember",artCaptionBottom:"Together, from anywhere",statWorld:"From anywhere",statGames:"Games & fun",statGather:"Online gatherings",statCulture:"Yalda traditions",featuresKicker:"Make this night different",featuresTitle:"What awaits you at Yalda?",featuresDescription:"A welcoming place to meet, laugh, and keep beautiful Iranian traditions alive.",featureChatTitle:"Chat together",featureChatText:"Talk with others in public spaces or smaller gatherings.",featureGameTitle:"Yalda games",featureGameText:"Riddles, memory games, and fun group activities.",featureCultureTitle:"Poetry & culture",featureCultureText:"Enjoy poetry, stories, and Yalda traditions.",featureGiftTitle:"Digital keepsakes",featureGiftText:"Create digital greeting cards and keepsakes for friends.",gatherKicker:"Together, without the crowd",gatherTitle:"A place for every group",gatherDescription:"Visit the main hall, join an available gathering, or create a private room with friends.",gatherPoint1:"One main hall for everyone",gatherPoint2:"Quick entry to an available gathering",gatherPoint3:"Private rooms with invitations",previewLabel:"Gatherings preview",liveLabel:"Main hall",mainHall:"The Yalda celebration",mainHallSub:"Main program and public chat",roomOne:"Friendly gathering",roomOneSub:"Quick join",roomTwo:"Private room",roomTwoSub:"Invite code",ctaKicker:"The celebration starts here",ctaTitle:"Ready to make a Yalda memory?",ctaDescription:"The first version of the celebration is being prepared.",ctaButton:"Join the celebration",footerText:"Made to bring hearts closer, wherever you are."
  }
};

let currentLanguage = "fa";
let authMode = "login";
let toastTimer;
const TOKEN_KEY = "virtual_yalda_token";
const USER_KEY = "virtual_yalda_user";
const $ = id => document.getElementById(id);

function setLanguage(language) {
  currentLanguage = language;
  const en = language === "en";
  document.documentElement.lang = language;
  document.documentElement.dir = en ? "ltr" : "rtl";
  document.body.dir = en ? "ltr" : "rtl";
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const value = translations[language][el.dataset.i18n];
    if (value) el.innerHTML = value;
  });
  $("languageToggle").textContent = en ? "FA" : "EN";
  document.title = en ? "Virtual Yalda" : "شب یلدای مجازی | Virtual Yalda";
}
function showToast(message) {
  const toast = $("toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
}
function storedUser() { try { return JSON.parse(localStorage.getItem(USER_KEY) || "null"); } catch { return null; } }
function saveSession(data) { localStorage.setItem(TOKEN_KEY, data.token); localStorage.setItem(USER_KEY, JSON.stringify(data.user)); updateHeader(); }
function clearSession() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); updateHeader(); }
function updateHeader() {
  const user = storedUser(); const loginButton = document.querySelector(".header-login");
  if (!loginButton) return;
  if (user) { loginButton.textContent = `${user.displayName} · خروج`; loginButton.setAttribute("aria-label", "خروج از حساب"); }
  else { loginButton.textContent = translations[currentLanguage].login; loginButton.setAttribute("aria-label", translations[currentLanguage].login); }
}
function openAuth(mode = "login") {
  authMode = mode; $("authOverlay").hidden = false; $("authMessage").textContent = "";
  const register = mode === "register";
  $("authTitle").textContent = register ? (currentLanguage === "fa" ? "ساخت حساب کاربری" : "Create account") : (currentLanguage === "fa" ? "ورود به جشن" : "Log in");
  $("authDescription").textContent = register ? (currentLanguage === "fa" ? "با ساخت حساب، نام نمایشی و امتیازهایت را نگه دار." : "Create an account to keep your profile and progress.") : (currentLanguage === "fa" ? "اطلاعات حساب خود را وارد کن." : "Enter your account details.");
  $("displayNameLabel").hidden = !register;
  $("displayNameInput").required = register;
  $("passwordInput").autocomplete = register ? "new-password" : "current-password";
  $("authSubmit").textContent = register ? (currentLanguage === "fa" ? "ثبت‌نام" : "Sign up") : (currentLanguage === "fa" ? "ورود" : "Log in");
  $("authSwitch").innerHTML = register ? (currentLanguage === "fa" ? 'حساب داری؟ <button id="switchRegister" type="button">وارد شو</button>' : 'Already registered? <button id="switchRegister" type="button">Log in</button>') : (currentLanguage === "fa" ? 'حساب نداری؟ <button id="switchRegister" type="button">ثبت‌نام کن</button>' : 'No account? <button id="switchRegister" type="button">Sign up</button>');
  $("switchRegister").addEventListener("click", () => openAuth(register ? "login" : "register"));
}
function closeAuth() { $("authOverlay").hidden = true; $("authForm").reset(); $("authMessage").textContent = ""; }
async function api(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || (currentLanguage === "fa" ? "درخواست انجام نشد." : "Request failed."));
  return data;
}
async function enterGuest() {
  const defaultName = currentLanguage === "fa" ? "مهمان یلدا" : "Yalda Guest";
  const displayName = (window.prompt(currentLanguage === "fa" ? "نام نمایشی‌ات چیست؟" : "Choose a display name", defaultName) || defaultName).trim().slice(0, 32);
  try { const data = await api("/api/auth/guest", { displayName }); saveSession(data); showToast(currentLanguage === "fa" ? `خوش آمدی ${data.user.displayName}!` : `Welcome, ${data.user.displayName}!`); }
  catch (error) { showToast(error.message); }
}

document.addEventListener("DOMContentLoaded", () => {
  $("year").textContent = new Date().getFullYear();
  $("languageToggle").addEventListener("click", () => { setLanguage(currentLanguage === "fa" ? "en" : "fa"); updateHeader(); });
  $("guestEnter").addEventListener("click", enterGuest);
  $("ctaGuest").addEventListener("click", enterGuest);
  document.querySelector(".header-login").addEventListener("click", () => {
    if (storedUser()) { clearSession(); showToast(currentLanguage === "fa" ? "از حساب خارج شدی." : "You have logged out."); }
    else openAuth("login");
  });
  $("authClose").addEventListener("click", closeAuth);
  $("authOverlay").addEventListener("click", event => { if (event.target === $("authOverlay")) closeAuth(); });
  $("authForm").addEventListener("submit", async event => {
    event.preventDefault(); $("authMessage").textContent = ""; $("authSubmit").disabled = true;
    const body = { email: $("emailInput").value.trim(), password: $("passwordInput").value };
    if (authMode === "register") body.displayName = $("displayNameInput").value.trim();
    try {
      const data = await api(authMode === "register" ? "/api/auth/register" : "/api/auth/login", body);
      saveSession(data); closeAuth(); showToast(data.message);
    } catch (error) { $("authMessage").textContent = error.message; }
    finally { $("authSubmit").disabled = false; }
  });
  setLanguage("fa"); updateHeader();
});
