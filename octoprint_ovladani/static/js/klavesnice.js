/*
 * Moje ovladani - klavesnice na obrazovce, jen v dotykovem rezimu (displej u tiskarny)
 * Zapnuti/vypnuti tlacitkem "Dotykovy rezim" v panelu (nebo ?dotyk / ?dotyk=0). Ulozi se v prohlizeci.
 */
(function () {
    function dotyk() {
        try {
            var m = location.search.match(/[?&]dotyk(=([^&]*))?/);
            if (m) localStorage.setItem("mo-dotyk", m[2] === "0" ? "0" : "1");
            return localStorage.getItem("mo-dotyk") === "1";
        } catch (e) { return false; }
    }
    window.MO_DOTYK = dotyk();
    if (!window.MO_DOTYK) return;

    $(function () {
        $("body").addClass("mo-dotyk");

        var LAYOUT = {
            abc: [
                ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
                ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
                ["{shift}", "z", "x", "c", "v", "b", "n", "m", "{bksp}"],
                ["{sym}", "{caps}", "{space}", ".", "{enter}", "{close}"]
            ],
            sym: [
                ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
                ["@", "#", "$", "%", "&", "*", "-", "+", "=", "_"],
                ["(", ")", "/", "\\", ":", ";", "'", "\"", "{bksp}"],
                ["{abc}", ",", "!", "?", "{space}", ".", "{enter}", "{close}"]
            ],
            num: [
                ["7", "8", "9", "{bksp}"],
                ["4", "5", "6", "-"],
                ["1", "2", "3", "."],
                ["{abc}", "0", "{enter}", "{close}"]
            ]
        };
        var POPIS = { "{shift}": "⇧", "{caps}": "Caps", "{bksp}": "⌫", "{space}": "␣", "{enter}": "⏎",
                      "{close}": "✕", "{sym}": "?123", "{abc}": "ABC" };

        var kb = $("<div id='mo-kb'></div>").hide().appendTo("body");
        var pole = null, rezim = "abc", shift = false, caps = false;

        function ciselne(el) {
            var t = (el.getAttribute("type") || "").toLowerCase();
            var im = (el.getAttribute("inputmode") || "").toLowerCase();
            return t === "number" || im === "numeric" || im === "decimal";
        }
        function textove(el) {
            if (!el || el.readOnly || el.disabled) return false;
            if (el.tagName === "TEXTAREA") return true;
            if (el.tagName !== "INPUT") return false;
            var t = (el.getAttribute("type") || "text").toLowerCase();
            return ["text", "password", "number", "search", "email", "url", "tel"].indexOf(t) >= 0;
        }

        function vykresli() {
            kb.empty().toggleClass("mo-kb-num", rezim === "num");
            LAYOUT[rezim].forEach(function (radek) {
                var r = $("<div class='mo-kb-row'></div>");
                radek.forEach(function (k) {
                    var txt = POPIS[k] || ((shift || caps) && rezim === "abc" ? k.toUpperCase() : k);
                    var b = $("<button type='button' class='mo-kb-key'></button>").text(txt).attr("data-k", k);
                    if (k === "{space}") b.addClass("mo-kb-space");
                    if (k === "{enter}") b.addClass("mo-kb-enter");
                    if ((k === "{shift}" && shift) || (k === "{caps}" && caps)) b.addClass("mo-kb-on");
                    r.append(b);
                });
                kb.append(r);
            });
        }

        function vlozit(text) {
            if (!pole) return;
            var v = pole.value, s = null, e = null;
            try { s = pole.selectionStart; e = pole.selectionEnd; } catch (x) { s = null; }
            if (s === null || s === undefined) { pole.value = v + text; }
            else { pole.value = v.slice(0, s) + text + v.slice(e); try { pole.setSelectionRange(s + text.length, s + text.length); } catch (x) {} }
            oznam();
        }
        function smazat() {
            if (!pole) return;
            var v = pole.value, s = null, e = null;
            try { s = pole.selectionStart; e = pole.selectionEnd; } catch (x) { s = null; }
            if (s === null || s === undefined) { pole.value = v.slice(0, -1); }
            else if (s !== e) { pole.value = v.slice(0, s) + v.slice(e); try { pole.setSelectionRange(s, s); } catch (x) {} }
            else if (s > 0) { pole.value = v.slice(0, s - 1) + v.slice(s); try { pole.setSelectionRange(s - 1, s - 1); } catch (x) {} }
            oznam();
        }
        function oznam() {
            pole.dispatchEvent(new Event("input", { bubbles: true }));
            pole.dispatchEvent(new Event("change", { bubbles: true }));
            $(pole).trigger("keyup");
        }
        function enter() {
            if (!pole) return;
            ["keydown", "keypress", "keyup"].forEach(function (typ) {
                var ev = $.Event(typ, { keyCode: 13, which: 13, key: "Enter" });
                $(pole).trigger(ev);
            });
            oznam();
            if (pole.tagName === "TEXTAREA") { vlozit("\n"); return; }
            zavrit();
        }
        function zavrit() { kb.hide(); $("body").removeClass("mo-kb-open"); if (pole) $(pole).blur(); pole = null; }

        kb.on("pointerdown mousedown touchstart", function (e) { e.preventDefault(); });
        kb.on("pointerup", ".mo-kb-key", function (e) {
            e.preventDefault();
            var k = $(this).attr("data-k");
            if (k === "{shift}") { shift = !shift; vykresli(); return; }
            if (k === "{caps}") { caps = !caps; shift = false; vykresli(); return; }
            if (k === "{sym}") { rezim = "sym"; vykresli(); return; }
            if (k === "{abc}") { rezim = "abc"; vykresli(); return; }
            if (k === "{bksp}") { smazat(); return; }
            if (k === "{space}") { vlozit(" "); return; }
            if (k === "{enter}") { enter(); return; }
            if (k === "{close}") { zavrit(); return; }
            var z = (shift || caps) && rezim === "abc" ? k.toUpperCase() : k;
            vlozit(z);
            if (shift) { shift = false; vykresli(); }
        });

        $(document).on("focusin", "input, textarea", function () {
            if (!textove(this)) return;
            pole = this;
            rezim = ciselne(this) ? "num" : "abc";
            shift = false;
            vykresli();
            kb.show();
            $("body").addClass("mo-kb-open");
            var el = this;
            setTimeout(function () {
                try {
                    var r = el.getBoundingClientRect(), top = kb[0].getBoundingClientRect().top;
                    if (r.bottom > top - 12) window.scrollBy(0, r.bottom - top + 40);
                    else if (r.top < 0) window.scrollBy(0, r.top - 20);
                } catch (x) {}
            }, 60);
        });
        $(document).on("focusout", "input, textarea", function () {
            var el = this;
            setTimeout(function () {
                if (pole === el && document.activeElement !== el) { kb.hide(); $("body").removeClass("mo-kb-open"); pole = null; }
            }, 150);
        });
        // systemova klavesnice prohlizece se nema ukazovat
        $(document).on("focusin", "input, textarea", function () { this.setAttribute("inputmode", this.getAttribute("inputmode") || "none"); });
    });
})();
