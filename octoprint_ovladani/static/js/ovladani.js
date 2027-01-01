/*
 * Moje ovladani - dotykovy panel na zalozce Control
 * Sloupce: nazev | aktualni hodnota | 3x minus | stred | 3x plus | posledni tlacitko
 */
$(function () {
    function MojeOvladaniViewModel(parameters) {
        var self = this;
        self.temp = parameters[0];
        self.state = parameters[1];

        var LANG = (function () { try { return localStorage.getItem("mo-lang") || "en"; } catch (e) { return "en"; } })();
        function T(k) {
            var I = window.MO_I18N, s = k;
            if (LANG !== "cs" && I && I.t[k]) { var i = I.kody.indexOf(LANG); if (i >= 0 && I.t[k][i]) s = I.t[k][i]; }
            for (var a = 1; a < arguments.length; a++) s = s.split("{" + (a - 1) + "}").join(arguments[a]);
            return s;
        }
        var TOLERANCE = 2;     // +-°C = "u cile"
        var NECHAT_MS = 15000; // po rucni zmene se hodnota 15 s neprepisuje hodnotou z tiskarny
        var MIN_EXTRUZE = 170; // pod touto teplotou trysky nejde zasunout/vysunout filament

        var RADKY = {
            tryska:   { typ: "teplota", nazev: T("TRYSKA"),     gcode: "M104", min: 170, max: 300, vychozi: 170, kroky: [10, 5, 1] },
            deska:    { typ: "teplota", nazev: T("DESKA"),      gcode: "M140", min: 40,  max: 110, vychozi: 50,  kroky: [10, 5, 1] },
            ventilator: { typ: "fan",   nazev: T("CHLAZENÍ"), min: 0,   max: 200, vychozi: 100, kroky: [null, 10, 5] },
            prutok:   { typ: "faktor",  nazev: T("PRŮTOK"),     gcode: "M221", min: 50,  max: 150, vychozi: 100, kroky: [null, null, 1] },
            rychlost: { typ: "faktor",  nazev: T("RYCHLOST"),   gcode: "M220", min: 10,  max: 300, vychozi: 100, kroky: [null, null, 5] },
            z:        { typ: "z",       nazev: T("Z-OFFSET"),   min: -5,  max: 5,   vychozi: 0,   kroky: [0.05, 0.02, 0.01] },
            k:        { typ: "k",       nazev: "K",          gcode: "M900", min: 0, max: 2,   vychozi: 0,   kroky: [null, null, 0.01] }
        };
        var H = {};
        Object.keys(RADKY).forEach(function (k) {
            H[k] = { val: RADKY[k].vychozi, akt: null, cil: 0, sahnuto: 0 };
        });
        H.z.celkem = 0;      // soucet babystepu od nacteni stranky
        H.z.offset = null;   // Z offset sondy z M851
        H.ventilator.vystup = null; // skutecny vykon ventilatoru v %
        var psu = { dostupne: false, zapnuto: null };
        var motory = null;   // "drzi" / "volne" / null
        var FIL = { l: { val: 60, akt: null }, u: { val: 90, akt: null }, sahnuto: false };
        var KAL = { krok: 1, teplota: 230, e: null, vstup: "", hotovo: false, start: 0, novaE: null, vytlaceno: null };
        var HF = { ulozeno: 100, akt: null, volby: [60, 70, 80, 100] };
        var NAST = { pid_t: null, pid_d: null, acc: null, rych: null, jd: null, proud: {}, stealth: null };
        var PID = { cil: "tryska", teplota: { tryska: 230, deska: 70 }, stav: "priprava", cyklus: 0, novy: null, stary: null, zprava: "" };
        var CYKLY = 8;
        var titulHlavni = null;
        var POHLEDY = { hlavni: T("Moje ovládání"), nastaveni: T("Nastavení tiskárny"), filament: T("Délky filamentu"),
                        kalibrace: T("Kalibrace extruderu"), pid: T("Kalibrace PID") };

        function zobraz(pohled) {
            $("#mo-v-hlavni").toggle(pohled === "hlavni");
            $("#mo-v-filament").toggle(pohled === "filament");
            $("#mo-v-kalibrace").toggle(pohled === "kalibrace");
            $("#mo-v-nastaveni").toggle(pohled === "nastaveni");
            $("#mo-v-pid").toggle(pohled === "pid");
            if (pohled === "nastaveni") posli("M503");
            if (pohled === "pid") kreslitPid();
            if (titulHlavni) titulHlavni.text(POHLEDY[pohled]);
            if (pohled === "filament") { FIL.sahnuto = false; posli("M503"); }
            if (pohled === "kalibrace") { KAL.krok = 1; KAL.vstup = ""; KAL.hotovo = false; posli("M503"); kreslitKalibraci(); }
            vykresli();
        }

        // ----- nastaveni filamentu -----
        function filamentPohled() {
            var g = $("<div class='mo-grid' id='mo-v-filament'></div>");
            [["l", T("ZASUNUTÍ")], ["u", T("VYSUNUTÍ")]].forEach(function (x) {
                var k = x[0];
                g.append($("<span class='mo-nazev'></span>").text(x[1]), $("<span class='mo-akt'></span>").attr("id", "mo-fil-akt-" + k));
                [-10, -5, -1].forEach(function (d) { g.append(btn(String(d).replace("-", "−"), "", function () { filZmen(k, d); })); });
                g.append(btn("", "mo-set", function () {}).attr("id", "mo-fil-set-" + k));
                [1, 5, 10].forEach(function (d) { g.append(btn("+" + d, "", function () { filZmen(k, d); })); });
                g.append(prazdna());
            });
            g.append($("<span class='mo-nazev'></span>").text(T("EXTRUDER")), $("<span class='mo-akt' id='mo-fil-e'></span>"));
            g.append(btn(T("Kalibrace extruderu (E-steps) ▸"), "mo-blue", function () { if (!tiskne()) zobraz("kalibrace"); })
                .attr("id", "mo-kal-start").css("grid-column", "3 / 11"));
            g.append(prazdna(), prazdna());
            g.append(btn(T("Uložit délky"), "mo-green", function () {
                posli("M603 L" + FIL.l.val + " U" + FIL.u.val); posli("M500"); posli("M503");
                zobraz("nastaveni");
            }).attr("id", "mo-fil-ulozit").css("grid-column", "3 / 7"));
            g.append(btn(T("Zpět"), "", function () { zobraz("nastaveni"); }).css("grid-column", "7 / 11"));
            return g;
        }
        function filZmen(k, d) { FIL[k].val = omez(FIL[k].val + d, 50, 150); FIL.sahnuto = true; vykresli(); }

        // ----- nastaveni tiskarny (prehled z M503) -----
        function nastaveniPohled() {
            var g = $("<div class='mo-nast' id='mo-v-nastaveni'></div>");
            var radekN = function (nazev, id, prave) {
                var r = $("<div class='mo-nr'></div>");
                r.append($("<span class='mo-nn'></span>").text(nazev), $("<span class='mo-nv'></span>").attr("id", id));
                r.append($("<span class='mo-np'></span>").append(prave || ""));
                return r;
            };
            var poznamka = function (t) { return $("<span class='mo-mala'></span>").text(t); };
            var sk = function () { return $("<div class='mo-nsk'></div>"); };

            var s1 = sk();
            s1.append(radekN("E-steps", "mo-n-e", btn(T("Kalibrace ▸"), "mo-blue", function () { if (!tiskne()) zobraz("kalibrace"); }).attr("id", "mo-n-kal-e")));
            g.append(s1);

            var s2 = sk();
            s2.append(radekN(T("Filament"), "mo-n-fil", btn(T("Délky ▸"), "mo-blue", function () { zobraz("filament"); })));
            var zv = $("<div class='mo-nr'></div>").append($("<span class='mo-nn'></span>"),
                $("<span class='mo-nv mo-mala' id='mo-akt-filament'></span>"));
            zv.append($("<span class='mo-np mo-np2'></span>").append(
                btn(T("Zasunout"), "", function () { posli("M701"); }).attr("id", "mo-zasunout"),
                btn(T("Vysunout"), "", function () { posli("M702"); }).attr("id", "mo-vysunout")));
            s2.append(zv);
            g.append(s2);

            var sHf = sk();
            var hf = $("<span class='mo-hf'></span>");
            HF.volby.forEach(function (p) {
                hf.append(btn(p + " %", "", function () {
                    HF.ulozeno = p;
                    OctoPrint.simpleApiCommand("ovladani", "hotend_fan", { value: p });
                    vykresli();
                }).attr("id", "mo-hf-" + p));
            });
            sHf.append(radekN(T("Ventilátor hotendu"), "mo-n-hf", hf));
            g.append(sHf);

            var s3 = sk();
            s3.append(radekN(T("PID tryska"), "mo-n-pidt", btn(T("Kalibrace ▸"), "mo-blue", function () { pidOtevri("tryska"); }).attr("id", "mo-n-kal-pidt")));
            s3.append(radekN(T("PID deska"), "mo-n-pidd", btn(T("Kalibrace ▸"), "mo-blue", function () { pidOtevri("deska"); }).attr("id", "mo-n-kal-pidd")));
            g.append(s3);

            var s4 = sk();
            s4.append(radekN(T("Z-offset sondy"), "mo-n-z", poznamka(T("ladí se babystepem v hlavním panelu"))));
            var la = $("<div class='mo-la'></div>").append(
                btn("−0.01", "mo-k", function () { zmen("k", -0.01); }),
                btn("", "mo-set mo-k", function () { nastav("k"); }).attr("id", "mo-set-k"),
                btn("+0.01", "mo-k", function () { zmen("k", 0.01); }),
                btn(T("Uložit"), "mo-k", function () { posli("M500"); posli("M900"); }));
            s4.append(radekN("Linear Advance", "mo-akt-k", la));
            g.append(s4);

            var s5 = sk();
            s5.append(radekN(T("Max. zrychlení"), "mo-n-acc"), radekN(T("Max. rychlost"), "mo-n-rych"),
                      radekN(T("Odchylka v rohu"), "mo-n-jd"), radekN(T("Proud motorů"), "mo-n-proud"),
                      radekN(T("Drivery"), "mo-n-drv"));
            g.append(s5);

            var sJ = sk(), I = window.MO_I18N || { jazyky: [["en", "English"]], kody: [] };
            var nazevJ = function (kod) { var n = kod; I.jazyky.forEach(function (j) { if (j[0] === kod) n = j[1]; }); return n; };
            var seznam = $("<div class='mo-jazyky'></div>").hide();
            I.jazyky.forEach(function (j) {
                seznam.append(btn(j[1], j[0] === LANG ? "mo-green" : "", function () {
                    OctoPrint.simpleApiCommand("ovladani", "jazyk", { value: j[0] });
                    try { localStorage.setItem("mo-lang", j[0]); } catch (e) {}
                    location.reload();
                }));
            });
            sJ.append(radekN(T("Jazyk") + (LANG === "en" ? "" : " / Language"), "mo-n-jazyk",
                btn(nazevJ(LANG) + " ▸", "mo-blue", function () { seznam.toggle(); })));
            sJ.append(seznam);
            g.append(sJ);

            g.append($("<div class='mo-tlac2'></div>").append(
                btn(T("Načíst znovu"), "", function () { posli("M503"); }).attr("id", "mo-n-nacti"),
                btn(T("Zpět"), "", function () { zobraz("hlavni"); })));
            return g;
        }

        function vykresliNastaveni(on, tisk) {
            var t = function (id, v) { $("#" + id).text(v === null || v === undefined || v === "" ? "--" : v); };
            t("mo-n-e", KAL.e === null ? null : T("{0} kroků/mm", KAL.e.toFixed(2)));
            t("mo-n-fil", FIL.l.akt === null ? null : T("zasunutí {0} / vysunutí {1} mm", FIL.l.akt, FIL.u.akt));
            var pid = function (x) { return x ? "P " + x.p.toFixed(2) + " · I " + x.i.toFixed(2) + " · D " + x.d.toFixed(2) : null; };
            t("mo-n-pidt", pid(NAST.pid_t));
            t("mo-n-pidd", pid(NAST.pid_d));
            t("mo-n-z", H.z.offset === null ? null : H.z.offset.toFixed(2).replace("-", "−") + " mm");
            var osy = function (o, j) {
                if (!o) return null;
                return ["X", "Y", "Z", "E"].filter(function (a) { return o[a] !== undefined; })
                    .map(function (a) { return a + " " + o[a]; }).join(" · ") + " " + j;
            };
            t("mo-n-acc", osy(NAST.acc, "mm/s²"));
            t("mo-n-rych", osy(NAST.rych, "mm/s"));
            t("mo-n-jd", NAST.jd === null ? null : NAST.jd.toFixed(3) + " mm");
            t("mo-n-proud", Object.keys(NAST.proud).length ? osy(NAST.proud, "mA") : null);
            if (NAST.stealth === null) t("mo-n-drv", null);
            else {
                var sc = ["X", "Y", "Z", "E"].filter(function (a) { return NAST.stealth.indexOf(a) < 0; });
                var txt = [];
                if (sc.length) txt.push("spreadCycle (" + sc.join(" ") + ")");
                if (NAST.stealth.length) txt.push("stealthChop (" + NAST.stealth.join(" ") + ")");
                t("mo-n-drv", txt.join(" · "));
            }
            var delkyOk = FIL.l.akt !== null && FIL.l.akt >= 50 && FIL.l.akt <= 150 && FIL.u.akt >= 50 && FIL.u.akt <= 150;
            var horka = H.tryska.akt !== null && H.tryska.akt >= MIN_EXTRUZE - 2;
            $("#mo-zasunout, #mo-vysunout").prop("disabled", !on || tisk || !horka || !delkyOk);
            $("#mo-akt-filament").text(FIL.l.akt === null ? "" : (!delkyOk ? T("nejdřív nastav délky (50–150 mm)") : (horka ? "" : T("nahřát trysku"))));
            $("#mo-n-kal-e, #mo-n-kal-pidt, #mo-n-kal-pidd").prop("disabled", !on || tisk);
            $("#mo-n-nacti").prop("disabled", !on);
            t("mo-n-hf", HF.akt === null ? T("volba {0} %", HF.ulozeno) : T("běží {0} % · volba {1} %", HF.akt, HF.ulozeno));
            HF.volby.forEach(function (p) {
                var b = $("#mo-hf-" + p).removeClass("mo-green mo-orange");
                if (p === HF.ulozeno) b.addClass(HF.akt === null || HF.akt === p ? "mo-green" : "mo-orange");
            });
        }

        // ----- PID kalibrace -----
        function pidOtevri(cil) {
            if (tiskne()) return;
            PID.cil = cil; PID.stav = "priprava"; PID.cyklus = 0; PID.novy = null; PID.zprava = "";
            PID.stary = cil === "tryska" ? NAST.pid_t : NAST.pid_d;
            zobraz("pid");
        }
        function pidT(d) {
            var mez = PID.cil === "tryska" ? [170, 260] : [40, 100];
            PID.teplota[PID.cil] = omez(PID.teplota[PID.cil] + d, mez[0], mez[1]);
            kreslitPid();
        }
        function pidStart() {
            var tryska = PID.cil === "tryska", t = PID.teplota[PID.cil];
            PID.stav = "bezi"; PID.cyklus = 0; PID.novy = null; PID.start = Date.now();
            if (tryska) OctoPrint.simpleApiCommand("ovladani", "fan_primo", { value: 25 });
            posli("M303 " + (tryska ? "E0" : "E-1") + " S" + t + " C" + CYKLY + " U1");
            kreslitPid();
        }
        function pidKonec() {
            if (PID.cil === "tryska") { posli("M104 S0"); OctoPrint.simpleApiCommand("ovladani", "fan_primo", { value: 0 }); }
            else posli("M140 S0");
        }
        function pidGcode(x) {
            return (PID.cil === "tryska" ? "M301" : "M304") + " P" + x.p.toFixed(2) + " I" + x.i.toFixed(2) + " D" + x.d.toFixed(2);
        }
        function kreslitPid() {
            var box = $("#mo-v-pid").empty();
            var tryska = PID.cil === "tryska";
            var hl = $("<div class='mo-krok'></div>");
            box.append(hl);
            if (PID.stav === "priprava") {
                hl.text(tryska ? T("PID trysky · tiskárna bude {0}× ohřívat a chladnout, trvá to asi {1} minut.", CYKLY, "5") : T("PID desky · tiskárna bude {0}× ohřívat a chladnout, trvá to asi {1} minut.", CYKLY, "10–15"));
                var g = $("<div class='mo-pidt'></div>");
                g.append(btn("−10", "", function () { pidT(-10); }), btn("−5", "", function () { pidT(-5); }),
                         btn(PID.teplota[PID.cil] + " °C", "mo-set", function () {}),
                         btn("+5", "", function () { pidT(5); }), btn("+10", "", function () { pidT(10); }));
                box.append(g);
                box.append($("<div class='mo-krok'></div>").text(tryska ?
                    T("Teplota jako při tisku. Ventilátor poběží na 25 %, jako při tisku.") :
                    T("Teplota desky jako při tisku. Na desku nic nepokládej.")));
                box.append($("<div class='mo-tlac2'></div>").append(
                    btn(T("Spustit kalibraci ▸"), "mo-blue", pidStart), btn(T("Zpět"), "", function () { zobraz("nastaveni"); })));
            } else if (PID.stav === "bezi") {
                hl.text(T(tryska ? "Probíhá kalibrace PID trysky · cyklus {0} / {1}" : "Probíhá kalibrace PID desky · cyklus {0} / {1}", Math.min(PID.cyklus, CYKLY), CYKLY));
                var bar = $("<div class='mo-bar'><div id='mo-pid-bar'></div></div>");
                box.append(bar, $("<div class='mo-krok' id='mo-pid-info'></div>"));
                box.append($("<div class='mo-tlac2'></div>").append(
                    $("<span></span>"),
                    btn(T("Zrušit"), "", function () { posli("M108"); pidKonec(); PID.stav = "priprava"; kreslitPid(); })));
                vykresliPid();
            } else if (PID.stav === "hotovo") {
                hl.text(T(tryska ? "Kalibrace PID trysky dokončena. Nové hodnoty už tiskárna používá." : "Kalibrace PID desky dokončena. Nové hodnoty už tiskárna používá."));
                var f = function (x) { return x ? "P " + x.p.toFixed(2) + " · I " + x.i.toFixed(2) + " · D " + x.d.toFixed(2) : "--"; };
                var tab = $("<div class='mo-nast'></div>");
                [[T("Původní"), PID.stary], [T("Nové"), PID.novy]].forEach(function (r) {
                    tab.append($("<div class='mo-nr'></div>").append($("<span class='mo-nn'></span>").text(r[0]),
                        $("<span class='mo-nv'></span>").text(f(r[1])), $("<span class='mo-np'></span>")));
                });
                box.append(tab);
                box.append($("<div class='mo-tlac3'></div>").append(
                    btn(T("Uložit"), "mo-green", function () { posli("M500"); posli("M503"); zobraz("nastaveni"); }),
                    btn(T("Zahodit"), "", function () {
                        if (PID.stary) posli(pidGcode(PID.stary));
                        posli("M503"); zobraz("nastaveni");
                    })));
            } else {
                hl.text(T("Kalibrace se nepovedla: {0}. Původní hodnoty zůstaly.", PID.zprava || T("neznámá chyba")));
                box.append($("<div class='mo-tlac2'></div>").append(
                    btn(T("Zkusit znovu"), "mo-blue", function () { PID.stav = "priprava"; kreslitPid(); }),
                    btn(T("Zpět"), "", function () { zobraz("nastaveni"); })));
            }
        }
        function vykresliPid() {
            if (PID.stav !== "bezi") return;
            var odhad = PID.cil === "tryska" ? 300 : 720;         // s
            var casove = Math.min(0.95, (Date.now() - PID.start) / 1000 / odhad);
            var p = Math.max(casove * 0.5, PID.cyklus / CYKLY);
            $("#mo-pid-bar").css("width", Math.round(Math.min(p, 1) * 100) + "%");
            var h = PID.cil === "tryska" ? H.tryska : H.deska;
            $("#mo-pid-info").text(T("Teplota {0} °C · cíl {1} °C. Nech tiskárnu v klidu.", h.akt === null ? "--" : h.akt.toFixed(1), PID.teplota[PID.cil]));
            $("#mo-v-pid .mo-krok").first().text(T(PID.cil === "tryska" ? "Probíhá kalibrace PID trysky · cyklus {0} / {1}" : "Probíhá kalibrace PID desky · cyklus {0} / {1}", Math.min(PID.cyklus, CYKLY), CYKLY));
        }
        function pidRadek(line) {
            if (PID.stav !== "bezi") return;
            var m;
            var c = line.match(/PID Cycles\s+(\d+)\s*\/\s*(\d+)/);
            if (c) PID.cyklus = Math.max(PID.cyklus, parseInt(c[1], 10));
            else if (/bias:/.test(line)) PID.cyklus++;
            if (!PID.novy) PID.novy = {};
            if ((m = line.match(/DEFAULT_(?:bed)?Kp\s+([0-9.]+)/))) PID.novy.p = parseFloat(m[1]);
            if ((m = line.match(/DEFAULT_(?:bed)?Ki\s+([0-9.]+)/))) PID.novy.i = parseFloat(m[1]);
            if ((m = line.match(/DEFAULT_(?:bed)?Kd\s+([0-9.]+)/))) {
                PID.novy.d = parseFloat(m[1]);
                if (PID.novy.p !== undefined && PID.novy.i !== undefined) { PID.stav = "hotovo"; pidKonec(); posli("M503"); kreslitPid(); }
            }
            if ((m = line.match(/PID Autotune failed!?\s*(.*)/i))) {
                PID.stav = "chyba"; PID.novy = null;
                PID.zprava = /high/i.test(m[1]) ? T("teplota příliš vysoká") : (/timeout/i.test(m[1]) ? T("vypršel čas") : (/bad/i.test(m[1]) ? T("špatné číslo extruderu") : (m[1] || "")));
                pidKonec(); kreslitPid();
            }
        }

        // ----- pruvodce kalibraci extruderu -----
        function kreslitKalibraci() {
            var box = $("#mo-v-kalibrace").empty();
            var e = KAL.e === null ? "--" : KAL.e.toFixed(2);
            var krokTxt = function (t) { return $("<div class='mo-krok'></div>").text(T("Krok {0} / 5", KAL.krok) + (t ? " · " + t : "")); };
            var zrusit = btn(T("Zrušit"), "", function () { zobraz("nastaveni"); });
            var dva = function (hlavni) { return $("<div class='mo-tlac2'></div>").append(hlavni, zrusit); };

            if (KAL.krok === 1) {
                box.append(krokTxt(T("aktuální E = {0} kroků/mm", e)));
                box.append($("<div class='mo-txt'></div>").text(T("Ohřej trysku na teplotu tisku. Filament musí být při měření roztavený.")));
                var g = $("<div class='mo-grid'></div>");
                g.append($("<span class='mo-nazev'></span>").text(T("TRYSKA")), $("<span class='mo-akt mo-kal-akt'></span>"), prazdna());
                g.append(btn("−10", "", function () { kalT(-10); }), btn("−5", "", function () { kalT(-5); }));
                g.append(btn(KAL.teplota + " °C", "mo-set", function () {}));
                g.append(btn("+5", "", function () { kalT(5); }), btn("+10", "", function () { kalT(10); }), prazdna(), prazdna());
                box.append(g);
                box.append(dva(btn(T("Ohřát a pokračovat ▸"), "mo-blue", function () {
                    posli("M104 S" + KAL.teplota); KAL.krok = 2; kreslitKalibraci();
                })));
            } else if (KAL.krok === 2) {
                box.append(krokTxt(""));
                box.find(".mo-krok").html(T("Krok {0} / 5", 2) + " · " + T("tryska {0} / {1} °C", "<span class='mo-kal-akt'></span>", KAL.teplota));
                box.append($("<div class='mo-txt'></div>").html(T("Na filamentu udělej značku <b>120 mm</b> nad vstupem do extruderu.<br>Až bude značka hotová, ťukni na tlačítko – tiskárna pomalu vytlačí 100 mm.")));
                box.append(dva(btn(T("Značka hotová, vytlačit 100 mm ▸"), "mo-blue", function () {
                    if (!kalHorka()) return;
                    posli("M83"); posli("G1 E100 F100"); posli("M400"); posli("M118 MO_HOTOVO");
                    KAL.krok = 3; KAL.hotovo = false; KAL.start = Date.now(); kreslitKalibraci();
                }).attr("id", "mo-kal-vytlacit")));
            } else if (KAL.krok === 3) {
                box.append(krokTxt(""));
                box.append($("<div class='mo-txt' id='mo-kal-zbyva'></div>"));
                box.append($("<div class='mo-bar'><div id='mo-kal-bar'></div></div>"));
                box.append(dva(btn(T("Pokračovat ▸"), "mo-blue", function () {
                    if (!kalVytlaceno()) return;
                    KAL.krok = 4; KAL.vstup = ""; kreslitKalibraci();
                }).attr("id", "mo-kal-dal")));
            } else if (KAL.krok === 4) {
                box.append(krokTxt(T("kolik zbylo od vstupu extruderu ke značce? (správně 20 mm)")));
                var lev = $("<div></div>");
                lev.append($("<div class='mo-big' id='mo-kal-vstup'></div>"));
                lev.append($("<div class='mo-txt' id='mo-kal-vypocet'></div>"));
                lev.append(btn(T("Spočítat ▸"), "mo-blue", function () {
                    var x = parseFloat(KAL.vstup), vyt = 120 - x;
                    if (isNaN(x) || vyt < 50 || vyt > 150 || KAL.e === null) return;
                    KAL.vytlaceno = Math.round(vyt * 10) / 10;
                    KAL.novaE = Math.round(KAL.e * 100 / vyt * 100) / 100;
                    KAL.krok = 5; kreslitKalibraci();
                }).attr("id", "mo-kal-spocitat").css("margin-bottom", "8px"));
                lev.append(zrusit);
                var kp = $("<div class='mo-kp'></div>");
                ["7", "8", "9", "⌫", "4", "5", "6", "C", "1", "2", "3", ".", "0"].forEach(function (z) {
                    var b = btn(z, "", function () { kalKlavesa(z); });
                    if (z === "0") b.css("grid-column", "1 / 5");
                    kp.append(b);
                });
                box.append($("<div class='mo-kal4'></div>").append(lev, kp));
            } else {
                box.append(krokTxt(""));
                var x = parseFloat(KAL.vstup);
                box.append($("<div class='mo-res'></div>")
                    .append("<span>" + T("Zbylo ke značce:") + "</span><span>" + T("{0} mm → vytlačeno {1} mm", x.toFixed(1), KAL.vytlaceno.toFixed(1)) + "</span>")
                    .append("<span>" + T("Původní E:") + "</span><span>" + T("{0} kroků/mm", KAL.e.toFixed(2)) + "</span>")
                    .append("<span>" + T("Nová E:") + "</span><b>" + T("{0} kroků/mm", KAL.novaE.toFixed(2)) + "</b>"));
                var ulozE = function () { posli("M92 E" + KAL.novaE.toFixed(2)); posli("M500"); posli("M503"); KAL.e = KAL.novaE; };
                box.append($("<div class='mo-tlac3'></div>").append(
                    btn(T("Uložit"), "mo-green", function () { ulozE(); zobraz("nastaveni"); }),
                    btn(T("Uložit a ověřit znovu ▸"), "mo-blue", function () { ulozE(); KAL.krok = 1; KAL.vstup = ""; kreslitKalibraci(); }),
                    btn(T("Zahodit"), "", function () { zobraz("nastaveni"); })
                ));
            }
            vykresliKalibraci();
        }
        function kalT(d) { KAL.teplota = omez(KAL.teplota + d, 170, 265); kreslitKalibraci(); }
        function kalHorka() { var a = H.tryska.akt; return a !== null && Math.abs(a - KAL.teplota) <= 3; }
        function kalVytlaceno() { return KAL.hotovo || (Date.now() - KAL.start > 75000); }
        function kalKlavesa(z) {
            if (z === "C") KAL.vstup = "";
            else if (z === "⌫") KAL.vstup = KAL.vstup.slice(0, -1);
            else if (z === ".") { if (KAL.vstup.indexOf(".") < 0) KAL.vstup = (KAL.vstup || "0") + "."; }
            else if (KAL.vstup.length < 5) KAL.vstup += z;
            vykresliKalibraci();
        }
        function vykresliKalibraci() {
            var a = H.tryska.akt;
            $(".mo-kal-akt").text(a === null ? "--" : Math.round(a) + " °C");
            $("#mo-kal-vytlacit").prop("disabled", !kalHorka() || !pripojeno());
            if (KAL.krok === 3) {
                var uplyn = (Date.now() - KAL.start) / 1000, pct = Math.min(100, uplyn / 60 * 100);
                var hotovo = kalVytlaceno();
                $("#mo-kal-bar").css("width", (hotovo ? 100 : pct) + "%");
                $("#mo-kal-zbyva").text(hotovo ? T("Hotovo, vytlačeno 100 mm. Pokračuj na měření.")
                    : T("Vytlačuji 100 mm… zbývá asi {0} s. Nesahej na filament.", Math.max(0, Math.round(60 - uplyn))));
                $("#mo-kal-dal").prop("disabled", !hotovo);
            }
            if (KAL.krok === 4) {
                $("#mo-kal-vstup").text((KAL.vstup || "0") + " mm");
                var x = parseFloat(KAL.vstup), vyt = 120 - x, ok = !isNaN(x) && vyt >= 50 && vyt <= 150 && KAL.e !== null;
                $("#mo-kal-vypocet").html(isNaN(x) ? T("Zadej vzdálenost na číselníku.") : T("Vytlačeno: 120 − {0} = <b>{1} mm</b>", x, Math.round(vyt * 10) / 10));
                $("#mo-kal-spocitat").prop("disabled", !ok);
            }
        }

        function omez(v, a, b) { return Math.max(a, Math.min(b, v)); }
        function des(typ) { return (typ === "k" || typ === "z"); }
        function zaokr(klic, v) { return des(RADKY[klic].typ) ? Math.round(v * 100) / 100 : Math.round(v); }
        function posli(cmd) { OctoPrint.control.sendGcode(cmd); }
        function tiskne() {
            try { return !!(self.state.isPrinting() || self.state.isPaused() || (self.state.isPausing && self.state.isPausing())); }
            catch (e) { return false; }
        }
        function pripojeno() { try { return !!self.state.isOperational(); } catch (e) { return false; } }
        function uloz(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
        function cti(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
        function znam(v) { return (v > 0 ? "+" : (v < 0 ? "−" : "±")) + Math.abs(v).toFixed(2); }

        function fmtKrok(klic, d) {
            var s = des(RADKY[klic].typ) ? Math.abs(d).toFixed(2) : String(Math.abs(d));
            return (d < 0 ? "−" : "+") + s;
        }

        // ---------- sestaveni ----------
        function btn(text, trida, fn) {
            return $("<button type='button' class='btn'></button>").addClass(trida || "").text(text).on("click", fn);
        }
        function prazdna() { return $("<span></span>"); }

        function radek(grid, klic) {
            var r = RADKY[klic], h = H[klic];
            grid.append($("<span class='mo-nazev'></span>").text(r.nazev).attr("id", "mo-nazev-" + klic));
            grid.append($("<span class='mo-akt'></span>").attr("id", "mo-akt-" + klic));
            r.kroky.forEach(function (d) {
                grid.append(d ? btn(fmtKrok(klic, -d), "mo-" + klic, function () { zmen(klic, -d); }) : prazdna());
            });
            grid.append(btn("", "mo-set mo-" + klic, function () { nastav(klic); }).attr("id", "mo-set-" + klic));
            r.kroky.slice().reverse().forEach(function (d) {
                grid.append(d ? btn(fmtKrok(klic, d), "mo-" + klic, function () { zmen(klic, d); }) : prazdna());
            });
            if (r.typ === "teplota") {
                grid.append(btn(T("Vypnout"), "mo-off mo-" + klic, function () {
                    if (tiskne()) return;
                    posli(r.gcode + " S0");
                }).attr("id", "mo-off-" + klic));
            } else if (r.typ === "faktor") {
                grid.append(btn("100 %", "mo-" + klic, function () {
                    h.val = 100; h.sahnuto = 0;
                    posli(r.gcode + " S100"); posli(r.gcode);
                    vykresli();
                }));
            } else if (r.typ === "fan") {
                grid.append(btn("100 %", "mo-" + klic, function () {
                    h.val = 100; h.sahnuto = 0;
                    nastavVentilator(100);
                    vykresli();
                }));
            } else if (r.typ === "z") {
                grid.append(btn(T("Uložit"), "mo-" + klic, function () { posli("M500"); posli("M851"); }));
            } else {
                grid.append(btn(T("Uložit do paměti"), "mo-k", function () { posli("M500"); }));
            }
        }

        function zmen(klic, d) {
            var r = RADKY[klic], h = H[klic];
            if (r.typ === "z") {                 // babystep: hned poslat
                if (!pripojeno()) return;
                posli("M290 Z" + d.toFixed(2));
                h.celkem = Math.round((h.celkem + d) * 100) / 100;
                setTimeout(function () { posli("M851"); }, 300);
                vykresli();
                return;
            }
            h.val = zaokr(klic, omez(h.val + d, r.min, r.max));
            h.sahnuto = Date.now();
            vykresli();
        }

        function nastav(klic) {
            var r = RADKY[klic], h = H[klic];
            if (r.typ === "teplota") { posli(r.gcode + " S" + h.val); }
            else if (r.typ === "faktor") { posli(r.gcode + " S" + h.val); posli(r.gcode); }
            else if (r.typ === "fan") { nastavVentilator(h.val); }
            else if (r.typ === "z") { return; }   // stred u babystepu jen ukazuje soucet
            else { posli("M900 K" + h.val.toFixed(2)); posli("M900"); }
            h.sahnuto = 0;
        }

        function nastavVentilator(v) {
            OctoPrint.simpleApiCommand("ovladani", "fan_factor", { value: v });
        }

        function sekce(panel, id, nadpis, obsah) {
            var sbaleno = cti("mo-sbal-" + id, "0") === "1";
            var sipka = $("<span class='mo-sipka'></span>").text(sbaleno ? "▸" : "▾");
            var titul = $("<span class='mo-titul'></span>").text(nadpis);
            var head = $("<div class='mo-head'></div>").append(sipka).append(titul);
            if (sbaleno) obsah.hide();
            head.on("click", function () {
                obsah.toggle();
                var s = !obsah.is(":visible");
                sipka.text(s ? "▸" : "▾");
                uloz("mo-sbal-" + id, s ? "1" : "0");
            });
            panel.append(head, obsah);
            return titul;
        }

        // ---------- vykresleni ----------
        var BARVY = "mo-red mo-orange mo-green mo-neutral";
        function vykresli() {
            var tisk = tiskne(), on = pripojeno();

            ["tryska", "deska"].forEach(function (klic) {
                var h = H[klic], set = $("#mo-set-" + klic), off = $("#mo-off-" + klic);
                $("#mo-akt-" + klic).text(h.akt === null ? "-- °C" : Math.round(h.akt) + " °C");
                set.removeClass(BARVY).text(T("Nastavit {0} °C", h.val));
                off.removeClass(BARVY);
                off.text(!h.cil || h.cil <= 0 ? T("Vypnuto") : T("Vypnout"));
                if (!h.cil || h.cil <= 0) off.addClass("mo-red");                  // vypnuto: cervene Vypnuto
                else if (h.akt !== null && Math.abs(h.akt - h.cil) <= TOLERANCE) set.addClass("mo-green");
                else set.addClass("mo-orange");
                // ukazatel: tlacitko se plni zelenou podle postupu k cili (ohrev i chlazeni)
                var pruh = "";
                if (h.cil > 0 && set.hasClass("mo-orange") && h.akt !== null && h.start !== null && h.start !== undefined
                    && Math.abs(h.cil - h.start) > 0.5) {
                    var p = omez((h.akt - h.start) / (h.cil - h.start), 0, 1) * 100;
                    pruh = "linear-gradient(to right, #27ae60 " + p.toFixed(1) + "%, #e67e22 " + p.toFixed(1) + "%)";
                }
                set.css("background", pruh);
                $(".mo-" + klic).prop("disabled", !on);
                off.prop("disabled", tisk || !on);
            });

            ["prutok", "rychlost", "k"].forEach(function (klic) {
                var r = RADKY[klic], h = H[klic];
                var akt = h.akt === null ? "--" : (r.typ === "k" ? Number(h.akt).toFixed(2) : h.akt + " %");
                $("#mo-akt-" + klic).text(akt);
                var barva = h.akt === null ? "" : (Math.abs(h.akt - h.val) < 0.001 ? "mo-green" : "mo-orange");
                var txt = r.typ === "k" ? T("Nastavit K {0}", h.val.toFixed(2)) : T("Nastavit {0} %", h.val);
                $("#mo-set-" + klic).removeClass(BARVY).addClass(barva).text(txt);
                $(".mo-" + klic).prop("disabled", !on);
            });

            var v = H.ventilator;
            $("#mo-akt-ventilator").text(v.vystup === null ? "-- %" : v.vystup + " %");
            var vb = v.akt === null ? "" : (v.akt === v.val ? "mo-green" : "mo-orange");
            $("#mo-set-ventilator").removeClass(BARVY).addClass(vb).text(T("Násobič {0} %", v.val));

            var z = H.z;
            $("#mo-akt-z").text(z.offset === null ? "--" : z.offset.toFixed(2));
            $("#mo-set-z").removeClass(BARVY).text(T("Posun {0}", znam(z.celkem)));
            $(".mo-z").prop("disabled", !on);

            vykresliNastaveni(on, tisk);

            $("#mo-psu-row").toggle(psu.dostupne);
            $("#mo-akt-psu").text(psu.zapnuto === null ? "--" : (psu.zapnuto ? T("Zapnuto") : T("Vypnuto")));
            $("#mo-psu-on").removeClass(BARVY).addClass(psu.zapnuto ? "mo-green" : "").prop("disabled", psu.zapnuto === true);
            $("#mo-psu-off").prop("disabled", psu.zapnuto === false || tisk);

            ["l", "u"].forEach(function (k) {
                $("#mo-fil-akt-" + k).text(FIL[k].akt === null ? "-- mm" : FIL[k].akt + " mm");
                var b = FIL[k].akt === null ? "" : (FIL[k].akt === FIL[k].val ? "mo-green" : "mo-orange");
                $("#mo-fil-set-" + k).removeClass(BARVY).addClass(b).text(FIL[k].val + " mm");
            });
            $("#mo-fil-e").text(KAL.e === null ? "--" : KAL.e.toFixed(2));
            $("#mo-fil-ulozit").prop("disabled", !on);
            $("#mo-kal-start").prop("disabled", !on || tisk);
            vykresliKalibraci();
            $("#mo-motory").prop("disabled", tisk || !on);
            $("#mo-motory").text(motory === "volne" ? T("Zamknout motory") : T("Uvolnit motory X Y E"))
                .toggleClass("mo-orange", motory === "volne");
            $("#mo-vypis").prop("disabled", !on || tisk);

            // bez pripojene tiskarny jen hlaseni + Pripojit / Zapnout tiskarnu
            $("#mo-offline").toggle(!on);
            $("#mo-panel > .mo-head, #mo-panel > .mo-head + div").toggle(on);
            if (on) {
                $("#mo-panel > .mo-head").each(function () {
                    var obsah = $(this).next(); if ($(this).find(".mo-sipka").text() === "▸") obsah.hide();
                });
            }
            $("#mo-off-psu").toggle(psu.dostupne).prop("disabled", psu.zapnuto === true);
        }

        // ---------- data z OctoPrintu ----------
        function nactiTeploty() {
            try {
                var tool = self.temp.tools()[0];
                if (tool) prevezmiTeplotu("tryska", tool.actual(), tool.target());
                if (self.temp.bedTemp) prevezmiTeplotu("deska", self.temp.bedTemp.actual(), self.temp.bedTemp.target());
            } catch (e) { /* zatim nejsou data */ }
        }
        function prevezmiTeplotu(klic, akt, cil) {
            var r = RADKY[klic], h = H[klic], volno = Date.now() - h.sahnuto > NECHAT_MS;
            h.akt = (akt === undefined || akt === null) ? null : akt;
            var c = cil || 0;
            // vychozi teplota pro ukazatel: pri zmene cile (nebo prvnim nacteni) aktualni teplota
            if (c > 0 && (c !== h.cil || h.start === undefined || h.start === null)) h.start = h.akt;
            if (c <= 0) h.start = null;
            if (volno && c > 0 && c !== h.cil) h.val = omez(Math.round(c), r.min, r.max);
            if (volno && c <= 0 && h.cil > 0) h.val = r.vychozi;
            h.cil = c;
        }
        function prevezmi(klic, v) {
            var h = H[klic];
            h.akt = v;
            if (Date.now() - h.sahnuto > NECHAT_MS) h.val = v;
        }

        self.fromCurrentData = function (data) {
            nactiTeploty();
            if (data && data.logs) {
                data.logs.forEach(function (line) {
                    var m;
                    // jen odpovedi tiskarny (OctoPrint 1.x "Recv:", 2.x "<<<"), ne odeslane prikazy
                    if (!/^(Recv:|<<<)/.test(line)) return;
                    if ((m = line.match(/FR:\s*(\d+)\s*%/))) prevezmi("rychlost", parseInt(m[1], 10));
                    if ((m = line.match(/Flow:\s*(\d+)\s*%/))) prevezmi("prutok", parseInt(m[1], 10));
                    if ((m = line.match(/Advance K\s*=\s*([0-9.]+)/)) || (m = line.match(/M900\s+K([0-9.]+)/)))
                        prevezmi("k", Math.round(parseFloat(m[1]) * 100) / 100);
                    if (/Probe Offset|M851/.test(line) && (m = line.match(/Z\s*:?\s*(-?[0-9.]+)/)))
                        H.z.offset = parseFloat(m[1]);
                    if ((m = line.match(/M603\s+L([0-9.]+)\s+U([0-9.]+)/))) {
                        FIL.l.akt = Math.round(parseFloat(m[1])); FIL.u.akt = Math.round(parseFloat(m[2]));
                        if (!FIL.sahnuto) { FIL.l.val = (FIL.l.akt >= 50 && FIL.l.akt <= 150) ? FIL.l.akt : 60; FIL.u.val = (FIL.u.akt >= 50 && FIL.u.akt <= 150) ? FIL.u.akt : 90; }
                    }
                    if ((m = line.match(/M92\s.*E([0-9.]+)/))) KAL.e = parseFloat(m[1]);
                    if ((m = line.match(/Hotend fan:\s*(\d+)\s*%/))) HF.akt = parseInt(m[1], 10);
                    var osy = function (t) {
                        var o = {}, r = /([XYZE])(-?[0-9.]+)/g, x;
                        while ((x = r.exec(t))) o[x[1]] = Math.round(parseFloat(x[2]) * 100) / 100;
                        return o;
                    };
                    if ((m = line.match(/M201\s+(.*)/))) NAST.acc = osy(m[1]);
                    if ((m = line.match(/M203\s+(.*)/))) NAST.rych = osy(m[1]);
                    if ((m = line.match(/M205\s.*J([0-9.]+)/))) NAST.jd = parseFloat(m[1]);
                    if ((m = line.match(/M906\s+(.*)/))) $.extend(NAST.proud, osy(m[1].replace(/T\d+\s*/, "")));
                    if (/Driver stepping mode|Stepper driver mode/.test(line)) NAST.stealth = [];
                    if ((m = line.match(/M569\s+S1\s+(.*)/)) && NAST.stealth)
                        m[1].replace(/T\d+/, "").split(/\s+/).forEach(function (a) { if (/^[XYZE]$/.test(a) && NAST.stealth.indexOf(a) < 0) NAST.stealth.push(a); });
                    var pid = function (t) {
                        var p = t.match(/P(-?[0-9.]+)/), i = t.match(/I(-?[0-9.]+)/), d = t.match(/D(-?[0-9.]+)/);
                        return p && i && d ? { p: parseFloat(p[1]), i: parseFloat(i[1]), d: parseFloat(d[1]) } : null;
                    };
                    if ((m = line.match(/M301\s+(.*)/))) NAST.pid_t = pid(m[1]) || NAST.pid_t;
                    if ((m = line.match(/M304\s+(.*)/))) NAST.pid_d = pid(m[1]) || NAST.pid_d;
                    pidRadek(line);
                    if (/MO_HOTOVO/.test(line) && KAL.krok === 3) { KAL.hotovo = true; kreslitKalibraci(); }
                });
            }
            vykresli();
        };

        self.onDataUpdaterPluginMessage = function (plugin, data) {
            if (plugin === "ovladani") {
                var v = H.ventilator;
                v.akt = data.fan_factor;
                if (Date.now() - v.sahnuto > NECHAT_MS) v.val = data.fan_factor;
                v.vystup = data.fan_out;
                if (data.motory !== undefined) motory = data.motory;
                if (data.hotend_fan !== undefined) HF.ulozeno = data.hotend_fan;
                if (data.lang && data.lang !== LANG) {
                    // jazyk se zmenil na jinem zarizeni (nebo prvni nacteni): ulozit a nacist stranku znovu
                    try { localStorage.setItem("mo-lang", data.lang); } catch (e) {}
                    location.reload();
                }
            } else if (plugin === "psucontrol" && data && data.isPSUOn !== undefined) {
                psu.dostupne = true;
                psu.zapnuto = !!data.isPSUOn;
            }
            vykresli();
        };

        function psuStav() {
            OctoPrint.simpleApiCommand("psucontrol", "getPSUState", {})
                .done(function (d) { psu.dostupne = true; psu.zapnuto = !!(d && d.isPSUOn); vykresli(); })
                .fail(function () { psu.dostupne = false; vykresli(); });
        }

        var dotazano = false;
        function dotaz() {
            if (pripojeno() && !dotazano) {
                dotazano = true;
                posli("M220"); posli("M221"); posli("M900"); posli("M851"); posli("M712");
            }
            if (!pripojeno()) dotazano = false;
        }

        self.onStartupComplete = function () {
            var panel = $("<div id='mo-panel'></div>");
            var off = $("<div id='mo-offline'></div>");
            off.append($("<div class='mo-off-txt'></div>").text(T("Tiskárna není připojena")));
            var offBtns = $("<div class='mo-tlac3'></div>");
            offBtns.append(btn(T("Připojit"), "mo-blue", function () { OctoPrint.simpleApiCommand("ovladani", "pripojit", {}); }));
            offBtns.append(btn(T("Zapnout tiskárnu"), "", function () {
                OctoPrint.simpleApiCommand("psucontrol", "turnPSUOn", {}).always(psuStav);
            }).attr("id", "mo-off-psu"));
            off.append(offBtns, $("<div class='mo-krok'></div>").text(T("Po zapnutí tiskárny se OctoPrint připojí sám, panel se pak zobrazí.")));
            panel.append(off);

            var g1 = $("<div class='mo-grid'></div>");
            ["tryska", "deska", "ventilator", "prutok", "rychlost", "z"].forEach(function (k) { radek(g1, k); });

            var psuNazev = $("<span class='mo-nazev'></span>").text(T("NAPÁJENÍ"));
            var psuAkt = $("<span class='mo-akt' id='mo-akt-psu'></span>");
            var psuOn = btn(T("Zapnout tiskárnu"), "", function () {
                OctoPrint.simpleApiCommand("psucontrol", "turnPSUOn", {}).always(psuStav);
            }).attr("id", "mo-psu-on").css("grid-column", "3 / 7");
            var psuOff = btn(T("Vypnout tiskárnu"), "", function () {
                if (tiskne()) return;
                OctoPrint.simpleApiCommand("psucontrol", "turnPSUOff", {}).always(psuStav);
            }).attr("id", "mo-psu-off").css("grid-column", "7 / 11");
            var psuRow = $("<div id='mo-psu-row' class='mo-subgrid'></div>").append(psuNazev, psuAkt, psuOn, psuOff);
            g1.append(psuRow);

            g1.append($("<span class='mo-nazev'></span>").text(T("OSTATNÍ")), prazdna());
            g1.append(btn(T("Nastavení tiskárny ▸"), "mo-blue", function () { zobraz("nastaveni"); }).attr("id", "mo-vypis").css("grid-column", "3 / 7"));
            g1.append(btn(T("Uvolnit motory X Y E"), "", function () {
                if (tiskne()) return;
                posli(motory === "volne" ? "M17" : "M84 X Y E");
            })
                .attr("id", "mo-motory").css("grid-column", "7 / 11"));
            g1.attr("id", "mo-v-hlavni");
            var obal = $("<div></div>").append(g1, nastaveniPohled().hide(), filamentPohled().hide(),
                $("<div id='mo-v-kalibrace'></div>").hide(), $("<div id='mo-v-pid'></div>").hide());
            titulHlavni = sekce(panel, "hlavni", T("Moje ovládání"), obal);

            // skryti puvodniho ovladani OctoPrintu (posun os, extruder, BLTouch...)
            var skryt = cti("mo-ostatni", "1") === "1";
            var prep = btn("", "", function () {
                skryt = !skryt;
                uloz("mo-ostatni", skryt ? "1" : "0");
                $("#control").toggleClass("mo-skryt", skryt);
                prep.text(skryt ? T("Ostatní ovládání (posun os, extruder, BLTouch) ▸") : T("Skrýt ostatní ovládání ▾"));
            });
            prep.text(skryt ? T("Ostatní ovládání (posun os, extruder, BLTouch) ▸") : T("Skrýt ostatní ovládání ▾"));
            var skrytPrip = cti("mo-pripojeni", "1") === "1";
            var prepPrip = btn("", "", function () {
                skrytPrip = !skrytPrip;
                uloz("mo-pripojeni", skrytPrip ? "1" : "0");
                $("body").toggleClass("mo-skryt-pripojeni", skrytPrip);
                $(".mo-prep-prip").text(skrytPrip ? T("Připojení OctoPrint ▸") : T("Skrýt připojení ▾"));
            }).addClass("mo-prep-prip").text(skrytPrip ? T("Připojení OctoPrint ▸") : T("Skrýt připojení ▾"));
            $("body").toggleClass("mo-skryt-pripojeni", skrytPrip);
            var prepDotyk = btn(window.MO_DOTYK ? T("Dotykový režim: ZAP") : T("Dotykový režim: vyp"),
                window.MO_DOTYK ? "mo-blue" : "", function () {
                try { localStorage.setItem("mo-dotyk", window.MO_DOTYK ? "0" : "1"); } catch (e) {}
                location.reload();     // klavesnice a velka tlacitka se nactou znovu
            });
            panel.append($("<div class='mo-ostatni'></div>").append(prep, prepPrip, prepDotyk));
            off.append($("<div class='mo-ostatni'></div>").append(prepPrip.clone(true), prepDotyk.clone(true)));

            $("#control").prepend(panel).toggleClass("mo-skryt", skryt);
            nactiTeploty();
            vykresli();
            dotaz();
            psuStav();
            OctoPrint.simpleApiCommand("ovladani", "stav", {});
            setInterval(function () { dotaz(); vykresli(); }, 3000);
            setInterval(psuStav, 15000);
            setInterval(function () { vykresliKalibraci(); vykresliPid(); }, 1000);
        };
    }

    OCTOPRINT_VIEWMODELS.push({
        construct: MojeOvladaniViewModel,
        dependencies: ["temperatureViewModel", "printerStateViewModel"],
        elements: []
    });
});
