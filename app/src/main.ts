import './style.css';
import { loadEffectiveConfig } from './config';
import { ChristmasScene } from './scene/ChristmasScene';
import { createDefaultPhotoItems } from './scene/defaultCards';
import { HandTracker } from './gesture/handTracker';
import { ChristmasMusicBox } from './audio/musicBox';
import type { GestureType, PhotoItem, SceneState } from './types';

const STATE_LABELS: Record<SceneState, string> = {
  TREE: 'Aurora Tree · 圣诞树',
  SCATTER: 'Starfield · 粒子星海',
  PHOTO: 'Memory · 拾光回忆',
};

const GESTURE_LABELS: Record<GestureType, string> = {
  NONE: '移动手掌控制视角',
  FIST: '✊ 握拳 · 聚合成树',
  OPEN_PALM: '🖐️ 张掌 · 星海漫游',
  PINCH: '👌 捏合 · 放大照片',
};

function bootstrap(): void {
  const config = loadEffectiveConfig();
  const container = document.getElementById('canvas-container')!;
  const modePillText = document.getElementById('mode-pill-text')!;
  const heroTitle = document.getElementById('hero-title')!;
  const heroSubtitle = document.getElementById('hero-subtitle')!;
  const captionBar = document.getElementById('photo-caption-bar')!;
  const captionIndex = document.getElementById('caption-index')!;
  const captionText = document.getElementById('caption-text')!;
  const btnPrevPhoto = document.getElementById('btn-prev-photo')!;
  const btnNextPhoto = document.getElementById('btn-next-photo')!;
  const btnClosePhoto = document.getElementById('btn-close-photo')!;
  const guideButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.guide-item'));
  const cameraStateBadge = document.getElementById('camera-state-badge')!;
  const btnRetryCamera = document.getElementById('btn-retry-camera')!;
  const btnCamera = document.getElementById('btn-camera')!;
  const btnMusic = document.getElementById('btn-music')!;
  const btnUpload = document.getElementById('btn-upload')!;
  const photoInput = document.getElementById('photo-file-input') as HTMLInputElement;
  const btnGreeting = document.getElementById('btn-greeting')!;
  const btnFullscreen = document.getElementById('btn-fullscreen')!;
  const cameraPip = document.getElementById('camera-pip')!;
  const webcamVideo = document.getElementById('webcam-video') as HTMLVideoElement;
  const handOverlay = document.getElementById('hand-overlay') as HTMLCanvasElement;
  const pipDot = document.getElementById('pip-dot')!;
  const pipLabel = document.getElementById('pip-gesture-label')!;
  const toastEl = document.getElementById('toast')!;
  const greetingModal = document.getElementById('greeting-modal')!;
  const btnCloseModal = document.getElementById('btn-close-modal')!;
  const inputTitle = document.getElementById('input-title') as HTMLInputElement;
  const inputSubtitle = document.getElementById('input-subtitle') as HTMLInputElement;
  const btnSaveGreeting = document.getElementById('btn-save-greeting')!;
  const btnCopyLink = document.getElementById('btn-copy-link')!;

  let currentTitle = config.title;
  let currentSubtitle = config.subtitle;
  heroTitle.textContent = currentTitle;
  heroSubtitle.textContent = currentSubtitle;

  let toastTimer: number | null = null;
  function showToast(msg: string, duration = 3200): void {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), duration);
  }

  const density = window.innerWidth < 768 ? Math.min(config.particleDensity, 0.65) : config.particleDensity;
  const scene = new ChristmasScene(container, density, {
    onStateChange(state, focusedPhoto, index, total) {
      modePillText.textContent = STATE_LABELS[state];
      for (const btn of guideButtons) btn.classList.toggle('active', btn.dataset.state === state);
      if (state === 'PHOTO' && focusedPhoto) {
        captionIndex.textContent = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        captionText.textContent = focusedPhoto.caption;
        captionBar.classList.add('visible');
      } else {
        captionBar.classList.remove('visible');
      }
    },
  });

  let currentPhotos: PhotoItem[] =
    config.photos.length > 0
      ? config.photos.map((p, i) => ({ id: `cfg-${i}`, url: p.url, caption: p.caption }))
      : createDefaultPhotoItems();
  let usingDefaultCards = config.photos.length === 0;
  scene.setPhotos(currentPhotos);

  const musicBox = new ChristmasMusicBox(config.bgmUrl);
  let userPausedMusic = false;
  async function toggleMusic(forceStart = false): Promise<void> {
    if (forceStart && (musicBox.playing || userPausedMusic)) return;
    if (forceStart) {
      try { await musicBox.start(); btnMusic.classList.toggle('active', musicBox.playing); } catch { /* wait */ }
      return;
    }
    const playing = await musicBox.toggle();
    userPausedMusic = !playing;
    btnMusic.classList.toggle('active', playing);
    showToast(playing ? '圣诞八音盒已开启' : '音乐已暂停', 1800);
  }
  const unlockAudioOnce = () => { toggleMusic(true); window.removeEventListener('pointerdown', unlockAudioOnce); };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });

  let cameraBusy = false;
  let cameraCancelRequested = false;
  const handTracker = new HandTracker(webcamVideo, handOverlay, {
    onStatus(msg) { pipLabel.textContent = msg; },
    onFrame(frame) {
      pipDot.classList.toggle('detected', frame.detected);
      if (frame.detected) {
        pipLabel.textContent = GESTURE_LABELS[frame.gesture];
        scene.setHandPose(true, frame.handX, frame.handY);
      } else {
        pipLabel.textContent = '请把手伸到镜头前';
        scene.setHandPose(false, 0, 0);
      }
    },
    onStableGesture(gesture) {
      if (gesture === 'FIST') scene.setState('TREE');
      else if (gesture === 'OPEN_PALM') scene.setState('SCATTER');
      else if (gesture === 'PINCH') scene.setState('PHOTO', true);
    },
  });

  async function enableCamera(silentFail = false): Promise<void> {
    if (cameraBusy || handTracker.active) return;
    cameraBusy = true;
    cameraCancelRequested = false;
    cameraPip.classList.remove('hidden');
    btnCamera.classList.add('active');
    btnRetryCamera.classList.add('hidden');
    cameraStateBadge.textContent = '正在开启手势摄像头...';
    pipLabel.textContent = '正在开启摄像头...';
    try {
      await handTracker.start();
      if (cameraCancelRequested) { handTracker.stop(); return; }
      cameraStateBadge.textContent = '手势已开启 · 对着镜头比划下面动作';
      btnRetryCamera.classList.add('hidden');
      if (!silentFail) showToast('手势控制已开启，对着镜头比划即可互动', 3000);
    } catch (err) {
      if (cameraCancelRequested) return;
      cameraPip.classList.add('hidden');
      btnCamera.classList.remove('active');
      cameraStateBadge.textContent = '摄像头未开启（可用鼠标拖拽或点下面按钮）';
      btnRetryCamera.classList.remove('hidden');
      showToast(err instanceof Error ? err.message : '摄像头暂时无法打开', 5200);
    } finally { cameraBusy = false; }
  }

  function disableCamera(): void {
    cameraCancelRequested = true;
    handTracker.stop();
    cameraPip.classList.add('hidden');
    btnCamera.classList.remove('active');
    scene.setHandPose(false, 0, 0);
    cameraStateBadge.textContent = '手势已暂停 · 可点击下方按钮或重开摄像头';
    btnRetryCamera.classList.remove('hidden');
    showToast('已关闭摄像头', 1800);
  }

  enableCamera(true);

  function handleUploadedFiles(fileList: FileList | File[]): void {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    const uploadedItems: PhotoItem[] = files.map((file, idx) => ({
      id: `user-${Date.now()}-${idx}`,
      url: URL.createObjectURL(file),
      caption: file.name.replace(/\.[^.]+$/, ''),
    }));
    if (usingDefaultCards) {
      currentPhotos = uploadedItems;
      usingDefaultCards = false;
    } else {
      currentPhotos = [...currentPhotos, ...uploadedItems];
    }
    scene.setPhotos(currentPhotos);
    scene.setState('SCATTER');
    showToast(`已加入 ${uploadedItems.length} 张照片，捏合或点击即可放大查看`, 3000);
  }

  for (const btn of guideButtons) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.state as SceneState | undefined;
      if (target) scene.setState(target);
    });
  }
  btnRetryCamera.addEventListener('click', () => enableCamera(false));
  btnPrevPhoto.addEventListener('click', () => scene.stepPhoto(-1));
  btnNextPhoto.addEventListener('click', () => scene.stepPhoto(1));
  btnClosePhoto.addEventListener('click', () => scene.setState('SCATTER'));
  btnCamera.addEventListener('click', () => { if (handTracker.active || cameraBusy) disableCamera(); else enableCamera(false); });
  btnMusic.addEventListener('click', () => toggleMusic(false));
  btnUpload.addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', () => { if (photoInput.files?.length) { handleUploadedFiles(photoInput.files); photoInput.value = ''; } });
  window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
  window.addEventListener('dragleave', (e) => { if (e.relatedTarget === null) document.body.classList.remove('dragging'); });
  window.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); if (e.dataTransfer?.files?.length) handleUploadedFiles(e.dataTransfer.files); });
  btnGreeting.addEventListener('click', () => { inputTitle.value = currentTitle; inputSubtitle.value = currentSubtitle; greetingModal.classList.remove('hidden'); });
  btnCloseModal.addEventListener('click', () => greetingModal.classList.add('hidden'));
  greetingModal.addEventListener('click', (e) => { if (e.target === greetingModal) greetingModal.classList.add('hidden'); });
  btnSaveGreeting.addEventListener('click', () => {
    currentTitle = inputTitle.value.trim() || 'Merry Christmas';
    currentSubtitle = inputSubtitle.value.trim() || config.subtitle;
    heroTitle.textContent = currentTitle; heroSubtitle.textContent = currentSubtitle;
    greetingModal.classList.add('hidden'); showToast('祝福语已更新');
  });
  btnCopyLink.addEventListener('click', async () => {
    currentTitle = inputTitle.value.trim() || 'Merry Christmas';
    currentSubtitle = inputSubtitle.value.trim() || config.subtitle;
    heroTitle.textContent = currentTitle; heroSubtitle.textContent = currentSubtitle;
    const url = new URL(window.location.href);
    url.searchParams.set('title', currentTitle); url.searchParams.set('sub', currentSubtitle);
    try { await navigator.clipboard.writeText(url.toString()); showToast('专属祝福链接已复制，可以直接发给朋友啦'); }
    catch { window.history.replaceState(null, '', url.toString()); showToast('已更新网址参数，直接复制浏览器地址栏即可分享'); }
    greetingModal.classList.add('hidden');
  });
  btnFullscreen.addEventListener('click', async () => {
    if (!document.fullscreenElement) { try { await document.documentElement.requestFullscreen(); } catch { showToast('当前浏览器不支持全屏切换'); } }
    else await document.exitFullscreen();
  });
  window.addEventListener('keydown', (e) => {
    if (!greetingModal.classList.contains('hidden')) { if (e.key === 'Escape') greetingModal.classList.add('hidden'); return; }
    if (e.key === '1') scene.setState('TREE');
    else if (e.key === '2') scene.setState('SCATTER');
    else if (e.key === '3') scene.setState('PHOTO');
    else if (e.key === 'ArrowLeft' && scene.currentState === 'PHOTO') scene.stepPhoto(-1);
    else if (e.key === 'ArrowRight' && scene.currentState === 'PHOTO') scene.stepPhoto(1);
    else if (e.key === 'Escape' && scene.currentState === 'PHOTO') scene.setState('SCATTER');
    else if (e.key === ' ') { e.preventDefault(); scene.setState(scene.currentState === 'TREE' ? 'SCATTER' : 'TREE'); }
  });
}

bootstrap();
