/** Shared fragment helpers. Colours are linear; three converts them on output. */
const FOG = /* glsl */ `
  uniform float uFar;
  const vec3 FOG_COLOR = vec3(0.0030, 0.0078, 0.0180);
  vec3 fogged(vec3 c, vec3 world) {
    float far = smoothstep(uFar + 4.0, uFar + 46.0, distance(world, cameraPosition));
    return mix(c, FOG_COLOR, far);
  }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

export const buildingVertex = /* glsl */ `
  attribute vec4 aInfo; // place index, seed, storeys, -
  attribute vec3 aSize;
  uniform float uLight[10];
  uniform float uCold[10];
  varying vec3 vPos; varying vec3 vNormalL; varying vec3 vNormalW; varying vec3 vWorld;
  varying vec3 vSize; varying float vSeed; varying float vStoreys; varying float vLight; varying float vCold; varying float vCountry;
  void main() {
    int place = int(aInfo.x + 0.5);
    vPos = position; vNormalL = normal; vSize = aSize;
    vSeed = aInfo.y; vStoreys = aInfo.z; vCountry = step(8.5, aInfo.x);
    vLight = uLight[place]; vCold = uCold[place];
    vNormalW = normalize(mat3(instanceMatrix) * (normal / (aSize * aSize)));
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const buildingFragment = /* glsl */ `
  varying vec3 vPos; varying vec3 vNormalL; varying vec3 vNormalW; varying vec3 vWorld;
  varying vec3 vSize; varying float vSeed; varying float vStoreys; varying float vLight; varying float vCold; varying float vCountry;
  ${FOG}
  void main() {
    vec3 n = normalize(vNormalW);
    float moon = max(dot(n, normalize(vec3(-0.55, 0.62, 0.35))), 0.0);
    vec3 wall = mix(vec3(0.016, 0.026, 0.045), vec3(0.026, 0.038, 0.058), vSeed);
    wall = mix(wall, vec3(0.034, 0.070, 0.110), vCold * 0.75);
    wall = mix(wall, vec3(0.010, 0.024, 0.030), vCountry);
    vec3 snow = mix(vec3(0.060, 0.100, 0.165), vec3(0.14, 0.26, 0.38), vCold * 0.7);
    float up = smoothstep(0.35, 0.75, n.y);
    vec3 c = mix(wall * (0.45 + 1.5 * moon), snow * (0.35 + 0.95 * moon), up * (1.0 - vCountry * 0.55));
    // Street light climbing the walls.
    c += vec3(0.30, 0.135, 0.035) * vLight * (1.0 - vCountry) * exp(-vPos.y * vSize.y * 4.5) * 0.35 * (1.0 - up);

    if (vStoreys > 0.5 && abs(vNormalL.y) < 0.3) {
      float alongX = step(abs(vNormalL.x), abs(vNormalL.z));
      float width = mix(vSize.z, vSize.x, alongX);
      float u = mix(vPos.z, vPos.x, alongX) + 0.5;
      float columns = max(1.0, floor(width / 0.145));
      vec2 grid = vec2(u * columns, vPos.y * vStoreys);
      vec2 cell = floor(grid), f = fract(grid);
      vec2 px = fwidth(grid);
      vec2 lo = smoothstep(vec2(0.2, 0.24) - px * 0.5, vec2(0.2, 0.24) + px * 0.5, f);
      vec2 hi = 1.0 - smoothstep(vec2(0.8, 0.76) - px * 0.5, vec2(0.8, 0.76) + px * 0.5, f);
      float pane = lo.x * lo.y * hi.x * hi.y;
      float face = floor(vNormalL.x * 2.0 + vNormalL.z * 5.0);
      float h = hash(cell + vec2(vSeed * 91.0 + face, vSeed * 37.0));
      float tone = hash(cell.yx + vSeed * 17.0);
      float lit = smoothstep(h - 0.03, h + 0.03, vLight * 0.8 - 0.035);
      vec3 warm = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.62, 0.24), tone) * (0.55 + 0.75 * tone);
      // With no heat a few windows keep a weak, cold light.
      vec3 dark = mix(vec3(0.004, 0.008, 0.016), vec3(0.05, 0.10, 0.15), step(0.94, h));
      c = mix(c, mix(dark, warm, lit), pane);
    }
    gl_FragColor = vec4(fogged(c, vWorld), 1.0);
    #include <colorspace_fragment>
  }
`;

export const groundVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const groundFragment = /* glsl */ `
  uniform float uLight[10];
  uniform float uCold[10];
  uniform float uRisk[10];
  uniform vec3 uPlace[10]; // x, z, radius
  varying vec3 vWorld;
  ${FOG}
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vWorld.xz;
    float drift = noise(p * 0.55) * 0.6 + noise(p * 2.3) * 0.28 + noise(p * 8.0) * 0.12;
    vec3 c = mix(vec3(0.006, 0.013, 0.028), vec3(0.018, 0.034, 0.062), drift);
    for (int i = 0; i < 9; i++) {
      float d = distance(p, uPlace[i].xy), r = uPlace[i].z;
      float inside = 1.0 - smoothstep(r * 0.55, r * 1.25, d);
      float edge = smoothstep(r * 1.02, r * 1.06, d) * (1.0 - smoothstep(r * 1.09, r * 1.13, d));
      c += vec3(0.26, 0.112, 0.026) * inside * uLight[i] * (0.55 + 0.6 * drift);
      c += vec3(0.018, 0.058, 0.092) * inside * uCold[i] * (0.4 + 0.8 * drift);
      vec3 line = mix(mix(vec3(0.05, 0.09, 0.14), vec3(0.16, 0.36, 0.50), uCold[i]), vec3(0.36, 0.16, 0.04), uLight[i]);
      c = mix(c, mix(line, vec3(0.85, 0.07, 0.05), uRisk[i]), edge * (0.5 + 0.4 * uRisk[i]));
    }
    gl_FragColor = vec4(fogged(c, vWorld), 1.0);
    #include <colorspace_fragment>
  }
`;

export const ribbonVertex = /* glsl */ `
  varying vec2 vUv; varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const roadFragment = /* glsl */ `
  uniform float uClosed; uniform float uLit;
  varying vec2 vUv; varying vec3 vWorld;
  ${FOG}
  void main() {
    float side = abs(vUv.y - 0.5) * 2.0;
    vec3 c = mix(vec3(0.020, 0.032, 0.052), vec3(0.055, 0.080, 0.115), smoothstep(0.7, 1.0, side));
    float lamp = smoothstep(0.3, 0.0, length(vec2(fract(vUv.x * 1.6) - 0.5, (vUv.y - 0.5) * 0.7)));
    c += vec3(0.62, 0.26, 0.055) * lamp * uLit;
    float dash = step(0.45, fract(vUv.x * 2.2));
    c = mix(c, vec3(0.85, 0.07, 0.05), uClosed * dash * (1.0 - smoothstep(0.75, 0.9, side)));
    gl_FragColor = vec4(fogged(c, vWorld), 1.0);
    #include <colorspace_fragment>
  }
`;
export const waterFragment = /* glsl */ `
  varying vec2 vUv; varying vec3 vWorld;
  ${FOG}
  void main() {
    vec2 p = vWorld.xz;
    float crack = smoothstep(0.035, 0.0, abs(sin(p.x * 1.7 + sin(p.y * 1.3) * 1.4) * sin(p.y * 1.1 + sin(p.x * 2.1)))) * 0.5;
    vec3 c = mix(vec3(0.010, 0.030, 0.052), vec3(0.030, 0.075, 0.110), crack);
    gl_FragColor = vec4(fogged(c, vWorld), 1.0);
    #include <colorspace_fragment>
  }
`;

export const snowVertex = /* glsl */ `
  attribute float aSeed;
  uniform float uTime; uniform float uPixel;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * (0.55 + aSeed * 0.6), 14.0);
    p.x += sin(uTime * 0.35 + aSeed * 40.0) * 0.5 + mod(uTime * 0.25, 1.0) * 0.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vAlpha = (0.25 + 0.5 * aSeed) * smoothstep(0.0, 1.0, p.y) * smoothstep(90.0, 20.0, -mv.z);
    gl_PointSize = uPixel * (34.0 + 34.0 * aSeed) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
export const snowFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(0.62, 0.78, 0.92, vAlpha * smoothstep(0.5, 0.15, d));
  }
`;

export const smokeVertex = /* glsl */ `
  attribute vec2 aSeed;
  uniform float uTime; uniform float uPixel; uniform float uPlant;
  varying float vAlpha;
  void main() {
    float t = fract(aSeed.x + uTime * 0.045);
    vec3 p = position;
    p.y += t * 5.5;
    p.x += t * t * 5.0 + (aSeed.y - 0.5) * (0.6 + t * 1.8);
    p.z += (fract(aSeed.y * 7.0) - 0.5) * (0.6 + t * 1.6);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vAlpha = uPlant * smoothstep(0.0, 0.08, t) * (1.0 - t) * 0.2;
    gl_PointSize = uPixel * (900.0 + 2300.0 * t) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
export const smokeFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(0.36, 0.42, 0.50, vAlpha * smoothstep(0.5, 0.0, d));
  }
`;

export const beamFragment = /* glsl */ `
  uniform vec3 uColor; uniform float uStrength;
  varying vec2 vUv; varying vec3 vWorld;
  void main() {
    gl_FragColor = vec4(uColor, uStrength * pow(1.0 - vUv.y, 1.3));
    #include <colorspace_fragment>
  }
`;
