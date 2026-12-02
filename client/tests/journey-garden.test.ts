import { readFileSync } from "node:fs";
import { Mesh, PerspectiveCamera, Quaternion, Scene, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import {
  gardenEye,
  gardenFov,
  gardenForward,
  gardenLandings,
} from "../src/app/app/nicejobs/journey-garden-layout";
import { journeyArtSize, journeyMarkers } from "../src/app/app/nicejobs/journey-markers";
import { gardenSunDirection } from "../src/app/app/nicejobs/journey-garden-sky";
import { addJourneyFlags } from "../src/app/app/nicejobs/journey-garden-flags";

it.each([
  [1672, 941],
  [337, 190],
  [832, 468],
])("positions each modeled landing on the reference staircase at %i × %i", (w, h) => {
  const camera = new PerspectiveCamera(gardenFov, w / h, 0.1, 360);
  camera.position.copy(gardenEye);
  camera.lookAt(gardenEye.clone().add(gardenForward));
  camera.updateMatrixWorld();
  for (const [index, base] of gardenLandings.entries()) {
    const projected = base.clone().project(camera);
    const marker = journeyMarkers[index];
    expect(Math.abs(((projected.x + 1) * w) / 2 - (marker.x * w) / journeyArtSize.width)).toBeLessThan(1);
    expect(Math.abs(((1 - projected.y) * h) / 2 - (marker.baseY * h) / journeyArtSize.height)).toBeLessThan(
      1,
    );
    if (index) {
      expect(base.y).toBeGreaterThan(gardenLandings[index - 1].y);
      expect(base.z).toBeLessThan(gardenLandings[index - 1].z);
    }
  }
});

it("keeps the pole, finial and waving cloth inside each level control on mobile and desktop", () => {
  // This test projects the actual mesh vertices. Only the painted texture needs a canvas stand-in.
  const context = new Proxy({ createLinearGradient: () => ({ addColorStop: vi.fn() }) }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => undefined),
  });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  try {
    const scene = new Scene();
    const flags = addJourneyFlags(scene, ["completed", "active", "locked", "locked", "locked"]);
    scene.updateMatrixWorld(true);
    const point = new Vector3();
    for (const [width, height] of [[230, 130], [320, 180], [832, 468]]) {
      for (const delta of [-1, 0, 1, 2, 3]) {
        const camera = new PerspectiveCamera(gardenFov, width / height, 0.1, 360);
        camera.position.copy(gardenEye).add(new Vector3(delta * 0.4, delta * 0.13, -delta * 0.38));
        const focus = gardenEye.clone().addScaledVector(gardenForward, 23);
        camera.lookAt(focus.add(new Vector3(delta * 0.67, delta * 0.23, -delta * 0.18)));
        camera.updateMatrixWorld();
        const targets = flags.bounds(camera, width, height);
        const touchTargets = targets.map(bounds => {
          const controlHeight = Math.max(44, bounds.height);
          const top = bounds.top + (bounds.height - controlHeight) / 2;
          return { left: bounds.left, right: bounds.left + Math.max(44, bounds.width), top, bottom: top + controlHeight };
        });
        for (const time of [0, 1.5, 4.2]) {
          flags.animate(time);
          for (const [i, bounds] of targets.entries()) {
            let overflow = 0, intercepted = false;
            scene.getObjectByName("Level " + (i + 1))!.traverse(mesh => {
              if (!(mesh instanceof Mesh)) return;
              const positions = mesh.geometry.getAttribute("position");
              for (let v = 0; v < positions.count; v++) {
                point.fromBufferAttribute(positions, v).applyMatrix4(mesh.matrixWorld).project(camera);
                const x = (1 + point.x) * width / 2, y = (1 - point.y) * height / 2;
                overflow = Math.max(overflow, bounds.left - x, x - (bounds.left + bounds.width),
                  bounds.top - y, y - (bounds.top + bounds.height));
                if (x >= 0 && x <= width && y >= 0 && y <= height) {
                  // Later sibling controls sit above earlier ones wherever their padded targets overlap.
                  intercepted ||= touchTargets.some((b, j) =>
                    j > i && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
                }
              }
            });
            expect(overflow).toBeLessThan(0.01);
            expect(intercepted).toBe(false);
          }
        }
      }
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it("ships a self-contained GLB with geometric landmarks, textured surfaces and all five flags", () => {
  const bytes = readFileSync(
    new URL("../public/images/journey/cherry-blossom-mountain.glb", import.meta.url),
  );
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const names = gltf.nodes.map((n: { name?: string }) => n.name || "").join("\n");
  const sun = gltf.nodes.find((n: { name?: string }) => n.name === "Sunlight");
  const halo = gltf.nodes.find((n: { name?: string }) => n.name === "Setting sun and atmospheric glow");
  const toSun = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(sun.rotation));
  expect(toSun.dot(gardenSunDirection)).toBeCloseTo(1);
  expect(new Vector3().fromArray(halo.translation).sub(gardenEye).normalize().dot(toSun)).toBeCloseTo(1);
  for (const name of [/fuji/i, /torii/i, /bridge/i, /cherry/i, /stream|cascade/i]) expect(names).toMatch(name);
  for (let i = 1; i <= 5; i++) expect(names).toContain("Woven level " + i + " flag");
  expect(gltf.meshes.length).toBeGreaterThan(20);
  expect(gltf.images.length).toBeGreaterThan(4);
  expect(gltf.cameras).toHaveLength(1);
  expect(gltf.animations[0].channels).toHaveLength(5);
  expect(gltf.images.every((i: { bufferView?: number }) => typeof i.bufferView === "number")).toBe(true);
});
