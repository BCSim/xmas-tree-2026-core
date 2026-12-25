import type { HandGestureType } from '../types/xmas';

export const HAND_LANDMARKER_MODEL_URL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
export const MEDIAPIPE_WASM_URL = `${import.meta.env.BASE_URL}mediapipe/wasm`;

export const HAND_CONNECTIONS: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const GESTURE_LABELS: Record<HandGestureType, string> = {
  none: '追踪中',
  fist: '✊ 握拳 · 聚合',
  open_palm: '🖐 张开 · 散落/旋转',
  pinch: '👌 捏合 · 放大/收回',
  victory: '✌️ 比耶 · 下一张',
  point: '☝️ 指点 · 旋转视角',
};

export const TREE_BASE_Y = -3.1;
export const TREE_HEIGHT = 6.7;
export const TREE_TOP_Y = TREE_BASE_Y + TREE_HEIGHT;
export const TREE_MAX_RADIUS = 3.05;
export const TREE_PARTICLE_COUNT = 16000;
export const STARDUST_COUNT = 280;

export const CARD_WIDTH = 0.56;
export const CARD_HEIGHT = 0.68;
export const CARD_DEPTH = 0.02;
