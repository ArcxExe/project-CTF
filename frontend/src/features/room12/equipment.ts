import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Item } from "./duel";

function alloy(color: number, shine = 0x555555) {
  return new T.MeshPhongMaterial({ color, specular: shine, shininess: 21 });
}
function add(group: T.Group, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x,y,z);
  group.add(mesh);
  return mesh;
}

export function bracelet() {
  const band = new T.Group();
  const chrome = alloy(0xb3b7b3, 0xffffff);
  const iron = alloy(0x373c40);
  add(band, new T.TorusGeometry(3.2,.49,10,36), chrome,0,0,0);
  add(band, new T.TorusGeometry(3.15,.42,8,36), iron,0,0,-.42);
  add(band, new RoundedBoxGeometry(2.9,2,1.5,2,.28), chrome,0,3.2,0);
  add(band, new T.CircleGeometry(.36,10), iron,0,3.25,.76);
  add(band, new T.BoxGeometry(.28,.6,.1), iron,0,2.94,.77);
  return band;
}

export function link() {
  const ring = new T.Mesh(new T.TorusGeometry(.61,.185,6,14), alloy(0xd8dacf,0xffffff));
  ring.scale.x = 1.5;
  return ring;
}

// A model fits a 16-unit square, with its controls facing local +Z.
export function equipment(id: Item) {
  const model = new T.Group();
  const olive = alloy(0x666649);
  const black = alloy(0x171a1d);
  const silver = alloy(0xb2b5b1,0xffffff);
  const brass = alloy(0xc99248);
  const red = alloy(0xbc2922);
  const signal = new T.MeshBasicMaterial({ color: 0x8cff98 });
  const box = (mat: T.Material, w: number, h: number, d: number, x=0, y=0, z=0) =>
    add(model,new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d,.9)*.37),mat,x,y,z);
  const rod = (mat: T.Material, r: number, h: number, x=0, y=0, z=0) =>
    add(model,new T.CylinderGeometry(r,r,h,24),mat,x,y,z);
  switch (id) {
    case "scope":
      box(olive,12,10,6);
      box(black,10.8,8.8,1,0,0,3);
      box(alloy(0x133931),7.2,6.5,.6,-1.2,0,3.5);
      add(model,new T.TubeGeometry(new T.CatmullRomCurve3(
        Array.from({length:33},(_,i) => new T.Vector3(-4.4+i*.2,1.65*Math.sin(i*.58),3.86))
      ),36,.17,6),signal,0,0,0);
      for (const y of [-2.2,.1,2.4]) rod(y > 1 ? red : silver,.74,1,3.85,y,3.8).rotation.x = Math.PI/2;
      break;
    case "radio":
      box(olive,7.7,10.2,4,0,-2);
      rod(black,.39,5,-2.8,5.4);
      rod(silver,.53,1.65,-2.8,3.6);
      rod(black,.87,1.5,1.95,3.6);
      box(silver,5.9,4.6,.6,0,-.35,2);
      for (let i=0;i<5;i++) box(black,4.7,.47,.2,0,1.1-i*.73,2.28);
      box(black,4.7,1.55,.3,0,-4.55,2);
      box(signal,2.4,.5,.2,-.66,-4.55,2.17);
      break;
    case "energy": {
      const lime = new T.MeshBasicMaterial({ color: 0xc2fa47 });
      const label = alloy(0x164c42);
      rod(label,3.5,11.7);
      for (const end of [-1,1]) {
        rod(lime,3.55,.38,0,end*5.18);
        rod(silver,3.42,.56,0,end*5.95);
        rod(silver,3.14,.48,0,end*6.32);
        add(model,new T.TorusGeometry(3,.19,8,36),silver,0,end*6.56,0).rotation.x = Math.PI/2;
      }
      rod(black,1.05,.06,0,6.57,1.4);
      const tab = add(model,new T.TorusGeometry(.69,.24,8,20),silver,0,6.71,-.35);
      tab.rotation.x = Math.PI/2;
      tab.scale.y = 1.57;
      // Wrap the lightning mark around the can so the cylinder never clips its centre.
      for (const [top, bottom, left, right, lowerLeft, lowerRight] of [
        [4.5, 1, .1, 2, -1.5, .65],
        [1, -.5, -1.5, 2.4, -2.3, 1.37],
        [-.5, -4.4, -.31, 1.37, -1.3, -1.3],
      ]) {
        const stripe = new T.PlaneGeometry(1,1,12,6);
        const points = stripe.attributes.position;
        for (let i=0;i<points.count;i++) {
          const t = .5 - points.getY(i);
          const x = T.MathUtils.lerp(T.MathUtils.lerp(left,lowerLeft,t),
            T.MathUtils.lerp(right,lowerRight,t), points.getX(i)+.5);
          const a = x/3.5 + .25;
          points.setXYZ(i,3.54*Math.sin(a),T.MathUtils.lerp(top,bottom,t),3.54*Math.cos(a));
        }
        add(model,stripe,lime,0,0,0);
      }
      break;
    }
    case "coil":
      rod(black,3.9,10);
      for (const y of [-5,5]) {
        rod(olive,5,1.3,0,y);
        rod(brass,1.9,2,0,y);
      }
      for(let i=0;i<12;i++) rod(alloy(i%2 ? 0x9d411b : 0xcb6423),4.25,.64,0,i*.72-4);
      break;
    case "magnet":
      add(model,new T.TorusGeometry(4.18,1.82,12,24,Math.PI),red,0,-.8,0).rotation.z = Math.PI;
      for (const x of [-4.2,4.2]) {
        box(red,3.65,5.7,3.4,x,1.87);
        box(silver,3.65,2.4,3.4,x,5.6);
      }
      break;
    case "cuffs":
      for (const side of [-1,1]) {
        const ring = bracelet();
        ring.position.set(side*4.1,-1.2,0);
        ring.rotation.z = side*.44;
        model.add(ring);
      }
      for (let i=-2;i<=2;i++) {
        const chain = link();
        chain.position.set(i*1.34,4.75-i*i*.43,0);
        chain.rotation.set(i%2 ? 1 : .1,0,-i*.44);
        model.add(chain);
      }
  }
  return model;
}
