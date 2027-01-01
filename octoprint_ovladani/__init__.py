import re
import threading
import time

import octoprint.plugin
from octoprint.util import RepeatedTimer

TAG = "ovladani-fan"
MOTORY_TIMEOUT = 120    # s, DEFAULT_STEPPER_DEACTIVE_TIME v Marlinu
JAZYKY = ("en", "cs", "de", "sk", "pl", "fr", "es", "it", "nl", "da", "sv", "uk", "ru", "zh", "ja")
HF_VOLBY = (60, 70, 80, 100)  # ventilator hotendu v %, firmware dovoli 50-100 (M712)
FAN_MIN = 38            # 15 % z 255: pod touto hodnotou se ventilator neroztoci
RE_S = re.compile(r"\bS(\d+(?:\.\d+)?)", re.IGNORECASE)
RE_P = re.compile(r"\bP(\d+)", re.IGNORECASE)


class MojeOvladaniPlugin(octoprint.plugin.AssetPlugin,
                         octoprint.plugin.SettingsPlugin,
                         octoprint.plugin.SimpleApiPlugin,
                         octoprint.plugin.StartupPlugin,
                         octoprint.plugin.EventHandlerPlugin):

    def __init__(self):
        self._fan_orig = 0      # posledni hodnota ventilatoru z G-codu (0-255)
        self._fan_out = 0       # hodnota skutecne poslana do tiskarny (0-255)
        self._porty = None      # porty pri poslední kontrole (automaticke pripojeni)
        self._motory = None     # "drzi" / "volne" / None (nevime)
        self._motory_cas = 0    # kdy naposledy prikaz motory zapnul
        self._motory_posl = None
        self._casovac = None

    # ---------- nastaveni ----------
    def get_settings_defaults(self):
        return {"fan_factor": 100, "autoconnect": True, "hotend_fan": 100, "lang": "en"}

    def _factor(self):
        try:
            return max(0, min(200, int(self._settings.get_int(["fan_factor"]) or 100)))
        except Exception:
            return 100

    def _hotend_fan(self):
        try:
            return max(50, min(100, int(self._settings.get_int(["hotend_fan"]) or 100)))
        except Exception:
            return 100

    def _posli_hotend_fan(self):
        """Firmware po zapnuti pousti ventilator hotendu na 100 %, nastavime ulozenou hodnotu (M712)."""
        try:
            if self._printer.is_operational():
                self._printer.commands(["M712 S%d" % self._hotend_fan()])
        except Exception as e:
            self._logger.warning("Moje ovladani: M712 selhalo: %s", e)

    def on_after_startup(self):
        self._logger.info("Moje ovladani: nasobic ventilatoru %d %%", self._factor())
        self._casovac = RepeatedTimer(8.0, self._kontrola_pripojeni, run_first=False)
        self._casovac.start()

    # ---------- automaticke pripojeni po zapnuti tiskarny ----------
    def _stav(self):
        try:
            return self._printer.get_state_id()
        except Exception:
            return None

    def _porty_ted(self):
        try:
            opts = self._printer.get_connection_options() or {}
            return set(opts.get("ports") or []), opts
        except Exception:
            return set(), {}

    def _pripojit(self, duvod=""):
        """Pripojeni ve tvaru OctoPrintu 2.0 (konektor + parametry), se starym API jako zaloha."""
        porty, opts = self._porty_ted()
        stav = self._stav()
        if stav in ("ERROR",):
            # ve stavu Error OctoPrint nove pripojeni odmitne, nejdriv odpojit
            try:
                self._printer.disconnect()
            except Exception:
                pass
        port = sorted(porty)[0] if len(porty) == 1 else "AUTO"
        baud = opts.get("baudratePreference") or 0
        self._logger.info("Moje ovladani: pripojuji tiskarnu (%s) port=%s baud=%s", duvod, port, baud)
        try:
            self._printer.connect(connector="serial", parameters={"port": port, "baudrate": baud})
        except TypeError:
            self._printer.connect(port=port, baudrate=baud)

    def _kontrola_pripojeni(self):
        if self._stav_motoru() != self._motory_posl:
            self._posli_stav()
        try:
            if not self._settings.get_boolean(["autoconnect"]):
                return
            porty, _ = self._porty_ted()
            stav = self._stav()
            predtim = self._porty
            self._porty = porty
            odpojeno = stav in (None, "CLOSED", "CLOSED_WITH_ERROR", "ERROR", "OFFLINE", "NONE")
            if not odpojeno or not porty:
                return
            nove = porty - (predtim or set())
            # pripojit, kdyz se port nove objevil (tiskarna zapnuta), nebo pri startu OctoPrintu
            if predtim is None or nove:
                self._pripojit("nalezen port " + ", ".join(sorted(porty)))
        except Exception as e:
            self._logger.warning("Moje ovladani: automaticke pripojeni selhalo: %s", e)

    # ---------- start tisku: chlazeni, prutok a rychlost zpet na 100 % ----------
    def on_event(self, event, payload):
        if event == "Connected":
            self._motory = "volne"      # po pripojeni/resetu desky jsou motory vypnute
            self._posli_stav()
            # chvili pockat, az tiskarna odpovi na uvodni dotazy, pak ventilator hotendu
            t = threading.Timer(4.0, self._posli_hotend_fan)
            t.daemon = True
            t.start()
        elif event == "Disconnected":
            self._motory = None
            self._posli_stav()
        if event == "PrintStarted":
            self._settings.set_int(["fan_factor"], 100)
            self._settings.save()
            self._printer.commands(["M220 S100", "M221 S100", "M220", "M221"])
            self._posli_stav()

    # ---------- assety ----------
    def get_assets(self):
        return {"js": ["js/i18n.js", "js/klavesnice.js", "js/ovladani.js"], "css": ["css/ovladani.css"]}

    # ---------- nasobic ventilatoru: prepis kazdeho M106 z G-codu ----------
    def hook_queuing(self, comm, phase, cmd, cmd_type, gcode, subcode=None, tags=None, *args, **kwargs):
        if gcode != "M106":
            return None
        if tags and TAG in tags:
            return None
        p = RE_P.search(cmd)
        if p and p.group(1) != "0":
            return None  # jiny ventilator nez chlazeni tisku
        m = RE_S.search(cmd)
        orig = float(m.group(1)) if m else 255.0
        self._fan_orig = orig
        f = self._factor()
        new = self._min_fan(min(255.0, orig * f / 100.0))
        self._fan_out = new
        self._posli_stav()
        if new == int(round(orig)) and m:
            return None
        if m:
            return RE_S.sub("S%d" % new, cmd, count=1)
        return cmd + " S%d" % new

    @staticmethod
    def _min_fan(v):
        """Nenulovou hodnotu pod minimem zvedne na minimum (ventilator se jinak neroztoci)."""
        v = int(round(v))
        if 0 < v < FAN_MIN:
            return FAN_MIN
        return max(0, min(255, v))

    def hook_sent(self, comm, phase, cmd, cmd_type, gcode, *args, **kwargs):
        if gcode in ("M84", "M18"):
            osy = re.findall(r"\b([XYZE])\b", cmd.upper().split(";")[0][3:])
            if not osy or "X" in osy or "Y" in osy:
                self._motory = "volne"
                self._posli_stav()
        elif gcode == "M17" or gcode in ("G28", "G29", "G30") or \
                (gcode in ("G0", "G1", "G2", "G3") and re.search(r"\b[XY]-?[0-9.]", cmd.upper())):
            zmena = self._motory != "drzi"
            self._motory = "drzi"
            self._motory_cas = time.time()
            if zmena:
                self._posli_stav()
        if gcode == "M107":
            self._fan_orig = 0
            self._fan_out = 0
            self._posli_stav()

    def _stav_motoru(self):
        # Marlin po ~120 s necinnosti motory sam uvolni (mimo tisk), tiskarna to nehlasi
        if self._motory == "drzi" and time.time() - self._motory_cas > MOTORY_TIMEOUT:
            try:
                tiskne = self._printer.is_printing() or self._printer.is_paused()
            except Exception:
                tiskne = False
            if tiskne:
                self._motory_cas = time.time()
            else:
                self._motory = "volne"
        return self._motory

    def _posli_stav(self):
        self._motory_posl = self._stav_motoru()
        self._plugin_manager.send_plugin_message(self._identifier, {
            "motory": self._motory_posl,
            "fan_factor": self._factor(),
            "fan_orig": int(round(self._fan_orig * 100 / 255.0)),
            "fan_out": int(round(self._fan_out * 100 / 255.0)),
            "hotend_fan": self._hotend_fan(),
            "lang": self._settings.get(["lang"]) or "en",
        })

    # ---------- API pro panel ----------
    def get_api_commands(self):
        return {"fan_factor": ["value"], "stav": [], "pripojit": [], "fan_primo": ["value"], "hotend_fan": ["value"], "jazyk": ["value"]}

    def on_api_command(self, command, data):
        if command == "jazyk":
            v = str(data.get("value") or "en")[:5]
            if v in JAZYKY:
                self._settings.set(["lang"], v)
                self._settings.save()
                self._posli_stav()
            return None
        if command == "hotend_fan":
            try:
                v = max(50, min(100, int(data.get("value"))))
            except (TypeError, ValueError):
                return None
            self._settings.set_int(["hotend_fan"], v)
            self._settings.save()
            self._posli_hotend_fan()
            self._posli_stav()
            return None
        if command == "fan_primo":
            # ventilator na presnou hodnotu (napr. 25 % pri PID kalibraci), bez nasobice
            try:
                v = max(0, min(255, int(round(float(data.get("value", 0)) * 255 / 100.0))))
            except (TypeError, ValueError):
                return None
            self._printer.commands("M106 S%d" % v if v > 0 else "M107", tags={TAG})
            return None
        if command == "pripojit":
            try:
                self._pripojit("tlacitko v panelu")
            except Exception as e:
                self._logger.warning("Moje ovladani: pripojeni selhalo: %s", e)
            return None
        if command == "fan_factor":
            try:
                f = max(0, min(200, int(data.get("value"))))
            except Exception:
                return None
            self._settings.set_int(["fan_factor"], f)
            self._settings.save()
            # pokud ventilator bezi, hned prepocitat aktualni hodnotu
            if self._fan_orig > 0 and self._printer.is_operational():
                new = self._min_fan(min(255.0, self._fan_orig * f / 100.0))
                self._fan_out = new
                self._printer.commands("M106 S%d" % self._min_fan(new), tags={TAG})
        self._posli_stav()
        return None

    def is_api_protected(self):
        return True


__plugin_name__ = "Moje ovládání (My Controls)"
__plugin_description__ = "Touch-friendly control panel on the Control tab: temperatures, flow, speed, fan multiplier, babystep, filament, E-steps and PID wizards, Linear Advance, hotend fan (M712), power, auto-connect. 15 languages."
__plugin_version__ = "1.8.0"
__plugin_url__ = "https://github.com/Kazivalek/OctoPrint-MojeOvladani"
__plugin_author__ = "Kazivalek"
__plugin_license__ = "AGPLv3"
__plugin_pythoncompat__ = ">=3.7,<4"


def __plugin_load__():
    global __plugin_implementation__, __plugin_hooks__
    __plugin_implementation__ = MojeOvladaniPlugin()
    __plugin_hooks__ = {
        "octoprint.comm.protocol.gcode.queuing": __plugin_implementation__.hook_queuing,
        "octoprint.comm.protocol.gcode.sent": __plugin_implementation__.hook_sent,
    }
