import { PerspectiveCamera, Scene, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { journeyFlagPose, journeyOverviewPose } from "../src/app/app/nicejobs/journey-garden-camera";
import { addJourneyFlags, projectFlagBounds } from "../src/app/app/nicejobs/journey-garden-flags";
import { gardenFov } from "../src/app/app/nicejobs/journey-garden-layout";

function cameraFor(pose: ReturnType<typeof journeyFlagPose>, aspect: number) {
  const camera = new PerspectiveCamera(gardenFov, aspect, 0.1, 360);
  camera.position.copy(pose.eye);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld();
  return camera;
}

describe("journey flag close-ups", () => {
  let flags: ReturnType<typeof addJourneyFlags>;
  beforeAll(() => {
    // The cloth artwork needs a 2D drawing surface. The actual pole, cloth and
    // their projection below all use the same Three.js geometry as the browser.
    const paint = vi.fn();
    const context = {
      createLinearGradient: () => ({ addColorStop: paint }), fillRect: paint,
      beginPath: paint, roundRect: paint, fill: paint, fillText: paint, arc: paint,
      moveTo: paint, lineTo: paint, stroke: paint,
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
    try {
      flags = addJourneyFlags(new Scene(), ["completed", "active", "locked", "locked", "locked"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([[1000, 563], [320, 180], [320, 480]])(
    "centers and enlarges all five standards at %i × %i while keeping their hardware and cloth visible",
    (w, h) => {
      const aspect = w / h;
      const overview = cameraFor(journeyOverviewPose(1, false), aspect);
      for (const [index, world] of flags.worldBounds.entries()) {
        const pose = journeyFlagPose(world, aspect);
        const camera = cameraFor(pose, aspect);
        const box = flags.bounds(camera, w, h)[index];
        expect(box.visible).toBe(true);
        expect(box.left).toBeGreaterThan(0.06 * w);
        expect(box.top).toBeGreaterThan(0.06 * h);
        expect(box.left + box.width).toBeLessThan(0.94 * w);
        expect(box.top + box.height).toBeLessThan(0.94 * h);
        expect(Math.abs(box.left + box.width / 2 - w / 2)).toBeLessThan(0.035 * w);
        expect(Math.abs(box.top + box.height / 2 - h / 2)).toBeLessThan(0.035 * h);
        expect(Math.max(box.width / w, box.height / h)).toBeGreaterThan(0.53);
        expect(camera.position.distanceTo(pose.target)).toBeLessThan(overview.position.distanceTo(pose.target));
      }
    },
  );

  it("keeps partially visible overlays aligned and removes targets outside the view or crossing the camera", () => {
    const camera = new PerspectiveCamera(90, 1, 0.1, 360);
    const bounds = (first: Vector3, last: Vector3) => projectFlagBounds([first, last], camera, 200, 200);
    const edge = bounds(new Vector3(0.5, -0.25, -1), new Vector3(1.4, 0.25, -1));
    expect(edge.visible).toBe(true);
    expect(edge.left + edge.width).toBeGreaterThan(200);
    expect(bounds(new Vector3(-2, 0, -1), new Vector3(-1.5, 0.5, -1)).visible).toBe(false);
    expect(bounds(new Vector3(0, 0, -1), new Vector3(0.1, 0.5, -0.05)).visible).toBe(false);
    expect(bounds(new Vector3(0, 0, 1), new Vector3(0.1, 0.5, 2)).visible).toBe(false);
  });
});
