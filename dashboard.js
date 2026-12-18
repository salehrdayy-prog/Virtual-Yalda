(() => {
  "use strict";
  const TOKEN_KEY = "virtual_yalda_token";
  const USER_KEY = "virtual_yalda_user";
  const API_BASE = String(window.VIRTUAL_YALDA_API_BASE || "").replace(/\/+$/, "");
  const $ = id => document.getElementById(id);
  const PRESENCE_KEY = "virtual_yalda_presence_id";
  let presenceTimer = null;

  function getPresenceId() {
    let id = localStorage.getItem(PRESENCE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(PRESENCE_KEY, id); }
    return id;
  }

  async function sendPresenceHeartbeat() {
    try {
      const response = await fetch(API_BASE + "/api/presence/heartbeat", {
        method: "POST",
        headers: { "Authorization": "Bearer " + (localStorage.getItem(TOKEN_KEY) || ""), "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId: getPresenceId() })
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success && $("dashboardPresenceCount")) {
        $("dashboardPresenceCount").textContent = new Intl.NumberFormat("fa-IR").format(data.count);
      }
    } catch { /* The dashboard remains usable if presence is temporarily unavailable. */ }
  }

  function startPresence() {
    sendPresenceHeartbeat();
    clearInterval(presenceTimer);
    presenceTimer = setInterval(sendPresenceHeartbeat, 30000);
    window.addEventListener("pagehide", () => clearInterval(presenceTimer), { once: true });
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function goToEntry() {
    window.location.replace(new URL("index.html", window.location.href).href);
  }

  async function initializeDashboard() {
    const token = localStorage.getItem(TOKEN_KEY);
    let user = null;
    try {
      user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    } catch {
      clearSession();
      goToEntry();
      return;
    }

    if (!token || !user) {
      goToEntry();
      return;
    }
    if (user.role === "guest" && (!user.id || !user.username)) {
      clearSession();
      goToEntry();
      return;
    }
    if (user.role === "blogger") {
      window.location.replace(new URL("creator-dashboard.html", window.location.href).href);
      return;
    }

    $("dashboardDisplayName").textContent = user.displayName || "مهمان";
    $("dashboardUserName").textContent = user.displayName || "مهمان";

    try {
      const response = await fetch(API_BASE + "/api/me", {
        method: "GET",
        headers: { Authorization: "Bearer " + token }
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.user) {
        clearSession();
        goToEntry();
        return;
      }
      if (result.user.role === "blogger") {
        window.location.replace(new URL("creator-dashboard.html", window.location.href).href);
        return;
      }
      $("dashboardDisplayName").textContent = result.user.displayName || user.displayName || "مهمان";
      $("dashboardUserName").textContent = result.user.displayName || user.displayName || "مهمان";
      startPresence();
    } catch {
      $("dashboardToast").textContent = "ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کن و دوباره صفحه را بارگذاری کن.";
      $("dashboardToast").classList.add("show");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("dashboardLogout").addEventListener("click", () => {
      clearSession();
      goToEntry();
    });
    initializeDashboard();
  });
})();