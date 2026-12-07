# DitDah — Long-Horizon Product Vision

> **North Star:** Transform Morse code from a lonely, archaic memorization chore into a tactile studio instrument, an engaging daily game, and a living conversational language — running natively on any desktop and effortlessly in any browser, at zero ongoing cost.

---

## 1. Why DitDah Exists (The Spirit & The Gap)

Most people who get curious about Morse code aren't studying for a commercial maritime license or a competitive amateur-radio contest. They want the quiet thrill of learning a secret rhythmic language in their spare time — the same intrinsic satisfaction that draws millions of people to touch-typing on *Monkeytype*, daily puzzles on *Lichess*, or learning an instrument.

Yet today's Morse code landscape leaves recreational learners stranded between two extremes:

1. **Shallow Mobile Apps & Visual Translators:** They teach `.` and `-` using visual charts and tap-buttons, often gated behind subscriptions. Because learners memorize *visual shapes* rather than *acoustic rhythms*, they hit a cognitive brick wall around 8–10 WPM, run out of content after learning the alphabet, and quit.
2. **Sterile Drills & Hardcore Radio Simulators:** Tools like *LCWO* have great audio pedagogy (Koch + Farnsworth) wrapped in late-1990s web forms of endless 5-letter gibberish (`K M U R K`). Simulators like *Morse Runner* are Windows-only contest tools built for veteran radio operators, while live chat rooms like *VBand* feel intimidating for beginners or sit empty when you want to practice.

**The real gap isn't teaching what `.-` means. The real gap is *loneliness and the content cliff*:** once you learn a handful of letters, you have nobody patient enough to talk with at your speed, and nothing genuinely fun to keep consuming day after day.

DitDah bridges that gap.

---

## 2. Guiding Design Principles

These principles are compass bearings rather than rigid rules — they help us decide what belongs in DitDah and how it should feel as the project grows:

1. **Sound Before Sight (Beat the Visual Trap)**
   Morse code is a *musical rhythm*, not printed punctuation. Visual scopes and timing gauges are wonderful for calibrating your *hand* when keying and demystifying rhythm early on, **but** listening practice must train the *ear* directly (Instant Character Recognition -> Whole Words -> Head Copy). Visual dot-dash hints fade away as confidence grows so your eyes never hijack your ears.
2. **An Instrument, Never a Cluttered Webpage — Dual Aesthetic Modes**
   Whether launched as a 5 MB native app on Windows, an AppImage on Linux, or opened in a browser tab by a friend, DitDah feels like a dedicated desk instrument (`<5 ms` audio response, keyboard-first flow, zero browser jank) with two first-class switchable aesthetics:
   - **Cozy Vintage Studio / Telegraph Console (Default):** Deep slate surfaces, warm phosphor amber and signal emerald telemetry, tactile hardware cues, and optional subtle receiver hum or rain-on-glass ambience.
   - **Minimalist Focus:** *Monkeytype*-inspired ultra-clean flat surfaces, crisp typography, and zero decorative chrome for pure distraction-free flow.
3. **Meaning Over Gibberish ("Never Run Out of Material")**
   Random character groups build raw reflexes, real words and stories build *fluency*. As soon as a learner unlocks enough letters to form English words, DitDah weaves real words, micro-facts, quotes, riddles, and bite-sized dispatches into practice — dynamically filtered to the learner's unlocked letter set and speed.
4. **Game Loops That Serve Mastery, Not Gimmicks**
   Engagement shouldn't rely on nagging notifications or hollow dark patterns. It should come from *flow state*: responsive rhythm feedback, *Keybr*-style per-character mastery heatmaps, satisfying combos, arcade modes that reward pure-ear speed, and curiosity about what comes across the wire next.
5. **Zero Mandatory Cost & Local-First Ownership**
   Learning a recreational hobby shouldn't require a subscription. User progress lives locally (easily backed up or exported). AI features prioritize **free-tier Bring-Your-Own-Key (BYOK) cloud APIs** (such as Google Gemini, Groq, and OpenRouter free tiers — working identically on Desktop and Web at \$0 cost), while keeping **local models** (Ollama, LM Studio) and a zero-setup **Offline Telegraph Bot** fully supported behind the same provider interface.
6. **Core-First, Shell-Adaptive Portability**
   Every core capability — audio synthesis, timing math, keying state machines, adaptive curriculum, arcade loops, and AI conversation — lives in a pure, web-standard TypeScript/WebAudio core. Tauri provides a crisp native desktop wrapper for Windows and Linux today, while keeping a zero-backend static Web / PWA release one build command away tomorrow.

---

## 3. The Learner Journey (From First "Dit" to Fluent Conversation)

Rather than separating "learning" and "fun" into disconnected silos, DitDah guides a beginner smoothly across four cognitive stages:

```mermaid
flowchart LR
    A["1. Feel the Key\n(Rhythm & Calibration)"] --> B["2. Instant Ear\n(Koch + Confidence Map)"]
    B --> C["3. Words & Arcade\n(Wordsworth & Daily Wire)"]
    C --> D["4. Living Telegraph\n(AI Conversational Partner)"]
    D -.->|"Reveals weak spots"| B
```

### Stage 1: Touch & Rhythm ("The Desk Key")
Before worrying about 26 letters, the user presses `Spacebar` (or two paddle keys) and hears a warm, click-free sidetone with an illuminated phosphor lamp and scrolling signal ribbon. An adaptive straight-key mode forgives natural beginner hand jitter while a rhythm gauge gently teaches the 1:3 dit-to-dah musical proportion.

### Stage 2: Instant Character Recognition ("The Adaptive Ear")
Characters are introduced incrementally at full melodic character speed (`18–20 WPM`) with generous Farnsworth spacing between letters and words (`8–12 WPM` effective). Instead of rigid pass/fail exams, DitDah tracks a live **per-character confidence & confusion matrix** (inspired by *Keybr*):
- Confusable pairs (`S` `...` vs `H` `....`, `K` `-.-` vs `R` `.-.`, `B` `-...` vs `D` `-..`) automatically get targeted micro-drills when mixed up.
- As reaction time drops and accuracy rises, the next character unlocks naturally.

### Stage 3: Whole Words, Daily Dispatches & Arcade Flow
Once just 6–8 letters are unlocked (e.g., `K, M, U, R, E, S, N, A`), dozens of real words (`SUN`, `RUN`, `NEAR`, `SAME`, `SURE`, `NAME`) unlock automatically:
- **Wordsworth Bridging:** Learners start hearing common short words (`THE`, `AND`, `YOU`, `YES`, `HI`) as single rhythmic melodies rather than spelling letter-by-letter.
- **The Daily Wire (Endless Consumable Feed):** Bite-sized curiosities, historical telegrams, sci-fi relay logs, jokes, and quotes — filtered or paced to match the user's current level so there is always fresh material to decode.
- **Arcade Modes:**
  - *Echo Groove (Call & Response):* Hear an acoustic word or rhythmic motif and tap it back on the key in tempo — no visual dots required.
  - *Signal Intercept:* Incoming acoustic signals drift across a radar/console grid; copy or key back matching responses to maintain signal lock and build flow combos (with bonus multipliers for "Pure Ear / No Visual Hints" play).

### Stage 4: The Living Telegraph (Conversational AI in Morse)
The signature experience that turns solitary practice into human-like connection: **someone patient, witty, and skill-matched waiting on the other end of the wire whenever you sit down.**

What makes DitDah's AI Partner fundamentally different from existing "QSO simulators":
- **Curriculum-Constrained & Speed-Matched:** You don't need to know all 26 letters or ham-radio Q-codes (`RST 599 QTH`) to have your first conversation! The AI knows your exact unlocked letters and WPM, crafting short, natural 3-to-8-word telegraph replies using vocabulary you can actually copy.
- **Audio-First, Reveal-on-Demand Transcript:** When your partner replies, you *hear* the Morse transmission and watch the signal lamp pulse while the text stays masked (`████ ███ ████`). You can replay a single word, stretch the word gaps, type what you heard to unmask it, or peek at a tough letter — building real Head Copy without fear of getting lost.
- **Sympathetic Straight-Key Reception:** Beginners fumble spacing (`HE LLO` or `WLCOME`). Just like an encouraging human partner, the AI infers your intended message from context and keeps the conversation flowing, while a subtle side readout shows what your raw keying produced so your sending naturally tightens up.
- **Recreational Personas & Playful Modes:**
  - *Friendly Pen-Pal & Word Games:* Casual everyday chat, riddles, *20 Questions*, or *Word Association* tapped back and forth over Morse.
  - *Interactive Dispatch Stories:* Play as a night-shift operator at a coastal lighthouse, alpine weather station, or deep-space relay — decoding short incoming mystery dispatches and keying back choices that shape what happens next.
  - *Classic Amateur Radio Mentor (Optional):* For learners who eventually want to explore traditional CW culture (`CQ`, `73`, warm HF atmospheric static and gentle signal fading).

---

## 4. Ranked Recreational Modes & Capability Horizons

To maximize daily enjoyment and build skills smoothly without overwhelming beginners, recreational modes roll out in a deliberate **ranked priority order** — each unlocked and built after playtesting the previous stage:

### Ranked Recreational Rollout (Post-Foundation)
1. **Rank #1 — The Daily Wire (Spoiler-Masked Consumable Stream):**
   *Why first:* Immediately solves the "content desert" after learning a few letters, with zero timer anxiety. Learners decode real curiosities, historical telegrams, quotes, and riddles filtered to unlocked characters (or full-alphabet word-by-word with audio-first `████` spoiler masking). Also establishes the masked-transcript UX reused by the AI Partner.
2. **Rank #2 — Echo Groove (Call-and-Response Rhythm Game):**
   *Why second:* Turns *sending* on the key into an addictive 2-minute musical groove game (hear an acoustic motif or unlocked word -> echo it back on the key by ear -> build combo multipliers and rhythm symmetry scores). Wires ear-to-hand reflexes without dot-counting.
3. **Rank #3 — The Living Telegraph (AI Pen-Pal & Interactive Dispatch Stories):**
   *Why third:* Once basic listening and echoing click, conversational AI brings human-like connection — everyday friendly chat, Morse word games (*20 Questions*, *Word Chain*), and interactive micro-fiction (*Coastal Lighthouse*, *Polar Weather Outpost*, *Deep-Space Relay*) constrained to the user's unlocked letters and WPM, powered primarily by free-tier cloud BYOK keys (Gemini / Groq / OpenRouter) with local Ollama/LM Studio and offline bot support.
4. **Rank #4 — Signal Intercept (Arcade Wave-Defense Flow):**
   *Why fourth:* High-energy arcade pressure works best once 10+ characters are instinctive rather than fragile. Incoming acoustic signals drift across a console grid (longer Morse sequences move slower) with score multipliers for pure-ear (no visual hint) play — pushing learners effortlessly from 12 WPM toward 20+ WPM.

### High-Level Capability Horizons

| Horizon | Focus | Core Outcomes |
| :--- | :--- | :--- |
| **Horizon 1: Instrument & Adaptive Ear** | *Core Feel & Foundations* | Web-portable core + Tauri desktop shell (Windows & Linux), Dual Themes (*Cozy Vintage Console* default + *Minimalist Focus*), sub-5ms click-free Sidetone + Straight/Iambic Keyer, *Keybr*-meets-Koch Adaptive Academy with unlocked real words, and Signal Sandbox/Translator. |
| **Horizon 2: Daily Wire & Echo Groove** | *Content Abundance & Rhythm* | Ranked Mode #1 (*The Daily Wire* spoiler-masked stream) and Ranked Mode #2 (*Echo Groove* call-and-response rhythm game), plus WPM history, confusion heatmaps, streaks, and cozy ambient soundscapes. |
| **Horizon 3: The Living Telegraph & Arcade** | *AI Conversation & Speed Flow* | Ranked Mode #3 (Pluggable `ILLMProvider` prioritizing free-tier Cloud BYOK APIs + local Ollama/LM Studio + offline bot fallback, masked chat UI, interactive dispatch stories) and Ranked Mode #4 (*Signal Intercept* arcade wave defense). |
| **Horizon 4: Open Web & Hardware Lab** | *Community & Physical Craft* | One-click static Web / offline PWA deployment for anyone to learn in-browser, USB/HID physical paddle & straight-key adapter support (e.g., VBand/Vail serial/HID dongles), and an optional *Signal Lab* for decoding `.wav` audio recordings via WebAssembly/WebAudio DSP. |

---

## 5. Explicit Non-Goals (Keeping Focus Sharp)

Saying "no" (or "not until much later") protects DitDah from turning into bloated utility software:
- **No Mandatory Cloud Accounts or Paywalls:** Everything works offline-first out of the box.
- **No Video/Computer-Vision Optical Decoding Right Now:** Tracking flashing lights in `.mp4`/`.mkv` files is a neat computer-vision experiment, not something that helps a learner enjoy Morse code daily — and native FFmpeg/OpenCV dependencies would undermine lightweight Linux and Web portability.
- **No Mandatory Ham-Radio Jargon Gatekeeping:** Radio shorthand (`QTH`, `RST`, `73`) is available as an optional flavor later, never forced on beginners who just want to communicate in plain English.
- **No Dead "Coming Soon" Clutter:** Every visible screen in DitDah should feel complete, responsive, and rewarding today.
