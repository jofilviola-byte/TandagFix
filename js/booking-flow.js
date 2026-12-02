/* TandagFix booking request: validate, review the price, then confirm and send.
   This file owns the booking form's submit. Earlier submit handlers are blocked so each
   request is saved once, locally and on the server (when signed in to Supabase). */
(() => {
  const $ = id => document.getElementById(id);
  const form = $("bookingForm");
  const review = $("bookingReview");
  if (!form || !review) return;

  const FEE_RATE = 0.10;          // platform fee, taken from the amount after any promo
  const MIN_DESCRIPTION = 10;     // characters
  const money = n => `₱${Number(n).toFixed(2)}`;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const provider = () => (typeof currentProvider !== "undefined" && currentProvider) ? currentProvider : null;

  let pending = null;   // booking waiting for the customer's confirmation
  let sending = false;

  function showFormError(msg) {
    let box = $("bookingFormError");
    if (!box) {
      box = document.createElement("p");
      box.id = "bookingFormError"; box.className = "form-error"; box.setAttribute("role", "alert");
      form.insertBefore(box, form.querySelector('button[type="submit"]'));
    }
    box.textContent = msg;
    box.classList.toggle("hidden", !msg);
    if (msg) box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Promo: valid codes change the price; an unknown code blocks the request.
  function quote(p) {
    const base = Number(p.price);
    const code = ($("cfPromoCode")?.value || "").trim().toUpperCase();
    let discount = 0, promo = null;
    if (code) {
      if (!window.TFPromos?.PROMOS?.[code]) return { error: "That promo code is not valid. Remove it or try another code." };
      promo = code;
      discount = window.TFPromos.promoDiscount(code, base);
    }
    const total = Math.round((base - discount) * 100) / 100;
    const fee = Math.round(total * FEE_RATE * 100) / 100;
    return { base, discount, promo, total, fee, earnings: Math.round((total - fee) * 100) / 100 };
  }

  // The chosen time slot without any "— already booked" note added to its label.
  function slotTime() {
    const opt = $("bookingTime").selectedOptions[0];
    return opt ? (opt.dataset.l || opt.textContent.replace(/\s+—.*$/, "").trim()) : "";
  }

  // Checks that need more than the browser's required-field check.
  function precheck(p) {
    if (!p) return "Choose a provider first.";
    if (!window.tandagfixIsAuthenticated) return "Sign in before sending a booking request.";
    const date = $("bookingDate").value, time = slotTime();
    if (!date || date < localToday()) return "Choose today or a later date.";
    if ($("jobDescription").value.trim().length < MIN_DESCRIPTION) return `Describe the job in at least ${MIN_DESCRIPTION} characters.`;
    const taken = bookings.some(b => b.providerId === p.id && b.date === date && b.time === time && !["Cancelled", "Declined"].includes(b.status));
    if (taken) return "That time was just booked. Please choose another time.";
    return "";
  }

  function buildBooking(p, q) {
    const gps = JSON.parse(localStorage.getItem("tandagfixBookingGPS") || "null");
    return {
      id: Date.now(), providerId: p.id, providerName: p.name, category: p.category,
      price: q.total, originalPrice: q.base, discount: q.discount, promo: q.promo,
      platformFee: q.fee, providerEarnings: q.earnings,
      paymentMethod: $("paymentMethod").value, paymentStatus: "Unpaid",
      date: $("bookingDate").value, time: slotTime(),
      address: $("address").value.trim(), description: $("jobDescription").value.trim(),
      urgent: !!$("urgent")?.checked, photos: window.TFBookingPhotos?.get() || [],
      gps: gps && gps.latitude != null ? gps : null,
      status: "Requested", rating: null, createdAt: new Date().toISOString(),
      chatName: account?.name || "Customer", customerId: account?.userId || null
    };
  }

  function showReview(b, q) {
    const gpsNote = b.gps ? ` <small>(location pinned ${Number(b.gps.latitude).toFixed(5)}, ${Number(b.gps.longitude).toFixed(5)})</small>` : "";
    const promoLine = q.promo ? `<div class="review-row"><span>Promo ${esc(q.promo)}</span><span>−${money(q.discount)}</span></div>` : "";
    review.innerHTML = `
      <h3>Review your booking</h3>
      <div class="review-list">
        <div class="review-row"><span>Provider</span><span>${esc(b.providerName)} · ${esc(b.category)}</span></div>
        <div class="review-row"><span>Date & time</span><span>${esc(b.date)} · ${esc(b.time)}</span></div>
        <div class="review-row"><span>Address</span><span>${esc(b.address)}${gpsNote}</span></div>
        <div class="review-row"><span>Job</span><span>${esc(b.description)}</span></div>
        <div class="review-row"><span>Photos</span><span>${b.photos.length ? b.photos.length + " attached" : "None"}</span></div>
        <div class="review-row"><span>Urgent</span><span>${b.urgent ? "Yes" : "No"}</span></div>
        <div class="review-row"><span>Payment</span><span>${esc(b.paymentMethod)} <small>(demo: no money is charged)</small></span></div>
      </div>
      <div class="review-list">
        <div class="review-row"><span>Starting rate</span><span>${money(q.base)}</span></div>
        ${promoLine}
      </div>
      <div class="review-total"><strong>Total</strong><strong>${money(q.total)}</strong></div>
      <p class="muted" style="font-size:13px">Final price should be agreed with the provider before work begins.</p>
      <div class="review-actions">
        <button class="secondary" type="button" id="reviewEdit">Edit details</button>
        <button type="button" id="reviewConfirm">Confirm &amp; send request</button>
      </div>
      <p class="muted" id="reviewMsg" aria-live="polite"></p>`;
    form.classList.add("hidden");
    review.classList.remove("hidden");
    $("reviewEdit").onclick = () => hideReview();
    $("reviewConfirm").onclick = confirmSend;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function hideReview() {
    pending = null;
    review.classList.add("hidden");
    review.innerHTML = "";
    form.classList.remove("hidden");
  }

  function serverRow(b, userId) {
    return {
      customer_id: userId, customer_name: b.chatName, local_id: b.id,
      provider_sample_id: String(b.providerId), provider_name: b.providerName, service_category: b.category,
      service_price: b.price, platform_fee: b.platformFee, status: b.status,
      service_date: b.date, service_time: b.time, service_address: b.address, job_description: b.description,
      payment_method: b.paymentMethod, payment_status: b.paymentStatus, urgent: b.urgent,
      gps_latitude: b.gps ? b.gps.latitude : null, gps_longitude: b.gps ? b.gps.longitude : null
    };
  }

  async function confirmSend() {
    if (sending || !pending) return;
    sending = true;
    const btn = $("reviewConfirm"), msg = $("reviewMsg");
    btn.disabled = true; $("reviewEdit").disabled = true;
    msg.textContent = "Sending your request…";

    const b = pending;
    // Save on this device first, so the request is never lost.
    bookings.unshift(b);
    persist();
    addNotification(`Booking request sent to ${b.providerName} for ${b.date}.`);
    if (b.urgent) addNotification(`🚨 Urgent request sent to ${b.providerName}.`);

    // Then save to the shared database when the customer is signed in.
    let syncNote = "";
    const client = window.tandagfixClient;
    if (client) {
      try {
        const { data: { session } } = await client.auth.getSession();
        if (session?.user) {
          const { error } = await client.from("bookings").upsert(serverRow(b, session.user.id), { onConflict: "local_id" });
          syncNote = error ? " (saved on this device; server sync failed, so try again later)" : "";
          if (error) console.warn("Booking sync failed:", error.message);
        }
      } catch (e) {
        syncNote = " (saved on this device; server sync failed, so try again later)";
        console.warn("Booking sync skipped:", e);
      }
    }

    window.TFBookingPhotos?.clear();
    pending = null; sending = false;
    form.reset();
    hideReview();
    showFormError("");
    toast(`Booking request sent to ${b.providerName}.${syncNote}`);
    go("bookings");
  }

  // Submit: validate and show the review. Nothing is saved until the customer confirms.
  form.addEventListener("submit", e => {
    e.preventDefault();
    e.stopImmediatePropagation();   // stops older submit handlers, so the booking is not saved twice
    if (sending) return;
    showFormError("");
    if (!form.reportValidity()) return;
    const p = provider();
    const problem = precheck(p);
    if (problem) { showFormError(problem); return; }
    const q = quote(p);
    if (q.error) { showFormError(q.error); return; }
    pending = buildBooking(p, q);
    showReview(pending, q);
  }, true);

  // Leaving the form, or opening it for another provider, clears any unconfirmed review.
  const baseGo = window.go;
  window.go = function (view) {
    if (view !== "bookingForm" && pending && !sending) hideReview();
    if (view === "bookingForm" && !sending) hideReview();
    return baseGo.apply(this, arguments);
  };
})();
