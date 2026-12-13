# Agy Home Companion

Lightweight, native-themed standalone companion plugin for **Google Antigravity 2.0** (`v2.5.2`).

Designed to sit cleanly alongside `agy-powertools` with **zero npm dependencies**, **zero binary patching**, and **100% native host theme inheritance**.

## Gemini Cat Animation Showcase

<table>
  <tr>
    <td align="center">
      <img src="assets/anim-typing.gif" width="192" alt="Live Typing Companion" /><br />
      <strong>Live Typing</strong><br />
      <sub>Taps mini laptop as you type</sub>
    </td>
    <td align="center">
      <img src="assets/anim-draft.gif" width="192" alt="Draft Standby" /><br />
      <strong>Draft Standby</strong><br />
      <sub>Stays at open laptop while draft exists</sub>
    </td>
    <td align="center">
      <img src="assets/anim-coding.gif" width="192" alt="Desktop Coding" /><br />
      <strong>Agent Coding</strong><br />
      <sub>Monitor + keyboard coding while working</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="assets/anim-celebrate.gif" width="192" alt="Task Complete" /><br />
      <strong>Task Complete</strong><br />
      <sub>Celebrates with chime &amp; check badge</sub>
    </td>
    <td align="center">
      <img src="assets/anim-approval.gif" width="192" alt="Approval Alert" /><br />
      <strong>Approval Alert</strong><br />
      <sub>Flags pending tool/command approvals</sub>
    </td>
    <td align="center">
      <img src="assets/anim-sleep.gif" width="192" alt="Sleeping" /><br />
      <strong>Sleeping (AFK)</strong><br />
      <sub>Cozy loaf + nightcap after idle</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="assets/anim-pet.gif" width="192" alt="Pet & Tickle" /><br />
      <strong>Pet &amp; Tickle</strong><br />
      <sub>Click left/right to wink, double-tap to tickle</sub>
    </td>
    <td align="center">
      <img src="assets/anim-roam.gif" width="192" alt="Auto-Roam Stroll" /><br />
      <strong>Auto-Roam</strong><br />
      <sub>Takes gentle strolls along the composer</sub>
    </td>
    <td align="center">
      <img src="assets/anim-drag.gif" width="192" alt="Drag & Drop" /><br />
      <strong>Drag &amp; Drop</strong><br />
      <sub>Dangles mid-air, snaps to rim or drops freely</sub>
    </td>
  </tr>
</table>

## Mini Habitat Props

Standalone desk prop fixed independently on the composer rim — auto-cycles by local time of day (**Coffee**, **Cactus**, **Lantern**, **Lamp**) or manually switched (**Candle**, **Crystal**), with live `0%–100%` horizontal positioning:

<p align="center">
  <img src="assets/anim-habitats.gif" width="672" alt="Mini Habitat Props: Coffee, Cactus, Lantern, Lamp, Candle, Crystal" />
</p>

## Home Companion Side Panel

Configure every toggle, Tactile SFX volume, Mini Habitat style & live position slider, and optional custom greeting directly inside Antigravity's native Aux Pane:

<p align="center">
  <img src="assets/side-panel.png" width="420" alt="Agy Home Companion Side Panel Settings" />
</p>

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
  - Standalone pixel desk prop fixed independently on the composer rim (auto-cycles by local time or manually set).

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

## Inspiration & Credits

This plugin is an independent, clean-room implementation built from scratch for Google Antigravity 2.0, inspired by awesome community projects:

- **agy-powertools** — Community Extension scoping pattern (`data-agy-ext-root`) and local usage/quota cache format.
- **Obsidian Prism** — inspiration for the New Conversation overview card layout and composer pixel mascot concept.
- **dsh-go (Deepy)** — inspiration for pixel coding props, status badges, and lively companion personality.

## License

MIT
