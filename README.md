# Agy Home Companion

Lightweight, native-themed standalone companion plugin for **Google Antigravity 2.0** (`v2.5.2`).

Designed to sit cleanly alongside `agy-powertools` with **zero npm dependencies**, **zero binary patching**, and **100% native host theme inheritance**.

## Features

- **New Conversation Overview Card**
  - Clean `Overview | Models | Quotas` tabs with `All Projects` and `All / 30d / 7d` filters.
  - 6 local usage metric tiles (Sessions, Messages, Total Tokens, Active Days, Cache Hit Rate, Favorite Model) + 24-week activity heatmap tinted with your active Antigravity theme accent (`var(--primary)`).
  - Read-only mtime-cached reader of `agy-powertools` local usage & quota caches (survives Powertools updates untouched).
- **Interactive Gemini Cat Pixel Mascot**
  - Crisp `18x16 @ 2x` pixel-art Gemini Cat rendered at 20 fps with spring physics, live cursor eye tracking, and zero DPI seams.
  - **Live Typing Companion**: whips out a tilted glowing mini laptop and taps along smoothly while you type in the composer; stays parked calmly at the open laptop while draft text remains; closes the laptop when cleared or submitted.
  - **Working & Idle Life**: alternates between laptop coding and desktop monitor coding while the agent works, celebrates completion, alerts on pending approvals, takes gentle composer-rim strolls (auto-roam), naps when AFK, and reacts to clicks/tickles/drag-and-drop with synthesized Web Audio tactile SFX.
- **Decoupled Mini Habitat Prop**
  - Standalone pixel desk prop fixed independently on the composer rim (auto-cycles by local time: Morning Coffee, Mini Cactus, Evening Lantern, Desk Lamp, plus Warm Candle & Prism Crystal).
  - Positionable anywhere along the composer rim (`0%–100%`) from the **Home Companion** Aux Pane panel.

## Privacy & Safety

- **100% local & read-only data**: reads only local Powertools cache files (`usage-history-cache.json`, `quota-samples.json`) and stores UI preferences in `~/.gemini/antigravity/plugin_data/agy-home-companion/prefs.json`.
- **No external network calls, no telemetry, no credentials touched**.
- **No `app.asar` patching**: runs strictly as a standard Antigravity sidecar plugin scoped under `[data-agy-ext-root="agy-home-companion"]`.

## Requirements

- Google Antigravity 2.0 Desktop (Windows; Node.js available on `PATH`).
- Optional: `agy-powertools` installed for live usage & quota stats in the Overview card (the Gemini Cat mascot and Mini Habitat work even without Powertools).

## Quick Install (Windows PowerShell)

```powershell
git clone https://github.com/Alif-cmd/agy-home-companion.git
cd agy-home-companion
.\install.ps1
```

Then open **Plugins** in Antigravity (or restart Antigravity once) to load the **Home Companion** sidecar.

## Uninstall (Windows PowerShell)

```powershell
.\uninstall.ps1
```

## Mascot Controls

- **Click** (left / center / right): wink, pet heart/cheer/donut/fish reactions
- **Double-tap quickly**: tickle giggle reaction
- **Drag & drop**: pick up and drop on the composer rim, home card rim, or freely anywhere on screen
- **Double-click**: snap back to default composer position
- **Home Companion Panel** (Aux Pane): toggle Home Card, Mascot, Auto-Roam, Tactile SFX + volume, Mini Habitat style & live `0%–100%` position slider, and optional custom greeting name.

## License

MIT
