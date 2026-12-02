/* TandagFix v25 — prototype feature pack.
   Help & support, problem reports, receipts, promo codes, reminders,
   status alerts, first-visit walkthrough, offline banner.
   Built on the existing globals (bookings, go, persist, toast, addNotification). */
(function () {
  "use strict";

  const KEYS = { reports: "tandagfixReports", reminded: "tandagfixRemindersSent", onboarded: "tandagfixOnboarded" };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || JSON.stringify(d)); } catch (e) { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const peso = n => "₱" + Number(n || 0).toFixed(2);
  const todayStr = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); };
  const btn = (label, cls, onClick) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.addEventListener("click", onClick); return b; };

  /* ---------- Problem reports ---------- */
  const REASONS = ["Provider did not show up", "Poor quality of work", "Overcharged or wrong price", "Unsafe or inappropriate behavior", "Other"];
  let reportBooking = null;

  function buildReportDialog() {
    const d = document.createElement("dialog");
    d.id = "cfReportDialog";
    d.className = "cf-dialog";
    d.setAttribute("aria-labelledby", "cfReportTitle");
    d.innerHTML = `<form id="cfReportForm" class="cf-body">
      <h2 id="cfReportTitle">Report a problem</h2>
      <p class="muted" id="cfReportSub"></p>
      <div class="field"><label for="cfReportReason">What happened?</label>
        <select id="cfReportReason" required>${REASONS.map(r => `<option>${esc(r)}</option>`).join("")}</select></div>
      <div class="field"><label for="cfReportDetails">Details</label>
        <textarea id="cfReportDetails" rows="4" maxlength="500" required placeholder="Tell us what happened (max 500 characters)"></textarea></div>
      <div class="actions"><button type="button" class="secondary" id="cfReportCancel">Cancel</button><button type="submit">Submit report</button></div>
    </form>`;
    document.body.appendChild(d);
    $("cfReportCancel").addEventListener("click", () => d.close());
    $("cfReportForm").addEventListener("submit", e => {
      e.preventDefault();
      if (!reportBooking) return;
      const reports = read(KEYS.reports, []);
      reports.unshift({
        id: Date.now(), bookingId: reportBooking.id, providerName: reportBooking.providerName,
        reason: $("cfReportReason").value, details: $("cfReportDetails").value.trim(),
        status: "Open", created: new Date().toLocaleString()
      });
      write(KEYS.reports, reports);
      addNotification(`Report submitted for your ${reportBooking.category} booking with ${reportBooking.providerName}. An admin will review it.`);
      d.close();
      toast("Report submitted. Thank you for letting us know.");
      decorateBookings();
    });
    return d;
  }

  function openReport(b) {
    reportBooking = b;
    const d = $("cfReportDialog") || buildReportDialog();
    $("cfReportSub").textContent = `${b.category} with ${b.providerName} · ${b.date} ${b.time}`;
    $("cfReportForm").reset();
    d.showModal();
  }

  function renderAdminReports() {
    const host = $("cfReportsAdmin");
    if (!host) return;
    const reports = read(KEYS.reports, []);
    host.innerHTML = `<h2>Problem reports</h2>` + (reports.length ? "" : `<p class="muted">No problem reports yet.</p>`);
    reports.forEach(r => {
      const card = document.createElement("article");
      card.className = "provider";
      card.innerHTML = `<h3>${esc(r.reason)}</h3><p>Booking #${esc(r.bookingId)} · ${esc(r.providerName)}</p>
        <p class="muted">${esc(r.details)}</p><span class="tag">${esc(r.status)}</span><p class="muted">${esc(r.created)}</p>`;
      if (r.status === "Open") {
        card.appendChild(btn("Mark resolved", "secondary", () => {
          const all = read(KEYS.reports, []).map(x => x.id === r.id ? { ...x, status: "Resolved" } : x);
          write(KEYS.reports, all);
          addNotification(`Report on booking #${r.bookingId} was resolved.`);
          renderAdminReports();
          decorateBookings();
        }));
      }
      host.appendChild(card);
    });
  }

  /* ---------- Receipts ---------- */
  function downloadReceipt(b) {
    const discount = (b.originalPrice || 0) - (b.price || 0);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>TandagFix receipt #${esc(b.id)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 20px;color:#0b1020}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:9px 0;border-bottom:1px solid #e1e5f7}td:last-child{text-align:right}.total td{font-weight:700;border-bottom:0}.note{color:#5b6785;font-size:13px;margin-top:24px}</style></head>
<body><h1>TandagFix receipt</h1><p>Booking #${esc(b.id)} · ${esc(b.date)} · ${esc(b.time)}</p>
<table><tr><td>Provider</td><td>${esc(b.providerName)}</td></tr>
<tr><td>Service</td><td>${esc(b.category)}</td></tr>
<tr><td>Address</td><td>${esc(b.address)}</td></tr>
<tr><td>Payment method</td><td>${esc(b.paymentMethod || "Cash")}</td></tr>
${b.promo ? `<tr><td>Promo (${esc(b.promo)})</td><td>-${peso(discount)}</td></tr>` : ""}
<tr class="total"><td>Total</td><td>${peso(b.price)}</td></tr></table>
<p class="note">Prototype receipt. No real payment was processed.</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url; a.download = `TandagFix-receipt-${b.id}.html`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Add actions to booking cards ---------- */
  function decorateBookings() {
    const list = $("bookingList");
    if (!list) return;
    list.querySelectorAll(":scope > article [data-cf-actions]").forEach(bar => bar.remove());
    list.querySelectorAll(":scope > article").forEach(card => {
      const chat = card.querySelector("details[data-chat-id]");
      if (!chat) return;
      const b = bookings.find(x => x.id === Number(chat.dataset.chatId));
      if (!b) return;
      const bar = document.createElement("div");
      bar.className = "cf-actions";
      bar.setAttribute("data-cf-actions", "");
      const open = read(KEYS.reports, []).find(r => r.bookingId === b.id && r.status === "Open");
      if (open) {
        const note = document.createElement("p");
        note.className = "muted";
        note.textContent = "⚠️ Problem report under review";
        bar.appendChild(note);
      } else {
        bar.appendChild(btn("⚠️ Report a problem", "secondary", () => openReport(b)));
      }
      if (b.status === "Completed") bar.appendChild(btn("🧾 Download receipt", "secondary", () => downloadReceipt(b)));
      card.insertBefore(bar, chat);
    });
  }

  /* ---------- Promo codes on the booking form ---------- */
  const PROMOS = {
    TANDAG10: { pct: 10, label: "10% off" },
    WELCOME50: { flat: 50, label: "₱50 off" }
  };
  let appliedPromo = null;

  function promoDiscount(code, price) {
    const p = PROMOS[code];
    if (!p) return 0;
    return p.pct ? Math.round(price * p.pct) / 100 : Math.min(p.flat, price);
  }

  function buildPromo() {
    const form = $("bookingForm");
    if (!form || $("cfPromo")) return;
    const box = document.createElement("div");
    box.id = "cfPromo";
    box.className = "cf-promo";
    box.innerHTML = `<label for="cfPromoCode">Promo code (optional)</label>
      <div class="row"><input id="cfPromoCode" maxlength="20" placeholder="e.g. TANDAG10" autocomplete="off"><button type="button" class="secondary" id="cfPromoApply">Apply</button></div>
      <p class="cf-msg muted" id="cfPromoMsg" aria-live="polite"></p>`;
    const submit = form.querySelector('button[type="submit"]');
    form.insertBefore(box, submit || null);
    $("cfPromoApply").addEventListener("click", () => {
      const code = $("cfPromoCode").value.trim().toUpperCase();
      const msg = $("cfPromoMsg");
      if (!code) { appliedPromo = null; msg.textContent = ""; return; }
      if (!PROMOS[code]) { appliedPromo = null; msg.textContent = "That promo code is not valid."; return; }
      const price = (typeof currentProvider !== "undefined" && currentProvider) ? currentProvider.price : null;
      appliedPromo = code;
      msg.textContent = price
        ? `${code} applied (${PROMOS[code].label}). Starting rate ${peso(price)} → ${peso(price - promoDiscount(code, price))}.`
        : `${code} applied (${PROMOS[code].label}). It will be used when you send your request.`;
    });
    // Runs at target before the app's own submit handler; the discount is applied right after that handler creates the booking.
    form.addEventListener("submit", () => {
      const code = appliedPromo;
      appliedPromo = null;
      $("cfPromoMsg").textContent = "";
      if (!code) return;
      setTimeout(() => {
        const b = bookings[0];
        if (!b || b.promo) return;
        const discount = promoDiscount(code, b.price || 0);
        b.originalPrice = b.price;
        b.promo = code;
        b.price = Math.round(((b.price || 0) - discount) * 100) / 100;
        persist();
        renderBookings();
        toast(`Promo ${code} applied to your booking.`);
      }, 0);
    }, true);
  }

  /* ---------- Reminders and status alerts ---------- */
  function settingsNow() { return read("tandagfixSettings", {}) || {}; }

  function checkReminders() {
    const mode = settingsNow().reminders || "both";
    if (mode === "off") return;
    const sent = read(KEYS.reminded, []);
    const today = todayStr(0), tomorrow = todayStr(1);
    bookings.forEach(b => {
      if (!["Accepted", "On the Way"].includes(b.status)) return;
      if (b.date !== today && !(mode === "both" && b.date === tomorrow)) return;
      const key = `${b.id}:${b.date}`;
      if (sent.includes(key)) return;
      addNotification(`Reminder: ${b.category} with ${b.providerName} is ${b.date === today ? "today" : "tomorrow"} at ${b.time}.`);
      sent.push(key);
    });
    write(KEYS.reminded, sent.slice(-200));
  }

  function patchStatusAlerts() {
    if (typeof updateStatus !== "function") return;
    const base = updateStatus;
    updateStatus = function (id, status) {
      base(id, status);
      const b = bookings.find(x => x.id === id);
      if (b && settingsNow().alerts !== false) addNotification(`${b.providerName}: your ${b.category} booking is now "${status}".`);
    };
  }

  /* ---------- Help & support view ---------- */
  function patchNavigation() {
    const baseGo = go;
    go = function (view) {
      const help = $("helpView");
      if (view === "help") {
        document.querySelectorAll("main > section").forEach(s => s.classList.add("hidden"));
        help.classList.remove("hidden");
        document.querySelectorAll("[data-view]").forEach(b => b.classList.remove("active"));
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (help) help.classList.add("hidden");
      baseGo(view);
      if (view === "admin") renderAdminReports();
    };
  }

  function addAccountHelpCard() {
    const acct = $("accountView");
    if (!acct || $("cfHelpCard")) return;
    const card = document.createElement("div");
    card.id = "cfHelpCard";
    card.className = "panel";
    card.innerHTML = `<h3>Help & support</h3><p class="muted">Answers to common questions, and what to do in an emergency.</p>`;
    const row = document.createElement("div");
    row.className = "actions";
    row.appendChild(btn("Open help center", "secondary", () => go("help")));
    row.appendChild(btn("Replay welcome tour", "ghost", () => showTour(true)));
    card.appendChild(row);
    acct.appendChild(card);
  }

  function addAdminReportsPanel() {
    const adm = $("adminView");
    if (!adm || $("cfReportsAdmin")) return;
    const panel = document.createElement("div");
    panel.id = "cfReportsAdmin";
    panel.className = "panel";
    adm.appendChild(panel);
  }

  /* ---------- First-visit walkthrough ---------- */
  const TOUR = [
    { icon: "🔎", title: "Find trusted pros", text: "Browse local providers, compare ratings, and filter by trade or barangay." },
    { icon: "📅", title: "Book in a few taps", text: "Pick a date and time, share your address, and describe the job. Add a promo code if you have one." },
    { icon: "🔔", title: "Track and get help", text: "Follow each booking, get reminders, and use Report a problem or the Help center anytime." }
  ];

  function showTour(force = false) {
    if (!force && localStorage.getItem(KEYS.onboarded)) return;
    let d = $("cfTour");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "cfTour";
      d.className = "cf-dialog";
      d.setAttribute("aria-labelledby", "cfTourTitle");
      document.body.appendChild(d);
      d.addEventListener("close", () => localStorage.setItem(KEYS.onboarded, "1"));
    }
    let i = 0;
    const render = () => {
      const s = TOUR[i];
      d.innerHTML = `<div class="cf-body" style="text-align:center">
        <div style="font-size:40px">${s.icon}</div>
        <h2 id="cfTourTitle">${esc(s.title)}</h2>
        <p class="muted">${esc(s.text)}</p>
        <p class="muted" style="font-size:13px">Step ${i + 1} of ${TOUR.length}</p>
        <div class="actions" style="justify-content:center"></div></div>`;
      const row = d.querySelector(".actions");
      row.appendChild(btn("Skip", "ghost", () => d.close()));
      if (i > 0) row.appendChild(btn("Back", "secondary", () => { i--; render(); }));
      row.appendChild(btn(i === TOUR.length - 1 ? "Start booking" : "Next", "", () => {
        if (i === TOUR.length - 1) { d.close(); go("home"); } else { i++; render(); }
      }));
    };
    render();
    d.showModal();
  }

  /* ---------- Offline banner ---------- */
  function setupOfflineBanner() {
    const bar = document.createElement("div");
    bar.id = "cfOffline";
    bar.className = "cf-offline hidden";
    bar.setAttribute("role", "status");
    bar.textContent = "You're offline. Changes are saved on this device and will sync when you reconnect.";
    document.body.appendChild(bar);
    const update = () => bar.classList.toggle("hidden", navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
  }

  /* ---------- Boot ---------- */
  function boot() {
    patchNavigation();
    patchStatusAlerts();
    addAccountHelpCard();
    addAdminReportsPanel();
    buildPromo();
    setupOfflineBanner();

    const list = $("bookingList");
    if (list) new MutationObserver(decorateBookings).observe(list, { childList: true });
    decorateBookings();

    checkReminders();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });
    setTimeout(() => showTour(false), 700);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
