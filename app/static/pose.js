// Finds a body in the webcam picture. Runs in the browser; no video is uploaded.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let landmarker;

export function loadPose() {
  landmarker ??= create().catch(error => {
    landmarker = undefined; // let the next click try again
    throw error;
  });
  return landmarker;
}

// Whether to also mark which pixels are the player, for a background. It costs time, so only when asked.
let cutting = false;
export async function cutOut(on) {
  const model = await loadPose();
  if (cutting === on) return;
  await model.setOptions({ outputSegmentationMasks: on });
  cutting = on;
}

async function create() {
  const { FilesetResolver, PoseLandmarker } = await import(`${CDN}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const options = delegate => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  try {
    return await PoseLandmarker.createFromOptions(files, options('GPU'));
  } catch {
    return PoseLandmarker.createFromOptions(files, options('CPU'));
  }
}
