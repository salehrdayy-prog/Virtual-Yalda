const translations = {
  fa: {
    brand:"شب یلدای مجازی",navHome:"خانه",navChallenges:"چالش‌ها",navAbout:"درباره ما",navGuide:"راهنما",login:"ورود",
    presenceLabel:"همراه امشب",rolesKicker:"مسیر ورود به جشن",rolesTitle:"دوست داری چطور یلدا را جشن بگیری؟",rolesDescription:"نقشی را انتخاب کن که با علاقه و توانایی تو هماهنگ است.",guestTitle:"ورود به عنوان مهمان",guestText:"در بازی‌ها شرکت کن، وارد چت عمومی شو و به دورهمی‌های صوتی و تصویری بپیوند.",guestButton:"ورود به عنوان مهمان",bloggerTitle:"ورود به عنوان بلاگر معروف",bloggerText:"اتاق صوتی یا تصویری بساز، برنامه‌ات را مدیریت کن و با شرکت‌کنندگان تعامل داشته باش.",bloggerButton:"ورود به عنوان بلاگر",advertiserTitle:"ورود به عنوان تبلیغ‌کننده",advertiserText:"درخواست تبلیغت را ثبت کن؛ پس از بررسی و تأیید مدیریت، مراحل بعدی اعلام می‌شود.",advertiserButton:"ارسال درخواست تبلیغ",rolesFootnote:"بلاگرها با انتخاب خودشان ثبت‌نام می‌کنند؛ مدیریت بر محتوای منتشرشده و رعایت قوانین نظارت دارد.",
    eyebrow:"بلندترین شب، نزدیک‌ترین دل‌ها",heroTitle:'بلندترین شب سال،<br><span>کنار هم کوتاه‌تر می‌شود</span>',heroDescription:"به بزرگ‌ترین دورهمی مجازی شب یلدا خوش آمدید.",
    enterAsGuest:"ورود به جشن به‌عنوان مهمان",discover:"آشنایی با امکانات",guestNote:"برای گشت‌وگذار در بخش‌های عمومی، ثبت‌نام لازم نیست.",
    artCaptionTop:"یک شب به‌یادماندنی",artCaptionBottom:"با هم، از هر جا",statWorld:"از هر جای دنیا",statGames:"بازی و سرگرمی",statGather:"دورهمی آنلاین",statCulture:"حال‌وهوای یلدایی",
    featuresKicker:"برای یک شب متفاوت",featuresTitle:"در جشن یلدای ما چه خبر است؟",featuresDescription:"یک فضای دوستانه برای دیدار، خنده و زنده نگه‌داشتن رسم‌های قشنگ ایرانی.",
    featureChatTitle:"گپ و گفت",featureChatText:"در فضای عمومی یا دورهمی‌های کوچک با دیگران گفتگو کن.",featureGameTitle:"بازی‌های یلدایی",featureGameText:"چیستان، حافظه و بازی‌های سرگرم‌کننده گروهی.",featureCultureTitle:"فرهنگ و حافظ",featureCultureText:"با شعر، قصه و رسم‌های شب یلدا همراه شو.",featureGiftTitle:"هدیه و یادگاری",featureGiftText:"کارت تبریک و یادگاری دیجیتال برای دوستانت بساز.",
    gatherPoint1:"سالن اصلی برای برنامه مشترک همه",gatherPoint2:"ورود سریع به دورهمی دارای ظرفیت",gatherPoint3:"اتاق خصوصی با دعوت دوستان",previewLabel:"پیش‌نمایش دورهمی‌ها",liveLabel:"سالن اصلی",mainHall:"جشن بزرگ یلدا",mainHallSub:"برنامه و گفت‌وگوی عمومی",roomOne:"دورهمی دوستانه",roomOneSub:"ورود سریع",roomTwo:"اتاق خصوصی",roomTwoSub:"با کد دعوت",
    ctaKicker:"جشن از همین‌جا شروع می‌شود",ctaTitle:"برای ساختن یک خاطره یلدایی آماده‌ای؟",ctaDescription:"نسخه آغازین جشن در حال آماده‌سازی است.",ctaButton:"ورود به جشن",
    footerText:"ساخته‌شده برای نزدیک‌تر شدن دل‌ها، در هر جای دنیا."
  },
  en: {
    brand:"Virtual Yalda",navHome:"Home",navChallenges:"Challenges",navAbout:"About",navGuide:"Guide",login:"Log in",
  }
};

let currentLanguage = "fa";
let toastTimer;
let selectedRole = "guest";
let presenceTimer;
const PRESENCE_KEY = "virtual_yalda_presence_id";
const TOKEN_KEY = "virtual_yalda_token";
const USER_KEY = "virtual_yalda_user";
const $ = id => document.getElementById(id);

function setLanguage(language) {
  currentLanguage = language;
  try { localStorage.setItem("virtual_yalda_language", language); } catch {}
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

window.setLandingLanguage = setLanguage;

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
}

function storedUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || "null"); }
  catch { return null; }
}

function saveSession(data) {
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  updateHeader();
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  updateHeader();
  $("guestDashboard").hidden = true;
  $("home").hidden = false;
}

function updateHeader() {
  const user = storedUser();
  const chip = $("currentUserChip");
  const logout = $("logoutButton");
  if (chip) {
    chip.textContent = user ? user.displayName : "";
    chip.hidden = !user;
  }
  if (logout) logout.hidden = !user;
}

function showGuestDashboard(user) {
  if (!user) return;
  $("home").hidden = true;
  $("guestDashboard").hidden = false;
  $("dashboardDisplayName").textContent = user.displayName || "";
  $("authOverlay").hidden = true;
  window.scrollTo({ top: 0, behavior: "instant" });
}

let guestAuthMode = "register";
function setGuestAuthMode(mode) {
  guestAuthMode = mode;
  const registering = mode === "register";
  $("displayNameField").hidden = !registering;
  $("guestRegisterTab").classList.toggle("active", registering);
  $("guestLoginTab").classList.toggle("active", !registering);
  $("guestRegisterTab").setAttribute("aria-selected", String(registering));
  $("guestLoginTab").setAttribute("aria-selected", String(!registering));
  $("authSubmit").textContent = registering ? "ساخت حساب مهمان" : "ورود به حساب";
  $("passwordInput").autocomplete = registering ? "new-password" : "current-password";
  $("guestAuthNote").textContent = registering
    ? "توجه: در صورت فراموشی رمز عبور، بازیابی آن در نسخه فعلی فعال نیست."
    : "با همان نام کاربری و رمز عبوری که هنگام ثبت‌نام ساختی وارد شو.";
  $("authMessage").textContent = "";
}
function openNameEntry(role = "guest") {
  selectedRole = role;
  $("authTitle").textContent = role === "advertiser"
    ? "ورود برای ثبت درخواست تبلیغ"
    : (currentLanguage === "fa" ? "ورود به عنوان مهمان" : "Join as a guest");
  $("authDescription").textContent = role === "advertiser"
    ? "با حساب مهمان خود وارد شو یا حساب جدید بساز؛ همان نام کاربری برای مهمان و تبلیغ‌کننده استفاده می‌شود."
    : "برای ورود مهمان، حساب کاربری بساز یا وارد حساب قبلی‌ات شو.";
  $("authOverlay").hidden = false;
  $("authMessage").textContent = "";
  $("usernameInput").value = storedUser()?.username || "";
  $("displayNameInput").value = storedUser()?.displayName || "";
  setGuestAuthMode("register");
  $("usernameInput").focus();
}
function closeNameEntry() {
  $("authOverlay").hidden = true;
  $("authForm").reset();
  $("authMessage").textContent = "";
}

const API_BASE = String(window.VIRTUAL_YALDA_API_BASE || "").replace(/\/+$/, "");

async function api(path, body) {
  const headers = { "Content-Type": "application/json" };
  const activeToken = localStorage.getItem(TOKEN_KEY);
  if (activeToken) headers.Authorization = "Bearer " + activeToken;
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || (currentLanguage === "fa" ? "درخواست انجام نشد." : "Request failed."));
  return data;
}

async function submitGuestAccount() {
  const username = $("usernameInput").value.trim();
  const password = $("passwordInput").value;
  const displayName = $("displayNameInput").value.trim().replace(/\s+/g, " ").slice(0, 32);
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username)) throw new Error("نام کاربری باید با @ شروع شود و حداقل ۵ نویسه داشته باشد.");
  if (password.length < 8 || password.length > 128) throw new Error("رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد.");
  if (guestAuthMode === "register" && displayName.length < 2) throw new Error("نام و نام خانوادگی را کامل وارد کن.");
  const endpoint = guestAuthMode === "register" ? "/api/auth/guest/register" : "/api/auth/guest/login";
  const payload = guestAuthMode === "register" ? { username, password, displayName } : { username, password };
  const data = await api(endpoint, payload);
  saveSession(data);
  closeNameEntry();
  if (selectedRole === "advertiser") {
    $("advertiserOverlay").hidden = false;
    $("advertiserMessage").textContent = "نام برند و اطلاعات تبلیغ را وارد کن.";
    return;
  }
  window.location.assign(new URL("dashboard.html", window.location.href).href);
}

document.addEventListener("DOMContentLoaded", () => {
  if ($("year")) $("year").textContent = new Date().getFullYear();
  $("logoutButton").addEventListener("click", () => {
    clearSession();
    showToast(currentLanguage === "fa" ? "از جشن خارج شدی." : "You have signed out.");
  });
  $("guestEnter").addEventListener("click", () => openNameEntry("guest"));
  $("bloggerEnter").addEventListener("click", () => { window.location.href = new URL("blogger.html", window.location.href).href; });
  $("advertiserEnter").addEventListener("click", () => {
    const user = storedUser();
    if (user && user.id && user.username && user.role === "guest") {
      $("advertiserOverlay").hidden = false;
      $("advertiserMessage").textContent = "";
    } else {
      openNameEntry("advertiser");
    }
  });
  $("advertiserClose").addEventListener("click", () => { $("advertiserOverlay").hidden = true; });
  $("advertiserOverlay").addEventListener("click", event => { if (event.target === $("advertiserOverlay")) $("advertiserOverlay").hidden = true; });
  $("advertiserForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button[type=submit]");
    const values = Object.fromEntries(new FormData(form).entries());
    $("advertiserMessage").textContent = ""; submit.disabled = true;
    try {
      await api("/api/auth/advertiser/activate", { brandName: values.brandName, contactValue: values.contact });
      const result = await api("/api/advertising/requests", values);
      $("advertiserMessage").textContent = result.message;
      form.reset();
    } catch (error) {
      $("advertiserMessage").textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  $("authClose").addEventListener("click", closeNameEntry);
  $("authOverlay").addEventListener("click", event => {
    if (event.target === $("authOverlay")) closeNameEntry();
  });
  let authSubmitting = false;
  $("guestRegisterTab").addEventListener("click", () => setGuestAuthMode("register"));
  $("guestLoginTab").addEventListener("click", () => setGuestAuthMode("login"));
  $("authForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (authSubmitting) return;
    authSubmitting = true;
    const button = $("authSubmit");
    const message = $("authMessage");
    button.disabled = true;
    button.textContent = "در حال اتصال...";
    message.textContent = "";
    try {
      await submitGuestAccount();
    } catch (error) {
      message.textContent = error && error.message ? error.message : "ارتباط با سرور برقرار نشد. دوباره تلاش کن.";
    } finally {
      authSubmitting = false;
      button.disabled = false;
      button.textContent = guestAuthMode === "register" ? "ساخت حساب مهمان" : "ورود به حساب";
    }
  });
  setLanguage(localStorage.getItem("virtual_yalda_language") === "en" ? "en" : "fa");
  updateHeader();
  const existingUser = storedUser();
  const existingToken = localStorage.getItem(TOKEN_KEY);
  if (existingUser && existingToken) {
    const legacyGuest = existingUser.role === "guest" && (!existingUser.id || !existingUser.username);
    if (legacyGuest) {
      clearSession();
    } else {
      const destination = existingUser.role === "blogger" ? "creator-dashboard.html" : "dashboard.html";
      window.location.replace(new URL(destination, window.location.href).href);
      return;
    }
  }
  startPresence();
});


function getPresenceId() {
  let id = localStorage.getItem(PRESENCE_KEY);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(PRESENCE_KEY, id); }
  return id;
}

async function sendPresenceHeartbeat() {
  try {
    const headers = { "Content-Type": "application/json" };
    const activeToken = localStorage.getItem(TOKEN_KEY);
    if (activeToken) headers.Authorization = "Bearer " + activeToken;
    const response = await fetch(`${API_BASE}/api/presence/heartbeat`, { method: "POST", headers, body: JSON.stringify({ visitorId: getPresenceId() }) });
    if (!response.ok) return;
    const data = await response.json();
    if (Number.isFinite(data.count)) $("presenceCount").textContent = new Intl.NumberFormat(currentLanguage === "fa" ? "fa-IR" : "en-US").format(data.count);
  } catch { /* Presence is decorative; the page remains usable if the API is offline. */ }
}

function startPresence() {
  sendPresenceHeartbeat();
  presenceTimer = setInterval(sendPresenceHeartbeat, 30000);
  window.addEventListener("pagehide", () => clearInterval(presenceTimer), { once: true });
}
