# My Controls (Moje ovládání) – touch panel for OctoPrint

🇬🇧 English | [🇨🇿 Česky](README.cs.md)

This plugin adds a clear panel with big buttons to the **Control** tab. It is made for a touch display next to the printer (Raspberry Pi + HDMI display), and works just as well on a PC or phone.

**15 languages:** English, Čeština, Deutsch, Slovenčina, Polski, Français, Español, Italiano, Nederlands, Dansk, Svenska, Українська, Русский, 中文, 日本語.

![Main panel](img/panel_en.png)

## Features

### Main panel
- **Nozzle and bed** – current temperature, set in steps of 1 / 5 / 10 °C, turn off. The colour shows the state: green = reached, orange = heating or cooling, red = off. While heating or cooling, the button fills with green from left to right as the temperature moves towards the target.
- **Cooling** – fan multiplier 0–200 % that rescales every `M106` from the G-code. The minimum is 15 % so the fan always spins up.
- **Flow and speed** – `M221` and `M220`.
- **Z offset** – babystep in 0.01 / 0.02 / 0.05 mm steps, and save.
- **Power** – turn the printer on and off (with the PSU Control plugin).
- **Motors** – the button follows the state ("Lock motors" / "Release motors X Y E").
- **At the start of every print** the multiplier, flow and speed are reset to 100 %.

### Printer settings
- **E-steps** – 5-step extruder calibration wizard (heat, 120 mm mark, extrude 100 mm, measure, save).
- **Filament** – load and unload lengths (`M603`) and Load / Unload buttons.
- **Hotend fan** – 60 / 70 / 80 / 100 %. The plugin sends the choice every time the printer connects. Requires firmware with the `M712` command.
- **Nozzle and bed PID** – tuning wizard with a progress bar. Save the new values, or discard them and restore the previous ones.
- **Linear Advance (K)** – set and save.
- **Overview from `M503`** – max. acceleration, speed, junction deviation, motor currents, driver mode (spreadCycle / stealthChop).
- **Language** – saved in OctoPrint and used on every device.

![Printer settings](img/settings_en.png)

### For a display at the printer
- **Auto-connect** – OctoPrint connects by itself when the printer is switched on.
- **Hide the OctoPrint connection panel** – show it any time with "OctoPrint connection ▸".
- **Hide the original OctoPrint controls** (jog, extruder, BLTouch) behind one button.
- **Touch mode** – one button enlarges icons and buttons, including the file list (print, delete…), and enables an on-screen keyboard. It is remembered per device, so your PC stays normal.
- **Without a connected printer** the panel only shows "Connect" and "Turn printer on".

![Touch mode – big icons](img/touch_files.png)

## Requirements
- OctoPrint 1.9 or newer (tested on **OctoPrint 2.0.3**), Python 3.7+.
- A printer running **Marlin**.
- Optional:
  - **PSU Control** plugin – the Power row,
  - firmware with the **`M712`** command – hotend fan setting. It is included in the [Ender-5 Plus – SKR Mini E3 V3](https://github.com/Kazivalek/Ender5Plus-SKR-Mini-E3-V3-Marlin) firmware.
- No other plugin (e.g. Custom Control Editor) is **needed**.

## Installation

### A) From URL (easiest)
1. OctoPrint → **Settings** (wrench icon) → **Plugin Manager** → **Get More…**
2. Paste into **…from URL**:
   ```
   https://github.com/Kazivalek/OctoPrint-MojeOvladani/archive/refs/heads/main.zip
   ```
3. Click **Install**. OctoPrint may ask for your password.
4. When done, **restart OctoPrint** and reload the page in your browser (Ctrl+F5).

### B) From a file
1. Download [OctoPrint-MojeOvladani.zip](OctoPrint-MojeOvladani.zip) (use **Download raw file** on the file page).
2. Plugin Manager → **Get More…** → **…from an uploaded file** → choose the zip → **Install**.
3. Restart OctoPrint and reload the page.

### After installation
- The panel is on the **Control** tab.
- Change the language in **Printer settings → Language** (default is English).
- On a touch display, turn on **Touch mode**.

**Updating** – same steps. The new version replaces the old one, settings are kept.

### Chinese and Japanese on a Raspberry Pi
If the browser on the printer display shows boxes instead of characters, install the font:
```
sudo apt install fonts-noto-cjk
```

## Translations
All texts are in [`octoprint_ovladani/static/js/i18n.js`](octoprint_ovladani/static/js/i18n.js). Czech and English are reviewed; the other languages have not been checked by native speakers. Corrections are welcome – send a Pull Request or open an Issue.

## License
AGPLv3 (same as OctoPrint).
