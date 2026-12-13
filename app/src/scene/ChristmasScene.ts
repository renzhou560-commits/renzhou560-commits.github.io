import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { PhotoItem, SceneState } from '../types';
import { createAuroraSystem } from './aurora';
import { createEnvironment } from './environment';
import { createTreeSystem } from './treeSystem';
import { PhotoGallery } from './photoGallery';

export interface SceneCallbacks {
  onStateChange?: (state: SceneState, focusedPhoto: PhotoItem | null, index: number, total: number) => void;
}

export class ChristmasScene {
  private container: HTMLElement; private renderer: THREE.WebGLRenderer; private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera; private composer: EffectComposer; private bloomPass: UnrealBloomPass;
  private aurora: ReturnType<typeof createAuroraSystem>; private env: ReturnType<typeof createEnvironment>;
  private tree: ReturnType<typeof createTreeSystem>; private gallery: PhotoGallery;
  private state: SceneState = 'TREE'; private morph = 0; private photoDim = 0; private callbacks: SceneCallbacks;
  private targetAzimuth = 0; private currentAzimuth = 0; private targetPolar = 1.46; private currentPolar = 1.46;
  private targetRadius = window.innerWidth < 720 ? 22.0 : 18.8; private currentRadius = window.innerWidth < 720 ? 22.0 : 18.8;
  private handInfluenceX = 0; private handInfluenceY = 0; private handActive = false;
  private isDragging = false; private pointerDownX = 0; private pointerDownY = 0; private lastPointerX = 0; private lastPointerY = 0; private pointerMoved = false;
  private raycaster = new THREE.Raycaster(); private pointerNdc = new THREE.Vector2(); private clock = new THREE.Clock(); private rafId = 0;

  constructor(container: HTMLElement, density: number, callbacks: SceneCallbacks = {}) {
    this.container = container; this.callbacks = callbacks;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = container.clientWidth || window.innerWidth; const height = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(pixelRatio); this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.96;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#030916'); this.scene.fog = new THREE.FogExp2('#050e20', 0.0145);
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 160);
    this.updateCameraPosition();
    const dirLight = new THREE.DirectionalLight('#ffe4b5', 0.85); dirLight.position.set(10, 16, 12);
    this.scene.add(new THREE.AmbientLight('#8fb8d8', 0.72), new THREE.HemisphereLight('#5ce3c5', '#0a1628', 0.65), dirLight);
    this.aurora = createAuroraSystem(); this.env = createEnvironment(density, pixelRatio);
    this.tree = createTreeSystem(density, pixelRatio); this.gallery = new PhotoGallery();
    this.scene.add(this.aurora.group, this.env.group, this.tree.group, this.gallery.group);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.46, 0.62);
    this.composer.addPass(this.bloomPass); this.composer.addPass(new OutputPass());
    this.bindEvents(); this.animate();
  }

  get currentState(): SceneState { return this.state; }
  async setPhotos(items: PhotoItem[]): Promise<void> { await this.gallery.setPhotos(items); this.emitState(); }
  setState(next: SceneState, pickNearestPhoto = true): void {
    if (next === 'PHOTO' && this.gallery.count === 0) return;
    if (next === 'PHOTO' && this.state !== 'PHOTO' && pickNearestPhoto) this.gallery.pickBestCardForCamera(this.camera);
    this.state = next; this.emitState();
  }
  stepPhoto(delta: number): void { if (this.gallery.count === 0) return; this.gallery.stepFocused(delta); if (this.state !== 'PHOTO') this.state = 'PHOTO'; this.emitState(); }
  setHandPose(active: boolean, handX: number, handY: number): void { this.handActive = active; if (active) { this.handInfluenceX = handX; this.handInfluenceY = handY; } }
  private emitState(): void { this.callbacks.onStateChange?.(this.state, this.gallery.currentFocusedItem, this.gallery.currentFocusedIndex, this.gallery.count); }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('dblclick', this.handleDoubleClick);
  }
  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth; const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h); this.composer.setSize(w, h); this.bloomPass.setSize(w, h);
  };
  private handlePointerDown = (e: PointerEvent): void => { this.isDragging = true; this.pointerMoved = false; this.pointerDownX = this.lastPointerX = e.clientX; this.pointerDownY = this.lastPointerY = e.clientY; };
  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX; const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX; this.lastPointerY = e.clientY;
    if (Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) > 6) this.pointerMoved = true;
    if (this.state !== 'PHOTO') { this.targetAzimuth -= dx * 0.006; this.targetPolar = THREE.MathUtils.clamp(this.targetPolar - dy * 0.004, 0.92, 1.66); }
  };
  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return; this.isDragging = false;
    if (!this.pointerMoved) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1; this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.gallery.getInteractiveMeshes(), false);
      if (hits.length > 0) { const idx = this.gallery.getIndexByMesh(hits[0].object); if (idx >= 0) { this.gallery.setFocusedIndex(idx); this.setState('PHOTO', false); return; } }
      if (this.state === 'PHOTO') this.setState('SCATTER');
    }
  };
  private handleWheel = (e: WheelEvent): void => { e.preventDefault(); if (this.state === 'PHOTO') return; this.targetRadius = THREE.MathUtils.clamp(this.targetRadius + e.deltaY * 0.01, 11.5, 25); };
  private handleDoubleClick = (): void => { this.setState(this.state === 'TREE' ? 'SCATTER' : 'TREE'); };
  private updateCameraPosition(): void {
    const targetY = 1.15;
    this.camera.position.set(this.currentRadius * Math.sin(this.currentPolar) * Math.sin(this.currentAzimuth), Math.max(-1.8, targetY + this.currentRadius * Math.cos(this.currentPolar)), this.currentRadius * Math.sin(this.currentPolar) * Math.cos(this.currentAzimuth));
    this.camera.lookAt(0, targetY, 0);
  }
  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05); const elapsed = this.clock.elapsedTime;
    this.morph += ((this.state === 'TREE' ? 0 : 1) - this.morph) * (1 - Math.exp(-dt * 2.9));
    this.photoDim += ((this.state === 'PHOTO' ? 1 : 0) - this.photoDim) * (1 - Math.exp(-dt * 5.2));
    if (!this.isDragging) {
      if (this.handActive && this.state === 'SCATTER') { this.targetAzimuth += this.handInfluenceX * dt * 1.45; this.targetPolar += (THREE.MathUtils.clamp(1.44 - this.handInfluenceY * 0.34, 0.98, 1.62) - this.targetPolar) * (1 - Math.exp(-dt * 4.0)); }
      else if (this.state === 'TREE') this.targetAzimuth += dt * 0.14;
      else if (this.state === 'SCATTER') this.targetAzimuth += dt * 0.08;
    }
    const camEase = 1 - Math.exp(-dt * 4.5);
    this.currentAzimuth += (this.targetAzimuth - this.currentAzimuth) * camEase;
    this.currentPolar += (this.targetPolar - this.currentPolar) * camEase;
    this.currentRadius += (this.targetRadius - this.currentRadius) * camEase;
    this.updateCameraPosition();
    this.bloomPass.strength += ((this.state === 'PHOTO' ? 0.24 : 0.44) - this.bloomPass.strength) * (1 - Math.exp(-dt * 4));
    this.aurora.update(elapsed); this.env.update(elapsed, this.morph);
    this.tree.update(elapsed, this.morph, this.photoDim, this.camera.position);
    this.gallery.update(dt, elapsed, this.state, this.morph, this.camera);
    this.composer.render();
  };
}
