export type SceneState = 'TREE' | 'SCATTER' | 'PHOTO';

export type GestureType = 'NONE' | 'FIST' | 'OPEN_PALM' | 'PINCH';

export interface PhotoConfigItem {
  url: string;
  caption: string;
}

export interface PhotoItem {
  id: string;
  url: string;
  caption: string;
}

export interface HandTrackingFrame {
  detected: boolean;
  gesture: GestureType;
  handX: number;
  handY: number;
  pinchRatio: number;
}
