import * as THREE from 'three';

const TREE_PARTICLE_VERTEX = /* glsl */ `
  attribute vec3 aScatterPos; attribute vec3 aColor; attribute float aSize; attribute float aPhase; attribute float aBright;
  uniform float uMorph; uniform float uTime; uniform float uPixelRatio; uniform float uPhotoDim;
  varying vec3 vColor; varying float vTwinkle; varying float vBright; varying float vDepthFade;
  void main() {
    float t = smoothstep(0.0, 1.0, uMorph);
    vec3 pos = mix(position, aScatterPos, t);
    float swirlAngle = sin(t * 3.14159265) * (1.85 + 0.55 * sin(aPhase));
    float c = cos(swirlAngle); float s = sin(swirlAngle);
    pos.xz = mat2(c, -s, s, c) * pos.xz;
    float driftAmp = mix(0.035, 0.28, t);
    pos.x += sin(uTime * 0.8 + aPhase) * driftAmp;
    pos.y += cos(uTime * 0.95 + aPhase * 1.4) * driftAmp;
    pos.z += sin(uTime * 0.72 + aPhase * 0.8) * driftAmp;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(-mvPos.z, 2.0);
    float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + aPhase * 3.0);
    vTwinkle = twinkle; vColor = aColor; vBright = aBright * mix(1.0, 0.68, uPhotoDim);
    vDepthFade = mix(smoothstep(2.2, 5.2, dist), smoothstep(7.5, 11.5, dist), uPhotoDim);
    gl_PointSize = clamp(aSize * mix(1.0, 1.24, t) * twinkle * uPixelRatio * (118.0 / dist), 1.8, 19.0);
  }
`;

const TREE_PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor; varying float vTwinkle; varying float vBright; varying float vDepthFade;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.48) discard;
    float core = exp(-d * d * 24.0);
    float halo = pow(smoothstep(0.48, 0.0, d), 2.1) * 0.42;
    vec3 col = mix(vColor, vec3(1.0, 0.96, 0.84), core * 0.35);
    float alpha = clamp((core + halo) * vBright * vDepthFade * (0.72 + 0.28 * vTwinkle), 0.0, 1.0);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

interface DualBody { treePos: THREE.Vector3; scatterPos: THREE.Vector3; treeRot: THREE.Euler; scatterRot: THREE.Euler; scale: THREE.Vector3; phase: number; }
export interface TreeSystem { group: THREE.Group; update: (elapsed: number, morph: number, photoDim: number, cameraPos: THREE.Vector3) => void; }

function randomGalaxyPoint(minR: number, maxR: number, yScale = 0.68): THREE.Vector3 {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  const r = minR + Math.cbrt(Math.random()) * (maxR - minR);
  return new THREE.Vector3(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi) * yScale + 1.5, r * Math.sin(phi) * Math.sin(theta));
}

function createGlowSpriteTexture(innerHex: string, outerHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  grad.addColorStop(0, innerHex); grad.addColorStop(0.35, outerHex); grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export function createTreeSystem(density: number, pixelRatio: number): TreeSystem {
  const group = new THREE.Group();
  const treeHeight = 10.6; const treeBaseY = -4.1; const treeBaseRadius = 3.95;

  const coreMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#0c3323'), emissive: new THREE.Color('#051a12'), roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.82, flatShading: true });
  const coreGroup = new THREE.Group();
  for (let t = 0; t < 5; t++) {
    const frac = t / 5;
    const tierMesh = new THREE.Mesh(new THREE.ConeGeometry((1 - frac * 0.78) * (treeBaseRadius * 0.78), 3.2 - frac * 0.4, 9), coreMat);
    tierMesh.position.y = treeBaseY + 1.4 + frac * (treeHeight - 2.3); tierMesh.rotation.y = t * 0.42;
    coreGroup.add(tierMesh);
  }
  group.add(coreGroup);

  const foliageCount = Math.round(4200 * density); const garlandCount = Math.round(950 * density); const totalParticles = foliageCount + garlandCount;
  const treePosArr = new Float32Array(totalParticles * 3); const scatterPosArr = new Float32Array(totalParticles * 3);
  const colorArr = new Float32Array(totalParticles * 3); const sizeArr = new Float32Array(totalParticles);
  const phaseArr = new Float32Array(totalParticles); const brightArr = new Float32Array(totalParticles);
  const goldPalette = [new THREE.Color('#ffda7a'), new THREE.Color('#ffbe4f'), new THREE.Color('#ffeab0'), new THREE.Color('#f59e3d')];
  const pinePalette = [new THREE.Color('#279e6b'), new THREE.Color('#42cf93'), new THREE.Color('#19754f')];
  const accentPalette = [new THREE.Color('#ff5468'), new THREE.Color('#5ce1ff'), new THREE.Color('#ffc457')];

  for (let i = 0; i < foliageCount; i++) {
    const hNorm = Math.pow(Math.random(), 0.82); const y = treeBaseY + hNorm * treeHeight;
    const maxR = (1.0 - hNorm) * treeBaseRadius * (1.0 + 0.16 * Math.sin(hNorm * Math.PI * 10.0));
    const r = maxR * (0.55 + 0.45 * Math.sqrt(Math.random())); const angle = Math.random() * Math.PI * 2;
    treePosArr[i * 3] = Math.cos(angle) * r; treePosArr[i * 3 + 1] = y; treePosArr[i * 3 + 2] = Math.sin(angle) * r;
    const sp = randomGalaxyPoint(6.5, 22.0, 0.66);
    scatterPosArr[i * 3] = sp.x; scatterPosArr[i * 3 + 1] = sp.y; scatterPosArr[i * 3 + 2] = sp.z;
    const pick = Math.random(); let col: THREE.Color;
    if (pick < 0.48) { col = goldPalette[Math.floor(Math.random() * goldPalette.length)]; sizeArr[i] = 0.62 + Math.random() * 0.8; brightArr[i] = 0.68; }
    else if (pick < 0.86) { col = pinePalette[Math.floor(Math.random() * pinePalette.length)]; sizeArr[i] = 0.52 + Math.random() * 0.68; brightArr[i] = 0.46; }
    else { col = accentPalette[Math.floor(Math.random() * accentPalette.length)]; sizeArr[i] = 0.78 + Math.random() * 0.8; brightArr[i] = 0.76; }
    colorArr[i * 3] = col.r; colorArr[i * 3 + 1] = col.g; colorArr[i * 3 + 2] = col.b; phaseArr[i] = Math.random() * Math.PI * 2;
  }

  for (let j = 0; j < garlandCount; j++) {
    const idx = foliageCount + j; const frac = j / garlandCount;
    const angle = frac * Math.PI * 2 * 5.5 + (Math.random() - 0.5) * 0.08;
    const r = (1.0 - frac) * (treeBaseRadius * 1.03) + (Math.random() - 0.5) * 0.1;
    treePosArr[idx * 3] = Math.cos(angle) * r; treePosArr[idx * 3 + 1] = treeBaseY + frac * treeHeight + (Math.random() - 0.5) * 0.09; treePosArr[idx * 3 + 2] = Math.sin(angle) * r;
    const sp = randomGalaxyPoint(6.0, 20.0, 0.64);
    scatterPosArr[idx * 3] = sp.x; scatterPosArr[idx * 3 + 1] = sp.y; scatterPosArr[idx * 3 + 2] = sp.z;
    const col = j % 3 === 0 ? new THREE.Color('#fff2c4') : new THREE.Color('#ffc95c');
    colorArr[idx * 3] = col.r; colorArr[idx * 3 + 1] = col.g; colorArr[idx * 3 + 2] = col.b;
    sizeArr[idx] = 0.9 + Math.random() * 0.74; brightArr[idx] = 0.86; phaseArr[idx] = Math.random() * Math.PI * 2;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(treePosArr, 3));
  particleGeo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPosArr, 3));
  particleGeo.setAttribute('aColor', new THREE.BufferAttribute(colorArr, 3));
  particleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
  particleGeo.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));
  particleGeo.setAttribute('aBright', new THREE.BufferAttribute(brightArr, 1));
  const particleMat = new THREE.ShaderMaterial({ vertexShader: TREE_PARTICLE_VERTEX, fragmentShader: TREE_PARTICLE_FRAGMENT, uniforms: { uMorph: { value: 0 }, uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uPhotoDim: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false; group.add(particlePoints);

  const baubleCount = Math.round(130 * density);
  const baublesMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.18, 16, 16), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.78, emissive: new THREE.Color('#241406'), emissiveIntensity: 0.35 }), baubleCount);
  baublesMesh.frustumCulled = false;
  const baubleColors = [new THREE.Color('#ffd05c'), new THREE.Color('#e6304c'), new THREE.Color('#ff8447'), new THREE.Color('#3ad8ad'), new THREE.Color('#ffe9b8')];
  const baubleBodies: DualBody[] = [];
  for (let i = 0; i < baubleCount; i++) {
    const hNorm = 0.06 + Math.pow(Math.random(), 0.9) * 0.85; const angle = Math.random() * Math.PI * 2;
    const r = (1.0 - hNorm) * treeBaseRadius * (0.86 + Math.random() * 0.18); const s = 0.65 + Math.random() * 0.85;
    baubleBodies.push({ treePos: new THREE.Vector3(Math.cos(angle) * r, treeBaseY + hNorm * treeHeight, Math.sin(angle) * r), scatterPos: randomGalaxyPoint(7.0, 20.5, 0.66), treeRot: new THREE.Euler(0, 0, 0), scatterRot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3), scale: new THREE.Vector3(s, s, s), phase: Math.random() * Math.PI * 2 });
    baublesMesh.setColorAt(i, baubleColors[i % baubleColors.length]);
  }
  if (baublesMesh.instanceColor) baublesMesh.instanceColor.needsUpdate = true;
  group.add(baublesMesh);

  const giftCount = 24;
  const giftsMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), new THREE.MeshStandardMaterial({ roughness: 0.44, metalness: 0.22, emissive: new THREE.Color('#140804'), emissiveIntensity: 0.28 }), giftCount);
  const ribbonsMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.71, 0.59, 0.14), new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffd369'), emissive: new THREE.Color('#573808'), roughness: 0.26, metalness: 0.72 }), giftCount);
  giftsMesh.frustumCulled = false; ribbonsMesh.frustumCulled = false;
  const giftColors = [new THREE.Color('#c82841'), new THREE.Color('#1d7a5a'), new THREE.Color('#d9a441'), new THREE.Color('#27548a'), new THREE.Color('#9c3b64')];
  const giftBodies: DualBody[] = [];
  for (let i = 0; i < giftCount; i++) {
    const ring = i < 14 ? 0 : 1;
    const angle = (i / (ring === 0 ? 14 : 10)) * Math.PI * 2 + ring * 0.35 + (Math.random() - 0.5) * 0.22;
    const dist = ring === 0 ? 1.35 + Math.random() * 1.7 : 2.65 + Math.random() * 1.35;
    const sx = 0.75 + Math.random() * 0.7; const sy = 0.65 + Math.random() * 0.75; const sz = 0.75 + Math.random() * 0.7;
    giftBodies.push({ treePos: new THREE.Vector3(Math.cos(angle) * dist, -4.4 + 0.28 * sy, Math.sin(angle) * dist), scatterPos: randomGalaxyPoint(8.5, 20.5, 0.62), treeRot: new THREE.Euler(0, Math.random() * Math.PI, 0), scatterRot: new THREE.Euler(Math.random() * 4, Math.random() * 4, Math.random() * 4), scale: new THREE.Vector3(sx, sy, sz), phase: Math.random() * Math.PI * 2 });
    giftsMesh.setColorAt(i, giftColors[i % giftColors.length]);
  }
  if (giftsMesh.instanceColor) giftsMesh.instanceColor.needsUpdate = true;
  group.add(giftsMesh, ribbonsMesh);

  const starGroup = new THREE.Group();
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.66 : 0.28; const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.15, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.05, bevelThickness: 0.05 });
  starGeo.center();
  const starMesh = new THREE.Mesh(starGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffecae'), emissive: new THREE.Color('#ffbf42'), emissiveIntensity: 1.25, roughness: 0.18, metalness: 0.78 }));
  starGroup.add(starMesh);
  const starHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: createGlowSpriteTexture('rgba(255, 240, 185, 0.78)', 'rgba(255, 190, 75, 0.24)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  starHalo.scale.set(2.8, 2.8, 1); starGroup.add(starHalo);
  const starTreePos = new THREE.Vector3(0, treeBaseY + treeHeight + 0.42, 0);
  const starScatterPos = new THREE.Vector3(0, 7.8, -3.5);
  starGroup.position.copy(starTreePos); group.add(starGroup);

  const treeLight = new THREE.PointLight('#ffca6b', 3.4, 24, 1.6);
  treeLight.position.set(0, 0.8, 0); group.add(treeLight);
  const dummy = new THREE.Object3D(); const tempPos = new THREE.Vector3();

  return {
    group,
    update(elapsed: number, morph: number, photoDim: number, cameraPos: THREE.Vector3) {
      particleMat.uniforms.uTime.value = elapsed; particleMat.uniforms.uMorph.value = morph; particleMat.uniforms.uPhotoDim.value = photoDim;
      const t = morph * morph * (3 - 2 * morph);
      const coreVis = Math.max(0, 1 - t * 2.2);
      coreGroup.visible = coreVis > 0.02; coreMat.opacity = 0.84 * coreVis; coreGroup.scale.setScalar(1 - t * 0.25);
      for (let i = 0; i < baubleBodies.length; i++) {
        const b = baubleBodies[i]; tempPos.lerpVectors(b.treePos, b.scatterPos, t);
        const swirl = Math.sin(t * Math.PI) * 1.6; const cs = Math.cos(swirl); const sn = Math.sin(swirl);
        dummy.position.set(tempPos.x * cs - tempPos.z * sn, tempPos.y + Math.sin(elapsed * 1.1 + b.phase) * (0.04 + t * 0.25), tempPos.x * sn + tempPos.z * cs);
        dummy.rotation.set(b.scatterRot.x * t + elapsed * 0.3 * t, b.scatterRot.y * t + elapsed * 0.4, b.scatterRot.z * t);
        const corridorClear = photoDim > 0.05 ? THREE.MathUtils.smoothstep(dummy.position.distanceTo(cameraPos), 8.2, 12.0) : 1.0;
        dummy.scale.copy(b.scale).multiplyScalar((1 + t * 0.2) * (1 - photoDim * (1 - corridorClear)));
        dummy.updateMatrix(); baublesMesh.setMatrixAt(i, dummy.matrix);
      }
      baublesMesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < giftBodies.length; i++) {
        const g = giftBodies[i]; tempPos.lerpVectors(g.treePos, g.scatterPos, t);
        dummy.position.set(tempPos.x, tempPos.y + Math.sin(elapsed * 0.9 + g.phase) * t * 0.32, tempPos.z);
        dummy.rotation.set(g.treeRot.x + (g.scatterRot.x + elapsed * 0.45) * t, g.treeRot.y + (g.scatterRot.y + elapsed * 0.55) * t, g.treeRot.z + (g.scatterRot.z + elapsed * 0.35) * t);
        const corridorClear = photoDim > 0.05 ? THREE.MathUtils.smoothstep(dummy.position.distanceTo(cameraPos), 9.0, 13.0) : 1.0;
        dummy.scale.copy(g.scale).multiplyScalar(1 - photoDim * (1 - corridorClear));
        dummy.updateMatrix(); giftsMesh.setMatrixAt(i, dummy.matrix); ribbonsMesh.setMatrixAt(i, dummy.matrix);
      }
      giftsMesh.instanceMatrix.needsUpdate = true; ribbonsMesh.instanceMatrix.needsUpdate = true;
      starGroup.position.lerpVectors(starTreePos, starScatterPos, t); starGroup.position.y += Math.sin(elapsed * 1.6) * 0.08;
      starMesh.rotation.y = elapsed * 0.72; starHalo.scale.setScalar(2.65 + Math.sin(elapsed * 2.2) * 0.28);
      treeLight.intensity = (3.2 + Math.sin(elapsed * 2.0) * 0.3) * (1.0 - t * 0.35);
    },
  };
}
