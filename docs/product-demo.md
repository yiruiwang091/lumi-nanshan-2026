# LUMI 灵犀 · Local product demo

## Three devices, one session

1. Start the server from the project directory using the commands in README.
2. Connect the laptop and both phones to the same Wi-Fi or mobile hotspot.
3. On the laptop, open the server's LAN address (or localhost), create a session,
   and open the Shared Display using its private link.
4. Open the private presenter link on the presenting phone. It contains a
   session-specific authorization token in the URL fragment. Share it only with the presenter.
5. Open the public listener QR link on the listener phone. Select a major.
   Repeat in another browser tab or on a second listener device to show comparison.
6. Use the mobile presenter touchpad to move the projector pointer. Tap a
   predefined region, enable Spotlight and press AI Explain.

The public six-digit code cannot grant presenter privileges. A public display
connection is read-only. The presenter and authorized display can control slides.
The display's left/right arrows, Space, Enter and Escape act as fallback controls.

## One-laptop competition setup

Open `http://127.0.0.1:8000/demo`, leave development mode unchecked for real
Alibaba inference, and choose Launch demo. Four independent WebSocket connections
use the same session and genuine remote, display and listener components.
Use the links to open the remote, projector, either existing listener, or new
listener onboarding in other tabs.

Select slide 2, turn on Spotlight, click the Pixel Pitch region, then press
AI Explain. The two listener panels receive private explanations for Media &
Design and Mathematics & Data Science. Compare a different major using Switch Major.
Try Q&A and the anonymous I'm Lost count, then end the session.

## Speech and privacy

Use the laptop's authorized Shared Display to choose a recording from disk or
grant microphone access. The remote's Start Listening requests microphone
capture. A user at the laptop must grant permission at least once; the remote
cannot bypass the browser prompt. After authorization, remote requests can start
capture again on browsers that retain permission. Stop releases microphone tracks.

Live and recorded input use one Fun-ASR-Realtime stream for each session.
Audio uses 16-bit little-endian PCM, 16 kHz, mono chunks. The results are shared,
but listeners' major and optional background are kept private. The Qwen language
model extracts concepts and creates listener-specific explanations and questions.
No raw audio is saved. Recent transcripts, profiles and cards are cleared on end;
sessions also expire after inactivity. Restarting the process clears all sessions.

The speech service requires authorization to use Fun-ASR-Realtime in your own
Alibaba Model Studio workspace. If a service call fails, check the model permission
and region. Never share an API key with a frontend or a presenter link.

## Backup

- If live microphone permission is denied, use a locally recorded version of
  [the 40-second script](../demo/led_talk_40s.md) through the recording control.
- If the microphone or recording is unavailable, select Saved Demo on the
  authorized display. Scripted captions are clearly labelled Saved Demo.
  AI cards remain live if the session is connected to Qwen.
- If Alibaba or internet access is unavailable, create a development session
  from the demo launcher or start the server with `--demo`. All fixture cards
  and speech are labelled Development.
- If the phones lose Wi-Fi, the authorized display and one-laptop demo stay
  available. Reconnect or use the keyboard fallback. The session token remains
  valid until expiration or server restart.

## LAN and HTTPS

Lumi chooses a private physical network address when available. If QR codes
point to the wrong network, set `LUMI_LAN_IP` in the ignored `.env` to the
laptop's Wi-Fi IPv4 address and restart. Do not enter the presenter API key in any
phone or browser. Private connection URLs contain only temporary session tokens.

On macOS, find the IPv4 address under System Settings → Wi-Fi → Details, or use
`ipconfig getifaddr en0` in Terminal. On Windows, run `ipconfig` and use
the Wi-Fi adapter's IPv4 address. Disable client isolation on the hotspot/router
if devices cannot communicate, and allow Python through the local firewall.

The microphone API requires a secure context. Localhost works on the laptop.
For HTTPS on phones, provide a locally trusted certificate covering the
LAN hostname/IP and its private key; start with
`python scripts/start.py --cert local-cert.pem --key local-key.pem`.
Each phone must trust the certificate. Keep private TLS keys outside Git.
Ordinary HTTP LAN access is sufficient for the presenter remote, listener,
and recording upload; use the laptop microphone via localhost for the simplest demo.

## Remaining engineering work

- Browser microphone access requires actual device permission, and physical LED
  hardware, infrared remotes and earphones have not been integrated.
- Sessions are temporary, single-process memory and suited to local demonstrations.
  Production would need durable sessions, distributed state, abuse protection,
  authentication and an audited privacy/retention policy.
- The slide regions are hand-authored rather than computer vision detections.
- For microphone browsers, the audio capture uses Web Audio with a PCM conversion
  path. Browser/device combinations should be verified before the live presentation.
- A LAN QR is usable only if the other devices can reach the address and port.
