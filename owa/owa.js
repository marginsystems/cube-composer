/* Open Web Arcade edition glue for cube composer (MIT, see LICENSE).
 *
 * Loaded before dist/main.js. It never changes game logic; it only
 *  - stubs Google Analytics (src/Analytics.js calls ga() on level changes),
 *  - keeps arrow keys and space from scrolling the page that embeds the game,
 *  - scales the fixed 800px stage to fit any viewport,
 *  - reports the number of levels solved to window.OWA.score.
 */
(function () {
    "use strict";

    // The upstream build calls ga('send', 'event', ...) on every level change.
    // There is no analytics here, so make it a no-op.
    if (typeof window.ga !== "function") {
        window.ga = function () {};
    }

    // Keyboard: the game listens for R, P/N and the left/right arrows on window.
    // Stop arrows and space from scrolling the embedding page, but leave the
    // level <select> its native keyboard behaviour.
    var SCROLL_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, " ": 1, Spacebar: 1 };
    window.addEventListener("keydown", function (e) {
        var t = e.target;
        if (t && (t.tagName === "SELECT" || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
        if (SCROLL_KEYS[e.key]) e.preventDefault();
    }, true);

    // The last level's help text links to the GitHub repository. Following it
    // would navigate the game frame away, so keep links inert (the URL stays
    // visible as the link's title).
    document.addEventListener("click", function (e) {
        var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a) return;
        e.preventDefault();
        if (!a.title) a.title = a.getAttribute("href");
    }, true);

    function onReady(fn) {
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
        else fn();
    }

    // Fit the stage into the viewport, keeping its proportions.
    var MARGIN = 12;
    function fitStage(container) {
        var w = container.offsetWidth;
        var h = container.offsetHeight;
        if (!w || !h) return;
        var root = document.documentElement;
        var vw = root.clientWidth || window.innerWidth;
        var vh = root.clientHeight || window.innerHeight;
        var s = Math.min((vw - 2 * MARGIN) / w, (vh - 2 * MARGIN) / h);
        if (!(s > 0)) s = 1;
        container.style.setProperty("--owa-scale", s.toFixed(4));
    }

    // #container is parsed before this script runs, so fit once right away and
    // the stage never paints at full size first.
    var early = document.getElementById("container");
    if (early) fitStage(early);

    onReady(function () {
        var container = document.getElementById("container");
        if (!container) return;
        function fit() { fitStage(container); }
        fit();
        window.addEventListener("resize", fit);
        if (window.ResizeObserver) new ResizeObserver(fit).observe(container);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

        // Score: number of levels solved. A level counts only when this
        // session saw it unsolved and then saw it solved, so a solution saved
        // in an earlier visit is never reported again on load or on revisit.
        var KEY = "owa-cube-composer-solved";
        var credited = {};
        try {
            var saved = JSON.parse(window.localStorage.getItem(KEY) || "{}");
            if (saved && typeof saved === "object") credited = saved;
        } catch (err) { credited = {}; }
        var seenUnsolved = {};

        function count() {
            var n = 0;
            for (var k in credited) if (Object.prototype.hasOwnProperty.call(credited, k) && credited[k] === true) n++;
            return n;
        }

        function check() {
            var select = document.getElementById("levels");
            var message = document.getElementById("message");
            if (!select || !message || !select.value) return;
            var level = select.value;
            if (message.style.visibility !== "visible") {
                seenUnsolved[level] = true;
                return;
            }
            if (!seenUnsolved[level] || credited[level] === true) return;
            credited[level] = true;
            try { window.localStorage.setItem(KEY, JSON.stringify(credited)); } catch (err) { /* storage unavailable */ }
            try {
                if (window.OWA && typeof window.OWA.score === "function") window.OWA.score(count(), { unit: "pts" });
            } catch (err) { /* host not present */ }
        }

        var pending = false;
        function schedule() {
            if (pending) return;
            pending = true;
            setTimeout(function () { pending = false; check(); }, 0);
        }

        // Every render rewrites #help and #message; also re-check after any
        // input, in case a render changed nothing the observer can see.
        if (window.MutationObserver) {
            new MutationObserver(schedule).observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "selected"] });
        }
        ["click", "keyup", "change", "drop", "dragend", "touchend", "mouseup"].forEach(function (type) {
            document.addEventListener(type, schedule, true);
        });
        // main.js has rendered by now: record the starting state at once, so a
        // very early first move is still seen as unsolved-then-solved.
        check();
    });
})();
