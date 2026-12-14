# Nebula — Music in Orbit

Nebula is an original flat-design music player (solid ink-black + signal-yellow, **no gradients anywhere**) built with React, TypeScript, Tailwind CSS (v4), Motion and the Web Audio API: an icon rail with a toggleable library, frosted panels, a floating glass player dock, orbit stats, and kinetic lyric themes modeled frame-by-frame on reference lyric-widget videos.

## Spotify backend + account recording

- Click **Connect Spotify** (top bar) — a one-click OAuth popup (server flow locally, PKCE on static hosting). Nebula **auto-reconnects** on every visit via refresh tokens, so you stay signed in.
- With **Spotify Premium**, playback runs through the **Spotify Web Playback SDK** on a virtual device named “Nebula Web Player”: full-length songs from Spotify’s backend, **no ads**, and every listen is recorded on your Spotify account (Connect devices, Recently Played, recommendations, Wrapped stats). The dock shows a ● “Playing on your Spotify account” indicator when active.
- On a **free plan** (or when a track isn’t on Spotify), playback automatically falls back to **ad-free direct streams** (Audius / JioSaavn / previews — YouTube is only a last resort, since it’s the only ad source), with **Ad-Shield** (top-bar popover, auto/manual modes) as a second layer. **Nobody hears an ad, ever.**
- Environment: `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` for the server flow, or `VITE_SPOTIFY_CLIENT_ID` for static PKCE. Redirect URIs: `http://localhost:3000/auth/callback` (local) and `https://<you>.github.io/<repo>/auth-callback.html` (GitHub Pages). Scopes include `streaming`, `user-modify-playback-state`, `user-read-playback-state`.

## Kinetic lyric themes (from the reference videos)

Thirty motion systems, not just recolors — each driven by word-level timing with syllable weighting, phrase-final lengthening, lookahead, and a user **Sync offset** control (fine ±0.1s and coarse ±0.5s steps, persisted) because every stream source starts at a slightly different offset.

Timing hierarchy: LRCLIB's **word-synced lyricsfile** (true per-word `start_ms`/`end_ms`, used for held notes and ad-libs) → enhanced-LRC `<mm:ss.xx>` tags → line-synced LRC with syllable-weighted distribution inside the line's real span. Parsed lyrics are cached on-device (LRU, 30 days), so a song syncs instantly and offline on replay — no account or manual entry. Sync is validated across word-synced and line-synced tracks (Blinding Lights, Bad Guy, Levitating, Kesariya, As It Was, Cruel Summer, Shape of You).

- **Fly-Through** — words rush out of the dark past you with motion-trail ghosts, a flat lime glow and star streaks; previous word recedes small above, next waits below
- **Blue Wall** — lime words pop in one-by-one building a phrase that fills the deep-blue screen (single words blow up screen-wide), soft scanlines and corner brackets
- **Yellow Word** — one huge blue word fitted to the full width of a yellow screen (scales to the whole viewport in fullscreen), offset echo for depth, ghost-overlap transitions
- **Book Page** — the line hides inside a serif book passage dealt from a no-repeat shuffled deck, yellow highlighter sweeping sung words, distant prose blurred, spine and page edge details, pages flipping with a blur streak
- **Serif Slam** — condensed serif caps slam in word-by-word, alternating paper/ink per line, sized by word count + stage height so long lines always fit the screen, giant watermark of the current word
- **Soft Trail** — one continuous stream flowing softly along a winding S-curve: every word's position is derived from the singer's continuous float-progress, so sung words drift gold off to the left and upcoming words stream in from the right across line boundaries — nothing respawns per line
- **Cozy Rocket** — a faceted chrome rocket launches toward the viewer and flies away up-right across the line, shrinking into the distance while stars stream past the camera; lyrics sit beside its flight path
- **Low Poly 3D** — the sung word itself is rendered as a triangulated low-poly glyph (clipped facets), over faceted hills
- **Paper Craft** — the paper stays anchored while the *camera* pans/settles around the desk (scenery moves opposite the entry direction, then slowly pushes in); the previous page tears in two and the halves fly apart, the next page peeks in from its edge
- **Star Burst** — a polygon shape (star/hexagon/diamond/triangle/blob) drops from the top and covers the whole screen in a flat colour with the line on it; the old shape exits sideways as the next drops, cycling shapes and palettes per line
- **Romance Live** — a candlelit timeline the camera rides along, one checkpoint per word; romantic words (love, kiss, dil, pyaar, ishq…) become heart checkpoints and burst hearts when sung; scrubber shows word checkpoints
- **Anchor Passage** — one continuous old-broadsheet newspaper page ("The Nebula Times" masthead, three ruled columns, section labels); the camera glides continuously from the previous line's position down the columns to the next line (no zoom-out reset), with a handheld shake on fast passages
- **Full-track resolution** — playlist/search tracks are matched to a real stream by title + artist + exact duration (±6s) across JioSaavn 320kbps, Audius, and validated YouTube candidates (Piped/oEmbed-checked), so the right full song plays instead of a remix, cover, or 30s preview; previews are only the last fallback
- **Vapor Grid** — striped sun over a scrolling perspective floor grid
- **Typewriter** — the line types itself letter-by-letter on a torn sheet with a blinking caret
- **Follow Ball** — a karaoke ball arcs word-to-word; each sung word bounces
- **Echo Rings** — rings ripple outward from every word
- **Spotlight** — twin theatre spotlights sweep the stage to follow the verse
- **Pixel Arcade** — chunky hard-shadow arcade letters on a living pixel grid
- **Waveform** — the word rides a bar waveform that spikes on each onset
- **Dominoes** — word tiles topple as they're sung; the current tile stands bright
- **Origami** — the word unfolds as pastel paper facets with a fold-in tilt
- **Constellation** — words are stars joined by a golden thread drawn as sung
- **Ink Brush** — a thick calligraphy stroke paints itself across the word
- **Roll Credits** — the full lyric sheet rolls like film credits, current line in gold
- **Snowfall** — words drift down through snow and settle on the ground
- **Kaleidoscope** — the word mirrors six ways around a turning mandala
- **Tetris Stack** — words drop in as coloured blocks and lock into a stack
- **Orbit Sphere** — a steel ball / black hole with a gold accretion ring: the current word is printed curved onto its surface, the next word is printed on the lower surface and its marker dot rides the ring
- **Mountain Thread** — a faceted ridge that breathes with the line, words strung on a gold thread along the peaks
- **Live Code** — the lyric is typed as a running Python script: every sung word appends a line (`import lyrics as …`, `print("…")`, `await nebula.sing("…")`), a caret blinks on the next line, and the editor camera pans and tilts to keep the caret framed. Syntax colours, line numbers and a status bar, all solid colours
- **Spawn Cam** — each line spawns at a seeded random corner and the camera *flies there from wherever it actually is* (persistent memory of the last spawn/camera position, across lines, songs and reloads — continuous travel, never a zoom-out/respawn reset); when the singing speeds up (sustained short words / beat drop) the palette flips to the yellow-screen black-and-white scheme with a slight shake

Every theme shares a film-grain layer, floating dust motes, edge vignette, and a hairline showing progress through the current line — all solid colors and soft blur, never gradients. Hindi and other-language lyrics (Devanagari, Bengali, Tamil, Arabic, Hebrew, Korean, Japanese, Chinese, Thai…) are detected from the synced text and rendered with the correct `lang`/`dir` and script fonts.

Pick themes on the Queue & Lyrics page, in **Focus Mode**, or in the flip-card; press `T` to cycle. The Queue & Lyrics page has a **fullscreen** button: the lyrics cover the entire screen (native Fullscreen API where available), and the chrome — title bar, timeline scrubber, shuffle/prev/play/next/repeat/like, sync nudge and theme picker — auto-hides after 2.6s; move the mouse or tap the controls pill on touch screens to bring it back. Choice + sync offset persist across visits.

## Original Nebula features

- **Flat spectrum backdrop** — ink-black canvas, twinkling stars, two drifting neon comet streaks, and a signal-yellow spectrum strip that dances while music plays (solid colors only)
- **Orbit Stats** on Home — minutes listened this week, plays in orbit, top artist of the week
- **Focus Mode** — edge-to-edge fullscreen lyrics (native Fullscreen API + WakeLock on Android Chrome) with auto-hiding chrome, full transport controls (timeline, shuffle, prev/next, repeat, like), theme picker and sync nudge (Esc/back to exit; focus is trapped and restored, background content is marked inert)
- **Toggleable library panel** from the icon rail for a wider canvas
- **Ambience layers** — Web Audio rain / vinyl / hearth under any track (Home chips, ambience modal)
- **Auto Radio taste engine** — learns from full listens, repeats, likes and early skips
- Keyboard: `/` search · `Space` play/pause · `J`/`K` skip · `L` like · `M` mute · `F` now-playing card · `T` lyric theme · `Esc` exit fullscreen

## Accessibility

- Each lyric stage is a labelled `region`; the active line is announced through a polite `aria-live` region (only the visible stage announces, so fullscreen never double-speaks).
- Theme choices expose `aria-pressed` + `aria-keyshortcuts="T"`; every sync, fullscreen, play and seek control has a descriptive label, and offsets are announced as “−0.1s”, “+0.5s”, etc.
- The fullscreen lyric dialog is `aria-modal`, labelled and described, traps Tab, moves focus to Exit, restores focus on close, and marks the page behind as `inert`.
- Clickable lyric lines are real buttons (keyboard + Enter), decorative prose/watermarks are `aria-hidden`, and targets are at least 32px.
- `prefers-reduced-motion` disables word pops, page flips, dust drift, pulses and the ken-burns backdrop.

## Android APK

Nebula also ships as a native Android app (Capacitor WebView shell). The APK uses the same static build, so no server is needed on the phone.

- Local: `npm run build && npx cap sync android`, then open `android/` in Android Studio, or run `cd android && ./gradlew assembleDebug`.
- CI: `.github/workflows/android.yml` builds the web assets, syncs them into the Android project and uploads `app-debug.apk` as the **nebula-debug-apk** artifact on every push to `main`. Push a `v*` tag to attach the APK to a GitHub release.
- App ID: `com.nebula.music` · App name: `Nebula` · Config: `capacitor.config.json`.

## Local Development

```bash
npm install --legacy-peer-deps
npm run dev        # full-stack server (Express + Vite) on http://localhost:3000
```

Other scripts: `npm run build`, `npm run preview`, `npm run lint`.

## Deploy to GitHub Pages

1. Push to GitHub with `main` as the default branch.
2. **Settings > Pages**: Source = **GitHub Actions**.
3. *(Optional, for Spotify Login)* create an app at the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard); add redirect URI `https://<your-username>.github.io/<your-repo>/auth-callback.html`; set repo variable `VITE_SPOTIFY_CLIENT_ID`.
4. Push to `main` or run the workflow manually.
