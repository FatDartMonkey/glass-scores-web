# Google Cast MultiView setup

Scores & Streams now uses an app-owned Google Cast receiver to display the complete MultiView grid. The sender keeps the existing Google Cast SDK/device-picker integration; the custom receiver is required because the standard Default Media Receiver can play only one media item at a time.

## One-time app-owner setup

1. Sign in to the Google Cast SDK Developer Console with the Google account that owns the Scores & Streams app.
2. Register one **Custom Receiver** for Scores & Streams and configure its receiver URL as the deployed app's absolute URL:
   `https://scores-and-streams.onrender.com/cast-receiver.html`
3. Copy the receiver application ID assigned by the Cast console.
4. Add this environment variable to the web service deployment (Render):
   `CAST_RECEIVER_APP_ID=YOUR_REGISTERED_RECEIVER_APP_ID`
5. Redeploy the web service.

Users do not register an application, enter an ID, or configure their Chromecast. They open MultiView, add up to four games, and press **CAST MULTIVIEW**.

## Playback notes

- The TV loads every selected game in the same 2- or 4-screen grid.
- HLS and direct HTTP(S) video sources are supported. DASH is supported where the receiver browser and source permit it.
- Sources with private request headers must use the app's secure Cast relay registration. The sender creates one relay URL per selected source before sending the grid to the TV.
- A provider can still block TV playback, expire a stream, or require DRM/headers that the receiver cannot satisfy. Those failures are shown in the affected tile.
- The receiver page is hosted by this app; no separate user-hosted server is needed.
