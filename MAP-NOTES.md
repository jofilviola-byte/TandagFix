# Live map and GPS: notes for deployment

- **HTTPS is required.** Phones only share GPS on secure pages. Host TandagFix on an https address (the existing Supabase setup already needs one).
- **Map library.** MapLibre GL JS 4.7.1 loads from unpkg the first time someone opens the Map tab. Map tiles come from OpenFreeMap (no API key). If either is blocked, the app still lists nearby providers.
- **Provider locations** use fixed landmark coordinates for the 18 sample profiles. Unmapped IDs are omitted. Distances use the device position when available and the city centre otherwise.
- **City centre.** `TANDAG_CENTER` in `js/tandag-geo.js` is an approximate centre. Confirm it against an official map.
- **3D buildings** come from the map tiles' building data. Coverage depends on OpenStreetMap, so some areas may show few or no 3D buildings.
- **Real-time customer tracking** (a provider watching the customer move during a booking) is not included. It needs a Supabase Realtime table and is a separate step.

## Service areas

Demo points were checked against [OpenFreeMap](https://tiles.openfreemap.org/planet) vector data (20261220_080001_pt, tile 14/13935/7777). Each point is in a mapped building footprint near a road, over 200 m from mapped water polygons. These are sample coverage areas, with no implication that a provider lives or works at the indicated property. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
