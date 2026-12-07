# Technical & Product Proposal: DitDah (Cross-Platform Morse Studio & Academy)

> See [VISION.md](./VISION.md) for the long-horizon product philosophy, learner journey, gamification strategy, and AI conversational partner vision. This document specifies the concrete technical architecture and initial foundation scope that brings Horizon 1 to life without locking out Linux or Web deployment.

---

## 1. Architectural Stance: "Web-Core, Native-Shell"

DitDah must feel like a dedicated, tactile studio instrument (inspired by *Monkeytype* and hardware synthesizers) while remaining effortlessly portable across **Windows**, **Linux**, and **static Web / PWA deployment**.

To guarantee true platform fluidity, we enforce a strict boundary between the **Core Application** and the **Host Shell**:

1. **Zero Direct Tauri Coupling in Core (`src/core/`, `src/store/`, `src/components/`):**
   Application code never imports `@tauri-apps/*` directly. All host capabilities go through a lightweight `PlatformAdapter` interface (`src/platform/`).
2. **Dual-Target Build from Day One:**
   - **Desktop Target (`tauri build`):** Packages the app as a tiny native binary on Windows (`.exe`/`.msi`) and Linux (`.AppImage`/`.deb`) using Tauri v2.
   - **Web Target (`vite build`):** Produces a 100% static, zero-backend web bundle / offline-capable PWA deployable to GitHub Pages, Cloudflare Pages, or Vercel for \$0.
3. **Tech Stack:**
   - **Frontend & Core:** TypeScript (strict), React 19, Vite.
   - **Desktop Shell:** Tauri v2 (Rust host for native windowing, file dialogs, and future serial/HID hardware keyers).
   - **Styling, Dual Themes & Visuals:** Tailwind CSS + CSS Custom Properties (`data-theme`) + Lucide Icons + HTML5 `<canvas>` (high-FPS real-time signal ribbon and timing gauges).
     - **Default Theme (`vintage-console`):** *"Cozy Vintage Studio / Telegraph Console"* — deep warm slate surfaces, glowing phosphor amber & signal emerald telemetry, tactile console depth, paired with optional warm receiver static / rain ambience.
     - **Alternate Theme (`minimalist-focus`):** *"Minimalist Focus"* — *Monkeytype*-inspired clean flat canvas, high-contrast typography, zero decorative chrome, instant one-click switching.
   - **State Management:** Zustand (UI, curriculum, and settings stores) kept strictly off the real-time audio/input hot path.
   - **Persistence via `IStorageAdapter`:**
     - *Desktop (Tauri):* Local JSON/SQLite store in the OS app-data directory.
     - *Web (Browser):* `IndexedDB` (via `idb-keyval` or lightweight wrapper) with one-click JSON profile Export/Import so users can carry progress between desktop and web.

### Desktop & Browser Immersion Rules
- **Platform-Aware Window Chrome (`IShellAdapter`):**
  - *Windows (Tauri):* Custom sleek integrated title bar (`decorations: false`).
  - *Linux (Tauri):* Respects Wayland/X11 and tiling window managers cleanly (configurable native vs. custom chrome so GNOME, KDE, Hyprland, and Sway all behave properly).
  - *Web Browser:* Automatically omits desktop window controls and offers a one-click **Zen / Fullscreen** toggle.
- **Instrument Input Discipline:**
  - Suppress default browser context menus (`contextmenu`) on instrument surfaces and disable accidental text selection (`user-select: none`) on keys, gauges, and panels.
  - When an active keying or drill surface has focus, intercept browser navigation/scroll keys (`Spacebar`, `Tab`, arrow keys, `/` quick-find) cleanly at the capture layer while leaving standard accessibility and text-input boxes unaffected.

---

## 2. Core Domain & Real-Time Audio Architecture

Human ears detect timing jitter as small as 5–10 ms at conversational Morse speeds. Standard React state updates (`useState`) and JavaScript timers (`setTimeout`) introduce 15–30 ms of frame jitter that ruins Morse rhythm. DitDah solves this by isolating audio and input in a **framework-agnostic imperative engine** (`src/core/`).

```mermaid
flowchart LR
    Input["Window Key/Pointer Capture\n(ignores OS key-repeat)"] -->|"< 1 ms synchronous"| Keyer["KeyerEngine\n(Straight Adaptive/Strict & Iambic A/B)"]
    Keyer -->|"ctx.currentTime"| Audio["SidetoneEngine\n(Persistent Osc + Cosine Envelope)"]
    Scheduler["Lookahead SequenceScheduler\n(WebAudio Hardware Clock)"] -->|"ctx.currentTime"| Audio
    Keyer -.->|"Ring Buffer"| Canvas["60-144Hz Canvas Scope\n(requestAnimationFrame)"]
    Keyer -.->|"Decoded Tokens"| Store["Zustand Stores & React UI"]
```

### A. ITU-R M.1677-1 Timing + Farnsworth + Wordsworth (`src/core/morse/timing.ts`)
- Standard `PARIS` (50 units/word) reference math:
  - `ditMs = 1200 / characterWpm`
  - `dahMs = 3 * ditMs`
  - `intraCharGapMs = 1 * ditMs` (always tied to `characterWpm` so every letter retains its crisp acoustic melody)
- **Independent Spacing Controls (Anti-Counting Pedagogy):**
  - `characterWpm` (e.g., `18–20 WPM`): keeps letters fast enough that the brain hears rhythmic *shapes* rather than counting dots.
  - `effectiveWpm` (e.g., `10–12 WPM`): stretches `interCharGapMs` and `wordGapMs` using standard ARRL Farnsworth scaling so beginners get thinking room between characters.
  - `wordGapMultiplier` (*Wordsworth* support, `1.0x`–`2.5x`): optional extra breathing room between whole words once character spacing tightens up.

### B. Click-Free Sidetone & Lookahead Scheduler (`src/core/audio/`)
1. **Persistent Audio Graph (`SidetoneEngine.ts`):**
   - Keeps a continuous `OscillatorNode -> BiquadFilterNode (subtle harmonic softening) -> Envelope GainNode (gain = 0) -> Master GainNode -> AudioContext.destination` running once unlocked by user interaction.
   - Key-down and key-up never create/destroy nodes; they schedule smooth **5 ms raised-cosine / linear gain ramps** on `AudioContext.currentTime` (`cancelScheduledValues` + current-value anchor + ramp), completely eliminating speaker clicks/pops.
   - User-tunable **Pitch** (`400–900 Hz`, default `600 Hz`), **Timbre** (`Pure Sine`, `Warm Tube Triangle`, `Soft Filtered Square`), **Volume**, and optional subtle **Cozy Static / Warm Receiver Ambience** (`0–100%`).
2. **Sample-Accurate Sequence Playback (`SequenceScheduler.ts`):**
   - Uses a Web Audio two-clock lookahead scheduler (scheduling tone envelopes ~100 ms ahead onto the hardware `AudioContext.currentTime` clock while emitting synchronized visual highlight events).
   - Guarantees rock-solid playback for Academy drills, Daily Wire dispatches, Sandbox messages, and future AI replies — immune to UI animations or background tab throttling.

### C. Forgiving-Yet-Honest Telegraph Keyer (`src/core/morse/keyer.ts`)
- **Input Modes:**
  1. **Straight Key (`Spacebar`, `Down Arrow`, or Virtual Key pointer):**
     - *Adaptive Hand Mode (Default):* Forgiving dit/dah threshold and configurable letter-commit window with rolling rhythm adaptation so beginners don't accidentally split letters while learning.
     - *Strict Tempo Mode:* Grades exact `1:3` hold and `1:3:7` gap ratios against target WPM to build crisp sending discipline.
  2. **Iambic Paddle Mode (Mode A & Mode B):**
     - Dual-key input (`[` / `]` or `Z` / `X` or `Left` / `Right` arrows — fully rebindable) generating automatic alternating dits and dahs with true squeeze memory clocked off high-resolution `performance.now()` + WebAudio timing.
- **WAV Export (`wavExporter.ts`):** Pure TypeScript PCM `.wav` synthesizer (using `OfflineAudioContext` or direct 16-bit PCM buffer encoding) — works identically on Windows, Linux, and Web with zero backend dependencies.

---

## 3. Initial Foundation Scope & Gated Rollout Order

### A. Core Foundation Modules (Build First)

The initial foundation delivers **three rock-solid, playtestable core modules** alongside the dual-theme console shell:

#### Module 1: The Desk Key ("Free Play & Rhythm Calibration")
- Tactile interactive telegraph key + glowing phosphor **Signal Lamp** (adapts cleanly across *Cozy Vintage Console* and *Minimalist Focus* themes).
- **Live Timing Symmetry Gauge:** Shows in real time whether manual dits and dahs land cleanly in the target groove (too short / locked in / too long) without punishing exploration.
- **Scrolling Signal Ribbon (`<canvas>`):** Smooth oscilloscope-style pulse tape showing live tone envelopes alongside decoded characters and words as they crystallize.
- Quick toggle between **Straight Key (Adaptive / Strict)** and **Iambic Paddle** with live WPM readout.

#### Module 2: Adaptive Ear Academy (*Keybr*-Meets-Koch)
- **Audio-First Progression:** Uses the proven anti-counting character order (`K, M, U, R, E, S, N, A, P, T, L, W, I...`) at crisp character speed (`18 WPM` default) with Farnsworth & Wordsworth spacing.
- **Per-Character Confidence & Confusion Tracking:**
  - Tracks accuracy, reaction latency (`ms` from audio end to keypress), and a confusion map (e.g., mistaking `R` for `K`) per character.
  - Visualizes progress as a clean **Mastery Heatmap** across the alphabet/numerals — unlocking the next character automatically as current characters reach confident mastery (no frustrating 60-second pass/fail walls!).
- **Sound-Before-Sight Discipline:**
  - During **Copy (Listen) Drills**, visual `.` and `-` hints are hidden by default so the user builds true Instant Character Recognition; only newly introduced characters offer a gentle fading acoustic/visual intro card.
- **Automatic Real-Word Unlocks:**
  - Includes a built-in curated dictionary indexed by character bitmask. As soon as `K, M, U, R, E, S` are active, real English words (`ME`, `US`, `SURE`, `USER`, `MUSE`, `SUM`) blend seamlessly into drills alongside character reflexes, growing into hundreds of words and short phrases as more letters unlock.

#### Module 3: Signal Sandbox (Two-Way Translator & Composer)
- Clean bi-directional **Plain Text <-> Morse Code** composer for curiosity, testing phrases, and crafting messages.
- Interactive **Play / Pause / Loop / Step-by-Word** controls powered by `SequenceScheduler`, with synchronized character & element highlighting.
- **One-Click `.wav` Export:** Share secret rhythmic audio messages with friends anywhere.

---

### B. Ranked Recreational Modes (User-Permission Gated Sequence)

> **STRICT EXECUTION GATE:** Once the Core Foundation (Modules 1–3) passes automated tests and user playtesting, execution agents MUST build the recreational modes strictly one at a time in the ranked order below — **pausing for explicit user review and permission** before starting the next ranked item:

1. **Rank #1 — The Daily Wire (Spoiler-Masked Reading Stream):**
   Built-in curated pack of curiosities, historical telegrams, quotes, and riddles. Supports strict unlocked-character filtering *and* word-by-word **Audio-First Spoiler Masking** (`████ ███`: listen -> type guess or tap to reveal -> advance).
2. **Rank #2 — Echo Groove (Call-and-Response Rhythm Game):**
   DitDah plays an acoustic character, unlocked word, or rhythmic motif; the learner echoes it back on the telegraph key by ear without dot-dash visuals, scoring rhythm accuracy and streak multipliers.
3. **Rank #3 — The Living Telegraph (Conversational AI Pen-Pal & Dispatch Stories):**
   Beginner-constrained AI Morse partner (constrained to unlocked letters & target WPM, spoiler-masked incoming audio, sympathetic straight-key typo tolerance). Supports casual pen-pal chat, Morse word games (*20 Questions*, *Word Chain*), and interactive micro-fiction (*Coastal Lighthouse*, *Polar Weather Outpost*, *Deep-Space Relay*).
4. **Rank #4 — Signal Intercept (Arcade Wave-Defense Mode):**
   Dynamic arcade challenge where incoming acoustic targets drift across a console/radar grid (longer Morse sequences travel slower), rewarding flow combos and pure-ear bonus multipliers.

---

## 4. Clean Extension Contracts (Built for Growth, Zero UI Clutter)

Instead of rendering dead "Coming Soon" sidebar tabs, DitDah defines clean, portable TypeScript service contracts (`src/core/contracts/`) ready for upcoming capability horizons:

1. **Conversational AI Partner Contract (`src/core/contracts/conversation.ts`):**
   - `ILLMProvider`: Transport-agnostic interface with **Free-Tier Cloud BYOK APIs as Primary Priority** (Google **Gemini API** free tier first, plus **Groq** and **OpenRouter** free models via direct HTTPS fetch with local-only key storage — working identically on Desktop and Web at \$0 cost), while keeping **local OpenAI-compatible servers** (`Ollama`, `LM Studio` on `localhost`) and a built-in zero-key `OfflineTelegraphBot` fallback supported behind the exact same contract.
   - `ConversationContext`: Carries the learner's `unlockedCharacters[]`, `characterWpm`, `effectiveWpm`, and active persona/story mode so replies automatically respect the beginner's current vocabulary and length ceiling.
2. **External Keyer Input Contract (`src/core/contracts/inputSource.ts`):**
   - Abstracts key/paddle events (`ditDown`, `ditUp`, `dahDown`, `dahUp`, `straightDown`, `straightUp`) so keyboard, pointer/touch, MIDI/HID adapters (VBand/Vail USB dongles via WebHID / WebSerial / Tauri Rust), all plug into `KeyerEngine` identically.
3. **Audio Signal Decoder Contract (`src/core/contracts/signalDecoder.ts`):**
   - Pure byte/PCM buffer interface (`Float32Array` + `sampleRate` -> timestamped Morse tokens) rather than OS file-path strings — allowing future `.wav` / microphone Goertzel DSP decoding to run identically in WebAssembly/WebAudio on both Desktop and Web.

---

## 5. Proposed Project Structure

```text
DitDah/
├── VISION.md                        # Long-horizon product philosophy & capability horizons
├── PROPOSAL.md                      # Technical architecture & foundation specification
├── src/
│   ├── core/                        # 100% framework- & runtime-agnostic engine (unit-tested)
│   │   ├── morse/
│   │   │   ├── dictionary.ts        # ITU characters, numerals, punctuation, prosigns + word bitmask index
│   │   │   ├── timing.ts            # PARIS, Farnsworth & Wordsworth timing calculators
│   │   │   ├── codec.ts             # Text <-> structured Morse token AST & timeline builder
│   │   │   └── keyer.ts             # Straight (Adaptive/Strict) & Iambic (A/B) state machines
│   │   ├── audio/
│   │   │   ├── SidetoneEngine.ts    # Persistent WebAudio synth, cosine envelope & receiver ambience
│   │   │   ├── SequenceScheduler.ts # Hardware-clock lookahead playback & highlight event emitter
│   │   │   └── wavExporter.ts       # Pure TS PCM .wav encoder
│   │   ├── curriculum/
│   │   │   ├── adaptiveEngine.ts    # Keybr-style confidence scoring, confusion matrix & word selector
│   │   │   └── dispatches.ts        # Curated starter pack of micro-dispatches, quotes & word sets
│   │   └── contracts/               # Portable seams for AI conversation, HID keyers & PCM decoding
│   ├── platform/                    # Runtime boundary (Tauri Desktop vs. Browser Web/PWA)
│   │   ├── adapter.ts               # IStorageAdapter & IShellAdapter interfaces + auto-detection
│   │   ├── tauriAdapter.ts          # Desktop window controls & native local storage
│   │   └── webAdapter.ts            # Browser IndexedDB storage, JSON export/import & fullscreen helper
│   ├── styles/
│   │   └── themes.css               # Semantic tokens: 'vintage-console' (default) & 'minimalist-focus'
│   ├── store/
│   │   ├── useSettingsStore.ts      # WPM, Farnsworth, Wordsworth, theme, audio timbre, keybinds
│   │   └── useProgressStore.ts      # Per-character confidence stats, confusion history, streaks
│   └── components/
│       ├── layout/                  # Adaptive TitleBar (Desktop) / Header (Web), Theme Toggle & Nav
│       ├── keyer/                   # Tactile Key, Signal Lamp, Timing Gauge & High-FPS Canvas Ribbon
│       ├── academy/                 # Adaptive Ear Trainer, Mastery Heatmap & Real-Word Drills
│       ├── sandbox/                 # Bi-directional Translator, Timeline Player & WAV Exporter
│       └── modes/                   # Gated post-foundation rollouts: DailyWire, EchoGroove, LivingTelegraph, SignalIntercept
└── src-tauri/                       # Lightweight Tauri v2 desktop wrapper (Windows & Linux)
```

---

## 6. Foundation Implementation Sequence & Environment Invariants

### Host Storage Policy (`S:` Volume Invariant)
On the primary Windows development machine (see `S:\SETUP.md`), **all development toolchains, global CLI tools, and package caches MUST reside on `S:`, never `C:`**:
- **Rust / Cargo:** `CARGO_HOME = S:\.cargo`, `RUSTUP_HOME = S:\.rustup` (`S:\.cargo\bin` on `PATH`).
- **Node / Package Managers:** `pnpm` store on `S:\.pnpm-store`, `PNPM_HOME = S:\.pnpm`, `BUN_INSTALL = S:\.bun`, `UV_CACHE_DIR = S:\.cache\uv`, and `npm` prefix/cache under `S:\Users\osama\AppData\...`.
- **No Unsolicited Global Installs:** Install project CLIs (such as `@tauri-apps/cli`, `vitest`, `typescript`) strictly as workspace `devDependencies` via `pnpm add -D` rather than global system installs, and never install toolchains onto `C:`.

### Implementation Steps

1. **Scaffold Dual-Target Workspace:** Initialize Vite + React 19 + TypeScript + Tailwind + Vitest alongside Tauri v2 (`src-tauri`), verifying both `npm run dev` (browser) and `tauri dev` (desktop) run from the same core via `src/platform/`.
2. **Build & Unit-Test `src/core/`:** Implement deterministic `timing.ts`, `dictionary.ts` (including unlocked-letter English word bitmask filtering), `codec.ts`, `keyer.ts` (Adaptive & Strict straight key + Iambic A/B), `SidetoneEngine.ts`, `SequenceScheduler.ts`, and `adaptiveEngine.ts`.
3. **Craft the Console Shell & Desk Key:** Build the tactile dark-console UI, platform-adaptive window chrome, direct low-latency input capture, glowing Signal Lamp, Timing Symmetry Gauge, and 60fps `<canvas>` Signal Ribbon.
4. **Ship the Core Foundation Modules (Modules 1–3):** Build The Desk Key, the Adaptive Ear Academy (with Mastery Heatmap and real-word unlocks), and the Signal Sandbox with `.wav` export — verified across both *Cozy Vintage Console* and *Minimalist Focus* themes.
5. **Pause for User Playtest & Permission Gates:** Present the working Core Foundation for user playtesting, then implement Ranked Recreational Modes (`#1 Daily Wire` -> `#2 Echo Groove` -> `#3 Living Telegraph AI` -> `#4 Signal Intercept`) **strictly one mode at a time upon explicit user approval**.
