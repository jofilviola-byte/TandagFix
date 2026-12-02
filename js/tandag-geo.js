/* Tandag City geography helpers for the live map and booking location.
   TANDAG_CENTER is an approximate city centre. Check it against an official map before launch. */
(() => {
  const TANDAG_CENTER = { lat: 9.0785, lng: 126.1981 };
  const EARTH_RADIUS_M = 6371000;
  const toRad = d => d * Math.PI / 180;

  // Great-circle distance in metres between two {lat, lng} points.
  function distanceM(a, b) {
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(x));
  }

  function formatDistance(m) {
    return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
  }

  // Move a point by radiusM metres at angleRad (0 = north, clockwise).
  function offsetPoint(origin, radiusM, angleRad) {
    const dLat = (radiusM * Math.cos(angleRad)) / 111320;
    const dLng = (radiusM * Math.sin(angleRad)) / (111320 * Math.cos(toRad(origin.lat)));
    return { lat: origin.lat + dLat, lng: origin.lng + dLng };
  }

  // Providers do not store coordinates yet, so each one is placed on a ring around the centre.
  // Replace this with the provider's saved coordinates once the application collects them.
  function providerPosition(p) {
    const angle = toRad((p.id * 47) % 360);
    const radiusM = 600 + (p.id % 5) * 250;
    return offsetPoint(TANDAG_CENTER, radiusM, angle);
  }

  // A circle as a GeoJSON feature, used to draw GPS accuracy.
  function circleFeature(center, radiusM, steps = 64) {
    const coords = [];
    for (let i = 0; i <= steps; i++) {
      const pt = offsetPoint(center, radiusM, (i / steps) * 2 * Math.PI);
      coords.push([pt.lng, pt.lat]);
    }
    return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } };
  }

  window.TandagGeo = { TANDAG_CENTER, distanceM, formatDistance, providerPosition, circleFeature };
})();
