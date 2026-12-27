/* Open Web Arcade edition glue for cube composer (MIT, see LICENSE).
 *
 * Loaded before dist/main.js. Keeps upstream PureScript game logic untouched while:
 *  - stubbing Google Analytics (src/Analytics.js calls ga() on level changes),
 *  - centering and auto-fitting the isometric pipeline and goal canvas renders,
 *  - powering a custom 2-column chapter level picker synced to hidden #levels,
 *  - providing subtle procedural Web Audio SFX (clicks, ticks, success, soft miss),
 *  - tracking difficulty-weighted score + progress and reporting to window.OWA.score,
 *  - scaling the fixed 960px studio stage to fit any viewport cleanly without scrollbars.
 */
(function () {
    "use strict";

    // The upstream build calls ga('send', 'event', ...) on every level change.
    if (typeof window.ga !== "function") {
        window.ga = function () {};
    }

    // Keep external links inside level help text inert so they never navigate the game frame away.
    document.addEventListener("click", function (e) {
        var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a) return;
        e.preventDefault();
        if (!a.title) a.title = a.getAttribute("href");
    }, true);

    // -------------------------------------------------------------------------
    // Chapter metadata & difficulty point weights
    // -------------------------------------------------------------------------
    var CHAPTER_NAMES = {
        "0": "Ch 0 · Introduction",
        "1": "Ch 1 · Filter & Reverse",
        "2": "Ch 2 · Stack Columns",
        "3": "Ch 3 · Wildcards",
        "4": "Ch 4 · Partitioning",
        "5": "Ch 5 · Binary Math"
    };

    var DIFF_POINTS = {
        Easy: 100,
        Medium: 200,
        Hard: 300
    };

    function parseLevelOption(id, text) {
        var m = /^\s*([0-9]+\.[0-9]+)\s*-\s*(.+?)\s*\((Easy|Medium|Hard)\)\s*$/.exec(text || "");
        var chapter = (id || "0").split(".")[0];
        if (m) {
            return {
                id: id,
                chapter: chapter,
                name: m[2],
                difficulty: m[3],
                points: DIFF_POINTS[m[3]] || 100
            };
        }
        return {
            id: id,
            chapter: chapter,
            name: text || id,
            difficulty: "Easy",
            points: 100
        };
    }

    // -------------------------------------------------------------------------
    // Subtle Procedural Web Audio SFX (tactile clicks, ticks, success, soft miss)
    // -------------------------------------------------------------------------
    var MUTE_KEY = "owa-cube-composer-muted";
    var isMuted = false;
    try {
        isMuted = window.localStorage.getItem(MUTE_KEY) === "1";
    } catch (err) {
        isMuted = false;
    }

    var audioCtx = null;
    var noiseBuffer = null;

    function getAudioCtx() {
        if (isMuted) return null;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        if (!audioCtx) {
            try {
                audioCtx = new Ctx();
            } catch (err) {
                return null;
            }
        }
        if (audioCtx.state === "suspended") {
            try { audioCtx.resume(); } catch (err) { /* ignore */ }
        }
        return audioCtx;
    }

    function unlockAudio() {
        if (isMuted) return;
        getAudioCtx();
    }

    ["pointerdown", "keydown"].forEach(function (ev) {
        window.addEventListener(ev, unlockAudio, true);
    });

    function getNoiseBuffer(ctx) {
        if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
        var len = Math.max(1, Math.floor(ctx.sampleRate * 0.025));
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
        }
        noiseBuffer = buf;
        return buf;
    }

    function playTone(ctx, opts) {
        var now = ctx.currentTime + (opts.delay || 0);
        var dur = opts.dur || 0.05;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = opts.type || "triangle";
        osc.frequency.setValueAtTime(opts.f0, now);
        if (opts.f1 && opts.f1 !== opts.f0) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f1), now + dur);
        }
        var peak = opts.gain || 0.1;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + (opts.attack || 0.004));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.015);
    }

    function playClickTransient(ctx, freq, gainVal) {
        var now = ctx.currentTime;
        var src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        var filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(freq || 2400, now);
        filter.Q.setValueAtTime(1.8, now);
        var gain = ctx.createGain();
        gain.gain.setValueAtTime(gainVal || 0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
    }

    var sfx = {
        add: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playClickTransient(ctx, 2600, 0.04);
            playTone(ctx, { type: "triangle", f0: 490, f1: 720, dur: 0.042, gain: 0.095 });
        },
        remove: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playClickTransient(ctx, 1800, 0.03);
            playTone(ctx, { type: "triangle", f0: 430, f1: 275, dur: 0.048, gain: 0.085 });
        },
        reorder: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playTone(ctx, { type: "sine", f0: 560, f1: 600, dur: 0.028, gain: 0.065 });
            playTone(ctx, { type: "sine", f0: 680, f1: 740, dur: 0.032, delay: 0.028, gain: 0.07 });
        },
        tick: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playClickTransient(ctx, 3000, 0.025);
            playTone(ctx, { type: "sine", f0: 840, f1: 620, dur: 0.022, gain: 0.055 });
        },
        grab: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playClickTransient(ctx, 2200, 0.018);
            playTone(ctx, { type: "sine", f0: 520, f1: 640, dur: 0.02, gain: 0.032 });
        },
        reset: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playTone(ctx, { type: "triangle", f0: 320, f1: 205, dur: 0.075, gain: 0.085 });
            playTone(ctx, { type: "sine", f0: 215, f1: 165, dur: 0.065, delay: 0.04, gain: 0.055 });
        },
        miss: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            playTone(ctx, { type: "triangle", f0: 245, f1: 220, dur: 0.085, gain: 0.085 });
            playTone(ctx, { type: "triangle", f0: 196, f1: 175, dur: 0.12, delay: 0.085, gain: 0.08 });
        },
        success: function () {
            var ctx = getAudioCtx();
            if (!ctx) return;
            var notes = [523.25, 659.25, 783.99, 1046.5];
            for (var i = 0; i < notes.length; i++) {
                var d = i * 0.068;
                var isLast = i === notes.length - 1;
                playTone(ctx, {
                    type: "sine",
                    f0: notes[i],
                    f1: notes[i],
                    delay: d,
                    dur: isLast ? 0.44 : 0.24,
                    attack: 0.008,
                    gain: isLast ? 0.11 : 0.09
                });
                playTone(ctx, {
                    type: "triangle",
                    f0: notes[i] * 2,
                    f1: notes[i] * 2,
                    delay: d,
                    dur: isLast ? 0.18 : 0.1,
                    attack: 0.006,
                    gain: 0.022
                });
            }
        }
    };

    // -------------------------------------------------------------------------
    // Phone layout: the same query as @phone in css/main.less. A computer never matches it.
    // -------------------------------------------------------------------------
    var PHONE = "(max-width: 600px), (pointer: coarse) and (max-height: 500px)";
    var phoneQuery = window.matchMedia ? window.matchMedia(PHONE) : { matches: false };

    function onPhone() {
        return phoneQuery.matches;
    }

    // -------------------------------------------------------------------------
    // Vector-Recording Canvas Centering & Goal Separation
    // -------------------------------------------------------------------------
    // Intercepts #canvas.getContext('2d') BEFORE main.js loads so we capture
    // Pass 0 (pipeline walls) and Pass 1 (goal target) as exact vector polygons,
    // compute exact bounding boxes, and draw each dead-center with auto-fit
    // on #canvas and #goal-canvas respectively.
    var lastStagePolys = [];
    var lastGoalPolys = [];
    var lastStageHasEmptyWall = false;
    var stageCanvasRef = null;
    var stageRealCtx = null;
    var goalCanvasRef = null;
    var goalRealCtx = null;
    var onRenderFlush = null;

    function isGrayStyle(style) {
        if (!style || typeof style !== "string") return false;
        var m = /hsla?\(\s*[^,]+,\s*([0-9.]+)%/i.exec(style);
        return !!(m && parseFloat(m[1]) < 1.0);
    }

    function replayPolys(ctx, w, h, polys, opts) {
        ctx.clearRect(0, 0, w, h);
        if (!polys || polys.length === 0) return;

        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (var i = 0; i < polys.length; i++) {
            var pts = polys[i].pts;
            for (var j = 0; j < pts.length; j += 2) {
                var px = pts[j];
                var py = pts[j + 1];
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
            }
        }
        if (!isFinite(minX) || !isFinite(minY)) return;

        var bw = Math.max(1, maxX - minX);
        var bh = Math.max(1, maxY - minY);
        var padX = opts.padX || 48;
        var padTop = opts.padTop || 28;
        var padBottom = opts.padBottom || 28;
        var availW = Math.max(20, w - padX * 2);
        var availH = Math.max(20, h - padTop - padBottom);
        var scale = Math.min(opts.maxScale || 1.2, availW / bw, availH / bh);

        var cx = (minX + maxX) * 0.5;
        var cy = (minY + maxY) * 0.5;
        var targetCx = w * 0.5;
        var targetCy = padTop + availH * 0.5;

        ctx.save();
        ctx.translate(targetCx, targetCy);
        ctx.scale(scale, scale);
        ctx.translate(-cx, -cy);
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(0.45, 0.7 / scale);

        for (var k = 0; k < polys.length; k++) {
            var poly = polys[k];
            var p = poly.pts;
            ctx.beginPath();
            ctx.moveTo(p[0], p[1]);
            for (var m = 2; m < p.length; m += 2) {
                ctx.lineTo(p[m], p[m + 1]);
            }
            ctx.closePath();
            ctx.fillStyle = poly.style;
            ctx.fill();
            ctx.strokeStyle = poly.style;
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawStageWithLayout(isSolved) {
        if (!stageRealCtx || !stageCanvasRef) return;
        if (onPhone()) {
            // The solved bar lies at the bottom of the screen there, not over the picture
            replayPolys(stageRealCtx, stageCanvasRef.width, stageCanvasRef.height, lastStagePolys, {
                padX: 16,
                padTop: 14,
                padBottom: 14,
                maxScale: 1.15
            });
            return;
        }
        replayPolys(stageRealCtx, stageCanvasRef.width, stageCanvasRef.height, lastStagePolys, {
            padX: 60,
            padTop: isSolved ? 18 : 26,
            padBottom: isSolved ? 112 : 26,
            maxScale: isSolved ? 1.08 : 1.15
        });
    }

    function drawGoal() {
        if (goal3D && goal3D.hasModel()) {
            goal3D.render();
            return;
        }
        if (!goalRealCtx || !goalCanvasRef) return;
        replayPolys(goalRealCtx, goalCanvasRef.width, goalCanvasRef.height, lastGoalPolys, {
            padX: 46,
            padTop: 22,
            padBottom: 34,
            maxScale: 1.5
        });
    }

    // -------------------------------------------------------------------------
    // Interactive 3D Goal Pattern Orbit Renderer
    // -------------------------------------------------------------------------
    // Reads the live PureScript target structure from window.PS["Levels"] and
    // renders it with Cube Composer's exact isometric projection and Ocean Five
    // shading, allowing drag-to-rotate 3D inspection with subtle inertia and
    // double-click / button reset back to the default isometric view.
    var CUBE_HSL = {
        Cyan:   { h: 185.45, s: 100.0, l: 34.51 },
        Brown:  { h: 18.26,  s: 27.71, l: 32.55 },
        Red:    { h: 355.29, s: 60.00, l: 50.00 },
        Orange: { h: 13.76,  s: 80.95, l: 58.82 },
        Yellow: { h: 46.15,  s: 81.25, l: 62.35 },
        Gray:   { h: 0.0,    s: 0.0,   l: 40.00 }
    };

    var DEFAULT_YAW = Math.PI / 4;
    var DEFAULT_PITCH = Math.PI / 2 - Math.asin(1 / Math.sqrt(3));
    var MIN_PITCH = 0.22;
    var MAX_PITCH = Math.PI * 0.56;

    function rotate3D(x, y, z, cy, sy, cp, sp) {
        var x1 = cy * x - sy * y;
        var y1 = sy * x + cy * y;
        return {
            x: x1,
            y: cp * y1 - sp * z,
            z: sp * y1 + cp * z
        };
    }

    // Camera-space key light matching upstream world light (-2, 1, 3) identically
    // at (DEFAULT_YAW, DEFAULT_PITCH), while keeping rotated backs crisply lit.
    var LIGHT_CAM = (function () {
        var len = Math.sqrt(4 + 1 + 9);
        var r = rotate3D(
            -2 / len, 1 / len, 3 / len,
            Math.cos(DEFAULT_YAW), Math.sin(DEFAULT_YAW),
            Math.cos(DEFAULT_PITCH), Math.sin(DEFAULT_PITCH)
        );
        return r;
    })();

    var BOX_FACES = [
        { n: [ 0,  0,  1], v: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] }, // +Z top
        { n: [ 0,  0, -1], v: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]] }, // -Z bottom
        { n: [ 0,  1,  0], v: [[0,1,0],[1,1,0],[1,1,1],[0,1,1]] }, // +Y front-right
        { n: [ 0, -1,  0], v: [[0,0,0],[0,0,1],[1,0,1],[1,0,0]] }, // -Y back-left
        { n: [ 1,  0,  0], v: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] }, // +X front-left
        { n: [-1,  0,  0], v: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] }  // -X back-right
    ];

    function psListToArray(list) {
        var out = [];
        var cur = list;
        while (cur && cur.value0 !== undefined && cur.value1 !== undefined) {
            out.push(cur.value0);
            cur = cur.value1;
        }
        return out;
    }

    function shadeHSL(hsl, amount) {
        var l = Math.max(6, Math.min(94, hsl.l + amount * 100));
        return "hsl(" + hsl.h.toFixed(1) + ", " + hsl.s.toFixed(1) + "%, " + l.toFixed(2) + "%)";
    }

    function wrapAngleDelta(delta) {
        var twoPi = Math.PI * 2;
        var d = ((delta + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
        return d;
    }

    var currentStageScale = 1;

    var goal3D = (function () {
        var currentLevelId = null;
        var boxes = null;
        var modelScale = 48;
        var modelHx = 1.5;
        var modelHy = 0.5;
        var shadowBaseZ = -1;
        var yaw = DEFAULT_YAW;
        var pitch = DEFAULT_PITCH;
        var velYaw = 0;
        var velPitch = 0;
        var dragging = false;
        var animRaf = 0;
        var resetAnim = null;

        var goalBoxEl = null;
        var hintEl = null;
        var resetViewBtnEl = null;

        function cancelAnim() {
            if (animRaf) {
                cancelAnimationFrame(animRaf);
                animRaf = 0;
            }
            resetAnim = null;
        }

        function isRotatedFromDefault() {
            var dy = Math.abs(wrapAngleDelta(yaw - DEFAULT_YAW));
            var dp = Math.abs(pitch - DEFAULT_PITCH);
            return dy > 0.04 || dp > 0.04;
        }

        function syncHintUI() {
            var rotated = isRotatedFromDefault();
            if (hintEl) hintEl.hidden = rotated;
            if (resetViewBtnEl) resetViewBtnEl.hidden = !rotated;
        }

        function readTargetModel(levelId) {
            if (!levelId || !window.PS || !window.PS.Levels || !window.PS.Levels.getLevel) return null;
            var lv = null;
            try { lv = window.PS.Levels.getLevel(levelId); } catch (err) { return null; }
            if (!lv) return null;

            var wall = psListToArray(lv.target);
            var raw = [];
            if (wall.length === 0) {
                raw.push({ x0: -8.0, y0: 0.0, z0: 0.0, dx: 8.0, dy: 0.9, dz: 0.1, hsl: CUBE_HSL.Gray });
            } else {
                var showCube = window.PS.Types && window.PS.Types.showCube && window.PS.Types.showCube.show;
                for (var col = 0; col < wall.length; col++) {
                    var stack = psListToArray(wall[col]);
                    var x0 = -(col + 1);
                    for (var z = 0; z < stack.length; z++) {
                        var c = stack[z];
                        var name = showCube ? showCube(c) : (c && c.constructor ? c.constructor.name : "Red");
                        raw.push({ x0: x0, y0: 0.0, z0: z, dx: 0.9, dy: 0.9, dz: 0.9, hsl: CUBE_HSL[name] || CUBE_HSL.Red });
                    }
                }
            }

            var minX = Infinity, minY = Infinity, minZ = Infinity;
            var maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (var i = 0; i < raw.length; i++) {
                var b = raw[i];
                if (b.x0 < minX) minX = b.x0;
                if (b.y0 < minY) minY = b.y0;
                if (b.z0 < minZ) minZ = b.z0;
                if (b.x0 + b.dx > maxX) maxX = b.x0 + b.dx;
                if (b.y0 + b.dy > maxY) maxY = b.y0 + b.dy;
                if (b.z0 + b.dz > maxZ) maxZ = b.z0 + b.dz;
            }
            var cx = (minX + maxX) * 0.5;
            var cy = (minY + maxY) * 0.5;
            var cz = (minZ + maxZ) * 0.5;

            var centered = [];
            for (var j = 0; j < raw.length; j++) {
                var r = raw[j];
                centered.push({
                    x0: r.x0 - cx,
                    y0: r.y0 - cy,
                    z0: r.z0 - cz,
                    dx: r.dx,
                    dy: r.dy,
                    dz: r.dz,
                    cx: r.x0 - cx + r.dx * 0.5,
                    cy: r.y0 - cy + r.dy * 0.5,
                    cz: r.z0 - cz + r.dz * 0.5,
                    hsl: r.hsl
                });
            }

            // Compute fixed per-level scale so resting angle is prominent AND 360-deg spin never clips
            var hx = (maxX - minX) * 0.5;
            var hy = (maxY - minY) * 0.5;
            var hz = (maxZ - minZ) * 0.5;
            modelHx = hx;
            modelHy = hy;
            shadowBaseZ = minZ - cz;

            var w = goalCanvasRef ? goalCanvasRef.width : 596;
            var h = goalCanvasRef ? goalCanvasRef.height : 352;
            var corners = [
                [-hx, -hy, -hz], [hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz],
                [-hx, -hy,  hz], [hx, -hy,  hz], [-hx, hy,  hz], [hx, hy,  hz]
            ];

            function extentAt(ya, pi) {
                var cY = Math.cos(ya), sY = Math.sin(ya);
                var cP = Math.cos(pi), sP = Math.sin(pi);
                var mx = 0, my = 0;
                for (var k = 0; k < corners.length; k++) {
                    var p = rotate3D(corners[k][0], corners[k][1], corners[k][2], cY, sY, cP, sP);
                    if (Math.abs(p.x) > mx) mx = Math.abs(p.x);
                    if (Math.abs(p.y) > my) my = Math.abs(p.y);
                }
                return { rx: Math.max(0.5, mx), ry: Math.max(0.5, my) };
            }

            var restExt = extentAt(DEFAULT_YAW, DEFAULT_PITCH);
            var pad = onPhone() ? 0.35 : 1;
            var restScale = Math.min(58, (w - 88 * pad) / (2 * restExt.rx), (h - 58 * pad) / (2 * restExt.ry));

            var maxRx = restExt.rx;
            var maxRy = restExt.ry;
            var sampleYaws = [0, Math.PI / 6, Math.PI / 4, Math.PI / 3, Math.PI / 2];
            var samplePitches = [MIN_PITCH, DEFAULT_PITCH, Math.PI / 2];
            for (var yi = 0; yi < sampleYaws.length; yi++) {
                for (var pi2 = 0; pi2 < samplePitches.length; pi2++) {
                    var ex = extentAt(sampleYaws[yi], samplePitches[pi2]);
                    if (ex.rx > maxRx) maxRx = ex.rx;
                    if (ex.ry > maxRy) maxRy = ex.ry;
                }
            }
            var safeOrbitScale = Math.min((w - 52 * pad) / (2 * maxRx), (h - 46 * pad) / (2 * maxRy));
            modelScale = Math.min(restScale, safeOrbitScale);
            return centered;
        }

        function render() {
            if (!goalRealCtx || !goalCanvasRef || !boxes) return;
            var ctx = goalRealCtx;
            var w = goalCanvasRef.width;
            var h = goalCanvasRef.height;
            ctx.clearRect(0, 0, w, h);

            var cy = Math.cos(yaw), sy = Math.sin(yaw);
            var cp = Math.cos(pitch), sp = Math.sin(pitch);
            var scale = modelScale;
            var targetCx = w * 0.5;
            var targetCy = h * 0.5 - 5;

            // Subtle ambient studio shadow aligned with the 3D wall's base footprint
            if (pitch < Math.PI * 0.51) {
                var baseProj = rotate3D(0, 0, shadowBaseZ - 0.12, cy, sy, cp, sp);
                var axisX = rotate3D(modelHx, 0, 0, cy, sy, cp, sp);
                var axisY = rotate3D(0, modelHy, 0, cy, sy, cp, sp);
                var majorLen = Math.max(12, Math.sqrt(axisX.x * axisX.x + axisX.y * axisX.y) * scale * 1.02);
                var minorLen = Math.max(6, Math.sqrt(axisY.x * axisY.x + axisY.y * axisY.y) * scale * 1.12);
                var rotAngle = Math.atan2(axisX.y, -axisX.x);
                ctx.save();
                ctx.fillStyle = "rgba(71, 49, 40, 0.065)";
                ctx.beginPath();
                ctx.ellipse(targetCx - baseProj.x * scale, targetCy + baseProj.y * scale + 5, majorLen, minorLen, rotAngle, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // Precompute front-facing cube faces & lighting for the current camera angle
            var visibleFaces = [];
            for (var fi = 0; fi < BOX_FACES.length; fi++) {
                var f = BOX_FACES[fi];
                var nr = rotate3D(f.n[0], f.n[1], f.n[2], cy, sy, cp, sp);
                if (nr.z > 0.0001) {
                    var dot = nr.x * LIGHT_CAM.x + nr.y * LIGHT_CAM.y + nr.z * LIGHT_CAM.z;
                    visibleFaces.push({ v: f.v, lightAmount: 0.2 * dot });
                }
            }

            // Depth-sort boxes back-to-front by rotated camera Z (exact for disjoint lattice cubes)
            var ordered = new Array(boxes.length);
            for (var i = 0; i < boxes.length; i++) {
                var b = boxes[i];
                var cRot = rotate3D(b.cx, b.cy, b.cz, cy, sy, cp, sp);
                ordered[i] = { b: b, depth: cRot.z };
            }
            ordered.sort(function (a, b) { return a.depth - b.depth; });

            ctx.save();
            ctx.lineJoin = "round";
            ctx.lineWidth = 0.75;

            for (var bi = 0; bi < ordered.length; bi++) {
                var box = ordered[bi].b;
                for (var vf = 0; vf < visibleFaces.length; vf++) {
                    var face = visibleFaces[vf];
                    var verts = face.v;
                    ctx.beginPath();
                    for (var vi = 0; vi < verts.length; vi++) {
                        var vx = box.x0 + verts[vi][0] * box.dx;
                        var vy = box.y0 + verts[vi][1] * box.dy;
                        var vz = box.z0 + verts[vi][2] * box.dz;
                        var p = rotate3D(vx, vy, vz, cy, sy, cp, sp);
                        var sx = targetCx - p.x * scale;
                        var sy2 = targetCy + p.y * scale;
                        if (vi === 0) ctx.moveTo(sx, sy2);
                        else ctx.lineTo(sx, sy2);
                    }
                    ctx.closePath();
                    var col = shadeHSL(box.hsl, face.lightAmount);
                    ctx.fillStyle = col;
                    ctx.fill();
                    ctx.strokeStyle = col;
                    ctx.stroke();
                }
            }
            ctx.restore();
            syncHintUI();
        }

        function startInertia() {
            cancelAnim();
            function tick() {
                if (dragging) return;
                yaw += velYaw;
                pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch + velPitch));
                velYaw *= 0.88;
                velPitch *= 0.88;
                render();
                if (Math.abs(velYaw) > 0.0005 || Math.abs(velPitch) > 0.0005) {
                    animRaf = requestAnimationFrame(tick);
                } else {
                    animRaf = 0;
                    velYaw = 0;
                    velPitch = 0;
                }
            }
            animRaf = requestAnimationFrame(tick);
        }

        function animateReset(playSound) {
            cancelAnim();
            if (!isRotatedFromDefault()) return;
            if (playSound) sfx.tick();
            var startYaw = yaw;
            var startPitch = pitch;
            var targetYaw = startYaw + wrapAngleDelta(DEFAULT_YAW - startYaw);
            var t0 = performance.now();
            var dur = 280;
            resetAnim = true;

            function step(now) {
                if (!resetAnim) return;
                var t = Math.min(1, (now - t0) / dur);
                var ease = 1 - Math.pow(1 - t, 3);
                yaw = startYaw + (targetYaw - startYaw) * ease;
                pitch = startPitch + (DEFAULT_PITCH - startPitch) * ease;
                render();
                if (t < 1) {
                    animRaf = requestAnimationFrame(step);
                } else {
                    yaw = DEFAULT_YAW;
                    pitch = DEFAULT_PITCH;
                    resetAnim = null;
                    animRaf = 0;
                    render();
                }
            }
            animRaf = requestAnimationFrame(step);
        }

        function setLevel(levelId) {
            if (!levelId) return;
            if (levelId === currentLevelId && boxes) {
                render();
                return;
            }
            var model = readTargetModel(levelId);
            if (!model) return;
            cancelAnim();
            currentLevelId = levelId;
            boxes = model;
            yaw = DEFAULT_YAW;
            pitch = DEFAULT_PITCH;
            velYaw = 0;
            velPitch = 0;
            render();
        }

        // The canvas got another size: same angle, new scale
        function refit() {
            if (!boxes) return;
            boxes = readTargetModel(currentLevelId) || boxes;
            render();
        }

        function bindInteractions() {
            goalBoxEl = document.getElementById("goal");
            hintEl = document.getElementById("goal-orbit-hint");
            resetViewBtnEl = document.getElementById("goal-reset-view");
            if (!goalCanvasRef || !goalBoxEl) return;

            var lastX = 0;
            var lastY = 0;
            var movedDist = 0;
            var playedGrab = false;

            goalCanvasRef.addEventListener("pointerdown", function (e) {
                if (e.button !== 0 && e.pointerType === "mouse") return;
                if (!boxes) return;
                e.preventDefault();
                cancelAnim();
                dragging = true;
                lastX = e.clientX;
                lastY = e.clientY;
                movedDist = 0;
                playedGrab = false;
                velYaw = 0;
                velPitch = 0;
                goalBoxEl.classList.add("is-dragging");
                try { goalCanvasRef.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            });

            goalCanvasRef.addEventListener("pointermove", function (e) {
                if (!dragging) return;
                var invScale = 1 / Math.max(0.25, currentStageScale);
                var dx = (e.clientX - lastX) * invScale;
                var dy = (e.clientY - lastY) * invScale;
                lastX = e.clientX;
                lastY = e.clientY;
                movedDist += Math.abs(dx) + Math.abs(dy);
                if (!playedGrab && movedDist > 4) {
                    playedGrab = true;
                    sfx.grab();
                }
                var dYaw = dx * 0.0125;
                var dPitch = -dy * 0.0105;
                yaw += dYaw;
                pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch + dPitch));
                velYaw = velYaw * 0.45 + dYaw * 0.55;
                velPitch = velPitch * 0.45 + dPitch * 0.55;
                render();
            });

            function endDrag(e) {
                if (!dragging) return;
                dragging = false;
                goalBoxEl.classList.remove("is-dragging");
                try {
                    if (goalCanvasRef.hasPointerCapture(e.pointerId)) {
                        goalCanvasRef.releasePointerCapture(e.pointerId);
                    }
                } catch (err) { /* ignore */ }
                if (Math.abs(velYaw) > 0.0025 || Math.abs(velPitch) > 0.0025) {
                    startInertia();
                }
            }

            goalCanvasRef.addEventListener("pointerup", endDrag);
            goalCanvasRef.addEventListener("pointercancel", endDrag);
            goalCanvasRef.addEventListener("dblclick", function (e) {
                e.preventDefault();
                animateReset(true);
            });

            if (resetViewBtnEl) {
                resetViewBtnEl.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
                resetViewBtnEl.addEventListener("click", function (e) {
                    e.stopPropagation();
                    animateReset(true);
                });
            }
        }

        return {
            hasModel: function () { return !!boxes; },
            setLevel: setLevel,
            render: render,
            refit: refit,
            reset: animateReset,
            bindInteractions: bindInteractions,
            getAngles: function () { return { yaw: yaw, pitch: pitch }; }
        };
    })();

    function installCanvasCentering() {
        stageCanvasRef = document.getElementById("canvas");
        goalCanvasRef = document.getElementById("goal-canvas");
        if (!stageCanvasRef || !goalCanvasRef) return;

        stageRealCtx = stageCanvasRef.getContext("2d");
        goalRealCtx = goalCanvasRef.getContext("2d");
        if (!stageRealCtx || !goalRealCtx) return;

        var passIndex = 0;
        var depth = 0;
        var passes = [[], []];
        var currentPts = [];
        var fillStyle = "#000";
        var strokeStyle = "#000";
        var stack = [];
        var tx = 0;
        var ty = 0;

        var recorder = {
            get fillStyle() { return fillStyle; },
            set fillStyle(v) { fillStyle = v; },
            get strokeStyle() { return strokeStyle; },
            set strokeStyle(v) { strokeStyle = v; },
            lineWidth: 1,
            font: "",
            shadowColor: "",
            shadowBlur: 0,
            shadowOffsetX: 0,
            shadowOffsetY: 0,

            clearRect: function () {
                passIndex = 0;
                depth = 0;
                passes = [[], []];
                currentPts = [];
                stack = [];
                tx = 0;
                ty = 0;
            },
            save: function () {
                stack.push({ fillStyle: fillStyle, strokeStyle: strokeStyle, tx: tx, ty: ty });
                depth++;
            },
            restore: function () {
                var prev = stack.pop();
                if (prev) {
                    fillStyle = prev.fillStyle;
                    strokeStyle = prev.strokeStyle;
                    tx = prev.tx;
                    ty = prev.ty;
                }
                depth--;
                if (depth === 0) {
                    passIndex++;
                    if (passIndex === 2) {
                        lastStagePolys = passes[0];
                        lastGoalPolys = passes[1];
                        lastStageHasEmptyWall = false;
                        for (var i = 0; i < lastStagePolys.length; i++) {
                            if (isGrayStyle(lastStagePolys[i].style)) {
                                lastStageHasEmptyWall = true;
                                break;
                            }
                        }
                        // Draw immediately (so there's never a blank frame),
                        // then sync DOM/solved padding right before paint.
                        drawStageWithLayout(false);
                        drawGoal();
                        if (typeof onRenderFlush === "function") {
                            Promise.resolve().then(onRenderFlush);
                        }
                    }
                }
            },
            translate: function (x, y) {
                // Depth 1 is Main.purs's hardcoded screen offset (2, 284) or (1280, 380).
                // Ignore it so all recorded polygons live in clean local isometric coordinates.
                if (depth > 1) {
                    tx += x;
                    ty += y;
                }
            },
            scale: function () {},
            rotate: function () {},
            beginPath: function () {
                currentPts = [];
            },
            moveTo: function (x, y) {
                currentPts.push(x + tx, y + ty);
            },
            lineTo: function (x, y) {
                currentPts.push(x + tx, y + ty);
            },
            closePath: function () {},
            rect: function () {},
            arc: function () {},
            clip: function () {},
            stroke: function () {},
            fillText: function () {},
            fill: function () {
                if (currentPts.length >= 4 && passIndex < 2) {
                    passes[passIndex].push({
                        style: fillStyle,
                        pts: currentPts.slice()
                    });
                }
            }
        };

        var origGetContext = stageCanvasRef.getContext.bind(stageCanvasRef);
        stageCanvasRef.getContext = function (type) {
            if (type === "2d") return recorder;
            return origGetContext.apply(stageCanvasRef, arguments);
        };
    }

    installCanvasCentering();

    // -------------------------------------------------------------------------
    // Viewport Scaling (fitStage)
    // -------------------------------------------------------------------------
    var MARGIN = 12;

    // On a phone the canvases take the size of their boxes, on a computer the one in index.html
    function sizeCanvas(canvas, width, height) {
        if (!canvas) return false;
        if (onPhone()) {
            width = canvas.clientWidth * 2;
            height = canvas.clientHeight * 2;
        }
        if (!width || !height || (canvas.width === width && canvas.height === height)) return false;
        canvas.width = width;
        canvas.height = height;
        return true;
    }

    function sizeCanvases() {
        if (sizeCanvas(stageCanvasRef, 1292, 428)) {
            var card = document.getElementById("stage-card");
            drawStageWithLayout(!!card && card.classList.contains("is-solved"));
        }
        if (sizeCanvas(goalCanvasRef, 596, 352)) goal3D.refit();
    }

    function fitStage(container) {
        sizeCanvases();
        if (onPhone()) {
            currentStageScale = 1;
            return;
        }
        var w = container.offsetWidth;
        var h = container.offsetHeight;
        if (!w || !h) return;
        var root = document.documentElement;
        var vw = root.clientWidth || window.innerWidth;
        var vh = root.clientHeight || window.innerHeight;
        var s = Math.min((vw - 2 * MARGIN) / w, (vh - 2 * MARGIN) / h);
        if (!(s > 0)) s = 1;
        currentStageScale = s;
        container.style.setProperty("--owa-scale", s.toFixed(4));
    }

    var earlyContainer = document.getElementById("container");
    if (earlyContainer) fitStage(earlyContainer);

    function onReady(fn) {
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
        else fn();
    }

    // -------------------------------------------------------------------------
    // Custom UI Controller, Score/Progress HUD, Audio State-Diff & Keyboard
    // -------------------------------------------------------------------------
    var menuOpen = false;
    var menuFocusedIndex = -1;
    var menuButtons = [];

    function closeMenu(returnFocus) {
        if (!menuOpen) return;
        menuOpen = false;
        var menu = document.getElementById("level-menu");
        var trigger = document.getElementById("level-trigger");
        if (menu) menu.hidden = true;
        if (trigger) {
            trigger.setAttribute("aria-expanded", "false");
            if (returnFocus) trigger.focus();
            else trigger.blur();
        }
    }

    // Keyboard capture runs BEFORE main.js's window keydown listener.
    var SCROLL_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, " ": 1, Spacebar: 1 };
    var MENU_BLOCK_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Enter: 1, Escape: 1, r: 1, R: 1, n: 1, N: 1, p: 1, P: 1 };

    window.addEventListener("keydown", function (e) {
        // Never hijack Cmd/Ctrl/Alt browser shortcuts (e.g. Cmd+R reload on macOS).
        if (e.metaKey || e.ctrlKey || e.altKey) {
            if (e.key === "r" || e.key === "R" || e.key === "n" || e.key === "N" || e.key === "p" || e.key === "P") {
                e.stopImmediatePropagation();
            }
            return;
        }

        if (menuOpen) {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopImmediatePropagation();
                closeMenu(false);
                return;
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (menuButtons.length > 0) {
                    var delta = e.key === "ArrowDown" ? 1 : -1;
                    menuFocusedIndex = (menuFocusedIndex + delta + menuButtons.length) % menuButtons.length;
                    menuButtons.forEach(function (b, idx) {
                        b.classList.toggle("is-focused", idx === menuFocusedIndex);
                    });
                    if (menuButtons[menuFocusedIndex]) menuButtons[menuFocusedIndex].focus();
                }
                return;
            }
            if (e.key === "Enter" && menuFocusedIndex >= 0 && menuButtons[menuFocusedIndex]) {
                e.preventDefault();
                e.stopImmediatePropagation();
                menuButtons[menuFocusedIndex].click();
                return;
            }
            if (MENU_BLOCK_KEYS[e.key]) {
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
        }

        var t = e.target;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;

        if (e.key === "m" || e.key === "M") {
            e.preventDefault();
            e.stopImmediatePropagation();
            var muteBtn = document.getElementById("btn-mute");
            if (muteBtn) muteBtn.click();
            return;
        }

        if (SCROLL_KEYS[e.key]) {
            e.preventDefault();
        }
    }, true);

    // A swipe over the lists scrolls the page, a function held for a moment can be dragged
    function sortWithThumbs() {
        if (!window.Sortable || !window.Sortable.get) return;
        ["available", "program"].forEach(function (id) {
            var list = window.Sortable.get(document.getElementById(id));
            if (!list) return;
            list.option("delay", onPhone() ? 170 : 0);
            list.option("delayOnTouchOnly", true);
            list.option("touchStartThreshold", 6);
        });
    }

    // The guide speaks of clicking, a phone has thumbs
    var clicks = [];

    function guideForThumbs(helpEl) {
        if (!helpEl) return;
        if (!onPhone()) {
            clicks.forEach(function (c) { if (c.node.data === c.tap) c.node.data = c.click; });
            clicks = [];
            return;
        }
        var walker = document.createTreeWalker(helpEl, NodeFilter.SHOW_TEXT, null, false);
        clicks = clicks.filter(function (c) { return helpEl.contains(c.node); });
        for (var node = walker.nextNode(); node; node = walker.nextNode()) {
            var text = node.data.replace(/\bclicking on\b/g, "tapping").replace(/\bclicking\b/g, "tapping").replace(/\bclick on\b/g, "tap").replace(/\bclick\b/g, "tap").replace(/\bClick on\b/g, "Tap").replace(/\bClick\b/g, "Tap");
            if (text === node.data) continue;
            clicks.push({ node: node, click: node.data, tap: text });
            node.data = text;
        }
    }

    onReady(function () {
        var container = document.getElementById("container");
        if (!container) return;

        function fit() { fitStage(container); }
        fit();
        goal3D.bindInteractions();
        window.addEventListener("resize", fit);
        if (window.ResizeObserver) new ResizeObserver(fit).observe(container);
        if (phoneQuery.addEventListener) phoneQuery.addEventListener("change", function () {
            fit();
            sortWithThumbs();
            guideForThumbs(document.getElementById("help"));
        });
        sortWithThumbs();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

        var selectEl = document.getElementById("levels");
        var messageEl = document.getElementById("message");
        var solvedPtsEl = document.getElementById("solved-points");
        var nextBtnEl = document.getElementById("nextlevel");
        var resetBtnEl = document.getElementById("reset");
        var availEl = document.getElementById("available");
        var progEl = document.getElementById("program");
        var stageCardEl = document.getElementById("stage-card");
        var stageStatusEl = document.getElementById("stage-status");
        var goalBadgeEl = document.getElementById("goal-badge");
        var availCountEl = document.getElementById("avail-count");
        var progCountEl = document.getElementById("prog-count");
        var hudSolvedEl = document.getElementById("hud-solved-val");
        var hudScoreEl = document.getElementById("hud-score-val");
        var hudScorePillEl = document.getElementById("hud-score");

        var triggerEl = document.getElementById("level-trigger");
        var triggerStatusEl = document.getElementById("level-trigger-status");
        var triggerIdEl = document.getElementById("level-trigger-id");
        var triggerNameEl = document.getElementById("level-trigger-name");
        var triggerDiffEl = document.getElementById("level-trigger-diff");
        var menuEl = document.getElementById("level-menu");
        var prevBtnEl = document.getElementById("btn-prev-level");
        var nextNavBtnEl = document.getElementById("btn-next-level");
        var muteBtnEl = document.getElementById("btn-mute");

        // Sound mute button state
        function updateMuteUI() {
            if (!muteBtnEl) return;
            muteBtnEl.classList.toggle("is-muted", isMuted);
            muteBtnEl.setAttribute("aria-pressed", isMuted ? "true" : "false");
            muteBtnEl.title = isMuted ? "Unmute sound (M)" : "Mute sound (M)";
        }
        updateMuteUI();

        if (muteBtnEl) {
            muteBtnEl.addEventListener("click", function () {
                isMuted = !isMuted;
                try { window.localStorage.setItem(MUTE_KEY, isMuted ? "1" : "0"); } catch (err) { /* ignore */ }
                updateMuteUI();
                if (!isMuted) sfx.tick();
            });
        }

        // Solved & Score tracking (backward-compatible with owa-cube-composer-solved)
        var KEY = "owa-cube-composer-solved";
        var credited = {};
        try {
            var saved = JSON.parse(window.localStorage.getItem(KEY) || "{}");
            if (saved && typeof saved === "object") credited = saved;
        } catch (err) {
            credited = {};
        }

        // Visually solved levels (includes credited + any level visibly solved on revisit)
        var visuallySolved = {};
        for (var sk in credited) {
            if (Object.prototype.hasOwnProperty.call(credited, sk) && credited[sk] === true) {
                visuallySolved[sk] = true;
            }
        }
        var seenUnsolved = {};
        var levelCatalog = [];
        var levelById = {};
        var lastAwardedLevel = null;
        var lastAwardedPts = 0;

        function readCatalog() {
            if (!selectEl) return;
            var opts = selectEl.options;
            if (!opts || opts.length === 0) return;
            levelCatalog = [];
            levelById = {};
            for (var i = 0; i < opts.length; i++) {
                var parsed = parseLevelOption(opts[i].value, opts[i].textContent);
                levelCatalog.push(parsed);
                levelById[parsed.id] = parsed;
            }
        }

        function computeStats() {
            var solvedCount = 0;
            var score = 0;
            for (var i = 0; i < levelCatalog.length; i++) {
                var lv = levelCatalog[i];
                if (credited[lv.id] === true) {
                    solvedCount++;
                    score += lv.points;
                }
            }
            return { solvedCount: solvedCount, totalCount: levelCatalog.length || 25, score: score };
        }

        function triggerScoreBump() {
            if (!hudScorePillEl) return;
            hudScorePillEl.classList.remove("score-bump");
            void hudScorePillEl.offsetWidth;
            hudScorePillEl.classList.add("score-bump");
        }

        function selectLevelById(id) {
            if (!selectEl || !id || selectEl.value === id) {
                closeMenu(false);
                return;
            }
            selectEl.value = id;
            selectEl.dispatchEvent(new Event("change", { bubbles: true }));
            closeMenu(false);
        }

        function stepLevel(delta) {
            if (!selectEl || levelCatalog.length === 0) return;
            var cur = selectEl.value;
            var idx = -1;
            for (var i = 0; i < levelCatalog.length; i++) {
                if (levelCatalog[i].id === cur) { idx = i; break; }
            }
            var nextIdx = idx + delta;
            if (nextIdx >= 0 && nextIdx < levelCatalog.length) {
                selectLevelById(levelCatalog[nextIdx].id);
            }
        }

        if (prevBtnEl) prevBtnEl.addEventListener("click", function () { stepLevel(-1); });
        if (nextNavBtnEl) nextNavBtnEl.addEventListener("click", function () { stepLevel(1); });

        function renderLevelMenu() {
            if (!menuEl || !selectEl) return;
            readCatalog();
            var curId = selectEl.value;
            var stats = computeStats();

            // Group levels by chapter
            var byChapter = {};
            var chapterOrder = [];
            for (var i = 0; i < levelCatalog.length; i++) {
                var lv = levelCatalog[i];
                if (!byChapter[lv.chapter]) {
                    byChapter[lv.chapter] = [];
                    chapterOrder.push(lv.chapter);
                }
                byChapter[lv.chapter].push(lv);
            }

            menuEl.innerHTML = "";
            menuButtons = [];
            menuFocusedIndex = -1;

            var header = document.createElement("div");
            header.className = "level-menu-header";
            var title = document.createElement("span");
            title.className = "level-menu-title";
            title.textContent = "SELECT LEVEL";
            var summary = document.createElement("span");
            summary.className = "level-menu-summary";
            summary.textContent = stats.solvedCount + " / " + stats.totalCount + " solved · " + stats.score + " pts";
            header.appendChild(title);
            header.appendChild(summary);
            menuEl.appendChild(header);

            var grid = document.createElement("div");
            grid.className = "level-menu-grid";
            var leftCol = document.createElement("div");
            leftCol.className = "level-menu-col";
            var rightCol = document.createElement("div");
            rightCol.className = "level-menu-col";

            var half = Math.ceil(chapterOrder.length / 2);

            chapterOrder.forEach(function (chKey, chIdx) {
                var levels = byChapter[chKey];
                var group = document.createElement("div");
                group.className = "chapter-group";

                var chSolved = 0;
                for (var j = 0; j < levels.length; j++) {
                    if (visuallySolved[levels[j].id]) chSolved++;
                }

                var chHead = document.createElement("div");
                chHead.className = "chapter-head";
                var chTitle = document.createElement("span");
                chTitle.className = "chapter-title";
                chTitle.textContent = CHAPTER_NAMES[chKey] || ("Chapter " + chKey);
                var chProg = document.createElement("span");
                chProg.className = "chapter-progress" + (chSolved === levels.length ? " is-complete" : "");
                chProg.textContent = chSolved + "/" + levels.length;
                chHead.appendChild(chTitle);
                chHead.appendChild(chProg);
                group.appendChild(chHead);

                var list = document.createElement("div");
                list.className = "chapter-list";

                levels.forEach(function (lv) {
                    var btn = document.createElement("button");
                    btn.type = "button";
                    btn.setAttribute("role", "option");
                    var isActive = lv.id === curId;
                    var isDone = !!visuallySolved[lv.id];
                    btn.setAttribute("aria-selected", isActive ? "true" : "false");
                    btn.className = "level-opt" + (isActive ? " is-active" : "");

                    var check = document.createElement("span");
                    check.className = "level-opt-check" + (isDone ? " is-solved" : "");
                    check.textContent = isDone ? "✓" : "";

                    var idSpan = document.createElement("span");
                    idSpan.className = "level-opt-id";
                    idSpan.textContent = lv.id;

                    var nameSpan = document.createElement("span");
                    nameSpan.className = "level-opt-name";
                    nameSpan.textContent = lv.name;

                    var diffSpan = document.createElement("span");
                    diffSpan.className = "level-opt-diff diff-" + lv.difficulty.toLowerCase();
                    diffSpan.textContent = lv.difficulty;

                    btn.appendChild(check);
                    btn.appendChild(idSpan);
                    btn.appendChild(nameSpan);
                    btn.appendChild(diffSpan);

                    btn.addEventListener("click", function () {
                        selectLevelById(lv.id);
                    });

                    if (isActive) menuFocusedIndex = menuButtons.length;
                    menuButtons.push(btn);
                    list.appendChild(btn);
                });

                group.appendChild(list);
                if (chIdx < half) leftCol.appendChild(group);
                else rightCol.appendChild(group);
            });

            grid.appendChild(leftCol);
            grid.appendChild(rightCol);
            menuEl.appendChild(grid);
        }

        function openMenu() {
            if (menuOpen) {
                closeMenu(false);
                return;
            }
            renderLevelMenu();
            menuOpen = true;
            if (menuEl) menuEl.hidden = false;
            if (triggerEl) triggerEl.setAttribute("aria-expanded", "true");
            if (onPhone() && menuEl && menuButtons[menuFocusedIndex]) {
                var current = menuButtons[menuFocusedIndex].getBoundingClientRect();
                var frame = menuEl.getBoundingClientRect();
                menuEl.scrollTop += current.top - frame.top - (frame.height - current.height) / 2;
            }
            sfx.tick();
        }

        if (triggerEl) {
            triggerEl.addEventListener("click", function (e) {
                e.stopPropagation();
                openMenu();
            });
        }

        document.addEventListener("click", function (e) {
            if (!menuOpen) return;
            var picker = document.getElementById("level-picker");
            if (picker && !picker.contains(e.target)) {
                closeMenu(false);
            }
        });

        // Track user-initiated Reset intent for accurate SFX
        var lastActionWasReset = false;
        if (resetBtnEl) {
            resetBtnEl.addEventListener("click", function () {
                lastActionWasReset = true;
            }, true);
        }
        window.addEventListener("keydown", function (e) {
            if (!menuOpen && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "r" || e.key === "R")) {
                lastActionWasReset = true;
            }
        }, true);

        // State-diff tracking for deterministic SFX & UI sync
        var initialized = false;
        var prevLevel = null;
        var prevProgramKey = "";
        var prevProgramLen = 0;
        var prevSolved = false;

        function getListIds(ul) {
            if (!ul) return [];
            var out = [];
            for (var i = 0; i < ul.children.length; i++) {
                var id = ul.children[i].getAttribute("id");
                if (id) out.push(id);
            }
            return out;
        }

        function syncAll() {
            if (!selectEl || !messageEl) return;
            readCatalog();
            var curLevel = selectEl.value;
            if (!curLevel) return;

            var isSolved = messageEl.style.visibility === "visible";
            var progIds = getListIds(progEl);
            var availIds = getListIds(availEl);
            var progKey = progIds.join(",");
            var lvMeta = levelById[curLevel] || parseLevelOption(curLevel, curLevel);

            // Re-replay stage canvas with solved-aware bottom margin before paint
            drawStageWithLayout(isSolved);
            goal3D.setLevel(curLevel);
            drawGoal();
            guideForThumbs(document.getElementById("help"));
            if (onPhone() && prevLevel !== null && curLevel !== prevLevel) {
                document.getElementById("container").scrollTop = 0;
            }

            // Score crediting: only credit when this session saw the level unsolved first
            var earnedNow = 0;
            if (!isSolved) {
                seenUnsolved[curLevel] = true;
                if (lastAwardedLevel === curLevel) {
                    lastAwardedLevel = null;
                    lastAwardedPts = 0;
                }
            } else {
                visuallySolved[curLevel] = true;
                if (seenUnsolved[curLevel] && credited[curLevel] !== true) {
                    credited[curLevel] = true;
                    earnedNow = lvMeta.points;
                    lastAwardedLevel = curLevel;
                    lastAwardedPts = earnedNow;
                    try {
                        window.localStorage.setItem(KEY, JSON.stringify(credited));
                    } catch (err) { /* storage unavailable */ }
                    var newStats = computeStats();
                    try {
                        if (window.OWA && typeof window.OWA.score === "function") {
                            window.OWA.score(newStats.score, { unit: "pts" });
                        }
                    } catch (err) { /* host not present */ }
                    triggerScoreBump();
                }
            }

            // State-diff SFX (skipped on initial page load)
            if (initialized) {
                if (curLevel !== prevLevel) {
                    sfx.tick();
                } else if (isSolved && !prevSolved) {
                    sfx.success();
                } else if (progKey !== prevProgramKey) {
                    if (progIds.length === 0 && prevProgramLen > 0 && (lastActionWasReset || prevProgramLen > 1)) {
                        sfx.reset();
                    } else if (progIds.length > prevProgramLen) {
                        if (!isSolved && (availIds.length === 0 || lastStageHasEmptyWall)) {
                            sfx.miss();
                        } else {
                            sfx.add();
                        }
                    } else if (progIds.length < prevProgramLen) {
                        sfx.remove();
                    } else {
                        if (!isSolved && lastStageHasEmptyWall) {
                            sfx.miss();
                        } else {
                            sfx.reorder();
                        }
                    }
                }
            }
            lastActionWasReset = false;
            initialized = true;
            prevLevel = curLevel;
            prevProgramKey = progKey;
            prevProgramLen = progIds.length;
            prevSolved = isSolved;

            // Update Top Bar Custom Level Trigger & Prev/Next buttons
            if (triggerIdEl) triggerIdEl.textContent = lvMeta.id;
            if (triggerNameEl) triggerNameEl.textContent = lvMeta.name;
            if (triggerDiffEl) {
                triggerDiffEl.textContent = lvMeta.difficulty;
                triggerDiffEl.className = "diff-badge diff-" + lvMeta.difficulty.toLowerCase();
            }
            if (triggerStatusEl) {
                var isDone = !!visuallySolved[curLevel];
                triggerStatusEl.classList.toggle("is-solved", isDone);
                triggerStatusEl.textContent = isDone ? "✓" : "•";
            }

            var curIdx = -1;
            for (var i = 0; i < levelCatalog.length; i++) {
                if (levelCatalog[i].id === curLevel) { curIdx = i; break; }
            }
            if (prevBtnEl) prevBtnEl.disabled = curIdx <= 0;
            if (nextNavBtnEl) nextNavBtnEl.disabled = curIdx < 0 || curIdx >= levelCatalog.length - 1;

            // Update Score & Progress HUD
            var stats = computeStats();
            if (hudSolvedEl) hudSolvedEl.textContent = stats.solvedCount + " / " + stats.totalCount;
            if (hudScoreEl) hudScoreEl.textContent = String(stats.score);

            // Update Stage Status & Solved Banner
            if (stageCardEl) stageCardEl.classList.toggle("is-solved", isSolved);
            if (goalBadgeEl) {
                goalBadgeEl.classList.toggle("is-matched", isSolved);
                goalBadgeEl.textContent = isSolved ? "Matched ✓" : "Target";
            }
            if (stageStatusEl) {
                if (isSolved) {
                    stageStatusEl.textContent = "Solved · " + progIds.length + (progIds.length === 1 ? " function" : " functions");
                    stageStatusEl.className = "status-chip status-solved";
                } else if (progIds.length === 0) {
                    stageStatusEl.textContent = "Initial shape";
                    stageStatusEl.className = "status-chip";
                } else if (lastStageHasEmptyWall) {
                    stageStatusEl.textContent = "Empty output";
                    stageStatusEl.className = "status-chip status-empty";
                } else {
                    stageStatusEl.textContent = progIds.length + (progIds.length === 1 ? " function" : " functions") + " · " + (progIds.length + 1) + " steps";
                    stageStatusEl.className = "status-chip status-active";
                }
            }
            if (solvedPtsEl) {
                if (isSolved && lastAwardedLevel === curLevel && lastAwardedPts > 0) {
                    solvedPtsEl.textContent = "+" + lastAwardedPts + " pts";
                } else {
                    solvedPtsEl.textContent = "";
                }
            }
            if (nextBtnEl) {
                var isLastLevel = curIdx >= 0 && curIdx === levelCatalog.length - 1;
                nextBtnEl.style.display = isLastLevel ? "none" : "";
            }

            // Update Composer Counts & Reset Button state
            if (availCountEl) availCountEl.textContent = String(availIds.length);
            if (progCountEl) progCountEl.textContent = String(progIds.length);
            if (resetBtnEl) resetBtnEl.classList.toggle("is-disabled", progIds.length === 0);
        }

        onRenderFlush = syncAll;

        var pending = false;
        function scheduleSync() {
            if (pending) return;
            pending = true;
            setTimeout(function () {
                pending = false;
                syncAll();
            }, 0);
        }

        if (window.MutationObserver) {
            var obs = new MutationObserver(scheduleSync);
            if (messageEl) obs.observe(messageEl, { attributes: true, attributeFilter: ["style"] });
            if (selectEl) obs.observe(selectEl, { childList: true });
            if (availEl) obs.observe(availEl, { childList: true });
            if (progEl) obs.observe(progEl, { childList: true });
        }
        ["click", "keyup", "change", "drop", "dragend", "touchend", "mouseup"].forEach(function (type) {
            document.addEventListener(type, scheduleSync, true);
        });

        // Initial sync after main.js runs its startup render.
        syncAll();
    });
})();
