import * as THREE from "three";
import { gardenLandings, gardenPoint } from "./journey-garden-layout";

const tau = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
function smooth(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash(i: number, j = 0) {
  let n = Math.imul(i + 1771, 1597334677) ^ Math.imul(j + 313, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = smooth(0, 1, x - i),
    v = smooth(0, 1, z - j);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(i, j), hash(i + 1, j), u),
    THREE.MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), u),
    v,
  );
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const approach = gardenLandings[0].clone().add(v3(-3.2, -0.38, 3.2));
const beyondGate = gardenLandings[4].clone().add(v3(3.3, 0.31, -3.2));
const route = new THREE.CatmullRomCurve3([approach, ...gardenLandings, beyondGate], false, "centripetal");
const routeSamples = route.getPoints(100);
const channel = new THREE.CatmullRomCurve3(
  [
    v3(23, 0, -7.6),
    v3(16.1, 0, -5.6),
    v3(11.1, 0, -3.3),
    v3(9.77, 0, 0.56),
    v3(8.9, 0, 2.25),
    v3(6.45, 0, 2.52),
    v3(4.42, 0, 2.12),
    v3(3.55, 0, 2.86),
    v3(3.38, 0, 3.63),
    v3(4.1, 0, 5.5),
    v3(5.1, 0, 7.6),
    v3(2.5, 0, 12.1),
    v3(1.4, 0, 17.0),
  ],
  false,
  "centripetal",
);
export function gardenRiverPoint(t: number) {
  const p = channel.getPoint(clamp(t, 0, 1));
  p.y = 1.87 - 0.4 * t - 1.27 * smooth(0.582, 0.643, t) - 0.31 * smooth(0.78, 0.84, t);
  return p;
}
const riverSamples = Array.from({ length: 121 }, (_, i) => gardenRiverPoint(i / 120));
function nearest(samples: THREE.Vector3[], x: number, z: number) {
  let squared = Infinity,
    y = 0,
    t = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const d2 = (x - a.x - u * dx) ** 2 + (z - a.z - u * dz) ** 2;
    if (d2 < squared) {
      squared = d2;
      y = a.y + (b.y - a.y) * u;
      t = (i - 1 + u) / (samples.length - 1);
    }
  }
  return { distance: Math.sqrt(squared), y, t };
}
function riverWidth(t: number) {
  return 0.58 + 0.71 * Math.sin(t * Math.PI) ** 2 + 0.7 * smooth(0.64, 0.79, t) + 0.18 * noise(t * 22, 80);
}
export function gardenGroundHeight(x: number, z: number) {
  const trail = nearest(routeSamples, x, z),
    bank = nearest(riverSamples, x, z);
  const rough = noise(x * 0.69 + 2, z * 0.73) * 0.63 + noise(x * 2.05, z * 1.91) * 0.17;
  const valley = -4.95 + 1.05 * Math.sin(x * 0.133 + z * 0.195) + 2.65 * noise(x * 0.15, z * 0.16) + rough;
  const distance = trail.distance,
    half = 1.06 + 0.27 * noise(x * 0.6, z * 0.64);
  const ridge =
    trail.y -
    0.31 -
    0.18 * distance -
    0.37 * Math.max(0, distance - half) ** 1.19 +
    rough * smooth(0.85, 2.7, distance);
  let ground = Math.max(valley, ridge);
  // The hall and the far gate rise on their own shoulders of the same hillside.
  const hall = Math.hypot(Math.max(0, Math.abs(x + 11.89) - 2.4), Math.max(0, Math.abs(z + 1.48) - 1.78));
  ground = Math.max(ground, 2.96 - 0.57 * hall ** 1.26 + rough * smooth(0.32, 2.4, hall));
  // The pagodas occupy broad natural spurs above the valley. Level sites
  // follow the whole foundation, then taper into weathered foothills.
  const nearPagoda = Math.max(0, Math.hypot(x + 12.62, (z + 12.69) * 1.06) - 2.02);
  const farPagoda = Math.max(0, Math.hypot(x + 11.82, (z + 20.67) * 0.93) - 1.85);
  ground = Math.max(
    ground,
    3.55 - 0.46 * nearPagoda ** 1.24 + rough * smooth(0.25, 2.4, nearPagoda),
    2.83 - 0.43 * farPagoda ** 1.27 + rough * smooth(0.25, 2.4, farPagoda),
  );
  const gate = Math.hypot(Math.max(0, Math.abs(x - 16.32) - 2.0), Math.max(0, Math.abs(z + 12.04) - 1.62));
  const gx = x - 16.18,
    gz = z + 14.63;
  const shrineSeat = Math.hypot(
    Math.max(0, Math.abs(0.933 * gx + 0.361 * gz) - 3.86),
    Math.max(0, Math.abs(-0.361 * gx + 0.933 * gz) - 1.06),
  );
  const gateTerrace = Math.min(gate, shrineSeat);
  ground = Math.max(ground, 6.5 - 0.51 * gateTerrace ** 1.35 + rough * smooth(0.48, 2.7, gateTerrace));
  const bridgeBank = Math.min(Math.hypot(x - 6.6, z - 0.54), Math.hypot(x - 12.87, z - 0.54));
  ground = Math.max(ground, 2.56 - 0.46 * bridgeBank ** 1.35);
  // The water is a separate mesh above an excavated bed, with sloping banks.
  const width = riverWidth(bank.t),
    edge = bank.distance - width;
  const bed = bank.y - 0.34 + 0.17 * rough;
  const shore = bank.y + 0.19 + rough * 0.42;
  const channelFloor = THREE.MathUtils.lerp(bed, shore, smooth(-0.18, 0.52, edge));
  return THREE.MathUtils.lerp(channelFloor, ground, smooth(0.28, 2.2, edge));
}

type RGB = THREE.Color;
function tint(a: RGB, b: RGB, t: number) {
  return a.clone().lerp(b, t);
}

class Stonework {
  positions: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];
  private normal = new THREE.Vector3();
  private side = new THREE.Vector3();
  triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: RGB, center: THREE.Vector3) {
    this.normal.subVectors(b, a).cross(this.side.subVectors(c, a));
    if (this.normal.dot(this.side.subVectors(a, center)) < 0) [b, c] = [c, b];
    const { x, y, z } = this.normal;
    for (const v of [a, b, c]) {
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(Math.min(1, color.r), Math.min(1, color.g), Math.min(1, color.b));
      if (Math.abs(y) >= Math.abs(x) && Math.abs(y) > Math.abs(z)) this.uvs.push(v.x * 0.22, v.z * 0.22);
      else if (Math.abs(x) > Math.abs(z)) this.uvs.push(v.z * 0.22, v.y * 0.22);
      else this.uvs.push(v.x * 0.22, v.y * 0.22);
    }
  }
  quad(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    color: RGB,
    center: THREE.Vector3,
  ) {
    this.triangle(a, b, c, color, center);
    this.triangle(a, c, d, color, center);
  }
  mesh(material: THREE.Material, name: string) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.computeVertexNormals();
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}
function indexed(positions: number[], colors: number[], indices: number[], uvs?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  if (uvs) g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function addMountains(group: THREE.Group, dark: boolean) {
  const summit = gardenPoint(770, 111, 110);
  const stone = new THREE.Color(dark ? 0x26365c : 0x34477b);
  const gulley = new THREE.Color(dark ? 0x111a3a : 0x1b2349);
  const blueSnow = new THREE.Color(dark ? 0x50648d : 0x8094bf);
  const softSnow = new THREE.Color(dark ? 0xb1bbd6 : 0xfff1e6);
  const pos: number[] = [],
    col: number[] = [],
    ix: number[] = [];
  const rings = 54,
    slices = 144;
  for (let j = 0; j <= rings; j++) {
    const t = Math.max(0, (j - 3) / (rings - 3));
    for (let i = 0; i <= slices; i++) {
      const a = (i / slices) * tau;
      const ribs = Math.abs(
        Math.sin(22 * a + 2.2 * Math.sin(7 * a + t * 2.5) + 1.3 * Math.cos(4 * a - t * 3.2)),
      );
      const catchment = Math.sin(8 * a + 1.5 * Math.sin(4 * a + t * 2.1)) * 0.5 + 0.5;
      const crest = 1.0 + 0.18 * Math.cos(5 * a) + 0.12 * Math.sin(9 * a);
      const r = (j < 3 ? 0.05 + j * 0.8 : 2.4 + 80 * t) * (1 + 0.045 * Math.sin(a * 5 + t * 1.4));
      const px = summit.x + Math.cos(a) * r * 1.2,
        pz = summit.z + Math.sin(a) * r * 0.79;
      const irregular = noise(px * 0.32, pz * 0.36),
        grain = noise(px * 1.5, pz * 1.4);
      const fall = (35.2 * (1 - Math.exp(-2.25 * t))) / (1 - Math.exp(-2.25));
      const relief = Math.sin(Math.PI * t) ** 0.72 * (1.7 * ribs + 1.1 * catchment + 0.68 * irregular);
      const py = summit.y + crest * 0.37 - fall + relief - (j < 3 ? (3 - j) * 0.5 : 0);
      const drift = 5.55 * (1 - ribs) ** 1.6 + 4.9 * noise(px * 0.24 + 7, pz * 0.33);
      const accumulation = py - summit.y + 3.9 + drift + 2.0 * catchment + 1.3 * irregular + 1.5 * grain;
      const snowAmount = smooth(-1.15, 1.85, accumulation);
      const flank = tint(gulley, stone, clamp(0.31 + 0.49 * ribs + 0.24 * irregular, 0, 1));
      const snow = tint(
        blueSnow,
        softSnow,
        clamp(0.47 - 0.3 * Math.cos(a) + 0.19 * grain + 0.13 * ribs, 0, 1),
      );
      const color = tint(flank, snow, snowAmount);
      if (j < 2) color.multiplyScalar(0.81);
      pos.push(px, py, pz);
      col.push(color.r, color.g, color.b);
      if (i < slices && j < rings) {
        const p = j * (slices + 1) + i,
          b = p + slices + 1;
        ix.push(p, p + 1, b, b, p + 1, b + 1);
      }
    }
  }
  const mountain = new THREE.Mesh(
    indexed(pos, col, ix),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
      fog: false,
    }),
  );
  mountain.name = "Fuji · volcanic crater, radial gullies and snow tongues";
  group.add(mountain);
  for (let band = 0; band < 4; band++) {
    const points: number[] = [],
      colors: number[] = [],
      indices: number[] = [];
    const colorFar = new THREE.Color(dark ? 0x57567b : 0x9680a4),
      colorNear = new THREE.Color(dark ? 0x27374f : 0x495f78);
    const base = tint(colorFar, colorNear, band / 3);
    const z = -77 + band * 14,
      n = 207,
      rows = 17;
    const glade = new THREE.Color(dark ? 0x667496 : 0x9e9bad);
    const dell = new THREE.Color(dark ? 0x242d47 : 0x4a536d);
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= n; i++) {
        const x = -110 + (220 * i) / n,
          crest = 0.67 + 4.3 * noise(x * 0.082, band + 21) + 2.1 * noise(x * 0.29, band + 53);
        const t = j / rows,
          rz = z + 2.0 * Math.sin(x * 0.11 + band) + t * 17.4;
        const fold = noise(x * 0.113 + t * 1.4, rz * 0.13 + band * 4);
        const fluting = noise(x * 0.33 + 1.8 * fold, rz * 0.24);
        const hill = 1.35 * Math.sin(x * 0.1 + band * 2.1) + 0.54 * noise(x * 0.63, rz * 0.48);
        const h = crest - 9.1 * t + hill + Math.sin(Math.PI * t) * (fold * 4.6 + 1.1 * fluting);
        const foldLight = 0.52 * fold + 0.2 * fluting + 0.28 * noise(x * 0.84, rz * 0.69);
        const c = base
          .clone()
          .lerp(dell, 0.18 + 0.52 * (1 - foldLight) ** 1.45)
          .lerp(glade, 0.57 * foldLight ** 2);
        points.push(x, h, rz);
        colors.push(c.r, c.g, c.b);
        if (i < n && j < rows) {
          const k = j * (n + 1) + i,
            b = k + n + 1;
          indices.push(k, b, k + 1, k + 1, b, b + 1);
        }
      }
    }
    const ridge = new THREE.Mesh(
      indexed(points, colors, indices),
      new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }),
    );
    ridge.name = "Distant folded ridge " + (band + 1);
    group.add(ridge);
  }
}

function addHillside(group: THREE.Group, earth: THREE.Texture, castSunShadow: boolean) {
  const positions: number[] = [],
    colors: number[] = [],
    uvs: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const nx = 160,
    nz = 112,
    step = 0.42,
    stride = nx + 1;
  const soil = new THREE.Color(0x806c54),
    moss = new THREE.Color(0x9ba667),
    shade = new THREE.Color(0x657349);
  const h = new Float32Array(stride * (nz + 1)),
    normal: THREE.Vector3[] = [],
    color: RGB[] = [];
  const mapped = new Int32Array(h.length * 3).fill(-1);
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) h[j * stride + i] = gardenGroundHeight(-28 + i * step, -32 + j * step);
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * stride + i,
        x = -28 + i * step,
        z = -32 + j * step;
      const dx =
        (h[j * stride + Math.min(nx, i + 1)] - h[j * stride + Math.max(0, i - 1)]) /
        (i === 0 || i === nx ? step : 2 * step);
      const dz =
        (h[Math.min(nz, j + 1) * stride + i] - h[Math.max(0, j - 1) * stride + i]) /
        (j === 0 || j === nz ? step : 2 * step);
      normal[k] = v3(-dx, 1, -dz).normalize();
      const stone = smooth(0.29, 1.1, Math.hypot(dx, dz)),
        variation = noise(x * 0.54 + 68, z * 0.55);
      color[k] = tint(tint(shade, moss, variation), soil, stone * 0.82).multiplyScalar(
        1.28 + 0.21 * noise(x * 2.9, z * 2.7),
      );
    }
  // Use rock-face UVs on cliffs and ground-plane UVs on meadows, sharing
  // vertices everywhere except at projection seams so the grain stays round.
  function vertex(k: number, axis: number) {
    const key = k * 3 + axis;
    if (mapped[key] !== -1) return mapped[key];
    const x = -28 + (k % stride) * step,
      z = -32 + Math.floor(k / stride) * step,
      y = h[k];
    const n = normal[k],
      c = color[k],
      index = positions.length / 3;
    positions.push(x, y, z);
    normals.push(n.x, n.y, n.z);
    colors.push(c.r, c.g, c.b);
    const u = axis === 0 ? z : x,
      v = axis === 1 ? z : y;
    uvs.push((u * 0.95 + v * 0.22) * 0.46, (v * 0.98 - u * 0.22) * 0.46);
    mapped[key] = index;
    return index;
  }
  function face(a: number, b: number, c: number) {
    const n = normal[a].clone().add(normal[b]).add(normal[c]);
    const x = Math.abs(n.x),
      y = Math.abs(n.y),
      z = Math.abs(n.z);
    const axis = y >= x && y >= z ? 1 : x >= z ? 0 : 2;
    indices.push(vertex(a, axis), vertex(b, axis), vertex(c, axis));
  }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * stride + i,
        b = k + stride;
      face(k, b, k + 1);
      face(k + 1, b, b + 1);
    }
  const mat = new THREE.MeshStandardMaterial({ map: earth, vertexColors: true, roughness: 1 });
  mat.shadowSide = THREE.DoubleSide;
  const geometry = indexed(positions, colors, indices, uvs);
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = "Moss slopes and excavated stream bed";
  mesh.castShadow = castSunShadow;
  mesh.receiveShadow = true;
  group.add(mesh);
}

// Each individual flagstone has an underside, chipped corners, a beveled nosing,
// a weathered top and four side walls. Consecutive treads meet at actual risers.
function cutSlab(
  batch: Stonework,
  center: THREE.Vector3,
  tangent: THREE.Vector3,
  width: number,
  run: number,
  thick: number,
  seed: number,
  tintColor: RGB,
) {
  const dir = v3(tangent.x, 0, tangent.z).normalize(),
    right = v3(-dir.z, 0, dir.x);
  const w = width / 2,
    h = run / 2;
  const cuts = [
    [-0.88, -1],
    [0.7, -1],
    [0.97, -0.87],
    [1, -0.52],
    [0.99, 0.86],
    [0.82, 1],
    [-0.76, 1],
    [-1, 0.77],
    [-1, -0.76],
  ];
  const ring = (level: number, scale: number) =>
    cuts.map(([xx, zz], i) => {
      const u = (xx * w + (hash(seed, i) - 0.5) * Math.min(w * 0.054, 0.044)) * scale;
      const v = (zz * h + (hash(seed + 1, i) - 0.5) * Math.min(h * 0.061, 0.035)) * scale;
      return center
        .clone()
        .addScaledVector(right, u)
        .addScaledVector(dir, v)
        .add(v3(0, level, 0));
    });
  const low = ring(-thick, 0.98),
    body = ring(-0.045, 1.0),
    chamfer = ring(-0.009, 0.987),
    top = ring(0, 0.976);
  const core = center.clone().add(v3(0, -thick * 0.45, 0));
  const crown = center.clone().add(v3(0, 0.0025, 0));
  for (let i = 0; i < low.length; i++) {
    const n = (i + 1) % low.length,
      rough = hash(seed + 9, i);
    const side = tintColor.clone().multiplyScalar(0.72 + rough * 0.16);
    batch.quad(low[i], low[n], body[n], body[i], side, core);
    batch.quad(
      body[i],
      body[n],
      chamfer[n],
      chamfer[i],
      tintColor.clone().multiplyScalar(0.89 + rough * 0.08),
      core,
    );
    batch.quad(chamfer[i], chamfer[n], top[n], top[i], tintColor, core);
    batch.triangle(top[i], top[n], crown, tintColor.clone().multiplyScalar(0.95 + 0.065 * rough), core);
    batch.triangle(low[n], low[i], core.clone().setY(center.y - thick), side, core);
  }
}
function addStairs(group: THREE.Group, material: THREE.Material) {
  const stair = new Stonework(),
    brass = new THREE.MeshStandardMaterial({ color: 0xab7734, metalness: 0.66, roughness: 0.43 });
  const brightBrass = new THREE.MeshStandardMaterial({
    color: 0xffc95e,
    metalness: 0.44,
    roughness: 0.27,
    emissive: 0xf9af48,
    emissiveIntensity: 0.56,
  });
  const limestone = new THREE.Color().setRGB(0.42, 0.45, 0.48),
    rose = new THREE.Color().setRGB(0.54, 0.46, 0.41);
  const path = [approach, ...gardenLandings, beyondGate],
    tangents = path.map((p, i) =>
      path[Math.min(path.length - 1, i + 1)]
        .clone()
        .sub(path[Math.max(0, i - 1)])
        .setY(0)
        .normalize(),
    );
  const landingRuns = path.map((_, i) => (i === 0 || i === path.length - 1 ? 0.65 : 1.48));
  const widths = path.map((_, i) => 2.48 + 0.13 * Math.sin(i * 2.4));
  for (let i = 0; i < path.length; i++) {
    const p = path[i],
      dir = tangents[i],
      cross = v3(-dir.z, 0, dir.x);
    const col = tint(limestone, rose, hash(i, 236) * 0.48);
    // Offset the joints so the mast always sits on an unbroken top face.
    const widthsRatio = [0.25, 0.5, 0.25];
    let edge = -widths[i] / 2;
    for (let tile = 0; tile < 3; tile++) {
      const w = widths[i] * widthsRatio[tile],
        mid = edge + w / 2;
      cutSlab(
        stair,
        p.clone().addScaledVector(cross, mid),
        dir,
        w - 0.012,
        landingRuns[i],
        0.42,
        i * 13 + tile,
        col,
      );
      edge += w;
    }
    if (i > 0 && i < path.length - 1) {
      const radius = 0.72 - 0.022 * i;
      const base = new THREE.Mesh(new THREE.RingGeometry(radius - 0.04, radius + 0.048, 72), brass);
      base.name = "Patinated bronze inlay " + i;
      base.position.copy(p).y += 0.007;
      base.rotation.x = -Math.PI / 2;
      base.receiveShadow = true;
      group.add(base);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 8, 72), brightBrass);
      rim.rotation.x = -Math.PI / 2;
      rim.position.copy(p).y += 0.018;
      rim.name = "Polished landing rim " + i;
      group.add(rim);
    }
    if (i === path.length - 1) continue;
    const a = p.clone().addScaledVector(dir, landingRuns[i] * 0.445);
    const b = path[i + 1].clone().addScaledVector(tangents[i + 1], -landingRuns[i + 1] * 0.445);
    const vect = b.clone().sub(a),
      flat = v3(vect.x, 0, vect.z),
      len = flat.length();
    flat.normalize();
    const normal = v3(-flat.z, 0, flat.x);
    const count = Math.max(3, Math.ceil(len / 0.76), Math.ceil(Math.abs(vect.y) / 0.245));
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count,
        q = a.clone().lerp(b, t);
      q.y = a.y + (b.y - a.y) * ((j + 1) / (count + 1));
      const w = THREE.MathUtils.lerp(widths[i], widths[i + 1], t) * (0.93 + 0.08 * Math.sin(t * Math.PI));
      const cut = 0.31 + 0.35 * hash(i, j + 44),
        first = w * cut,
        second = w - first;
      const run = len / count + 0.035;
      cutSlab(
        stair,
        q.clone().addScaledVector(normal, -w / 2 + first / 2),
        flat,
        first - 0.012,
        run,
        0.32 + Math.abs(vect.y) / count,
        i * 1000 + j * 2,
        tint(limestone, rose, hash(j, i) * 0.47),
      );
      cutSlab(
        stair,
        q.clone().addScaledVector(normal, first / 2),
        flat,
        second - 0.012,
        run,
        0.34 + Math.abs(vect.y) / count,
        i * 1000 + j * 2 + 1,
        tint(limestone, rose, hash(i + 8, j) * 0.5),
      );
    }
  }
  group.add(stair.mesh(material, "Stone ascent · individually cut landings, treads and risers"));
}

function addOutcrops(group: THREE.Group, rockMaterial: THREE.Material, mossMaterial: THREE.Material) {
  const rocks = new Stonework(),
    moss = new Stonework();
  const graniteA = new THREE.Color().setRGB(0.22, 0.26, 0.31),
    graniteB = new THREE.Color().setRGB(0.35, 0.31, 0.27);
  const greenA = new THREE.Color(0x96a46d),
    greenB = new THREE.Color(0x63754c);
  function boulder(
    x: number,
    z: number,
    rx: number,
    rz: number,
    height: number,
    rotation: number,
    seed: number,
    wet = false,
  ) {
    const surface = gardenGroundHeight(x, z);
    const lowSide = Math.min(
      gardenGroundHeight(x - 0.62 * rx, z),
      gardenGroundHeight(x + 0.62 * rx, z),
      gardenGroundHeight(x, z - 0.62 * rz),
      gardenGroundHeight(x, z + 0.62 * rz),
    );
    const center = v3(
      x,
      surface - height * 0.19 - Math.min(0.57 * height, 0.66 * Math.max(0, surface - lowSide)),
      z,
    );
    const base = tint(graniteA, graniteB, hash(seed, 39));
    if (wet) base.multiplyScalar(0.77);
    const m = tint(greenA, greenB, hash(seed, 352));
    const sides = rx + rz > 1.25 ? 11 : 7;
    const profile = [
      [-0.65, 0.51],
      [-0.26, 0.94],
      [0.12, 1],
      [0.46, 0.86],
      [0.68, 0.6],
      [0.79, 0.22],
    ];
    const skew = (hash(seed, 27) - 0.5) * 0.31;
    const contour = Array.from({ length: sides }, (_, j) => ({
      angle: (tau * (j + 0.17 * (hash(seed, j) - 0.5))) / sides,
      radius: 0.82 + 0.28 * hash(seed + 59, j),
      fault: (hash(seed + 212, j) - 0.5) * 0.19,
    }));
    const bands = profile.map(([y, r], k) =>
      contour.map(({ angle, radius, fault }, j) => {
        const a = angle + skew * y,
          scale = r * radius * (0.94 + 0.12 * hash(seed + k, j + 14));
        const vx = rx * scale * Math.cos(a),
          vz = rz * scale * Math.sin(a);
        return v3(
          x + vx * Math.cos(rotation) - vz * Math.sin(rotation) + y * rx * skew,
          center.y + height * (y + fault * (k < 2 ? 0.3 : 1) + 0.052 * (hash(seed + k * 11, j) - 0.5)),
          z + vx * Math.sin(rotation) + vz * Math.cos(rotation),
        );
      }),
    );
    for (let k = 1; k < bands.length; k++)
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const color = base.clone().multiplyScalar(0.84 + 0.15 * hash(seed + i, k) + 0.065 * k);
        rocks.quad(bands[k - 1][i], bands[k - 1][j], bands[k][j], bands[k][i], color, center);
        if (
          k >= 4 &&
          !wet &&
          hash(seed + 93, i) > 0.22 &&
          hash(seed + 14, k * 17 + i) > (k === 4 ? 0.49 : 0.12)
        ) {
          const shift = v3(0, 0.009 * height + 0.002, 0);
          moss.quad(
            bands[k - 1][i].clone().add(shift),
            bands[k - 1][j].clone().add(shift),
            bands[k][j].clone().add(shift),
            bands[k][i].clone().add(shift),
            m.clone().multiplyScalar(0.76 + 0.33 * hash(seed + 301, i)),
            center,
          );
        }
      }
    const apex = v3(x + rx * skew, center.y + 0.81 * height, z);
    const top = bands[bands.length - 1],
      foot = bands[0];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      rocks.triangle(top[i], top[j], apex, base, center);
      rocks.triangle(foot[i], foot[j], center.clone().setY(center.y - 0.7 * height), base, center);
    }
  }
  // Interlocking blocks buttress each edge of the rising stair, rooted into
  // the hillside with just the weathered shoulder and moss-covered crown exposed.
  for (let i = 0; i < 82; i++) {
    const t = (i + 0.37) / 82,
      p = route.getPoint(t),
      tangent = route.getTangent(t);
    const side = i % 2 ? 1 : -1,
      off = 1.55 + hash(i, 33) * 0.68;
    const x = p.x - tangent.z * side * off,
      z = p.z + tangent.x * side * off;
    const r = 0.36 + hash(i, 663) * 0.7;
    boulder(
      x,
      z,
      r,
      r * (0.57 + 0.4 * hash(i, 36)),
      r * (0.72 + 0.53 * hash(i, 35)),
      Math.atan2(tangent.z, tangent.x),
      i + 330,
    );
  }
  for (let i = 0; i < 135; i++) {
    const t = (i + hash(i, 14)) / 135,
      p = gardenRiverPoint(t),
      d = channel.getTangent(t);
    const side = i % 2 ? 1 : -1,
      width = riverWidth(t);
    const off = width * (0.68 + 0.85 * hash(i, 41)),
      r = 0.12 + hash(i, 83) ** 2 * 0.94;
    boulder(
      p.x - d.z * side * off,
      p.z + d.x * side * off,
      r,
      r * (0.61 + 0.52 * hash(i, 84)),
      r * (0.72 + 0.7 * hash(i, 75)),
      hash(i, 773) * tau,
      i + 550,
      off < width * 0.98,
    );
  }
  for (let i = 0; i < 175; i++) {
    const x = -16 + 37 * hash(i, 913),
      z = -12 + 23 * hash(i, 573);
    if (nearest(routeSamples, x, z).distance < 1.76 || nearest(riverSamples, x, z).distance < 1.9)
      continue;
    if (Math.abs(x + 11.89) < 3.1 && Math.abs(z + 1.48) < 2.36) continue;
    if (Math.abs(x - 14.9) < 3.2 && Math.abs(z + 11.5) < 2.1) continue;
    const r = 0.14 + 1.04 * hash(i, 377) ** 2;
    boulder(x, z, r, 0.72 * r, r * (0.74 + 0.48 * hash(i, 54)), hash(i, 44) * tau, i + 751);
  }
  group.add(rocks.mesh(rockMaterial, "Stream boulders and cliff retaining stones"));
  group.add(moss.mesh(mossMaterial, "Moss growing across upper rock faces"));
}

function addUnderstory(group: THREE.Group) {
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const dark = new THREE.Color(0x3c583d),
    green = new THREE.Color(0x80974f);
  const straw = new THREE.Color(0xb4ac70);
  function blade(base: THREE.Vector3, direction: number, height: number, width: number, seed: number) {
    const start = pos.length / 3,
      dx = Math.cos(direction),
      dz = Math.sin(direction);
    const curl = height * (0.38 + hash(seed, 71) * 0.52);
    const middle = base.clone().add(v3(dx * curl * 0.36, height * 0.65, dz * curl * 0.36));
    const tip = base.clone().add(v3(dx * curl, height, dz * curl));
    const foliage = tint(green, straw, hash(seed, 82) ** 2 * 0.67);
    for (const [p, c, w] of [
      [base, dark, width * 0.57],
      [middle, foliage, width],
    ] as const) {
      for (const side of [-1, 1]) {
        pos.push(p.x - side * dz * w, p.y, p.z + side * dx * w);
        colors.push(c.r, c.g, c.b);
      }
    }
    pos.push(tip.x, tip.y, tip.z);
    colors.push(foliage.r, foliage.g, foliage.b);
    indices.push(
      start,
      start + 1,
      start + 2,
      start + 1,
      start + 3,
      start + 2,
      start + 2,
      start + 3,
      start + 4,
    );
  }
  for (let patch = 0; patch < 245; patch++) {
    const t = hash(patch, 984),
      sign = patch % 2 ? 1 : -1;
    const onTrail = patch < 121,
      p = onTrail ? route.getPoint(t) : gardenRiverPoint(t);
    const tangent = onTrail ? route.getTangent(t) : channel.getTangent(t);
    const offset = onTrail ? 1.67 + hash(patch, 29) * 1.34 : riverWidth(t) + 0.43 + hash(patch, 52) * 1.24;
    const x = p.x - tangent.z * offset * sign,
      z = p.z + tangent.x * offset * sign;
    for (let j = 0; j < 4; j++) {
      const seed = patch * 41 + j,
        px = x + (hash(seed, 721) - 0.5) * 0.69,
        pz = z + (hash(seed, 339) - 0.5) * 0.65;
      const base = v3(px, gardenGroundHeight(px, pz) - 0.039, pz);
      const growth = 0.16 + 0.26 * hash(seed, 20);
      for (let i = 0; i < 6; i++) {
        const angle = ((i + hash(seed, i) * 0.72) * tau) / 6;
        blade(
          base,
          angle,
          growth * (0.57 + 0.61 * hash(seed + 80, i)),
          0.013 + 0.011 * hash(seed + 918, i),
          seed + i,
        );
      }
    }
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    side: THREE.DoubleSide,
  });
  const grass = new THREE.Mesh(indexed(pos, colors, indices), material);
  grass.name = "Tufted sedges on the riverbanks and trail shoulders";
  grass.receiveShadow = true;
  group.add(grass);
}

function flowTexture(normal: boolean) {
  const size = 128,
    data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (tau * i) / size,
        v = (tau * j) / size,
        ix = (j * size + i) * 4;
      const a = Math.cos(3 * u + 2 * v + 0.59 * Math.sin(4 * v)),
        b = Math.cos(7 * u - 5 * v + 0.88 * Math.sin(2 * u + v));
      const c = Math.cos(2 * u - 8 * v + 0.57 * Math.sin(4 * u + v)),
        e = Math.cos(11 * u + 9 * v + 0.73 * Math.cos(3 * v));
      if (normal) {
        const x = a * 0.37 + b * 0.21 + e * 0.09,
          y = c * 0.39 + a * 0.12 + b * 0.12,
          length = Math.hypot(x, y, 1);
        data[ix] = Math.round(127.5 + (127.5 * x) / length);
        data[ix + 1] = Math.round(127.5 + (127.5 * y) / length);
        data[ix + 2] = Math.round(127.5 + 127.5 / length);
      } else {
        const light = clamp(0.46 + 0.24 * a + 0.24 * b + 0.12 * c + 0.14 * e, 0, 1);
        data[ix] = data[ix + 1] = data[ix + 2] = Math.round(255 * light);
      }
      data[ix + 3] = 255;
    }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
function addWater(group: THREE.Group, dark: boolean) {
  const normal = flowTexture(true),
    sparkle = flowTexture(false);
  const cols = 14,
    rows = 240,
    pos: number[] = [],
    col: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  const shallow = new THREE.Color(dark ? 0x659c9a : 0x9ccac1),
    deep = new THREE.Color(dark ? 0x254464 : 0x447993);
  function point(t: number, lateral: number, lift = 0) {
    const p = gardenRiverPoint(t),
      dir = channel.getTangent(t),
      width = riverWidth(t);
    const w = width * lateral * (0.97 + 0.055 * noise(t * 49, lateral * 1.3));
    p.x -= dir.z * w;
    p.z += dir.x * w;
    p.y +=
      lift +
      0.014 * Math.sin(14 * lateral + 63 * t) * Math.sin(t * Math.PI) +
      0.021 * Math.cos(17 * t + 3 * lateral);
    return p;
  }
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const t = j / rows,
        across = (2 * i) / cols - 1,
        p = point(t, across);
      const clear = 0.24 + 0.52 * Math.abs(across) ** 1.5 + 0.17 * noise(t * 25, across * 2);
      const color = tint(deep, shallow, clear);
      pos.push(p.x, p.y, p.z);
      col.push(color.r, color.g, color.b);
      uv.push(1.12 * across + 0.12 * Math.sin(t * 19), t * 14);
      if (i < cols && j < rows) {
        const k = j * (cols + 1) + i,
          c = k + cols + 1;
        indices.push(k, c, k + 1, k + 1, c, c + 1);
      }
    }
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.38, 0.38),
    metalness: 0.13,
    roughness: 0.23,
    clearcoat: 0.58,
    clearcoatRoughness: 0.18,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.91,
    emissive: dark ? 0x16384a : 0x285568,
    emissiveIntensity: 0.21,
  });
  const water = new THREE.Mesh(indexed(pos, col, indices, uv), material);
  water.name = "Stream · pool, descending channel and rock lip";
  water.receiveShadow = true;
  group.add(water);
  const fp: number[] = [],
    fc: number[] = [],
    fi: number[] = [],
    ft: number[] = [];
  const white = new THREE.Color(dark ? 0xc3d9ec : 0xfffcf5),
    blue = new THREE.Color(dark ? 0x577ca4 : 0x96c2d9);
  function ribbon(start: number, end: number, cross: number, width: number, seed: number) {
    const count = 14,
      base = fp.length / 3;
    for (let j = 0; j <= count; j++) {
      const k = j / count,
        t = start + (end - start) * k;
      const center = cross + 0.024 * Math.sin(9 * k + seed),
        span = width * (0.08 + 0.92 * Math.sin(k * Math.PI) ** 0.65);
      for (const side of [-1, 1]) {
        const offset = center + side * span,
          p = point(t, offset, 0.017 + 0.012 * hash(seed, j));
        const c = tint(blue, white, 0.25 + 0.53 * k + 0.21 * hash(seed, j));
        fp.push(p.x, p.y, p.z);
        fc.push(c.r, c.g, c.b);
        ft.push(0.25 * seed + side * 0.17, k * 3.6);
      }
      if (j < count) {
        const a = base + j * 2;
        fi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  for (let i = 0; i < 69; i++) {
    const side = -0.95 + (1.9 * (i + hash(i, 522))) / 69;
    ribbon(
      0.572 + hash(i, 524) * 0.027,
      0.643 + hash(i, 525) * 0.032,
      side,
      0.008 + 0.02 * hash(i, 526),
      i,
    );
  }
  for (let i = 0; i < 26; i++)
    ribbon(
      0.781 + hash(i, 620) * 0.017,
      0.831 + hash(i, 621) * 0.026,
      hash(i, 618) * 1.87 - 0.935,
      0.008 + 0.017 * hash(i, 622),
      i + 70,
    );
  for (let i = 0; i < 52; i++) {
    const t = 0.08 + 0.86 * hash(i, 71);
    ribbon(
      t,
      Math.min(0.99, t + 0.007 + 0.008 * hash(i, 42)),
      0.91 * (2 * hash(i, 19) - 1),
      0.007 + 0.011 * hash(i, 489),
      i + 97,
    );
  }
  const foam = new THREE.Mesh(
    indexed(fp, fc, fi, ft),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      alphaMap: sparkle,
      transparent: true,
      opacity: dark ? 0.67 : 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  foam.name = "Dimensional cascade and broken foam streaks";
  foam.renderOrder = 3;
  group.add(foam);
  return (elapsed: number) => {
    normal.offset.set(0.015 * Math.sin(elapsed * 0.19), -elapsed * 0.053);
    sparkle.offset.y = -elapsed * 0.72;
  };
}

/** Scanned mineral grain for treads and rocks; the model itself is fully volumetric. */
export function addJourneyGround(scene: THREE.Scene, dark: boolean, manager?: THREE.LoadingManager) {
  const loader = new THREE.TextureLoader(manager);
  function localTexture(url: string, color: boolean) {
    const texture = loader.load(url);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }
  const group = new THREE.Group();
  group.name = "Mount Fuji foothills";
  scene.add(group);
  const earth = localTexture("/images/journey/woodland-ground.webp", true);
  // Scanned CC0 stone from https://polyhaven.com/a/aerial_rocks_02, with a neutralized albedo.
  const mineral = localTexture("/images/journey/garden-granite.webp", true);
  const normal = localTexture("/images/journey/garden-granite-normal.webp", false);
  const rock = new THREE.MeshStandardMaterial({
    map: mineral,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.52, 0.52),
    vertexColors: true,
    roughness: 0.89,
  });
  rock.name = "Weathered andesite";
  const steps = rock.clone();
  steps.name = "Dressed granite";
  steps.normalScale.set(0.26, 0.26);
  steps.roughness = 0.77;
  const moss = new THREE.MeshStandardMaterial({ map: earth, vertexColors: true, roughness: 1 });
  moss.name = "Living rock moss";
  addMountains(group, dark);
  addHillside(group, earth, !dark);
  addStairs(group, steps);
  addOutcrops(group, rock, moss);
  addUnderstory(group);
  return addWater(group, dark);
}
