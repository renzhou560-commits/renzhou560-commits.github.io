import * as THREE from 'three';
import type { PhotoItem, SceneState } from '../types';

interface PhotoCardEntry {
  item: PhotoItem; root: THREE.Group; hitMesh: THREE.Mesh; frameMat: THREE.MeshStandardMaterial; glowMat: THREE.MeshBasicMaterial;
  treePos: THREE.Vector3; scatterPos: THREE.Vector3; treeOrbitAngle: number; phase: number;
  currentPos: THREE.Vector3; currentScale: number; currentQuat: THREE.Quaternion;
}

function createHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 22, 128, 128, 126);
  g.addColorStop(0, 'rgba(255, 236, 175, 0.92)'); g.addColorStop(0.5, 'rgba(255, 204, 112, 0.34)'); g.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function loadAdaptivePhotoTexture(url: string): Promise<{ texture: THREE.Texture; aspect: number }> {
  return new Promise((resolve) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      const rawAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const targetAspect = THREE.MathUtils.clamp(rawAspect, 0.68, 1.38);
      const maxEdge = 960;
      const sizeW = targetAspect >= 1 ? maxEdge : Math.round(maxEdge * targetAspect);
      const sizeH = targetAspect >= 1 ? Math.round(maxEdge / targetAspect) : maxEdge;
      const canvas = document.createElement('canvas'); canvas.width = sizeW; canvas.height = sizeH;
      const ctx = canvas.getContext('2d')!;
      let sx = 0; let sy = 0; let sw = img.naturalWidth; let sh = img.naturalHeight;
      if (rawAspect > targetAspect) { sw = img.naturalHeight * targetAspect; sx = (img.naturalWidth - sw) * 0.5; }
      else { sh = img.naturalWidth / targetAspect; sy = (img.naturalHeight - sh) * 0.35; }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sizeW, sizeH);
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      resolve({ texture: tex, aspect: targetAspect });
    };
    img.onerror = () => {
      const fallback = document.createElement('canvas'); fallback.width = 256; fallback.height = 300;
      const ctx = fallback.getContext('2d')!; ctx.fillStyle = '#1b2b42'; ctx.fillRect(0, 0, 256, 300);
      const tex = new THREE.CanvasTexture(fallback); tex.colorSpace = THREE.SRGBColorSpace;
      resolve({ texture: tex, aspect: 0.84 });
    };
    img.src = url;
  });
}

export class PhotoGallery {
  public readonly group = new THREE.Group();
  private entries: PhotoCardEntry[] = [];
  private haloTex = createHaloTexture();
  private focusedIndex = 0;
  private readonly cardW = 1.68; private readonly cardH = 2.0;
  private readonly tmpTargetPos = new THREE.Vector3(); private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly tmpLookMat = new THREE.Matrix4(); private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);

  get count(): number { return this.entries.length; }
  get currentFocusedIndex(): number { return this.focusedIndex; }
  get currentFocusedItem(): PhotoItem | null { return this.entries[this.focusedIndex]?.item ?? null; }
  getInteractiveMeshes(): THREE.Object3D[] { return this.entries.map((e) => e.hitMesh); }
  getIndexByMesh(obj: THREE.Object3D): number { return this.entries.findIndex((e) => e.hitMesh === obj || e.root === obj.parent); }
  setFocusedIndex(idx: number): PhotoItem | null {
    if (this.entries.length === 0) return null;
    this.focusedIndex = ((idx % this.entries.length) + this.entries.length) % this.entries.length;
    return this.entries[this.focusedIndex].item;
  }
  stepFocused(delta: number): PhotoItem | null { return this.setFocusedIndex(this.focusedIndex + delta); }

  pickBestCardForCamera(camera: THREE.Camera): PhotoItem | null {
    if (this.entries.length === 0) return null;
    let bestIdx = this.focusedIndex; let bestScore = Infinity; const projected = new THREE.Vector3();
    for (let i = 0; i < this.entries.length; i++) {
      projected.copy(this.entries[i].root.position).project(camera);
      if (projected.z > 1) continue;
      const dist2 = projected.x * projected.x + projected.y * projected.y;
      if (dist2 < bestScore) { bestScore = dist2; bestIdx = i; }
    }
    this.focusedIndex = bestIdx;
    return this.entries[bestIdx].item;
  }

  async setPhotos(items: PhotoItem[]): Promise<void> {
    for (const entry of this.entries) this.group.remove(entry.root);
    this.entries = [];
    const n = Math.max(1, items.length);
    for (let i = 0; i < items.length; i++) {
      const item = items[i]; const root = new THREE.Group();
      const glowMat = new THREE.MeshBasicMaterial({ map: this.haloTex, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(this.cardW * 2.15, this.cardH * 2.15), glowMat);
      glowPlane.position.z = -0.05; root.add(glowPlane);
      const frameMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#fff5dd'), emissive: new THREE.Color('#6b4d1a'), emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide });
      const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(this.cardW + 0.16, this.cardH + 0.22, 0.045), frameMat);
      frameMesh.position.z = -0.015; root.add(frameMesh);
      const photoMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), side: THREE.FrontSide });
      const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(this.cardW, this.cardH), photoMat);
      photoMesh.position.z = 0.016; photoMesh.userData.photoIndex = i; root.add(photoMesh);
      loadAdaptivePhotoTexture(item.url).then(({ texture, aspect }) => {
        photoMat.map = texture; photoMat.needsUpdate = true;
        const w = aspect >= 1 ? 2.1 : 1.98 * aspect; const h = aspect >= 1 ? 2.1 / aspect : 1.98;
        photoMesh.geometry.dispose(); photoMesh.geometry = new THREE.PlaneGeometry(w, h);
        frameMesh.geometry.dispose(); frameMesh.geometry = new THREE.BoxGeometry(w + 0.16, h + 0.2, 0.045);
        glowPlane.geometry.dispose(); glowPlane.geometry = new THREE.PlaneGeometry(w * 2.1, h * 2.1);
      });
      const frac = i / n; const orbitAngle = frac * Math.PI * 2 + 0.4;
      const treeH = -1.1 + ((i % 4) / 3) * 6.2; const treeR = 3.25 + (1 - (treeH + 1.5) / 9) * 2.1;
      const treePos = new THREE.Vector3(Math.cos(orbitAngle) * treeR, treeH, Math.sin(orbitAngle) * treeR);
      const scatterAngle = frac * Math.PI * 2 + 1.1; const scatterR = 6.2 + (i % 3) * 2.7;
      const scatterPos = new THREE.Vector3(Math.cos(scatterAngle) * scatterR, -1.2 + ((i * 1.618) % 1) * 7.2, Math.sin(scatterAngle) * scatterR);
      root.position.copy(treePos); this.group.add(root);
      this.entries.push({ item, root, hitMesh: photoMesh, frameMat, glowMat, treePos, scatterPos, treeOrbitAngle: orbitAngle, phase: i * 1.35, currentPos: treePos.clone(), currentScale: 0.72, currentQuat: new THREE.Quaternion() });
    }
    this.focusedIndex = 0;
  }

  update(dt: number, elapsed: number, state: SceneState, morph: number, camera: THREE.Camera): void {
    const smooth = 1 - Math.exp(-Math.min(dt, 0.05) * 6.2);
    const focusSmooth = 1 - Math.exp(-Math.min(dt, 0.05) * 8.5);
    const t = morph * morph * (3 - 2 * morph);
    camera.getWorldDirection(this.tmpCamDir);
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (state === 'PHOTO' && i === this.focusedIndex) {
        const focusDist = window.innerWidth < 720 ? 7.2 : 6.2;
        this.tmpTargetPos.copy(camera.position).addScaledVector(this.tmpCamDir, focusDist);
        this.tmpTargetPos.y += 0.28 + Math.sin(elapsed * 1.5) * 0.03;
        this.tmpTargetQuat.copy(camera.quaternion);
        e.currentPos.lerp(this.tmpTargetPos, focusSmooth); e.currentQuat.slerp(this.tmpTargetQuat, focusSmooth);
        e.currentScale += (1.28 - e.currentScale) * focusSmooth;
        e.glowMat.opacity += (0.58 - e.glowMat.opacity) * focusSmooth;
        e.frameMat.emissiveIntensity += (0.65 - e.frameMat.emissiveIntensity) * focusSmooth;
      } else {
        const angle = e.treeOrbitAngle + elapsed * 0.14 * (1 - t * 0.65);
        const treeRadius = Math.hypot(e.treePos.x, e.treePos.z);
        const scatterAngle = Math.atan2(e.scatterPos.z, e.scatterPos.x) + elapsed * 0.06;
        const scatterRadius = Math.hypot(e.scatterPos.x, e.scatterPos.z);
        this.tmpTargetPos.set(THREE.MathUtils.lerp(Math.cos(angle) * treeRadius, Math.cos(scatterAngle) * scatterRadius, t), THREE.MathUtils.lerp(e.treePos.y, e.scatterPos.y, t) + Math.sin(elapsed * 1.15 + e.phase) * (0.12 + t * 0.24), THREE.MathUtils.lerp(Math.sin(angle) * treeRadius, Math.sin(scatterAngle) * scatterRadius, t));
        this.tmpLookMat.lookAt(camera.position, this.tmpTargetPos, this.tmpUp);
        this.tmpTargetQuat.setFromRotationMatrix(this.tmpLookMat);
        e.currentPos.lerp(this.tmpTargetPos, smooth); e.currentQuat.slerp(this.tmpTargetQuat, smooth);
        const baseScale = state === 'PHOTO' ? 0.52 : THREE.MathUtils.lerp(0.74, 0.92, t);
        const clearNear = state === 'PHOTO' ? THREE.MathUtils.smoothstep(this.tmpTargetPos.distanceTo(camera.position), 9.0, 13.0) : 1.0;
        e.currentScale += (baseScale * clearNear - e.currentScale) * smooth;
        e.glowMat.opacity += ((state === 'PHOTO' ? 0.08 : THREE.MathUtils.lerp(0.22, 0.32, t)) - e.glowMat.opacity) * smooth;
        e.frameMat.emissiveIntensity += (0.24 - e.frameMat.emissiveIntensity) * smooth;
      }
      e.root.position.copy(e.currentPos); e.root.quaternion.copy(e.currentQuat); e.root.scale.setScalar(e.currentScale);
    }
  }
}
