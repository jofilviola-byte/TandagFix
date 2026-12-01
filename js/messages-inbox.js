/* TandagFix Messages tab: conversation list (All / Unread / Archived, search) and a thread
   for each booking. The thread uses the same per-booking chat as the booking cards (messages.js). */
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const READ_KEY = "tfReadAt", ARCHIVE_KEY = "tfArchived";
  const LIST_MS = 10000, THREAD_MS = 5000;
  const ICON = { "Electrician": "⚡", "Carpenter": "🪚", "Plumber": "🔧", "Painter": "🖌️", "Cleaner": "🧹", "Appliance Technician": "🛠️" };
  const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const state = { filter: "all", query: "", active: null };
  let listTimer = null, threadTimer = null;

  const staff = () => ["provider", "admin"].includes(window.tandagfixRole);
  const me = () => window.TFMessages.currentUser();

  // Newest message per booking, keyed by local booking id.
  async function latestMessages() {
    const c = window.tandagfixClient, user = await me(), out = {};
    if (!c || !user) {
      Object.entries(store("tfChats", {})).forEach(([id, list]) => {
        const m = list[list.length - 1]; if (m) out[id] = { mine: true, text: m.deleted ? "" : m.text, deleted: !!m.deleted, at: 0 };
      });
      return out;
    }
    const { data: rows } = await c.from("bookings").select("id, local_id");
    if (!rows?.length) return out;
    const localOf = {}; rows.forEach(r => { localOf[r.id] = r.local_id; });
    const { data: msgs } = await c.from("messages").select("booking_id, sender_id, body, created_at, deleted_at")
      .in("booking_id", Object.keys(localOf)).order("created_at", { ascending: false }).limit(500);
    (msgs || []).forEach(m => {
      const local = localOf[m.booking_id];
      if (local != null && !out[local]) out[local] = { mine: m.sender_id === user.id, text: m.deleted_at ? "" : m.body, deleted: !!m.deleted_at, at: Date.parse(m.created_at) };
    });
    return out;
  }

  function summarize(b, latest, reads, archived) {
    const m = latest[b.id];
    return {
      id: b.id,
      name: staff() ? (b.chatName || "Customer") : (b.providerName || "Provider"),
      category: b.category || "",
      avatar: ICON[b.category] || "👤",
      preview: !m ? "No messages yet" : m.deleted ? "Message deleted" : (m.mine ? "You: " : "") + m.text,
      at: m?.at || Date.parse(b.date) || 0,
      unread: !!m && !m.mine && m.at > (reads[b.id] || 0),
      archived: !!archived[b.id],
    };
  }

  function when(ts) {
    if (!ts) return "";
    const d = new Date(ts), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if ((now - d) / 864e5 < 7) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  const rowMarkup = c => `<button type="button" class="inbox-row${c.unread ? " unread" : ""}${c.id === state.active ? " active" : ""}" data-id="${c.id}">
    <span class="inbox-avatar" aria-hidden="true">${c.avatar}</span>
    <span class="inbox-main"><b>${esc(c.name)}</b><small>${esc(c.preview)}</small></span>
    <span class="inbox-meta"><small>${esc(when(c.at))}</small>${c.unread ? '<span class="inbox-badge">1</span>' : ""}</span>
  </button>`;

  const emptyText = () => ({
    all: "No conversations yet. Book a provider to start chatting.",
    unread: "No unread messages.",
    archived: "No archived conversations.",
  })[state.filter];

  async function renderList() {
    const latest = await latestMessages(), user = await me();
    const reads = store(READ_KEY, {}), archived = store(ARCHIVE_KEY, {});
    const all = bookings
      .filter(b => staff() || !user || !b.customerId || b.customerId === user.id)
      .map(b => summarize(b, latest, reads, archived));

    const unreadCount = all.filter(c => c.unread && !c.archived).length;
    const archivedCount = all.filter(c => c.archived).length;
    document.querySelector('[data-filter="unread"]').textContent = unreadCount ? `Unread (${unreadCount})` : "Unread";
    document.querySelector('[data-filter="archived"]').textContent = archivedCount ? `Archived (${archivedCount})` : "Archived";

    const q = state.query.trim().toLowerCase();
    const shown = all
      .filter(c => (state.filter === "archived" ? c.archived : !c.archived))
      .filter(c => state.filter !== "unread" || c.unread)
      .filter(c => !q || `${c.name} ${c.category} ${c.preview}`.toLowerCase().includes(q))
      .sort((a, b) => b.at - a.at);
    $("inboxRows").innerHTML = shown.length ? shown.map(rowMarkup).join("") : `<p class="muted inbox-empty">${emptyText()}</p>`;
  }

  function markRead(id) { const r = store(READ_KEY, {}); r[id] = Date.now(); save(READ_KEY, r); }

  async function openThread(id) {
    const b = bookings.find(x => x.id === id);
    if (!b) return;
    state.active = id;
    const archived = !!store(ARCHIVE_KEY, {})[id];
    const name = staff() ? (b.chatName || "Customer") : (b.providerName || "Provider");
    $("messagesView").classList.add("thread-open");
    $("threadPane").innerHTML = `
      <div class="thread-head">
        <button class="ghost thread-back" type="button" onclick="TFInbox.back()" aria-label="Back to conversations">←</button>
        <div class="thread-title"><b>${esc(name)}</b><small>${esc(b.category || "")} · ${esc(b.status || "")}</small></div>
        <button class="secondary" type="button" onclick="TFInbox.archive(${id})">${archived ? "Unarchive" : "Archive"}</button>
      </div>
      <div class="thread" data-thread-id="${id}">${window.TFMessages.chatInner(id)}</div>`;
    markRead(id);
    await window.TFMessages.refresh(id);
    clearInterval(threadTimer);
    threadTimer = setInterval(async () => {
      if (state.active !== id || !$("threadPane").querySelector(`[data-thread-id="${id}"]`)) return clearInterval(threadTimer);
      await window.TFMessages.refresh(id);
      markRead(id);
    }, THREAD_MS);
    renderList();
  }

  function archive(id) {
    const a = store(ARCHIVE_KEY, {});
    if (a[id]) delete a[id]; else a[id] = true;
    save(ARCHIVE_KEY, a);
    renderList();
    if (state.active === id) openThread(id);
  }

  function back() {
    state.active = null;
    clearInterval(threadTimer);
    $("messagesView").classList.remove("thread-open");
    $("threadPane").innerHTML = '<p class="muted">Select a conversation to start chatting.</p>';
    renderList();
  }

  window.TFInbox = { openThread, archive, back };

  $("inboxRows").addEventListener("click", e => {
    const row = e.target.closest(".inbox-row");
    if (row) openThread(Number(row.dataset.id));
  });
  document.querySelector(".inbox-seg").addEventListener("click", e => {
    const btn = e.target.closest("button[data-filter]"); if (!btn) return;
    state.filter = btn.dataset.filter;
    document.querySelectorAll(".inbox-seg button").forEach(b => b.classList.toggle("active", b === btn));
    renderList();
  });
  $("inboxSearch").addEventListener("input", e => { state.query = e.target.value; renderList(); });
  document.addEventListener("tf:message-sent", e => { markRead(e.detail.id); renderList(); });

  function openInbox() {
    renderList();
    if (state.active != null) openThread(state.active);
    clearInterval(listTimer);
    listTimer = setInterval(renderList, LIST_MS);
  }
  function closeInbox() { clearInterval(listTimer); clearInterval(threadTimer); }

  // Run inbox setup whenever the app switches views.
  const baseGo = window.go;
  window.go = function (view) {
    const result = baseGo.apply(this, arguments);
    if (!$("messagesView").classList.contains("hidden")) openInbox(); else closeInbox();
    return result;
  };
})();
