import * as T from "three";
import { gardenEye, gardenFov, gardenForward, gardenLandings } from "./journey-garden-layout";
import { journeyArtSize, journeyMarkers } from "./journey-markers";
import type { JourneyFlagState } from "./journey-flags";

function embroideredCloth(level: number, state: JourneyFlagState, progress?:number) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 576;
  const c = canvas.getContext("2d")!;
  const colors = {
    completed: ["#e8dce6", "#fff9fb", "#c9c0d3"],
    active: ["#5b198d", "#963ccd", "#3c0d6a"],
    available: ["#3b497d", "#5074a5", "#283565"],
    locked: ["#514e60", "#797682", "#43414f"],
  }[state];
  const dye = c.createLinearGradient(0, 0, canvas.width, canvas.height);
  dye.addColorStop(0, colors[0]);
  dye.addColorStop(0.42, colors[1]);
  dye.addColorStop(1, colors[2]);
  c.fillStyle = dye;
  c.fillRect(0, 0, 768, 576);
  c.strokeStyle = "#ffffff11";
  c.lineWidth = 1;
  c.beginPath();
  for (let y = 0; y < 576; y += 3) {
    c.moveTo(0, y);
    c.lineTo(768, y - 1);
  }
  for (let x = 0; x < 768; x += 5) {
    c.moveTo(x, 0);
    c.lineTo(x + 3, 576);
  }
  c.stroke();
  if (state === "completed") {
    c.fillStyle = "#b11523";
    c.beginPath();
    c.roundRect(147, 97, 474, 159, 80);
    c.fill();
  }
  c.font = "bold 110px system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#fffaf5";
  c.fillText("Level " + level, 384, 180);
  c.beginPath();
  c.arc(384, 359, 85, 0, Math.PI * 2);
  c.fillStyle = state === "completed" ? "#249438" : state === "locked" ? "#484452" : "#42136d";
  c.fill();
  c.fillStyle = "#fffaf5";
  c.strokeStyle = "#fffaf5";
  c.lineCap = "round";
  c.lineJoin = "round";
  if (state === "completed") {
    c.lineWidth = 18;
    c.beginPath();
    c.moveTo(339, 359);
    c.lineTo(372, 391);
    c.lineTo(431, 326);
    c.stroke();
  } else if (state === "locked") {
    c.lineWidth = 10;
    c.beginPath();
    c.arc(384, 341, 23, Math.PI, 0);
    c.lineTo(407, 355);
    c.moveTo(361, 341);
    c.lineTo(361, 355);
    c.stroke();
    c.beginPath();
    c.roundRect(346, 349, 76, 56, 10);
    c.fill();
    c.fillStyle = "#49424f";
    c.beginPath();
    c.arc(384, 371, 7, 0, Math.PI * 2);
    c.fill();
    c.fillRect(381, 371, 6, 14);
  } else if (state === "active" && progress !== undefined) {
    const percent = Math.min(100,Math.max(0,Math.round(progress)));
    const top = -Math.PI / 2;
    c.lineWidth = 13;
    c.strokeStyle = "#d8afff66";
    c.beginPath();
    c.arc(384,359,90,0,2*Math.PI);
    c.stroke();
    if (percent > 0) {
      c.strokeStyle = "#fff3dc";
      c.beginPath();
      c.arc(384,359,90,top,top + Math.PI*2*percent/100);
      c.stroke();
    }
    c.font = "bold 52px system-ui, sans-serif";
    c.fillText(percent+"%",384,362);
  } else {
    c.font = "bold 111px system-ui, sans-serif";
    c.fillText(String(level), 384, 363);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export type FlagBounds = { left: number; top: number; width: number; height: number; visible: boolean };
const wind = { lift: 0.044, sag: 0.042, ripple: 0.094, swell: 0.121 };

export function projectFlagBounds(corners: T.Vector3[], camera: T.PerspectiveCamera, w: number, h: number): FlagBounds {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const point = new T.Vector3();
  for (const corner of corners) {
    point.copy(corner).applyMatrix4(camera.matrixWorldInverse);
    // A pole passing the camera must not produce an inverted, screen-sized button.
    if (point.z >= -camera.near) return { left: 0, top: 0, width: 0, height: 0, visible: false };
    point.applyMatrix4(camera.projectionMatrix);
    const x = (1 + point.x) * w * 0.5, y = (1 - point.y) * h * 0.5;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  // The stage clips partially visible controls. Retaining the full rectangle keeps
  // the mobile touch target aligned with its pole at the edges of the overview.
  return { left, top, width: right - left, height: bottom - top,
    visible: right > 0 && left < w && bottom > 0 && top < h };
}

export function addJourneyFlags(scene: T.Scene, states: JourneyFlagState[], progress: (number | undefined)[] = [], startNumber = 1) {
  const metal = new T.MeshStandardMaterial({ color: 0xffc45b, metalness: 0.74, roughness: 0.28 });
  const bronze = new T.MeshStandardMaterial({ color: 0x98612c, metalness: 0.68, roughness: 0.38 });
  const radius = Math.tan((gardenFov * Math.PI) / 360);
  const horizontal = Math.hypot(gardenForward.x, gardenForward.z);
  const group = new T.Group();
  group.name = "Milestone standards";
  scene.add(group);
  const standards = gardenLandings.slice(0, states.length).map((base, i) => {
    const marker = journeyMarkers[i];
    const pole = new T.Group();
    pole.name = "Level " + (i + 1);
    pole.position.copy(base);
    group.add(pole);
    const depth = base.clone().sub(gardenEye).dot(gardenForward);
    const topNdc = 1 - (2 * marker.tipY) / journeyArtSize.height;
    const poleHeight =
      ((marker.baseY - marker.tipY) * 2 * radius * depth) /
      journeyArtSize.height /
      (horizontal - topNdc * radius * gardenForward.y);
    const clothDepth = depth + gardenForward.y * poleHeight;
    const width = (marker.clothWidth * 2 * radius * clothDepth) / journeyArtSize.height;
    const height = (width * marker.clothHeight) / marker.clothWidth;
    const r = width * 0.023;
    function part(geometry: T.BufferGeometry, material: T.Material, y: number, name: string) {
      const m = new T.Mesh(geometry, material);
      m.position.y = y;
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      pole.add(m);
      return m;
    }
    part(new T.CylinderGeometry(r * 0.72, r, poleHeight, 20), metal, poleHeight / 2, "Brass shaft");
    for (const y of [0.045, 0.12, poleHeight * 0.37, poleHeight - 0.11])
      part(new T.CylinderGeometry(r * 1.24, r * 1.21, r * 0.67, 20), bronze, y, "Turned collar");
    part(new T.CylinderGeometry(r * 2.0, r * 2.9, r * 0.9, 24), metal, r * 0.45, "Pole socket");
    part(new T.SphereGeometry(r * 1.82, 18, 12), metal, poleHeight, "Gilt finial");
    const standardBounds = new T.Box3().setFromObject(pole);
    const cols = 28,
      rows = 13;
    const geometry = new T.PlaneGeometry(width, height, cols, rows);
    geometry.translate(width / 2, -height / 2, 0);
    const original = geometry.getAttribute("position").array.slice();
    const weave = embroideredCloth(i + startNumber, states[i], progress[i]);
    const material = new T.MeshStandardMaterial({
      map: weave,
      side: T.DoubleSide,
      roughness: 0.9,
      metalness: 0,
      emissive: 0xf5eaff,
      emissiveMap: weave,
      emissiveIntensity: 0.21,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "Woven level " + (i + 1) + " flag";
    mesh.position.set(r * 0.82, poleHeight - r * 0.95, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pole.add(mesh);
    const positions = geometry.getAttribute("position");
    if (positions instanceof T.BufferAttribute) positions.setUsage(T.DynamicDrawUsage);
    function wave(time: number) {
      for (let j = 0; j < positions.count; j++) {
        const x = original[j * 3],
          y = original[j * 3 + 1],
          u = x / width,
          v = -y / height;
        const ripple = Math.sin(8.4 * u + 1.7 * v - time * 1.9 + i * 0.83);
        const swell = Math.sin(3.9 * u - 1.2 * v - time * 0.95 + i * 0.63);
        positions.setXYZ(
          j,
          x * (1 - 0.028 * u - 0.055 * u ** 4 * Math.sin(Math.PI * v)),
          y + height * u * (wind.lift * Math.sin(u * 7 - time * 0.95 + i) - wind.sag * u),
          width * u * (wind.ripple * ripple + wind.swell * swell),
        );
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    }
    wave(i * 0.3);
    // Include the gold hardware and the full sweep of the cloth so the hit area stays stable in the wind.
    const windDepth = width * (wind.ripple + wind.swell);
    const clothEnvelope = new T.Box3(
      new T.Vector3(0, -height * (1 + wind.lift + wind.sag), -windDepth),
      new T.Vector3(width, height * wind.lift, windDepth),
    );
    mesh.updateWorldMatrix(true, false);
    standardBounds.union(clothEnvelope.applyMatrix4(mesh.matrixWorld));
    const corners: T.Vector3[] = [];
    const { min, max } = standardBounds;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) corners.push(new T.Vector3(x, y, z));
    return { bounds: standardBounds, corners, wave };
  });
  return {
    worldBounds: standards.map(standard => standard.bounds),
    animate(time: number) {
      for (const standard of standards) standard.wave(time);
    },
    bounds(camera: T.PerspectiveCamera, w: number, h: number): FlagBounds[] {
      return standards.map(({ corners }) => projectFlagBounds(corners, camera, w, h));
    },
  };
}
