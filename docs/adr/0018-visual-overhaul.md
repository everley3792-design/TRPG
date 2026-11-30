# ADR-0018: Visual overhaul — design system, HUD and bottom navigation

* Status: accepted (0.17.0)
* Context: docs/UI_AUDIT.md

## Decision

1. **Semantic tokens derive from the palette.** Themes (core and mods) keep
   recolouring only the nine palette tokens; every semantic role is a
   `var()`/`color-mix()` of them. No theme format change, no mod breakage.
2. **One component library** (`src/ui/components.tsx`) and **one icon set**
   (`src/ui/icons.tsx`, inline SVG, no dependency). No emoji in the interface.
3. **Bottom navigation replaces, never stacks.** Each primary destination is
   opened with `from` = the last world screen, so the Android back button
   from any tab returns to the world and from the world asks to leave, as
   before. Overlays (sheets) register with a back stack the app's back
   handler asks first.
4. **The HUD is contextual:** world screen only; dialogue and combat hide
   both HUD and navigation (they are not interruptible by navigation).
5. **Preferences stay device-local** (`arcana.prefs.v1`, backward compatible:
   missing fields take defaults): haptics, HUD mode, line spacing, notice
   level; a fourth, smaller text size.
6. **No new dependencies.** Haptics use `navigator.vibrate` (Android WebView,
   `VIBRATE` permission) rather than a Capacitor plugin: one permission, no
   native code, silently absent elsewhere.

## Consequences

* Screens no longer need inline styles for spacing or type; 10 remain for
  computed widths and theme previews.
* The kernel, content schema and save schema are untouched by this release.
* Device behaviour (haptics, back with an open sheet) is unverified until a
  device run (TODO #1).
