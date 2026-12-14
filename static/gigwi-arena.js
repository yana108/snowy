(function () {
  "use strict";

  const SPRITE_URLS = {
    gaze: [
      ["./media/sprites/gaze_0_0.png?v=7", "./media/sprites/gaze_0_1.png?v=7", "./media/sprites/gaze_0_2.png?v=7"],
      ["./media/sprites/gaze_1_0.png?v=7", "./media/sprites/gaze_1_1.png?v=7", "./media/sprites/gaze_1_2.png?v=7"],
      ["./media/sprites/gaze_2_0.png?v=7", "./media/sprites/gaze_2_1.png?v=7", "./media/sprites/gaze_2_2.png?v=7"],
    ],
    excited: "./media/sprites/expr_puppy.png?v=6",
    // Real iCloud album Snowy expressions (silky fur-edge cutouts!)
    expr: {
      wink: "./media/sprites/expr_wink.png?v=6",
      laugh: "./media/sprites/expr_laugh.png?v=6",
      tilt: "./media/sprites/expr_tilt.png?v=6",
      sideeye: "./media/sprites/expr_sideeye.png?v=6",
      bedhead: "./media/sprites/expr_bedhead.png?v=6",
      sleepy: "./media/sprites/expr_sleepy.png?v=6",
      puppy: "./media/sprites/expr_puppy.png?v=6",
      ski: "./media/sprites/expr_ski.png?v=6",
    },
    petBliss: "./media/sprites/pet_bliss.png?v=7",
    petSquish: "./media/sprites/pet_squish.png?v=7",
    // Full-body razor-clean transparent action cutouts (NO circle background!)
    bodyRun: "./media/sprites/body_run.png?v=3",
    bodyLeapFrisbee: "./media/sprites/body_leap_frisbee.png?v=3",
    bodyHoldBall: "./media/sprites/body_hold_ball.png?v=3",
    bodyHoldFrisbee: "./media/sprites/body_hold_frisbee.png?v=3",
    bodyRingReady: "./media/sprites/body_ring_ready.png?v=3",
    bodyTugBall: "./media/sprites/body_tug_ball.png?v=3",
    // Realistic toy sprites
    ball: "./media/sprites/gigwi_ball_real.png?v=3",
    frisbee: "./media/sprites/frisbee_real.png?v=3",
  };

  const MOOD_QUIPS = {
    gaze: "👀 Eyes locked on the toy — move around!",
    wink: "😉 Hey there! Bet you can't throw it past me!",
    laugh: "😜 Best day EVER! Throw it again!!",
    tilt: "🤨 Wait... did you just say 'ball'?!",
    sideeye: "😒 Really? No ball? Bold move.",
    bedhead: "⚡ Just woke up. Still ready for fetch.",
    sleepy: "😴 Five more minutes... unless you have a ball.",
    puppy: "🥺 Pleeease throw it? Just one more toss?",
    ski: "😎 Alps powder pro — still chasing balls in snow!",
  };

  const BALL_COLORWAYS = [
    { id: "purple-lime", label: "Purple-Lime Ball", filter: "none", fuzz: ["#C9EC2F", "#6F48D8", "#E6F987"] },
    { id: "orange-blue", label: "Orange-Blue Ball", filter: "hue-rotate(92deg) saturate(1.15)", fuzz: ["#F26E22", "#2C7DE8", "#FFD294"] },
    { id: "pink-yellow", label: "Pink-Yellow Ball", filter: "hue-rotate(34deg) saturate(1.15)", fuzz: ["#EA4D8B", "#F8E143", "#FFA6CA"] },
    { id: "mint-coral", label: "Mint-Coral Ball", filter: "hue-rotate(-78deg) saturate(1.08)", fuzz: ["#2BBF9B", "#FF7756", "#A7F0DB"] },
  ];

  const RING_PALETTE = {
    "ring-red": { id: "ring-red", label: "Red Ring", fill: "#F03E3E", dark: "#B02020", light: "#FF9B9B" },
    "ring-yellow": { id: "ring-yellow", label: "Yellow Ring", fill: "#F5C418", dark: "#B88B00", light: "#FFF1A6" },
    "ring-blue": { id: "ring-blue", label: "Blue Ring", fill: "#228BE6", dark: "#135A9E", light: "#99CEFF" },
    "ring-green": { id: "ring-green", label: "Green Ring", fill: "#2FB344", dark: "#1A7A2A", light: "#9CEEA9" },
    "ring-pink": { id: "ring-pink", label: "Pink Ring", fill: "#F06595", dark: "#B52E5D", light: "#FFBDD4" },
  };
  const RING_ORDER = ["ring-red", "ring-yellow", "ring-blue", "ring-green", "ring-pink"];
  const RING_GOLD_STYLE = { id: "ring-gold", label: "Gold Ring", fill: "#F5B700", dark: "#A67300", light: "#FFF6B8" };
  const RING_BEST_KEY = "snowy_ring_best_v1";

  function loadRingBest() {
    try {
      return Math.max(0, Number(localStorage.getItem(RING_BEST_KEY) || "0") || 0);
    } catch {
      return 0;
    }
  }

  function saveRingBest(val) {
    try {
      localStorage.setItem(RING_BEST_KEY, String(Math.max(0, Math.round(val))));
    } catch {}
  }

  class ToyAudio {
    constructor() {
      this.enabled = false;
      this.ctx = null;
    }
    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    squeak(pitchScale = 1) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1150 * pitchScale, now);
      osc.frequency.exponentialRampToValueAtTime(2080 * pitchScale, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(1420 * pitchScale, now + 0.13);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }
    whoosh() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }
    ringClink(pitch = 1) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(760 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(1180 * pitch, now + 0.07);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    }
    bounce(strength = 0.6) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.08);
      gain.gain.setValueAtTime(Math.min(0.11, 0.04 + strength * 0.07), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }
    pop() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(105, now + 0.17);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }
    goldChime() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      [980, 1480].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.055;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.09, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.17);
      });
    }
    bombBoom() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.36);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.39);
    }
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }
  function loadImg(url) {
    const img = new Image();
    img.decoding = "async";
    let retries = 0;
    img.onerror = () => {
      if (retries < 2) {
        retries += 1;
        setTimeout(() => {
          const sep = url.includes("?") ? "&" : "?";
          img.src = `${url}${sep}r=${retries}`;
        }, retries * 750);
      }
    };
    img.src = url;
    return img;
  }

  class SnowyPlayground {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.stageEl = opts.stageEl || canvas.parentElement;
      this.ctx = canvas.getContext("2d");
      this.opts = opts;
      this.audio = new ToyAudio();
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      this.imgs = {
        gaze: SPRITE_URLS.gaze.map((row) => row.map(loadImg)),
        excited: loadImg(SPRITE_URLS.excited),
        expr: Object.fromEntries(Object.entries(SPRITE_URLS.expr).map(([k, u]) => [k, loadImg(u)])),
        petBliss: loadImg(SPRITE_URLS.petBliss),
        petSquish: loadImg(SPRITE_URLS.petSquish),
        bodyRun: loadImg(SPRITE_URLS.bodyRun),
        bodyLeapFrisbee: loadImg(SPRITE_URLS.bodyLeapFrisbee),
        bodyHoldBall: loadImg(SPRITE_URLS.bodyHoldBall),
        bodyHoldFrisbee: loadImg(SPRITE_URLS.bodyHoldFrisbee),
        bodyRingReady: loadImg(SPRITE_URLS.bodyRingReady),
        bodyTugBall: loadImg(SPRITE_URLS.bodyTugBall),
        ball: loadImg(SPRITE_URLS.ball),
        frisbee: loadImg(SPRITE_URLS.frisbee),
      };

      this.W = 1100;
      this.H = 540;
      this.homeX = 820;
      this.homeY = 285;
      this.circleR = 178;
      this.groundY = 510;

      // Active toy: "ball" | "frisbee" | "ring"
      this.toyMode = "ball";
      this.ringColorId = "ring-mix";
      this.ringCount = 1;
      this.ringMixCursor = 0;

      // States: STALKING | AIMING | CHASING | LEAP_HOLD | TROTTING_BACK | KEEP_AWAY | TUG_OF_WAR | DROP_TEASE | RING_PLAY | RING_SHOWOFF | TOY_BROKEN
      this.state = "STALKING";
      this.stateTime = 0;
      this.time = 0;

      this.rallies = 0;
      this.airCatches = 0;
      this.ringsCaughtTotal = 0;
      this.colorIdx = 0;
      this.hpByToy = { ball: 100, frisbee: 100, ring: 100 };

      this.pointer = {
        x: 340,
        y: 260,
        insideStage: false,
        overInteractive: false,
        down: false,
        downX: 0,
        downY: 0,
        trail: [],
        waveEnergy: 0,
        lastX: 340,
        lastY: 260,
        pullSpeed: 0,
        idleTime: 0,
      };
      this.playMinX = 115;
      this.playMaxX = 900;
      this._suppressClickUntil = 0;

      // Primary projectile (used by Ball & Frisbee modes)
      this.proj = {
        x: 340,
        y: 260,
        vx: 0,
        vy: 0,
        r: 23,
        rot: 0,
        vrot: 0,
        scaleX: 1,
        scaleY: 1,
        heldBy: "pointer", // pointer | air | snowy | broken
        bounces: 0,
        toyType: "ball",
      };

      // Active airborne/bouncing carnival rings in Ring mode
      this.activeRings = [];
      this.ringRoundTotal = 0;
      this.ringRoundCaught = 0;
      this.ringCatchPause = 0;

      // Arcade Ring Catch mini-game state
      this.ringGame = {
        active: false,
        over: false,
        score: 0,
        best: loadRingBest(),
        caught: 0,
        combo: 0,
        elapsed: 0,
        spawnTimer: 0.4,
        items: [],
        popups: [],
        keys: { left: false, right: false },
        isNewBest: false,
        flash: 0,
      };

      // Dropped frisbee gag when switching from Frisbee -> Ball (#1 priority!)
      this.droppedToy = null;

      this.dog = {
        x: 820,
        y: 285,
        vx: 0,
        vy: 0,
        facing: 1, // 1 right, -1 left
        portraitMode: true, // true = big head in orange circle, false = full-body transparent cutout (NO circle!)
        gazeRow: 1,
        gazeCol: 1,
        prevImg: null,
        crossFade: 1,
        lookNx: 0,
        lookNy: 0,
        tilt: 0,
        stretchX: 0,
        stretchY: 0,
        stretchVx: 0,
        stretchVy: 0,
        squishX: 1,
        squishY: 1,
        runPhase: 0,
        dodgesLeft: 2,
        dodgeCooldown: 0,
        ignoreTimer: 0,
        tugProgress: 0,
        cheekGrabbed: false,
        // Mochi-cheek localized warp state (used in ✋ Pet & Squish mode!)
        grabU: 0.5,
        grabV: 0.55,
        grabZone: "cheek", // cheek | ear | crown | nose
        warpDx: 0,
        warpDy: 0,
        warpVx: 0,
        warpVy: 0,
        petComfort: 0,      // 0..100 cozy bliss meter
        petBlissTimer: 0,   // >0 keeps eyes peacefully shut in bliss
        petSquishTimer: 0,  // >0 shows ecstatic tongue-out delight
        petRubEnergy: 0,    // increases when rubbing crown/ears with hand
        autoPetTimer: 0,    // >0 runs adorable scripted squish/pat demo
        autoPetPhase: 0,
        handPose: "open",   // open | pet | pinch
        neckRings: [], // stacked colorful rings worn around Snowy's real neck!
        moodLock: null, // null = live gaze + organic moods, or explicit expr key
        autoExpr: null,
        autoExprTimer: 0,
        boopCount: 0,
        lastPortraitImg: null,
        speech: "",
        speechTimer: 0,
      };

      this.particles = [];
      this.brokenPieces = [];
      this.screenShake = 0;

      this.bindEvents();
      this.resize();
      this.syncHud();

      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame((now) => this.loop(now));
    }

    get colorway() {
      return BALL_COLORWAYS[this.colorIdx % BALL_COLORWAYS.length];
    }

    get currentHp() {
      return this.hpByToy[this.toyMode] ?? 100;
    }

    set currentHp(val) {
      this.hpByToy[this.toyMode] = clamp(val, 0, 100);
    }

    getRingStyle(idx = 0) {
      if (this.ringColorId !== "ring-mix" && RING_PALETTE[this.ringColorId]) {
        return RING_PALETTE[this.ringColorId];
      }
      const key = RING_ORDER[(this.ringMixCursor + idx) % RING_ORDER.length];
      return RING_PALETTE[key];
    }

    getCurrentToyLabel() {
      if (this.toyMode === "hand") return "Cozy Bliss";
      if (this.toyMode === "ball") return this.colorway.label;
      if (this.toyMode === "frisbee") return "Sky-Blue Frisbee";
      if (this.ringColorId === "ring-mix") return `Mix Rings ×${this.ringCount}`;
      return `${RING_PALETTE[this.ringColorId].label} ×${this.ringCount}`;
    }

    setToyMode(mode, fromPriorityBtn = false) {
      if (!["ball", "frisbee", "ring", "hand"].includes(mode)) return;
      const prev = this.toyMode;
      if (prev === mode && !fromPriorityBtn) return;

      // Priority gag: Ball ALWAYS beats Frisbee! If Snowy had the frisbee, he instantly drops it!
      if (prev === "frisbee" && mode === "ball" && !this.dog.portraitMode) {
        this.droppedToy = {
          x: this.dog.x,
          y: this.dog.y + 10,
          vx: -this.dog.facing * 90,
          vy: -120,
          rot: 0,
          life: 1.5,
        };
      }

      this.stageEl.classList.remove("is-dragging", "dog-over-controls", "is-ring-game");
      if (this.ringGame.active || this.ringGame.over) {
        this.ringGame.active = false;
        this.ringGame.over = false;
        this.ringGame.items = [];
        this.ringGame.popups = [];
        this.ringGame.flash = 0;
        this.emitRingGameUpdate();
      }
      this.toyMode = mode;
      this.activeRings = [];
      this.proj.toyType = mode;
      this.proj.heldBy = "pointer";
      this.proj.vx = 0;
      this.proj.vy = 0;
      this.proj.rot = 0;
      this.proj.x = this.pointer.insideStage ? this.pointer.x : this.W * 0.56;
      this.proj.y = this.pointer.insideStage ? this.pointer.y : this.H * 0.44;
      this.dog.portraitMode = true;
      this.dog.cheekGrabbed = false;
      this.dog.autoPetTimer = 0;
      this.dog.handPose = "open";
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;
      this.dog.vx = 0;
      this.dog.vy = 0;
      if (mode !== "hand") {
        this.dog.petBlissTimer = 0;
        this.dog.petSquishTimer = 0;
        this.dog.petRubEnergy = 0;
      }

      if (mode === "hand") {
        this.dog.moodLock = null;
        if (this.opts.onMoodChange) this.opts.onMoodChange("gaze");
        this.audio.squeak(1.18);
        this.setSpeech("✋ Ooh, pets?! Grab my mochi cheeks or scratch my ears!", 2.6);
      } else if (mode === "ball") {
        this.audio.squeak(1.25);
        this.setSpeech(
          prev === "frisbee" ? "WAIT — YOU HAVE A BALL?! Bye frisbee!" : "Ball is #1. Always!",
          2.1
        );
      } else if (mode === "frisbee") {
        this.audio.whoosh();
        this.setSpeech("No ball? Ugh... fine, frisbee it is!", 2.3);
      } else if (mode === "ring") {
        this.audio.ringClink(1.1);
        this.setSpeech("Ready to catch rings? Watch out for bombs!", 2.3);
      }
      this.setState("STALKING");
    }

    emitRingGameUpdate() {
      if (this.opts.onRingGameUpdate) {
        this.opts.onRingGameUpdate({
          active: this.ringGame.active,
          over: this.ringGame.over,
          score: this.ringGame.score,
          best: this.ringGame.best,
          caught: this.ringGame.caught,
          combo: this.ringGame.combo,
          isNewBest: this.ringGame.isNewBest,
        });
      }
    }

    startRingGame() {
      this.toyMode = "ring";
      this.activeRings = [];
      this.stageEl.classList.remove("is-dragging", "dog-over-controls", "cursor-gigwi");
      this.stageEl.classList.add("is-ring-game");
      this.resize();
      const rg = this.ringGame;
      rg.active = true;
      rg.over = false;
      rg.score = 0;
      rg.caught = 0;
      rg.combo = 0;
      rg.elapsed = 0;
      rg.spawnTimer = 0.25;
      rg.items = [];
      rg.popups = [];
      rg.isNewBest = false;
      rg.flash = 0;

      this.dog.portraitMode = false;
      this.dog.moodLock = null;
      this.dog.cheekGrabbed = false;
      this.dog.x = this.W * 0.5;
      this.dog.y = this.groundY - 110;
      this.dog.vx = 0;
      this.dog.vy = 0;
      this.dog.neckRings = [];
      this.dog.tilt = 0;
      this.dog.speech = "";
      this.dog.speechTimer = 0;
      this.proj.heldBy = "pointer";

      this.setState("RING_GAME");
      this.audio.ringClink(1.15);
      this.emitRingGameUpdate();
    }

    exitRingGame() {
      const rg = this.ringGame;
      rg.active = false;
      rg.over = false;
      rg.items = [];
      rg.popups = [];
      rg.flash = 0;
      this.stageEl.classList.remove("is-ring-game", "is-dragging", "dog-over-controls");
      this.resize();
      this.dog.portraitMode = true;
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;
      this.dog.vx = 0;
      this.dog.vy = 0;
      this.dog.neckRings = [];
      this.dog.tilt = 0;
      this.dog.speech = "";
      this.dog.speechTimer = 0;
      this.setState("STALKING");
      this.emitRingGameUpdate();
    }

    triggerAutoPet() {
      if (this.toyMode !== "hand") {
        this.setToyMode("hand");
      }
      this.dog.moodLock = null;
      if (this.opts.onMoodChange) this.opts.onMoodChange("gaze");
      this.dog.autoPetTimer = 1.9;
      this.dog.autoPetPhase = 0;
      this.dog.grabU = Math.random() < 0.5 ? 0.34 : 0.66;
      this.dog.grabV = 0.56;
      this.dog.grabZone = "cheek";
      this.dog.petBlissTimer = 2.2;
      this.dog.petComfort = clamp(this.dog.petComfort + 28, 35, 100);
      this.audio.squeak(1.15);
      this.spawnHearts(this.homeX, this.homeY - 30, 5);
      this.setSpeech("Mmmm~ marshmallow cheek squishes!! So comfy~", 2.2);
    }

    setMood(moodId) {
      // Clicking the currently active non-gaze mood toggles cleanly back to Gaze!
      const isSameMood = moodId && moodId !== "gaze" && this.dog.moodLock === moodId;
      const resolved = isSameMood || !moodId || moodId === "gaze" ? "gaze" : moodId;
      const next = resolved === "gaze" ? null : resolved;
      this.stageEl.classList.remove("is-dragging", "dog-over-controls");
      this.dog.moodLock = next;
      this.dog.portraitMode = true;
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;
      this.dog.vx = 0;
      this.dog.vy = 0;
      this.dog.squishX = 1.07;
      this.dog.squishY = 0.93;
      this.proj.heldBy = "pointer";
      this.activeRings = [];
      this.state = "STALKING";
      this.stateTime = 0;
      this.setSpeech(MOOD_QUIPS[resolved] || "", 2.4);
      if (next === "wink" || next === "laugh") this.audio.squeak(1.2);
      if (this.opts.onMoodChange) this.opts.onMoodChange(resolved);
      this.syncHud();
    }

    setRingColor(colorId) {
      this.ringColorId = colorId;
      this.syncHud();
    }

    setRingCount(count) {
      this.ringCount = clamp(Number(count) || 1, 1, 5);
      if (this.toyMode === "ring") {
        const msgs = {
          1: "Just 1 ring? Easy peasy!",
          2: "Double toss! Watch me catch both!",
          3: "3 rings at once! Stack 'em on my neck!",
          4: "4 flying rings?! Challenge accepted!",
          5: "5-RING CHAOS MODE!! Let's gooo!!",
        };
        this.setSpeech(msgs[this.ringCount], 2.0);
      }
      this.syncHud();
    }

    shakeOffNeckRings() {
      if (!this.dog.neckRings.length) {
        this.setSpeech("No rings on my neck yet — toss me one!", 1.6);
        return;
      }
      const dropped = this.dog.neckRings.splice(0);
      for (let i = 0; i < dropped.length; i++) {
        const r = dropped[i];
        this.spawnBurst(this.dog.x, this.dog.y - 10, [r.fill, r.light], 6);
      }
      this.audio.ringClink(0.85);
      this.dog.squishX = 1.12;
      this.dog.squishY = 0.88;
      this.setSpeech("Shook 'em off! Ready for round two!", 1.7);
      this.syncHud();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.W = Math.max(320, rect.width);
      this.H = Math.max(380, rect.height);
      this.canvas.width = Math.round(this.W * dpr);
      this.canvas.height = Math.round(this.H * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isNarrow = this.W < 820;
      if (isNarrow) {
        this.circleR = Math.min(134, this.W * 0.33);
        this.homeX = this.W * 0.5;
        this.homeY = this.H - this.circleR - 64;
        this.groundY = this.H - 22;
        this.playMinX = 105;
        this.playMaxX = Math.max(210, this.W - 105);
      } else {
        this.circleR = clamp(Math.min(this.W * 0.158, this.H * 0.325), 142, 176);
        this.homeX = this.W * 0.765;
        this.homeY = this.H * 0.435;
        this.groundY = this.H - 22;
        const copyEl = this.stageEl?.querySelector(".hero-copy");
        const controlsEl = this.stageEl?.querySelector(".toy-controls-wrap");
        const actionsEl = this.stageEl?.querySelector(".hero-actions");
        let maxRight = copyEl ? copyEl.getBoundingClientRect().right - rect.left : this.W * 0.45;
        if (controlsEl) {
          maxRight = Math.max(maxRight, controlsEl.getBoundingClientRect().right - rect.left);
        }
        if (actionsEl) {
          maxRight = Math.max(maxRight, actionsEl.getBoundingClientRect().right - rect.left);
        }
        this.playMinX = clamp(maxRight + 115, this.W * 0.50, this.W * 0.68);
        this.playMaxX = Math.max(this.playMinX + 140, this.W - 110);
      }

      if (this.dog.portraitMode) {
        this.dog.x = this.homeX;
        this.dog.y = this.homeY;
      } else {
        const minX = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE", "TUG_OF_WAR"].includes(this.state) ? this.playMinX : 95;
        const maxX = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE", "TUG_OF_WAR"].includes(this.state) ? this.playMaxX : this.W - 95;
        this.dog.x = clamp(this.dog.x, minX, maxX);
        this.dog.y = clamp(this.dog.y, 100, this.groundY - 75);
      }

      if (!this.pointer.insideStage && this.proj.heldBy === "pointer") {
        this.pointer.x = isNarrow ? this.W * 0.24 : this.W * 0.52;
        this.pointer.y = isNarrow ? this.H * 0.62 : this.H * 0.44;
        this.proj.x = this.pointer.x;
        this.proj.y = this.pointer.y;
      }
    }

    setSpeech(text, duration = 2.2) {
      this.dog.speech = text;
      this.dog.speechTimer = duration;
    }

    setState(next) {
      this.state = next;
      this.stateTime = 0;
      this.syncHud();
    }

    syncHud() {
      const toyName = this.toyMode === "ball" ? "ball" : this.toyMode === "frisbee" ? "frisbee" : "rings";
      const stateMap = {
        STALKING: {
          text:
            this.toyMode === "hand"
              ? this.dog.cheekGrabbed
                ? "Stretching cheeks…"
                : this.dog.petBlissTimer > 0.2 || this.dog.petSquishTimer > 0.2
                ? "Pure bliss"
                : "Pull cheeks · rub head"
              : this.toyMode === "ring"
              ? `Ring Catch · Best ${this.ringGame.best}`
              : this.toyMode === "frisbee"
              ? "Frisbee · backup"
              : "Eyes on the ball",
          color: this.toyMode === "hand" ? "#F06595" : this.toyMode === "frisbee" ? "#228BE6" : this.toyMode === "ring" ? "#2FB344" : "#F06423",
        },
        AIMING: { text: `Aiming ${toyName}…`, color: "#5b3ce8" },
        CHASING: { text: "Chasing!", color: "#F06423" },
        LEAP_HOLD: { text: "Mid-air catch!", color: "#228BE6" },
        TROTTING_BACK: { text: "Bringing it back…", color: "#9a5a32" },
        KEEP_AWAY: { text: "No take, only throw — tug it!", color: "#5b3ce8" },
        TUG_OF_WAR: { text: "Tug of war!", color: "#d64536" },
        DROP_TEASE: { text: "Fine, dropping it here", color: "#8fb30f" },
        RING_PLAY: { text: `${this.ringRoundCaught}/${this.ringRoundTotal} caught · ${this.dog.neckRings.length} on neck`, color: "#2FB344" },
        RING_SHOWOFF: { text: `${this.dog.neckRings.length} ring${this.dog.neckRings.length === 1 ? "" : "s"} stacked`, color: "#2FB344" },
        RING_GAME: { text: `Score ${this.ringGame.score} · ${this.ringGame.caught === 1 ? "1 ring" : `${this.ringGame.caught} rings`}`, color: "#2FB344" },
        RING_GAME_OVER: { text: `Game Over · ${this.ringGame.score} pts`, color: "#d64536" },
        TOY_BROKEN: { text: "Popped! Fresh one ready", color: "#d64536" },
      };
      const info = stateMap[this.state] || stateMap.STALKING;
      if (this.opts.onHudUpdate) {
        this.opts.onHudUpdate({
          toyMode: this.toyMode,
          state: this.state,
          stateText: info.text,
          stateColor: info.color,
          hp: this.toyMode === "hand" ? Math.max(0, Math.round(this.dog.petComfort)) : Math.max(0, Math.round(this.currentHp)),
          toyLabel: this.getCurrentToyLabel(),
          rallies: this.rallies,
          airCatches: this.airCatches,
          neckRingCount: this.dog.neckRings.length,
          ringsCaughtTotal: this.ringsCaughtTotal,
        });
      }
      const holdingStates = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE"];
      const nearDogForGrab = holdingStates.includes(this.state) && dist(this.pointer.x, this.pointer.y, this.dog.x, this.dog.y) < 195;
      const showCustomCursor =
        this.toyMode !== "ring" &&
        !this.pointer.overInteractive &&
        this.pointer.insideStage &&
        (this.proj.heldBy === "pointer" || nearDogForGrab || this.state === "TUG_OF_WAR");
      if (showCustomCursor) {
        this.stageEl.classList.add("cursor-gigwi");
      } else {
        this.stageEl.classList.remove("cursor-gigwi");
      }
      this.stageEl.classList.toggle("is-playing", !this.dog.portraitMode);
      const tugZoneStates = ["CHASING", "LEAP_HOLD", "TROTTING_BACK", "KEEP_AWAY", "TUG_OF_WAR", "DROP_TEASE"];
      const overControls = tugZoneStates.includes(this.state) && !this.dog.portraitMode && this.dog.x < this.playMinX - 20;
      this.stageEl.classList.toggle("dog-over-controls", overControls);
    }

    toStagePt(e) {
      const rect = this.canvas.getBoundingClientRect();
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY) || rect.width <= 0 || rect.height <= 0) {
        return { x: this.pointer.x, y: this.pointer.y, inside: false };
      }
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        inside: e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom,
      };
    }

    isOverControl(target) {
      if (this.pointer.down) return false;
      return !!(
        target &&
        target.closest &&
        target.closest("button, a, input, select, textarea, .hero-hud-bar, .mood-pills, .toy-subbar, .ring-game-hud, .ring-gameover-card")
      );
    }

    bindEvents() {
      window.addEventListener("resize", () => this.resize());

      const clearDragLock = () => {
        this.stageEl.classList.remove("is-dragging");
      };

      // Prevent button click accidental activation right after releasing a ball drag / tug over left controls
      this.stageEl.addEventListener(
        "click",
        (e) => {
          if (performance.now() < this._suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );

      window.addEventListener("pointermove", (e) => {
        const pt = this.toStagePt(e);
        const dx = pt.x - this.pointer.lastX;
        const dy = pt.y - this.pointer.lastY;
        const stepDist = Math.hypot(dx, dy);
        this.pointer.waveEnergy = clamp(this.pointer.waveEnergy + Math.abs(dx) * 0.012, 0, 1.8);
        this.pointer.pullSpeed = clamp((this.pointer.pullSpeed || 0) * 0.6 + stepDist * 0.65, 0, 60);
        this.pointer.lastX = pt.x;
        this.pointer.lastY = pt.y;
        this.pointer.x = pt.x;
        this.pointer.y = pt.y;
        this.pointer.insideStage = pt.inside;
        this.pointer.overInteractive = this.pointer.down ? false : this.isOverControl(e.target);
        if (Math.abs(dx) > 1.5 || pt.inside) this.pointer.idleTime = 0;

        const now = performance.now();
        this.pointer.trail.push({ x: pt.x, y: pt.y, t: now });
        if (this.pointer.trail.length > 10) this.pointer.trail.shift();

        const holdingStates = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE"];
        const nearDogForGrab = holdingStates.includes(this.state) && dist(pt.x, pt.y, this.dog.x, this.dog.y) < 195;
        if (nearDogForGrab) {
          this.pointer.overInteractive = false;
        }
        if (this.toyMode !== "ring" && (this.proj.heldBy === "pointer" || nearDogForGrab || this.state === "TUG_OF_WAR") && !this.pointer.overInteractive && pt.inside) {
          this.stageEl.classList.add("cursor-gigwi");
        } else {
          this.stageEl.classList.remove("cursor-gigwi");
        }
      });

      this.stageEl.addEventListener(
        "pointerdown",
        (e) => {
          const pt = this.toStagePt(e);
          const dDog = dist(pt.x, pt.y, this.dog.x, this.dog.y);
          const holdingStates = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE"];
          const grabBeatControl = (holdingStates.includes(this.state) || this.state === "TUG_OF_WAR") && dDog < 195;

          if (!grabBeatControl && this.isOverControl(e.target)) return;

          if (this.state === "RING_GAME") {
            e.preventDefault();
            this.pointer.x = pt.x;
            this.pointer.y = pt.y;
            this.pointer.insideStage = true;
            this.pointer.down = true;
            return;
          }
          if (this.state === "RING_GAME_OVER") return;
          if (this.toyMode === "ring" && this.state === "STALKING") {
            this.startRingGame();
            return;
          }

          if (grabBeatControl) {
            e.preventDefault();
            e.stopPropagation();
            this._suppressClickUntil = performance.now() + 420;
          }

          this.pointer.x = pt.x;
          this.pointer.y = pt.y;
          this.pointer.lastX = pt.x;
          this.pointer.lastY = pt.y;
          this.pointer.pullSpeed = 0;
          this.pointer.overInteractive = false;
          this.pointer.down = true;
          this.pointer.downX = pt.x;
          this.pointer.downY = pt.y;
          this.pointer.trail = [{ x: pt.x, y: pt.y, t: performance.now() }];

          if (holdingStates.includes(this.state)) {
            if (dDog < 205) {
              this.stageEl.classList.add("is-dragging");
              this.startTugOfWar();
            } else {
              this.setSpeech("Click & hold on me to tug it back!", 1.7);
            }
            return;
          }

          if ((this.state === "STALKING" || this.state === "RING_SHOWOFF") && this.proj.heldBy === "pointer") {
            if (this.toyMode === "hand" && this.dog.portraitMode) {
              if (dDog < this.circleR * 0.96) {
                this.stageEl.classList.add("is-dragging");
                // Compute exact normalized grab point (u, v) on Snowy's portrait inside the circle!
                const size = this.circleR * 1.98;
                const topLeftX = this.dog.x - size / 2;
                const topLeftY = this.dog.y + size * 0.04 - size / 2;
                const u = clamp((pt.x - topLeftX) / size, 0.16, 0.84);
                const v = clamp((pt.y - topLeftY) / size, 0.14, 0.84);
                this.dog.grabU = u;
                this.dog.grabV = v;
                this.dog.cheekGrabbed = true;
                this.dog.autoPetTimer = 0;
                this.dog.handPose = "pinch";
                if (Math.hypot(u - 0.5, v - 0.5) < 0.095) {
                  this.dog.grabZone = "nose";
                } else if (v < 0.34) {
                  this.dog.grabZone = "crown";
                } else if (u < 0.28 || u > 0.72) {
                  this.dog.grabZone = "ear";
                } else {
                  this.dog.grabZone = "cheek";
                }
                this.dog.petComfort = clamp(this.dog.petComfort + 14, 25, 100);
                this.dog.petBlissTimer = 1.6;
                this.spawnHearts(pt.x, pt.y - 12, 3);
                const zoneMsgs = {
                  cheek: ["Mmmm~ squishier! My cheeks are pure mochi!", "Hehe stretch my marshmallow cheeks~", "Soooo comfy... don't let go~"],
                  ear: ["Oooo caramel ear scritches!! Heaven~", "Gentle ear tug — feels so good!"],
                  crown: ["Ahhh right on top of my fluffy head~", "Best head pats ever!!"],
                  nose: ["Boop!! Hehe got my truffle nose!"],
                };
                const pool = zoneMsgs[this.dog.grabZone] || zoneMsgs.cheek;
                this.setSpeech(pool[Math.floor(Math.random() * pool.length)], 2.1);
              }
              return;
            }
            // In Ball / Frisbee / Ring modes: lock stage while aiming & throwing
            this.dog.cheekGrabbed = false;
            this.stageEl.classList.add("is-dragging");
            this.setState("AIMING");
          }
        },
        true
      );

      const handlePointerEnd = (e) => {
        clearDragLock();
        if (!this.pointer.down) return;
        const pt = this.toStagePt(e);
        this.pointer.x = pt.x;
        this.pointer.y = pt.y;
        this.pointer.down = false;
        this.pointer.pullSpeed = 0;
        const dragDist = dist(pt.x, pt.y, this.pointer.downX, this.pointer.downY);

        if (this.toyMode === "hand") {
          if (this.dog.cheekGrabbed) {
            if (dragDist > 8) this._suppressClickUntil = performance.now() + 260;
            this.dog.cheekGrabbed = false;
            this.dog.handPose = "open";
            // Elastic mochi boing recoil + joyful squish grin!
            if (dragDist < 16 && this.dog.grabZone === "nose") {
              this.dog.squishX = 1.13;
              this.dog.squishY = 0.88;
              this.dog.petSquishTimer = 2.0;
              this.audio.squeak(1.3);
              this.spawnHearts(this.dog.x, this.dog.y - 26, 6);
              this.setSpeech("Boop!! Hehe do it again!!", 2.0);
            } else if (dragDist >= 22) {
              this.dog.petSquishTimer = 1.9;
              this.audio.squeak(1.16);
              this.spawnHearts(pt.x, pt.y - 10, 5);
              this.setSpeech("BOING!! Hehe my cheeks bounced right back!", 2.0);
            } else {
              this.dog.squishX = 1.09;
              this.dog.squishY = 0.92;
              this.dog.petBlissTimer = 1.6;
              this.spawnHearts(pt.x, pt.y - 12, 4);
            }
          }
          return;
        }

        if (this.state === "AIMING") {
          if (dragDist > 8) this._suppressClickUntil = performance.now() + 260;
          this.dog.cheekGrabbed = false;
          this.releaseThrow(pt);
        } else if (this.state === "TUG_OF_WAR") {
          this._suppressClickUntil = performance.now() + 360;
          if (this.dog.tugProgress >= 0.48) {
            this.finishTugGiveToy();
          } else {
            this.setSpeech("Nice tug! Click again or hold & pull!", 1.7);
            this.setState("KEEP_AWAY");
          }
        }
      };

      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
      window.addEventListener("blur", () => {
        clearDragLock();
        this.pointer.down = false;
        this.pointer.pullSpeed = 0;
        this.dog.cheekGrabbed = false;
        this.ringGame.keys.left = false;
        this.ringGame.keys.right = false;
      });

      window.addEventListener("keydown", (e) => {
        if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
        if (this.state === "RING_GAME") {
          if (e.code === "ArrowLeft" || e.code === "KeyA") {
            e.preventDefault();
            this.ringGame.keys.left = true;
            return;
          }
          if (e.code === "ArrowRight" || e.code === "KeyD") {
            e.preventDefault();
            this.ringGame.keys.right = true;
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            this.exitRingGame();
            return;
          }
        } else if (this.state === "RING_GAME_OVER" && e.key === "Escape") {
          e.preventDefault();
          this.exitRingGame();
          return;
        }
        if (e.code === "Space") {
          const rect = this.stageEl.getBoundingClientRect();
          if (rect.bottom > 80 && rect.top < window.innerHeight) {
            e.preventDefault();
            this.quickThrow();
          }
        }
      });

      window.addEventListener("keyup", (e) => {
        if (e.code === "ArrowLeft" || e.code === "KeyA") this.ringGame.keys.left = false;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.ringGame.keys.right = false;
      });
    }

    computeThrowVelocity(pt) {
      const dragDx = pt.x - this.pointer.downX;
      const dragDy = pt.y - this.pointer.downY;
      const dragDist = Math.hypot(dragDx, dragDy);

      const now = performance.now();
      let flickVx = 0;
      let flickVy = 0;
      for (let i = this.pointer.trail.length - 1; i >= 0; i--) {
        const dt = (now - this.pointer.trail[i].t) / 1000;
        if (dt >= 0.035 && dt <= 0.14) {
          flickVx = (pt.x - this.pointer.trail[i].x) / dt;
          flickVy = (pt.y - this.pointer.trail[i].y) / dt;
          break;
        }
      }

      if (dragDist >= 18) {
        const scale = this.toyMode === "frisbee" ? 4.4 : 5.1;
        const lift = this.toyMode === "frisbee" ? -95 : -155;
        const baseVx = dragDx * scale;
        const baseVy = dragDy * scale + lift;
        const useFlick = Math.hypot(flickVx, flickVy) > Math.hypot(baseVx, baseVy) * 0.9;
        let vx = useFlick ? flickVx * 0.78 : baseVx;
        let vy = useFlick ? flickVy * 0.78 + lift * 0.6 : baseVy;
        const mag = Math.hypot(vx, vy);
        const clamped = clamp(mag, 420, this.toyMode === "frisbee" ? 980 : 1240);
        if (mag > 1) {
          vx = (vx / mag) * clamped;
          vy = (vy / mag) * clamped;
        }
        return { vx, vy };
      }

      // Click throw
      const targetX =
        dist(pt.x, pt.y, this.dog.x, this.dog.y) < 170
          ? this.dog.x > this.W * 0.5
            ? this.W * 0.24
            : this.W * 0.76
          : clamp(pt.x, 80, this.W - 80);
      const dir = targetX >= this.dog.x ? 1 : -1;
      if (this.toyMode === "frisbee") {
        return {
          vx: dir * clamp(Math.abs(targetX - this.dog.x) * 1.2, 340, 640),
          vy: -clamp(180 + (this.groundY - pt.y) * 0.32, 160, 310),
        };
      }
      return {
        vx: dir * clamp(Math.abs(targetX - this.dog.x) * 1.4, 360, 740),
        vy: -clamp(360 + (this.groundY - pt.y) * 0.62, 390, 650),
      };
    }

    releaseThrow(pt) {
      const { vx, vy } = this.computeThrowVelocity(pt);
      const sx = clamp(this.proj.x, 42, this.W - 42);
      const sy = clamp(this.proj.y, 42, this.groundY - 40);
      if (this.toyMode === "ring") {
        this.launchRings(sx, sy, vx, vy);
      } else {
        this.launchBallOrFrisbee(sx, sy, vx, vy);
      }
    }

    quickThrow() {
      if (this.toyMode === "hand") {
        this.triggerAutoPet();
        return;
      }
      if (this.state === "TOY_BROKEN") {
        this.spawnFreshToy();
        return;
      }
      if (this.toyMode === "ring") {
        if (this.state === "RING_GAME") return;
        this.startRingGame();
        return;
      }
      if (this.proj.heldBy !== "pointer") {
        this.proj.heldBy = "pointer";
        this.proj.x = clamp(this.dog.x - 120, 80, this.W - 80);
        this.proj.y = this.H * 0.45;
      }
      const goLeft = this.dog.x > this.W * 0.48;
      if (this.toyMode === "frisbee") {
        this.launchBallOrFrisbee(
          clamp(this.proj.x, 60, this.W - 60),
          clamp(this.proj.y, 70, this.H - 130),
          (goLeft ? -1 : 1) * (460 + Math.random() * 190),
          -(185 + Math.random() * 100)
        );
      } else {
        this.launchBallOrFrisbee(
          clamp(this.proj.x, 60, this.W - 60),
          clamp(this.proj.y, 60, this.H - 120),
          (goLeft ? -1 : 1) * (500 + Math.random() * 250),
          -(430 + Math.random() * 190)
        );
      }
    }

    launchBallOrFrisbee(x, y, vx, vy) {
      this.proj.toyType = this.toyMode;
      this.proj.x = clamp(x, 36, this.W - 36);
      this.proj.y = clamp(y, 36, this.groundY - 30);
      this.proj.vx = vx;
      this.proj.vy = vy;
      this.proj.vrot = this.toyMode === "frisbee" ? vx * 0.008 : vx * 0.016;
      this.proj.heldBy = "air";
      this.proj.bounces = 0;

      // Transition immediately to FULL-BODY Snowy (NO circle!) positioned smoothly on the floor line
      this.dog.moodLock = null;
      if (this.opts.onMoodChange) this.opts.onMoodChange("gaze");
      if (this.dog.portraitMode) {
        this.dog.portraitMode = false;
        this.dog.x = this.homeX;
        this.dog.y = this.groundY - 96;
      }
      this.dog.facing = vx >= 0 ? 1 : -1;
      this.dog.dodgesLeft = 1;
      this.dog.tugProgress = 0;
      this.dog.ignoreTimer = 0;
      this.dog.squishX = 1.12;
      this.dog.squishY = 0.88;

      if (this.toyMode === "frisbee") {
        this.audio.whoosh();
        this.setSpeech("Frisbee airborne — watch this jump!", 1.4);
        this.spawnBurst(this.proj.x, this.proj.y, ["#4DABF7", "#A5D8FF", "#FFFDF7"], 8);
      } else {
        this.audio.squeak(1.15);
        this.setSpeech(Math.random() < 0.5 ? "BALL!! OUTTA MY WAY!!" : "MINE!! COMING THROUGH!!", 1.35);
        this.spawnBurst(this.proj.x, this.proj.y, this.colorway.fuzz, 9);
      }
      this.setState("CHASING");
    }

    launchRings(sx, sy, baseVx, baseVy) {
      const count = this.ringCount;
      this.activeRings = [];
      this.ringRoundTotal = count;
      this.ringRoundCaught = 0;
      this.ringCatchPause = 0;
      this.proj.heldBy = "air";

      this.dog.moodLock = null;
      if (this.opts.onMoodChange) this.opts.onMoodChange("gaze");
      if (this.dog.portraitMode) {
        this.dog.portraitMode = false;
        this.dog.x = clamp(this.homeX, 140, this.W - 140);
        this.dog.y = this.groundY - 120;
      }

      // Compute clean landing spread so:
      // - 1 ring: always lands comfortably inside Snowy's arena -> 100% catch!
      // - 2 rings: staggered nicely so Snowy often catches both (~60%) and sometimes misses the 2nd (~40%)!
      // - 3..5 rings: lively multi-angle carnival shower across the yard!
      const baseDir = baseVx >= 0 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const style = this.getRingStyle(i);
        const delay = i * (count === 2 ? 0.24 : 0.17);
        let vx = baseVx;
        let vy = baseVy;

        if (count === 1) {
          // Ensure gentle readable arc inside the yard
          vx = clamp(baseVx, -580, 580);
          vy = clamp(baseVy, -620, -340);
        } else if (count === 2) {
          // Slight spread: sometimes close enough to catch both, sometimes wide enough to challenge Snowy!
          const spreadFactor = Math.random() < 0.58 ? 0.26 : 0.62;
          const offset = (i === 0 ? -0.35 : 0.65) * spreadFactor;
          vx = clamp(baseVx * (0.78 + i * 0.28) + offset * 380 * baseDir, -680, 680);
          vy = clamp(baseVy - i * 85 - 40, -680, -390);
        } else {
          // 3, 4, or 5 rings: real carnival chaos!
          const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
          vx = clamp(baseVx * 0.72 + frac * 620 + (Math.random() - 0.5) * 140, -720, 720);
          vy = clamp(baseVy - Math.abs(frac) * 120 - i * 32 - 30, -720, -380);
        }

        this.activeRings.push({
          id: i,
          style,
          x: sx,
          y: sy,
          vx,
          vy,
          r: 29,
          rot: (Math.random() - 0.5) * 0.5,
          vrot: (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 4),
          tiltPhase: Math.random() * Math.PI * 2,
          delay,
          launched: delay === 0,
          status: "flying", // flying | caught | missed
          bounces: 0,
          missTimer: 0,
        });
      }
      this.ringMixCursor = (this.ringMixCursor + count) % RING_ORDER.length;
      this.audio.ringClink(1.05);
      this.setSpeech(
        count === 1 ? "Got my eyes on it — easy catch!" : `${count} rings at once?! Watch me stack 'em!`,
        1.5
      );
      this.setState("RING_PLAY");
    }

    startTugOfWar() {
      this.dog.tugProgress = clamp((this.dog.tugProgress || 0) + 0.38, 0.38, 1);
      this.dog.squishX = 1.16;
      this.dog.squishY = 0.86;
      this.audio.squeak(0.92 + this.dog.tugProgress * 0.25);
      const fuzzCols = this.toyMode === "frisbee" ? ["#4DABF7", "#A5D8FF", "#FFF"] : this.colorway.fuzz;
      this.spawnBurst(this.dog.x, this.dog.y - 12, fuzzCols, 7);
      if (this.dog.tugProgress >= 1) {
        this.finishTugGiveToy();
        return;
      }
      this.setSpeech(
        this.dog.tugProgress >= 0.7 ? "Almost loose!! Pull or click once more!" : "Got a grip! Pull or click again!",
        2.0
      );
      this.setState("TUG_OF_WAR");
    }

    finishTugGiveToy() {
      this.stageEl.classList.remove("is-dragging", "dog-over-controls");
      this.currentHp -= 18 + Math.random() * 10;
      this.rallies += 1;
      this.audio.squeak(1.25);
      const fuzzCols = this.toyMode === "frisbee" ? ["#4DABF7", "#A5D8FF", "#FFF"] : this.colorway.fuzz;
      this.spawnBurst(this.dog.x, this.dog.y, fuzzCols, 14);

      if (this.currentHp <= 0) {
        this.breakCurrentToy();
        return;
      }

      this.proj.heldBy = "pointer";
      this.proj.x = clamp(this.pointer.x, 30, this.W - 30);
      this.proj.y = clamp(this.pointer.y, 30, this.H - 30);
      this.dog.portraitMode = true;
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;
      this.dog.squishX = 0.88;
      this.dog.squishY = 1.14;
      this.setSpeech("Okay okay, you win! Throw it farther!", 1.8);
      this.setState("STALKING");
    }

    breakCurrentToy() {
      this.stageEl.classList.remove("is-dragging", "dog-over-controls");
      this.currentHp = 0;
      this.proj.heldBy = "broken";
      this.activeRings = [];
      this.screenShake = 11;
      this.audio.pop();

      const c1 =
        this.toyMode === "frisbee"
          ? "#339AF0"
          : this.toyMode === "ring"
          ? this.getRingStyle(0).fill
          : "#613DC1";
      const c2 =
        this.toyMode === "frisbee"
          ? "#74C0FC"
          : this.toyMode === "ring"
          ? this.getRingStyle(0).light
          : "#C9EC2F";

      this.spawnBurst(this.dog.x, this.dog.y, [c1, c2, "#FFFDF7"], 30);
      this.brokenPieces = [
        { x: this.dog.x - 16, y: this.dog.y, vx: -180, vy: -240, rot: -0.4, vrot: -7, c: c1, isRing: this.toyMode === "ring" },
        { x: this.dog.x + 16, y: this.dog.y, vx: 190, vy: -220, rot: 0.4, vrot: 7, c: c2, isRing: this.toyMode === "ring" },
      ];

      // Return to big-head guilty portrait!
      this.dog.portraitMode = true;
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;

      const msg =
        this.toyMode === "ring"
          ? "SNAP! That plastic ring broke itself..."
          : this.toyMode === "frisbee"
          ? "Oops, chewed the frisbee! Can we play ball now?"
          : "It broke itself. Definitely wasn't me...";
      this.setSpeech(msg, 2.6);
      this.setState("TOY_BROKEN");

      if (this.opts.onToyDestroyed) {
        const colorway =
          this.toyMode === "ball"
            ? this.colorway.id
            : this.toyMode === "frisbee"
            ? "sky-blue"
            : this.ringColorId;
        this.opts.onToyDestroyed(this.toyMode, colorway);
      }
    }

    spawnFreshToy() {
      this.stageEl.classList.remove("is-dragging", "dog-over-controls");
      if (this.toyMode === "ball") {
        this.colorIdx = (this.colorIdx + 1) % BALL_COLORWAYS.length;
      } else if (this.toyMode === "ring") {
        this.ringMixCursor = (this.ringMixCursor + 1) % RING_ORDER.length;
      }
      this.currentHp = 100;
      this.proj.heldBy = "pointer";
      this.proj.x = this.pointer.insideStage ? this.pointer.x : this.W * 0.52;
      this.proj.y = this.pointer.insideStage ? this.pointer.y : this.H * 0.44;
      this.proj.vx = 0;
      this.proj.vy = 0;
      this.proj.scaleX = 1.28;
      this.proj.scaleY = 0.75;
      this.brokenPieces = [];
      this.dog.portraitMode = true;
      this.dog.x = this.homeX;
      this.dog.y = this.homeY;
      this.audio.squeak(1.28);
      this.spawnBurst(this.proj.x, this.proj.y, this.colorway.fuzz, 14);
      this.setSpeech(
        this.toyMode === "ring" ? "Fresh ring! Toss it!" : this.toyMode === "frisbee" ? "Fresh frisbee ready!" : "OOH! BRAND NEW BALL!!",
        1.8
      );
      this.setState("STALKING");
    }

    toggleSound() {
      this.audio.enabled = !this.audio.enabled;
      if (this.audio.enabled) this.audio.squeak(1.1);
      return this.audio.enabled;
    }

    spawnBurst(x, y, colors, count = 10) {
      if (this.reducedMotion) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 230;
        this.particles.push({
          kind: "dot",
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 60,
          r: 2.8 + Math.random() * 4.5,
          color: colors[i % colors.length],
          life: 0.45 + Math.random() * 0.48,
          maxLife: 0.93,
        });
      }
    }

    spawnHearts(x, y, count = 4) {
      if (this.reducedMotion) return;
      const palette = ["#FF6B9A", "#FF8FA3", "#F06423", "#FFD166"];
      for (let i = 0; i < count; i++) {
        this.particles.push({
          kind: i % 3 === 2 ? "sparkle" : "heart",
          x: x + (Math.random() - 0.5) * 44,
          y: y + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 52,
          vy: -55 - Math.random() * 68,
          r: 6.5 + Math.random() * 5,
          color: palette[i % palette.length],
          life: 0.85 + Math.random() * 0.55,
          maxLife: 1.4,
        });
      }
    }

    spawnDust(x, y) {
      if (this.reducedMotion) return;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y,
        vx: (Math.random() - 0.5) * 55,
        vy: -22 - Math.random() * 38,
        r: 4 + Math.random() * 5,
        color: "rgba(184, 165, 140, 0.45)",
        life: 0.35,
        maxLife: 0.35,
      });
    }

    updateGazeGrid(targetX, targetY) {
      const dx = targetX - this.dog.x;
      const dy = targetY - (this.dog.y - 12);
      const nx = clamp(dx / Math.max(220, this.W * 0.32), -1, 1);
      const ny = clamp(dy / Math.max(170, this.H * 0.36), -1, 1);
      this.dog.lookNx = lerp(this.dog.lookNx, nx, 0.22);
      this.dog.lookNy = lerp(this.dog.lookNy, ny, 0.22);

      // Gentle 14px hysteresis prevents boundary flicker when hovering near cell transitions
      let col = this.dog.gazeCol;
      if (dx < -74) col = 0;
      else if (dx > 74) col = 2;
      else if (dx > -56 && dx < 56) col = 1;

      let row = this.dog.gazeRow;
      if (dy < -66) row = 0;
      else if (dy > 66) row = 2;
      else if (dy > -50 && dy < 50) row = 1;

      this.dog.gazeCol = col;
      this.dog.gazeRow = row;
    }

    update(dt) {
      this.time += dt;
      this.stateTime += dt;
      this.pointer.waveEnergy = Math.max(0, this.pointer.waveEnergy - dt * 1.4);
      this.pointer.pullSpeed = Math.max(0, (this.pointer.pullSpeed || 0) - dt * 65);
      this.screenShake = Math.max(0, this.screenShake - dt * 28);
      this.dog.dodgeCooldown = Math.max(0, this.dog.dodgeCooldown - dt);
      this.dog.crossFade = Math.min(1, this.dog.crossFade + dt * 11);
      this.ringCatchPause = Math.max(0, this.ringCatchPause - dt);
      this.pointer.idleTime += dt;
      if (this.dog.autoExprTimer > 0) {
        this.dog.autoExprTimer = Math.max(0, this.dog.autoExprTimer - dt);
        if (this.dog.autoExprTimer === 0) this.dog.autoExpr = null;
      }
      // Advance smooth over-the-head neck-ring drop animations!
      for (const nr of this.dog.neckRings) {
        if (nr.dropT < 1) {
          nr.dropT = Math.min(1, nr.dropT + dt * 3.2);
        }
      }

      if (this.dog.speechTimer > 0) {
        this.dog.speechTimer = Math.max(0, this.dog.speechTimer - dt);
        if (this.dog.speechTimer === 0) this.dog.speech = "";
      }

      if (this.droppedToy) {
        this.droppedToy.vy += 900 * dt;
        this.droppedToy.x += this.droppedToy.vx * dt;
        this.droppedToy.y += this.droppedToy.vy * dt;
        this.droppedToy.rot += 5 * dt;
        if (this.droppedToy.y > this.groundY - 14) {
          this.droppedToy.y = this.groundY - 14;
          this.droppedToy.vy *= -0.35;
          this.droppedToy.vx *= 0.7;
        }
        this.droppedToy.life -= dt;
        if (this.droppedToy.life <= 0) this.droppedToy = null;
      }

      this.proj.scaleX = lerp(this.proj.scaleX, 1, clamp(dt * 12, 0, 1));
      this.proj.scaleY = lerp(this.proj.scaleY, 1, clamp(dt * 12, 0, 1));
      this.dog.squishX = lerp(this.dog.squishX, 1, clamp(dt * 10, 0, 1));
      this.dog.squishY = lerp(this.dog.squishY, 1, clamp(dt * 10, 0, 1));

      let targetStretchX = 0;
      let targetStretchY = 0;
      let targetWarpDx = 0;
      let targetWarpDy = 0;

      // Decay petting timers smoothly
      this.dog.petBlissTimer = Math.max(0, this.dog.petBlissTimer - dt);
      this.dog.petSquishTimer = Math.max(0, this.dog.petSquishTimer - dt);
      this.dog.petRubEnergy = Math.max(0, this.dog.petRubEnergy - dt * 1.45);
      if (this.toyMode === "hand") {
        if (!this.dog.cheekGrabbed && this.dog.petBlissTimer <= 0 && this.dog.petSquishTimer <= 0 && this.dog.autoPetTimer <= 0) {
          this.dog.petComfort = Math.max(0, this.dog.petComfort - dt * 9);
        }
      } else {
        this.dog.petComfort = Math.max(0, this.dog.petComfort - dt * 35);
      }

      if (this.state === "STALKING" || this.state === "AIMING") {
        if (this.dog.portraitMode) {
          this.dog.x = lerp(this.dog.x, this.homeX, clamp(dt * 7, 0, 1));
          this.dog.y = lerp(this.dog.y, this.homeY, clamp(dt * 7, 0, 1));
        }

        const tx = this.pointer.insideStage ? this.pointer.x : this.W * 0.56 + Math.sin(this.time * 1.1) * 24;
        const ty = this.pointer.insideStage ? this.pointer.y : this.H * 0.44 + Math.cos(this.time * 1.6) * 14;
        this.proj.x = lerp(this.proj.x, tx, clamp(dt * 26, 0, 1));
        this.proj.y = lerp(this.proj.y, ty, clamp(dt * 26, 0, 1));
        this.proj.rot += (tx - this.proj.x) * (this.toyMode === "frisbee" ? 0.015 : 0.04);

        this.updateGazeGrid(this.proj.x, this.proj.y);

        if (this.toyMode === "hand" && this.dog.portraitMode) {
          const dHand = dist(this.dog.x, this.dog.y, this.pointer.x, this.pointer.y);
          if (this.dog.autoPetTimer > 0) {
            this.dog.autoPetTimer = Math.max(0, this.dog.autoPetTimer - dt);
            this.dog.autoPetPhase += dt * 5.2;
            const side = this.dog.grabU < 0.5 ? -1 : 1;
            const pullWave = Math.sin(this.dog.autoPetPhase);
            targetWarpDx = side * (32 + pullWave * 28);
            targetWarpDy = Math.cos(this.dog.autoPetPhase * 0.8) * 14;
            targetStretchX = targetWarpDx * 0.12;
            targetStretchY = targetWarpDy * 0.09;
            this.dog.handPose = "pinch";
            this.dog.petComfort = clamp(this.dog.petComfort + dt * 26, 0, 100);
            if (this.dog.autoPetTimer < 0.55) {
              this.dog.petSquishTimer = 1.4;
            }
            if (Math.random() < dt * 4.5) {
              this.spawnHearts(this.dog.x + side * 65, this.dog.y - 24, 1);
            }
            if (this.dog.autoPetTimer === 0) {
              this.dog.handPose = "open";
            }
          } else if (this.dog.cheekGrabbed && this.pointer.down) {
            // Live localized mochi-cheek stretch directly following Yana's pinching hand!
            const rawDx = this.pointer.x - this.pointer.downX;
            const rawDy = this.pointer.y - this.pointer.downY;
            const pullDist = Math.hypot(rawDx, rawDy);
            // Juicy mochi-cheek stretch scaled to stay cleanly contained inside the orange circle
            targetWarpDx = clamp(rawDx * 0.65, -58, 58);
            targetWarpDy = clamp(rawDy * 0.58, -46, 46);
            targetStretchX = clamp(rawDx * 0.04, -8, 8);
            targetStretchY = clamp(rawDy * 0.04, -7, 7);
            this.dog.handPose = "pinch";
            this.dog.petComfort = clamp(this.dog.petComfort + dt * (24 + pullDist * 0.18), 0, 100);
            if (pullDist > 48) {
              // Big comical cheek stretch -> joyful tongue-out squish smile!
              this.dog.petSquishTimer = 0.65;
            } else {
              // Gentle cozy squish -> peaceful closed-eye bliss!
              this.dog.petBlissTimer = 1.1;
            }
            if (Math.random() < dt * 5.2) {
              const gp = this.getPortraitGrabPoint();
              this.spawnHearts(gp.x, gp.y - 14, 1);
            }
          } else if (this.pointer.insideStage && dHand < this.circleR * 0.92 && this.pointer.waveEnergy > 0.18) {
            // Hovering & gently rubbing Snowy's fluffy head/ears without clicking -> cozy scritches!
            this.dog.handPose = "pet";
            this.dog.petRubEnergy = clamp(this.dog.petRubEnergy + dt * 2.2, 0, 2);
            this.dog.petComfort = clamp(this.dog.petComfort + dt * 34, 0, 100);
            this.dog.petBlissTimer = 1.35;
            // Subtle gentle head-nod rub response right under the palm!
            const size = this.circleR * 2.26;
            const topLeftX = this.dog.x - size / 2;
            const topLeftY = this.dog.y + size * 0.06 - size / 2;
            this.dog.grabU = clamp((this.pointer.x - topLeftX) / size, 0.22, 0.78);
            this.dog.grabV = clamp((this.pointer.y - topLeftY) / size, 0.16, 0.72);
            targetWarpDx = clamp((this.pointer.x - this.pointer.lastX) * 1.4, -18, 18);
            targetWarpDy = 7 + Math.sin(this.time * 14) * 4;
            if (Math.random() < dt * 4.2) {
              this.spawnHearts(this.pointer.x, this.pointer.y - 14, 1);
            }
            if (this.dog.speechTimer <= 0) {
              const rubs = [
                "Ahhh~ right behind the ears!!",
                "Mmmm~ keep petting, I'm melting...",
                "100% pure marshmallow bliss~",
                "Grab my cheeks & squish 'em too!",
              ];
              this.setSpeech(rubs[Math.floor(Math.random() * rubs.length)], 2.1);
            }
          } else {
            this.dog.handPose = "open";
          }
        } else {
          const dToy = dist(this.dog.x, this.dog.y, this.proj.x, this.proj.y);
          if (this.pointer.waveEnergy > 1.35 && this.dog.speechTimer <= 0 && this.state === "STALKING") {
            this.setSpeech("Left! Right! Are you gonna throw or what?!", 1.7);
          } else if (this.pointer.insideStage && dToy < this.circleR * 0.85 && this.dog.speechTimer <= 0 && this.state === "STALKING") {
            this.setSpeech(this.toyMode === "ring" ? "Toss the ring!!" : this.toyMode === "frisbee" ? "Throw the frisbee!" : "Throw it! Throw it!", 1.3);
          }
        }
      } else if (this.state === "CHASING") {
        // Ball vs Frisbee distinct flight physics!
        const isFrisbee = this.proj.toyType === "frisbee";
        const gravity = isFrisbee ? 330 : 1280;
        const airDrag = isFrisbee ? Math.pow(0.68, dt) : 1;
        this.proj.vx *= airDrag;
        this.proj.vy += gravity * dt;
        // Aerodynamic glide lift for frisbee while moving fast horizontally (capped below ceiling!)
        if (isFrisbee && Math.abs(this.proj.vx) > 180 && this.proj.y > 115) {
          this.proj.vy -= 140 * dt;
        }
        this.proj.x += this.proj.vx * dt;
        this.proj.y += this.proj.vy * dt;
        this.proj.rot += this.proj.vrot * dt;

        // Walls
        if (this.proj.x < 34) {
          this.proj.x = 34;
          this.proj.vx = Math.abs(this.proj.vx) * 0.7;
          this.audio.bounce(0.45);
        } else if (this.proj.x > this.W - 34) {
          this.proj.x = this.W - 34;
          this.proj.vx = -Math.abs(this.proj.vx) * 0.7;
          this.audio.bounce(0.45);
        }
        if (this.proj.y < 34) {
          this.proj.y = 34;
          this.proj.vy = Math.abs(this.proj.vy) * 0.5;
        }

        // Floor
        const floorY = this.groundY - 22;
        if (this.proj.y >= floorY) {
          this.proj.y = floorY;
          if (Math.abs(this.proj.vy) > 110 && !isFrisbee) {
            this.proj.vy = -Math.abs(this.proj.vy) * 0.64;
            this.proj.vx *= 0.85;
            this.proj.vrot = this.proj.vx * 0.022;
            this.proj.bounces += 1;
            this.proj.scaleX = 1.26;
            this.proj.scaleY = 0.75;
            this.audio.bounce(clamp(Math.abs(this.proj.vy) / 500, 0.25, 1));
            this.spawnDust(this.proj.x, this.groundY);
          } else {
            this.proj.vy = 0;
            this.proj.vx *= Math.pow(0.18, dt);
            this.proj.vrot *= 0.8;
            this.proj.bounces += 1;
          }
        }

        // Full-body Snowy sprints across the ground line & leaps to intercept!
        const dx = this.proj.x - this.dog.x;
        const desiredVx = clamp(dx * 5.6, -720, 720);
        this.dog.vx = lerp(this.dog.vx, desiredVx, clamp(dt * 9, 0, 1));
        this.dog.x = clamp(this.dog.x + this.dog.vx * dt, 105, this.W - 105);
        if (Math.abs(dx) > 10) this.dog.facing = dx >= 0 ? 1 : -1;

        const dogGroundY = this.groundY - 94;
        // Leap into the air if toy is hovering above Snowy!
        const onGround = this.dog.y >= dogGroundY - 3;
        if (onGround && Math.abs(dx) < 145 && this.proj.y < dogGroundY - 30 && this.proj.y > dogGroundY - 260) {
          this.dog.vy = -560;
          this.spawnDust(this.dog.x, this.groundY);
        }
        this.dog.vy += 1500 * dt;
        this.dog.y += this.dog.vy * dt;
        if (this.dog.y >= dogGroundY) {
          this.dog.y = dogGroundY;
          this.dog.vy = 0;
        }
        this.dog.runPhase += dt * 15;
        if (onGround && Math.abs(this.dog.vx) > 160 && Math.random() < dt * 14) {
          this.spawnDust(this.dog.x - this.dog.facing * 40, this.groundY);
        }

        // Check catch!
        const mouthX = this.dog.x + this.dog.facing * 42;
        const mouthY = this.dog.y - 24;
        const catchDist = isFrisbee ? 92 : 78;
        if (dist(mouthX, mouthY, this.proj.x, this.proj.y) < catchDist && this.stateTime > 0.14) {
          const isAir = this.proj.bounces === 0 && this.proj.y < dogGroundY - 35;
          this.proj.heldBy = "snowy";
          this.proj.vx = 0;
          this.proj.vy = 0;
          this.currentHp -= 16 + Math.random() * 10;
          this.dog.squishX = 1.15;
          this.dog.squishY = 0.86;
          this.audio.squeak(1.06);
          this.spawnBurst(this.proj.x, this.proj.y, isFrisbee ? ["#4DABF7", "#FFF"] : this.colorway.fuzz, isAir ? 20 : 12);

          if (isAir) {
            this.airCatches += 1;
            this.setSpeech(isFrisbee ? "MID-AIR FRISBEE SNATCH!!" : "AIR CATCH!! Did you see that?!", 1.8);
          } else {
            this.setSpeech(isFrisbee ? "Got it! (Still wish it were a ball...)" : "Got it! Good luck taking it back!", 1.8);
          }

          if (this.currentHp <= 0) {
            this.breakCurrentToy();
          } else if (isFrisbee && isAir) {
            // Glorious brief mid-air frisbee leap showcase!
            this.setState("LEAP_HOLD");
          } else {
            this.setState("TROTTING_BACK");
          }
        }
      } else if (this.state === "LEAP_HOLD") {
        // Hold full-body mid-air frisbee leap pose briefly as Snowy lands!
        const dogGroundY = this.groundY - 94;
        this.dog.vy += 1200 * dt;
        this.dog.y = Math.min(dogGroundY, this.dog.y + this.dog.vy * dt);
        const minBound = Math.min(this.dog.x, this.playMinX);
        this.dog.x = clamp(this.dog.x + this.dog.vx * 0.35 * dt, Math.max(105, minBound), this.playMaxX);
        if (this.stateTime > 0.45 && this.dog.y >= dogGroundY - 2) {
          this.dog.vy = 0;
          this.setState("TROTTING_BACK");
        }
      } else if (this.state === "TROTTING_BACK") {
        const dogGroundY = this.groundY - 98;
        this.dog.y = lerp(this.dog.y, dogGroundY, clamp(dt * 10, 0, 1));
        const anchorX = this.pointer.insideStage ? clamp(this.pointer.x, this.playMinX, this.playMaxX) : (this.playMinX + this.playMaxX) * 0.5;
        const side = this.dog.x < anchorX ? -1 : 1;
        const stopX = clamp(anchorX + side * 125, this.playMinX, this.playMaxX);
        const dx = stopX - this.dog.x;
        const maxSpd = this.dog.x < this.playMinX ? 620 : 420;
        this.dog.vx = lerp(this.dog.vx, clamp(dx * 4.8, -maxSpd, maxSpd), clamp(dt * 8, 0, 1));
        const minBound = this.dog.x < this.playMinX ? 105 : this.playMinX;
        this.dog.x = clamp(this.dog.x + this.dog.vx * dt, minBound, this.playMaxX);
        if (Math.abs(dx) > 10) this.dog.facing = dx >= 0 ? 1 : -1;
        this.dog.runPhase += dt * (this.dog.x < this.playMinX ? 15 : 11);

        if (this.dog.x >= this.playMinX - 8 && Math.abs(dx) < 28) {
          this.dog.vx = 0;
          this.dog.x = clamp(this.dog.x, this.playMinX, this.playMaxX);
          this.setSpeech("No take. Only throw!", 2.2);
          this.setState("KEEP_AWAY");
        }
      } else if (this.state === "KEEP_AWAY") {
        const dogGroundY = this.groundY - 98;
        this.dog.y = lerp(this.dog.y, dogGroundY, clamp(dt * 11, 0, 1));
        if (this.dog.x < this.playMinX) {
          // Guide Snowy smoothly back into the open Play Yard without teleporting
          this.dog.vx = lerp(this.dog.vx, 460, clamp(dt * 8, 0, 1));
          this.dog.x = clamp(this.dog.x + this.dog.vx * dt, 105, this.playMaxX);
          this.dog.runPhase += dt * 13;
        } else {
          this.dog.vx = lerp(this.dog.vx, 0, clamp(dt * 7, 0, 1));
          this.dog.x = clamp(this.dog.x + this.dog.vx * dt, this.playMinX, this.playMaxX);
        }
        this.dog.facing = this.pointer.x >= this.dog.x ? 1 : -1;
        this.dog.tugProgress = Math.max(0, (this.dog.tugProgress || 0) - dt * 0.06);

        const dPtr = dist(this.pointer.x, this.pointer.y, this.dog.x, this.dog.y);
        if (this.pointer.insideStage && dPtr < 95 && !this.pointer.down && this.dog.dodgesLeft > 0 && this.dog.dodgeCooldown <= 0) {
          this.dog.dodgesLeft -= 1;
          this.dog.dodgeCooldown = 0.88;
          let fleeDir = this.dog.x >= this.pointer.x ? 1 : -1;
          if (this.dog.x < this.playMinX + 55) fleeDir = 1;
          if (this.dog.x > this.playMaxX - 55) fleeDir = -1;
          this.dog.vx = fleeDir * 320;
          this.dog.y = dogGroundY - 20;
          this.dog.squishX = 1.14;
          this.dog.squishY = 0.87;
          this.audio.squeak(1.22);
          this.spawnDust(this.dog.x, this.groundY);
          const taunts = ["Too slow! Catch me!", "Nope, mine! Hold me for tug of war!", "Grab & hold to tug it back!"];
          this.setSpeech(taunts[Math.floor(Math.random() * taunts.length)], 1.6);
        }

        if (!this.pointer.insideStage || dPtr > 270) {
          this.dog.ignoreTimer += dt;
          if (this.dog.ignoreTimer > 2.3) {
            this.setSpeech("Hey... why'd you stop chasing? Fine, here!", 2.0);
            this.setState("DROP_TEASE");
          }
        } else {
          this.dog.ignoreTimer = Math.max(0, this.dog.ignoreTimer - dt * 2);
        }
      } else if (this.state === "TUG_OF_WAR") {
        const dogGroundY = this.groundY - 98;
        this.dog.y = dogGroundY;
        const pullDx = this.pointer.x - this.dog.x;
        const pullDy = this.pointer.y - this.dog.y;
        const pullDist = Math.hypot(pullDx, pullDy);
        const pullRate = 0.85 + clamp(pullDist / 160, 0, 1.25) + clamp((this.pointer.pullSpeed || 0) * 0.045, 0, 1.4);
        this.dog.tugProgress = clamp(this.dog.tugProgress + dt * pullRate, 0, 1);
        const minBound = this.dog.x < this.playMinX ? 105 : this.playMinX;
        const pullStep = this.dog.x < this.playMinX ? Math.max(pullDx * 0.25, 220) : clamp(pullDx * 0.14, -40, 40);
        this.dog.x = clamp(this.dog.x + pullStep * dt, minBound, this.playMaxX);
        if (Math.abs(pullDx) > 8) this.dog.facing = pullDx >= 0 ? 1 : -1;
        this.screenShake = 3.2;

        targetStretchX = clamp(pullDx * 0.22, -44, 44) + Math.sin(this.time * 36) * 14;
        targetStretchY = clamp(pullDy * 0.16, -24, 24);

        if (Math.random() < dt * 4.5) {
          this.audio.squeak(0.9 + Math.random() * 0.24);
          this.spawnDust(this.dog.x, this.groundY);
        }
        if (this.dog.tugProgress >= 1) {
          this._suppressClickUntil = performance.now() + 300;
          this.stageEl.classList.remove("is-dragging");
          this.finishTugGiveToy();
        }
      } else if (this.state === "DROP_TEASE") {
        const dogGroundY = this.groundY - 98;
        this.dog.y = lerp(this.dog.y, dogGroundY, clamp(dt * 9, 0, 1));
        const tx = this.pointer.insideStage ? clamp(this.pointer.x, this.playMinX, this.playMaxX) : this.homeX;
        const dx = tx - this.dog.x;
        const minBound = this.dog.x < this.playMinX ? 105 : this.playMinX;
        this.dog.x = clamp(this.dog.x + clamp(dx * 4.5, -360, 460) * dt, minBound, this.playMaxX);
        this.dog.facing = dx >= 0 ? 1 : -1;
        this.dog.runPhase += dt * 10;

        if (Math.abs(dx) < 62 || this.stateTime > 1.9) {
          this.rallies += 1;
          this.proj.heldBy = "pointer";
          this.proj.x = clamp(this.pointer.x, 30, this.W - 30);
          this.proj.y = clamp(this.pointer.y, 30, this.H - 30);
          this.dog.portraitMode = true;
          this.dog.x = this.homeX;
          this.dog.y = this.homeY;
          this.audio.squeak(1.15);
          this.setSpeech("Right at your feet — throw it again!", 1.8);
          this.setState("STALKING");
        }
      } else if (this.state === "RING_PLAY") {
        // Multi-ring carnival physics (1..5 simultaneous street-fair plastic rings!)
        const dogGroundY = this.groundY - 122;
        let activeFlying = [];

        for (const ring of this.activeRings) {
          if (ring.status === "caught") continue;
          if (!ring.launched) {
            ring.delay -= dt;
            if (ring.delay <= 0) {
              ring.launched = true;
              this.audio.ringClink(0.95 + ring.id * 0.08);
            } else {
              activeFlying.push(ring);
              continue;
            }
          }

          if (ring.status === "flying") {
            ring.vy += 860 * dt;
            ring.x += ring.vx * dt;
            ring.y += ring.vy * dt;
            ring.rot += ring.vrot * dt;
            ring.tiltPhase += dt * 7.5;

            if (ring.x < 38) {
              ring.x = 38;
              ring.vx = Math.abs(ring.vx) * 0.65;
            } else if (ring.x > this.W - 38) {
              ring.x = this.W - 38;
              ring.vx = -Math.abs(ring.vx) * 0.65;
            }

            // Catch check centered directly on Snowy's REAL head/neck coordinates!
            const catchX = this.dog.x + 34;
            const catchY = this.dog.y - 52;
            const catchRadius = this.ringRoundTotal === 1 ? 98 : 80;
            if (ring.vy > -120 && dist(ring.x, ring.y, catchX, catchY) < catchRadius) {
              ring.status = "caught";
              this.ringRoundCaught += 1;
              this.ringsCaughtTotal += 1;
              this.rallies += 1;
              this.ringCatchPause = 0.42;
              this.dog.squishX = 1.1;
              this.dog.squishY = 0.91;
              this.audio.ringClink(1.22 + this.ringRoundCaught * 0.1);
              this.spawnBurst(catchX, catchY, [ring.style.fill, ring.style.light, "#FFF"], 14);

              // Loop the caught plastic ring smoothly OVER Snowy's head & snugly around his real neck!
              this.dog.neckRings.push({
                ...ring.style,
                tilt: (Math.random() - 0.5) * 0.09,
                dx: (Math.random() - 0.5) * 4,
                dropT: 0, // animates 0 -> 1 over his head onto his collar stack!
              });
              if (this.dog.neckRings.length > 5) {
                this.dog.neckRings.shift();
              }

              // Wear ring durability
              this.currentHp -= 14 + Math.random() * 8;
              if (this.currentHp <= 0) {
                this.breakCurrentToy();
                return;
              }
              continue;
            }

            // Missed -> clatters onto ground!
            if (ring.y >= this.groundY - 10) {
              ring.y = this.groundY - 10;
              ring.status = "missed";
              ring.vy = -Math.abs(ring.vy) * 0.38;
              ring.vx *= 0.6;
              this.audio.bounce(0.35);
            } else {
              activeFlying.push(ring);
            }
          } else if (ring.status === "missed") {
            ring.vy += 900 * dt;
            ring.x += ring.vx * dt;
            ring.y += ring.vy * dt;
            if (ring.y >= this.groundY - 10) {
              ring.y = this.groundY - 10;
              ring.vy = Math.abs(ring.vy) > 50 ? -Math.abs(ring.vy) * 0.3 : 0;
              ring.vx *= 0.72;
            }
            ring.missTimer += dt;
          }
        }

        // Snowy chases the soonest-landing launched flying ring (aligning his real neck directly under it!)
        const launchedFlying = activeFlying.filter((r) => r.launched);
        if (launchedFlying.length > 0) {
          launchedFlying.sort((a, b) => b.y - a.y);
          const target = launchedFlying[0];
          const maxSpd = this.ringRoundTotal === 1 ? 820 : this.ringRoundTotal === 2 ? 640 : 540;
          const dx = target.x - (this.dog.x + 34);
          const desiredVx = clamp(dx * 6.5, -maxSpd, maxSpd);
          this.dog.vx = lerp(this.dog.vx, desiredVx, clamp(dt * 11, 0, 1));
          this.dog.x = clamp(this.dog.x + this.dog.vx * dt, 105, this.W - 105);
          if (Math.abs(dx) > 10) this.dog.facing = dx >= 0 ? 1 : -1;

          const hopY = Math.abs(dx) < 95 && target.y < dogGroundY - 35 ? -26 : 0;
          this.dog.y = lerp(this.dog.y, dogGroundY + hopY, clamp(dt * 12, 0, 1));
          this.dog.runPhase += dt * 15;
        } else {
          this.dog.vx = lerp(this.dog.vx, 0, clamp(dt * 10, 0, 1));
          this.dog.y = lerp(this.dog.y, dogGroundY, clamp(dt * 10, 0, 1));
        }

        // Round complete when no rings are left flying/unlaunched
        if (activeFlying.length === 0) {
          this.proj.heldBy = "pointer";
          this.proj.x = clamp(this.pointer.x, 30, this.W - 30);
          this.proj.y = clamp(this.pointer.y, 30, this.H - 30);

          const c = this.ringRoundCaught;
          const t = this.ringRoundTotal;
          if (t === 1) {
            this.setSpeech(`Easy catch! Ring #${this.dog.neckRings.length} snug on the neck!`, 2.2);
          } else if (c === t) {
            this.setSpeech(`BOOM!! Caught ALL ${t} rings — stacked on my neck!`, 2.6);
          } else if (c > 0) {
            this.setSpeech(`Caught ${c} of ${t}! Stacked on my neck — go again!`, 2.4);
          } else {
            this.setSpeech("Whoa those went wide — toss 'em again!", 2.0);
          }
          this.setState("RING_SHOWOFF");
        }
      } else if (this.state === "RING_SHOWOFF") {
        // Stay upright showing off all the colorful rings stacked snugly on Snowy's neck!
        const dogGroundY = this.groundY - 122;
        this.dog.y = lerp(this.dog.y, dogGroundY, clamp(dt * 8, 0, 1));
        const showoffMinX = Math.min(this.homeX, this.playMinX + 40);
        if (this.dog.x < showoffMinX) {
          const targetX = clamp(this.homeX, showoffMinX, this.playMaxX);
          const dx = targetX - this.dog.x;
          this.dog.vx = lerp(this.dog.vx, clamp(dx * 5.2, -680, 680), clamp(dt * 14, 0, 1));
          this.dog.x = clamp(this.dog.x + this.dog.vx * dt, 105, this.playMaxX);
          this.dog.facing = 1;
          this.dog.runPhase += dt * 14;
        } else {
          this.dog.vx = lerp(this.dog.vx, 0, clamp(dt * 8, 0, 1));
          this.dog.x = clamp(this.dog.x, showoffMinX, this.playMaxX);
        }
        const tx = this.pointer.insideStage ? this.pointer.x : this.W * 0.35;
        const ty = this.pointer.insideStage ? this.pointer.y : this.H * 0.44;
        this.proj.x = lerp(this.proj.x, tx, clamp(dt * 26, 0, 1));
        this.proj.y = lerp(this.proj.y, ty, clamp(dt * 26, 0, 1));

        for (const ring of this.activeRings) {
          if (ring.status === "missed") ring.missTimer += dt;
        }
        this.activeRings = this.activeRings.filter((r) => r.status === "missed" && r.missTimer < 2.2);
      } else if (this.state === "RING_GAME" || this.state === "RING_GAME_OVER") {
        this.updateRingGame(dt);
      } else if (this.state === "TOY_BROKEN") {
        this.dog.x = lerp(this.dog.x, this.homeX, clamp(dt * 5, 0, 1));
        this.dog.y = lerp(this.dog.y, this.homeY, clamp(dt * 5, 0, 1));
        for (const h of this.brokenPieces) {
          h.vy += 1100 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          h.rot += h.vrot * dt;
          if (h.y > this.groundY - 12) {
            h.y = this.groundY - 12;
            h.vy = -Math.abs(h.vy) * 0.42;
            h.vx *= 0.72;
            h.vrot *= 0.6;
          }
        }
        if (this.stateTime > 2.5) {
          this.spawnFreshToy();
        }
      }

      // Elastic stretch spring + juicy underdamped mochi-cheek warp spring!
      const k = 150;
      const damp = 0.07;
      this.dog.stretchVx += (targetStretchX - this.dog.stretchX) * k * dt;
      this.dog.stretchVy += (targetStretchY - this.dog.stretchY) * k * dt;
      this.dog.stretchVx *= Math.pow(damp, dt);
      this.dog.stretchVy *= Math.pow(damp, dt);
      this.dog.stretchX += this.dog.stretchVx * dt;
      this.dog.stretchY += this.dog.stretchVy * dt;

      const wk = this.dog.cheekGrabbed ? 190 : 250;
      const wdamp = this.dog.cheekGrabbed ? 0.015 : 0.055; // juicy boing-boing wobble on release!
      this.dog.warpVx += (targetWarpDx - this.dog.warpDx) * wk * dt;
      this.dog.warpVy += (targetWarpDy - this.dog.warpDy) * wk * dt;
      this.dog.warpVx *= Math.pow(wdamp, dt);
      this.dog.warpVy *= Math.pow(wdamp, dt);
      this.dog.warpDx += this.dog.warpVx * dt;
      this.dog.warpDy += this.dog.warpVy * dt;

      // Guard all spring/kinematic scalars so NaN or frame spikes can NEVER hide Snowy!
      if (!Number.isFinite(this.dog.x)) this.dog.x = this.homeX;
      if (!Number.isFinite(this.dog.y)) this.dog.y = this.homeY;
      this.dog.stretchX = Number.isFinite(this.dog.stretchX) ? clamp(this.dog.stretchX, -70, 70) : 0;
      this.dog.stretchY = Number.isFinite(this.dog.stretchY) ? clamp(this.dog.stretchY, -70, 70) : 0;
      if (!Number.isFinite(this.dog.stretchVx)) this.dog.stretchVx = 0;
      if (!Number.isFinite(this.dog.stretchVy)) this.dog.stretchVy = 0;
      this.dog.warpDx = Number.isFinite(this.dog.warpDx) ? clamp(this.dog.warpDx, -110, 110) : 0;
      this.dog.warpDy = Number.isFinite(this.dog.warpDy) ? clamp(this.dog.warpDy, -110, 110) : 0;
      if (!Number.isFinite(this.dog.warpVx)) this.dog.warpVx = 0;
      if (!Number.isFinite(this.dog.warpVy)) this.dog.warpVy = 0;

      const wantTilt =
        this.state === "TUG_OF_WAR"
          ? Math.sin(this.time * 34) * 0.1
          : this.dog.portraitMode
          ? this.toyMode === "hand" && (this.dog.petBlissTimer > 0 || this.dog.cheekGrabbed)
            ? clamp(this.dog.warpDx * 0.0007 + Math.sin(this.time * 3.8) * 0.025, -0.06, 0.06)
            : clamp(this.dog.lookNx * 0.06, -0.07, 0.07)
          : clamp(this.dog.vx * 0.00012, -0.08, 0.08);
      this.dog.tilt = lerp(this.dog.tilt, wantTilt, clamp(dt * 9, 0, 1));

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        if (p.kind === "heart" || p.kind === "sparkle") {
          p.vy -= 22 * dt; // gently float upward!
          p.vx *= Math.pow(0.45, dt);
        } else {
          p.vy += 420 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      this.syncHud();
    }

    spawnRingGameItem() {
      const rg = this.ringGame;
      const t = rg.elapsed;
      const speedBoost = clamp(t * 2.6, 0, 125);
      const bombChance = clamp(0.14 + t * 0.0035, 0.14, 0.30);
      const isBomb = Math.random() < bombChance;
      let x = clamp(64 + Math.random() * Math.max(40, this.W - 128), 64, this.W - 64);

      if (isBomb) {
        const recentBomb = rg.items.find((it) => it.kind === "bomb" && it.y < 140);
        if (recentBomb && Math.abs(x - recentBomb.x) < 95) {
          x = clamp(recentBomb.x + (recentBomb.x > this.W * 0.5 ? -130 : 130), 64, this.W - 64);
        }
        rg.items.push({
          kind: "bomb",
          x,
          y: -26,
          r: 20,
          vx: (Math.random() - 0.5) * 45,
          vy: 215 + Math.random() * 75 + speedBoost,
          rot: (Math.random() - 0.5) * 0.25,
          sparkPhase: Math.random() * 6.28,
        });
        return;
      }

      const u = Math.random();
      let tier = "big";
      let r = 31;
      let points = 10;
      let vy = 165 + Math.random() * 50 + speedBoost;
      let style = RING_PALETTE[RING_ORDER[Math.floor(Math.random() * RING_ORDER.length)]];

      if (u < 0.18) {
        tier = "gold";
        r = 15;
        points = 50;
        vy = 295 + Math.random() * 85 + speedBoost;
        style = RING_GOLD_STYLE;
      } else if (u < 0.58) {
        tier = "med";
        r = 22;
        points = 25;
        vy = 225 + Math.random() * 65 + speedBoost;
      }

      rg.items.push({
        kind: "ring",
        tier,
        x,
        y: -r - 12,
        r,
        points,
        style,
        vx: (Math.random() - 0.5) * 32,
        vy,
        rot: (Math.random() - 0.5) * 0.35,
        vrot: (Math.random() - 0.5) * 1.4,
        tiltPhase: Math.random() * Math.PI,
      });
    }

    updateRingGame(dt) {
      const rg = this.ringGame;
      rg.flash = Math.max(0, rg.flash - dt);

      for (let i = rg.popups.length - 1; i >= 0; i--) {
        const pop = rg.popups[i];
        pop.y -= 42 * dt;
        pop.life -= dt;
        if (pop.life <= 0) rg.popups.splice(i, 1);
      }

      if (rg.over) {
        this.dog.vx = lerp(this.dog.vx, 0, clamp(dt * 8, 0, 1));
        return;
      }

      rg.elapsed += dt;
      rg.spawnTimer -= dt;
      if (rg.spawnTimer <= 0) {
        this.spawnRingGameItem();
        rg.spawnTimer = clamp(0.88 - rg.elapsed * 0.011, 0.34, 0.88);
      }

      const dir = (rg.keys.right ? 1 : 0) - (rg.keys.left ? 1 : 0);
      if (dir !== 0) {
        this.dog.vx = dir * 680;
      } else if (this.pointer.insideStage) {
        const targetX = clamp(this.pointer.x, 68, this.W - 68);
        this.dog.vx = clamp((targetX - this.dog.x) * 13.5, -760, 760);
      } else {
        this.dog.vx = lerp(this.dog.vx, 0, clamp(dt * 10, 0, 1));
      }

      this.dog.x = clamp(this.dog.x + this.dog.vx * dt, 68, this.W - 68);
      this.dog.y = this.groundY - 110;
      this.dog.runPhase += dt * Math.min(20, Math.abs(this.dog.vx) * 0.045);

      const catchCx = this.dog.x + 10;
      const catchCy = this.dog.y - 34;
      const bombCx = this.dog.x + 6;
      const bombCy = this.dog.y - 6;

      for (let i = rg.items.length - 1; i >= 0; i--) {
        const item = rg.items[i];
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        if (item.x < 36) {
          item.x = 36;
          item.vx = Math.abs(item.vx);
        } else if (item.x > this.W - 36) {
          item.x = this.W - 36;
          item.vx = -Math.abs(item.vx);
        }
        if (item.kind === "ring") {
          item.rot += item.vrot * dt;
          item.tiltPhase += dt * 3.8;
        } else {
          item.sparkPhase += dt * 16;
        }

        if (item.kind === "bomb") {
          if (Math.hypot((item.x - bombCx) / 48, (item.y - bombCy) / 62) < 1) {
            rg.items.splice(i, 1);
            rg.over = true;
            rg.flash = 0.45;
            this.screenShake = 15;
            this.audio.bombBoom();
            this.spawnBurst(item.x, item.y, ["#F03E3E", "#FF8C00", "#FFD43B", "#191614"], 28);
            if (rg.score > rg.best) {
              rg.best = rg.score;
              rg.isNewBest = true;
              saveRingBest(rg.best);
            }
            this.setState("RING_GAME_OVER");
            this.emitRingGameUpdate();
            return;
          }
          if (item.y > this.groundY + 34) {
            rg.items.splice(i, 1);
          }
          continue;
        }

        // Ring catch test around Snowy's head/neck
        const rx = 66 + item.r * 0.55;
        const ry = 58 + item.r * 0.45;
        if (Math.hypot((item.x - catchCx) / rx, (item.y - catchCy) / ry) < 1) {
          rg.items.splice(i, 1);
          rg.caught += 1;
          rg.combo += 1;
          const mult = rg.combo >= 5 ? 2 : 1;
          const gained = item.points * mult;
          rg.score += gained;
          if (rg.score > rg.best) {
            rg.best = rg.score;
            rg.isNewBest = true;
            saveRingBest(rg.best);
          }
          if (this.dog.neckRings.length >= 14) {
            this.dog.neckRings.shift();
          }
          this.dog.neckRings.push({
            fill: item.style.fill,
            dark: item.style.dark,
            light: item.style.light,
            tilt: (Math.random() - 0.5) * 0.14,
            dropT: 0,
          });
          rg.popups.push({
            x: item.x,
            y: catchCy - 24,
            text: `+${gained}${mult > 1 ? " ×2" : ""}`,
            color: item.tier === "gold" ? "#C98900" : "#191614",
            life: 0.85,
            maxLife: 0.85,
          });
          if (item.tier === "gold") {
            this.audio.goldChime();
          } else {
            this.audio.ringClink(1 + Math.min(0.45, rg.combo * 0.04));
          }
          this.spawnBurst(catchCx, catchCy, [item.style.fill, item.style.light, "#fffdf8"], item.tier === "gold" ? 16 : 9);
          this.dog.squishX = 1.12;
          this.dog.squishY = 0.88;
          this.emitRingGameUpdate();
          continue;
        }

        if (item.y > this.groundY + 24) {
          rg.items.splice(i, 1);
          if (rg.combo > 0) {
            rg.combo = 0;
            this.emitRingGameUpdate();
          }
        }
      }
    }

    getCircleRadius() {
      return this.circleR + (this.dog.portraitMode && !this.reducedMotion ? Math.sin(this.time * 2.2) * 2 : 0);
    }

    drawHomeCircle(ctx) {
      if (this.state === "RING_GAME" || this.state === "RING_GAME_OVER") {
        ctx.save();
        ctx.strokeStyle = "rgba(25, 22, 20, 0.12)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, this.groundY - 4);
        ctx.lineTo(this.W - 40, this.groundY - 4);
        ctx.stroke();
        ctx.restore();
        return;
      }
      // Bold rameerez tangerine circle ONLY sits as the resting portrait backdrop on the right (NEVER follows Snowy when running/catching!)
      ctx.save();
      const r = this.getCircleRadius();
      if (this.dog.portraitMode) {
        ctx.fillStyle = "rgba(25, 22, 20, 0.08)";
        ctx.beginPath();
        ctx.arc(this.homeX + 4, this.homeY + 7, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#F06423";
        ctx.beginPath();
        ctx.arc(this.homeX, this.homeY, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle light ring mark when Snowy has bounded out full-body so the yard stays completely clean!
        ctx.strokeStyle = "rgba(240, 100, 35, 0.18)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.arc(this.homeX, this.homeY, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    drawNeckRingHalf(ctx, cx, cy, rx, ry, style, isFront, tilt, tubeW = 9.5) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt || 0);
      ctx.lineCap = "round";

      // Extend slightly past 0 and PI so back & front halves fuse into a 100% seamless unbroken 3D torus!
      const startA = isFront ? -0.06 : Math.PI - 0.06;
      const endA = isFront ? Math.PI + 0.06 : Math.PI * 2 + 0.06;

      if (isFront) {
        // Soft fur contact shadow resting gently on Snowy's fluffy white chest!
        ctx.shadowColor = "rgba(25, 22, 20, 0.26)";
        ctx.shadowBlur = 5.5;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 3.5;
      }

      // Outer dark rim for realistic thick carnival plastic tube
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, startA, endA, false);
      ctx.strokeStyle = style.dark;
      ctx.lineWidth = tubeW + 3.4;
      ctx.stroke();

      // Clear shadow before bright fill & highlight
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Main vivid plastic body (slightly shaded in back for realistic 3D depth)
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, startA, endA, false);
      ctx.strokeStyle = isFront ? style.fill : style.dark;
      ctx.lineWidth = tubeW;
      ctx.stroke();

      if (!isFront) {
        // Subtle mid-tone on visible back-side shoulders so back arc clearly reads as colored plastic
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2, false);
        ctx.strokeStyle = style.fill;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = tubeW - 1.6;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        // Crisp glossy specular shine along top ridge of front arc
        ctx.strokeStyle = style.light;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(0, -1.6, rx - 1.2, Math.max(3, ry - 1.4), 0, 0.22, Math.PI - 0.28, false);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Compute exact snug 3D ring placement on Snowy's real neck (supports both upright sitting & sprinting!)
    getNeckRingGeometry(nr, idx, drawX, drawY, drawW, drawH, isUprightRing, flipX) {
      const easeOutBack = (t) => {
        const c1 = 1.4;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      };
      const dt = nr.dropT ?? 1;

      if (isUprightRing) {
        // Pixel-verified neck of body_ring_ready.png (496x672):
        // u_center = 0.692 -> drawX + 0.192 * drawW
        // collar base v = 0.405 -> drawY - 0.095 * drawH (stacking upward 9.5px per ring!)
        // neck width = 0.395 * drawW -> rx = 0.288 * drawW extends cleanly ~15px past BOTH sides of his neck!
        const restX = drawX + 0.192 * drawW + (nr.dx || 0);
        const restY = drawY - 0.095 * drawH - idx * 9.5;
        const rx = 0.288 * drawW;
        const ry = rx * 0.31;
        const tilt = 0.03 + (nr.tilt || 0);
        if (dt < 1) {
          const startY = drawY - 0.56 * drawH;
          const p = easeOutBack(clamp(dt, 0, 1));
          const curY = lerp(startY, restY, p);
          return { x: restX, y: curY, rx: rx * lerp(1.08, 1, clamp(dt * 1.4, 0, 1)), ry, tilt, tubeW: 9.5, overCrown: dt < 0.24 };
        }
        return { x: restX, y: restY, rx, ry, tilt, tubeW: 9.5, overCrown: false };
      }

      // Running sprite (body_run.png): keep caught rings snugly wrapped around Snowy's running collar!
      const runNeckX = drawX + flipX * 0.155 * drawW;
      const runNeckY = drawY - 0.055 * drawH - idx * 5.5;
      const rx = 0.168 * drawW;
      const ry = rx * 0.37;
      const tilt = flipX * 0.48 + (nr.tilt || 0) * 0.5;
      return { x: runNeckX, y: runNeckY, rx, ry, tilt, tubeW: 7.5, overCrown: false };
    }

    drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
      const det = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
      if (Math.abs(det) < 1e-4) return;
      // Expand clip triangle slightly by 0.75px outward from centroid so zero hairline seams ever appear
      const cx = (dx0 + dx1 + dx2) / 3;
      const cy = (dy0 + dy1 + dy2) / 3;
      const expand = (x, y) => {
        const vx = x - cx;
        const vy = y - cy;
        const l = Math.hypot(vx, vy) || 1;
        return [x + (vx / l) * 0.75, y + (vy / l) * 0.75];
      };
      const [ex0, ey0] = expand(dx0, dy0);
      const [ex1, ey1] = expand(dx1, dy1);
      const [ex2, ey2] = expand(dx2, dy2);

      const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / det;
      const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / det;
      const c = ((sx1 - sx0) * (dx2 - dx0) - (sx2 - sx0) * (dx1 - dx0)) / det;
      const d = ((sx1 - sx0) * (dy2 - dy0) - (sx2 - sx0) * (dy1 - dy0)) / det;
      const e = dx0 - a * sx0 - c * sy0;
      const f = dy0 - b * sx0 - d * sy0;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex0, ey0);
      ctx.lineTo(ex1, ey1);
      ctx.lineTo(ex2, ey2);
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, d, e, f);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }

    resolveReadyPortrait(preferredImg) {
      const ready = (im) => im && im.complete && im.naturalWidth > 0;
      if (ready(preferredImg)) return preferredImg;
      if (ready(this.dog.lastPortraitImg)) return this.dog.lastPortraitImg;
      if (ready(this.imgs.gaze?.[1]?.[1])) return this.imgs.gaze[1][1];
      for (const row of this.imgs.gaze || []) {
        for (const cell of row || []) {
          if (ready(cell)) return cell;
        }
      }
      return null;
    }

    getPortraitPoseMetrics() {
      const d = this.dog;
      const isExprMood = Boolean(d.moodLock && this.imgs.expr[d.moodLock]);
      const size = this.circleR * (isExprMood ? 1.94 : 1.98);
      const isPettingNow = this.toyMode === "hand" && (d.petSquishTimer > 0 || d.petBlissTimer > 0 || d.cheekGrabbed);
      const breath = this.reducedMotion ? 0 : Math.sin(this.time * (isPettingNow ? 4.4 : 2.7)) * (isPettingNow ? 2.6 : 1.8);
      const activeMood = d.moodLock || (isPettingNow ? "pet" : null);
      const parallax = activeMood ? 0.25 : 0.72;
      const drawX = d.x + d.lookNx * 8 * parallax + d.stretchX * 0.35;
      const drawY = d.y + d.lookNy * 5 * parallax + breath + d.stretchY * 0.35;
      return { size, drawX, drawY, activeMood, isPettingNow, isExprMood };
    }

    getPortraitGrabPoint() {
      const d = this.dog;
      const { size, drawX, drawY } = this.getPortraitPoseMetrics();
      return {
        x: drawX - size / 2 + d.grabU * size + d.warpDx,
        y: drawY + size * 0.04 - size / 2 + d.grabV * size + d.warpDy,
      };
    }

    computeWarpedGrid(img, size, grabU, grabV, warpDx, warpDy, yOffset = 0, N = 10) {
      const pullMag = Math.hypot(warpDx, warpDy);
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const pts = [];
      const radius = 0.27;
      const twoR2 = 2 * radius * radius;
      const pinchTwoR2 = 2 * 0.13 * 0.13;

      for (let j = 0; j <= N; j++) {
        const v = j / N;
        const row = [];
        // Keep v >= 0.71 chest planted strictly inside the orange circle while head/cheeks/ears stretch freely
        const anchor = clamp((0.71 - v) / 0.17, 0, 1);
        for (let i = 0; i <= N; i++) {
          const u = i / N;
          const du = u - grabU;
          const dv = v - grabV;
          const d2 = du * du + dv * dv;
          const w = Math.exp(-d2 / twoR2) * anchor;
          // Subtle pinch tuck right under the grabbing fingers for authentic squishy mochi feel!
          const pinchW = Math.exp(-d2 / pinchTwoR2) * anchor * clamp(pullMag / 120, 0, 0.35);
          const bx = -size / 2 + u * size;
          const by = -size / 2 + yOffset + v * size;
          const x = bx + warpDx * w - du * size * pinchW * 0.18;
          const y = by + warpDy * w - dv * size * pinchW * 0.18;
          row.push({ sx: u * iw, sy: v * ih, x, y });
        }
        pts.push(row);
      }
      return { N, pts };
    }

    drawWarpedGridRows(ctx, img, pts, jStart, jEnd) {
      const cols = pts[0].length - 1;
      for (let j = jStart; j < jEnd; j++) {
        for (let i = 0; i < cols; i++) {
          const p00 = pts[j][i];
          const p10 = pts[j][i + 1];
          const p01 = pts[j + 1][i];
          const p11 = pts[j + 1][i + 1];
          this.drawTexturedTriangle(ctx, img, p00.sx, p00.sy, p10.sx, p10.sy, p11.sx, p11.sy, p00.x, p00.y, p10.x, p10.y, p11.x, p11.y);
          this.drawTexturedTriangle(ctx, img, p00.sx, p00.sy, p11.sx, p11.sy, p01.sx, p01.sy, p00.x, p00.y, p11.x, p11.y, p01.x, p01.y);
        }
      }
    }

    drawSnowy(ctx) {
      const d = this.dog;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // --- A. RESTING PORTRAIT MODE: Extra-fluffy photorealistic big head in rameerez orange circle ---
      // Strictly stay on the 3x3 fluffy eye-tracking gaze portrait unless the user explicitly selects a mood pill
      // OR actively pets/squishes Snowy in ✋ Pet & Squish mode!
      if (d.portraitMode) {
        let img = this.imgs.gaze[d.gazeRow][d.gazeCol];
        let petYOffset = 0;

        if (d.moodLock && this.imgs.expr[d.moodLock]) {
          img = this.imgs.expr[d.moodLock];
        } else if (this.toyMode === "hand") {
          if (d.petSquishTimer > 0 && this.imgs.petSquish.complete && this.imgs.petSquish.naturalWidth > 0) {
            img = this.imgs.petSquish;
            petYOffset = this.circleR * 1.98 * 0.02; // exact pixel registration with gaze_1_1!
          } else if ((d.petBlissTimer > 0 || d.cheekGrabbed) && this.imgs.petBliss.complete && this.imgs.petBliss.naturalWidth > 0) {
            img = this.imgs.petBliss;
            petYOffset = this.circleR * 1.98 * 0.02;
          }
        } else if (this.state === "RING_GAME" || this.state === "RING_GAME_OVER") {
        this.updateRingGame(dt);
      } else if (this.state === "TOY_BROKEN") {
          img = this.imgs.gaze[2][1];
        }
        img = this.resolveReadyPortrait(img);
        if (!img) return;

        d.lastPortraitImg = img;

        const { size, drawX, drawY, activeMood, isPettingNow } = this.getPortraitPoseMetrics();
        const stretchMagX = 1 + Math.abs(d.stretchX) * 0.0032;
        const sx = d.squishX * stretchMagX;
        const sy = d.squishY * (1 / Math.sqrt(stretchMagX)) * (1 + Math.abs(d.stretchY) * 0.003);
        const skewX = clamp(d.stretchX * 0.0022, -0.14, 0.14);

        const pullMag = Math.hypot(d.warpDx, d.warpDy);
        const tiltMult = activeMood && !isPettingNow ? 0.5 : 1.0;
        const clipR = Math.max(40, this.getCircleRadius() - 0.5);

        // Clip ALL portraits (resting gaze, expressions, and petting stretch) strictly inside the orange circle!
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.homeX, this.homeY, clipR, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();

        ctx.translate(drawX, drawY + size * 0.04);
        ctx.rotate(d.tilt * tiltMult);
        ctx.transform(1, 0, skewX, 1, 0, 0);
        ctx.scale(sx, sy);

        if (!Number.isFinite(d.warpDx) || !Number.isFinite(d.warpDy) || pullMag < 0.8) {
          ctx.drawImage(img, -size / 2, -size / 2 + petYOffset, size, size);
        } else {
          const { N, pts } = this.computeWarpedGrid(img, size, d.grabU, d.grabV, d.warpDx, d.warpDy, petYOffset, 10);
          this.drawWarpedGridRows(ctx, img, pts, 0, N);
        }

        // Soft warm rosy cheek blush glowing gently as Snowy melts in cozy petting bliss!
        if (this.toyMode === "hand" && d.petComfort > 18) {
          const blushAlpha = clamp((d.petComfort - 18) / 82, 0, 1) * 0.28;
          for (const side of [-1, 1]) {
            const bx = side * size * 0.165 + d.warpDx * 0.28;
            const by = size * 0.05 + d.warpDy * 0.25;
            const g = ctx.createRadialGradient(bx, by, 2, bx, by, size * 0.095);
            g.addColorStop(0, `rgba(255, 110, 138, ${blushAlpha})`);
            g.addColorStop(1, "rgba(255, 110, 138, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(bx, by, size * 0.095, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        if (d.speech) {
          this.drawSpeechBubble(ctx, drawX, this.homeY - clipR - 8, d.speech);
        }
        return;
      }

      // --- B. FULL-BODY ACTION MODE (ZERO BACKGROUND CIRCLE! PURE TRANSPARENT CUTOUT!) ---
      let img = this.imgs.bodyRun;
      let baseMirror = 1; // 1 means sprite faces right natively, -1 means faces left natively
      let targetH = 205;
      let isUprightRing = false;

      if (this.state === "LEAP_HOLD") {
        img = this.imgs.bodyLeapFrisbee;
        baseMirror = 1;
        targetH = 218;
      } else if (this.state === "CHASING") {
        img = this.imgs.bodyRun;
        baseMirror = 1;
        targetH = 192;
      } else if (this.state === "TROTTING_BACK" || this.state === "KEEP_AWAY" || this.state === "DROP_TEASE") {
        if (this.proj.toyType === "frisbee") {
          img = this.imgs.bodyHoldFrisbee;
          baseMirror = -1; // bodyHoldFrisbee faces left-front natively
        } else {
          img = this.imgs.bodyHoldBall;
          baseMirror = 1; // bodyHoldBall faces right-front natively
        }
        targetH = 205;
      } else if (this.state === "TUG_OF_WAR") {
        img = this.proj.toyType === "frisbee" ? this.imgs.bodyHoldFrisbee : this.imgs.bodyTugBall;
        baseMirror = -1; // bodyTugBall faces left natively
        targetH = 214;
      } else if (this.state === "RING_PLAY" || this.state === "RING_SHOWOFF" || this.state === "RING_GAME" || this.state === "RING_GAME_OVER") {
        const runningFast = Math.abs(d.vx) > 140 && this.ringCatchPause <= 0 && this.state === "RING_PLAY";
        if (runningFast) {
          img = this.imgs.bodyRun;
          baseMirror = 1;
          targetH = 196;
        } else {
          img = this.imgs.bodyRingReady;
          baseMirror = 1;
          targetH = this.state === "RING_GAME" || this.state === "RING_GAME_OVER" ? 220 : 250;
          isUprightRing = true;
        }
      }

      if (!img || !img.complete || img.naturalWidth === 0) return;

      const aspect = img.naturalWidth / img.naturalHeight;
      const drawH = targetH;
      const drawW = drawH * aspect;
      const hop =
        this.state === "CHASING" || this.state === "TROTTING_BACK" || (this.state === "RING_SHOWOFF" && Math.abs(d.vx) > 60)
          ? Math.abs(Math.sin(d.runPhase)) * -14
          : 0;
      const drawX = d.x + d.stretchX * 0.45;
      const drawY = d.y + hop + d.stretchY * 0.35;
      const flipX = isUprightRing ? 1 : (d.facing * baseMirror < 0 ? -1 : 1);

      // Soft natural ground shadow beneath Snowy's real paws (NO circle!)
      const airAlt = Math.max(0, (this.groundY - 94) - d.y);
      const shadowScale = clamp(1 - airAlt / 260, 0.45, 1);
      ctx.save();
      ctx.fillStyle = "rgba(25, 22, 20, 0.14)";
      ctx.beginPath();
      ctx.ellipse(drawX + (isUprightRing ? drawW * 0.08 : 0), this.groundY - 4, drawW * 0.36 * shadowScale, 10 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const showNeckRings =
        (this.state === "RING_PLAY" || this.state === "RING_SHOWOFF" || this.state === "RING_GAME" || this.state === "RING_GAME_OVER") &&
        d.neckRings.length > 0;
      const ringGeoms = showNeckRings
        ? d.neckRings.map((nr, idx) => ({
            nr,
            g: this.getNeckRingGeometry(nr, idx, drawX, drawY, drawW, drawH, isUprightRing, flipX),
          }))
        : [];

      // 1. Draw BACK half of each stacked carnival ring BEHIND Snowy's real fluffy neck!
      for (const { nr, g } of ringGeoms) {
        if (!g.overCrown) {
          this.drawNeckRingHalf(ctx, g.x, g.y, g.rx, g.ry, nr, false, g.tilt, g.tubeW);
        }
      }

      // 2. Draw crisp full-body Snowy cutout (mirrored smoothly to face exact movement direction!)
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(d.tilt);
      const stretchMagX = 1 + Math.abs(d.stretchX) * 0.004;
      ctx.scale(flipX * d.squishX * stretchMagX, d.squishY * (1 / Math.sqrt(stretchMagX)));
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      // 3. Draw FRONT half of each stacked carnival ring OVER Snowy's fluffy white neck/chest fur!
      for (const { nr, g } of ringGeoms) {
        if (g.overCrown) {
          // Still sliding down above crown -> draw full ring in front!
          this.drawNeckRingHalf(ctx, g.x, g.y, g.rx, g.ry, nr, false, g.tilt, g.tubeW);
        }
        this.drawNeckRingHalf(ctx, g.x, g.y, g.rx, g.ry, nr, true, g.tilt, g.tubeW);
      }

      if (d.speech) {
        this.drawSpeechBubble(ctx, drawX + (isUprightRing ? drawW * 0.16 : 0), drawY - drawH * 0.54, d.speech);
      }
    }

    drawSpeechBubble(ctx, x, y, text) {
      ctx.save();
      ctx.font = "700 13.5px 'Nunito', 'Fredoka', -apple-system, sans-serif";
      const metrics = ctx.measureText(text);
      const padX = 14;
      const bw = metrics.width + padX * 2;
      const bh = 32;
      const bx = clamp(x - bw / 2, 16, this.W - bw - 16);
      const by = clamp(y - bh, 16, this.H - bh - 16);

      ctx.fillStyle = "#191614";
      ctx.beginPath();
      ctx.roundRect(bx + 3, by + 3, bw, bh, 999);
      ctx.fill();

      ctx.fillStyle = "#FFFDF8";
      ctx.strokeStyle = "#191614";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#191614";
      ctx.textBaseline = "middle";
      ctx.fillText(text, bx + padX, by + bh / 2 + 0.5);
      ctx.restore();
    }

    drawAimArc(ctx) {
      if (this.state !== "AIMING" || this.dog.cheekGrabbed) return;
      const { vx, vy } = this.computeThrowVelocity(this.pointer);
      const g = this.toyMode === "frisbee" ? 330 : this.toyMode === "ring" ? 860 : 1280;
      ctx.save();
      ctx.fillStyle = this.toyMode === "frisbee" ? "#228BE6" : this.toyMode === "ring" ? "#2FB344" : "#5B3CE8";
      let px = this.proj.x;
      let py = this.proj.y;
      let pvx = vx;
      let pvy = vy;
      const dtStep = 0.032;
      for (let i = 1; i <= 15; i++) {
        pvy += g * dtStep;
        if (this.toyMode === "frisbee") pvy -= 130 * dtStep;
        px += pvx * dtStep;
        py += pvy * dtStep;
        if (py > this.groundY) break;
        ctx.globalAlpha = (1 - i / 17) * 0.82;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.4, 5.4 - i * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawTugFeedback(ctx) {
      const showPartial = this.state === "KEEP_AWAY" && (this.dog.tugProgress || 0) > 0.05;
      if (this.state !== "TUG_OF_WAR" && !showPartial) return;
      const mouthX = this.dog.x + this.dog.stretchX * 0.45;
      const mouthY = this.dog.y - 16 + this.dog.stretchY * 0.35;
      const midX = (mouthX + this.pointer.x) * 0.5;
      const midY = (mouthY + this.pointer.y) * 0.5 + 18 * (1 - this.dog.tugProgress);
      ctx.save();
      if (this.state === "TUG_OF_WAR") {
        ctx.strokeStyle = "#f06423";
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(mouthX, mouthY);
        ctx.quadraticCurveTo(midX, midY, this.pointer.x, this.pointer.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = "rgba(25, 22, 20, 0.2)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(mouthX, mouthY, 38, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#C7EA2F";
      ctx.lineWidth = 5.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(mouthX, mouthY, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.dog.tugProgress);
      ctx.stroke();

      const label = this.dog.tugProgress >= 0.65 ? "ALMOST!" : showPartial ? "PULL!" : "TUG!";
      ctx.fillStyle = "#191614";
      ctx.beginPath();
      ctx.roundRect(mouthX - 28, mouthY - 58, 56, 20, 10);
      ctx.fill();
      ctx.fillStyle = "#C7EA2F";
      ctx.font = "700 10.5px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, mouthX, mouthY - 48);
      ctx.restore();
    }

    drawPlasticRing(ctx, x, y, r, style, tiltPhase, rot, hp = 100, alpha = 1) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(rot);
      const ry = Math.max(8, r * (0.38 + Math.abs(Math.cos(tiltPhase)) * 0.48));
      const warp = hp < 55 ? 1.07 : 1;

      // Outer dark rim
      ctx.strokeStyle = style.dark;
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * warp, ry / warp, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Main vivid glossy plastic body
      ctx.strokeStyle = style.fill;
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * warp, ry / warp, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Specular glossy shine
      ctx.strokeStyle = style.light;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, -1, (r - 1.5) * warp, Math.max(4, ry / warp - 1.5), 0, Math.PI * 1.1, Math.PI * 1.85);
      ctx.stroke();

      // Bite marks when chewed!
      if (hp < 70) {
        ctx.strokeStyle = "rgba(25,22,20,0.55)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(r * 0.7, -3);
        ctx.lineTo(r * 0.95, 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawPettingHand(ctx, pose = "open") {
      ctx.save();
      // Tactile warm peach illustrated hand matching our editorial ink style!
      const skin = "#FCD5B5";
      const skinShade = "#F0B892";
      const ink = "#191614";
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      if (pose === "pinch") {
        // Pinching / Grabbing hand clamping right onto Snowy's squishy mochi cheek!
        ctx.rotate(-0.18);
        ctx.scale(1.12, 1.12);
        ctx.shadowColor = "rgba(25, 22, 20, 0.22)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 5;

        // Back curled ring/pinky fingers
        ctx.fillStyle = skinShade;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(4, 2, 16, 15, 7);
        ctx.fill();
        ctx.stroke();

        // Main palm + wrist
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.moveTo(-10, 6);
        ctx.quadraticCurveTo(-18, -8, -6, -15);
        ctx.quadraticCurveTo(8, -19, 18, -8);
        ctx.quadraticCurveTo(24, 2, 19, 17);
        ctx.quadraticCurveTo(12, 26, -3, 24);
        ctx.quadraticCurveTo(-15, 22, -10, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.shadowColor = "transparent";
        // Pinching curved index finger reaching right to (0, 0) grab anchor
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.quadraticCurveTo(-22, -16, -24, -4);
        ctx.quadraticCurveTo(-25, 3, -15, 2);
        ctx.quadraticCurveTo(-8, 1, -4, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Opposing thumb pinching tightly against index finger!
        ctx.beginPath();
        ctx.moveTo(-13, 14);
        ctx.quadraticCurveTo(-25, 11, -23, 3);
        ctx.quadraticCurveTo(-20, -1, -12, 3);
        ctx.quadraticCurveTo(-6, 6, -5, 13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cute pinch-squish emphasis ticks right at the pinch tip!
        ctx.strokeStyle = "#F06423";
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(-30, -8);
        ctx.lineTo(-35, -12);
        ctx.moveTo(-31, 2);
        ctx.lineTo(-37, 2);
        ctx.moveTo(-29, 11);
        ctx.lineTo(-34, 15);
        ctx.stroke();
      } else {
        // Open welcoming petting hand (or gently wiggling scritch hand!)
        const wiggle = pose === "pet" ? Math.sin(this.time * 18) * 0.12 : 0;
        ctx.rotate((pose === "pet" ? -0.32 : -0.15) + wiggle);
        ctx.shadowColor = "rgba(25, 22, 20, 0.2)";
        ctx.shadowBlur = 9;
        ctx.shadowOffsetY = 6;

        ctx.fillStyle = skin;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;

        // 4 fingers (slightly curled & wiggling when petting!)
        const fSpecs = [
          { x: -13, y: -26, w: 8.5, h: 22, r: -0.16 + wiggle * 0.5 },
          { x: -4.5, y: -30, w: 8.5, h: 25, r: -0.04 - wiggle * 0.4 },
          { x: 4.5, y: -28, w: 8.5, h: 23, r: 0.08 + wiggle * 0.5 },
          { x: 12.5, y: -22, w: 7.5, h: 19, r: 0.2 - wiggle * 0.4 },
        ];
        for (const f of fSpecs) {
          ctx.save();
          ctx.translate(f.x, f.y + f.h * 0.5);
          ctx.rotate(f.r);
          ctx.beginPath();
          ctx.roundRect(-f.w / 2, -f.h / 2, f.w, f.h, 4.5);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Thumb
        ctx.save();
        ctx.translate(-18, 2);
        ctx.rotate(-0.62);
        ctx.beginPath();
        ctx.roundRect(-4.5, -13, 9, 20, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Rounded palm
        ctx.beginPath();
        ctx.roundRect(-16, -9, 33, 29, 13);
        ctx.fill();
        ctx.stroke();

        // Soft palm line & pink blush cushion
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = "rgba(170, 108, 72, 0.55)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(1, 7, 8, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();

        // Motion scritch arcs when petting!
        if (pose === "pet") {
          ctx.strokeStyle = "#FF6B9A";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(-23, -18, 8, Math.PI * 0.75, Math.PI * 1.35);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(23, -14, 8, -Math.PI * 0.35, Math.PI * 0.25);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawActiveToys(ctx) {
      // Dropped frisbee gag when user pulls out a Ball!
      if (this.droppedToy && this.imgs.frisbee.complete) {
        ctx.save();
        ctx.globalAlpha = clamp(this.droppedToy.life, 0, 1);
        ctx.translate(this.droppedToy.x, this.droppedToy.y);
        ctx.rotate(this.droppedToy.rot);
        ctx.drawImage(this.imgs.frisbee, -34, -22, 68, 44);
        ctx.restore();
      }

      // Draw airborne/missed street-fair rings in Ring mode
      for (const ring of this.activeRings) {
        if (!ring.launched || ring.status === "caught") continue;
        const alpha = ring.status === "missed" ? clamp(1 - ring.missTimer / 2.2, 0, 1) : 1;
        // Ground shadow
        const alt = Math.max(0, this.groundY - ring.y);
        const s = clamp(1 - alt / 380, 0.25, 1);
        ctx.save();
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillStyle = "#191614";
        ctx.beginPath();
        ctx.ellipse(ring.x, this.groundY - 4, ring.r * s, 6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        this.drawPlasticRing(
          ctx,
          ring.x,
          ring.y,
          ring.r,
          ring.style,
          ring.status === "missed" ? Math.PI / 2 : ring.tiltPhase,
          ring.status === "missed" ? 0 : ring.rot,
          this.currentHp,
          alpha
        );
      }

      // Auto-pet animated hand during scripted "Good-Boy Scritches" button!
      if (this.toyMode === "hand" && this.dog.autoPetTimer > 0) {
        const gp = this.getPortraitGrabPoint();
        ctx.save();
        ctx.translate(gp.x + 18, gp.y);
        this.drawPettingHand(ctx, "pinch");
        ctx.restore();
        return;
      }

      // Draw open/pinching hand right on cursor when grabbing frisbee/ball back in KEEP_AWAY or TUG_OF_WAR!
      const holdingStates = ["KEEP_AWAY", "TROTTING_BACK", "LEAP_HOLD", "DROP_TEASE"];
      const nearDogForGrab = holdingStates.includes(this.state) && dist(this.pointer.x, this.pointer.y, this.dog.x, this.dog.y) < 195;
      if (this.pointer.insideStage && !this.pointer.overInteractive && (this.state === "TUG_OF_WAR" || nearDogForGrab)) {
        ctx.save();
        ctx.translate(this.pointer.x, this.pointer.y);
        if (this.state === "TUG_OF_WAR") {
          ctx.translate(18, 2);
          this.drawPettingHand(ctx, "pinch");
        } else {
          this.drawPettingHand(ctx, "open");
        }
        ctx.restore();
      }

      // Cursor or primary airborne toy (Ball / Frisbee / Ring stack / Petting Hand cursor)
      if (this.state === "RING_GAME" || this.state === "RING_GAME_OVER") return;
      if (this.proj.heldBy === "snowy" || this.proj.heldBy === "broken") return;
      if (this.proj.heldBy === "pointer" && this.pointer.overInteractive) return;
      if (this.toyMode === "ring" && this.proj.heldBy === "air") return;

      const b = this.proj;
      ctx.save();
      ctx.translate(b.x, b.y);

      if (this.toyMode === "hand") {
        if (this.dog.cheekGrabbed && this.pointer.down) {
          // Keep the pinching hand visually anchored directly onto Snowy's stretched cheek!
          const gp = this.getPortraitGrabPoint();
          const hx = gp.x + clamp((this.pointer.x - gp.x) * 0.12, -12, 12);
          const hy = gp.y + clamp((this.pointer.y - gp.y) * 0.12, -12, 12);
          ctx.restore();
          ctx.save();
          ctx.translate(hx + 18, hy + 2);
          this.drawPettingHand(ctx, "pinch");
          ctx.restore();
          return;
        }
        // Offset pinch hand slightly so the fingertips sit right at cursor grab point
        if (this.dog.handPose === "pinch") ctx.translate(18, 2);
        this.drawPettingHand(ctx, this.dog.handPose || "open");
        ctx.restore();
        return;
      }

      if (b.heldBy === "air") {
        const alt = Math.max(0, this.groundY - b.y);
        const s = clamp(1 - alt / 420, 0.25, 1);
        ctx.save();
        ctx.fillStyle = "rgba(25, 22, 20, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, alt - 2, 26 * s, 8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = "rgba(25, 22, 20, 0.14)";
        ctx.beginPath();
        ctx.ellipse(3, 26, 17, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (this.toyMode === "ring") {
        // Show 1 clean ring on the cursor when idle in Ring Catch mode
        this.drawPlasticRing(ctx, 0, 0, 23, RING_PALETTE["ring-blue"], 0.65, -0.15, 100, 1);
      } else if (this.toyMode === "frisbee") {
        ctx.rotate(b.rot * 0.45 - 0.18);
        ctx.scale(b.scaleX, b.scaleY);
        const img = this.imgs.frisbee;
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, -35, -32, 70, 64);
        }
      } else {
        // Realistic fuzzy tennis ball!
        ctx.rotate(b.rot);
        ctx.scale(b.scaleX, b.scaleY);
        const r = b.r;
        const img = this.imgs.ball;
        if (img && img.complete && img.naturalWidth > 0) {
          if (this.colorway.filter !== "none") ctx.filter = this.colorway.filter;
          ctx.drawImage(img, -r, -r, r * 2, r * 2);
          ctx.filter = "none";
        }
        if (this.currentHp < 80) {
          ctx.fillStyle = "rgba(25, 22, 20, 0.38)";
          ctx.beginPath();
          ctx.arc(-6, 6, 2.3, 0, Math.PI * 2);
          ctx.arc(-1, 9, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.currentHp < 40) {
          ctx.strokeStyle = "rgba(25, 22, 20, 0.85)";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-9, -1);
          ctx.lineTo(-2, 3);
          ctx.lineTo(4, -3);
          ctx.lineTo(9, 4);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    drawBrokenPieces(ctx) {
      for (const h of this.brokenPieces) {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        if (h.isRing) {
          ctx.strokeStyle = h.c;
          ctx.lineWidth = 7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0.2, Math.PI - 0.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = h.c;
          ctx.strokeStyle = "#191614";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 17, 0, Math.PI);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawParticles(ctx) {
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.translate(p.x, p.y);
        if (p.kind === "heart") {
          const s = p.r * 0.14;
          ctx.scale(s, s);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, 4);
          ctx.bezierCurveTo(-10, -4, -10, -14, 0, -6);
          ctx.bezierCurveTo(10, -14, 10, -4, 0, 4);
          ctx.fill();
        } else if (p.kind === "sparkle") {
          const r = p.r;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.quadraticCurveTo(0, 0, r, 0);
          ctx.quadraticCurveTo(0, 0, 0, r);
          ctx.quadraticCurveTo(0, 0, -r, 0);
          ctx.quadraticCurveTo(0, 0, 0, -r);
          ctx.fill();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawBomb(ctx, item) {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);
      const pulse = 0.25 + Math.abs(Math.sin(item.sparkPhase * 0.45)) * 0.22;
      ctx.strokeStyle = `rgba(214, 69, 54, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 2, item.r + 7, 0, Math.PI * 2);
      ctx.stroke();

      // Bomb cap + fuse
      ctx.fillStyle = "#3a3530";
      ctx.strokeStyle = "#191614";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-6, -item.r - 4, 12, 8, 3);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#8B5A2B";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -item.r - 4);
      ctx.quadraticCurveTo(6, -item.r - 14, 12, -item.r - 13);
      ctx.stroke();

      // Matte-black cartoon sphere + highlight
      ctx.fillStyle = "#221F1D";
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 2, item.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.ellipse(-7, -5, 5, 3, -0.6, 0, Math.PI * 2);
      ctx.fill();

      // Warning icon on bomb body
      ctx.fillStyle = "#FF6B4A";
      ctx.font = "800 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("×", 0, 3);

      // Flickering fuse spark star
      const sR = 4.5 + Math.sin(item.sparkPhase) * 1.8;
      ctx.fillStyle = Math.sin(item.sparkPhase * 1.7) > 0 ? "#FFD43B" : "#FF6B2B";
      ctx.beginPath();
      ctx.arc(12, -item.r - 13, sR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawRingGameItems(ctx) {
      const rg = this.ringGame;
      if (this.state !== "RING_GAME" && this.state !== "RING_GAME_OVER") return;

      for (const item of rg.items) {
        if (item.kind === "bomb") {
          this.drawBomb(ctx, item);
        } else {
          this.drawPlasticRing(ctx, item.x, item.y, item.r, item.style, item.tiltPhase, item.rot, 100, 1);
          if (item.tier === "gold") {
            ctx.save();
            ctx.fillStyle = "#FFF9C4";
            ctx.font = "800 10px 'JetBrains Mono', monospace";
            ctx.textAlign = "center";
            ctx.fillText("★", item.x, item.y + 3.5);
            ctx.restore();
          }
        }
      }

      for (const pop of rg.popups) {
        const a = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = "800 18px 'Fredoka', sans-serif";
        ctx.textAlign = "center";
        ctx.strokeStyle = "#fffdf8";
        ctx.lineWidth = 4;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      if (rg.flash > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(214, 69, 54, ${clamp(rg.flash * 0.55, 0, 0.35)})`;
        ctx.fillRect(0, 0, this.W, this.H);
        ctx.restore();
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.W, this.H);

      ctx.save();
      if (this.screenShake > 0.2 && !this.reducedMotion) {
        ctx.translate(
          (Math.random() - 0.5) * this.screenShake,
          (Math.random() - 0.5) * this.screenShake
        );
      }

      this.drawHomeCircle(ctx);
      this.drawAimArc(ctx);
      this.drawSnowy(ctx);
      this.drawTugFeedback(ctx);

      if (this.proj.heldBy === "broken") {
        this.drawBrokenPieces(ctx);
      }
      this.drawActiveToys(ctx);
      this.drawRingGameItems(ctx);
      this.drawParticles(ctx);
      ctx.restore();
    }

    loop(now) {
      const rawDt = (now - this.lastFrame) / 1000;
      const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0.001, 0.033) : 0.016;
      this.lastFrame = now;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame((t) => this.loop(t));
    }
  }

  window.GigwiArena = SnowyPlayground;
})();
