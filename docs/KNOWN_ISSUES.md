# Known Issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| K1 | APK has not been installed on any device or emulator (no KVM in the build container) | Android runtime behaviour (module worker, WASM, Filesystem, back button, lifecycle autosave) is **unverified on device** | TODO #1 |
| K2 | Save-list labels use a locale-neutral form (`Y1247 S1 D2 06:00`) | Cosmetic | Format from `worldMinute` with the calendar in the UI |
| K3 | Export/import exist in the engine API but have no UI | Players cannot yet move saves between devices | TODO #8 |
| K4 | The only gameplay screen is the developer-facing Foundation Harness | Intentional for Phase 0 | Replaced in Phase 1 |
| K5 | No settings screen (text size, reduced motion and language follow system preferences only) | Accessibility options limited | TODO #7 |
| K6 | Display fonts fall back to system serifs (no bundled font files) | Typography varies by device | Bundle a licensed OFL serif with Chinese coverage in Phase 10 (size budget) |
| K7 | App icon and splash are Capacitor defaults | Cosmetic | Original icon set before first shared build |
| K8 | `debug` APK only; no release signing configuration | Not distributable to stores | Release keystore handling when distribution is planned |
