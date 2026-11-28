(() => {
  if (window.__shinriCustomInit) {
    return;
  }
  window.__shinriCustomInit = true;

  const STORAGE_KEY = "shinri_custom_studio_v2";
  const DEFAULTS = {
    enabled: true,
    wallpaperId: "__stock__",
    fitMode: "cover",
    autoPauseOnHide: true,
    unloadOnHide: true,
    pauseOnBlur: false,
    muted: true,
    volume: 30,
    speed: 1,
    dim: 14,
    blur: 0,
    vignette: 55,
    brightness: 100,
    contrast: 104,
    saturate: 105,
    hueRotate: 0,
    mirrorBg: false,
    parallax: 14,
    themeMode: "adaptive",
    presetId: "horisont",
    customColor: "#ebcb7c",
    uiAlpha: 72,
    uiBlur: 12,
    fastRender: false,
    radiusStyle: "default",
    glowIntensity: 70,
    fontId: "montserrat",
    playLabel: "",
    playStyle: "solid",
    playPulse: false,
    clockPos: "top-center",
    clock24: true,
    clockSeconds: false,
    clockDate: true,
    particles: "dust",
    particleDensity: 45,
    showBrand: true,
    brandScale: 100,
    showOnline: true,
    showSocial: true,
    showPromo: true,
    showFrame: true,
    showSysChip: true,
    customBadge: "",
    zenMode: false,
    alwaysOnTop: false,
    windowOpacity: 100,
    closeToTray: false,
    gmodLaunchArgs: "",
    gmodHighPriority: false,
    gmodNetFix: true,
    blockAutoUpdate: true
  };

  const PRESETS = [
    { id: "horisont", name: "Horisont Gold", hex: "#ebcb7c" },
    { id: "monika", name: "Sakura Rose", hex: "#f48fb1" },
    { id: "cyber", name: "Cyber Cyan", hex: "#38bdf8" },
    { id: "crimson", name: "Crimson", hex: "#f43f5e" },
    { id: "emerald", name: "Emerald", hex: "#34d399" },
    { id: "violet", name: "Violet", hex: "#a78bfa" },
    { id: "ice", name: "Arctic", hex: "#e2e8f0" }
  ];

  const FONTS = {
    montserrat: '"Montserrat", sans-serif',
    segoe: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
    mono: '"Cascadia Code", "JetBrains Mono", ui-monospace, monospace',
    system: 'system-ui, -apple-system, sans-serif'
  };

  const GMOD_ARG_PRESETS = ["-novid", "-nojoy", "-high", "+fps_max 0", "-windowed", "-noborder"];

  let cfg = { ...DEFAULTS };
  let catalog = { folder: "", items: [], skippedCount: 0 };
  let windowVisible = true;
  let windowFocused = true;
  let activeTab = "wallpapers";
  let searchQuery = "";
  let adaptiveTimer = null;
  let clockTimer = null;
  let sysTimer = null;
  let particleRaf = null;
  let defaultPlayLabel = "";
  let particlesArr = [];
  let gmodSessionStart = null;
  let lastSysStats = { ramUsedPct: 0, ramFreeGB: 0, ramTotalGB: 0, gmodPid: null };
  let spriteCanvas = null;
  let spriteKey = "";
  let lastParticleTs = 0;
  let mutPending = false;

  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = 16;
  sampleCanvas.height = 9;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  function hexToRgb(hex) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) {
      return [235, 203, 124];
    }
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isFinite(r + g + b) ? [r, g, b] : [235, 203, 124];
  }

  function setAccentPalette(r, g, b, panelRgb) {
    const root = document.documentElement.style;
    const lr = clampByte(r + (255 - r) * 0.32);
    const lg = clampByte(g + (255 - g) * 0.32);
    const lb = clampByte(b + (255 - b) * 0.32);
    const dr = clampByte(r * 0.76);
    const dg = clampByte(g * 0.76);
    const db = clampByte(b * 0.76);
    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    const textCol = lum > 0.56 ? "#18130a" : "#ffffff";

    root.setProperty("--sc-accent-rgb", `${r}, ${g}, ${b}`);
    root.setProperty("--st-gold", `rgb(${r}, ${g}, ${b})`);
    root.setProperty("--st-gold2", `rgb(${lr}, ${lg}, ${lb})`);
    root.setProperty("--st-gold3", `rgb(${dr}, ${dg}, ${db})`);
    root.setProperty("--st-gbtn", `rgb(${r}, ${g}, ${b})`);
    root.setProperty("--st-gbtn-h", `rgb(${lr}, ${lg}, ${lb})`);
    root.setProperty("--st-gbtn-a", `rgb(${dr}, ${dg}, ${db})`);
    root.setProperty("--st-gtxt", textCol);
    root.setProperty("--st-brg", `rgba(${r}, ${g}, ${b}, 0.55)`);
    root.setProperty("--st-gd", `rgba(${r}, ${g}, ${b}, 0.14)`);
    if (panelRgb) {
      root.setProperty("--sc-panel-rgb", panelRgb);
    } else {
      const pr = clampByte(10 + r * 0.05);
      const pg = clampByte(10 + g * 0.05);
      const pb = clampByte(12 + b * 0.06);
      root.setProperty("--sc-panel-rgb", `${pr}, ${pg}, ${pb}`);
    }
  }

  function applyStaticTheme() {
    if (cfg.themeMode === "custom") {
      const [r, g, b] = hexToRgb(cfg.customColor);
      setAccentPalette(r, g, b);
      return;
    }
    const preset = PRESETS.find((x) => x.id === cfg.presetId) || PRESETS[0];
    const [r, g, b] = hexToRgb(preset.hex);
    setAccentPalette(r, g, b);
  }

  function sampleActiveMedia() {
    if (cfg.themeMode !== "adaptive" || cfg.fastRender || !sampleCtx || !windowVisible || document.hidden) {
      return;
    }
    const vid = document.getElementById("sc-video");
    const img = document.getElementById("sc-image");
    const stockVid = document.querySelector("video.art-hero");
    let source = null;

    if (cfg.enabled && cfg.wallpaperId !== "__stock__") {
      if (vid && !vid.classList.contains("sc-hidden") && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoWidth <= 2560) {
        source = vid;
      } else if (img && !img.classList.contains("sc-hidden") && img.complete && img.naturalWidth > 0) {
        source = img;
      }
    } else if (stockVid && stockVid.readyState >= 2 && stockVid.videoWidth > 0 && stockVid.videoWidth <= 2560) {
      source = stockVid;
    }

    if (!source) {
      return;
    }

    try {
      sampleCtx.drawImage(source, 0, 0, 16, 9);
      const data = sampleCtx.getImageData(0, 0, 16, 9).data;
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accW = 0;
      let topR = 0;
      let topG = 0;
      let topB = 0;
      let topCount = 0;

      for (let y = 0; y < 9; y++) {
        for (let x = 0; x < 16; x++) {
          const i = (y * 16 + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (y < 3) {
            topR += r;
            topG += g;
            topB += b;
            topCount++;
          }
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
          const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          const w = 0.2 + sat * sat * 2.8 * (lum > 0.1 && lum < 0.92 ? 1 : 0.25);
          accR += r * w;
          accG += g * w;
          accB += b * w;
          accW += w;
        }
      }
      if (accW <= 0 || topCount === 0) {
        return;
      }
      let ar = accR / accW;
      let ag = accG / accW;
      let ab = accB / accW;
      const lum = (ar * 0.299 + ag * 0.587 + ab * 0.114) / 255;
      if (lum < 0.56) {
        const lift = (0.64 - lum) * 255;
        ar += lift;
        ag += lift;
        ab += lift;
      }
      const tr = clampByte(10 + (topR / topCount) * 0.12);
      const tg = clampByte(11 + (topG / topCount) * 0.12);
      const tb = clampByte(15 + (topB / topCount) * 0.12);
      setAccentPalette(clampByte(ar), clampByte(ag), clampByte(ab), `${tr}, ${tg}, ${tb}`);
    } catch {
    }
  }

  function syncAdaptiveLoop() {
    if (adaptiveTimer !== null) {
      clearInterval(adaptiveTimer);
      adaptiveTimer = null;
    }
    if (cfg.themeMode !== "adaptive") {
      applyStaticTheme();
      return;
    }
    if (!isPlaybackAllowed()) {
      return;
    }
    sampleActiveMedia();
    const img = document.getElementById("sc-image");
    const isStaticImage = Boolean(img && !img.classList.contains("sc-hidden"));
    if (!isStaticImage) {
      adaptiveTimer = setInterval(sampleActiveMedia, 1200);
    }
  }

  function loadCfg() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        cfg = { ...DEFAULTS, ...JSON.parse(raw) };
      }
    } catch {
    }
    if (window.electron?.invoke) {
      window.electron.invoke("bpe:getCustomConfig").then((diskCfg) => {
        if (diskCfg && typeof diskCfg === "object" && Object.keys(diskCfg).length > 1) {
          cfg = { ...DEFAULTS, ...diskCfg };
          saveLocalOnly();
          applyAll();
          renderDrawerIfOpen();
        }
      }).catch(() => {});
    }
  }

  function saveLocalOnly() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {
    }
  }

  function saveCfg() {
    saveLocalOnly();
    if (window.electron?.invoke) {
      window.electron.invoke("bpe:setCustomConfig", cfg).catch(() => {});
    }
  }

  function applyWindowTweaks() {
    if (window.electron?.invoke) {
      window.electron
        .invoke("bpe:applyWindowTweaks", {
          alwaysOnTop: Boolean(cfg.alwaysOnTop),
          windowOpacity: Number(cfg.windowOpacity) || 100
        })
        .catch(() => {});
    }
  }

  function applyLayoutAndStyleVars() {
    const html = document.documentElement;
    const root = html.style;
    root.setProperty("--sc-ui-alpha", (cfg.uiAlpha / 100).toFixed(2));
    root.setProperty("--sc-ui-blur", `${cfg.uiBlur}px`);
    root.setProperty("--sc-dim-alpha", (cfg.dim / 100).toFixed(2));
    root.setProperty("--sc-vig-alpha", (cfg.vignette / 100).toFixed(2));
    root.setProperty("--sc-video-blur", `${cfg.blur}px`);
    root.setProperty("--sc-video-bri", `${cfg.brightness}%`);
    root.setProperty("--sc-video-con", `${cfg.contrast}%`);
    root.setProperty("--sc-video-sat", `${cfg.saturate}%`);
    root.setProperty("--sc-video-hue", `${cfg.hueRotate}deg`);
    root.setProperty("--sc-video-scale-x", cfg.mirrorBg ? "-1" : "1");
    root.setProperty("--sc-glow-alpha", ((cfg.glowIntensity / 100) * 0.7).toFixed(2));
    root.setProperty("--sc-brand-scale", (cfg.brandScale / 100).toFixed(2));
    root.setProperty("--st-font", FONTS[cfg.fontId] || FONTS.montserrat);
    root.setProperty("--st-display", FONTS[cfg.fontId] || FONTS.montserrat);

    const radMap = { sharp: ["6px", "5px"], default: ["12px", "10px"], soft: ["18px", "14px"] };
    const [rBig, rSmall] = radMap[cfg.radiusStyle] || radMap.default;
    root.setProperty("--sc-radius", rBig);
    root.setProperty("--sc-radius-sm", rSmall);

    html.setAttribute("data-sc-play", cfg.playStyle);
    html.classList.toggle("sc-play-pulse", Boolean(cfg.playPulse));
    html.classList.toggle("sc-fast-render", Boolean(cfg.fastRender));
    html.classList.toggle("sc-hide-brand", !cfg.showBrand);
    html.classList.toggle("sc-hide-online", !cfg.showOnline);
    html.classList.toggle("sc-hide-social", !cfg.showSocial);
    html.classList.toggle("sc-hide-promo", !cfg.showPromo);
    html.classList.toggle("sc-hide-frame", !cfg.showFrame);
    html.classList.toggle("sc-zen", Boolean(cfg.zenMode));

    const zenBtn = document.getElementById("sc-zen-btn");
    if (zenBtn) {
      zenBtn.classList.toggle("active", Boolean(cfg.zenMode));
    }

    const badge = document.getElementById("sc-badge-chip");
    if (badge) {
      const txt = (cfg.customBadge || "").trim();
      badge.textContent = txt;
      badge.classList.toggle("sc-hidden", !txt);
    }

    syncPlayButtonText();
    updateClockDisplay();
    updateSysChip();
    syncParticles();
  }

  function syncPlayButtonText() {
    const txt = document.querySelector(".btn-main .bm-txt");
    const btn = document.querySelector(".btn-main");
    if (!txt || !btn) {
      return;
    }
    const isBusy = btn.classList.contains("loading") || btn.classList.contains("dl-wait") || btn.disabled;
    if (isBusy) {
      return;
    }
    const cur = txt.textContent || "";
    if (!defaultPlayLabel && cur && cur !== cfg.playLabel) {
      defaultPlayLabel = cur;
    }
    const custom = (cfg.playLabel || "").trim();
    if (custom) {
      if (cur !== custom) {
        txt.textContent = custom;
      }
    } else if (defaultPlayLabel && cur !== defaultPlayLabel) {
      txt.textContent = defaultPlayLabel;
    }
  }

  function isPlaybackAllowed() {
    if (cfg.autoPauseOnHide && (!windowVisible || document.hidden)) {
      return false;
    }
    if (cfg.pauseOnBlur && !windowFocused) {
      return false;
    }
    return true;
  }

  function unloadVideoEl(vid) {
    if (!vid) {
      return;
    }
    vid.pause();
    if (vid.hasAttribute("src")) {
      vid.removeAttribute("src");
      vid.load();
    }
    vid.classList.remove("ready");
  }

  function applyMedia() {
    const stage = document.getElementById("sc-stage");
    const vid = document.getElementById("sc-video");
    const img = document.getElementById("sc-image");
    if (!stage || !vid || !img) {
      return;
    }

    const items = Array.isArray(catalog.items) ? catalog.items : [];
    const picked = items.find((x) => x.id === cfg.wallpaperId);
    const useCustomStage = Boolean(cfg.enabled) && cfg.wallpaperId !== "__stock__" && Boolean(picked?.mediaUrl);
    const canPlay = isPlaybackAllowed();
    const shouldUnload = Boolean(cfg.unloadOnHide) && (!windowVisible || document.hidden);

    document.documentElement.classList.toggle("sc-custom-bg", useCustomStage);
    stage.classList.toggle("sc-hidden", !useCustomStage);
    stage.setAttribute("data-fit", cfg.fitMode);

    const stockVid = document.querySelector("video.art-hero");
    if (stockVid) {
      if (useCustomStage || !canPlay) {
        stockVid.pause();
      } else {
        stockVid.play().catch(() => {});
      }
      stockVid.style.filter = useCustomStage
        ? ""
        : `blur(${cfg.blur}px) brightness(${cfg.brightness}%) contrast(${cfg.contrast}%) saturate(${cfg.saturate}%) hue-rotate(${cfg.hueRotate}deg)`;
      stockVid.style.transform = !useCustomStage && cfg.mirrorBg ? "scaleX(-1)" : "";
    }

    const soundBtn = document.getElementById("sc-sound-btn");

    if (!useCustomStage || shouldUnload) {
      unloadVideoEl(vid);
      if (!useCustomStage && img.hasAttribute("src")) {
        img.removeAttribute("src");
      }
      if (soundBtn) {
        soundBtn.classList.remove("active");
      }
      syncAdaptiveLoop();
      return;
    }

    const mode = picked.kind === "image" ? "image" : "video";
    const src = picked.mediaUrl;

    if (mode === "image") {
      unloadVideoEl(vid);
      vid.classList.add("sc-hidden");
      img.classList.remove("sc-hidden");
      if (img.getAttribute("src") !== src) {
        img.classList.remove("ready");
        img.crossOrigin = "anonymous";
        img.src = src;
      } else if (img.complete) {
        img.classList.add("ready");
      }
    } else {
      if (img.hasAttribute("src")) {
        img.removeAttribute("src");
      }
      img.classList.add("sc-hidden");
      vid.classList.remove("sc-hidden");
      if (vid.getAttribute("src") !== src) {
        vid.classList.remove("ready");
        vid.crossOrigin = "anonymous";
        vid.src = src;
        vid.load();
      }
      vid.muted = Boolean(cfg.muted);
      vid.volume = Math.max(0, Math.min(1, cfg.volume / 100));
      vid.playbackRate = Number(cfg.speed) || 1;
      if (vid.readyState >= 2) {
        vid.classList.add("ready");
      }
      if (canPlay) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    }

    if (soundBtn) {
      soundBtn.classList.toggle("active", !cfg.muted && useCustomStage && mode === "video");
    }

    syncAdaptiveLoop();
  }

  function updateClockDisplay() {
    const el = document.getElementById("sc-clock");
    if (!el || !windowVisible) {
      return;
    }
    if (cfg.clockPos === "off" || cfg.zenMode) {
      el.classList.add("sc-hidden");
      return;
    }
    el.classList.remove("sc-hidden");
    el.setAttribute("data-pos", cfg.clockPos);

    const now = new Date();
    const timeEl = el.querySelector(".sc-clock-time");
    const dateEl = el.querySelector(".sc-clock-date");
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString("ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
        second: cfg.clockSeconds ? "2-digit" : undefined,
        hour12: !cfg.clock24
      });
    }
    if (dateEl) {
      dateEl.style.display = cfg.clockDate ? "block" : "none";
      if (cfg.clockDate) {
        dateEl.textContent = now.toLocaleDateString("ru-RU", {
          weekday: "long",
          day: "numeric",
          month: "long"
        });
      }
    }
  }

  function syncBackgroundTimers() {
    if (clockTimer !== null) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
    if (sysTimer !== null) {
      clearInterval(sysTimer);
      sysTimer = null;
    }
    if (!windowVisible) {
      return;
    }
    updateClockDisplay();
    clockTimer = setInterval(updateClockDisplay, 1000);
    pollSysStats();
    sysTimer = setInterval(pollSysStats, 3000);
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const h = Math.floor(m / 60);
    if (h > 0) {
      return `${h}ч ${String(m % 60).padStart(2, "0")}м`;
    }
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function updateSysChip() {
    const chip = document.getElementById("sc-sys-chip");
    if (!chip) {
      return;
    }
    if (!cfg.showSysChip || cfg.zenMode) {
      chip.classList.add("sc-hidden");
      return;
    }
    chip.classList.remove("sc-hidden");
    chip.classList.toggle("sc-shifted", cfg.clockPos === "top-left");

    const running = lastSysStats.gmodPid != null;
    if (running && gmodSessionStart === null) {
      gmodSessionStart = Date.now();
    } else if (!running) {
      gmodSessionStart = null;
    }

    const sessTxt = running && gmodSessionStart
      ? `В игре · ${formatDuration((Date.now() - gmodSessionStart) / 1000)}`
      : "GMod: ожидание";

    chip.innerHTML =
      `<span class="sc-sys-dot${running ? " live" : ""}"></span>` +
      `<span>RAM ${lastSysStats.ramUsedPct}%</span>` +
      `<span style="opacity:0.45">|</span>` +
      `<span>${sessTxt}</span>`;
  }

  async function pollSysStats() {
    if (!windowVisible || !window.electron?.invoke) {
      return;
    }
    try {
      const st = await window.electron.invoke("bpe:getSysStats");
      if (st && typeof st === "object") {
        lastSysStats = st;
        updateSysChip();
      }
    } catch {
    }
  }

  function getParticleSprite(rgb, mode) {
    const key = `${rgb}|${mode}`;
    if (spriteCanvas && spriteKey === key) {
      return spriteCanvas;
    }
    if (!spriteCanvas) {
      spriteCanvas = document.createElement("canvas");
      spriteCanvas.width = 24;
      spriteCanvas.height = 24;
    }
    spriteKey = key;
    const sctx = spriteCanvas.getContext("2d");
    sctx.clearRect(0, 0, 24, 24);
    const col = mode === "snow" ? "255, 255, 255" : rgb;
    const g = sctx.createRadialGradient(12, 12, 1, 12, 12, 12);
    g.addColorStop(0, `rgba(${col}, 1)`);
    g.addColorStop(0.45, `rgba(${col}, 0.65)`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 24, 24);
    return spriteCanvas;
  }

  function initParticles(canvas) {
    const count = Math.max(6, Math.round(cfg.particleDensity * 0.9));
    particlesArr = [];
    for (let i = 0; i < count; i++) {
      particlesArr.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.5 + Math.random() * 3.0,
        vx: (Math.random() - 0.5) * 0.65,
        vy: cfg.particles === "embers" ? -(0.55 + Math.random() * 1.1) : (0.4 + Math.random() * 0.9),
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.55
      });
    }
  }

  function syncParticles() {
    const canvas = document.getElementById("sc-particles");
    if (!canvas) {
      return;
    }
    if (cfg.particles === "off" || !isPlaybackAllowed()) {
      canvas.classList.add("sc-hidden");
      if (particleRaf !== null) {
        cancelAnimationFrame(particleRaf);
        particleRaf = null;
      }
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    canvas.classList.remove("sc-hidden");
    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    initParticles(canvas);
    if (particleRaf !== null) {
      cancelAnimationFrame(particleRaf);
    }
    const ctx = canvas.getContext("2d");
    const step = (ts) => {
      if (cfg.particles === "off" || !isPlaybackAllowed()) {
        particleRaf = null;
        return;
      }
      if (ts - lastParticleTs < 32) {
        particleRaf = requestAnimationFrame(step);
        return;
      }
      lastParticleTs = ts;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const rgb = getComputedStyle(document.documentElement).getPropertyValue("--sc-accent-rgb").trim() || "235, 203, 124";
      const sprite = getParticleSprite(rgb, cfg.particles);

      for (const p of particlesArr) {
        p.phase += 0.04;
        if (cfg.particles === "sakura") {
          p.x += p.vx + Math.sin(p.phase) * 0.9;
          p.y += p.vy * 1.1;
        } else if (cfg.particles === "dust") {
          p.x += Math.sin(p.phase * 0.7) * 0.45;
          p.y += Math.cos(p.phase * 0.5) * 0.35;
        } else {
          p.x += p.vx + Math.sin(p.phase) * 0.3;
          p.y += p.vy;
        }
        if (p.y < -16) p.y = canvas.height + 16;
        if (p.y > canvas.height + 16) p.y = -16;
        if (p.x < -16) p.x = canvas.width + 16;
        if (p.x > canvas.width + 16) p.x = -16;

        ctx.globalAlpha = p.alpha;
        if (cfg.particles === "sakura") {
          const w = p.r * 3.6;
          const h = p.r * 2.0;
          ctx.drawImage(sprite, p.x - w * 0.5, p.y - h * 0.5, w, h);
        } else {
          const sz = p.r * (cfg.particles === "embers" ? 4.4 : 3.2);
          ctx.drawImage(sprite, p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
        }
      }
      ctx.globalAlpha = 1;
      particleRaf = requestAnimationFrame(step);
    };
    particleRaf = requestAnimationFrame(step);
  }

  function applyAll() {
    applyLayoutAndStyleVars();
    applyMedia();
    applyWindowTweaks();
  }

  function ensureTopbarButtons() {
    const topbar = document.querySelector(".topbar");
    if (!topbar || document.getElementById("sc-open-btn")) {
      return;
    }
    const settingsBtn = topbar.querySelector(".icon-btn.settings");
    if (!settingsBtn) {
      return;
    }

    const soundBtn = document.createElement("button");
    soundBtn.id = "sc-sound-btn";
    soundBtn.type = "button";
    soundBtn.className = "icon-btn no-drag-window sc-top-btn";
    soundBtn.title = "Звук живых обоев";
    soundBtn.innerHTML =
      '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>' +
      '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>' +
      "</svg>";
    soundBtn.addEventListener("click", () => {
      cfg.muted = !cfg.muted;
      saveCfg();
      applyMedia();
      renderDrawerIfOpen();
    });

    const zenBtn = document.createElement("button");
    zenBtn.id = "sc-zen-btn";
    zenBtn.type = "button";
    zenBtn.className = "icon-btn no-drag-window sc-top-btn";
    zenBtn.title = "Режим Дзен";
    zenBtn.innerHTML =
      '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>' +
      '<circle cx="12" cy="12" r="3"></circle>' +
      "</svg>";
    zenBtn.addEventListener("click", () => {
      cfg.zenMode = !cfg.zenMode;
      saveCfg();
      applyLayoutAndStyleVars();
      renderDrawerIfOpen();
    });

    const openBtn = document.createElement("button");
    openBtn.id = "sc-open-btn";
    openBtn.type = "button";
    openBtn.className = "icon-btn no-drag-window sc-top-btn";
    openBtn.title = "Shinri Studio";
    openBtn.innerHTML =
      '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle>' +
      '<circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle>' +
      '<circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle>' +
      '<circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle>' +
      '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path>' +
      "</svg>";
    openBtn.addEventListener("click", () => toggleDrawer());

    topbar.insertBefore(soundBtn, settingsBtn);
    topbar.insertBefore(zenBtn, settingsBtn);
    topbar.insertBefore(openBtn, settingsBtn);
  }

  function isDrawerOpen() {
    const drawer = document.getElementById("sc-drawer");
    return Boolean(drawer && drawer.classList.contains("open"));
  }

  function renderDrawerIfOpen() {
    if (isDrawerOpen()) {
      renderDrawer();
    }
  }

  function toggleDrawer(open) {
    const drawer = document.getElementById("sc-drawer");
    const backdrop = document.getElementById("sc-backdrop");
    const openBtn = document.getElementById("sc-open-btn");
    if (!drawer || !backdrop) {
      return;
    }
    const next = typeof open === "boolean" ? open : !drawer.classList.contains("open");
    drawer.classList.toggle("open", next);
    backdrop.classList.toggle("sc-hidden", !next);
    if (openBtn) {
      openBtn.classList.toggle("active", next);
    }
    if (next) {
      renderDrawer();
    } else {
      drawer.querySelectorAll(".sc-pane").forEach((p) => {
        p.innerHTML = "";
      });
    }
  }

  function makeToggle(label, checked, onChange) {
    const row = document.createElement("label");
    row.className = "sc-toggle-row";
    const span = document.createElement("span");
    span.textContent = label;
    const sw = document.createElement("span");
    sw.className = "sc-switch";
    const inp = document.createElement("input");
    inp.type = "checkbox";
    inp.checked = Boolean(checked);
    inp.addEventListener("change", () => onChange(inp.checked));
    const knob = document.createElement("span");
    sw.appendChild(inp);
    sw.appendChild(knob);
    row.appendChild(span);
    row.appendChild(sw);
    return row;
  }

  function makeSlider(label, val, min, max, unit, onInput) {
    const wrap = document.createElement("div");
    wrap.className = "sc-slider-wrap";
    const head = document.createElement("div");
    head.className = "sc-slider-head";
    const lbl = document.createElement("span");
    lbl.textContent = label;
    const b = document.createElement("b");
    b.textContent = `${val}${unit}`;
    head.appendChild(lbl);
    head.appendChild(b);
    const inp = document.createElement("input");
    inp.type = "range";
    inp.className = "sc-range";
    inp.min = String(min);
    inp.max = String(max);
    inp.value = String(val);
    inp.addEventListener("input", () => {
      const num = Number(inp.value);
      b.textContent = `${num}${unit}`;
      onInput(num);
    });
    wrap.appendChild(head);
    wrap.appendChild(inp);
    return wrap;
  }

  function makePills(options, current, onPick) {
    const row = document.createElement("div");
    row.className = "sc-pills";
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sc-pill" + (String(opt.value) === String(current) ? " active" : "");
      btn.textContent = opt.label;
      btn.addEventListener("click", () => onPick(opt.value));
      row.appendChild(btn);
    }
    return row;
  }

  function renderDrawer() {
    const drawer = document.getElementById("sc-drawer");
    if (!drawer) {
      return;
    }

    drawer.querySelectorAll(".sc-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === activeTab);
    });
    drawer.querySelectorAll(".sc-pane").forEach((p) => {
      const isCur = p.dataset.pane === activeTab;
      p.classList.toggle("active", isCur);
      if (!isCur) {
        p.innerHTML = "";
      }
    });

    if (activeTab === "wallpapers") {
      renderWallpapersPane(drawer.querySelector('.sc-pane[data-pane="wallpapers"]'));
    } else if (activeTab === "theme") {
      renderThemePane(drawer.querySelector('.sc-pane[data-pane="theme"]'));
    } else if (activeTab === "hud") {
      renderHudPane(drawer.querySelector('.sc-pane[data-pane="hud"]'));
    } else if (activeTab === "tweaks") {
      renderTweaksPane(drawer.querySelector('.sc-pane[data-pane="tweaks"]'));
    } else if (activeTab === "system") {
      renderSystemPane(drawer.querySelector('.sc-pane[data-pane="system"]'));
    }
  }

  function renderWallpapersPane(pWall) {
    if (!pWall) return;
    pWall.innerHTML = "";
    const secLib = document.createElement("div");
    secLib.className = "sc-sec";
    const libHead = document.createElement("div");
    libHead.className = "sc-sec-head";
    libHead.innerHTML = '<span class="sc-sec-title">Живые обои</span>';
    const libBtns = document.createElement("div");
    libBtns.className = "sc-row-btns";

    const btnUpload = document.createElement("button");
    btnUpload.type = "button";
    btnUpload.className = "sc-mini-btn";
    btnUpload.textContent = "+ Файл";
    btnUpload.addEventListener("click", async () => {
      const res = await window.electron?.invoke("bpe:pickCustomMedia");
      if (res && res.catalog) {
        catalog = res.catalog;
        if (res.addedId) {
          cfg.enabled = true;
          cfg.wallpaperId = res.addedId;
          saveCfg();
        }
        applyMedia();
        renderDrawerIfOpen();
      }
    });

    const btnFolder = document.createElement("button");
    btnFolder.type = "button";
    btnFolder.className = "sc-mini-btn ghost";
    btnFolder.textContent = "Папка…";
    btnFolder.addEventListener("click", async () => {
      const res = await window.electron?.invoke("bpe:pickWallpaperFolder");
      if (res && Array.isArray(res.items)) {
        catalog = res;
        renderDrawerIfOpen();
        applyMedia();
      }
    });

    const btnSteam = document.createElement("button");
    btnSteam.type = "button";
    btnSteam.className = "sc-mini-btn ghost";
    btnSteam.textContent = "Steam WE";
    btnSteam.addEventListener("click", async () => {
      btnSteam.disabled = true;
      btnSteam.textContent = "Поиск…";
      try {
        const res = await window.electron?.invoke("bpe:scanSteamWE");
        if (res && Array.isArray(res.items)) {
          catalog = res;
        }
      } catch {
      }
      btnSteam.disabled = false;
      btnSteam.textContent = "Steam WE";
      renderDrawerIfOpen();
      applyMedia();
    });

    libBtns.appendChild(btnUpload);
    libBtns.appendChild(btnFolder);
    libBtns.appendChild(btnSteam);
    libHead.appendChild(libBtns);
    secLib.appendChild(libHead);

    secLib.appendChild(
      makeToggle("Включить кастомные обои", cfg.enabled, (v) => {
        cfg.enabled = v;
        saveCfg();
        applyMedia();
      })
    );

    const search = document.createElement("input");
    search.type = "text";
    search.className = "sc-search";
    search.placeholder = "Поиск по обоям…";
    search.value = searchQuery;
    search.addEventListener("input", () => {
      searchQuery = search.value;
      renderWallpaperCards(grid);
    });
    secLib.appendChild(search);

    const grid = document.createElement("div");
    grid.className = "sc-grid";
    renderWallpaperCards(grid);
    secLib.appendChild(grid);
    pWall.appendChild(secLib);

    const secPlay = document.createElement("div");
    secPlay.className = "sc-sec";
    secPlay.innerHTML = '<div class="sc-sec-title">Воспроизведение и фильтры</div>';
    secPlay.appendChild(
      makePills(
        [
          { value: "cover", label: "Заполнить" },
          { value: "fill", label: "Растянуть" },
          { value: "contain", label: "По центру" }
        ],
        cfg.fitMode,
        (v) => {
          cfg.fitMode = v;
          saveCfg();
          applyMedia();
          renderDrawerIfOpen();
        }
      )
    );
    secPlay.appendChild(
      makePills(
        [
          { value: 0.5, label: "0.5x" },
          { value: 0.75, label: "0.75x" },
          { value: 1, label: "1x" },
          { value: 1.25, label: "1.25x" },
          { value: 1.5, label: "1.5x" }
        ],
        cfg.speed,
        (v) => {
          cfg.speed = Number(v);
          saveCfg();
          applyMedia();
          renderDrawerIfOpen();
        }
      )
    );
    secPlay.appendChild(
      makeToggle("Звук обоев", !cfg.muted, (v) => {
        cfg.muted = !v;
        saveCfg();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Громкость обоев", cfg.volume, 0, 100, "%", (v) => {
        cfg.volume = v;
        cfg.muted = v === 0;
        saveCfg();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeToggle("Отразить по горизонтали", cfg.mirrorBg, (v) => {
        cfg.mirrorBg = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Затемнение", cfg.dim, 0, 85, "%", (v) => {
        cfg.dim = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secPlay.appendChild(
      makeSlider("Размытие", cfg.blur, 0, 24, "px", (v) => {
        cfg.blur = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Виньетка", cfg.vignette, 0, 100, "%", (v) => {
        cfg.vignette = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secPlay.appendChild(
      makeSlider("Яркость", cfg.brightness, 50, 160, "%", (v) => {
        cfg.brightness = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Контраст", cfg.contrast, 60, 160, "%", (v) => {
        cfg.contrast = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Насыщенность", cfg.saturate, 0, 200, "%", (v) => {
        cfg.saturate = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Сдвиг оттенка", cfg.hueRotate, 0, 360, "°", (v) => {
        cfg.hueRotate = v;
        saveCfg();
        applyLayoutAndStyleVars();
        applyMedia();
      })
    );
    secPlay.appendChild(
      makeSlider("Параллакс от мыши", cfg.parallax, 0, 28, "px", (v) => {
        cfg.parallax = v;
        if (!v) {
          const wrap = document.getElementById("sc-media-wrap");
          if (wrap) {
            wrap.style.transform = "none";
          }
        }
        saveCfg();
      })
    );
    pWall.appendChild(secPlay);
  }

  function renderThemePane(pTheme) {
    if (!pTheme) return;
    pTheme.innerHTML = "";
    const secColor = document.createElement("div");
    secColor.className = "sc-sec";
    secColor.innerHTML = '<div class="sc-sec-title">Акцент и палитра</div>';
    secColor.appendChild(
      makePills(
        [
          { value: "adaptive", label: "Адаптивная (обои)" },
          { value: "preset", label: "Пресет" },
          { value: "custom", label: "Свой цвет" }
        ],
        cfg.themeMode,
        (v) => {
          cfg.themeMode = v;
          saveCfg();
          syncAdaptiveLoop();
          renderDrawerIfOpen();
        }
      )
    );

    const swatches = document.createElement("div");
    swatches.className = "sc-swatches";
    for (const pr of PRESETS) {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "sc-swatch" + (cfg.themeMode === "preset" && cfg.presetId === pr.id ? " active" : "");
      sw.style.background = pr.hex;
      sw.title = pr.name;
      sw.addEventListener("click", () => {
        cfg.themeMode = "preset";
        cfg.presetId = pr.id;
        saveCfg();
        syncAdaptiveLoop();
        renderDrawerIfOpen();
      });
      swatches.appendChild(sw);
    }
    secColor.appendChild(swatches);

    const customRow = document.createElement("div");
    customRow.className = "sc-color-row";
    customRow.innerHTML = '<span style="font-size:12px;font-weight:600;color:#dbd5ca">Свой акцентный цвет</span>';
    const picker = document.createElement("input");
    picker.type = "color";
    picker.className = "sc-color-picker";
    picker.value = cfg.customColor;
    picker.addEventListener("input", () => {
      cfg.themeMode = "custom";
      cfg.customColor = picker.value;
      saveCfg();
      syncAdaptiveLoop();
    });
    customRow.appendChild(picker);
    secColor.appendChild(customRow);
    pTheme.appendChild(secColor);

    const secGlass = document.createElement("div");
    secGlass.className = "sc-sec";
    secGlass.innerHTML = '<div class="sc-sec-title">Стекло, шрифт и кнопка</div>';
    secGlass.appendChild(
      makeSlider("Непрозрачность панелей", cfg.uiAlpha, 15, 95, "%", (v) => {
        cfg.uiAlpha = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secGlass.appendChild(
      makeSlider("Блюр стекла", cfg.uiBlur, 0, 24, "px", (v) => {
        cfg.uiBlur = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secGlass.appendChild(
      makeSlider("Свечение интерфейса", cfg.glowIntensity, 0, 100, "%", (v) => {
        cfg.glowIntensity = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secGlass.appendChild(
      makePills(
        [
          { value: "sharp", label: "Острое 6px" },
          { value: "default", label: "Стандарт" },
          { value: "soft", label: "Мягкое 18px" }
        ],
        cfg.radiusStyle,
        (v) => {
          cfg.radiusStyle = v;
          saveCfg();
          applyLayoutAndStyleVars();
          renderDrawerIfOpen();
        }
      )
    );
    secGlass.appendChild(
      makePills(
        [
          { value: "montserrat", label: "Montserrat" },
          { value: "segoe", label: "Segoe UI" },
          { value: "mono", label: "Mono" }
        ],
        cfg.fontId,
        (v) => {
          cfg.fontId = v;
          saveCfg();
          applyLayoutAndStyleVars();
          renderDrawerIfOpen();
        }
      )
    );
    secGlass.appendChild(
      makePills(
        [
          { value: "solid", label: "Кнопка: Заливка" },
          { value: "neon", label: "Неон-стекло" },
          { value: "gradient", label: "Градиент" }
        ],
        cfg.playStyle,
        (v) => {
          cfg.playStyle = v;
          saveCfg();
          applyLayoutAndStyleVars();
          renderDrawerIfOpen();
        }
      )
    );
    secGlass.appendChild(
      makeToggle("Пульсация кнопки «Играть»", cfg.playPulse, (v) => {
        cfg.playPulse = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    const lblInp = document.createElement("input");
    lblInp.type = "text";
    lblInp.className = "sc-search";
    lblInp.placeholder = "Свой текст кнопки «Играть» (пусто = стандарт)…";
    lblInp.value = cfg.playLabel || "";
    lblInp.addEventListener("input", () => {
      cfg.playLabel = lblInp.value;
      saveCfg();
      syncPlayButtonText();
    });
    secGlass.appendChild(lblInp);
    pTheme.appendChild(secGlass);
  }

  function renderHudPane(pHud) {
    if (!pHud) return;
    pHud.innerHTML = "";
    const secClock = document.createElement("div");
    secClock.className = "sc-sec";
    secClock.innerHTML = '<div class="sc-sec-title">Виджет часов</div>';
    secClock.appendChild(
      makePills(
        [
          { value: "off", label: "Скрыто" },
          { value: "top-center", label: "Сверху" },
          { value: "top-left", label: "Под лого" },
          { value: "left-mid", label: "Слева" }
        ],
        cfg.clockPos,
        (v) => {
          cfg.clockPos = v;
          saveCfg();
          applyLayoutAndStyleVars();
          renderDrawerIfOpen();
        }
      )
    );
    secClock.appendChild(
      makeToggle("24-часовой формат", cfg.clock24, (v) => {
        cfg.clock24 = v;
        saveCfg();
        updateClockDisplay();
      })
    );
    secClock.appendChild(
      makeToggle("Показывать секунды", cfg.clockSeconds, (v) => {
        cfg.clockSeconds = v;
        saveCfg();
        updateClockDisplay();
      })
    );
    secClock.appendChild(
      makeToggle("Показывать дату", cfg.clockDate, (v) => {
        cfg.clockDate = v;
        saveCfg();
        updateClockDisplay();
      })
    );
    pHud.appendChild(secClock);

    const secFx = document.createElement("div");
    secFx.className = "sc-sec";
    secFx.innerHTML = '<div class="sc-sec-title">Частицы на фоне</div>';
    secFx.appendChild(
      makePills(
        [
          { value: "off", label: "Выкл" },
          { value: "dust", label: "Пыльца" },
          { value: "embers", label: "Искры" },
          { value: "snow", label: "Снег" },
          { value: "sakura", label: "Сакура" }
        ],
        cfg.particles,
        (v) => {
          cfg.particles = v;
          saveCfg();
          syncParticles();
          renderDrawerIfOpen();
        }
      )
    );
    secFx.appendChild(
      makeSlider("Плотность частиц", cfg.particleDensity, 10, 100, "", (v) => {
        cfg.particleDensity = v;
        saveCfg();
        syncParticles();
      })
    );
    pHud.appendChild(secFx);

    const secVis = document.createElement("div");
    secVis.className = "sc-sec";
    secVis.innerHTML = '<div class="sc-sec-title">Элементы интерфейса</div>';
    secVis.appendChild(
      makeToggle("Режим Дзен", cfg.zenMode, (v) => {
        cfg.zenMode = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Монитор RAM и сессии GMod", cfg.showSysChip, (v) => {
        cfg.showSysChip = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Логотип Horisont", cfg.showBrand, (v) => {
        cfg.showBrand = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeSlider("Размер логотипа", cfg.brandScale, 60, 140, "%", (v) => {
        cfg.brandScale = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Счётчик онлайна", cfg.showOnline, (v) => {
        cfg.showOnline = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Панель соцсетей", cfg.showSocial, (v) => {
        cfg.showSocial = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Карточка новостей", cfg.showPromo, (v) => {
        cfg.showPromo = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secVis.appendChild(
      makeToggle("Тонкая рамка окна", cfg.showFrame, (v) => {
        cfg.showFrame = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    const badgeInp = document.createElement("input");
    badgeInp.type = "text";
    badgeInp.className = "sc-search";
    badgeInp.placeholder = "Свой бейдж / заметка в углу (пусто = скрыто)…";
    badgeInp.value = cfg.customBadge || "";
    badgeInp.addEventListener("input", () => {
      cfg.customBadge = badgeInp.value;
      saveCfg();
      applyLayoutAndStyleVars();
    });
    secVis.appendChild(badgeInp);
    pHud.appendChild(secVis);
  }

  function renderTweaksPane(pTweaks) {
    if (!pTweaks) return;
    pTweaks.innerHTML = "";
    const secWin = document.createElement("div");
    secWin.className = "sc-sec";
    secWin.innerHTML = '<div class="sc-sec-title">Окно и экономия RAM/GPU</div>';
    secWin.appendChild(
      makeToggle("Выгружать видео в трее (экономия ~250 МБ RAM)", cfg.unloadOnHide, (v) => {
        cfg.unloadOnHide = v;
        saveCfg();
        applyMedia();
      })
    );
    secWin.appendChild(
      makeToggle("Пауза обоев при сворачивании", cfg.autoPauseOnHide, (v) => {
        cfg.autoPauseOnHide = v;
        saveCfg();
        applyMedia();
      })
    );
    secWin.appendChild(
      makeToggle("Пауза обоев и частиц вне фокуса", cfg.pauseOnBlur, (v) => {
        cfg.pauseOnBlur = v;
        saveCfg();
        applyMedia();
        syncParticles();
      })
    );
    secWin.appendChild(
      makeToggle("Отключить блюр стекла (экономия GPU)", cfg.fastRender, (v) => {
        cfg.fastRender = v;
        saveCfg();
        applyLayoutAndStyleVars();
      })
    );
    secWin.appendChild(
      makeToggle("Поверх всех окон (Always on Top)", cfg.alwaysOnTop, (v) => {
        cfg.alwaysOnTop = v;
        saveCfg();
        applyWindowTweaks();
      })
    );
    secWin.appendChild(
      makeToggle("Кнопка [×] сворачивает в трей вместо выхода", cfg.closeToTray, (v) => {
        cfg.closeToTray = v;
        saveCfg();
      })
    );
    secWin.appendChild(
      makeSlider("Прозрачность всего окна", cfg.windowOpacity, 55, 100, "%", (v) => {
        cfg.windowOpacity = v;
        saveCfg();
        applyWindowTweaks();
      })
    );
    pTweaks.appendChild(secWin);

    const secGame = document.createElement("div");
    secGame.className = "sc-sec";
    secGame.innerHTML = '<div class="sc-sec-title">Твики запуска Garry\'s Mod</div>';
    secGame.appendChild(
      makeToggle("Высокий приоритет процесса игры", cfg.gmodHighPriority, (v) => {
        cfg.gmodHighPriority = v;
        saveCfg();
      })
    );
    secGame.appendChild(
      makeToggle("Сетевой фикс UDP (MTU 1200, rate, timeout)", cfg.gmodNetFix, (v) => {
        cfg.gmodNetFix = v;
        saveCfg();
      })
    );
    const netDiagEl = document.createElement("div");
    netDiagEl.className = "sc-hint";
    netDiagEl.textContent = "Проверка сетевых интерфейсов…";
    secGame.appendChild(netDiagEl);
    window.electron?.invoke("bpe:getNetDiag").then((diag) => {
      if (!netDiagEl.isConnected || !diag) return;
      if (diag.vpn?.length) {
        netDiagEl.textContent = `VPN/TUN: ${diag.vpn[0]}. Для защиты от 0 пинга и фриза добавь shinri-trial.exe и 185.71.66.0/24, 186.246.32.0/24 в direct.`;
        netDiagEl.style.color = "#f59e0b";
      } else if (diag.virtualNics?.length) {
        netDiagEl.textContent = `Виртуальный адаптер: ${diag.virtualNics[0]} может перехватывать IP игры.`;
        netDiagEl.style.color = "#f59e0b";
      } else {
        netDiagEl.textContent = `Сеть: ${diag.lan?.[0] || "прямой канал"} (без VPN/TUN).`;
      }
    }).catch(() => {
      netDiagEl.textContent = "Диагностика сети недоступна.";
    });
    const argsInp = document.createElement("input");
    argsInp.type = "text";
    argsInp.className = "sc-search";
    argsInp.placeholder = "Доп. параметры запуска (например -novid -nojoy)…";
    argsInp.value = cfg.gmodLaunchArgs || "";
    argsInp.addEventListener("input", () => {
      cfg.gmodLaunchArgs = argsInp.value;
      saveCfg();
    });
    secGame.appendChild(argsInp);

    const argChips = document.createElement("div");
    argChips.className = "sc-pills";
    const curTokens = new Set((cfg.gmodLaunchArgs || "").trim().split(/\s+/).filter(Boolean));
    for (const flag of GMOD_ARG_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sc-pill" + (curTokens.has(flag) ? " active" : "");
      btn.textContent = flag;
      btn.addEventListener("click", () => {
        const parts = (cfg.gmodLaunchArgs || "").trim().split(/\s+/).filter(Boolean);
        const idx = parts.indexOf(flag);
        if (idx >= 0) {
          parts.splice(idx, 1);
        } else {
          parts.push(flag);
        }
        cfg.gmodLaunchArgs = parts.join(" ");
        saveCfg();
        renderDrawerIfOpen();
      });
      argChips.appendChild(btn);
    }
    secGame.appendChild(argChips);
    const hint = document.createElement("div");
    hint.className = "sc-hint";
    hint.textContent = "Все настройки сохраняются автоматически в %APPDATA%\\st-hub.";
    secGame.appendChild(hint);
    pTweaks.appendChild(secGame);
  }

  function renderSystemPane(pSys) {
    if (!pSys) return;
    pSys.innerHTML = "";
    const secSys = document.createElement("div");
    secSys.className = "sc-sec";
    secSys.innerHTML = '<div class="sc-sec-title">Защита, утилиты и профиль</div>';
    secSys.appendChild(
      makeToggle("Защита мода от автообновления хаба", cfg.blockAutoUpdate, (v) => {
        cfg.blockAutoUpdate = v;
        saveCfg();
      })
    );

    const utilRow = document.createElement("div");
    utilRow.className = "sc-row-btns";
    const btnHost = document.createElement("button");
    btnHost.type = "button";
    btnHost.className = "sc-mini-btn ghost";
    btnHost.textContent = "Папка игры";
    btnHost.addEventListener("click", () => window.electron?.invoke("openHostFolder", true).catch(() => {}));

    const btnLogs = document.createElement("button");
    btnLogs.type = "button";
    btnLogs.className = "sc-mini-btn ghost";
    btnLogs.textContent = "Логи";
    btnLogs.addEventListener("click", () => window.electron?.invoke("openLogsFolder").catch(() => {}));

    const btnTrim = document.createElement("button");
    btnTrim.type = "button";
    btnTrim.className = "sc-mini-btn ghost";
    btnTrim.textContent = "Очистить кэш";
    btnTrim.addEventListener("click", async () => {
      await window.electron?.invoke("bpe:trimMemory").catch(() => {});
      btnTrim.textContent = "Очищено";
      setTimeout(() => {
        btnTrim.textContent = "Очистить кэш";
      }, 1500);
    });

    const btnUpd = document.createElement("button");
    btnUpd.type = "button";
    btnUpd.className = "sc-mini-btn";
    btnUpd.textContent = "Апдейт хаба";
    btnUpd.addEventListener("click", async () => {
      btnUpd.disabled = true;
      btnUpd.textContent = "Проверка…";
      try {
        const res = await window.electron?.invoke("bpe:checkHubUpdateNow");
        btnUpd.textContent = res?.updateAvailable ? "Есть апдейт!" : "Актуально";
      } catch {
        btnUpd.textContent = "Ошибка";
      }
      setTimeout(() => {
        btnUpd.disabled = false;
        btnUpd.textContent = "Апдейт хаба";
      }, 2000);
    });

    utilRow.appendChild(btnHost);
    utilRow.appendChild(btnLogs);
    utilRow.appendChild(btnTrim);
    utilRow.appendChild(btnUpd);
    secSys.appendChild(utilRow);

    const ta = document.createElement("textarea");
    ta.className = "sc-textarea";
    ta.value = JSON.stringify(cfg, null, 2);
    secSys.appendChild(ta);

    const actRow = document.createElement("div");
    actRow.className = "sc-row-btns";
    const btnCopy = document.createElement("button");
    btnCopy.type = "button";
    btnCopy.className = "sc-mini-btn ghost";
    btnCopy.textContent = "Копировать JSON";
    btnCopy.addEventListener("click", () => {
      navigator.clipboard?.writeText(ta.value).catch(() => {});
      btnCopy.textContent = "Скопировано";
      setTimeout(() => {
        btnCopy.textContent = "Копировать JSON";
      }, 1500);
    });

    const btnImport = document.createElement("button");
    btnImport.type = "button";
    btnImport.className = "sc-mini-btn";
    btnImport.textContent = "Применить JSON";
    btnImport.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(ta.value);
        if (parsed && typeof parsed === "object") {
          cfg = { ...DEFAULTS, ...parsed };
          saveCfg();
          applyAll();
          renderDrawerIfOpen();
        }
      } catch {
      }
    });

    const btnReset = document.createElement("button");
    btnReset.type = "button";
    btnReset.className = "sc-mini-btn danger";
    btnReset.textContent = "Сброс";
    btnReset.addEventListener("click", () => {
      cfg = { ...DEFAULTS };
      saveCfg();
      applyAll();
      renderDrawerIfOpen();
    });

    actRow.appendChild(btnCopy);
    actRow.appendChild(btnImport);
    actRow.appendChild(btnReset);
    secSys.appendChild(actRow);
    pSys.appendChild(secSys);
  }

  function renderWallpaperCards(grid) {
    grid.querySelectorAll("img").forEach((im) => {
      im.removeAttribute("src");
    });
    grid.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    const stockThumb = document.querySelector("video.art-hero")?.getAttribute("poster") || "";
    const list = [
      {
        id: "__stock__",
        title: "Стандарт Horisont",
        thumbUrl: stockThumb,
        badge: "STOCK",
        sub: "Встроенные обои"
      }
    ];

    for (const item of Array.isArray(catalog.items) ? catalog.items : []) {
      list.push({
        id: item.id,
        title: item.title,
        thumbUrl: item.thumbUrl || "",
        badge: item.badge || (item.kind === "image" ? "IMG" : "VIDEO"),
        sub: item.sub || "Локальные обои",
        removable: Boolean(item.removable)
      });
    }

    const filtered = q ? list.filter((x) => x.title.toLowerCase().includes(q)) : list;

    for (const item of filtered) {
      const card = document.createElement("button");
      card.type = "button";
      card.dataset.id = item.id;
      card.className = "sc-card" + (cfg.wallpaperId === item.id ? " active" : "");

      if (item.thumbUrl) {
        const img = document.createElement("img");
        img.src = item.thumbUrl;
        img.loading = "lazy";
        img.decoding = "async";
        img.alt = item.title;
        card.appendChild(img);
      }

      const badge = document.createElement("span");
      badge.className = "sc-card-badge";
      badge.textContent = item.badge;
      card.appendChild(badge);

      const meta = document.createElement("div");
      meta.className = "sc-card-meta";
      const t = document.createElement("div");
      t.className = "sc-card-title";
      t.textContent = item.title;
      const s = document.createElement("div");
      s.className = "sc-card-sub";
      s.textContent = item.sub;
      meta.appendChild(t);
      meta.appendChild(s);
      card.appendChild(meta);

      if (item.removable) {
        const rm = document.createElement("span");
        rm.textContent = "×";
        rm.title = "Убрать из списка";
        rm.style.cssText =
          "position:absolute;top:5px;left:5px;width:18px;height:18px;border-radius:5px;background:rgba(0,0,0,0.75);color:#fff;font-size:13px;line-height:17px;text-align:center;z-index:3;";
        rm.addEventListener("click", async (e) => {
          e.stopPropagation();
          const res = await window.electron?.invoke("bpe:removeCustomItem", item.id);
          if (res && Array.isArray(res.items)) {
            catalog = res;
            if (cfg.wallpaperId === item.id) {
              cfg.wallpaperId = "__stock__";
              saveCfg();
              applyMedia();
            }
            renderDrawerIfOpen();
          }
        });
        card.appendChild(rm);
      }

      card.addEventListener("click", () => {
        cfg.enabled = true;
        cfg.wallpaperId = item.id;
        saveCfg();
        applyMedia();
        grid.querySelectorAll(".sc-card").forEach((c) => {
          c.classList.toggle("active", c.dataset.id === item.id);
        });
      });

      grid.appendChild(card);
    }
  }

  function mountUi() {
    const hub = document.querySelector(".hub");
    const ui = document.querySelector(".ui");
    if (!hub || !ui) {
      setTimeout(mountUi, 80);
      return;
    }

    loadCfg();

    if (!document.getElementById("sc-stage")) {
      const stage = document.createElement("div");
      stage.id = "sc-stage";
      stage.innerHTML =
        '<div id="sc-media-wrap">' +
        '<video id="sc-video" autoplay loop muted playsinline preload="metadata" disablepictureinpicture crossorigin="anonymous"></video>' +
        '<img id="sc-image" class="sc-hidden" alt="" crossorigin="anonymous">' +
        "</div>" +
        '<div id="sc-dim"></div>' +
        '<div id="sc-glow-layer"></div>' +
        '<div id="sc-vig-layer"></div>';
      hub.insertBefore(stage, ui);

      const vid = document.getElementById("sc-video");
      const img = document.getElementById("sc-image");
      const markVid = () => {
        vid.classList.add("ready");
        sampleActiveMedia();
      };
      vid.addEventListener("loadeddata", markVid);
      vid.addEventListener("canplay", markVid);
      vid.addEventListener("playing", markVid);
      img.addEventListener("load", () => {
        img.classList.add("ready");
        sampleActiveMedia();
        syncAdaptiveLoop();
      });
    }

    if (!document.getElementById("sc-particles")) {
      const canvas = document.createElement("canvas");
      canvas.id = "sc-particles";
      hub.insertBefore(canvas, ui);
    }

    if (!document.getElementById("sc-clock")) {
      const clock = document.createElement("div");
      clock.id = "sc-clock";
      clock.innerHTML = '<div class="sc-clock-time"></div><div class="sc-clock-date"></div>';
      ui.appendChild(clock);
    }

    if (!document.getElementById("sc-sys-chip")) {
      const chip = document.createElement("div");
      chip.id = "sc-sys-chip";
      ui.appendChild(chip);
    }

    if (!document.getElementById("sc-badge-chip")) {
      const badge = document.createElement("div");
      badge.id = "sc-badge-chip";
      badge.className = "sc-hidden";
      ui.appendChild(badge);
    }

    if (!document.getElementById("sc-backdrop")) {
      const backdrop = document.createElement("div");
      backdrop.id = "sc-backdrop";
      backdrop.className = "sc-hidden";
      backdrop.addEventListener("click", () => toggleDrawer(false));
      document.body.appendChild(backdrop);
    }

    if (!document.getElementById("sc-drawer")) {
      const drawer = document.createElement("aside");
      drawer.id = "sc-drawer";
      drawer.innerHTML =
        '<div class="sc-d-head">' +
        '<div><div class="sc-d-title">Shinri Studio</div><div class="sc-d-sub">Кастомизация, обои и твики</div></div>' +
        '<button type="button" class="sc-d-close" id="sc-d-close">×</button>' +
        "</div>" +
        '<div class="sc-tabs">' +
        '<button type="button" class="sc-tab active" data-tab="wallpapers">Обои</button>' +
        '<button type="button" class="sc-tab" data-tab="theme">Тема</button>' +
        '<button type="button" class="sc-tab" data-tab="hud">Экран</button>' +
        '<button type="button" class="sc-tab" data-tab="tweaks">Твики</button>' +
        '<button type="button" class="sc-tab" data-tab="system">Профиль</button>' +
        "</div>" +
        '<div class="sc-d-body">' +
        '<div class="sc-pane active" data-pane="wallpapers"></div>' +
        '<div class="sc-pane" data-pane="theme"></div>' +
        '<div class="sc-pane" data-pane="hud"></div>' +
        '<div class="sc-pane" data-pane="tweaks"></div>' +
        '<div class="sc-pane" data-pane="system"></div>' +
        "</div>";
      document.body.appendChild(drawer);

      drawer.querySelector("#sc-d-close").addEventListener("click", () => toggleDrawer(false));
      drawer.querySelectorAll(".sc-tab").forEach((tabBtn) => {
        tabBtn.addEventListener("click", () => {
          activeTab = tabBtn.dataset.tab;
          renderDrawer();
        });
      });
    }

    ensureTopbarButtons();

    const obs = new MutationObserver(() => {
      if (mutPending) {
        return;
      }
      mutPending = true;
      queueMicrotask(() => {
        mutPending = false;
        ensureTopbarButtons();
        syncPlayButtonText();
      });
    });
    obs.observe(document.getElementById("root"), { childList: true, subtree: true });

    hub.addEventListener("mousemove", (e) => {
      if (!cfg.parallax || !cfg.enabled || cfg.wallpaperId === "__stock__" || !windowVisible) {
        return;
      }
      const wrap = document.getElementById("sc-media-wrap");
      if (!wrap) {
        return;
      }
      const nx = (e.clientX / window.innerWidth - 0.5) * -2;
      const ny = (e.clientY / window.innerHeight - 0.5) * -2;
      const sc = (1 + (cfg.parallax * 2.2) / Math.min(window.innerWidth, window.innerHeight)).toFixed(4);
      wrap.style.transform = `translate3d(${(nx * cfg.parallax).toFixed(1)}px, ${(ny * cfg.parallax).toFixed(1)}px, 0) scale(${sc})`;
    });

    hub.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, a, input, .promo, .online-chip, #sc-drawer, .modal")) {
        return;
      }
      cfg.zenMode = !cfg.zenMode;
      saveCfg();
      applyLayoutAndStyleVars();
      renderDrawerIfOpen();
    });

    window.addEventListener("focus", () => {
      windowFocused = true;
      applyMedia();
      syncParticles();
    });

    window.addEventListener("blur", () => {
      windowFocused = false;
      applyMedia();
      syncParticles();
    });

    if (window.electron?.on) {
      window.electron.on("hubWindowVisible", (vis) => {
        windowVisible = Boolean(vis);
        applyMedia();
        syncParticles();
        syncBackgroundTimers();
      });
      window.electron.invoke("isHubWindowVisible").then((vis) => {
        windowVisible = Boolean(vis);
        applyMedia();
        syncParticles();
        syncBackgroundTimers();
      }).catch(() => {});
    }

    document.addEventListener("visibilitychange", () => {
      applyMedia();
      syncParticles();
    });

    syncBackgroundTimers();
    applyAll();
    if (window.electron?.invoke) {
      window.electron.invoke("bpe:getCatalog").then((res) => {
        if (res && Array.isArray(res.items)) {
          catalog = res;
          applyMedia();
          renderDrawerIfOpen();
        }
      }).catch(() => {});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountUi, { once: true });
  } else {
    mountUi();
  }
})();
