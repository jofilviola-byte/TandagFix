# Live map and GPS: notes for deployment

- **HTTPS is required.** Phones only share GPS on secure pages. Host TandagFix on an https address (the existing Supabase setup already needs one).
- **Map library.** MapLibre GL JS 4.7.1 loads from unpkg the first time someone opens the Map tab. Map tiles come from OpenFreeMap (no API key). If either is blocked, the app still lists nearby providers.
- **Provider locations** use fixed landmark coordinates for the 18 sample profiles. Unmapped IDs are omitted. Distances use the device position when available and the city centre otherwise.
- **City centre.** `TANDAG_CENTER` in `js/tandag-geo.js` is an approximate centre. Confirm it against an official map.
- **3D buildings** come from the map tiles' building data. Coverage depends on OpenStreetMap, so some areas may show few or no 3D buildings.
- **Real-time customer tracking** (a provider watching the customer move during a booking) is not included. It needs a Supabase Realtime table and is a separate step.

## Service area references by sample provider ID

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), via Mapcarta. Landmarks indicate areas only. They have no affiliation with these fictional providers.

1. [Gaisano Capital](https://mapcarta.com/W1027242486)
2. [Telaje Barangay Council](https://mapcarta.com/N12272472418)
3. [Tandag City Plaza](https://mapcarta.com/W400109909)
4. [Land Transport Terminal](https://mapcarta.com/W400716084)
5. [Peguit Pediatric Clinic](https://mapcarta.com/N4062977932)
6. [Prince Town](https://mapcarta.com/W401140738)
7. [Bag-ong Lungsod](https://mapcarta.com/N9470376428)
8. [Adela Serra Ty Memorial Medical Center](https://mapcarta.com/W455050285)
9. [Jeanneth Marketing](https://mapcarta.com/N4551570058)
10. [San Nicolas Street](https://mapcarta.com/W453434543)
11. [Novo Merchandise](https://mapcarta.com/W404186920)
12. [Donells Haven](https://mapcarta.com/N3417199285)
13. [GSIS](https://mapcarta.com/N6460970885)
14. [First Consolidated Bank](https://mapcarta.com/W453682384)
15. [Percy Gasul Center](https://mapcarta.com/N4464522617)
16. [SLSC Hardware](https://mapcarta.com/N4542574938)
17. [Tandag Diagnostic Center](https://mapcarta.com/N4464540502)
18. [City Health Center](https://mapcarta.com/N4024970091)
