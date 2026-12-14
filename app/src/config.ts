import type { PhotoConfigItem } from './types';

export interface AppConfig {
  title: string;
  subtitle: string;
  photos: PhotoConfigItem[];
  bgmUrl?: string;
  particleDensity: number;
}

export const DEFAULT_CONFIG: AppConfig = {
  title: 'Merry Christmas',
  subtitle: '对着摄像头比划手势，拆开属于我们的冬日星海',
  photos: [],
  bgmUrl: undefined,
  particleDensity: 1.0,
};

export const MEDIAPIPE_WASM_LOCAL = './mediapipe/wasm';
export const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';

export const MEDIAPIPE_MODEL_LOCAL = './mediapipe/hand_landmarker.task';
export const MEDIAPIPE_MODEL_CDNS = [
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
];

export function loadEffectiveConfig(): AppConfig {
  const params = new URLSearchParams(window.location.search);
  const titleParam = params.get('title')?.trim();
  const subParam = params.get('sub')?.trim();

  return {
    ...DEFAULT_CONFIG,
    title: titleParam ? titleParam.slice(0, 40) : DEFAULT_CONFIG.title,
    subtitle: subParam ? subParam.slice(0, 80) : DEFAULT_CONFIG.subtitle,
  };
}
