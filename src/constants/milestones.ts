import type { HandGestureType, MilestonePreset } from '../types/xmas';

export const MAX_POLAROIDS = 30;
export const MAX_CAPTION_LENGTH = 36;
export const MAX_IMAGE_DIM = 512;

export const DEFAULT_DRIVE_FOLDER_ID = 'SOMETHING';
export const DEFAULT_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_FOLDER_ID}?usp=sharing`;

export const IDB_NAME = 'xmas_tree_2026_db_v2';
export const IDB_STORE = 'polaroids';
export const IDB_KEY = 'items_v2';
export const LEGACY_STORAGE_KEY = 'xmas_tree_2026_polaroids_v1';
export const FALLBACK_STORAGE_KEY = 'xmas_tree_2026_polaroids_v2';

export const MEDIAPIPE_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs';
// export const MEDIAPIPE_WASM_URL =
//   'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
// export const HAND_LANDMARKER_MODEL_URL =
//   'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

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
  none: '追蹤中',
  fist: '✊ 握拳 · 聚合',
  open_palm: '🖐 張開 · 散落/旋轉',
  pinch: '👌 捏合 · 放大/收回',
  victory: '✌️ 比耶 · 下一張',
  point: '☝️ 指點 · 旋轉視角',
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

export const MILESTONE_PRESETS: readonly MilestonePreset[] = [
  { id: 'm01', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p00.jpg', theme: 'visit' }, 
  { id: 'm02', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p01.jpg', theme: 'visit' }, 
  { id: 'm03', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p02.jpg', theme: 'visit' }, 
  { id: 'm04', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p03.jpg', theme: 'visit' }, 
  { id: 'm05', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p04.jpg', theme: 'visit' }, 
  { id: 'm06', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p05.jpg', theme: 'visit' }, 
  { id: 'm07', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p06.jpg', theme: 'visit' }, 
  { id: 'm08', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p07.jpg', theme: 'visit' }, 
  { id: 'm09', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p08.jpg', theme: 'visit' }, 
  { id: 'm10', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p09.jpg', theme: 'visit' }, 
  { id: 'm11', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p10.jpg', theme: 'visit' }, 
  { id: 'm12', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p11.jpg', theme: 'visit' }, 
  { id: 'm13', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p12.jpg', theme: 'visit' }, 
  { id: 'm14', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p13.jpg', theme: 'visit' }, 
  { id: 'm15', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p14.jpg', theme: 'visit' }, 
  { id: 'm16', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p15.jpg', theme: 'visit' }, 
  { id: 'm17', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p16.jpg', theme: 'visit' }, 
  { id: 'm18', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p17.jpg', theme: 'visit' }, 
  { id: 'm19', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p18.jpg', theme: 'visit' }, 
  { id: 'm20', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p19.jpg', theme: 'visit' }, 
  { id: 'm21', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p20.jpg', theme: 'visit' }, 
  { id: 'm22', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p21.jpg', theme: 'visit' }, 
  { id: 'm23', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p22.jpg', theme: 'visit' }, 
  { id: 'm24', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p23.jpg', theme: 'visit' }, 
  { id: 'm25', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p24.jpg', theme: 'visit' }, 
  { id: 'm26', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p25.jpg', theme: 'visit' }, 
  { id: 'm27', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p26.jpg', theme: 'visit' }, 
  { id: 'm28', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p27.jpg', theme: 'visit' }, 
  { id: 'm29', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p28.jpg', theme: 'visit' }, 
  { id: 'm30', dateLabel: '', defaultCaption: ' ', sourceFilename: 'p29.jpg', theme: 'visit' }, 
];