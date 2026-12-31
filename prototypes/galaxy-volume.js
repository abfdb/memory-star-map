(function () {
  'use strict';

  // Camera distance in galaxy-radius units. The CPU projection in layered.js and
  // the WebGL renderer below both read this single exported constant.
  const CAMERA_DISTANCE = 2.4;

  const math = {
    identity() {
      return [0, 0, 0, 1];
    },

    normalize(q) {
      const x = Number(q && q[0]) || 0;
      const y = Number(q && q[1]) || 0;
      const z = Number(q && q[2]) || 0;
      const w = Number(q && q[3]) || 0;
      const length = Math.sqrt(x * x + y * y + z * z + w * w);
      if (!Number.isFinite(length) || length < 1e-12) return [0, 0, 0, 1];
      return [x / length, y / length, z / length, w / length];
    },

    // Hamilton product: a * b (apply b first, then a).
    multiply(a, b) {
      const ax = a[0];
      const ay = a[1];
      const az = a[2];
      const aw = a[3];
      const bx = b[0];
      const by = b[1];
      const bz = b[2];
      const bw = b[3];
      return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
      ];
    },

    fromAxisAngle(axis, angle) {
      const ax = Number(axis && axis[0]) || 0;
      const ay = Number(axis && axis[1]) || 0;
      const az = Number(axis && axis[2]) || 0;
      const length = Math.sqrt(ax * ax + ay * ay + az * az);
      if (!Number.isFinite(length) || length < 1e-12) return [0, 0, 0, 1];
      const half = angle / 2;
      const s = Math.sin(half) / length;
      return [ax * s, ay * s, az * s, Math.cos(half)];
    },

    // 9-element row-major rotation matrix, same layout as rotX3/rotY3/rotZ3
    // in layered.js. Row 2 is the view-space depth axis.
    toMatrix(q) {
      const n = math.normalize(q);
      const x = n[0];
      const y = n[1];
      const z = n[2];
      const w = n[3];
      const xx = x * x;
      const yy = y * y;
      const zz = z * z;
      const xy = x * y;
      const xz = x * z;
      const yz = y * z;
      const wx = w * x;
      const wy = w * y;
      const wz = w * z;
      return [
        1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
        2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
        2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
      ];
    },

    fromMatrix(m) {
      const m00 = m[0];
      const m01 = m[1];
      const m02 = m[2];
      const m10 = m[3];
      const m11 = m[4];
      const m12 = m[5];
      const m20 = m[6];
      const m21 = m[7];
      const m22 = m[8];
      const trace = m00 + m11 + m22;
      let x;
      let y;
      let z;
      let w;
      if (trace > 0) {
        const s = Math.sqrt(trace + 1) * 2;
        w = 0.25 * s;
        x = (m21 - m12) / s;
        y = (m02 - m20) / s;
        z = (m10 - m01) / s;
      } else if (m00 > m11 && m00 > m22) {
        const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
        w = (m21 - m12) / s;
        x = 0.25 * s;
        y = (m01 + m10) / s;
        z = (m02 + m20) / s;
      } else if (m11 > m22) {
        const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
        w = (m02 - m20) / s;
        x = (m01 + m10) / s;
        y = 0.25 * s;
        z = (m12 + m21) / s;
      } else {
        const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
        w = (m10 - m01) / s;
        x = (m02 + m20) / s;
        y = (m12 + m21) / s;
        z = 0.25 * s;
      }
      return math.normalize([x, y, z, w]);
    },
  };

  // ---------------------------------------------------------------------------
  // Deterministic particle cloud
  // ---------------------------------------------------------------------------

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

  function seededRandom(seed) {
    let current = seed >>> 0;
    return function random() {
      current += 0x6D2B79F5;
      let t = current;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bounded, roughly standard-normal sample in [-1, 1].
  function gaussian(random) {
    return (random() + random() + random() - 1.5) / 1.5;
  }

  function hexToRgb(hex) {
    const value = String(hex || '').replace('#', '');
    if (value.length === 3) {
      return [parseInt(value[0] + value[0], 16), parseInt(value[1] + value[1], 16), parseInt(value[2] + value[2], 16)];
    }
    if (value.length >= 6) {
      return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
    }
    return [123, 176, 255];
  }

  function mixRgb(a, b, t) {
    const ratio = clamp(t, 0, 1);
    return [
      a[0] + (b[0] - a[0]) * ratio,
      a[1] + (b[1] - a[1]) * ratio,
      a[2] + (b[2] - a[2]) * ratio,
    ];
  }

  function pickRgb(random, palette) {
    const hex = palette[Math.min(palette.length - 1, Math.floor(random() * palette.length))];
    return hexToRgb(hex);
  }

  const BULGE_PALETTE = ['#ffe9c0', '#ffd694', '#ffc87a', '#ffe3b0', '#fff3dd', '#ffd28a'];
  const ARM_PALETTE = ['#dbe9ff', '#bfd6ff', '#a9c8ff', '#eef5ff', '#c9dcff', '#98bcff', '#fff3e2'];
  const DISK_PALETTE = ['#e6efff', '#c7d9ff', '#fff4e4', '#f2f6ff', '#b6ccff'];
  const HALO_PALETTE = ['#cddcff', '#e6edff', '#fff0d8', '#b9c9ff'];
  const HII_PALETTE = ['#ff6fae', '#ff5f9f', '#ff8f7a', '#6fd8ff', '#ff7fc4', '#b98cff'];

  // Builds the local-space particle cloud for one galaxy. Positions use the
  // galaxy radius as the unit; every category has a distinct 3D distribution so
  // the galaxy keeps its volume from any viewing angle.
  function buildGalaxyCloud(galaxy) {
    const source = galaxy || {};
    const groupId = String(source.groupId || source.label || 'galaxy');
    const random = seededRandom(hashString('galaxy-volume::' + groupId));
    const morphology = source.morphology || {};
    const armCount = Math.max(1, Math.min(6, Math.round(Number(morphology.armCount) || 2)));
    const twist = Number.isFinite(Number(morphology.twist)) ? Number(morphology.twist) : 2.2;
    const bar = Boolean(morphology.bar);
    const barAngle = Number.isFinite(Number(morphology.barAngle)) ? Number(morphology.barAngle) : 0;
    const starCount = Math.max(0, Number(source.starCount) || 0);
    const project = hexToRgb(source.color || '#7fb0ff');
    const count = Math.max(1900, Math.min(8000, 1900 + Math.round(starCount * 120)));
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 4);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkle = new Float32Array(count);
    let cursor = 0;

    const emit = (x, y, z, rgb, alpha, size, twinkleAmount) => {
      if (cursor >= count) return;
      const i3 = cursor * 3;
      const i4 = cursor * 4;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
      colors[i4] = rgb[0] / 255;
      colors[i4 + 1] = rgb[1] / 255;
      colors[i4 + 2] = rgb[2] / 255;
      colors[i4 + 3] = clamp(alpha, 0, 1);
      sizes[cursor] = size;
      phases[cursor] = random() * Math.PI * 2;
      twinkle[cursor] = clamp(twinkleAmount, 0, 1);
      cursor += 1;
    };

    const twoPi = Math.PI * 2;
    const armStep = twoPi / armCount;
    const bulgeEnd = 0.23;
    const armEnd = bulgeEnd + 0.37;
    const diskEnd = armEnd + 0.24;
    const haloEnd = diskEnd + 0.08;

    // HII / gas regions are clustered along the arms so they read as distinct
    // star-forming knots rather than a uniform tint.
    const hiiClumps = [];
    const hiiClumpCount = Math.max(8, Math.min(70, Math.round(count * 0.008)));
    for (let index = 0; index < hiiClumpCount; index += 1) {
      const arm = Math.floor(random() * armCount);
      const t = 0.16 + random() * 0.76;
      const angle = arm * armStep + t * twist;
      const radius = 0.15 + t * 0.78 + gaussian(random) * 0.02;
      hiiClumps.push({
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        z: gaussian(random) * (0.03 + 0.02 * (1 - t)),
        size: 0.055 + random() * 0.085,
        alpha: 0.09 + random() * 0.13,
        rgb: mixRgb(pickRgb(random, HII_PALETTE), project, 0.04 + random() * 0.12),
      });
    }

    while (cursor < count) {
      const kind = random();

      if (kind < bulgeEnd) {
        const bright = Math.pow(random(), 1.6);
        let x;
        let y;
        let z;
        if (bar && random() < 0.38) {
          // Barred bulge: an elongated warm concentration in the disk plane.
          const t = (random() * 2 - 1) * 0.52;
          const spread = gaussian(random) * 0.055;
          const ca = Math.cos(barAngle);
          const sa = Math.sin(barAngle);
          x = ca * t - sa * spread;
          y = sa * t + ca * spread;
          z = gaussian(random) * 0.05;
        } else {
          const radius = Math.pow(random(), 1.9) * 0.31;
          const zUnit = random() * 2 - 1;
          const phi = random() * twoPi;
          const ring = Math.sqrt(Math.max(0, 1 - zUnit * zUnit));
          x = Math.cos(phi) * ring * radius;
          y = Math.sin(phi) * ring * radius;
          z = zUnit * radius * 0.82;
        }
        emit(x, y, z, pickRgb(random, BULGE_PALETTE), 0.6 + bright * 0.4, 0.012 + bright * 0.03, 0.2 + random() * 0.3);
        continue;
      }

      if (kind < armEnd) {
        const arm = Math.floor(random() * armCount);
        const t = Math.pow(random(), 0.72);
        const angle = arm * armStep + t * twist + gaussian(random) * 0.075;
        let radialOffset = gaussian(random) * 0.05;
        // Dust lane: a density gap on the inner edge of each spiral arm rather
        // than a dark plane, so it still works from the back and side.
        if (radialOffset > -0.072 && radialOffset < -0.026) radialOffset += 0.05;
        const radial = 0.1 + t * 0.88 + radialOffset + gaussian(random) * 0.012;
        const x = Math.cos(angle) * radial;
        const y = Math.sin(angle) * radial;
        const z = gaussian(random) * (0.055 * (1 - 0.5 * t) + 0.014);
        let rgb = pickRgb(random, ARM_PALETTE);
        if (random() < 0.06) rgb = mixRgb(rgb, project, 0.16);
        const bright = Math.pow(random(), 1.7);
        emit(x, y, z, rgb, 0.20 + bright * 0.36, 0.008 + bright * 0.022, 0.3 + random() * 0.4);
        continue;
      }

      if (kind < diskEnd) {
        const radius = Math.pow(random(), 0.65) * 0.96;
        const angle = random() * twoPi;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        const z = gaussian(random) * 0.055 * (1 - 0.25 * radius) + gaussian(random) * 0.012;
        const bright = Math.pow(random(), 1.8);
        emit(x, y, z, pickRgb(random, DISK_PALETTE), 0.26 + bright * 0.4, 0.009 + bright * 0.022, 0.3 + random() * 0.4);
        continue;
      }

      if (kind < haloEnd) {
        const radius = 0.38 + Math.pow(random(), 0.7) * 0.82;
        const zUnit = random() * 2 - 1;
        const phi = random() * twoPi;
        const ring = Math.sqrt(Math.max(0, 1 - zUnit * zUnit));
        const x = Math.cos(phi) * ring * radius;
        const y = Math.sin(phi) * ring * radius;
        const z = zUnit * radius * 0.62;
        const rgb = mixRgb(pickRgb(random, HALO_PALETTE), project, 0.1);
        const bright = Math.pow(random(), 2);
        emit(x, y, z, rgb, 0.2 + bright * 0.35, 0.007 + bright * 0.014, 0.25 + random() * 0.4);
        continue;
      }

      // HII / star-forming gas: large soft points strung along the arms.
      {
        const clump = hiiClumps[Math.floor(random() * hiiClumps.length)];
        const spread = 0.026 + clump.size * 0.42;
        const x = clump.x + gaussian(random) * spread;
        const y = clump.y + gaussian(random) * spread;
        const z = clump.z + gaussian(random) * 0.03;
        const rgb = random() < 0.2 ? pickRgb(random, HII_PALETTE) : clump.rgb;
        emit(x, y, z, rgb, clump.alpha * (0.7 + random() * 0.4), clump.size * (0.7 + random() * 0.5), 0.05 + random() * 0.08);
      }
    }

    return { count, positions, colors, sizes, phases, twinkle };
  }

  // ---------------------------------------------------------------------------
  // Offscreen WebGL point-sprite renderer
  // ---------------------------------------------------------------------------

  const VERTEX_SHADER = `
    precision highp float;
    attribute vec3 aPosition;
    attribute vec4 aColor;
    attribute float aSize;
    attribute float aPhase;
    attribute float aTwinkle;

    uniform vec3 uRow0;
    uniform vec3 uRow1;
    uniform vec3 uRow2;
    uniform float uCameraDistance;
    uniform float uCenterX;
    uniform float uCenterY;
    uniform float uRadius;
    uniform vec2 uViewport;
    uniform float uDpr;
    uniform float uTime;
    uniform float uAlpha;
    uniform float uPointScale;
    uniform float uMaxPointSize;

    varying vec4 vColor;

    void main() {
      vec3 p = aPosition;
      float x = dot(uRow0, p);
      float y = dot(uRow1, p);
      float z = dot(uRow2, p);
      float factor = uCameraDistance / max(0.35, uCameraDistance - z);
      vec2 pixel = vec2(uCenterX + x * factor * uRadius, uCenterY + y * factor * uRadius);
      vec2 clip = vec2(pixel.x / uViewport.x * 2.0 - 1.0, 1.0 - pixel.y / uViewport.y * 2.0);
      gl_Position = vec4(clip, 0.0, 1.0);
      float tw = mix(1.0, 0.62 + 0.38 * sin(uTime * 0.0018 + aPhase), aTwinkle);
      float sizePx = uDpr * uRadius * aSize * factor * uPointScale;
      gl_PointSize = clamp(sizePx, 1.0, uMaxPointSize);
      vColor = vec4(aColor.rgb, aColor.a * uAlpha * tw * clamp(0.55 + 0.45 * factor, 0.35, 1.6));
    }
  `;

  const FRAGMENT_SHADER = `
    precision highp float;
    varying vec4 vColor;

    void main() {
      vec2 offset = gl_PointCoord - 0.5;
      float radial = clamp(1.0 - length(offset) * 2.0, 0.0, 1.0);
      radial = radial * radial * (3.0 - 2.0 * radial);
      radial = pow(radial, 1.8);
      float alpha = vColor.a * radial;
      if (alpha < 0.002) discard;
      gl_FragColor = vec4(vColor.rgb * alpha, alpha);
    }
  `;

  function unavailableRenderer() {
    return {
      available: false,
      canvas: null,
      render() { return false; },
      dispose() {},
      lastStats: null,
    };
  }

  function createRenderer() {
    let forcedDisabled = false;
    try {
      forcedDisabled = /(?:\?|&)nowebgl=1(?:&|$)/.test(window.location.search || '');
    } catch (error) {
      forcedDisabled = false;
    }
    if (forcedDisabled) return unavailableRenderer();

    let canvas;
    try {
      canvas = document.createElement('canvas');
    } catch (error) {
      return unavailableRenderer();
    }
    if (!canvas) return unavailableRenderer();

    const contextOptions = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    };
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', contextOptions) || canvas.getContext('webgl', contextOptions);
    } catch (error) {
      gl = null;
    }
    if (!gl) return unavailableRenderer();

    const cache = new Map();
    let programState = null;
    let available = true;
    let disposed = false;
    let lastStats = null;

    function compile(type, source) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function setupProgram() {
      const vertex = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      if (!vertex) return null;
      const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!fragment) {
        gl.deleteShader(vertex);
        return null;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return null;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }
      const attribute = (name) => gl.getAttribLocation(program, name);
      const uniform = (name) => gl.getUniformLocation(program, name);
      const state = {
        program,
        attribs: {
          position: attribute('aPosition'),
          color: attribute('aColor'),
          size: attribute('aSize'),
          phase: attribute('aPhase'),
          twinkle: attribute('aTwinkle'),
        },
        uniforms: {
          row0: uniform('uRow0'),
          row1: uniform('uRow1'),
          row2: uniform('uRow2'),
          cameraDistance: uniform('uCameraDistance'),
          centerX: uniform('uCenterX'),
          centerY: uniform('uCenterY'),
          radius: uniform('uRadius'),
          viewport: uniform('uViewport'),
          dpr: uniform('uDpr'),
          time: uniform('uTime'),
          alpha: uniform('uAlpha'),
          pointScale: uniform('uPointScale'),
          maxPointSize: uniform('uMaxPointSize'),
        },
      };
      if (state.attribs.position < 0 || state.attribs.color < 0 || state.attribs.size < 0 ||
        state.attribs.phase < 0 || state.attribs.twinkle < 0) {
        gl.deleteProgram(program);
        return null;
      }
      return state;
    }

    programState = setupProgram();
    if (!programState) {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch (error) {
        // ignore
      }
      return unavailableRenderer();
    }

    let maxPointSize = 64;
    try {
      const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
      if (range && Number.isFinite(range[1]) && range[1] > 0) maxPointSize = Math.min(64, range[1]);
    } catch (error) {
      maxPointSize = 64;
    }

    function createBuffer(data) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return buffer;
    }

    function getEntry(galaxy) {
      const key = String(galaxy.groupId || galaxy.label || 'galaxy');
      let entry = cache.get(key);
      if (entry) return entry;
      const cloud = buildGalaxyCloud(galaxy);
      entry = {
        cloud,
        buffers: {
          position: createBuffer(cloud.positions),
          color: createBuffer(cloud.colors),
          size: createBuffer(cloud.sizes),
          phase: createBuffer(cloud.phases),
          twinkle: createBuffer(cloud.twinkle),
        },
      };
      cache.set(key, entry);
      return entry;
    }

    function bindAttribute(location, buffer, size) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }

    function render(scene) {
      if (!available || disposed || !programState) return false;
      if (!scene || !(Number(scene.width) > 0) || !(Number(scene.height) > 0)) return false;
      const width = Number(scene.width);
      const height = Number(scene.height);
      const dpr = clamp(Number(scene.dpr) || 1, 1, 2);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const state = programState;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(state.program);

      gl.uniform1f(state.uniforms.cameraDistance, CAMERA_DISTANCE);
      gl.uniform2f(state.uniforms.viewport, width, height);
      gl.uniform1f(state.uniforms.dpr, dpr);
      gl.uniform1f(state.uniforms.time, Number(scene.time) || 0);
      gl.uniform1f(state.uniforms.pointScale, 1.4);
      gl.uniform1f(state.uniforms.maxPointSize, maxPointSize);

      const list = Array.isArray(scene.galaxies) ? scene.galaxies : [];
      let galaxies = 0;
      let points = 0;
      let drawCalls = 0;

      for (const item of list) {
        if (!item || !item.galaxy) continue;
        const radius = Number(item.radius) || 0;
        if (!(radius > 0)) continue;
        const entry = getEntry(item.galaxy);
        const matrix = math.toMatrix(Array.isArray(item.quaternion) ? item.quaternion : math.identity());
        gl.uniform3f(state.uniforms.row0, matrix[0], matrix[1], matrix[2]);
        gl.uniform3f(state.uniforms.row1, matrix[3], matrix[4], matrix[5]);
        gl.uniform3f(state.uniforms.row2, matrix[6], matrix[7], matrix[8]);
        gl.uniform1f(state.uniforms.centerX, Number(item.x) || 0);
        gl.uniform1f(state.uniforms.centerY, Number(item.y) || 0);
        gl.uniform1f(state.uniforms.radius, radius);
        gl.uniform1f(state.uniforms.alpha, Number.isFinite(item.alpha) ? item.alpha : 1);
        bindAttribute(state.attribs.position, entry.buffers.position, 3);
        bindAttribute(state.attribs.color, entry.buffers.color, 4);
        bindAttribute(state.attribs.size, entry.buffers.size, 1);
        bindAttribute(state.attribs.phase, entry.buffers.phase, 1);
        bindAttribute(state.attribs.twinkle, entry.buffers.twinkle, 1);
        gl.drawArrays(gl.POINTS, 0, entry.cloud.count);
        galaxies += 1;
        points += entry.cloud.count;
        drawCalls += 1;
      }

      lastStats = { galaxies, points, drawCalls };
      return true;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      available = false;
      try {
        for (const entry of cache.values()) {
          for (const buffer of Object.values(entry.buffers)) {
            if (buffer) gl.deleteBuffer(buffer);
          }
        }
        cache.clear();
        if (programState) {
          gl.deleteProgram(programState.program);
          programState = null;
        }
      } catch (error) {
        // context may already be lost
      }
    }

    canvas.addEventListener('webglcontextlost', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      available = false;
    }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      if (disposed) return;
      try {
        cache.clear();
        programState = setupProgram();
        available = Boolean(programState);
      } catch (error) {
        available = false;
        programState = null;
      }
    }, false);

    return {
      get available() { return available; },
      canvas,
      render,
      dispose,
      get lastStats() { return lastStats; },
    };
  }

  // ---------------------------------------------------------------------------
  // v2 resolved-star renderer
  // ---------------------------------------------------------------------------

  const STARPOINT_VERTEX_SHADER = `
    precision highp float;
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute float aFlux;
    attribute float aTwinkleAmp;
    attribute float aTwinklePhase;
    attribute float aTwinkleSpeed;

    uniform vec3 uRow0;
    uniform vec3 uRow1;
    uniform vec3 uRow2;
    uniform float uCameraDistance;
    uniform float uCenterX;
    uniform float uCenterY;
    uniform float uRadius;
    uniform vec2 uViewport;
    uniform float uDpr;
    uniform float uTime;
    uniform float uAlpha;
    uniform float uStarSizeScale;
    uniform float uStarAlphaScale;
    uniform float uMaxPointSize;
    uniform float uReducedMotion;

    varying vec3 vColor;
    varying float vFlux;
    varying float vAlpha;

    void main() {
      vec3 p = aPosition;
      float x = dot(uRow0, p);
      float y = dot(uRow1, p);
      float z = dot(uRow2, p);
      float factor = uCameraDistance / max(0.35, uCameraDistance - z);
      vec2 pixel = vec2(uCenterX + x * factor * uRadius, uCenterY + y * factor * uRadius);
      vec2 clip = vec2(pixel.x / uViewport.x * 2.0 - 1.0, 1.0 - pixel.y / uViewport.y * 2.0);
      gl_Position = vec4(clip, 0.0, 1.0);

      float depth = clamp(factor, 0.55, 1.28);
      float corePx = 0.65 + 1.55 * pow(aFlux, 0.55);
      float haloPx = corePx * (2.0 + 3.2 * aFlux);
      float diameter = clamp(2.0 * (corePx + haloPx) * 1.08, 2.4, 42.0);
      gl_PointSize = clamp(
        diameter * uStarSizeScale * (0.94 + 0.08 * depth) * uDpr,
        1.0,
        uMaxPointSize
      );

      float twinkle = 1.0;
      if (uReducedMotion < 0.5) {
        float wave = 0.72 + 0.28 * sin(uTime * aTwinkleSpeed + aTwinklePhase);
        twinkle = mix(1.0, wave, clamp(aTwinkleAmp, 0.0, 1.0));
      }
      vColor = aColor;
      vFlux = aFlux;
      vAlpha = (0.25 + 0.75 * pow(aFlux, 0.52)) * uStarAlphaScale * uAlpha *
        clamp(0.86 + 0.14 * depth, 0.82, 1.12) * twinkle;
    }
  `;

  const STARPOINT_FRAGMENT_SHADER = `
    precision highp float;
    varying vec3 vColor;
    varying float vFlux;
    varying float vAlpha;

    void main() {
      vec2 offset = gl_PointCoord - 0.5;
      float r = length(offset) * 2.0;
      if (r >= 1.0) discard;

      // Broad halo plus a compact white core: the same visual population as the
      // approved star sprites, evaluated per point so the hot path stays in WebGL.
      float haloAlpha = 0.33 * pow(1.0 - r, 2.8);
      vec3 haloColor = mix(mix(vec3(1.0), vColor, 0.24), vColor, smoothstep(0.0, 0.38, r));
      float coreFraction = vFlux < 0.22 ? 0.23 : (vFlux < 0.58 ? 0.185 : 0.145);
      float coreRadius = clamp(r / coreFraction, 0.0, 1.0);
      float coreAlpha = pow(1.0 - coreRadius, 0.8);
      vec3 coreColor = mix(vec3(1.0), mix(vec3(1.0), vColor, 0.42), smoothstep(0.1, 0.8, coreRadius));
      float coverage = 1.0 - (1.0 - haloAlpha) * (1.0 - coreAlpha);
      vec3 color = mix(haloColor, coreColor, coreAlpha);
      float alpha = coverage * vAlpha;
      if (alpha < 0.002) discard;
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `;

  function createStarfieldRenderer() {
    const look = window.MemoryStarfieldLook;
    if (!look) return unavailableRenderer();

    let forcedDisabled = false;
    try {
      forcedDisabled = /(?:\?|&)nowebgl=1(?:&|$)/.test(window.location.search || '');
    } catch (error) {
      forcedDisabled = false;
    }
    if (forcedDisabled) return unavailableRenderer();

    let canvas;
    try {
      canvas = document.createElement('canvas');
    } catch (error) {
      return unavailableRenderer();
    }
    if (!canvas) return unavailableRenderer();

    const contextOptions = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    };
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', contextOptions) || canvas.getContext('webgl', contextOptions);
    } catch (error) {
      gl = null;
    }
    if (!gl) return unavailableRenderer();

    let programState = null;
    let available = true;
    let disposed = false;
    let lastStats = null;
    let maxPointSizeLimit = 128;
    const starCache = new Map();

    function readPointSizeLimit() {
      let limit = 128;
      try {
        const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
        if (range && Number.isFinite(range[1]) && range[1] > 0) limit = Math.min(256, range[1]);
      } catch (error) {
        limit = 128;
      }
      maxPointSizeLimit = limit;
    }

    function compile(type, source) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function setupProgram() {
      const vertex = compile(gl.VERTEX_SHADER, STARPOINT_VERTEX_SHADER);
      if (!vertex) return null;
      const fragment = compile(gl.FRAGMENT_SHADER, STARPOINT_FRAGMENT_SHADER);
      if (!fragment) {
        gl.deleteShader(vertex);
        return null;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return null;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }
      const attribute = (name) => gl.getAttribLocation(program, name);
      const uniform = (name) => gl.getUniformLocation(program, name);
      const state = {
        program,
        attribs: {
          position: attribute('aPosition'),
          color: attribute('aColor'),
          flux: attribute('aFlux'),
          twinkleAmp: attribute('aTwinkleAmp'),
          twinklePhase: attribute('aTwinklePhase'),
          twinkleSpeed: attribute('aTwinkleSpeed'),
        },
        uniforms: {
          row0: uniform('uRow0'),
          row1: uniform('uRow1'),
          row2: uniform('uRow2'),
          cameraDistance: uniform('uCameraDistance'),
          centerX: uniform('uCenterX'),
          centerY: uniform('uCenterY'),
          radius: uniform('uRadius'),
          viewport: uniform('uViewport'),
          dpr: uniform('uDpr'),
          time: uniform('uTime'),
          alpha: uniform('uAlpha'),
          starSizeScale: uniform('uStarSizeScale'),
          starAlphaScale: uniform('uStarAlphaScale'),
          maxPointSize: uniform('uMaxPointSize'),
          reducedMotion: uniform('uReducedMotion'),
        },
      };
      if (state.attribs.position < 0 || state.attribs.color < 0 || state.attribs.flux < 0 ||
        state.attribs.twinkleAmp < 0 || state.attribs.twinklePhase < 0 || state.attribs.twinkleSpeed < 0) {
        gl.deleteProgram(program);
        return null;
      }
      return state;
    }

    programState = setupProgram();
    if (!programState) {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch (error) {
        // ignore
      }
      return unavailableRenderer();
    }
    readPointSizeLimit();

    function createBuffer(data) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return buffer;
    }

    function deleteEntryBuffers(entry) {
      if (!entry || !entry.buffers) return;
      for (const buffer of Object.values(entry.buffers)) {
        if (buffer) gl.deleteBuffer(buffer);
      }
    }

    function buildEntry(catalog) {
      const stars = Array.isArray(catalog.stars) ? catalog.stars : [];
      const count = stars.length;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const flux = new Float32Array(count);
      const twinkleAmp = new Float32Array(count);
      const twinklePhase = new Float32Array(count);
      const twinkleSpeed = new Float32Array(count);
      for (let index = 0; index < count; index += 1) {
        const star = stars[index];
        const rgb = (look.SPECTRAL[star.spectral] || look.SPECTRAL.A).rgb;
        positions[index * 3] = Number(star.x) || 0;
        positions[index * 3 + 1] = Number(star.y) || 0;
        positions[index * 3 + 2] = Number(star.z) || 0;
        colors[index * 3] = rgb[0] / 255;
        colors[index * 3 + 1] = rgb[1] / 255;
        colors[index * 3 + 2] = rgb[2] / 255;
        flux[index] = Number(star.flux) || 0;
        twinkleAmp[index] = Number(star.twinkleAmp) || 0;
        twinklePhase[index] = Number(star.twinklePhase) || 0;
        twinkleSpeed[index] = Number(star.twinkleSpeed) || 0.0012;
      }
      return {
        catalog,
        count,
        buffers: {
          position: createBuffer(positions),
          color: createBuffer(colors),
          flux: createBuffer(flux),
          twinkleAmp: createBuffer(twinkleAmp),
          twinklePhase: createBuffer(twinklePhase),
          twinkleSpeed: createBuffer(twinkleSpeed),
        },
      };
    }

    function getEntry(item, catalog) {
      const key = String(item.groupId || (catalog.style && catalog.style.groupId) || catalog.groupId || 'galaxy');
      const found = starCache.get(key);
      if (found && found.catalog === catalog && found.count === catalog.stars.length) return found;
      if (found) deleteEntryBuffers(found);
      const entry = buildEntry(catalog);
      starCache.set(key, entry);
      return entry;
    }

    function bindAttribute(location, buffer, size) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }

    function render(scene) {
      if (!available || disposed || !programState) return false;
      if (!scene || !(Number(scene.width) > 0) || !(Number(scene.height) > 0)) return false;
      try {
        if (gl.isContextLost()) return false;
      } catch (error) {
        return false;
      }
      const width = Number(scene.width);
      const height = Number(scene.height);
      const dpr = clamp(Number(scene.dpr) || 1, 1, 2);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const state = programState;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(state.program);

      gl.uniform1f(state.uniforms.cameraDistance, CAMERA_DISTANCE);
      gl.uniform2f(state.uniforms.viewport, width, height);
      gl.uniform1f(state.uniforms.dpr, dpr);
      gl.uniform1f(state.uniforms.time, Number(scene.time) || 0);
      gl.uniform1f(state.uniforms.maxPointSize, maxPointSizeLimit);
      gl.uniform1f(state.uniforms.reducedMotion, scene.reducedMotion ? 1 : 0);

      const list = Array.isArray(scene.galaxies) ? scene.galaxies : [];
      let galaxies = 0;
      let points = 0;
      let drawCalls = 0;
      let maxCssPointSize = 0;
      for (const item of list) {
        if (!item || !item.catalog || !Array.isArray(item.catalog.stars)) continue;
        const radius = Number(item.radius) || 0;
        if (!(radius > 0)) continue;
        const catalog = item.catalog;
        const count = catalog.stars.length;
        if (!count) continue;
        const tier = clamp(
          Number.isFinite(Number(item.tier)) ? Math.round(Number(item.tier)) : look.tierForRadius(radius),
          0,
          look.LOD_FRACTIONS.length - 1,
        );
        const visibleCount = Math.max(1, Math.min(
          count,
          Number.isFinite(Number(item.visibleCount))
            ? Math.round(Number(item.visibleCount))
            : look.resolvedCount(count, tier),
        ));
        const entry = getEntry(item, catalog);
        const matrix = math.toMatrix(Array.isArray(item.quaternion) ? item.quaternion : math.identity());
        const starSizeScale = look.FIELD_STAR_SIZE_BY_TIER[tier];
        const starAlphaScale = look.FIELD_STAR_ALPHA_BY_TIER[tier] *
          (Number.isFinite(Number(item.starGain)) ? Number(item.starGain) : Number(catalog.style && catalog.style.starGain) || 1);

        gl.uniform3f(state.uniforms.row0, matrix[0], matrix[1], matrix[2]);
        gl.uniform3f(state.uniforms.row1, matrix[3], matrix[4], matrix[5]);
        gl.uniform3f(state.uniforms.row2, matrix[6], matrix[7], matrix[8]);
        gl.uniform1f(state.uniforms.centerX, Number(item.x) || 0);
        gl.uniform1f(state.uniforms.centerY, Number(item.y) || 0);
        gl.uniform1f(state.uniforms.radius, radius);
        gl.uniform1f(state.uniforms.alpha, Number.isFinite(item.alpha) ? item.alpha : 1);
        gl.uniform1f(state.uniforms.starSizeScale, starSizeScale);
        gl.uniform1f(state.uniforms.starAlphaScale, starAlphaScale);
        bindAttribute(state.attribs.position, entry.buffers.position, 3);
        bindAttribute(state.attribs.color, entry.buffers.color, 3);
        bindAttribute(state.attribs.flux, entry.buffers.flux, 1);
        bindAttribute(state.attribs.twinkleAmp, entry.buffers.twinkleAmp, 1);
        bindAttribute(state.attribs.twinklePhase, entry.buffers.twinklePhase, 1);
        bindAttribute(state.attribs.twinkleSpeed, entry.buffers.twinkleSpeed, 1);
        gl.drawArrays(gl.POINTS, 0, visibleCount);

        const visual = look.starVisual(Number(catalog.stars[0].flux) || 0);
        maxCssPointSize = Math.max(maxCssPointSize, visual.diameter * starSizeScale);
        galaxies += 1;
        points += visibleCount;
        drawCalls += 1;
      }

      lastStats = {
        galaxies,
        points,
        drawCalls,
        maxCssPointSize,
        maxPointSize: Math.min(maxPointSizeLimit, maxCssPointSize * dpr),
      };
      return true;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      available = false;
      try {
        for (const entry of starCache.values()) deleteEntryBuffers(entry);
        starCache.clear();
        if (programState) {
          gl.deleteProgram(programState.program);
          programState = null;
        }
      } catch (error) {
        // context may already be lost
      }
    }

    canvas.addEventListener('webglcontextlost', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      available = false;
    }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      if (disposed) return;
      try {
        starCache.clear();
        programState = setupProgram();
        readPointSizeLimit();
        available = Boolean(programState);
      } catch (error) {
        available = false;
        programState = null;
      }
    }, false);

    return {
      get available() { return available; },
      canvas,
      render,
      dispose,
      get lastStats() { return lastStats; },
    };
  }

  window.MemoryGalaxyVolume = {
    CAMERA_DISTANCE,
    math,
    buildGalaxyCloud,
    createRenderer,
    createStarfieldRenderer,
  };
})();
