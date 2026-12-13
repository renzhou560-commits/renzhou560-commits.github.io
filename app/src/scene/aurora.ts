import * as THREE from 'three';

const AURORA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uWaveAmp;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave1 = sin(pos.x * 0.13 + uTime * uSpeed) * uWaveAmp;
    float wave2 = cos(pos.x * 0.25 - uTime * uSpeed * 0.72 + pos.y * 0.16) * (uWaveAmp * 0.45);
    pos.z += wave1 + wave2;
    pos.y += sin(pos.x * 0.08 + uTime * uSpeed * 0.5) * 0.8;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColorLow;
  uniform vec3 uColorMid;
  uniform vec3 uColorHigh;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.04 + vec2(17.1, 9.2); a *= 0.5; }
    return v;
  }

  void main() {
    float xScroll = vUv.x * 5.2 + uSeed;
    float rayNoise = fbm(vec2(xScroll + uTime * 0.065, vUv.y * 0.9 - uTime * 0.035));
    float fineRays = fbm(vec2(vUv.x * 20.0 - uTime * 0.1 + uSeed, vUv.y * 0.45));
    float curtain = smoothstep(0.22, 0.80, rayNoise * 0.72 + fineRays * 0.42);
    float bottomFade = smoothstep(0.0, 0.2, vUv.y);
    float topFade = 1.0 - smoothstep(0.30, 0.98, vUv.y);
    float edgeFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float shimmer = 0.8 + 0.2 * sin(vUv.x * 15.0 + uTime * 1.05 + uSeed * 3.0);
    vec3 col = mix(uColorLow, uColorMid, smoothstep(0.12, 0.52, vUv.y));
    col = mix(col, uColorHigh, smoothstep(0.55, 0.95, vUv.y));
    float alpha = curtain * bottomFade * topFade * edgeFade * shimmer * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha * 1.15, alpha);
  }
`;

export interface AuroraSystem { group: THREE.Group; update: (elapsed: number) => void; }

export function createAuroraSystem(): AuroraSystem {
  const group = new THREE.Group();
  const materials: THREE.ShaderMaterial[] = [];
  const ribbons = [
    { width: 82, height: 16, pos: new THREE.Vector3(-4, 9.8, -32), rotY: 0.14, rotZ: 0.06, seed: 1.3, speed: 0.38, waveAmp: 3.4, opacity: 0.64, low: new THREE.Color('#20f5a8'), mid: new THREE.Color('#18b4c9'), high: new THREE.Color('#4d4ae0') },
    { width: 74, height: 14, pos: new THREE.Vector3(8, 11.8, -28), rotY: -0.22, rotZ: -0.07, seed: 4.7, speed: 0.32, waveAmp: 2.6, opacity: 0.50, low: new THREE.Color('#2ae8b4'), mid: new THREE.Color('#1998c4'), high: new THREE.Color('#6140d8') },
    { width: 66, height: 12, pos: new THREE.Vector3(-12, 8.2, -26), rotY: 0.30, rotZ: 0.04, seed: 8.1, speed: 0.44, waveAmp: 2.0, opacity: 0.38, low: new THREE.Color('#18e09b'), mid: new THREE.Color('#28c4d4'), high: new THREE.Color('#305fd4') },
  ];
  for (const cfg of ribbons) {
    const geom = new THREE.PlaneGeometry(cfg.width, cfg.height, 96, 18);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) { const normX = pos.getX(i) / (cfg.width * 0.5); pos.setZ(i, normX * normX * 11.5); }
    pos.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERTEX, fragmentShader: AURORA_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uSeed: { value: cfg.seed }, uSpeed: { value: cfg.speed }, uWaveAmp: { value: cfg.waveAmp }, uOpacity: { value: cfg.opacity }, uColorLow: { value: cfg.low }, uColorMid: { value: cfg.mid }, uColorHigh: { value: cfg.high } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(cfg.pos); mesh.rotation.y = cfg.rotY; mesh.rotation.z = cfg.rotZ;
    group.add(mesh); materials.push(mat);
  }
  return { group, update(elapsed: number) { for (const m of materials) m.uniforms.uTime.value = elapsed; } };
}
