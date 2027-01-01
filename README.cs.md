# Moje ovládání – dotykový panel pro OctoPrint

[🇬🇧 English](README.md) | 🇨🇿 Česky

Plugin přidá na záložku **Control** přehledný panel s velkými tlačítky. Hodí se na dotykový displej u tiskárny (Raspberry Pi + HDMI displej), ale stejně dobře na PC a telefon.

**15 jazyků:** English, Čeština, Deutsch, Slovenčina, Polski, Français, Español, Italiano, Nederlands, Dansk, Svenska, Українська, Русский, 中文, 日本語.

![Hlavní panel](img/panel_cs.png)

## Co umí

### Hlavní panel
- **Tryska a podložka** – aktuální teplota, nastavení po 1 / 5 / 10 °C a vypnutí. Barva ukazuje stav: zelená = dosaženo, oranžová = hřeje nebo chladne, červená = vypnuto. Při ohřevu i chlazení se tlačítko plní zelenou zleva doprava podle toho, jak se teplota blíží cíli.
- **Chlazení** – násobič ventilátoru 0–200 %, který přepočítá každý `M106` z G-codu. Minimum je 15 %, aby se ventilátor vždy roztočil.
- **Průtok a rychlost** – `M221` a `M220`.
- **Z-offset** – babystep po 0,01 / 0,02 / 0,05 mm a uložení.
- **Napájení** – zapnutí a vypnutí tiskárny (s pluginem PSU Control).
- **Motory** – tlačítko se mění podle stavu („Zamknout motory“ / „Uvolnit motory X Y E“).
- **Na začátku každého tisku** se násobič, průtok a rychlost vrátí na 100 %.

### Nastavení tiskárny
- **E-steps** – průvodce kalibrací extruderu v 5 krocích (ohřát, značka 120 mm, vytlačit 100 mm, změřit, uložit).
- **Filament** – délky zavedení a vysunutí (`M603`) a tlačítka Zasunout / Vysunout.
- **Ventilátor hotendu** – 60 / 70 / 80 / 100 %. Plugin volbu pošle po každém připojení tiskárny. Vyžaduje firmware s příkazem `M712`.
- **PID tryska a podložka** – průvodce kalibrací s ukazatelem průběhu. Nové hodnoty jde uložit, nebo zahodit a vrátit původní.
- **Linear Advance (K)** – nastavení a uložení.
- **Přehled z `M503`** – max. zrychlení, rychlost, junction deviation, proudy motorů, režim driverů (spreadCycle / stealthChop).
- **Jazyk** – volba se uloží v OctoPrintu a platí pro všechna zařízení.

![Nastavení tiskárny](img/settings_cs.png)

### Pro displej u tiskárny
- **Automatické připojení** – po zapnutí tiskárny se OctoPrint připojí sám.
- **Skrytí panelu připojení OctoPrintu** – tlačítkem „Připojení OctoPrint ▸“ ho jde kdykoli zobrazit.
- **Skrytí původního ovládání OctoPrintu** (posun os, extruder, BLTouch) pod jedno tlačítko.
- **Dotykový režim** – jedním tlačítkem zvětší ikony a tlačítka, i u souborů (tisk, smazat…), a zapne klávesnici na obrazovce. Volba se pamatuje pro každé zařízení zvlášť, takže PC zůstane normální.
- **Bez připojené tiskárny** panel ukáže jen „Připojit“ a „Zapnout tiskárnu“.

![Dotykový režim – velké ikony](img/touch_files.png)

## Požadavky
- OctoPrint 1.9 nebo novější (vyzkoušeno na **OctoPrint 2.0.3**), Python 3.7+.
- Tiskárna s firmwarem **Marlin**.
- Volitelně:
  - plugin **PSU Control** – řádek Napájení,
  - firmware s příkazem **`M712`** – nastavení ventilátoru hotendu. Je ve firmwaru [Ender-5 Plus – SKR Mini E3 V3](https://github.com/Kazivalek/Ender5Plus-SKR-Mini-E3-V3-Marlin).
- Jiný plugin (např. Custom Control Editor) **není potřeba**.

## Instalace

### A) Z adresy (nejjednodušší)
1. OctoPrint → **Nastavení** (klíč nahoře) → **Plugin Manager** → **Get More…**
2. Do pole **…from URL** vlož:
   ```
   https://github.com/Kazivalek/OctoPrint-MojeOvladani/archive/refs/heads/main.zip
   ```
3. Klikni na **Install**. OctoPrint si může vyžádat heslo.
4. Po dokončení **restartuj OctoPrint** a obnov stránku v prohlížeči (Ctrl+F5).

### B) Ze souboru
1. Stáhni [OctoPrint-MojeOvladani.zip](OctoPrint-MojeOvladani.zip) (na stránce souboru tlačítko **Download raw file**).
2. Plugin Manager → **Get More…** → **…from an uploaded file** → vyber zip → **Install**.
3. Restartuj OctoPrint a obnov stránku.

### Po instalaci
- Panel je na záložce **Control**.
- Jazyk změníš v **Printer settings → Language** (výchozí je angličtina).
- Na dotykovém displeji zapni **Touch mode**.

**Aktualizace** – stejným postupem. Nová verze přepíše starou, nastavení zůstane.

### Čínština a japonština na Raspberry Pi
Pokud prohlížeč na displeji u tiskárny ukazuje místo znaků čtverečky, doinstaluj písmo:
```
sudo apt install fonts-noto-cjk
```

## Překlady
Texty jsou v souboru [`octoprint_ovladani/static/js/i18n.js`](octoprint_ovladani/static/js/i18n.js). Čeština a angličtina jsou zkontrolované, ostatní jazyky nekontroloval rodilý mluvčí. Opravy jsou vítané – pošli Pull Request nebo Issue.

## Licence
AGPLv3 (stejně jako OctoPrint).
