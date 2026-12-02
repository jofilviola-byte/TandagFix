/* TandagFix live map: 3D map of Tandag City, real-time device location,
   nearby providers, and booking-location pinning. */
(() => {
  const $ = id => document.getElementById(id);
  const G = window.TandagGeo;
  const MAP_JS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js";
  const MAP_CSS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css";
  const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
  const EMPTY = { type: "FeatureCollection", features: [] };
  const HIDE_ON_MAP = ["messagesView", "notificationsView", "adminView", "settingsView", "helpView"];

  const S = {
    map: null, ready: false, loading: null,
    watchId: null, tick: null, me: null, lastFix: 0, follow: true, tilted: true,
    pick: false, pinPos: null, pinMarker: null, meMarker: null, pins: []
  };

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const setStatus = (msg, isErr) => { const el = $("mapStatus"); if (el) { el.textContent = msg; el.style.color = isErr ? "#b91c1c" : ""; } };

  // ---- Load the map library only when the map is first opened ----
  function loadLibrary() {
    if (window.maplibregl) return Promise.resolve();
    if (S.loading) return S.loading;
    S.loading = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = MAP_CSS; document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = MAP_JS; js.async = true;
      js.onload = () => (window.maplibregl ? resolve() : reject(new Error("map library missing")));
      js.onerror = () => reject(new Error("map library failed to load"));
      document.head.appendChild(js);
    }).catch(err => { S.loading = null; throw err; });
    return S.loading;
  }

  async function ensureMap() {
    if (S.map) return S.map;
    await loadLibrary();
    S.map = new maplibregl.Map({
      container: "mapCanvas", style: STYLE_URL,
      center: [G.TANDAG_CENTER.lng, G.TANDAG_CENTER.lat],
      zoom: 14.5, pitch: 60, bearing: -17, antialias: true
    });
    S.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    S.map.on("load", () => {
      add3DBuildings();
      S.map.addSource("tf-accuracy", { type: "geojson", data: EMPTY });
      S.map.addLayer({ id: "tf-accuracy-fill", type: "fill", source: "tf-accuracy", paint: { "fill-color": "#2563eb", "fill-opacity": 0.15 } });
      S.ready = true;
      renderPins();
      drawMe();
    });
    S.map.on("click", e => { if (S.pick) placePin(e.lngLat.lat, e.lngLat.lng); });
    S.map.on("dragstart", () => { if (S.follow) { S.follow = false; syncButtons(); } });
    return S.map;
  }

  // Extruded 3D buildings from the map's own vector tiles (height taken from the tile data).
  function add3DBuildings() {
    const style = S.map.getStyle();
    const source = Object.keys(style.sources || {}).find(k => style.sources[k].type === "vector");
    if (!source) return;
    const firstSymbol = (style.layers || []).find(l => l.type === "symbol");
    S.map.addLayer({
      id: "tf-3d-buildings", type: "fill-extrusion", source, "source-layer": "building", minzoom: 13,
      paint: {
        "fill-extrusion-color": "#c9d3e0",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 8],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.9
      }
    }, firstSymbol ? firstSymbol.id : undefined);
  }

  // ---- Providers on the map ----
  function renderPins() {
    if (!S.map || !S.ready || typeof providers === "undefined") return;
    S.pins.forEach(m => m.remove());
    S.pins = providers.map(p => {
      const pos = G.providerPosition(p);
      const el = document.createElement("button");
      el.type = "button"; el.className = "tf-pin";
      el.setAttribute("aria-label", `${p.name}, ${p.category}`);
      el.textContent = p.emoji || "🛠️";
      el.onclick = () => selectProvider(p.id, true);
      return new maplibregl.Marker({ element: el }).setLngLat([pos.lng, pos.lat]).addTo(S.map);
    });
  }

  function originPoint() { return S.me || G.TANDAG_CENTER; }

  function renderNearby() {
    const list = $("mapNearby");
    if (!list || typeof providers === "undefined") return;
    const origin = originPoint();
    const rows = providers
      .map(p => ({ p, d: G.distanceM(origin, G.providerPosition(p)) }))
      .sort((a, b) => a.d - b.d);
    list.innerHTML = rows.map(({ p, d }) => `
      <article class="mprow" data-id="${p.id}">
        <button type="button" class="prow-main" onclick="TFMap.select(${p.id})">
          <span class="prow-av" aria-hidden="true">${esc(p.emoji || "🛠️")}</span>
          <span class="prow-info"><strong>${esc(p.name)}</strong>
            <span class="prow-meta">${esc(p.category)} · ⭐ ${esc(p.rating.toFixed(1))} · ${G.formatDistance(d)}${S.me ? "" : " from centre"}</span>
          </span>
        </button>
        <button type="button" class="prow-book" onclick="startBooking(${p.id})">Book</button>
      </article>`).join("");
    if (S.selectedId) highlightSelected();
  }

  function selectProvider(id, fly) {
    const p = providers.find(x => x.id === id);
    if (!p) return;
    S.selectedId = id;
    const pos = G.providerPosition(p);
    const d = G.distanceM(originPoint(), pos);
    const card = $("mapSelected");
    card.innerHTML = `
      <div class="cmp-head"><h3>${esc(p.name)}</h3><button class="ghost" type="button" onclick="TFMap.clearSelection()">Close</button></div>
      <p class="muted">${esc(p.category)} · ⭐ ${esc(p.rating.toFixed(1))} (${p.reviews}) · from ₱${p.price} · ${G.formatDistance(d)}${S.me ? " away" : " from city centre"}</p>
      <p class="muted" style="font-size:12px">Approximate map position. Exact location is shared only when you book.</p>
      <button type="button" onclick="startBooking(${p.id})">Book ${esc(p.name.split(" ")[0])}</button>`;
    card.classList.remove("hidden");
    if (fly && S.map && S.ready) S.map.flyTo({ center: [pos.lng, pos.lat], zoom: 16, pitch: 60, duration: 900 });
    highlightSelected();
  }

  function clearSelection() {
    S.selectedId = null;
    $("mapSelected").classList.add("hidden");
    highlightSelected();
  }

  function highlightSelected() {
    document.querySelectorAll("#mapNearby .mprow").forEach(r => r.classList.toggle("selected", Number(r.dataset.id) === S.selectedId));
  }

  // ---- Real-time device location ----
  function startTracking() {
    if (!window.isSecureContext) { setStatus("GPS needs a secure (https) connection. Open TandagFix through its secure web address.", true); return; }
    if (!navigator.geolocation) { setStatus("This device does not support GPS location.", true); return; }
    if (S.watchId !== null) return;
    setStatus("Finding your location…");
    S.watchId = navigator.geolocation.watchPosition(onFix, onGeoError, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    S.tick = setInterval(updateStatus, 3000);
  }

  function stopTracking() {
    if (S.watchId !== null) navigator.geolocation.clearWatch(S.watchId);
    S.watchId = null;
    clearInterval(S.tick); S.tick = null;
  }

  function onFix(pos) {
    const c = pos.coords;
    S.me = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0 };
    S.lastFix = Date.now();
    drawMe();
    renderNearby();
    updateStatus();
    if (S.follow && S.map && S.ready) S.map.easeTo({ center: [S.me.lng, S.me.lat], duration: 700 });
  }

  function onGeoError(err) {
    if (S.me) return; // keep showing the last known position while the signal recovers
    const msg = err.code === 1
      ? "Location permission was denied. Allow location for this site in your browser settings, or choose a spot on the map instead."
      : err.code === 2
        ? "Your location is unavailable right now. Check that GPS or location services are on."
        : "Finding your location is taking too long. Move somewhere with a clear view of the sky and try again.";
    setStatus(msg, true);
  }

  function updateStatus() {
    if (!S.me) return;
    const age = Math.round((Date.now() - S.lastFix) / 1000);
    setStatus(age > 15
      ? `Signal lost. Last update ${age} s ago.`
      : `Live location · accuracy about ±${Math.round(S.me.acc)} m · ${age < 2 ? "updated just now" : `updated ${age} s ago`}`);
  }

  function drawMe() {
    if (!S.me || !S.map || !S.ready) return;
    S.map.getSource("tf-accuracy").setData({ type: "FeatureCollection", features: [G.circleFeature(S.me, Math.max(S.me.acc, 5))] });
    if (!S.meMarker) {
      const el = document.createElement("div");
      el.className = "tf-me"; el.setAttribute("aria-label", "Your location");
      S.meMarker = new maplibregl.Marker({ element: el }).setLngLat([S.me.lng, S.me.lat]).addTo(S.map);
    } else {
      S.meMarker.setLngLat([S.me.lng, S.me.lat]);
    }
  }

  // ---- Choosing a job location on the map ----
  function placePin(lat, lng) {
    S.pinPos = { lat, lng };
    if (!S.pinMarker) {
      const el = document.createElement("div");
      el.className = "tf-pin-job"; el.setAttribute("aria-label", "Job location");
      S.pinMarker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([lng, lat]).addTo(S.map);
      S.pinMarker.on("dragend", () => { const ll = S.pinMarker.getLngLat(); S.pinPos = { lat: ll.lat, lng: ll.lng }; updateConfirm(); });
    } else {
      S.pinMarker.setLngLat([lng, lat]);
    }
    updateConfirm();
  }

  function updateConfirm() {
    const btn = $("mapPickConfirm");
    if (btn) btn.disabled = !S.pinPos;
    setStatus(S.pinPos
      ? `Job location set at ${S.pinPos.lat.toFixed(5)}, ${S.pinPos.lng.toFixed(5)}. Drag the pin to adjust, then confirm.`
      : "Tap the map where the job is.");
  }

  function showPickBanner(show) {
    const banner = $("mapPickBanner");
    if (banner) banner.classList.toggle("hidden", !show);
    $("mapSelected").classList.add("hidden");
    if (show) updateConfirm();
  }

  function openPick() {
    S.pick = true; S.pinPos = null;
    if (S.pinMarker) { S.pinMarker.remove(); S.pinMarker = null; }
    if (typeof window.go === "function") window.go("map");
    else enter();
  }

  function exitPick() {
    S.pick = false; S.pinPos = null;
    if (S.pinMarker) { S.pinMarker.remove(); S.pinMarker = null; }
    showPickBanner(false);
  }

  function confirmPick() {
    if (!S.pinPos) return;
    const { lat, lng } = S.pinPos;
    localStorage.setItem("tandagfixBookingGPS", JSON.stringify({ latitude: lat, longitude: lng, accuracy: null, source: "map-pin" }));
    const addr = $("address");
    if (addr) {
      const base = addr.value.replace(/\s*[—-]?\s*GPS\s+-?\d+\.\d+,\s*-?\d+\.\d+.*$/i, "").trim();
      addr.value = (base ? base + " — " : "") + `GPS ${lat.toFixed(6)}, ${lng.toFixed(6)} (pinned on map)`;
    }
    const label = $("gpsStatus");
    if (label) label.textContent = `Job location pinned on the map: ${lat.toFixed(5)}, ${lng.toFixed(5)}.`;
    exitPick();
    if (typeof window.go === "function") window.go("bookingForm");
  }

  // ---- View lifecycle (wraps go() so the map starts and stops with its view) ----
  async function enter() {
    HIDE_ON_MAP.forEach(id => $(id)?.classList.add("hidden"));
    renderNearby();
    setStatus("Loading map…");
    try {
      await ensureMap();
    } catch (err) {
      setStatus("The map could not load. Check your internet connection. Nearby providers are still listed below.", true);
      return;
    }
    S.map.resize();
    showPickBanner(S.pick);
    startTracking();
    if (!S.pick && !S.me) setStatus("Waiting for your location. Allow location access when your browser asks.");
  }

  function leave() {
    stopTracking();
    exitPick();
  }

  function syncButtons() {
    const f = $("mapFollow");
    if (f) { f.setAttribute("aria-pressed", String(S.follow)); f.textContent = S.follow ? "Following" : "Follow me"; }
    const t = $("mapTilt");
    if (t) t.textContent = S.tilted ? "Flat view" : "3D view";
  }

  function locate() {
    if (S.me && S.map && S.ready) {
      S.follow = true; syncButtons();
      S.map.easeTo({ center: [S.me.lng, S.me.lat], zoom: 16, duration: 700 });
    } else {
      startTracking();
    }
  }

  function bindControls() {
    $("mapLocate")?.addEventListener("click", locate);
    $("mapFollow")?.addEventListener("click", () => { S.follow = !S.follow; syncButtons(); if (S.follow) locate(); });
    $("mapTilt")?.addEventListener("click", () => {
      S.tilted = !S.tilted;
      if (S.map && S.ready) S.map.easeTo({ pitch: S.tilted ? 60 : 0, duration: 500 });
      syncButtons();
    });
    $("mapPickCancel")?.addEventListener("click", () => { exitPick(); if (typeof window.go === "function") window.go("bookingForm"); });
    $("mapPickConfirm")?.addEventListener("click", confirmPick);
    $("mapPickBtn")?.addEventListener("click", openPick);
  }

  window.TFMap = { select: selectProvider, clearSelection, openPick, enter, leave, locate };

  const baseGo = window.go;
  window.go = function (view) {
    const result = baseGo.apply(this, arguments);
    if (view === "map") enter(); else leave();
    return result;
  };

  bindControls();
  syncButtons();
})();
