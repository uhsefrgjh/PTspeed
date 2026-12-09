import {
    PolyMod,
    MixinType
} from "https://cdn.polymodloader.com/pml/PolyModLoader/0.6.3/PolyTypes.js";

/*
 * Speed Control – PolyTrack mod (PolyModLoader, PolyTrack 0.6.3)
 *
 * Two keys change the speed of YOUR car in steps of 10 %:
 *   K = -10 %   L = +10 %   (both can be rebound in Settings -> Controls)
 *
 * How it works:
 *   The car physics lives in polytrack_physics.wasm, which steps the car's
 *   physics world with a fixed time step of 0.001 s per frame. When the
 *   simulation worker loads that WASM, this mod rewrites those two
 *   `f32.const 0.001` instructions into a load from a small memory slot
 *   (`i32.const 16; f32.load`, same byte length). Before each physics update
 *   of the player's own car the worker writes 0.001 * multiplier into that
 *   slot. The car then covers multiplier times the normal distance per frame.
 *   Ghost cars and replay verification always use the normal 0.001.
 */

const CHANNEL_NAME = "speedcontrol-mod";
const MIN_LEVEL = 1;   // 10 %
const MAX_LEVEL = 50;  // 500 %
const BASE_LEVEL = 10; // 100 %

// ---------------------------------------------------------------------------
// Code injected into simulation_worker.bundle.js (runs inside the worker).
// ---------------------------------------------------------------------------

// Installed right before PolyTrackPhysics() is called: patches the WASM bytes.
const WORKER_WASM_PATCH = `(function () {
  var SLOT = 16;
  var PATTERN = [0x28,0x02,0x18,0x28,0x02,0x04,0x22,0x07,0x43,0x6f,0x12,0x83,0x3a,0x41,0x00,0x43,0x6f,0x12,0x83,0x3a];
  var REPLACEMENT = [0x41, SLOT, 0x2a, 0x02, 0x00];
  self.__scPatched = false;
  self.__scMult = 1;
  function patchBytes(bytes) {
    var first = PATTERN[0];
    outer: for (var i = bytes.indexOf(first); i !== -1 && i <= bytes.length - PATTERN.length; i = bytes.indexOf(first, i + 1)) {
      for (var j = 1; j < PATTERN.length; j++) { if (bytes[i + j] !== PATTERN[j]) continue outer; }
      var p = i + 8;
      for (var k = 0; k < 5; k++) { bytes[p + k] = REPLACEMENT[k]; bytes[p + 7 + k] = REPLACEMENT[k]; }
      return true;
    }
    return false;
  }
  function tryPatch(src) {
    if (self.__scPatched) return src;
    var bytes = null;
    if (src instanceof ArrayBuffer) bytes = new Uint8Array(src.slice(0));
    else if (ArrayBuffer.isView(src)) bytes = new Uint8Array(src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength));
    if (!bytes) return src;
    if (patchBytes(bytes) && WebAssembly.validate(bytes)) {
      self.__scPatched = true;
      console.log("[SpeedControl] physics WASM patched");
      return bytes;
    }
    return src;
  }
  var origInstantiate = WebAssembly.instantiate.bind(WebAssembly);
  WebAssembly.instantiate = function (src, imports) { return origInstantiate(tryPatch(src), imports); };
  if (WebAssembly.instantiateStreaming) {
    WebAssembly.instantiateStreaming = function (resp, imports) {
      return Promise.resolve(resp)
        .then(function (r) { return r.arrayBuffer(); })
        .then(function (buf) { return WebAssembly.instantiate(buf, imports); });
    };
  }
})(), `;

// Runs first thing after the physics module is ready.
const WORKER_ON_READY = `
  t.HEAPF32[4] = 0.001;
  if (!self.__scPatched) console.warn("[SpeedControl] could not patch physics WASM - mod inactive");
  try {
    self.__scChannel = new BroadcastChannel("${CHANNEL_NAME}");
    self.__scChannel.onmessage = function (ev) {
      var m = ev.data && ev.data.multiplier;
      if (typeof m === "number" && isFinite(m) && m > 0) self.__scMult = m;
    };
    self.__scChannel.postMessage({ type: "hello" });
  } catch (err) { console.warn("[SpeedControl] BroadcastChannel failed", err); }
`;

// Start of the per-car physics update function n(e, r).
const WORKER_BEFORE_UPDATE = `
            const __scM = (e.userControls != null && self.__scPatched) ? self.__scMult : 1;
            t.HEAPF32[4] = 0.001 * __scM;
`;

// Replaces the return statement of n(e, r).
const WORKER_AFTER_UPDATE = `t.HEAPF32[4] = 0.001;
            const __scBuf = new Uint8Array(t.HEAPU8.buffer, i, 227).slice().buffer;
            if (__scM !== 1) {
              const __scView = new DataView(__scBuf);
              __scView.setFloat32(7, __scView.getFloat32(7, true) * __scM, true);
            }
            return __scBuf;`;

// ---------------------------------------------------------------------------
// The mod (runs on the main thread).
// ---------------------------------------------------------------------------

class SpeedControlMod extends PolyMod {
    level = BASE_LEVEL;
    channel = null;
    overlay = null;
    hideTimer = null;

    init = (pml) => {
        this.pml = pml;
        // Changes physics: tells PML this is not vanilla compatible (multiplayer etc.).
        this.touchingPhysics = true;

        try {
            this.channel = new BroadcastChannel(CHANNEL_NAME);
            this.channel.onmessage = (ev) => {
                if (ev.data && ev.data.type === "hello") this.broadcast();
            };
        } catch (err) {
            console.error("[SpeedControl] BroadcastChannel not available", err);
        }

        pml.registerBindCategory("Speed Control");
        pml.registerKeybind("Speed -10%", "speedControlDecrease", "keydown", "KeyK", null,
            (e) => this.onKey(e, -1));
        pml.registerKeybind("Speed +10%", "speedControlIncrease", "keydown", "KeyL", null,
            (e) => this.onKey(e, +1));

        pml.registerSimWorkerMixin({
            type: MixinType.REPLACEBETWEEN,
            tokenStart: `PolyTrackPhysics().then(async (t) => {`,
            tokenEnd: `PolyTrackPhysics().then(async (t) => {`,
            func: WORKER_WASM_PATCH + `PolyTrackPhysics().then(async (t) => {` + WORKER_ON_READY
        });
        pml.registerSimWorkerMixin({
            type: MixinType.INSERT,
            token: `function n(e, r) {`,
            func: WORKER_BEFORE_UPDATE
        });
        pml.registerSimWorkerMixin({
            type: MixinType.REPLACEBETWEEN,
            tokenStart: `return new Uint8Array(t.HEAPU8.buffer, i, 227).slice().buffer;`,
            tokenEnd: `return new Uint8Array(t.HEAPU8.buffer, i, 227).slice().buffer;`,
            func: WORKER_AFTER_UPDATE
        });
    };

    get multiplier() {
        return this.level / 10;
    }

    onKey = (e, direction) => {
        if (e.repeat) return; // one press = one step
        const target = e.target;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
        const next = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, this.level + direction));
        this.level = next;
        this.broadcast();
        this.showOverlay();
    };

    broadcast() {
        if (this.channel) this.channel.postMessage({ multiplier: this.multiplier });
    }

    showOverlay() {
        if (!this.overlay) {
            const el = document.createElement("div");
            el.style.cssText = [
                "position:fixed", "top:12px", "left:50%", "transform:translateX(-50%)",
                "z-index:100000", "padding:6px 14px", "border-radius:6px",
                "background:rgba(20,24,48,0.85)", "color:#fff", "pointer-events:none",
                "font:bold 18px sans-serif", "transition:opacity 0.3s"
            ].join(";");
            document.body.appendChild(el);
            this.overlay = el;
        }
        const percent = this.level * 10;
        this.overlay.textContent = `Speed: ${percent}%`;
        this.overlay.style.opacity = "1";
        clearTimeout(this.hideTimer);
        // Normal speed: fade out. Changed speed: keep a faint indicator visible.
        this.hideTimer = setTimeout(() => {
            this.overlay.style.opacity = this.level === BASE_LEVEL ? "0" : "0.45";
        }, 1500);
    }
}

export let polyMod = new SpeedControlMod();
