import * as T from "three";
import { bracelet, link } from "./equipment";
import { hand } from "./props";
import type { Side } from "./duel";

export function restingHands(scene: T.Scene) {
  const rest = [-1,1].map(side => hand(side,true));
  const bound = [-1,1].map(side => hand(-side));
  const bands = [bracelet(),bracelet()];
  const chain = Array.from({length:11},link);
  const endpoints = [new T.Vector3(),new T.Vector3()];
  const pair = new T.Group();
  for (const h of rest) scene.add(h.palm);
  for (const h of bound) {
    pair.add(h.palm);
    scene.add(h.arm);
  }
  pair.add(...bands,...chain);
  scene.add(pair);

  function idle(edge: number, scale: number, visible: boolean) {
    rest.forEach(({ palm },i) => {
      palm.visible = visible;
      if (!visible) return;
      const sign = i ? 1 : -1;
      palm.position.set(sign*15.8*scale, edge + .45*scale, 0);
      palm.scale.setScalar(scale);
      palm.rotation.set(.78,sign*.14,Math.PI + sign*.29,"ZXY");
    });
  }

  const wrist = new T.Vector3();
  function restrain(target: Side | undefined, scale: number, edge: number, focus: boolean, progress: number, lock: number) {
    pair.visible = !!target && progress > .01;
    const player = target === "player";
    for (const h of bound) h.arm.visible = pair.visible && player;
    if (!pair.visible) return;
    const size = scale * (focus ? (player ? 2.06 : 1.22) : 1);
    pair.scale.setScalar(size);
    pair.position.y = player
      ? focus ? -11 - 50*(1-progress) : -38
      : edge - size*(4.2 - 1.8*(1-progress));
    // Keep the lock plate on the camera-facing side of the wrist.
    bound.forEach(({ palm },i) => {
      const sign = i ? 1 : -1;
      const band = bands[i];
      const spread = 6.9 + (1-lock)*3;
      palm.visible = player;
      if (player) {
        palm.position.set(sign*spread,3,0);
        palm.rotation.set(-.22,sign*.36,sign*.07);
        bound[i].reach(wrist.set(sign*19*scale, -60, 12),false);
        bound[i].arm.scale.x = bound[i].arm.scale.z = size * .92;
        band.position.set(sign*(spread+.46),-3.25,1.8 + 8*(1-lock));
        band.rotation.set(1.19,0,-sign*.27);
      } else {
        // Use the dealer's open hands, with the wrists behind the fingers.
        // Locate each cuff in the wrist's frame, then convert to the chain's frame.
        const dealer = rest[i].palm;
        dealer.visible = true;
        dealer.position.set(sign*spread*size,pair.position.y,0);
        dealer.scale.setScalar(size);
        dealer.rotation.set(.82,sign*.07,Math.PI - sign*.12,"ZXY");
        dealer.localToWorld(wrist.set(0,-6.2,.3));
        band.position.copy(pair.worldToLocal(wrist));
        band.position.z += 7*(1-lock);
        band.rotation.set(.76,0,sign*.15);
      }
      band.rotateZ(sign*.86);
      band.scale.setScalar(1.1*lock);
      band.visible = lock > .02;
      endpoints[i].copy(band.position);
      endpoints[i].x -= sign*2.8;
      endpoints[i].z += 1.32;
    });
    chain.forEach((ring,i) => {
      const u = i/(chain.length-1);
      ring.position.lerpVectors(endpoints[0],endpoints[1],u);
      ring.position.y -= 2.7*Math.sin(u*Math.PI);
      ring.rotation.set(i%2 ? .94 : .15,0,(u-.5)*1.64,"ZXY");
      ring.visible = lock > .02;
      ring.scale.set(1.5*lock,lock,lock);
    });
  }
  return { idle, restrain };
}
