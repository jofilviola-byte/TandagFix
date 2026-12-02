/* TandagFix settings — appearance, language, notifications, profile, and local data.
   Settings live in localStorage under "tandagfixSettings". Dark mode and language reuse
   the header's existing toggles so both stay in sync. */
(function () {
  "use strict";

  const KEY = "tandagfixSettings";
  const DEFAULTS = { textLarge: false, reduceMotion: false, alerts: true, reminders: "both", profile: { name: "", phone: "", barangay: "" } };
  const KEEP_ON_CLEAR = ["tandagfixAccount", "tandagfixTheme", "tfLang"];

  const $ = id => document.getElementById(id);
  const readJSON = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };

  function load() {
    const s = readJSON(KEY, {}) || {};
    return { ...structuredClone(DEFAULTS), ...s, profile: { ...DEFAULTS.profile, ...(s.profile || {}) } };
  }
  function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }

  function applyAppearance(s) {
    document.body.classList.toggle("cf-text-large", !!s.textLarge);
    document.body.classList.toggle("cf-reduce-motion", !!s.reduceMotion);
  }

  function currentLang() { return localStorage.getItem("tfLang") === "ceb" ? "ceb" : "en"; }

  function render() {
    const s = load();
    $("setDark").checked = document.body.classList.contains("dark");
    $("setLarge").checked = !!s.textLarge;
    $("setMotion").checked = !!s.reduceMotion;
    document.querySelectorAll('input[name="setLang"]').forEach(r => { r.checked = r.value === currentLang(); });
    $("setAlerts").checked = s.alerts !== false;
    $("setReminders").value = s.reminders;
    $("setName").value = s.profile.name;
    $("setPhone").value = s.profile.phone;
    $("setBarangay").value = s.profile.barangay;
  }

  function wire() {
    $("setDark").addEventListener("change", e => {
      const want = e.target.checked;
      if (document.body.classList.contains("dark") !== want) $("themeToggle").click();
      render();
    });
    $("setLarge").addEventListener("change", e => {
      const s = load(); s.textLarge = e.target.checked; save(s); applyAppearance(s);
    });
    $("setMotion").addEventListener("change", e => {
      const s = load(); s.reduceMotion = e.target.checked; save(s); applyAppearance(s);
    });
    document.querySelectorAll('input[name="setLang"]').forEach(r => r.addEventListener("change", e => {
      if (currentLang() !== e.target.value && $("langToggle")) $("langToggle").click();
    }));
    $("setAlerts").addEventListener("change", e => { const s = load(); s.alerts = e.target.checked; save(s); });
    $("setReminders").addEventListener("change", e => { const s = load(); s.reminders = e.target.value; save(s); toast("Reminder setting saved."); });

    $("setProfile").addEventListener("submit", e => {
      e.preventDefault();
      const phone = $("setPhone").value.trim();
      if (phone && !/^09\d{9}$/.test(phone)) { toast("Use an 11-digit mobile number starting with 09."); return; }
      const s = load();
      s.profile = { name: $("setName").value.trim(), phone, barangay: $("setBarangay").value.trim() };
      save(s);
      toast("Profile saved in this browser.");
    });

    $("setExport").addEventListener("click", () => {
      const data = {
        exportedAt: new Date().toISOString(),
        bookings: readJSON("tandagfixBookings", []),
        reports: readJSON("tandagfixReports", []),
        notifications: readJSON("tandagfixNotifications", []),
        profile: load().profile
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `tandagfix-data-${new Date().toLocaleDateString("en-CA")}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Your data was downloaded.");
    });

    $("setClear").addEventListener("click", () => {
      const ok = confirm("Delete bookings, reports, alerts, and settings stored in this browser? You stay signed in, and your theme and language are kept. Bookings already saved to the server are not affected.");
      if (!ok) return;
      Object.keys(localStorage)
        .filter(k => k.startsWith("tandagfix") && !KEEP_ON_CLEAR.includes(k))
        .forEach(k => localStorage.removeItem(k));
      location.reload();
    });
  }

  function openSettings() {
    document.querySelectorAll("main > section").forEach(s => s.classList.add("hidden"));
    $("settingsView").classList.remove("hidden");
    document.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === "settings"));
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function patchNavigation() {
    const prev = go;
    go = function (view) {
      if (view === "settings") { openSettings(); return; }
      const sv = $("settingsView");
      if (sv) sv.classList.add("hidden");
      prev(view);
    };
  }

  function boot() {
    applyAppearance(load());
    wire();
    patchNavigation();
    render();
    // Keep the checkboxes in sync when dark mode changes from the header toggle.
    $("themeToggle") && $("themeToggle").addEventListener("click", () => setTimeout(render, 0));
    $("langToggle") && $("langToggle").addEventListener("click", () => setTimeout(render, 0));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
