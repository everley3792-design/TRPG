# ADR-0003 — Kernel runs in a Web Worker

Date: 2026-11-29 · Status: Accepted

**Decision.** Simulation, database and content live in a dedicated module
worker. The UI thread talks to it through a typed message protocol
(`src/kernel/host/protocol.ts`). File I/O is proxied back to the UI thread
because Capacitor plugins are only available there.

**Why.** The brief forbids blocking DB work on the UI thread and expects
world simulation to scale; a worker makes that structural rather than a
matter of discipline. It also forces a clean boundary: the kernel cannot touch
the DOM.

**Consequences.** All engine calls are async; every request is serialised in
`GameEngine` so saves never interleave with actions. Module workers require
WebView ≥ Chrome 80 (min SDK 24 devices with updated WebView) — to be
verified on device.
