# TandagFix — Home Service Marketplace Prototype

## Project structure

- `app.html` — main app page and interface structure (the landing page is `index.html`)
- `css/styles.css` — colors, layout, responsive design, and light/dark themes
- `js/app.js` — provider data, search/filtering, booking flow, status tracking, ratings, and demo account logic
- `assets/images/tandagfix-logo.jpeg` — TandagFix logo

## How to run

1. Extract the `TandagFix-Project.zip` archive.
2. Keep the folder structure unchanged.
3. Open `index.html` (the landing page) in a modern web browser.
4. For local development, open the folder in Visual Studio Code. You may use the Live Server extension, but it is not required for this simple prototype.

## Editing provider names

Open `js/app.js` and find `const providers`. Update each provider's `name` value. Keep the surrounding quotes and commas.

## Notes

This is a front-end demonstration prototype. Provider profiles and prices are sample data. Account details and bookings are stored in the browser's local storage; they are not synced to a server. No real payments, authentication, or provider verification are implemented.

## v5 UI refresh
Modern fluid design system, redesigned buttons (press ripple, focus rings, disabled states), smooth + responsive scrolling (scroll-padding under the sticky header, snap-scrolling category strip, scroll progress bar, back-to-top, auto-hiding header on phones, rAF-throttled scroll handler, reduced-motion support).

## v2 features
Run `SETUP-SUPABASE.sql`, then `SETUP-SUPABASE-V2.sql`. Link a provider account to a listing with
`update profiles set provider_sample_id='1' where id='<user uid>';` and make an admin as described in the first SQL file.
New: reviews with comments, cancel/reschedule, provider days off + hidden booked slots, urgent jobs, job photos,
GCash/Maya receipt upload + provider confirmation, commission ledger, per-booking chat, favorites, barangay filter,
private ID upload with admin review, server-synced bookings (RLS-protected), Bisaya toggle, installable PWA (manifest + sw.js).

## Landing page (index.html)
`index.html` is the account landing page: sign in or create an account (customer or provider) with Supabase. After success it opens `app.html`; if a session already exists it skips straight there. Guests can still open `app.html` directly and browse. The service worker caches it too.

## Provider approval (v10)
Every sign-up is a customer. Customers upload an ID, then apply as a provider in **Account**. Run `SETUP-SUPABASE-V3.sql` in Supabase. Admins review applications in the **Admin** tab and approve them with a listing ID, which is the only way the provider role is granted.

## Admin applicant profiles (v11)
In **Admin**, click any provider card to open the applicant profile. It shows the application details and the required documents (currently a valid ID, viewable in the dialog). Approve or reject from the same dialog.

## Provider application requirements (v12)
Run `SETUP-SUPABASE-V4.sql` in Supabase after the V3 file. A customer applies from **Account → Become a provider** and must provide:
- A valid ID uploaded first (existing step), a selfie holding that ID, and an NBI or police clearance with its issue date (must be within 6 months)
- Full legal name, email, a 09 mobile number, home barangay, and confirmation they are 18 or older
- Main trade, services offered, years of experience, barangays served, working hours, and starting rate
- At least two photos of past work (up to six); certificates, DTI registration, and TIN are optional
- Two character references, each with a name and contact number
- Five consents: background check, data privacy, code of conduct, 10% platform commission, and public profile

`submit_provider_application` re-checks every rule on the server, so the browser checks cannot be bypassed. Documents go to the private `provider-documents` bucket, and only the applicant and admins can open them. Admins review the full application in the **Admin** tab, and rejections can include a reason the applicant sees on their Account page.

## Booking messages (v13)
Customers and their assigned providers can chat about each booking, from the booking card (customer) and the provider request card. Messages refresh every 5 seconds while a chat is open and survive the background sync. Run `SETUP-SUPABASE-V5.sql` in Supabase after V4. Without Supabase, the chat is kept in this browser only.

## Messages tab (v14)
The **Messages** tab lists every booking conversation, with All, Unread, and Archived filters and a search box. Tap a conversation to open the thread. Unread counts and archive state are kept per browser. Run `SETUP-SUPABASE-V6.sql` after V5 so providers see customer names.

## Edit and delete messages (v15)
Your own chat messages can be edited (Edit, then Save) or deleted (Delete). A deleted message stays in the thread as "Message deleted" for both people, and its text is removed. Run `SETUP-SUPABASE-V7.sql` after V6.
