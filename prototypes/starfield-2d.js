(function () {
  'use strict';

  // Canvas2D sprite layer for C-only stars, HII, unresolved light and dust.
  // Keep all canvases cached: the per-frame path only issues drawImage calls.

  const LOOK = window.MemoryStarfieldLook;
  if (!LOOK) throw new Error('MemoryStarfieldLook must load before MemoryStarfieldCanvas');

  const TAU = Math.PI * 2;
  const clamp = LOOK.clamp;
  const rgba = (rgb, alpha) => 'rgba(' + Math.round(rgb[0]) + ',' + Math.round(rgb[1]) + ',' + Math.round(rgb[2]) + ',' + alpha + ')';
  const lighten = LOOK.lighten;

  const STAR_ROLES = {
    soft: { coreFraction: 0.23, haloAlpha: 1.0 },
    mid: { coreFraction: 0.185, haloAlpha: 1.0 },
    bright: { coreFraction: 0.145, haloAlpha: 1.0 },
    hero: { coreFraction: 0.16, haloAlpha: 1.12 },
    specimen: { coreFraction: 0.155, haloAlpha: 2.2 },
  };

  const starCache = new Map();
  const gasCache = new Map();
  const glowCache = new Map();
  let dustSpriteCanvas = null;

  // -------------------------------------------------------------------------
  // Sprite factories
  // -------------------------------------------------------------------------

  function buildStarSprite(spectralKey, roleName) {
    const spectral = LOOK.SPECTRAL[spectralKey] || LOOK.SPECTRAL.A;
    const rgb = spectral.rgb;
    const role = STAR_ROLES[roleName] || STAR_ROLES.mid;
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const radius = size / 2;

    let gradient = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    gradient.addColorStop(0, rgba(lighten(rgb, 0.24), 0.33 * role.haloAlpha));
    gradient.addColorStop(0.16, rgba(lighten(rgb, 0.10), 0.19 * role.haloAlpha));
    gradient.addColorStop(0.38, rgba(rgb, 0.07 * role.haloAlpha));
    gradient.addColorStop(0.68, rgba(rgb, 0.018 * role.haloAlpha));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const coreRadius = radius * role.coreFraction;
    gradient = ctx.createRadialGradient(radius, radius, 0, radius, radius, coreRadius);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.24, 'rgba(255,254,248,0.97)');
    gradient.addColorStop(0.52, rgba(lighten(rgb, 0.42), 0.68));
    gradient.addColorStop(0.82, rgba(lighten(rgb, 0.10), 0.20));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  function starSprite(spectralKey, roleName) {
    const spectral = LOOK.SPECTRAL[spectralKey] ? spectralKey : 'A';
    const role = STAR_ROLES[roleName] ? roleName : 'mid';
    const key = spectral + '|' + role;
    if (!starCache.has(key)) starCache.set(key, buildStarSprite(spectral, role));
    return starCache.get(key);
  }

  function buildGasSprite(rgb) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const blob = (cx, cy, radius, alpha) => {
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, rgba(lighten(rgb, 0.32), alpha));
      gradient.addColorStop(0.18, rgba(rgb, alpha * 0.78));
      gradient.addColorStop(0.48, rgba(rgb, alpha * 0.26));
      gradient.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = gradient;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    };
    blob(128, 128, 122, 0.6);
    blob(151, 112, 76, 0.34);
    blob(102, 151, 68, 0.25);
    return canvas;
  }

  function gasSprite(rgb) {
    const key = rgb.join(',');
    if (!gasCache.has(key)) gasCache.set(key, buildGasSprite(rgb));
    return gasCache.get(key);
  }

  function buildGlowSprite(rgb) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, rgba(rgb, 0.52));
    gradient.addColorStop(0.18, rgba(rgb, 0.3));
    gradient.addColorStop(0.45, rgba(rgb, 0.11));
    gradient.addColorStop(0.75, rgba(rgb, 0.022));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  function glowSprite(rgb) {
    const key = rgb.join(',');
    if (!glowCache.has(key)) glowCache.set(key, buildGlowSprite(rgb));
    return glowCache.get(key);
  }

  function buildDustSprite() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(5, 4, 4, 0.88)');
    gradient.addColorStop(0.35, 'rgba(7, 5, 4, 0.58)');
    gradient.addColorStop(0.7, 'rgba(8, 6, 5, 0.16)');
    gradient.addColorStop(1, 'rgba(8, 6, 5, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  function dustSprite() {
    if (!dustSpriteCanvas) dustSpriteCanvas = buildDustSprite();
    return dustSpriteCanvas;
  }

  // -------------------------------------------------------------------------
  // Draw primitives
  // -------------------------------------------------------------------------

  function drawStar(ctx, x, y, flux, spectralKey, options) {
    const opts = options || {};
    const visual = LOOK.starVisual(flux);
    const depth = Math.max(0.55, Math.min(1.28, Number(opts.depthFactor) || 1));
    const alpha = (0.25 + 0.75 * Math.pow(flux, 0.52)) * (opts.alpha == null ? 1 : opts.alpha) *
      clamp(0.86 + 0.14 * depth, 0.82, 1.12);
    if (alpha < 0.01) return;
    const size = opts.size == null ? 1 : opts.size;
    const diameter = visual.diameter * size * (0.94 + 0.08 * depth);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(
      starSprite(spectralKey, LOOK.roleForFlux(flux)),
      x - diameter / 2,
      y - diameter / 2,
      diameter,
      diameter,
    );
    if (opts.showSpikes) {
      const length = clamp((visual.haloPx * 1.85 + 6) * size, 6, 84);
      ctx.globalAlpha = 1;
      drawSpikes(ctx, x, y, length, 0.58 * alpha, (LOOK.SPECTRAL[spectralKey] || LOOK.SPECTRAL.A).rgb);
    }
    ctx.globalAlpha = 1;
  }

  // One instrument signature: four HST-style arms, screen aligned.
  function drawSpikes(ctx, x, y, length, alpha, color) {
    if (!(length > 1) || !(alpha > 0.005)) return;
    const rgb = Array.isArray(color) ? color : LOOK.SPECTRAL[color] ? LOOK.SPECTRAL[color].rgb : [255, 255, 255];
    const halo = LOOK.mixRgb(rgb, [255, 255, 255], 0.45);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const axis = (dx, dy) => {
      const gradient = ctx.createLinearGradient(x - dx * length, y - dy * length, x + dx * length, y + dy * length);
      gradient.addColorStop(0, rgba(halo, 0));
      gradient.addColorStop(0.38, rgba(halo, alpha * 0.2));
      gradient.addColorStop(0.49, rgba(halo, alpha * 0.85));
      gradient.addColorStop(0.51, rgba(halo, alpha * 0.85));
      gradient.addColorStop(0.62, rgba(halo, alpha * 0.2));
      gradient.addColorStop(1, rgba(halo, 0));
      ctx.strokeStyle = gradient;
      ctx.lineWidth = Math.max(0.7, length * 0.035);
      ctx.beginPath();
      ctx.moveTo(x - dx * length, y - dy * length);
      ctx.lineTo(x + dx * length, y + dy * length);
      ctx.stroke();
    };
    axis(1, 0);
    axis(0, 1);
    ctx.restore();
  }

  function drawGlow(ctx, x, y, radius, rgb, alpha) {
    if (!(radius > 0.5) || !(alpha > 0.002)) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(glowSprite(rgb), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }

  function drawGas(ctx, x, y, radius, rgb, alpha) {
    if (!(radius > 0.5) || !(alpha > 0.002)) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(gasSprite(rgb), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }

  function drawDust(ctx, x, y, radius, alpha) {
    if (!(radius > 0.5) || !(alpha > 0.002)) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(dustSprite(), x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // C-only background: screen-fixed deep field with a dynamic twinkle layer.
  // -------------------------------------------------------------------------

  const BACKGROUND = {
    staticCount: 2400,
    twinkleCount: 260,
    spikeCount: 4,
    bandAngle: -0.56,
    bandChance: 0.44,
    // The approved C frame draws the background at 0.86 size / 0.82 alpha.
    starSize: 0.6 * 0.86,
    starAlpha: 0.5 * 0.82,
  };

  function backgroundPosition(random, width, height) {
    if (random() < BACKGROUND.bandChance) {
      const bandDirection = { x: Math.cos(BACKGROUND.bandAngle), y: Math.sin(BACKGROUND.bandAngle) };
      const bandNormal = { x: -Math.sin(BACKGROUND.bandAngle), y: Math.cos(BACKGROUND.bandAngle) };
      const along = (random() - 0.5) * width * 1.25;
      const across = LOOK.gauss(random) * height * 0.13;
      return {
        x: width * 0.51 + bandDirection.x * along + bandNormal.x * across,
        y: height * 0.48 + bandDirection.y * along + bandNormal.y * across,
      };
    }
    return {
      x: random() * width * 1.08 - width * 0.04,
      y: random() * height * 1.08 - height * 0.04,
    };
  }

  function buildStaticStars(width, height) {
    const random = LOOK.makeRandom('starfield-background-static-v2');
    const stars = [];
    for (let index = 0; index < BACKGROUND.staticCount; index += 1) {
      const position = backgroundPosition(random, width, height);
      const look = LOOK.buildStarLook('bg:static:' + index, 'disk', { allowTwinkle: false });
      stars.push({
        x: position.x,
        y: position.y,
        spectral: look.spectral,
        flux: look.flux,
        spike: false,
      });
    }
    const brightest = stars.slice().sort((a, b) => b.flux - a.flux).slice(0, BACKGROUND.spikeCount);
    for (const star of brightest) star.spike = true;
    return stars;
  }

  function buildTwinkleStars(width, height) {
    const random = LOOK.makeRandom('starfield-background-twinkle-v2');
    const stars = [];
    for (let index = 0; index < BACKGROUND.twinkleCount; index += 1) {
      const position = backgroundPosition(random, width, height);
      const look = LOOK.buildStarLook('bg:twinkle:' + index, 'disk', { allowTwinkle: false });
      const ampRandom = LOOK.makeRandom('bg:twinkle:' + index + '|animation');
      stars.push({
        x: position.x,
        y: position.y,
        spectral: look.spectral,
        flux: look.flux,
        amplitude: 0.065 + ampRandom() * 0.11,
        phase: ampRandom() * TAU,
        speed: 0.0008 + ampRandom() * 0.0017,
      });
    }
    return stars;
  }

  function paintBackgroundBase(ctx, width, height, strength) {
    const base = ctx.createRadialGradient(
      width * 0.47,
      height * 0.46,
      0,
      width * 0.47,
      height * 0.46,
      Math.max(width, height) * 0.78,
    );
    base.addColorStop(0, '#08101d');
    base.addColorStop(0.43, '#040812');
    base.addColorStop(1, '#010206');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width * 0.51, height * 0.48);
    ctx.rotate(BACKGROUND.bandAngle);
    const band = ctx.createLinearGradient(0, -height * 0.34, 0, height * 0.34);
    band.addColorStop(0, 'rgba(12, 22, 50, 0)');
    band.addColorStop(0.32, 'rgba(25, 43, 84, ' + (0.05 * strength) + ')');
    band.addColorStop(0.5, 'rgba(37, 56, 103, ' + (0.095 * strength) + ')');
    band.addColorStop(0.67, 'rgba(24, 40, 80, ' + (0.045 * strength) + ')');
    band.addColorStop(1, 'rgba(10, 18, 43, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(-width * 1.2, -height * 0.34, width * 2.4, height * 0.68);
    ctx.restore();

    for (let index = 0; index < 11; index += 1) {
      const random = LOOK.makeRandom('starfield-background-dust-v2|' + index);
      const x = width * (0.13 + 0.76 * random());
      const y = height * (0.10 + 0.80 * random());
      const radius = 160 + 300 * random();
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(68, 92, 164, ' + (0.022 * strength) + ')');
      gradient.addColorStop(0.55, 'rgba(52, 70, 132, ' + (0.012 * strength) + ')');
      gradient.addColorStop(1, 'rgba(20, 30, 66, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  function buildCBackground(options) {
    const opts = options || {};
    const width = Math.max(1, Number(opts.width) || 800);
    const height = Math.max(1, Number(opts.height) || 600);
    const dpr = Math.max(1, Number(opts.dpr) || 1);
    const strength = clamp(Number(opts.strength) || 1, 0.2, 1.8);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const layer = canvas.getContext('2d');
    layer.setTransform(dpr, 0, 0, dpr, 0, 0);

    paintBackgroundBase(layer, width, height, strength);
    const stars = buildStaticStars(width, height);
    const twinkleStars = buildTwinkleStars(width, height);

    layer.save();
    layer.globalCompositeOperation = 'lighter';
    for (const star of stars) {
      drawStar(layer, star.x, star.y, star.flux, star.spectral, {
        size: BACKGROUND.starSize,
        alpha: BACKGROUND.starAlpha * strength,
        showSpikes: star.spike && star.flux > 0.9,
      });
    }
    layer.restore();

    return {
      width,
      height,
      dpr,
      strength,
      canvas,
      stars,
      twinkleStars,
      counts: {
        static: stars.length,
        twinkle: twinkleStars.length,
        spikes: stars.filter((star) => star.spike).length,
      },
    };
  }

  function drawCBackgroundTwinkle(ctx, background, now, reducedMotion) {
    if (!ctx || !background) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const star of background.twinkleStars) {
      const phase = reducedMotion ? star.phase : star.phase + now * star.speed;
      const wave = 0.5 + 0.5 * Math.sin(phase);
      const twinkle = 1 - star.amplitude + star.amplitude * wave;
      drawStar(ctx, star.x, star.y, star.flux, star.spectral, {
        size: BACKGROUND.starSize,
        alpha: BACKGROUND.starAlpha * background.strength * twinkle,
      });
    }
    ctx.restore();
  }

  window.MemoryStarfieldCanvas = {
    STAR_ROLES,
    BACKGROUND,
    starSprite,
    gasSprite,
    glowSprite,
    dustSprite,
    drawStar,
    drawSpikes,
    drawGlow,
    drawGas,
    drawDust,
    buildCBackground,
    drawCBackgroundTwinkle,
  };
})();
