# DitDah

A cross-platform (**Web-Core, Native-Shell**) Morse code studio instrument, adaptive ear academy, and practice suite.

## Core Modules

- **Desk Key:** Direct sub-2 ms keyboard/pointer capture, adaptive & strict Straight Key modes, Iambic Mode A & B paddles with squeeze memory, real-time Signal Lamp, Timing Symmetry Gauge, and 60 fps `<canvas>` Signal Ribbon.
- **Ear Academy:** *Keybr*-meets-Koch adaptive trainer with **Sound-Before-Sight** listening drills (visual dot/dash hints hidden by default), reaction-latency & confusion tracking, automatic real-word unlocks from a bitmask-indexed English lexicon, Transmit drills, and an interactive Koch Mastery Heatmap.
- **Daily Wire:** Audio-first spoiler-masked (`█`) stream of curiosities, historical telegrams, quotes, riddles, and relay dispatches with unlocked-letter filtering and word-by-word copy decoding.
- **Signal Sandbox:** Bi-directional Plain Text ↔ Morse Code composer, hardware-clock lookahead `SequenceScheduler` transport controls, and one-click 16-bit PCM `.wav` audio export.
- **Dual Themes:** Switchable in one click between **Vintage Console** (`vintage-console`) and **Minimalist Focus** (`minimalist-focus`), paired with configurable sidetone pitch (`400–900 Hz`), timbre (`Sine`, `Warm Tube`, `Soft Square`), and optional receiver ambience.

## Architecture

- `src/core/`: Framework-agnostic TypeScript engines (`morse/`, `audio/`, `curriculum/`, `contracts/`).
- `src/platform/`: Runtime boundary (`IStorageAdapter` & `IShellAdapter`) separating Web (`IndexedDB` + JSON export/import) and Tauri v2 (`src-tauri/`) with zero direct `@tauri-apps/*` coupling in application or core code.
- `src/store/` & `src/audio/runtime.ts`: Zustand UI/progress stores and imperative audio/keyer singleton kept off the real-time audio hot path.

## Quickstart

```powershell
pnpm install
pnpm dev         # Launch local Vite dev server
pnpm test        # Run Vitest unit suite
pnpm typecheck   # Strict TypeScript check
pnpm build       # Production static web bundle (dist/)
```

## Documentation

- [Product Vision](docs/VISION.md)
- [Technical & Product Proposal](docs/PROPOSAL.md)
- [Changelog](CHANGELOG.md)
