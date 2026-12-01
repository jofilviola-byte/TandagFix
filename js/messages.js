/* TandagFix booking chat. One conversation per booking, stored in the `messages` table
   (SETUP-SUPABASE-V5.sql, V6, V7). Used by booking cards, provider request cards and the Messages tab.
   Your own messages can be edited or deleted; deleted messages stay in the thread as "Message deleted". */
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const client = () => window.tandagfixClient || null;
  const MAX_LEN = 1000, POLL_MS = 5000, DEMO_KEY = "tfChats";
  const uuids = {}, timers = {};
  let editing = null; // { localId, id } while one of your messages is open for editing
  const notify = msg => (window.toast || alert)(msg);
  const demoRead = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch (e) { return {}; } };
  const demoWrite = v => localStorage.setItem(DEMO_KEY, JSON.stringify(v));
  const dispatchSent = localId => document.dispatchEvent(new CustomEvent("tf:message-sent", { detail: { id: localId } }));

  async function currentUser() {
    const c = client(); if (!c) return null;
    const { data } = await c.auth.getSession();
    return data?.session?.user || null;
  }

  // Map the local booking id to the server row (synced by features.js).
  async function bookingUuid(localId) {
    if (uuids[localId]) return uuids[localId];
    const { data } = await client().from("bookings").select("id").eq("local_id", localId).maybeSingle();
    if (data?.id) uuids[localId] = data.id;
    return data?.id || null;
  }

  async function load(localId) {
    const user = await currentUser();
    if (!client() || !user) {
      // Offline demo: messages are kept in this browser, identified by position.
      return (demoRead()[localId] || []).map((m, i) => ({
        id: "d" + i, mine: true, text: m.deleted ? "" : m.text, deleted: !!m.deleted, edited: !!m.edited, at: "",
      }));
    }
    const u = await bookingUuid(localId);
    if (!u) return [];
    const { data, error } = await client().from("messages")
      .select("id, sender_id, body, created_at, edited_at, deleted_at")
      .eq("booking_id", u).order("created_at", { ascending: true }).limit(200);
    if (error) throw error;
    return (data || []).map(m => ({
      id: m.id, mine: m.sender_id === user.id,
      text: m.deleted_at ? "" : m.body, deleted: !!m.deleted_at, edited: !!m.edited_at,
      at: new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    }));
  }

  // Every place showing this booking's chat: booking card, provider card, Messages thread.
  const boxesFor = id => document.querySelectorAll(`[data-chat-id="${id}"] .chat-box, [data-thread-id="${id}"] .chat-box`);
  const editorFor = id => document.querySelector(`[data-chat-id="${id}"] .msg-edit, [data-thread-id="${id}"] .msg-edit`);

  function messageHtml(localId, m) {
    const side = m.mine ? "mine" : "theirs";
    if (editing && editing.localId === localId && editing.id === m.id) {
      return `<div class="chat-msg mine editing" data-msg="${esc(m.id)}"><input class="msg-edit" maxlength="${MAX_LEN}" value="${esc(m.text)}" aria-label="Edit message"><span class="msg-actions"><button type="button" class="msg-act" data-act="save">Save</button><button type="button" class="msg-act" data-act="cancel">Cancel</button></span></div>`;
    }
    if (m.deleted) return `<div class="chat-msg ${side}"><span class="pill deleted">🚫 Message deleted</span></div>`;
    const actions = m.mine
      ? `<span class="msg-actions"><button type="button" class="msg-act" data-act="edit">Edit</button><button type="button" class="msg-act" data-act="delete">Delete</button></span>`
      : "";
    const meta = [m.at, m.edited ? "edited" : ""].filter(Boolean).join(" · ");
    return `<div class="chat-msg ${side}" data-msg="${esc(m.id)}"><span class="pill">${esc(m.text)}</span>${meta ? `<small class="muted">${esc(meta)}</small>` : ""}${actions}</div>`;
  }

  function render(localId, list) {
    const html = list.length
      ? list.map(m => messageHtml(localId, m)).join("")
      : '<p class="muted">No messages yet. Say hello.</p>';
    boxesFor(localId).forEach(box => {
      const nearBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
      box.innerHTML = html;
      if (nearBottom || list.length <= 3) box.scrollTop = box.scrollHeight;
    });
  }

  // Skip redrawing a chat while one of its messages is being edited, so typing isn't lost.
  async function refresh(localId, force = false) {
    if (editing && editing.localId === localId && !force) return;
    try { render(localId, await load(localId)); }
    catch (e) { boxesFor(localId).forEach(b => { b.textContent = "Could not load messages: " + e.message; }); }
  }

  // Chat <details> opened or closed: poll only while it is open and on the page.
  async function toggle(localId, el) {
    const key = "d" + localId;
    clearInterval(timers[key]);
    if (!el?.open) return;
    await refresh(localId);
    timers[key] = setInterval(() => {
      if (!el.isConnected || !el.open) return clearInterval(timers[key]);
      refresh(localId);
    }, POLL_MS);
  }

  // Edit or delete one of your messages. Returns true when saved.
  async function changeMessage(localId, id, kind, body) {
    const user = await currentUser();
    if (!client() || !user) {
      const all = demoRead(), list = all[localId] || [], m = list[Number(String(id).slice(1))];
      if (!m) return false;
      if (kind === "delete") { m.deleted = true; m.text = ""; } else { m.text = body; m.edited = true; }
      demoWrite(all);
      return true;
    }
    const patch = kind === "delete"
      ? { body: "", deleted_at: new Date().toISOString() }
      : { body, edited_at: new Date().toISOString() };
    const { data, error } = await client().from("messages").update(patch).eq("id", id).eq("sender_id", user.id).select("id");
    if (error) { notify("Could not change message: " + error.message); return false; }
    if (!data?.length) { notify("That message can no longer be changed."); return false; }
    return true;
  }

  async function commitEdit(localId) {
    if (!editing || editing.localId !== localId) return;
    const text = (editorFor(localId)?.value || "").trim();
    if (!text) return notify("A message can't be empty. Use Delete to remove it.");
    if (text.length > MAX_LEN) return notify(`Messages can be up to ${MAX_LEN} characters.`);
    if (!(await changeMessage(localId, editing.id, "edit", text))) return; // keep the editor open to retry
    editing = null;
    await refresh(localId, true);
    dispatchSent(localId);
  }

  async function send(localId, anchor) {
    const container = anchor?.closest?.("[data-chat-id],[data-thread-id]");
    const input = container?.querySelector(".chat-row input"); if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    if (text.length > MAX_LEN) return notify(`Messages can be up to ${MAX_LEN} characters.`);
    input.value = "";
    const user = await currentUser();
    if (!client() || !user) {
      const all = demoRead(); (all[localId] = all[localId] || []).push({ text }); demoWrite(all);
    } else {
      const u = await bookingUuid(localId);
      if (!u) { input.value = text; return notify("This booking is still syncing. Try again in a moment."); }
      const { error } = await client().from("messages").insert({ booking_id: u, sender_id: user.id, body: text });
      if (error) { input.value = text; return notify("Message not sent: " + error.message); }
    }
    await refresh(localId);
    dispatchSent(localId);
  }

  const chatInner = id => `<div class="chat-box"><p class="muted">Loading…</p></div><div class="chat-row"><input placeholder="Type a message" maxlength="${MAX_LEN}"><button class="secondary" type="button" onclick="TFMessages.send(${id}, this)">Send</button></div>`;
  const chatMarkup = (id, label) => `<details data-chat-id="${id}" class="chat-details" ontoggle="TFMessages.toggle(${id}, this)"><summary>💬 ${esc(label)}</summary>${chatInner(id)}</details>`;

  // Keep open chats open, and keep drafts, when a sync re-renders the lists.
  const keepChatsOpen = fn => function (...args) {
    const openIds = [...document.querySelectorAll("details[data-chat-id][open]")].map(d => d.dataset.chatId);
    const drafts = [...document.querySelectorAll("[data-chat-id] .chat-row input")]
      .map(i => ({ id: i.closest("[data-chat-id]").dataset.chatId, value: i.value })).filter(d => d.value);
    const result = fn.apply(this, args);
    openIds.forEach(id => { const d = document.querySelector(`details[data-chat-id="${id}"]`); if (d) d.open = true; });
    drafts.forEach(({ id, value }) => { const i = document.querySelector(`[data-chat-id="${id}"] .chat-row input`); if (i) i.value = value; });
    return result;
  };

  // Customer booking cards call TF.chat / TF.send.
  window.TF.chat = (id, el) => toggle(id, el);
  window.TF.send = (id, anchor) => send(id, anchor);

  // Provider request cards get a chat under each request.
  const baseProviderRender = window.renderProviderRequests;
  window.renderProviderRequests = keepChatsOpen(function () {
    baseProviderRender();
    document.querySelectorAll("#providerRequests article[data-bid]").forEach(card => {
      if (card.querySelector(".chat-details")) return;
      card.insertAdjacentHTML("beforeend", chatMarkup(card.dataset.bid, "Chat with customer"));
    });
  });
  const baseBookingsRender = window.renderBookings;
  window.renderBookings = keepChatsOpen(baseBookingsRender);

  // Edit / delete / save / cancel buttons.
  document.addEventListener("click", async e => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const holder = btn.closest("[data-chat-id],[data-thread-id]"); if (!holder) return;
    const localId = Number(holder.dataset.chatId ?? holder.dataset.threadId);
    const msgEl = btn.closest("[data-msg]");
    switch (btn.dataset.act) {
      case "edit":
        editing = { localId, id: msgEl.dataset.msg };
        await refresh(localId, true);
        editorFor(localId)?.focus();
        break;
      case "cancel":
        editing = null;
        await refresh(localId, true);
        break;
      case "save":
        await commitEdit(localId);
        break;
      case "delete":
        if (!confirm("Delete this message? Both of you will see that it was deleted.")) break;
        if (await changeMessage(localId, msgEl.dataset.msg, "delete")) {
          if (editing?.id === msgEl.dataset.msg) editing = null;
          await refresh(localId, true);
          dispatchSent(localId);
        }
        break;
    }
  });

  // Keyboard: Enter sends a new message, or saves an edit. Escape cancels an edit.
  document.addEventListener("keydown", e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    const holder = t.closest("[data-chat-id],[data-thread-id]"); if (!holder) return;
    const localId = Number(holder.dataset.chatId ?? holder.dataset.threadId);
    if (t.classList.contains("msg-edit")) {
      if (e.key === "Enter") { e.preventDefault(); commitEdit(localId); }
      else if (e.key === "Escape") { editing = null; refresh(localId, true); }
      return;
    }
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    send(localId, t);
  });

  window.TFMessages = { toggle, send, refresh, chatInner, currentUser, bookingUuid };
})();
