import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, MeshStandardMaterial,
  Object3D, RepeatWrapping, SRGBColorSpace, Vector3, type Scene
} from "three";
import { gardenPoint } from "./journey-garden-layout";
import { gardenGroundHeight } from "./journey-garden-ground";

type Point = readonly [x: number, y: number, depth: number];
type Flower = { point: Vector3; size: number; tilt: number; turn: number; roll: number; tone: number };
type Wood = { positions: number[]; normals: number[]; colors: number[]; uv: number[]; indices: number[] };
type Ink = readonly [number, number, number];

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function colorTexture(pixels: Uint8Array, width: number, height: number) {
  const texture = new DataTexture(pixels, width, height);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function cherryBark() {
  const width = 128, height = 256, pixels = new Uint8Array(width * height * 4);
  const rand = seeded(1773);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const grain = Math.sin(x * .49 + Math.sin(y * .04) * 1.8) * 6
      + Math.sin(x * .16 + Math.sin(y * .026)) * 10 + rand() * 12;
    const i = (y * width + x) * 4;
    pixels.set([82 + grain, 58 + grain * .83, 56 + grain * .85, 255], i);
  }
  // The little horizontal lenticels catch the light against a mature cherry trunk.
  for (let n = 0; n < 410; n++) {
    const x = Math.floor(rand() * width), y = Math.floor(rand() * height), length = 2 + Math.floor(rand() ** 2 * 13);
    for (let k = 0; k < length; k++) {
      const col = (x + k) % width, i = (y * width + col) * 4, j = (((y + 1) % height) * width + col) * 4;
      const light = .45 + .55 * Math.sin(Math.PI * (k + 1) / (length + 1));
      for (let c = 0; c < 3; c++) {
        pixels[i + c] = Math.min(255, pixels[i + c] + (c === 0 ? 41 : 28) * light);
        pixels[j + c] *= .79;
      }
    }
  }
  const texture = colorTexture(pixels, width, height);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** A small flowering twig. Its transparent gaps leave the branching silhouette open. */
function blossomSprayTexture() {
  const size = 192, pixels = new Uint8Array(size * size * 4), rand = seeded(27643);
  function oval(x: number, y: number, length: number, breadth: number, angle: number, ink: Ink, petal = false) {
    const u = Math.cos(angle), v = Math.sin(angle), reach = Math.ceil(Math.max(length, breadth)) + 1;
    for (let row = Math.max(0, Math.floor(y - reach)); row < Math.min(size, y + reach); row++) {
      for (let col = Math.max(0, Math.floor(x - reach)); col < Math.min(size, x + reach); col++) {
        const dx = col + .5 - x, dy = row + .5 - y;
        const along = (dx * u + dy * v) / length, across = (dy * u - dx * v) / breadth;
        const alpha = Math.min(1, (1 - along * along - across * across) * Math.min(length, breadth) * .7);
        if (alpha <= 0 || (petal && along > .65 + Math.abs(across) * 2.8)) continue;
        const i = (row * size + col) * 4, under = pixels[i + 3] / 255 * (1 - alpha), weight = alpha + under;
        const shading = petal ? .93 + along * .065 : 1;
        for (let c = 0; c < 3; c++) pixels[i + c] = (ink[c] * shading * alpha + pixels[i + c] * under) / weight;
        pixels[i + 3] = weight * 255;
      }
    }
  }
  oval(91, 76, 78, 1.8, .8, [93, 55, 53]);
  oval(114, 100, 46, 1.25, -.35, [102, 61, 57]);
  const centers = [[30, 39], [54, 57], [46, 83], [75, 76], [88, 106], [112, 84], [113, 120], [145, 130], [153, 99], [133, 157], [160, 155]];
  const petalTones: Ink[] = [[255, 220, 230], [255, 180, 211], [251, 134, 190], [255, 233, 232], [228, 110, 168]];
  for (const [x, y] of centers) {
    const phase = rand() * 2, r = 9 + rand() * 5;
    oval(x - 8, y - 8, 12, 3.4, -1.1 + rand() * 2, [104, 103, 64]);
    oval(x + 8, y + 6, 7, 3.3, rand() * 3, [192, 86, 126]);
    for (let i = 0; i < 5; i++) {
      const a = phase + i * Math.PI * .4, dist = r * .51;
      oval(x + Math.cos(a) * dist, y + Math.sin(a) * dist, r * .7, r * .47, a, petalTones[Math.floor(rand() * petalTones.length)], true);
    }
    oval(x, y, r * .23, r * .21, 0, [209, 93, 142]);
    for (let i = 0; i < 5; i++) {
      const a = phase + i * 1.26;
      oval(x + Math.cos(a) * 2.7, y + Math.sin(a) * 2.7, 1.2, 1, a, [255, 225, 153]);
    }
  }
  return colorTexture(pixels, size, size);
}

function spriteGeometry() {
  // Five points give the twig a slight curve from its stem to its tip.
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-.5, -.5, .01, .5, -.5, 0, .5, .5, -.08, -.5, .5, -.03, 0, 0, .08]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, .5, .5]), 2));
  g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]); g.computeVertexNormals();
  return g;
}

/** Cup, split petal tips and pollen are part of the mesh on the nearest sprays. */
function openBlossom() {
  const pos: number[] = [], rgb: number[] = [], idx: number[] = [];
  const throat = new Color(0xbe416d), pink = new Color(0xffa3c7), edge = new Color(0xffebed), pollen = new Color(0xffdd88);
  function vertex(x: number, y: number, z: number, c: Color) {
    pos.push(x, y, z); rgb.push(c.r, c.g, c.b); return pos.length / 3 - 1;
  }
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4, sx = Math.cos(a), sy = Math.sin(a);
    const v = (r: number, w: number, z: number, c: Color) => vertex(r * sx - w * sy, r * sy + w * sx, z, c);
    const center = v(.5, 0, .09, pink), inner = v(.06, 0, 0, throat);
    const ring = [inner, v(.40, -.25, .08, pink), v(.76, -.31, .2, pink), v(.96, -.14, .26, edge),
      v(.85, 0, .22, edge), v(.98, .13, .25, edge), v(.79, .31, .2, pink), v(.41, .23, .09, pink)];
    for (let k = 0; k < ring.length; k++) idx.push(center, ring[k], ring[(k + 1) % ring.length]);
    idx.push(v(.09, -.045, .025, pollen), v(.23, .017, .22, pollen), v(.09, .045, .025, pollen));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(rgb), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function addLimb(wood: Wood, knots: Vector3[], thick: number, thin: number, sides: number) {
  const first = wood.positions.length / 3;
  let length = 0;
  const axis = new Vector3(), across = new Vector3(), back = new Vector3(), normal = new Vector3();
  for (let j = 0; j < knots.length; j++) {
    const pt = knots[j], t = j / (knots.length - 1);
    axis.copy(knots[Math.min(j + 1, knots.length - 1)]).sub(knots[Math.max(j - 1, 0)]).normalize();
    across.set(0, 0, 1).cross(axis);
    if (across.lengthSq() < .001) across.set(1, 0, 0).cross(axis);
    across.normalize(); back.crossVectors(axis, across).normalize();
    if (j) length += pt.distanceTo(knots[j - 1]);
    const radius = thin + (thick - thin) * (1 - t) ** 1.18;
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * Math.PI * 2, ridge = 1 + .06 * Math.cos(a * 3 + t * .8);
      normal.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(back, Math.sin(a));
      wood.positions.push(pt.x + normal.x * radius * ridge, pt.y + normal.y * radius * ridge, pt.z + normal.z * radius * ridge);
      wood.normals.push(normal.x, normal.y, normal.z); wood.uv.push(k / sides * Math.max(1, thick * 9), length * 1.35);
      const tone = .84 + .15 * Math.cos(2 * a + t * 2); wood.colors.push(tone, tone, tone);
      if (j === 0 || k === 0) continue;
      const n = first + j * (sides + 1) + k, prev = n - sides - 1;
      wood.indices.push(prev - 1, prev, n, prev - 1, n, n - 1);
    }
  }
}

function instances(group: Group, name: string, g: BufferGeometry, material: MeshLambertMaterial, items: Flower[]) {
  const mesh = new InstancedMesh(g, material, items.length), dummy = new Object3D();
  const tones = [0xfff8fc, 0xffc3e1, 0xffe8f2, 0xe984b8, 0xfffaef].map(hex => new Color(hex));
  mesh.name = name;
  for (const [i, f] of items.entries()) {
    dummy.position.copy(f.point); dummy.rotation.set(f.tilt, f.turn, f.roll); dummy.scale.setScalar(f.size); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, tones[f.tone]);
  }
  mesh.computeBoundingSphere(); group.add(mesh);
  return mesh;
}

export function addJourneySakura(scene: Scene, dark: boolean) {
  const group = new Group(); group.name = "Mountain cherry grove";
  const wood: Wood = { positions: [], normals: [], colors: [], uv: [], indices: [] };
  const sprays: Flower[] = [], flowers: Flower[] = [];
  const rand = seeded(19356);
  const point = (p: Point) => gardenPoint(p[0], p[1], p[2]);
  function flower(p: Vector3, sz: number): Flower {
    return { point: p, size: sz, tilt: (rand() - .5) * 1.52, turn: (rand() - .5) * 2.35, roll: rand() * Math.PI * 2, tone: Math.floor(rand() * 5) };
  }
  function sprig(root: Vector3, direction: Vector3, length: number, scale: number, near: boolean) {
    const tip = root.clone().addScaledVector(direction, length);
    const mid = root.clone().lerp(tip, .54); mid.y += length * (.08 + rand() * .13); mid.z += length * (rand() - .5) * .21;
    addLimb(wood, [root, mid, tip], length * .037, length * .007, 5);
    const count = near ? 7 : 5;
    const cluster = scale * (near ? 1.15 : 1.96);
    for (let i = 0; i < count; i++) {
      const t = .16 + .84 * i / (count - 1), start = t < .54 ? root.clone().lerp(mid, t / .54) : mid.clone().lerp(tip, (t - .54) / .46);
      const off = length * (.19 + rand() * .32) * (i % 2 ? 1 : -1);
      const at = start.clone().add(new Vector3(off * .87, length * (.11 + rand() * .23), length * (rand() - .5) * .46));
      addLimb(wood, [start, at], length * .014, length * .004, 4);
      sprays.push(flower(at, cluster * (.82 + rand() * .35)));
      const side = at.clone().add(new Vector3(cluster * (rand() - .5) * .73, cluster * (.12 + rand() * .16), cluster * (rand() - .5) * .64));
      if (!near || i % 2 === 0) sprays.push(flower(side, cluster * (.68 + rand() * .35)));
      if (near) {
        for (let b = 0; b < 3; b++) {
          const center = at.clone().add(new Vector3((rand() - .5) * cluster * .68, (rand() - .5) * cluster * .52, (rand() - .2) * cluster * .44));
          flowers.push(flower(center, cluster * (.11 + rand() ** 1.5 * .16)));
        }
      }
    }
  }

  // The crowns are defined in depth as well as silhouette. Several large old
  // limbs pass in front of the camera; their outer twigs face in different directions.
  function floweringLimb(points: Point[], radius: number, step: number, twig: number, spray: number, near = false) {
    const knots = points.map(point); addLimb(wood, knots, radius, radius * .075, near ? 10 : 8);
    for (let j = 1; j < knots.length; j++) {
      const a = knots[j - 1], b = knots[j], tangent = b.clone().sub(a).normalize();
      const count = Math.max(1, Math.ceil(a.distanceTo(b) / step));
      for (let k = 0; k < count; k++) {
        const t = (k + .4 + rand() * .45) / count;
        // Older inward-facing wood bears fewer buds than the sunlit branch tips.
        if (!near && j === 1 && t < .69) continue;
        const root = a.clone().lerp(b, t);
        const s = k % 2 === j % 2 ? 1 : -1;
        const d = new Vector3(tangent.x * .55 + s * (.25 + rand() * .58), tangent.y * .32 + (j === 1 ? .32 : .02) + rand() * .66, tangent.z * .36 + (rand() - .5) * 1.15).normalize();
        sprig(root, d, twig * (.64 + .68 * rand()), spray * (.85 + .3 * rand()), near);
      }
    }
  }
  // Distinct close blossoms at the edge preserve the five cleft petals at phone sizes.
  function closeBlossoms(stem: Point, tip: Point, size: number) {
    const from = point(stem), to = point(tip);
    addLimb(wood, [from, from.clone().lerp(to, .58).add(new Vector3(0, .05, 0)), to], .025, .007, 6);
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4;
      const distance = size * (.6 + rand() * .9);
      const node = from.clone().lerp(to, .36 + i * .12);
      const center = node.clone().add(new Vector3(Math.cos(angle) * distance, Math.sin(angle) * distance, rand() * size));
      addLimb(wood, [node, center], .009, .003, 4);
      const bloom = flower(center, size * (.65 + rand() * .4));
      bloom.turn *= .5;
      bloom.tilt *= .5;
      flowers.push(bloom);
    }
  }
  function trunk(points: Point[], width: number, top: number, grounded = false) {
    const knots = points.map(point);
    if (grounded) {
      const base = knots[0]; base.y = Math.min(base.y, gardenGroundHeight(base.x, base.z) - .13);
    }
    addLimb(wood, knots, width, top, 12);
  }
  // Foreground arch and trailing bough along the upper-left frame.
  trunk([[-94, 597, 11.5], [-52, 393, 11.4], [1, 235, 11.1], [73, 129, 10.8], [163, 78, 10.6], [254, 20, 10.7], [365, -36, 11.1]], .4, .072);
  floweringLimb([[32, 191, 11], [124, 136, 11.3], [247, 142, 12.1], [352, 118, 12.7], [426, 145, 12.9]], .105, .46, .66, .47, true);
  floweringLimb([[104, 103, 10.7], [246, 54, 10.4], [394, 49, 10.6], [522, 17, 10.9], [678, 30, 11.2], [738, 47, 11.5]], .155, .42, .71, .53, true);
  floweringLimb([[246, 40, 10.6], [345, -9, 10.2], [517, -21, 10], [697, -1, 10.4], [843, 4, 11]], .12, .42, .62, .45, true);
  floweringLimb([[-9, 249, 11.1], [11, 172, 11.4], [29, 105, 11.5], [10, 58, 11.7]], .082, .45, .55, .42, true);

  floweringLimb([[213, 92, 11], [295, 67, 10.9], [367, 84, 11.3], [461, 71, 11.8], [509, 94, 11.9]], .089, .43, .56, .48, true);

  closeBlossoms([240, 63, 10.7], [270, 113, 10.4], .13);
  closeBlossoms([389, 53, 10.6], [429, 91, 10.35], .15);
  closeBlossoms([521, 17, 10.9], [580, 56, 10.7], .13);
  closeBlossoms([59, 184, 11.2], [91, 215, 11.1], .15);

  // Mature centre-left cherry. Low spreading forks leave the shrine facade and Fuji visible.
  trunk([[503, 637, 21.1], [519, 575, 21.1], [498, 513, 21.3], [505, 461, 21]], .25, .095, true);
  floweringLimb([[502, 520, 21.3], [455, 484, 21.7], [404, 467, 22], [366, 427, 21.9], [309, 405, 22.4]], .14, .48, .78, .52);
  floweringLimb([[512, 551, 21.1], [562, 497, 20.9], [592, 463, 20.9], [657, 454, 21.8], [711, 424, 22.1]], .17, .42, .79, .54);
  floweringLimb([[505, 471, 21], [538, 432, 21.5], [536, 388, 21.8], [600, 367, 22.4], [650, 337, 23]], .14, .47, .77, .56);
  floweringLimb([[504, 466, 21.1], [466, 425, 20.6], [431, 412, 20.4], [391, 368, 20.7]], .12, .39, .73, .51);
  floweringLimb([[565, 491, 20.9], [600, 474, 20.1], [634, 433, 19.8]], .075, .51, .72, .51);

  floweringLimb([[498, 514, 21.1], [478, 476, 20.5], [460, 444, 19.7], [424, 428, 19.5]], .095, .49, .71, .55);
  floweringLimb([[540, 430, 21.6], [570, 400, 22.3], [619, 397, 23], [679, 379, 23.3]], .086, .47, .77, .57);

  // Only the tip of this closer bank-side tree enters the bottom-right corner.
  floweringLimb([[1765, 1036, 10.2], [1665, 889, 10], [1566, 843, 10.4], [1453, 860, 10.5], [1364, 906, 10.1]], .12, .47, .62, .57, true);
  floweringLimb([[1656, 890, 10.1], [1643, 792, 10.7], [1575, 737, 11.4]], .09, .47, .58, .51, true);
  // Individual boughs at the bank frame both corners and leave the trail clear.
  floweringLimb([[-74, 816, 9.6], [-3, 785, 9.6], [64, 752, 9.8], [131, 733, 10.2]], .051, .49, .42, .40, true);
  closeBlossoms([1549, 845, 10.3], [1496, 878, 10.1], .22);
  closeBlossoms([1581, 765, 11.2], [1612, 790, 10.9], .18);
  closeBlossoms([1455, 860, 10.5], [1423, 899, 10.2], .20);
  closeBlossoms([88, 748, 10], [101, 771, 9.8], .17);
  closeBlossoms([42, 759, 9.8], [65, 783, 9.6], .18);
  function groveTree(x: number, y: number, depth: number, height: number, width: number) {
    const base: Point = [x, y, depth];
    const lean = width * (rand() - .5) * .15;
    const lowFork: Point = [x + lean * .45, y - height * .27, depth - .13];
    const highFork: Point = [x + lean, y - height * .49, depth + .28];
    const radius = depth * height * .00005;
    trunk([base, [x - lean * .24, y - height * .12, depth + .12], lowFork, highFork], radius, radius * .42, true);
    for (let k = 0; k < 6; k++) {
      const angle = (k + .15) / 5.3 * Math.PI;
      const dx = Math.cos(angle) * width * (.45 + rand() * .13);
      const dy = height * (.61 + Math.sin(angle) * .34 + rand() * .08);
      const fork = k % 3 === 0 ? lowFork : highFork;
      const endDepth = depth + (rand() - .5) * 2.7;
      const elbow: Point = [x + lean + dx * .44, y - height * (.48 + rand() * .11), depth + .23];
      const shoulder: Point = [x + dx * .75, y - dy * .87, endDepth - .16];
      floweringLimb([fork, elbow, shoulder, [x + dx, y - dy, endDepth]],
        radius * .56, Math.max(.46, depth * .018), depth * .017, depth * .015);
      if (k % 2 === 0) {
        const forkTip: Point = [x + dx * 1.06, y - dy * .73, endDepth + 1.3];
        floweringLimb([elbow, [x + dx * .81, y - dy * .74, endDepth + .65], forkTip],
          radius * .24, Math.max(.48, depth * .02), depth * .016, depth * .014);
      }
    }
  }
  groveTree(1576, 547, 25.5, 180, 207);
  groveTree(862, 502, 30.2, 157, 180);
  groveTree(80, 760, 24.6, 167, 202);
  groveTree(762, 536, 33.7, 116, 140);
  groveTree(1123, 420, 37.6, 100, 105);

  const bark = new BufferGeometry();
  bark.setAttribute("position", new BufferAttribute(new Float32Array(wood.positions), 3));
  bark.setAttribute("normal", new BufferAttribute(new Float32Array(wood.normals), 3));
  bark.setAttribute("color", new BufferAttribute(new Float32Array(wood.colors), 3));
  bark.setAttribute("uv", new BufferAttribute(new Float32Array(wood.uv), 2)); bark.setIndex(wood.indices);
  const trunks = new Mesh(bark, new MeshStandardMaterial({ map: cherryBark(), vertexColors: true, roughness: .94 }));
  trunks.name = "Cherry trunks and flowering branches"; trunks.castShadow = true; trunks.receiveShadow = true; group.add(trunks);
  const silk = new MeshLambertMaterial({ map: blossomSprayTexture(), side: DoubleSide, alphaTest: .27, emissive: dark ? 0xab6c91 : 0xb16c85, emissiveIntensity: dark ? .18 : .25 });
  const canopy = instances(group, "Blossom sprays", spriteGeometry(), silk, sprays);
  canopy.castShadow = !dark;
  canopy.receiveShadow = !dark;
  instances(group, "Individual cherry flowers", openBlossom(), new MeshLambertMaterial({ side: DoubleSide, vertexColors: true, emissive: dark ? 0xab739a : 0xc1829c, emissiveIntensity: dark ? .20 : .28 }), flowers);
  scene.add(group);
}
