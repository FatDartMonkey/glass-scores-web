# Google Cast setup for Scores & Streams

MultiView uses a **custom Google Cast Web Receiver** so it can render either one selected stream or the full 2–4 tile MultiView grid. The standard Google Default Media Receiver cannot render the custom grid.

## One-time Google Cast registration

1. Open the Google Cast SDK Developer Console with the Google account that manages the Cast integration.
2. Register a new **Custom Receiver** application.
3. Set the receiver application URL to the deployed app's absolute receiver page, for example:
   `https://scores-and-streams.onrender.com/cast-receiver.html`.
4. Add the deployed site origin (for example `https://scores-and-streams.onrender.com`) as an allowed origin if the console requests it.
5. Save the application and copy its 8-character Cast application ID.

## Configure the web service

Add this environment variable to the Render web service (or the equivalent environment for another deployment):

- `CAST_RECEIVER_APP_ID` = the 8-character application ID from the Cast Developer Console.

Redeploy/restart the web service. The app reads the ID from `GET /api/cast/config`; it does not expose any other server secrets.

## Use

- Open MultiView in a Cast-enabled browser on the same network as the Chromecast / Google TV.
- Wait for the Cast icon to appear.
- Use **CAST** on an individual tile to cast only that source.
- Use **CAST ALL** to cast every populated tile (up to four) in a matching grid.
- Use **DISCONNECT TV** to end the Cast session.

## Compatibility notes

- The sender creates short-lived, server-side relay sessions for each selected stream. Provider request headers stay on the server and are not sent to the TV.
- HLS is supported through the receiver's HLS.js playback path. Direct browser-playable media types may work natively.
- MPEG-DASH is currently rejected with a clear message. DRM-protected streams, provider sessions bound to the original device/IP, and providers that block relay playback may still be incompatible.
- Multi-stream playback depends on the Chromecast / Google TV device's decoding and network capacity. Four simultaneous HD streams may exceed some devices' limits.
- Casting requires a publicly reachable HTTPS deployment; a receiver cannot fetch `localhost` URLs from the sender's device.
