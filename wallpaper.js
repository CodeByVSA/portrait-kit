/*
 * Living ASCII Portrait
 * Characters drift in from scattered dust, settle into a portrait's
 * brightness map, then keep flickering so the image feels alive.
 * Move the mouse to push characters around.
 */
(() => {
  const canvas = document.getElementById("wallpaper");
  const ctx = canvas.getContext("2d");

  // Dark -> bright. Each cell picks a glyph from this ramp by brightness.
  const RAMP = " .'`:;-~=+*xX#%@";
  const FONT_FAMILY = 'ui-monospace, Menlo, Consolas, "Courier New", monospace';

  const SETTLE_EASE = 0.085;   // how fast glyphs close in on their home cell
  const FLICKER_MS = 140;      // min time between glyph swaps for a settled cell
  const DUST_COUNT = 140;      // ambient falling specks
  const POINTER_RADIUS = 120;  // px
  const POINTER_PUSH = 0.6;

  const pointer = { x: -9999, y: -9999 };
  let particles = [];
  let dust = [];
  let layout = null;
  let startTime = performance.now();
  let lastFrame = startTime;

  window.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  });
  window.addEventListener("pointerleave", () => {
    pointer.x = pointer.y = -9999;
  });

  // Fallback portrait so the page still animates if portrait-data.js is missing.
  function fallbackPortrait() {
    const cols = 90;
    const rows = 60;
    const levels = new Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const dx = (c - cols / 2) / (cols / 2);
        const dy = (r - rows / 2) / (rows / 2);
        const d = Math.sqrt(dx * dx + dy * dy);
        levels[r * cols + c] = Math.max(0, Math.round(255 * (1 - d) * (1 - d)));
      }
    }
    return { cols, rows, levels };
  }

  function computeLayout(portrait) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fit the portrait into ~80% width and ~75% height.
    // Monospace glyphs are roughly twice as tall as wide, so cellH = 2 * cellW.
    const cellW = Math.min((W * 0.8) / portrait.cols, (H * 0.75) / (portrait.rows * 2));
    const cellH = cellW * 2;
    const originX = (W - portrait.cols * cellW) / 2;
    const originY = (H - portrait.rows * cellH) / 2;

    return {
      W,
      H,
      cols: portrait.cols,
      rows: portrait.rows,
      levels: portrait.levels,
      colors: portrait.colors || null,
      cellW,
      cellH,
      fontPx: Math.max(6, cellH * 1.1),
      originX,
      originY,
    };
  }

  function glyphFor(brightness, jitter = 0) {
    const max = RAMP.length - 1;
    const idx = Math.min(max, Math.max(0, Math.round(brightness * max + jitter)));
    return RAMP[idx];
  }

  function buildScene() {
    const portrait = window.PORTRAIT || fallbackPortrait();
    layout = computeLayout(portrait);
    particles = [];

    for (let r = 0; r < layout.rows; r++) {
      for (let c = 0; c < layout.cols; c++) {
        const level = layout.levels[r * layout.cols + c] || 0;
        const b = level / 255;
        if (b < 0.03) continue; // leave the background black

        const hx = layout.originX + c * layout.cellW + layout.cellW / 2;
        const hy = layout.originY + r * layout.cellH + layout.cellH / 2;

        // Per-cell color from the photo; fall back to gray when not provided.
        const i3 = (r * layout.cols + c) * 3;
        const rgb = layout.colors
          ? [layout.colors[i3], layout.colors[i3 + 1], layout.colors[i3 + 2]]
          : [level, level, level];

        // Start somewhere random across the screen. Brighter cells arrive first.
        particles.push({
          hx,
          hy,
          x: Math.random() * layout.W,
          y: Math.random() * layout.H,
          ox: 0, // pointer displacement
          oy: 0,
          b,
          rgb,
          delay: Math.random() * 1.6 + (1 - b) * 0.9, // seconds before settling starts
          phase: Math.random() * Math.PI * 2,
          glyph: glyphFor(b, (Math.random() - 0.5) * 2),
          lastFlicker: 0,
        });
      }
    }

    dust = Array.from({ length: DUST_COUNT }, () => ({
      x: Math.random() * layout.W,
      y: Math.random() * layout.H,
      v: 20 + Math.random() * 60, // px per second
      s: Math.random() < 0.5 ? "." : "'",
      a: 0.2 + Math.random() * 0.5,
    }));

    startTime = performance.now();
  }

  function update(t, dt) {
    const settleK = 1 - Math.pow(1 - SETTLE_EASE, dt * 60);

    for (const p of particles) {
      if (t >= p.delay) {
        // Ease toward home (plus any pointer displacement, which decays).
        p.x += (p.hx + p.ox - p.x) * settleK;
        p.y += (p.hy + p.oy - p.y) * settleK;
      }

      // Pointer push: displace glyphs near the cursor.
      const dx = p.hx + p.ox - pointer.x;
      const dy = p.hy + p.oy - pointer.y;
      const dist = Math.hypot(dx, dy);
      if (dist < POINTER_RADIUS && dist > 0.001) {
        const force = (1 - dist / POINTER_RADIUS) * POINTER_PUSH * 40;
        p.ox += (dx / dist) * force * dt;
        p.oy += (dy / dist) * force * dt;
      }
      p.ox *= Math.pow(0.92, dt * 60);
      p.oy *= Math.pow(0.92, dt * 60);

      // "Living" flicker: once settled, swap glyphs now and then.
      if (t >= p.delay + 1.2 && t * 1000 - p.lastFlicker > FLICKER_MS) {
        if (Math.random() < 0.18) {
          const jitter = (Math.random() - 0.5) * 3;
          p.glyph = glyphFor(p.b, jitter);
          p.lastFlicker = t * 1000;
        }
      }
    }

    for (const d of dust) {
      d.y += d.v * dt;
      if (d.y > layout.H + 10) {
        d.y = -10;
        d.x = Math.random() * layout.W;
      }
    }
  }

  function draw(t) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, layout.W, layout.H);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = `${layout.fontPx}px ${FONT_FAMILY}`;

    // Ambient dust.
    for (const d of dust) {
      const v = Math.round(255 * d.a * 0.5);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillText(d.s, d.x, d.y);
    }

    // Portrait glyphs.
    for (const p of particles) {
      const settled = t >= p.delay;
      const shimmer = 0.88 + 0.12 * Math.sin(t * 2.4 + p.phase);
      const alpha = Math.min(1, settled ? p.b * shimmer : p.b * 0.6);
      const [r, g, b] = p.rgb;
      ctx.fillStyle = `rgb(${Math.round(r * alpha)},${Math.round(g * alpha)},${Math.round(b * alpha)})`;
      ctx.fillText(p.glyph, p.x, p.y);
    }
  }

  function frame(now) {
    const t = (now - startTime) / 1000;
    const dt = Math.min(0.05, (now - lastFrame) / 1000); // clamp large gaps
    lastFrame = now;

    update(t, dt);
    draw(t);
    requestAnimationFrame(frame);
  }

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(buildScene, 150);
  });

  buildScene();
  requestAnimationFrame((now) => {
    lastFrame = now;
    frame(now);
  });
})();
