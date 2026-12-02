import { Vector3 } from "three";
import { journeyArtSize, journeyMarkers } from "./journey-markers";

export const gardenFov = 43;
export const gardenEye = new Vector3(0, 8, 19);
const pitch = (8.5 * Math.PI) / 180;
export const gardenForward = new Vector3(0, -Math.sin(pitch), -Math.cos(pitch));
const up = new Vector3(0, Math.cos(pitch), -Math.sin(pitch));
const halfHeight = Math.tan((gardenFov * Math.PI) / 360);
const aspect = journeyArtSize.width / journeyArtSize.height;

/** Place a landmark from its coordinates in the reference and its chosen distance along the view. */
export function gardenPoint(x: number, y: number, depth: number) {
  return gardenEye
    .clone()
    .addScaledVector(gardenForward, depth)
    .addScaledVector(up, (1 - (2 * y) / journeyArtSize.height) * halfHeight * depth)
    .add(new Vector3(((2 * x) / journeyArtSize.width - 1) * halfHeight * aspect * depth, 0, 0));
}

const depths = [13.4, 16.5, 20, 24, 29.5];
export const gardenLandings = journeyMarkers.map(({ x, baseY }, i) => gardenPoint(x, baseY, depths[i]));
