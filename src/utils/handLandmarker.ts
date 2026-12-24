import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { HAND_LANDMARKER_MODEL_URL, MEDIAPIPE_WASM_URL } from '../constants/milestones';

async function createHandLandmarker(): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

  const createWithDelegate = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: HAND_LANDMARKER_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.5,
    });

  try {
    return await createWithDelegate('GPU');
  } catch (gpuErr) {
    console.warn('GPU 手勢模型初始化失敗，改用 CPU:', gpuErr);
    return createWithDelegate('CPU');
  }
}

let pending: Promise<HandLandmarker> | null = null;

/**
 * The page's one hand model. It is loaded once and kept, so turning the camera
 * off and on does not load it again. A failed load is retried on the next call.
 */
export function loadHandLandmarker(): Promise<HandLandmarker> {
  pending ??= createHandLandmarker().catch((err: unknown) => {
    pending = null;
    throw err;
  });
  return pending;
}

/** Loads the model ahead of time, if this browser can use a camera at all. */
export function preloadHandLandmarker(): void {
  if (!navigator.mediaDevices?.getUserMedia) return;
  loadHandLandmarker().catch((err: unknown) => console.warn('手勢模型預先載入失敗:', err));
}
