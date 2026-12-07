# Changelog

All notable changes to DitDah are documented in this file.

## [0.2.0] - 2026-12-08

### Added
- **The Daily Wire (`src/core/curriculum/dailyWire.ts`, `src/components/modes/daily-wire/`):** Curated 30-dispatch stream across `curiosity`, `telegram`, `quote`, `riddle`, and `relay` categories, deterministic daily featured wire selection, unlocked-character filtering with adaptive starter dispatches, and Wordsworth word-gap playback controls.
- **Audio-First Masked Transcript (`src/components/shared/MaskedTranscript.tsx`):** Reusable spoiler-masked (`█`) word-by-word listening interface with exact/near-miss letter feedback, Replay Word, Peek Letter, Reveal Word, Reveal All, and post-decode notes.
- **Persistence (`src/store/`):** Persisted `daily-wire` module state, `dailyWireUnlockedOnly` filter preference, and backward-compatible `completedWireIds` tracking.

## [0.1.0] - 2026-12-08

### Added
- **Workspace & Platform Boundary:** Dual-target Vite + React 19 + TypeScript (strict) + Tailwind CSS + Vitest setup alongside a Tauri v2 desktop wrapper (`src-tauri/`), `IStorageAdapter` (IndexedDB + JSON backup/restore), `IShellAdapter`, and portable contracts (`ILLMProvider`, `IKeyerInputSource`, `ISignalDecoder`).
- **Dual Theme System:** `vintage-console` (warm slate, phosphor amber, signal emerald) and `minimalist-focus` (clean flat canvas) via `data-theme` CSS custom properties.
- **Morse Core (`src/core/morse/`):** ITU-R M.1677-1 dictionary, 40-character Koch sequence, 400+ word bitmask-indexed English lexicon, PARIS + ARRL Farnsworth + Wordsworth timing math, AST/timeline codec, and Straight (Adaptive/Strict) + Iambic (Mode A/B) `KeyerEngine`.
- **Audio Core (`src/core/audio/`):** Persistent-oscillator `SidetoneEngine` with 5 ms raised-cosine gain envelopes and receiver ambience, lookahead `SequenceScheduler`, and pure TypeScript 16-bit mono PCM `.wav` exporter.
- **Curriculum Core (`src/core/curriculum/`):** Adaptive Keybr-meets-Koch engine tracking per-character accuracy, EMA reaction latency, confidence scores, confusion pairs, and automatic real-word blending, plus curated Sandbox presets.
- **Core UI Modules:** The Desk Key (Signal Lamp, Timing Symmetry Gauge, 60 fps `<canvas>` Signal Ribbon), Adaptive Ear Academy (Sound-Before-Sight Copy drills, Transmit drills, Mastery Heatmap), and Signal Sandbox (bi-directional Text ↔ Morse composer, transport controls, `.wav` export).
