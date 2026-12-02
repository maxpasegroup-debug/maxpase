import * as THREE from "three";
import { gardenGroundHeight } from "./journey-garden-ground";
import { gardenPoint } from "./journey-garden-layout";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const up = v(0, 1, 0);

/** A small repeating grain keeps rails, posts and carved brackets legible at close range. */
function timberTexture() {
  const width = 128, height = 64, pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const bend = Math.sin(x / width * Math.PI * 2) + .6 * Math.sin((x / width + y / height) * Math.PI * 4);
    const growth = .5 + .5 * Math.sin(y / height * Math.PI * 26 + bend);
    const pore = ((x * 73 ^ y * 47 ^ (x + y) * 17) & 15) / 15;
    const light = 219 + 24 * growth + 9 * pore;
    const i = (y * width + x) * 4;
    pixels[i] = light + 3; pixels[i + 1] = light; pixels[i + 2] = light - 5; pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function addJourneyArchitecture(scene: THREE.Scene, dark: boolean): void {
  const group = new THREE.Group();
  group.name = "Mountain shrine, pagodas, torii and arched bridge";
  scene.add(group);
  const woodMap = timberTexture();
  function material(name: string, color: string, roughness: number, wood = false) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness, map: wood ? woodMap : null });
    mat.name = name;
    return mat;
  }
  const cedar = material("Weathered cedar", "#68341c", .82, true);
  const honeywood = material("Oiled cypress", "#a55929", .69, true);
  const shadowWood = material("Darkened end grain", "#312019", .84, true);
  const red = material("Vermilion lacquer", "#bb3922", .52, true);
  const deepRed = material("Shaded lacquer", "#822217", .62, true);
  const black = material("Black lacquer", "#26242a", .36);
  const bronze = material("Bronze joinery", "#705333", .49);
  bronze.metalness = .46;
  const gold = material("Gilt edge", "#ce9f59", .4);
  gold.metalness = .48;
  const slate = material("Kawara ceramic", "#223141", .62);
  const tile = material("Glazed tile ribs", "#344557", .48);
  const trim = material("Smoked tile edge", "#19232f", .57);
  const granite = material("Weathered stone", "#9c9685", .94);
  const capstone = material("Carved grey granite", "#817f71", .9);
  const plaster = material("Lime plaster", "#d6c8a4", .9);
  const paper = material("Shoji paper", "#f9bf69", .8);
  paper.emissive.set("#ff982d"); paper.emissiveIntensity = dark ? .90 : .30;
  const amber = material("Lantern light", "#ffcc73", .72);
  amber.emissive.set("#ff9e31"); amber.emissiveIntensity = dark ? 2.05 : .55;

  // Batch repeated posts, lattice strips, planks and tiles by material and shape.
  const box = new THREE.BoxGeometry(1, 1, 1);
  const round = new THREE.CylinderGeometry(1, 1, 1, 12);
  const slim = new THREE.CylinderGeometry(1, 1, 1, 7);
  const taper = new THREE.CylinderGeometry(.79, 1, 1, 16);
  const diamond = new THREE.CylinderGeometry(.25, 1, 1, 4);
  diamond.rotateY(Math.PI / 4);
  const knob = new THREE.SphereGeometry(1, 12, 8);
  const batches = new Map<THREE.BufferGeometry, Map<THREE.Material, THREE.Matrix4[]>>();
  const surfaces = new Map<THREE.Material, number[]>();
  const frame = new THREE.Matrix4(), identity = new THREE.Quaternion();

  function place(position: THREE.Vector3, yaw = 0, scale = 1) {
    frame.compose(position, new THREE.Quaternion().setFromAxisAngle(up, yaw), v(scale, scale, scale));
  }
  function piece(geometry: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Vector3, size: THREE.Vector3, rotation = identity) {
    let byMaterial = batches.get(geometry);
    if (!byMaterial) { byMaterial = new Map(); batches.set(geometry, byMaterial); }
    let transforms = byMaterial.get(mat);
    if (!transforms) { transforms = []; byMaterial.set(mat, transforms); }
    transforms.push(new THREE.Matrix4().compose(p, rotation, size).premultiply(frame));
  }
  function block(x: number, y: number, z: number, width: number, height: number, depth: number, mat: THREE.Material) {
    piece(box, mat, v(x,y,z), v(width,height,depth));
  }
  function beam(a: THREE.Vector3, b: THREE.Vector3, width: number, depth: number, mat: THREE.Material, shape: THREE.BufferGeometry = box) {
    const direction = b.clone().sub(a), length = direction.length();
    if (length <= .00001) return;
    piece(shape, mat, a.clone().lerp(b, .5), v(width, length, depth), new THREE.Quaternion().setFromUnitVectors(up, direction.multiplyScalar(1 / length)));
  }
  function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, shape = slim) {
    beam(a, b, radius, radius, mat, shape);
  }
  function ball(x: number, y: number, z: number, radius: number, mat: THREE.Material, height = radius) {
    piece(knob, mat, v(x,y,z), v(radius,height,radius));
  }
  function triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, mat: THREE.Material) {
    let vertices = surfaces.get(mat);
    if (!vertices) { vertices = []; surfaces.set(mat, vertices); }
    for (const p of [a,b,c]) { const world = p.clone().applyMatrix4(frame); vertices.push(world.x,world.y,world.z); }
  }
  function panel(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, mat: THREE.Material) {
    triangle(a,b,c,mat); triangle(a,c,d,mat);
  }

  /** Hip roof with a concave tile slope, lifting corners, ridge caps and exposed rafter ends. */
  function roof(cx: number, y: number, cz: number, width: number, depth: number, rise: number, detailed: boolean) {
    const ridgeHalf = width * .32, eaveHalf = width / 2;
    const cornerLift = width * .052;
    const stepCount = detailed ? 7 : 5, columns = detailed ? 30 : 14;
    function surface(u: number, t: number, side: number) {
      return v(cx + u * (ridgeHalf + (eaveHalf-ridgeHalf)*t),
        y + rise * Math.pow(1-t, 1.72) + cornerLift * Math.pow(Math.abs(u),4) * (.14+.86*t*t) + .10*rise*t**5,
        cz + side*t*depth/2);
    }
    for (const side of [-1,1]) {
      for (let j=0; j<stepCount; j++) {
        const t0=j/stepCount,t1=(j+1)/stepCount;
        for (let i=0; i<columns; i++) {
          const u0=2*i/columns-1, u1=2*(i+1)/columns-1;
          const a=surface(u0,t0,side), b=surface(u1,t0,side), c=surface(u1,t1,side), d=surface(u0,t1,side);
          if(side>0) panel(a,d,c,b,slate); else panel(a,b,c,d,slate);
        }
        // Rounded barrel tiles follow the changing roof pitch.
        for (let i=0; i<=columns; i++) {
          const u=2*i/columns-1, a=surface(u,t0,side), b=surface(u,t1,side);
          const r=detailed?.024:.021; a.y+=r*.55; b.y+=r*.55;
          rod(a,b,r,i%4===0?trim:tile);
        }
      }
      for (let i=0; i<columns; i++) {
        const a=surface(2*i/columns-1,1,side), b=surface(2*(i+1)/columns-1,1,side);
        const underA=a.clone().add(v(0,-width*.028,-side*.045)),underB=b.clone().add(v(0,-width*.028,-side*.045));
        if(side>0) panel(a,underA,underB,b,trim); else panel(a,b,underB,underA,trim);
        beam(underA,underB,width*.018,width*.044,honeywood);
        if(i%2===0) {
          const tip=underA.clone().add(v(0,-.05,side*.025));
          beam(tip.clone().add(v(0,-.08,-side*.45)),tip,width*.016,width*.018,cedar);
        }
      }
    }
    for(const end of [-1,1]) {
      for(let j=0;j<stepCount;j++) {
        const a=surface(end,j/stepCount,-1), b=surface(end,(j+1)/stepCount,-1);
        const c=surface(end,(j+1)/stepCount,1), d=surface(end,j/stepCount,1);
        if(end>0) panel(a,d,c,b,slate); else panel(a,b,c,d,slate);
        rod(b,a,width*.009,trim); rod(c,d,width*.009,trim);
        const midwayFront=c.clone().lerp(b,.35), midwayBack=c.clone().lerp(b,.65);
        rod(d.clone().lerp(a,.35),midwayFront,width*.006,tile);
        rod(d.clone().lerp(a,.65),midwayBack,width*.006,tile);
      }
    }
    const ridgeY=y+rise+.05;
    beam(v(cx-ridgeHalf,ridgeY,cz),v(cx+ridgeHalf,ridgeY,cz),width*.034,width*.04,trim);
    rod(v(cx-ridgeHalf,ridgeY+width*.022,cz),v(cx+ridgeHalf,ridgeY+width*.022,cz),width*.016,tile,round);
    for(const end of [-1,1]){
      const root=v(cx+end*ridgeHalf,ridgeY,cz);
      beam(root,root.clone().add(v(end*width*.032,width*.049,0)),width*.040,width*.05,trim);
    }
  }

  function hangingLantern(x: number, top: number, z: number, size: number) {
    rod(v(x,top,z),v(x,top-.3*size,z),size*.025,bronze);
    const cy=top-.75*size;
    ball(x,cy,z,.33*size,amber,.045*size+.43*size);
    for (const offset of [-.36,-.1,.13,.36]) {
      const r=(Math.abs(offset)>.3?.21:.324)*size;
      piece(round,bronze,v(x,cy+offset*size,z),v(r,.018*size,r));
    }
    piece(round,black,v(x,cy-.445*size,z),v(.16*size,.08*size,.16*size));
    piece(round,black,v(x,cy+.445*size,z),v(.16*size,.08*size,.16*size));
    rod(v(x,cy-.46*size,z),v(x,cy-.66*size,z),size*.028,red);
  }
  function brackets(x: number,y: number,z: number,size: number) {
    for(const [level,span] of [[0,.30],[.13,.43],[.26,.58]]) {
      block(x,y+level*size,z,span*size,.13*size,.22*size,honeywood);
      block(x,y+(level+.055)*size,z,.20*size,.105*size,(span+.16)*size,cedar);
    }
  }
  function shoji(x: number,bottom: number,z: number,width: number,height: number) {
    block(x,bottom+height/2,z,width,height,.045,paper);
    for(let i=0;i<=5;i++) block(x+width*(i/5-.5),bottom+height/2,z+.035,i===0||i===5?.055:.025,height,.042,cedar);
    for(let j=0;j<=5;j++) block(x,bottom+height*j/5,z+.043,width,j===0||j===5?.070:.027,.046,cedar);
  }

  const hallOrigin = gardenPoint(150,635,20);
  hallOrigin.y = 2.98;
  place(hallOrigin,-.17);
  // Front veranda on stone footings; the altar recedes behind the outer colonnade.
  block(0,.22,-1.33,5.15,.45,3.58,capstone);
  block(0,.48,-1.10,5.37,.14,3.98,cedar);
  for(let i=0;i<4;i++) block(0,.07+i*.113,1.75-i*.225,2.04,.12,.32,i%2?capstone:granite);
  for(let i=0;i<29;i++) block(5.25*(i/28-.5),.568,-1.10,.172,.041,3.94,honeywood);
  block(0,2.12,-2.91,4.82,3.12,.14,shadowWood);
  for(const side of [-1,1]) {
    block(side*2.36,2.08,-1.69,.12,3.02,2.5,plaster);
    for(let j=0;j<=5;j++) block(side*2.435,2.05,-2.9+.47*j,.08,2.94,.11,cedar);
  }
  for(const x of [-2.30,-.79,.79,2.30]){
    for(const z of [.61,-2.82]) {
      block(x,.66,z,.35,.18,.36,granite);
      block(x,2.06,z,.225,2.95,.235,cedar);
      brackets(x,3.54,z,1.4);
    }
  }
  for(const x of [-1.54,1.54]) shoji(x,.62,-.47,1.35,2.33);
  block(0,1.78,-1.12,1.38,2.31,.12,shadowWood);
  shoji(0,.72,-1.08,1.22,2.08);
  for(const y of [1.0,2.92,3.32,3.61]) block(0,y,-.43,4.94,y>2.9?.15:.10,.14,cedar);
  for(const z of [.61,-2.82]) {
    block(0,3.90,z,5.28,.19,.28,honeywood);
    block(0,4.06,z,5.48,.14,.34,shadowWood);
  }
  for(const x of [-2.45,2.45]) {
    block(x,1.10,-1.09,.09,.11,3.7,honeywood);
    block(x,3.89,-1.10,.25,.20,3.9,honeywood);
  }
  // Split the front balustrade around the shrine steps, leaving a view into the altar.
  for (const side of [-1, 1]) {
    for (const y of [.78, 1.13]) block(side*1.73,y,.82,1.68,.072,.092,honeywood);
    for (const x of [.91,1.45,1.99,2.55]) block(side*x,.91,.82,.081,.73,.09,cedar);
  }
  for(const x of [-2.18,-1.34,1.34,2.18]) hangingLantern(x,3.73,.64,.70);
  block(0,3.38,-.30,1.12,.50,.13,black);
  block(0,3.38,-.223,1,.42,.03,gold);
  block(0,3.38,-.198,.93,.35,.023,shadowWood);
  roof(0,4.04,-1.13,6.72,4.91,1.78,true);

  function pagoda(origin: THREE.Vector3, scale: number, stories: number) {
    place(origin,.15,scale);
    block(0,.19,0,3.32,.38,2.86,capstone);
    let bottom=.38;
    for(let i=0;i<stories;i++) {
      const w=2.76-i*.46,d=w*.76,h=i===0?1.49:1.14;
      block(0,bottom+h*.51,0,w*.86,h,d*.86,plaster);
      for(const x of [-w*.47,0,w*.47]) {
        for(const z of [-d*.47,d*.47]) {
          block(x,bottom+h*.48,z,.14,h,.16,cedar);
          brackets(x,bottom+h-.13,z,.67);
        }
      }
      shoji(-w*.245,bottom+.15,d*.45,.35*w,.72*h);
      shoji(w*.245,bottom+.15,d*.45,.35*w,.72*h);
      block(0,bottom+h*.91,d*.48,w,.14,.16,cedar);
      roof(0,bottom+h,0,w+1.03,d+.92,.59-i*.045,false);
      bottom+=h+.32;
    }
    rod(v(0,bottom+.05,0),v(0,bottom+1.46,0),.047,bronze,round);
    for(let i=0;i<6;i++) {
      const r=.21-i*.020;
      piece(taper,gold,v(0,bottom+.34+i*.135,0),v(r,.059,r));
    }
    ball(0,bottom+1.42,0,.10,gold);
  }
  pagoda(gardenPoint(365,460,32),.86,3);
  pagoda(gardenPoint(483,448,40),.94,3);

  // The nearer right pillar must still stand behind the fifth standard as its cloth billows.
  const gateDepth = 33.5;
  const gateScale = gateDepth / 30;
  const gate = gardenPoint(1413,350,gateDepth);
  gate.y=gardenGroundHeight(gate.x,gate.z);
  place(gate,-.37,gateScale);
  frame.scale(v(.91,.85,1));
  for(const side of [-1,1]) {
    const foot=v(side*3.03,0,0), head=v(side*2.79,7.53,0);
    const worldFoot=foot.clone().applyMatrix4(frame);
    const foundation=Math.max(.16,(gate.y-gardenGroundHeight(worldFoot.x,worldFoot.z)+.24)/(.85*gateScale));
    piece(taper,capstone,foot.clone().add(v(0,-foundation*.5+.015,0)),v(.78,foundation,.78));
    piece(round,granite,foot.clone().add(v(0,.105,0)),v(.65,.21,.65));
    rod(foot.clone().add(v(0,.16,0)),head,.47,red,taper);
    rod(foot.clone().add(v(0,.17,0)),foot.clone().lerp(head,.12),.477,black,taper);
    piece(round,deepRed,head.clone().add(v(0,-.14,0)),v(.54,.25,.54));
    block(head.x,7.52,0,1.14,.22,.83,red);
  }
  block(0,5.93,0,8.90,.48,.43,red);
  for(const side of [-1,1]) {
    block(side*3.18,5.79,.01,.18,.30,.60,deepRed);
    block(side*4.36,5.93,0,.15,.46,.45,shadowWood);
  }
  // Three joined, rising members form the red beam, black kasagi and copper roofline.
  function crossLedge(y: number, width: number, height: number, depth: number, mat: THREE.Material) {
    const rise=(x: number)=>.67*Math.pow(Math.abs(2*x/width),3.2);
    const parts=24;
    for(let i=0;i<parts;i++){
      const a=width*(i/parts-.5),b=width*((i+1)/parts-.5),ay=y+rise(a),by=y+rise(b);
      const p=v(a,ay,depth/2),q=v(b,by,depth/2),r=v(b,by,-depth/2),s=v(a,ay,-depth/2);
      const upper=[p,q,r,s].map(n=>n.clone().add(v(0,height,0)));
      panel(p,q,upper[1],upper[0],mat); panel(s,upper[3],upper[2],r,mat);
      panel(upper[0],upper[1],upper[2],upper[3],mat); panel(p,s,r,q,mat);
      if(i===0)panel(p,upper[0],upper[3],s,mat);
      if(i===parts-1)panel(q,r,upper[2],upper[1],mat);
    }
  }
  crossLedge(7.51,11.4,.48,.76,red);
  crossLedge(7.98,11.67,.22,.87,deepRed);
  crossLedge(8.19,11.90,.16,1.01,black);
  crossLedge(8.35,12.05,.075,1.07,trim);
  block(0,6.75,.02,.30,1.36,.33,deepRed);
  block(0,6.74,.34,.99,1.53,.16,gold);
  block(0,6.74,.447,.84,1.39,.07,black);
  // Raised gilt 山 and 門 on the shrine tablet.
  for(const [x,y,h] of [[-.19,6.99,.24],[0,7.06,.38],[.19,6.99,.24],[-.21,6.48,.39],[.21,6.48,.39],[-.05,6.57,.18],[.05,6.57,.18]]) block(x,y,.493,.052,h,.025,gold);
  for(const [x,y,w] of [[0,6.88,.42],[-.125,6.68,.22],[.125,6.68,.22],[-.13,6.52,.17],[.13,6.52,.17]]) block(x,y,.496,w,.048,.025,gold);

  const bridge= gardenPoint(1450,620,19);
  place(bridge,-.16);
  const half=3.48, halfDepth=.63;
  const deck=(x: number)=>-.86*(x/half)**2;
  for(let i=0;i<38;i++){
    const a=-half+2*half*i/38,b=a+2*half/38;
    const center=(a+b)/2, pitch=Math.atan2(deck(b)-deck(a),b-a);
    piece(box,i%4===0?cedar:honeywood,v(center,deck(center),0),v((b-a)*.985,.105,halfDepth*2+.12),new THREE.Quaternion().setFromAxisAngle(v(0,0,1),pitch));
  }
  for(const side of [-1,1]){
    const z=side*halfDepth;
    for(let i=0;i<18;i++){
      const a=half*(-1+2*i/18),b=a+2*half/18;
      beam(v(a,deck(a)-.20,z),v(b,deck(b)-.20,z),.33,.16,deepRed);
      for(const y of [.35,.67,.91]) beam(v(a,deck(a)+y,z),v(b,deck(b)+y,z),y===.91?.115:.062,y===.91?.17:.083,red);
    }
    for(let i=0;i<=8;i++){
      const x=half*(-1+i/4),y=deck(x);
      block(x,y+.46,z,.14,.99,.15,red);
      block(x,y+.97,z,.19,.075,.20,black);
      if(i%2===0) {
        block(x,y+1.036,z,.14,.09,.145,bronze);
        ball(x,y+1.12,z,.095,black,.11);
      }
    }
    for(const x of [-half,half]) block(x,deck(x)-.32,z,.56,.51,.51,granite);
  }

  function stoneLantern(origin: THREE.Vector3, size: number, tall: boolean) {
    origin.y=gardenGroundHeight(origin.x,origin.z)-.025;
    place(origin,.11,size);
    block(0,.09,0,.67,.18,.63,capstone);
    piece(taper,granite,v(0,.27,0),v(.36,.23,.36));
    const post=tall?.73:.55;
    piece(round,granite,v(0,.36+post/2,0),v(.135,post,.135));
    const table=.39+post;
    piece(diamond,capstone,v(0,table,0),v(.40,.18,.40),new THREE.Quaternion().setFromAxisAngle(v(0,0,1),Math.PI));
    block(0,table+.12,0,.58,.11,.54,granite);
    block(0,table+.34,0,.33,.34,.32,amber);
    for(const x of [-.23,.23]) for(const z of [-.21,.21]) block(x,table+.35,z,.10,.44,.095,granite);
    block(0,table+.58,0,.70,.10,.67,capstone);
    piece(diamond,granite,v(0,table+.75,0),v(.48,.30,.48));
    ball(0,table+.95,0,.11,capstone,.13);
  }
  stoneLantern(gardenPoint(1270,583,20),1.07,true);
  stoneLantern(gardenPoint(1459,359,29),.90,false);
  stoneLantern(gardenPoint(1252,397,28),.74,false);
  stoneLantern(gardenPoint(285,656,18),.66,false);

  for(const [geometry,byMaterial] of batches) for(const [mat,transforms] of byMaterial) {
    const instanced=new THREE.InstancedMesh(geometry,mat,transforms.length);
    transforms.forEach((matrix,index)=>instanced.setMatrixAt(index,matrix));
    instanced.instanceMatrix.needsUpdate=true;
    instanced.computeBoundingSphere();
    instanced.castShadow=true; instanced.receiveShadow=true;
    group.add(instanced);
  }
  for(const [mat,positions] of surfaces) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geometry.computeVertexNormals();
    if (mat instanceof THREE.MeshStandardMaterial && mat.map) {
      const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
      const uv = new Float32Array(position.count * 2);
      for (let i = 0; i < position.count; i++) {
        const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
        // Lengthwise wood grain across the beams and down the short end faces.
        uv[2*i] = (nx > ny && nx > nz ? position.getZ(i) : position.getX(i)) * .9;
        uv[2*i+1] = (ny > nx && ny > nz ? position.getZ(i) : position.getY(i)) * 1.4;
      }
      geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
    }
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.castShadow=true; mesh.receiveShadow=true;
    group.add(mesh);
  }
  if(dark) {
    const glow=new THREE.PointLight("#ffaf59",8,6,2);
    glow.position.copy(hallOrigin).add(v(0,2.35,.30)); group.add(glow);
  }
}
