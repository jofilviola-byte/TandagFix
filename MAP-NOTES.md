# Live map and GPS: notes for deployment

- **HTTPS is required.** Phones only share GPS on secure pages. Host TandagFix on an https address (the existing Supabase setup already needs one).
- **Map library.** MapLibre GL JS 4.7.1 loads from unpkg the first time someone opens the Map tab. Map tiles come from OpenFreeMap (no API key). If either is blocked, the app still lists nearby providers.
- **Provider locations are approximate.** Providers do not store coordinates yet, so `js/tandag-geo.js` places them on a ring around the city centre. To fix this, collect each provider's location during the application and use it in `providerPosition()`.
- **City centre.** `TANDAG_CENTER` in `js/tandag-geo.js` is an approximate centre. Confirm it against an official map.
- **3D buildings** come from the map tiles' building data. Coverage depends on OpenStreetMap, so some areas may show few or no 3D buildings.
- **Real-time customer tracking** (a provider watching the customer move during a booking) is not included. It needs a Supabase Realtime table and is a separate step.
