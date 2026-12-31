(function () {
  'use strict';

  // Pure visual model shared by the WebGL star pass and the Canvas2D sprite
  // layers. No DOM, no WebGL, no Math.random(); every value derives from a
  // stable key so a reload, resize or theme change cannot reshuffle the sky.

  const TAU = Math.PI * 2;
  const LOD_THRESHOLDS = [64, 140, 280, 560];
  const LOD_FRACTIONS = [0.01, 0.02, 0.045, 0.16, 1.0];
  const FIELD_STAR_SIZE_BY_TIER = [0.7, 0.78, 0.86, 0.94, 1.0];
  const FIELD_STAR_ALPHA_BY_TIER = [0.7, 0.8, 0.9, 0.95, 1.0];
  const HII_ALPHA_BY_TIER = [0.46, 0.58, 0.72, 0.88, 1.0];
  const GLOW_ALPHA_BY_TIER = [1, 1, 0.95, 0.8, 0.62];
  const GLOW_RADIUS_CAP_BY_TIER = [155, 155, 140, 120, 100];
  const SPIKE_QUOTA = 0.0015;

  const SPECTRAL = {
    O: { rgb: [150, 180, 255] },
    B: { rgb: [176, 205, 255] },
    A: { rgb: [220, 232, 255] },
    F: { rgb: [255, 243, 220] },
    G: { rgb: [255, 228, 176] },
    K: { rgb: [255, 192, 130] },
    M: { rgb: [255, 149, 102] },
  };
  const SPECTRAL_KEYS = Object.keys(SPECTRAL);

  const ENV_WEIGHTS = {
    arm: [['O', 0.03], ['B', 0.14], ['A', 0.23], ['F', 0.18], ['G', 0.17], ['K', 0.14], ['M', 0.11]],
    young: [['O', 0.04], ['B', 0.18], ['A', 0.24], ['F', 0.16], ['G', 0.14], ['K', 0.12], ['M', 0.12]],
    bulge: [['A', 0.04], ['F', 0.07], ['G', 0.17], ['K', 0.30], ['M', 0.42]],
    disk: [['B', 0.03], ['A', 0.10], ['F', 0.13], ['G', 0.22], ['K', 0.26], ['M', 0.26]],
    halo: [['A', 0.02], ['F', 0.04], ['G', 0.10], ['K', 0.25], ['M', 0.59]],
    elliptical: [['A', 0.01], ['F', 0.05], ['G', 0.20], ['K', 0.32], ['M', 0.42]],
    ellipticalHalo: [['F', 0.03], ['G', 0.11], ['K', 0.25], ['M', 0.61]],
  };

  const HII_COLORS = [
    [232, 118, 138],
    [222, 126, 158],
    [132, 170, 230],
    [160, 185, 225],
    [208, 156, 182],
  ];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function hashString(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function makeRandom(key) {
    let state = hashString(key) || 1;
    return function random() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(random) {
    const u = Math.max(1e-9, random());
    const v = Math.max(1e-9, random());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  function mixRgb(a, b, amount) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * amount),
      Math.round(a[1] + (b[1] - a[1]) * amount),
      Math.round(a[2] + (b[2] - a[2]) * amount),
    ];
  }

  function lighten(rgb, amount) {
    return mixRgb(rgb, [255, 255, 255], amount);
  }

  // Heavy-tailed visual flux: many faint stars, a handful of bright ones.
  // This is the distribution used by the approved v2 star sheet.
  function fluxFromUnit(u) {
    if (u < 0.72) return 0.055 + 0.25 * Math.pow(u / 0.72, 1.35);
    if (u < 0.92) return 0.305 + 0.315 * Math.pow((u - 0.72) / 0.2, 1.25);
    if (u < 0.985) return 0.62 + 0.25 * Math.pow((u - 0.92) / 0.065, 1.15);
    if (u < 0.9985) return 0.87 + 0.085 * ((u - 0.985) / 0.0135);
    return 0.955 + 0.045 * ((u - 0.9985) / 0.0015);
  }

  function chooseSpectral(random, env) {
    const weights = ENV_WEIGHTS[env] || ENV_WEIGHTS.disk;
    const roll = random();
    let running = 0;
    for (let i = 0; i < weights.length; i += 1) {
      running += weights[i][1];
      if (roll <= running) return weights[i][0];
    }
    return weights[weights.length - 1][0];
  }

  function starVisual(flux) {
    const safeFlux = clamp(Number(flux) || 0, 0, 1);
    const corePx = 0.65 + 1.55 * Math.pow(safeFlux, 0.55);
    const haloPx = corePx * (2.0 + 3.2 * safeFlux);
    return {
      corePx,
      haloPx,
      diameter: clamp(2 * (corePx + haloPx) * 1.08, 2.4, 42),
    };
  }

  function roleForFlux(flux) {
    if (flux < 0.22) return 'soft';
    if (flux < 0.58) return 'mid';
    return 'bright';
  }

  // A StarLook has independent streams per visual field. Adding a new field
  // must not change the spectral/flux identity of existing stars.
  function buildStarLook(seedKey, env, options) {
    const opts = options || {};
    const key = String(seedKey);
    const spectralRandom = makeRandom(key + '|spectral');
    const fluxRandom = makeRandom(key + '|flux');
    const twinkleRandom = makeRandom(key + '|twinkle');
    const spectral = chooseSpectral(spectralRandom, env);
    const flux = fluxFromUnit(fluxRandom());
    const twinkleRoll = twinkleRandom();
    const allowTwinkle = opts.allowTwinkle !== false;
    const twinkleAmp = allowTwinkle && flux < 0.62 && twinkleRoll < 0.32
      ? 0.055 + twinkleRandom() * 0.105
      : 0;
    const visual = starVisual(flux);
    return {
      key,
      spectral,
      flux,
      rgb: SPECTRAL[spectral].rgb,
      role: roleForFlux(flux),
      corePx: visual.corePx,
      haloPx: visual.haloPx,
      diameter: visual.diameter,
      twinkleAmp,
      twinklePhase: twinkleRandom() * TAU,
      twinkleSpeed: 0.0009 + twinkleRandom() * 0.0016,
    };
  }

  // Label nodes take their luminance score from data weight while their spectral
  // class comes from a stable per-star seed. No project colour enters the light.
  function buildNodeLook(groupId, starId, brightnessScore) {
    const spectralRandom = makeRandom('node|' + groupId + '|' + starId + '|spectral');
    const spectral = chooseSpectral(spectralRandom, 'disk');
    const score = clamp(Number(brightnessScore) || 0, 0, 1);
    const flux = clamp(0.65 + 0.35 * Math.pow(score, 1.1), 0, 1);
    const visual = starVisual(flux);
    return {
      spectral,
      flux,
      rgb: SPECTRAL[spectral].rgb,
      corePx: visual.corePx,
      haloPx: visual.haloPx,
      diameter: visual.diameter,
      spikes: flux > 0.72,
    };
  }

  function nodeVisualRadius(basePx, zoom) {
    const safeBase = Math.max(0, Number(basePx) || 0);
    const safeZoom = Math.max(0.01, Number(zoom) || 1);
    return clamp(safeBase * Math.pow(safeZoom, 0.18), 8, 24);
  }

  function nodeHitRadius(visualRadius) {
    return clamp((Number(visualRadius) || 0) + 6, 16, 30);
  }

  // C keyword-node luminance channel, kept independent from the size channel.
  // A weight-quantile score of 0 keeps the star readable at 45% light; 1 is full.
  function nodeBrightnessFactor(brightnessScore) {
    const score = clamp(Number(brightnessScore) || 0, 0, 1);
    return 0.45 + 0.55 * score;
  }

  function tierForRadius(radius) {
    let tier = 0;
    const value = Number(radius) || 0;
    for (let i = 0; i < LOD_THRESHOLDS.length; i += 1) {
      if (value >= LOD_THRESHOLDS[i]) tier = i + 1;
    }
    return tier;
  }

  function resolvedCount(count, tier) {
    const safeTier = clamp(Math.round(Number(tier) || 0), 0, LOD_FRACTIONS.length - 1);
    return Math.max(1, Math.round(Math.max(0, Number(count) || 0) * LOD_FRACTIONS[safeTier]));
  }

  function fullCatalogCount(galaxy) {
    const starCount = Math.max(0, Number(galaxy && galaxy.starCount) || 0);
    return clamp(3200 + 200 * starCount, 3400, 13000);
  }

  // ---------------------------------------------------------------------------
  // Galaxy style: one visual recipe per project, not one uniform disc.
  // A caller may optionally supply style hints for a project; otherwise all
  // fields are derived independently from the project's stable seed.
  // ---------------------------------------------------------------------------

  function pickWeighted(random, weights) {
    let total = 0;
    for (const weight of weights) total += weight;
    let roll = random() * total;
    for (let i = 0; i < weights.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) return i;
    }
    return weights.length - 1;
  }

  function pickFraction(random, fractions) {
    const keys = Object.keys(fractions);
    const total = keys.reduce((sum, key) => sum + fractions[key], 0) || 1;
    let roll = random() * total;
    for (const key of keys) {
      roll -= fractions[key];
      if (roll <= 0) return key;
    }
    return keys[keys.length - 1];
  }

  function normalizeFractions(fractions) {
    let total = 0;
    for (const key of Object.keys(fractions)) total += Number(fractions[key]) || 0;
    const normalized = {};
    for (const key of Object.keys(fractions)) {
      normalized[key] = (Number(fractions[key]) || 0) / (total || 1);
    }
    return normalized;
  }

  function buildGalaxyStyle(galaxy, hint) {
    const hints = hint || {};
    const groupId = String(galaxy && galaxy.groupId != null ? galaxy.groupId : 'unknown');
    const seed = 'starfield-style-v2|' + groupId;
    const has = (field) => Object.prototype.hasOwnProperty.call(hints, field) && hints[field] !== undefined;
    const randomFor = (field) => makeRandom(seed + '|' + field);
    const valueFor = (field, build) => (has(field) ? hints[field] : build(randomFor(field)));

    const requestedKind = String(hints.kind || '');
    let kind = requestedKind === 'barred' ? 'spiral' : requestedKind;
    if (kind !== 'spiral' && kind !== 'elliptical' && kind !== 'irregular') {
      const roll = randomFor('kind')();
      kind = roll < 0.56 ? 'spiral' : roll < 0.78 ? 'elliptical' : 'irregular';
    }

    const style = {
      groupId,
      kind,
      inclination: valueFor('inclination', (random) => (
        kind === 'spiral' ? 0.35 + random() * 0.8
          : kind === 'elliptical' ? 0.3 + random() * 0.75
            : 0.25 + random() * 0.9
      )),
      roll: valueFor('roll', (random) => random() * TAU),
      spin: valueFor('spin', (random) => random() * TAU),
      starGain: valueFor('starGain', (random) => (
        kind === 'spiral' ? 0.84 + random() * 0.18
          : kind === 'elliptical' ? 0.78 + random() * 0.18
            : 0.8 + random() * 0.2
      )),
      glowLevel: valueFor('glowLevel', (random) => (
        kind === 'spiral' ? 0.92 + random() * 0.2
          : kind === 'elliptical' ? 1.02 + random() * 0.16
            : 0.86 + random() * 0.24
      )),
      glowGain: valueFor('glowGain', (random) => (
        kind === 'spiral' ? 9.0 + random() * 1.2
          : kind === 'elliptical' ? 9.0 + random() * 1.0
            : 8.8 + random() * 0.9
      )),
      hiiLevel: 0,
      dustLevel: 0,
    };
    if (requestedKind === 'barred') style.bar = true;

    if (kind === 'spiral') {
      style.arms = valueFor('arms', (random) => 2 + Math.floor(random() * 3));
      style.twist = valueFor('twist', (random) => 1.25 + random() * 1.5);
      style.armSpread = valueFor('armSpread', (random) => 0.065 + random() * 0.1);
      style.armWarpAmp = valueFor('armWarpAmp', (random) => 0.012 + random() * 0.045);
      style.armWarpPhase = valueFor('armWarpPhase', (random) => random() * TAU);
      style.bar = valueFor('bar', (random) => random() < 0.18);
      style.barAngle = valueFor('barAngle', (random) => random() * TAU);
      style.barLength = valueFor('barLength', (random) => 0.42 + random() * 0.28);
      style.bulgeFraction = valueFor('bulgeFraction', (random) => 0.11 + random() * 0.15);
      style.haloFraction = valueFor('haloFraction', (random) => 0.025 + random() * 0.06);
      style.diskFraction = valueFor('diskFraction', (random) => 0.18 + random() * 0.16);
      style.barFraction = valueFor('barFraction', (random) => (style.bar ? 0.04 + random() * 0.05 : 0));
      style.armFraction = valueFor('armFraction', () => Math.max(
        0.24,
        1 - style.bulgeFraction - style.haloFraction - style.diskFraction - style.barFraction,
      ));
      style.fractions = has('fractions')
        ? hints.fractions
        : normalizeFractions({
          bulge: style.bulgeFraction,
          halo: style.haloFraction,
          disk: style.diskFraction,
          bar: style.barFraction,
          arm: style.armFraction,
        });
      style.bulgeRadius = valueFor('bulgeRadius', (random) => 0.18 + random() * 0.13);
      style.bulgeFlatten = valueFor('bulgeFlatten', (random) => 0.6 + random() * 0.3);
      style.diskRadius = valueFor('diskRadius', (random) => 0.92 + random() * 0.12);
      style.diskThickness = valueFor('diskThickness', (random) => 0.025 + random() * 0.025);
      style.haloRadius = valueFor('haloRadius', (random) => 1.04 + random() * 0.22);
      style.haloFlatten = valueFor('haloFlatten', (random) => 0.65 + random() * 0.22);
      style.armStart = valueFor('armStart', (random) => 0.1 + random() * 0.08);
      style.armEnd = valueFor('armEnd', (random) => 0.99 + random() * 0.04);
      style.laneDust = valueFor('laneDust', () => style.inclination > 1.04);
      style.hiiLevel = valueFor('hiiLevel', (random) => 0.36 + random() * 0.42);
      style.dustLevel = valueFor('dustLevel', (random) => 0.22 + random() * 0.38);
      style.armWeights = has('armWeights')
        ? hints.armWeights
        : (function buildArmWeights() {
          const random = randomFor('armWeights');
          const strengths = [];
          for (let i = 0; i < style.arms; i += 1) strengths.push(0.4 + random() * 0.85);
          const dominant = Math.floor(random() * style.arms);
          strengths[dominant] *= 1.35;
          const total = strengths.reduce((sum, value) => sum + value, 0);
          return strengths.map((value) => value / total);
        })();
    } else if (kind === 'elliptical') {
      style.ellipticity = valueFor('ellipticity', (random) => 0.55 + random() * 0.3);
      style.zFlatten = valueFor('zFlatten', (random) => 0.55 + random() * 0.28);
      style.bulgeFraction = valueFor('bulgeFraction', (random) => 0.82 + random() * 0.12);
      style.haloFraction = valueFor('haloFraction', () => 1 - style.bulgeFraction);
      style.fractions = has('fractions')
        ? hints.fractions
        : normalizeFractions({ spheroid: style.bulgeFraction, halo: style.haloFraction });
      style.bodyRadius = valueFor('bodyRadius', (random) => 0.62 + random() * 0.32);
      style.radialExponent = valueFor('radialExponent', (random) => 1.3 + random() * 0.65);
      style.haloRadius = valueFor('haloRadius', (random) => 1.05 + random() * 0.25);
      style.haloFlatten = valueFor('haloFlatten', (random) => 0.6 + random() * 0.28);
      style.arms = 0;
      style.hiiLevel = 0;
      style.dustLevel = 0;
    } else {
      style.clumpCount = valueFor('clumpCount', (random) => 4 + Math.floor(random() * 3));
      style.clumps = has('clumps')
        ? hints.clumps
        : (function buildClumps() {
          const random = randomFor('clumps');
          const clumps = [];
          for (let index = 0; index < style.clumpCount; index += 1) {
            const angle = random() * TAU;
            const radius = 0.16 + random() * 0.52;
            clumps.push({
              x: Math.cos(angle) * radius,
              y: Math.sin(angle) * radius,
              z: gauss(random) * 0.11,
              size: 0.085 + random() * 0.15,
              weight: 0.35 + random() * 0.85,
              young: random(),
            });
          }
          return clumps;
        })();
      style.haloFraction = valueFor('haloFraction', (random) => 0.1 + random() * 0.09);
      style.diffuseFraction = valueFor('diffuseFraction', (random) => 0.18 + random() * 0.1);
      style.clumpFraction = valueFor('clumpFraction', () => Math.max(
        0.3,
        1 - style.haloFraction - style.diffuseFraction,
      ));
      style.fractions = has('fractions')
        ? hints.fractions
        : normalizeFractions({
          clump: style.clumpFraction,
          diffuse: style.diffuseFraction,
          halo: style.haloFraction,
        });
      style.haloRadius = valueFor('haloRadius', (random) => 0.95 + random() * 0.2);
      style.haloFlatten = valueFor('haloFlatten', (random) => 0.6 + random() * 0.3);
      style.hiiLevel = valueFor('hiiLevel', (random) => 0.58 + random() * 0.4);
      style.dustLevel = valueFor('dustLevel', (random) => 0.1 + random() * 0.28);
      style.arms = 0;
    }

    return style;
  }

  // ---------------------------------------------------------------------------
  // Morphology samplers (local galaxy units, galaxy radius = 1).
  // ---------------------------------------------------------------------------

  function randomDirection(random) {
    const z = random() * 2 - 1;
    const phi = random() * TAU;
    const ring = Math.sqrt(Math.max(0, 1 - z * z));
    return [ring * Math.cos(phi), ring * Math.sin(phi), z];
  }

  function sampleSpheroid(random, maxRadius, exponent, flatten) {
    const radius = Math.pow(random(), exponent) * maxRadius;
    const direction = randomDirection(random);
    return {
      x: direction[0] * radius,
      y: direction[1] * radius,
      z: direction[2] * radius * flatten,
    };
  }

  function sampleHaloPoint(style, random) {
    const radius = 0.4 + Math.pow(random(), 0.72) * (style.haloRadius - 0.4);
    const direction = randomDirection(random);
    return {
      x: direction[0] * radius,
      y: direction[1] * radius,
      z: direction[2] * radius * style.haloFlatten,
    };
  }

  function sampleDiskPoint(style, random) {
    const radius = Math.pow(random(), 0.6) * style.diskRadius;
    const theta = random() * TAU;
    return {
      x: Math.cos(theta) * radius,
      y: Math.sin(theta) * radius,
      z: gauss(random) * style.diskThickness * (0.75 + 0.45 * random()),
    };
  }

  function sampleArmPoint(style, random, spreadScale) {
    const spread = spreadScale == null ? 1 : spreadScale;
    const arm = pickWeighted(random, style.armWeights);
    const t = 0.05 + 0.95 * Math.pow(random(), 0.92);
    const radius = style.armStart + (style.armEnd - style.armStart) * t;
    const width = style.armSpread * (0.58 + 0.8 * t) * spread;
    const puff = random() < 0.16 ? 1.65 : 1;
    const wave = Math.sin(t * 5 + style.armWarpPhase) * style.armWarpAmp;
    const theta = arm * (TAU / style.arms) + t * style.twist + gauss(random) * width * puff + wave;
    return {
      x: Math.cos(theta) * radius + gauss(random) * 0.006,
      y: Math.sin(theta) * radius + gauss(random) * 0.006,
      z: gauss(random) * style.diskThickness * (0.55 + 0.45 * t),
      arm,
      t,
      radius,
      theta,
    };
  }

  function sampleBarPoint(style, random) {
    const x0 = (random() * 2 - 1) * style.barLength;
    const y0 = gauss(random) * 0.055;
    const z0 = gauss(random) * 0.022;
    const cos = Math.cos(style.barAngle);
    const sin = Math.sin(style.barAngle);
    return { x: x0 * cos - y0 * sin, y: x0 * sin + y0 * cos, z: z0 };
  }

  function sampleEllipticalPoint(style, random) {
    const radius = Math.pow(random(), style.radialExponent) * style.bodyRadius;
    const direction = randomDirection(random);
    return {
      x: direction[0] * radius,
      y: direction[1] * radius * style.ellipticity,
      z: direction[2] * radius * style.zFlatten,
    };
  }

  function sampleIrregularClumpPoint(style, random, index) {
    const clump = style.clumps[index];
    return {
      x: clump.x + gauss(random) * clump.size,
      y: clump.y + gauss(random) * clump.size,
      z: clump.z + gauss(random) * clump.size * 0.65,
    };
  }

  function sampleIrregularDiffusePoint(random) {
    const radius = Math.pow(random(), 0.55) * 0.8;
    const direction = randomDirection(random);
    return {
      x: direction[0] * radius,
      y: direction[1] * radius,
      z: direction[2] * radius * 0.55,
    };
  }

  function chooseClump(random, style) {
    return pickWeighted(random, style.clumps.map((clump) => clump.weight));
  }

  function sampleSpiralStar(style, random) {
    const branch = pickFraction(random, style.fractions);
    let point;
    let spectralEnv;
    if (branch === 'bulge') {
      point = sampleSpheroid(random, style.bulgeRadius, 1.35, style.bulgeFlatten);
      spectralEnv = 'bulge';
    } else if (branch === 'halo') {
      point = sampleHaloPoint(style, random);
      spectralEnv = 'halo';
    } else if (branch === 'arm') {
      point = sampleArmPoint(style, random, 1);
      spectralEnv = 'arm';
    } else if (branch === 'bar') {
      point = sampleBarPoint(style, random);
      spectralEnv = 'bulge';
    } else {
      point = sampleDiskPoint(style, random);
      spectralEnv = 'disk';
    }
    return { point, spectralEnv };
  }

  function sampleEllipticalStar(style, random) {
    if (pickFraction(random, style.fractions) === 'halo') {
      return { point: sampleHaloPoint(style, random), spectralEnv: 'ellipticalHalo' };
    }
    return { point: sampleEllipticalPoint(style, random), spectralEnv: 'elliptical' };
  }

  function sampleIrregularStar(style, random) {
    const branch = pickFraction(random, style.fractions);
    if (branch === 'clump') {
      const clumpIndex = chooseClump(random, style);
      return {
        point: sampleIrregularClumpPoint(style, random, clumpIndex),
        spectralEnv: style.clumps[clumpIndex].young > 0.38 ? 'young' : 'disk',
      };
    }
    if (branch === 'diffuse') {
      return { point: sampleIrregularDiffusePoint(random), spectralEnv: 'disk' };
    }
    return { point: sampleHaloPoint(style, random), spectralEnv: 'halo' };
  }

  // ---------------------------------------------------------------------------
  // Full catalog: resolved-star prefix + unresolved light + HII + dust.
  // ---------------------------------------------------------------------------

  function buildGalaxyCatalog(galaxy, hint) {
    const style = buildGalaxyStyle(galaxy, hint);
    const groupId = style.groupId;
    const count = fullCatalogCount(galaxy);
    const random = makeRandom('starfield-catalog-v2|' + groupId);
    const stars = [];
    for (let index = 0; index < count; index += 1) {
      const service = style.kind === 'spiral'
        ? sampleSpiralStar(style, random)
        : style.kind === 'elliptical'
          ? sampleEllipticalStar(style, random)
          : sampleIrregularStar(style, random);
      const look = buildStarLook('galaxy:' + groupId + ':' + index, service.spectralEnv, { allowTwinkle: true });
      stars.push({
        index,
        x: service.point.x,
        y: service.point.y,
        z: service.point.z,
        spectral: look.spectral,
        flux: look.flux,
        twinkleAmp: look.twinkleAmp,
        twinklePhase: look.twinklePhase,
        twinkleSpeed: look.twinkleSpeed,
        spike: false,
      });
    }
    stars.sort((a, b) => b.flux - a.flux);
    const spikeQuota = Math.max(1, Math.round(count * SPIKE_QUOTA));
    for (let i = 0; i < spikeQuota; i += 1) stars[i].spike = true;

    const starCount = Number(galaxy && galaxy.starCount) || 0;
    const glowRandom = makeRandom('starfield-glow-v2|' + groupId);
    const glows = [];
    const addGlow = (point, localSize, alpha, spectralEnv) => {
      const spectral = chooseSpectral(glowRandom, spectralEnv);
      glows.push({
        x: point.x,
        y: point.y,
        z: point.z,
        size: localSize,
        alpha: alpha * style.glowGain,
        rgb: lighten(SPECTRAL[spectral].rgb, 0.52),
      });
    };

    if (style.kind === 'spiral') {
      const armGlowCount = Math.round((50 + starCount * 1.0) * style.glowLevel);
      for (let index = 0; index < armGlowCount; index += 1) {
        const point = sampleArmPoint(style, glowRandom, 0.72);
        addGlow(point, 0.06 + glowRandom() * 0.1, (0.015 + glowRandom() * 0.032) * style.glowLevel, 'arm');
      }
      const bulgeGlowCount = 3 + Math.floor(glowRandom() * 2);
      for (let index = 0; index < bulgeGlowCount; index += 1) {
        const point = sampleSpheroid(glowRandom, style.bulgeRadius * 0.65, 1.7, style.bulgeFlatten);
        addGlow(point, 0.22 + glowRandom() * 0.16, (0.028 + glowRandom() * 0.032) * style.glowLevel, 'bulge');
      }
      const diskGlowCount = 4 + Math.floor(glowRandom() * 4);
      for (let index = 0; index < diskGlowCount; index += 1) {
        const point = sampleDiskPoint(style, glowRandom);
        addGlow(point, 0.12 + glowRandom() * 0.15, (0.008 + glowRandom() * 0.015) * style.glowLevel, 'disk');
      }
    } else if (style.kind === 'elliptical') {
      const spheroidGlowCount = 16 + Math.floor(glowRandom() * 8);
      for (let index = 0; index < spheroidGlowCount; index += 1) {
        const point = sampleEllipticalPoint(style, glowRandom);
        addGlow(point, 0.2 + glowRandom() * 0.22, (0.022 + glowRandom() * 0.032) * style.glowLevel, 'elliptical');
      }
      for (let index = 0; index < 2; index += 1) {
        const point = sampleEllipticalPoint(style, glowRandom);
        addGlow(point, 0.32 + glowRandom() * 0.2, (0.035 + glowRandom() * 0.035) * style.glowLevel, 'elliptical');
      }
    } else {
      const clumpGlowCount = 16 + Math.floor(glowRandom() * 8);
      for (let index = 0; index < clumpGlowCount; index += 1) {
        const clumpIndex = chooseClump(glowRandom, style);
        const point = sampleIrregularClumpPoint(style, glowRandom, clumpIndex);
        addGlow(
          point,
          0.075 + glowRandom() * 0.12,
          (0.018 + glowRandom() * 0.03) * style.glowLevel,
          style.clumps[clumpIndex].young > 0.38 ? 'young' : 'disk',
        );
      }
      for (let index = 0; index < 3; index += 1) {
        const point = sampleIrregularDiffusePoint(glowRandom);
        addGlow(point, 0.16 + glowRandom() * 0.14, (0.012 + glowRandom() * 0.02) * style.glowLevel, 'disk');
      }
    }

    const hiiRandom = makeRandom('starfield-hii-v2|' + groupId);
    let hiiCount = 0;
    if (style.kind === 'spiral') hiiCount = Math.round((8 + starCount * 1.35) * style.hiiLevel * 1.35);
    else if (style.kind === 'irregular') hiiCount = Math.round((10 + starCount * 2.3) * style.hiiLevel);
    const hii = [];
    for (let index = 0; index < hiiCount; index += 1) {
      let point;
      if (style.kind === 'spiral') {
        point = sampleArmPoint(style, hiiRandom, 0.55);
      } else {
        const clumpIndex = pickWeighted(
          hiiRandom,
          style.clumps.map((clump) => clump.weight * (0.35 + clump.young)),
        );
        point = sampleIrregularClumpPoint(style, hiiRandom, clumpIndex);
      }
      hii.push({
        x: point.x,
        y: point.y,
        z: point.z,
        size: 0.018 + 0.05 * Math.pow(hiiRandom(), 0.7),
        rgb: HII_COLORS[Math.floor(hiiRandom() * HII_COLORS.length)],
        alpha: 0.075 + 0.13 * hiiRandom(),
      });
    }

    const dustRandom = makeRandom('starfield-dust-v2|' + groupId);
    const dusts = [];
    if (style.kind === 'spiral') {
      const dustCount = Math.round(style.dustLevel * (14 + starCount * 0.8));
      for (let index = 0; index < dustCount; index += 1) {
        const point = sampleArmPoint(style, dustRandom, 0.35);
        dusts.push({
          x: point.x,
          y: point.y,
          z: point.z,
          size: 0.028 + dustRandom() * 0.07,
          alpha: 0.055 + dustRandom() * 0.12,
        });
      }
      if (style.laneDust) {
        const laneCount = 16 + Math.floor(dustRandom() * 8);
        for (let index = 0; index < laneCount; index += 1) {
          dusts.push({
            x: (dustRandom() * 2 - 1) * 0.82,
            y: gauss(dustRandom) * 0.011,
            z: gauss(dustRandom) * 0.013,
            size: 0.05 + dustRandom() * 0.075,
            alpha: 0.075 + dustRandom() * 0.1,
          });
        }
      }
    } else if (style.kind === 'irregular') {
      const dustCount = 4 + Math.floor(style.dustLevel * 15);
      for (let index = 0; index < dustCount; index += 1) {
        const clumpIndex = chooseClump(dustRandom, style);
        const point = sampleIrregularClumpPoint(style, dustRandom, clumpIndex);
        dusts.push({
          x: point.x,
          y: point.y,
          z: point.z,
          size: 0.035 + dustRandom() * 0.075,
          alpha: 0.045 + dustRandom() * 0.09,
        });
      }
    }

    return { count, style, stars, glows, hii, dusts };
  }

  window.MemoryStarfieldLook = {
    LOD_THRESHOLDS,
    LOD_FRACTIONS,
    FIELD_STAR_SIZE_BY_TIER,
    FIELD_STAR_ALPHA_BY_TIER,
    HII_ALPHA_BY_TIER,
    GLOW_ALPHA_BY_TIER,
    GLOW_RADIUS_CAP_BY_TIER,
    SPECTRAL,
    SPECTRAL_KEYS,
    ENV_WEIGHTS,
    HII_COLORS,
    SPIKE_QUOTA,
    clamp,
    hashString,
    makeRandom,
    gauss,
    mixRgb,
    lighten,
    fluxFromUnit,
    chooseSpectral,
    starVisual,
    roleForFlux,
    buildStarLook,
    buildNodeLook,
    nodeVisualRadius,
    nodeHitRadius,
    nodeBrightnessFactor,
    tierForRadius,
    resolvedCount,
    fullCatalogCount,
    buildGalaxyStyle,
    buildGalaxyCatalog,
    sampleSpiralStar,
    sampleEllipticalStar,
    sampleIrregularStar,
    sampleArmPoint,
    sampleDiskPoint,
    sampleSpheroid,
    sampleHaloPoint,
    sampleEllipticalPoint,
    sampleIrregularDiffusePoint,
  };
})();
