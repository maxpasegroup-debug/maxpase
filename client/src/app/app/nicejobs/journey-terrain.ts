import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { JourneyFlagState } from "./journey-flags";
import { addJourneyArchitecture } from "./journey-garden-architecture";
import { addJourneyFlags, type FlagBounds } from "./journey-garden-flags";
import { addJourneyGround } from "./journey-garden-ground";
import { journeyFlagPose, journeyOverviewPose } from "./journey-garden-camera";
import { gardenFov } from "./journey-garden-layout";
import { addJourneySakura } from "./journey-garden-sakura";
import { addJourneySky, gardenSunDirection } from "./journey-garden-sky";

export type JourneyTerrainOptions = {
  signal: AbortSignal;
  level: number;
  dark: boolean;
  states: JourneyFlagState[]; startNumber?: number;
  progress?: (number | undefined)[];
  onProject(bounds: FlagBounds[]): void;
  onError(): void;
};
export type JourneyTerrainHandle = { focus(level: number, onArrival: () => void): void; dispose(): void };

type CameraPose = ReturnType<typeof journeyFlagPose>;
type FlagFlight = {
  level: number;
  from: CameraPose;
  to: CameraPose;
  startedAt: number | null;
  landedAt: number | null;
  onArrival: (() => void) | null;
};
const flightDuration = 700;
const arrivalHold = 180;

export function buildJourneyGarden(dark: boolean, states: JourneyFlagState[], manager?: T.LoadingManager, progress?: (number | undefined)[], startNumber = 1) {
  const scene = new T.Scene();
  scene.name = "Cherry Blossom Mountain";
  scene.background = new T.Color(dark ? 0x43365f : 0xdacbd5);
  scene.fog = new T.FogExp2(dark ? 0x686ca0 : 0x9b9dd8, dark ? 0.0072 : 0.0057);
  const skyLight = new T.HemisphereLight(
    dark ? 0xc5d8ff : 0xe6efff,
    dark ? 0x634c70 : 0x776655,
    dark ? 0.84 : 0.98,
  );
  skyLight.name = "Light from the sky and ground";
  scene.add(skyLight);
  const key = new T.DirectionalLight(dark ? 0xbcceff : 0xffcc93, dark ? 1.31 : 3.4);
  key.name = dark ? "Moonlight" : "Sunlight";
  if (dark) {
    key.position.set(26, 30, 5);
    key.target.position.set(0, 1, -2);
  } else {
    key.target.position.set(2.5, 4, -4);
    key.position.copy(key.target.position).addScaledVector(gardenSunDirection, 55);
  }
  // glTF stores a directional light's orientation; Three.js uses its target.
  key.lookAt(key.target.position);
  scene.add(key, key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const shadow = key.shadow.camera;
  // At sunset the shadow camera looks almost horizontally across the staircase.
  shadow.left = dark ? -28 : -25;
  shadow.right = dark ? 28 : 26;
  shadow.top = dark ? 24 : 13;
  shadow.bottom = dark ? -22 : -10;
  shadow.near = dark ? 1 : 22;
  shadow.far = dark ? 90 : 82;
  shadow.updateProjectionMatrix();
  key.shadow.bias = dark ? -0.00034 : -0.00013;
  key.shadow.normalBias = dark ? 0.035 : 0.018;
  key.shadow.radius = dark ? 1 : 1.5;
  const fill = new T.DirectionalLight(dark ? 0xbc9cdd : 0xe3ecff, dark ? 0.65 : 0.92);
  fill.name = dark ? "Light across the ridge" : "Open sky facing the trail";
  fill.position.set(-12, 15, dark ? -23 : 18);
  fill.lookAt(fill.target.position);
  scene.add(fill);
  addJourneySky(scene, dark);
  const animateWater = addJourneyGround(scene, dark, manager);
  addJourneyArchitecture(scene, dark);
  addJourneySakura(scene, dark);
  const flags = addJourneyFlags(scene, states, progress, startNumber);
  return {
    scene,
    flags,
    animate: (time: number) => {
      animateWater(time);
      flags.animate(time);
    },
  };
}

function releaseScene(scene: T.Scene) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  scene.traverse((node) => {
    if (node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Line) {
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of list) materials.add(material);
      if (node instanceof T.InstancedMesh) node.dispose();
    }
    if (node instanceof T.DirectionalLight) node.shadow.dispose();
  });
  for (const material of materials) {
    for (const property of Object.values(material))
      if (property instanceof T.Texture) textures.add(property);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export function mountJourneyTerrain(
  canvas: HTMLCanvasElement,
  options: JourneyTerrainOptions,
): JourneyTerrainHandle {
  const { signal, dark } = options;
  signal.throwIfAborted();
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const resources: Array<() => void> = [() => {
    renderer.dispose();
    renderer.forceContextLoss();
  }];
  const cleanup = () => { while (resources.length) resources.pop()?.(); };
  try {
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = dark ? 0.98 : 0.97;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const manager = new T.LoadingManager();
    const garden = buildJourneyGarden(dark, options.states, manager, options.progress, options.startNumber);
    resources.push(() => releaseScene(garden.scene));
    const probe = new RoomEnvironment(),
      baker = new T.PMREMGenerator(renderer);
    let environment: T.WebGLRenderTarget;
    try {
      environment = baker.fromScene(probe, 0.045);
    } finally {
      baker.dispose();
      probe.dispose();
    }
    garden.scene.environment = environment.texture;
    garden.scene.environmentIntensity = dark ? 0.24 : 0.36;
    resources.push(() => environment.dispose());
    const camera = new T.PerspectiveCamera(gardenFov, 1, 0.1, 360);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false,
      visible = true,
      frame = 0,
      lastDraw = -Infinity,
      lastW = 0,
      lastH = 0,
      elapsed = 0;
    let flight: FlagFlight | undefined;
    let pausedAt: number | null = null;
    const lookAt = new T.Vector3();
    let lastSunShadow = -Infinity;
    renderer.shadowMap.needsUpdate = true;

    function draw(now: number, force = false) {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      const resized = width !== lastW || height !== lastH;
      const dt = Number.isFinite(lastDraw) ? Math.min(0.1, Math.max(0, (now - lastDraw) / 1000)) : 0;
      if (!force && !resized && Number.isFinite(lastDraw) && dt < 0.032) return;
      lastDraw = now;
      if (resized) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(2_500_000 / (width * height)));
        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        if (flight) flight.to = journeyFlagPose(garden.flags.worldBounds[flight.level], camera.aspect);
        lastW = width;
        lastH = height;
      }
      const cameraChanged = resized || force || (flight && flight.landedAt === null);
      let atFlag = false;
      if (cameraChanged) {
        if (flight) {
          flight.startedAt ??= now;
          atFlag = reduced.matches || flight.landedAt !== null || now - flight.startedAt >= flightDuration;
          const t = atFlag ? 1 : T.MathUtils.smoothstep(now - flight.startedAt, 0, flightDuration);
          camera.position.lerpVectors(flight.from.eye, flight.to.eye, t);
          lookAt.lerpVectors(flight.from.target, flight.to.target, t);
        } else {
          const overview = journeyOverviewPose(options.level, reduced.matches);
          camera.position.copy(overview.eye);
          lookAt.copy(overview.target);
        }
        camera.lookAt(lookAt);
        camera.updateMatrixWorld();
      }
      if (!reduced.matches) elapsed += dt;
      if (!reduced.matches || force) garden.animate(elapsed);
      // Update the wind-blown flag silhouettes less often than the cloth and water.
      if (!dark && elapsed - lastSunShadow >= 1 / 8) {
        renderer.shadowMap.needsUpdate = true;
        lastSunShadow = elapsed;
      }
      renderer.render(garden.scene, camera);
      if (cameraChanged) options.onProject(garden.flags.bounds(camera, width, height));
      if (flight && flight.onArrival) {
        if (flight.landedAt === null) {
          // Start the hold after the close-up is rendered, even on slow GPUs.
          if (atFlag) flight.landedAt = performance.now();
        } else if (reduced.matches || now - flight.landedAt >= arrivalHold) {
          const arrive = flight.onArrival;
          flight.onArrival = null;
          arrive();
        }
      }
    }
    function requestFrame() {
      if (!disposed && visible && !document.hidden && !frame) frame = requestAnimationFrame(tick);
    }
    function tick(time: number) {
      frame = 0;
      if (disposed || document.hidden || !visible) return;
      try {
        draw(time, reduced.matches);
      } catch {
        fail();
        return;
      }
      if (!reduced.matches || flight?.onArrival) requestFrame();
    }
    function refresh() {
      lastW = 0;
      requestFrame();
    }
    function visibility() {
      if (document.hidden || !visible) {
        pausedAt ??= performance.now();
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        if (pausedAt !== null && flight) {
          const pause = performance.now() - pausedAt;
          if (flight.startedAt !== null) flight.startedAt += pause;
          if (flight.landedAt !== null) flight.landedAt += pause;
        }
        pausedAt = null;
        lastDraw = -Infinity;
        requestFrame();
      }
    }
    manager.onLoad = refresh;
    const resize = new ResizeObserver(refresh);
    resize.observe(canvas);
    const intersection = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      visibility();
    });
    intersection.observe(canvas);
    document.addEventListener("visibilitychange", visibility);
    reduced.addEventListener("change", refresh);
    canvas.addEventListener("webglcontextlost", fail);
    function dispose() {
      if (disposed) return;
      disposed = true;
      flight = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      signal.removeEventListener("abort", dispose);
      canvas.removeEventListener("webglcontextlost", fail);
      document.removeEventListener("visibilitychange", visibility);
      reduced.removeEventListener("change", refresh);
      resize.disconnect();
      intersection.disconnect();
      manager.onLoad = () => {};
      cleanup();
    }
    function fail() {
      dispose();
      if (!signal.aborted) options.onError();
    }
    signal.addEventListener("abort", dispose, { once: true });
    try {
      draw(performance.now(), true);
      requestFrame();
    } catch (error) {
      dispose();
      throw error;
    }
    return {
      focus(level: number, onArrival: () => void) {
        const bounds = garden.flags.worldBounds[level];
        if (disposed || !bounds) return;
        flight = {
          level,
          from: { eye: camera.position.clone(), target: lookAt.clone() },
          to: journeyFlagPose(bounds, camera.aspect),
          startedAt: null, landedAt: null, onArrival,
        };
        requestFrame();
      },
      dispose,
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}
