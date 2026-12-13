import * as THREE from 'three';

const SNOW_VERTEX = /* glsl */ `
  attribute float aSize; attribute float aPhase; attribute float aSpeed;
  uniform float uTime; uniform float uPixelRatio; varying float vAlpha;
  void main() {
    vec3 pos = position;
    pos.y = mod(pos.y - uTime * aSpeed + 14.0, 28.0) - 4.8;
    pos.x += sin(uTime * 0.65 + aPhase) * 0.55;
    pos.z += cos(uTime * 0.52 + aPhase * 1.3) * 0.45;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 2.8);
    gl_PointSize = clamp(aSize * uPixelRatio * (82.0 / dist), 1.5, 9.5);
    vAlpha = smoothstep(23.2, 17.5, pos.y) * smoothstep(-4.6, -2.8, pos.y) * smoothstep(3.2, 7.5, dist);
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.48) discard;
    float soft = pow(smoothstep(0.48, 0.02, d), 1.85);
    gl_FragColor = vec4(vec3(0.86, 0.93, 1.0), soft * 0.56 * vAlpha);
  }
`;

const STAR_VERTEX = /* glsl */ `
  attribute float aSize; attribute float aPhase; attribute vec3 aColor;
  uniform float uTime; uniform float uPixelRatio; varying vec3 vColor; varying float vTwinkle;
  void main() {
    vColor = aColor; vTwinkle = 0.5 + 0.5 * sin(uTime * 1.7 + aPhase);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(aSize * uPixelRatio * (190.0 / max(-mvPos.z, 10.0)), 1.0, 4.6);
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor; varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.48) discard;
    float core = pow(smoothstep(0.48, 0.0, d), 2.0);
    gl_FragColor = vec4(vColor * 0.9, core * vTwinkle * 0.85);
  }
`;

export interface EnvironmentSystem { group: THREE.Group; update: (elapsed: number, morph: number) => void; }

export function createEnvironment(density: number, pixelRatio: number): EnvironmentSystem {
  const group = new THREE.Group();
  const starCount = Math.round(1250 * density);
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starPhase = new Float32Array(starCount);
  const starColor = new Float32Array(starCount * 3);
  const palette = [new THREE.Color('#ffffff'), new THREE.Color('#c8e4ff'), new THREE.Color('#ffe5b4'), new THREE.Color('#9fffe8')];
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.08 + Math.random() * 0.92);
    const radius = 58 + Math.random() * 26;
    starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = radius * Math.cos(phi) - 2;
    starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    starSize[i] = 0.4 + Math.random() * 0.95; starPhase[i] = Math.random() * Math.PI * 2;
    const c = palette[Math.floor(Math.random() * palette.length)];
    starColor[i * 3] = c.r; starColor[i * 3 + 1] = c.g; starColor[i * 3 + 2] = c.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColor, 3));
  const starMat = new THREE.ShaderMaterial({ vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(new THREE.Points(starGeo, starMat));

  const groundGeo = new THREE.CircleGeometry(64, 72);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i); const z = gPos.getZ(i); const dist = Math.hypot(x, z);
    gPos.setY(i, dist > 7 ? Math.sin(x * 0.14) * Math.cos(z * 0.14) * 0.55 + (dist - 7) * 0.025 : 0);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color('#0f2036'), emissive: new THREE.Color('#06111f'), roughness: 0.88, metalness: 0.06 }));
  ground.position.y = -4.45;
  group.add(ground);

  const glowCanvas = document.createElement('canvas'); glowCanvas.width = 256; glowCanvas.height = 256;
  const gCtx = glowCanvas.getContext('2d')!;
  const grad = gCtx.createRadialGradient(128, 128, 6, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 200, 105, 0.42)'); grad.addColorStop(0.45, 'rgba(130, 195, 195, 0.12)'); grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  gCtx.fillStyle = grad; gCtx.fillRect(0, 0, 256, 256);
  const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, opacity: 0.68, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 13.5), glowMat);
  glowPlane.rotation.x = -Math.PI / 2; glowPlane.position.y = -4.38;
  group.add(glowPlane);

  const mountainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.04, flatShading: true });
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
    const dist = 36 + Math.random() * 14; const height = 8.5 + Math.random() * 10.5; const radius = 5.5 + Math.random() * 5.2;
    const coneGeo = new THREE.ConeGeometry(radius, height, 6 + Math.floor(Math.random() * 3), 5);
    const cPos = coneGeo.attributes.position; const colors = new Float32Array(cPos.count * 3);
    const baseCol = new THREE.Color('#071224'); const midCol = new THREE.Color('#122b49'); const snowCol = new THREE.Color('#cce4f6');
    for (let v = 0; v < cPos.count; v++) {
      const normY = (cPos.getY(v) + height * 0.5) / height;
      const col = new THREE.Color().copy(baseCol);
      if (normY > 0.68) col.lerp(snowCol, Math.min(1, (normY - 0.68) / 0.22)); else col.lerp(midCol, normY / 0.68);
      colors[v * 3] = col.r; colors[v * 3 + 1] = col.g; colors[v * 3 + 2] = col.b;
    }
    coneGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const peak = new THREE.Mesh(coneGeo, mountainMat);
    peak.position.set(Math.cos(angle) * dist, -4.5 + height * 0.45, Math.sin(angle) * dist);
    peak.rotation.y = Math.random() * Math.PI;
    group.add(peak);
  }

  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(0.95, 3.6, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color('#071522'), roughness: 0.95, flatShading: true }), 96);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
    const dist = 21 + Math.random() * 14; const scale = 0.65 + Math.random() * 1.15;
    dummy.position.set(Math.cos(angle) * dist, -4.4 + 1.65 * scale, Math.sin(angle) * dist);
    dummy.scale.set(scale * 0.9, scale, scale * 0.9); dummy.rotation.y = Math.random() * Math.PI * 2; dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
  }
  pines.instanceMatrix.needsUpdate = true;
  group.add(pines);

  const snowCount = Math.round(1350 * density);
  const snowPos = new Float32Array(snowCount * 3); const snowSize = new Float32Array(snowCount);
  const snowPhase = new Float32Array(snowCount); const snowSpeed = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 44; snowPos[i * 3 + 1] = Math.random() * 28 - 4.5; snowPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    snowSize[i] = 0.35 + Math.random() * 0.72; snowPhase[i] = Math.random() * Math.PI * 2; snowSpeed[i] = 0.5 + Math.random() * 1.15;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSize, 1));
  snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(snowPhase, 1));
  snowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(snowSpeed, 1));
  const snowMat = new THREE.ShaderMaterial({ vertexShader: SNOW_VERTEX, fragmentShader: SNOW_FRAGMENT, uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio } }, transparent: true, depthWrite: false, blending: THREE.NormalBlending });
  group.add(new THREE.Points(snowGeo, snowMat));

  return { group, update(elapsed: number, morph: number) { starMat.uniforms.uTime.value = elapsed; snowMat.uniforms.uTime.value = elapsed; glowMat.opacity = 0.65 * (1 - morph * 0.85); } };
}
