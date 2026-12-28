import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Rigid pieces sharing a material can be drawn together. Keep moving parts separate.
function batch(group: T.Group, material: T.Material) {
  const parts = group.children.filter((p): p is T.Mesh => p instanceof T.Mesh && p.material === material);
  const geometry = mergeGeometries(parts.map(p => {
    p.updateMatrix();
    return p.geometry.clone().applyMatrix4(p.matrix);
  }));
  group.remove(...parts);
  group.add(new T.Mesh(geometry, material));
}

const metal = (color: number, specular = 0x69695f) => new T.MeshPhongMaterial({ color, specular, shininess: 25 });

function part(group: T.Group, geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

// Side profile and texture use the same 100-unit coordinate system, with the bore at y=0.
export function shotgun(map: T.Texture) {
  const gun = new T.Group();
  const slide = new T.Group();
  gun.add(slide);
  const steel = metal(0x343736);
  const edge = metal(0x686966);
  const black = metal(0x070809, 0x131415);
  const wood = metal(0x54301d, 0x71442a);
  const skin = new T.MeshPhongMaterial({ map, shininess: 15, specular: 0x342c22 });
  function profile(points: number[][], depth: number) {
    const outline = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    const geo = new T.ExtrudeGeometry(outline, { depth, bevelSize: .27, bevelThickness: .35, bevelSegments: 2 });
    geo.translate(0, 0, -depth / 2);
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, .5 + position.getX(i) / 100, .627 + position.getY(i) * .03);
    }
    part(gun, geo, skin);
  }
  function tube(parent: T.Group, material: T.Material, x: number, y: number, length: number, radius: number) {
    const geo = new T.CylinderGeometry(radius, radius, length, 24);
    part(parent, geo, material, x + length / 2, y).rotation.z = Math.PI / 2;
  }
  profile([[19,.9],[21,.7],[27,-1.95],[31,-.85],[47,-2.1],[47,-13],[31,-8],[27,-8.55],[24,-6],[19,-4]], 3.45);
  part(gun, new T.BoxGeometry(1,11.5,4.1), black, 47.8,-7.5);
  profile([[4.6,1.75],[18,1.75],[21,.4],[20,-4.1],[4.6,-4.1]], 3.55);
  tube(gun, steel, -48, 0, 53, 1.34);
  tube(gun, edge, -48.5, 0, .7, 1.43);
  tube(gun, black, -48.6, 0, .1, 1.18);
  tube(gun, steel, -42, -3.05, 47, 1.17);
  tube(gun, edge, -39, -3.05, 1.6, 1.65);
  tube(slide, wood, -25, -3.15, 19, 2.18);
  for (let x = -24.7; x < -6; x += 1.45) tube(slide, wood, x, -3.15, .98, 2.45);
  const sight = new T.MeshBasicMaterial({ color: 0xe8b367 });
  part(gun, new T.SphereGeometry(.52, 10, 8), sight, -46, 1.48);
  part(gun, new T.TorusGeometry(1.82, .32, 8, 18), steel, 16, -5.4).scale.x = 1.55;
  part(gun, new T.BoxGeometry(.44,2,.5), edge, 16.6, -5).rotation.z = -.32;
  part(gun, new T.BoxGeometry(7,2,.16), black, 10, -.34, 2.13);
  batch(slide, wood);
  for (const material of [steel, edge, black, skin]) batch(gun, material);
  const bolt = part(gun, new T.BoxGeometry(6.8,1.7,.17), edge, 10, -.34, 2.22);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const light = ctx.createRadialGradient(64,64,3,64,64,64);
  light.addColorStop(0, "#fffff9");
  light.addColorStop(.2, "#fff6a8");
  light.addColorStop(.46, "#ff9b25c0");
  light.addColorStop(1, "#ff680000");
  ctx.fillStyle = light;
  ctx.fillRect(0,0,128,128);
  const flash = new T.Sprite(new T.SpriteMaterial({
    map: new T.CanvasTexture(canvas), blending: T.AdditiveBlending, depthWrite: false,
  }));
  flash.position.x = -51;
  gun.add(flash);
  return { gun, slide, flash, sight, bolt };
}

// Taper each finger along the knuckles, with a rounded tip and a separate nail.
function finger(parent: T.Group, points: number[][], radius: number, skin: T.Material, nail: T.Material) {
  const path = new T.CatmullRomCurve3(points.map(([x,y,z]) => new T.Vector3(x,y,z)));
  const geometry = new T.TubeGeometry(path, 20, radius, 9);
  const positions = geometry.attributes.position;
  const v = new T.Vector3();
  for (let row = 0; row <= 20; row++) {
    const t = row / 20;
    const p = path.getPointAt(t);
    const taper = (1 - .25*t + .055*Math.cos(t*6*Math.PI)) * Math.sqrt(1 - Math.pow(t,16));
    for (let j = row*10; j < row*10+10; j++) {
      v.fromBufferAttribute(positions,j).sub(p).multiplyScalar(taper).add(p);
      positions.setXYZ(j,v.x,v.y,v.z);
    }
  }
  geometry.computeVertexNormals();
  part(parent,geometry,skin);
  const tip = path.getPointAt(.88);
  const plate = part(parent,new T.SphereGeometry(1,9,6),nail,tip.x,tip.y,tip.z);
  plate.rotation.x = Math.atan2(path.getTangentAt(.88).z, path.getTangentAt(.88).y);
  plate.translateZ(radius*.7);
  plate.scale.set(radius*.57,radius*.82,radius*.12);
}

export function hand(side: number, open = false) {
  const palm = new T.Group();
  const skin = metal(0x8a584a, 0x30241d);
  const nail = metal(0x996f59, 0x3b352e);
  const cuff = metal(0x292724, 0x141411);
  const joint = new T.SphereGeometry(1, 14, 10);
  function pad(x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = part(palm, joint, skin, x,y,z);
    mesh.scale.set(w,h,d);
    return mesh;
  }
  pad(0,-3.14,1.05, 3.84,3.19,1.95);
  pad(0,-1.83,1.9, 3.59,1.59,1.16);
  pad(side*1.45,-3.9,.07, 1.85,2.46,1.8).rotation.z = -side*.29;
  pad(0,-6,.3, 2.84,2.85,1.86);
  for (let i = 0; i < 4; i++) {
    const x = side * (2.53 - i*1.69);
    const length = [5.17,5.69,5.18,4.28][i];
    const y = [-1.32,-1.07,-1.26,-1.96][i];
    const r = [.88,.91,.84,.72][i];
    pad(x*.93,y-.66,1.87,r*1.13,1.65,r*1.08).rotation.z = -.07*x;
    const spread = open ? .14*x : -.036*x;
    finger(palm,open ? [
      [x,y-.83,1.81],[x,y+.27,2.03],[x+spread,y+length*.46,1.65],
      [x+spread*1.68,y+length*.81,1.02],[x+spread*2,y+length,.02],
    ] : [
      [x*.9,y-.97,1.44],[x,y+.22,2.48],[x,y+length*.43,2.84],
      [x+spread,y+length*.68,2.17],[x+spread,y+length*.77,.39],[x+spread,y+length*.64,-.74],
    ],r,skin,nail);
  }
  finger(palm, open ? [
    [side*1.72,-4.8,.45],[side*3.37,-3.75,.08],[side*4.3,-2.3,-.47],[side*5.08,-.67,-1.3],
  ] : [
    [side*1.2,-4.6,.31],[side*2.9,-3,-1.57],[side*3.27,-1.63,-2.68],[side*2.15,.12,-2.85],
  ],1.16,skin,nail);
  batch(palm,skin);
  batch(palm,nail);
  const wrist = part(palm, new T.CylinderGeometry(2.9,3.56,2.42,16), cuff, 0,-7.4,.23);
  wrist.scale.z = .82;
  const sleeve = new T.LatheGeometry([
    [0,-.5],[7.12,-.5],[7.6,-.41],[7.2,-.34],[6.58,-.28],[7.12,-.23],
    [6.3,-.06],[6.6,-.02],[5.6,.14],[5.96,.17],[5.35,.26],[5.61,.28],
    [4.35,.4],[4.58,.415],[3.35,.46],[3.3,.5],[0,.5],
  ].map(([x,y]) => new T.Vector2(x,y)), 18);
  const arm = new T.Mesh(sleeve, metal(0x191c1a, 0x0d0e0f));
  const up = new T.Vector3(0,1,0);
  const end = new T.Vector3();
  function reach(from: T.Vector3, keeper: boolean) {
    skin.color.setHex(keeper ? 0x75504b : 0xa57a5a);
    wrist.getWorldPosition(end);
    if (keeper) from.lerp(end, .9);
    arm.position.lerpVectors(from, end, .5);
    const radius = palm.scale.x * (keeper ? .64 : .86);
    arm.scale.set(radius, from.distanceTo(end), radius);
    arm.quaternion.setFromUnitVectors(up, end.sub(from).normalize());
  }
  return { palm, arm, reach };
}
