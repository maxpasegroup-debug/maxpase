import { Box3, MathUtils, Vector3 } from "three";
import { gardenEye, gardenForward, gardenFov } from "./journey-garden-layout";

export function journeyOverviewPose(level: number, reducedMotion: boolean) {
  const offset = reducedMotion ? 0 : level - 1;
  const eye = gardenEye.clone().add(new Vector3(0.4, 0.13, -0.38).multiplyScalar(offset));
  const target = gardenEye.clone().addScaledVector(gardenForward, 23)
    .add(new Vector3(0.67, 0.23, -0.18).multiplyScalar(offset));
  return { eye, target };
}

export function journeyFlagPose(bounds: Box3, aspect: number) {
  const target = bounds.getCenter(new Vector3());
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const halfFov = Math.tan(MathUtils.degToRad(gardenFov * 0.5));
  // Preserve the authored view of the mountains and the front of the cloth.
  // Include the depth of the wind-blown cloth when fitting its nearest corner.
  const halfHeight = half.y * Math.abs(gardenForward.z) + half.z * Math.abs(gardenForward.y);
  const halfDepth = half.y * Math.abs(gardenForward.y) + half.z * Math.abs(gardenForward.z);
  const distance = halfDepth + Math.max(halfHeight / (0.65 * halfFov), half.x / (0.76 * aspect * halfFov));
  return { target, eye: target.clone().addScaledVector(gardenForward, -distance) };
}
