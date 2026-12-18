(() => {
  "use strict";
  const API = String(window.VIRTUAL_YALDA_API_BASE || "").replace(/\/+$/, "");
  const KEY = "virtual_yalda_presence_id";
  let timer = null;
  function visitorId() {
    let id = localStorage.getItem(KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(KEY, id); }
    return id;
  }
  async function heartbeat() {
    if (!API) return;
    try {
      const headers = { "Content-Type": "application/json" };
      const token = localStorage.getItem("virtual_yalda_token") || "";
      if (token) headers.Authorization = "Bearer " + token;
      const response = await fetch(API + "/api/presence/heartbeat", {
        method: "POST", headers, body: JSON.stringify({ visitorId: visitorId() }), cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success) {
        document.querySelectorAll("[data-presence-count]").forEach(node => {
          node.textContent = new Intl.NumberFormat(document.documentElement.lang === "en" ? "en-US" : "fa-IR").format(data.count);
        });
      }
    } catch { /* Presence is supplementary; the page stays usable offline. */ }
  }
  function start() {
    heartbeat();
    timer = setInterval(heartbeat, 30000);
    window.addEventListener("pagehide", () => { if (timer) clearInterval(timer); }, { once: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
