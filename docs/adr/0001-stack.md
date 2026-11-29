# ADR-0001 — Technology stack

Date: 2026-11-29 · Status: Accepted

**Context.** Empty repository. Requirements: Android APK, offline-first,
menu-driven text/UI game, heavy simulation, SQLite persistence, deep modding,
mid/low-end devices, long-lived codebase.

**Decision.** TypeScript (strict) for all logic; Vite for build; Preact for UI;
Capacitor 8 for Android packaging; SQLite via sql.js (WASM); zod for schema
validation of commands, content and mods; Vitest for tests. All dependency
versions pinned exactly.

**Why.**
* A menu-driven game is a UI problem, not a rendering-engine problem: the web
  platform gives typography, layout, accessibility and animation for free.
* Preact: React's component model at ~4 kB, which matters on low-end devices.
* Capacitor keeps one codebase for Android and a browser dev/test target, and
  exposes native APIs (filesystem, lifecycle, back button) cleanly.
* zod gives one schema language for command payloads, content and mod
  manifests, with precise error messages for mod authors.

**Rejected.** Godot/Unity (heavier runtime and asset pipeline for a text-first
game, weaker text/UI ergonomics, modding JSON would still be needed); React
Native (UI renderer adds little here, harder WASM SQLite story); plain DOM
without a component library (unmaintainable at this UI scale).
