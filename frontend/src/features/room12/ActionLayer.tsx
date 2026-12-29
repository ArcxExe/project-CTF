import { useLayoutEffect, useRef } from "react";
import * as T from "three";
import type { Game, Item } from "./duel";
import { hand, shotgun } from "./props";

import { equipment } from "./equipment";
import { restingHands } from "./resting";

type Props = { game?: Game; paused: boolean; leaning: boolean; raised: boolean; sprite: (id: string) => string };
type Pose = { x: number; y: number; z: number; scale: number; yaw: number; pitch: number; roll: number };
const ease = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;

function createLayer(canvas: HTMLCanvasElement, sprite: Props["sprite"]) {
  const room = canvas.parentElement!;
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new T.Scene();
  // A plane at z=0 spans exactly 100 vertical units.
  const camera = new T.PerspectiveCamera(2 * Math.atan(.5) * 180 / Math.PI, 1, 1, 400);
  camera.position.z = 100;
  const loader = new T.TextureLoader();
  let refresh = () => {};
  let lost = false;
  const textures = new Map(["pump", "live_shell", "blank_shell"].map(id => {
    const texture = loader.load(sprite(id), () => refresh());
    texture.colorSpace = T.SRGBColorSpace;
    return [id, texture];
  }));
  const { gun, slide, flash, sight, bolt } = shotgun(textures.get("pump")!);
  const key = new T.DirectionalLight(0xffebce, 2.4);
  key.position.set(-5, 9, 5);
  const rim = new T.DirectionalLight(0xb2e0cd, 2.5);
  rim.position.set(2, 3, -4);
  const hands = [hand(1), hand(-1)];
  scene.add(key, rim, new T.HemisphereLight(0xd9efe1, 0x987363, 1.45));
  // Slot images are pre-rendered from these meshes. Only build a prop on first pickup.
  const models = new Map<Item, T.Group>();
  const resting = restingHands(scene);
  scene.add(gun);
  for (const h of hands) scene.add(h.arm, h.palm);
  const shell = new T.Sprite(new T.SpriteMaterial({ depthTest: false, depthWrite: false }));
  shell.renderOrder = 1;
  scene.add(shell);

  let width = 0, height = 0;
  let frame = 0;
  let wasRaised = false;
  const poseKeys = ["x", "y", "z", "scale", "yaw", "pitch", "roll"] as const;
  let last: Pose | undefined;
  let grip = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const anchor = new T.Vector3();
  const offset = new T.Vector3();
  function point(x: number, y: number, z: number) {
    return anchor.set((x - .5) * (100 - z) * camera.aspect, (.5 - y) * (100 - z), z);
  }
  let lastView: string | undefined;
  let cameraUntil = 0;
  const observer = new ResizeObserver(() => refresh());
  observer.observe(room);
  const onContextLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    refresh = () => {};
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  function draw({ game, raised, leaning, paused }: Props) {
    if (lost) return;
    cancelAnimationFrame(frame);
    const phase = game?.phase ?? { kind: "turn" as const };
    const actor = phase.kind === "eject" ? phase.actor : game?.turn;
    const keeper = actor === "keeper";
    const slot = phase.kind === "use" || phase.kind === "eject" ? phase.slot : undefined;
    const prop = phase.kind === "use" ? phase.item : slot !== undefined ? "magnet" : undefined;
    const firing = phase.kind === "eject" && !!phase.target;
    const aiming = phase.kind === "aim";
    const targetKeeper = phase.kind === "aim" ? keeper === (phase.target === "self")
      : phase.kind === "eject" && phase.target === "keeper";
    const start = performance.now();
    const duration = game?.ms || 420;
    const view = room.parentElement?.dataset.view;
    if (view !== lastView) {
      cameraUntil = start + 360;
      lastView = view;
    }
    const previous = grip > 0 ? last : undefined;
    const held = grip;
    const pose: Pose = { x: 0, y: 0, z: 0, scale: 1, yaw: 0, pitch: 0, roll: 0 };
    const focus = phase.kind === "skip" || prop === "cuffs";
    const lowering = wasRaised && !raised && !!previous && phase.kind === "turn" && !paused;
    wasRaised = raised;
    gun.visible = raised || firing || aiming || lowering;
    canvas.hidden = paused || phase.kind === "health" || phase.kind === "show" ||
      (leaning && !gun.visible && !prop && !focus);
    canvas.dataset.prop = prop ?? (gun.visible ? "gun" : "rest");
    if (!gun.visible || canvas.hidden) {
      grip = 0;
      last = undefined;
    }
    if (canvas.hidden) {
      refresh = () => {};
      return;
    }
    const source = room.querySelector(prop ? ".r12-" + actor + " > :nth-child(" + (slot! + 1) + ")" : ".r12-weapon");
    const board = room.querySelector(".r12-board")!;
    if (prop && !models.has(prop)) {
      const model = equipment(prop);
      scene.add(model);
      models.set(prop, model);
    }
    const item = prop ? models.get(prop) : undefined;
    for (const model of models.values()) model.visible = model === item;
    for (const h of hands) h.palm.visible = h.arm.visible = false;
    shell.visible = false;
    if (phase.kind === "eject" && firing) shell.material.map = textures.get(phase.shell + "_shell")!;
    // An already held gun interpolates from its last pose, independent of the slot.
    let tracking = !reduced.matches && start < cameraUntil && (!!item || raised || lowering || (aiming && !previous));
    // Draw only while the pose changes. Camera/viewport changes invalidate the still frame.
    const until = Math.max(
      firing ? duration : aiming ? 900 : prop === "cuffs" ? 1100 : item ? duration :
        phase.kind === "skip" ? 800 : raised || lowering ? 420 : 0,
      tracking ? Math.max(0, cameraUntil - start) : 0,
    );
    // Only the slot moves with the camera. The canvas and table layout stay fixed.
    let x: number, y: number, edge: number, box: DOMRect, rect: DOMRect;
    function projectSlot() {
      box = (source ?? board).getBoundingClientRect();
      x = (box.left + box.width / 2 - rect.left) / width;
      y = (box.top + box.height / 2 - rect.top) / height;
    }
    const measure = () => {
      rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      if (width !== rect.width || height !== rect.height) {
        width = rect.width;
        height = rect.height;
        // Limit high-DPI fill cost while retaining native detail up to full HD.
        gl.setPixelRatio(Math.min(1.5, window.devicePixelRatio, Math.sqrt(2073600 / (width * height))));
        gl.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      edge = 50 - (board.parentElement!.offsetTop / height) * 100;
      return true;
    };
    const tick = () => {
      const ms = performance.now() - start;
      if (tracking) {
        projectSlot();
        tracking = start + ms < cameraUntil;
      }
      if (lowering && ms > 380) {
        gun.visible = false;
        for (const h of hands) h.palm.visible = h.arm.visible = false;
        grip = 0;
        canvas.dataset.prop = "rest";
      }
      const fit = Math.min(1, camera.aspect * 1.35);
      const t = Math.min(ms / duration, 1);
      const scale = Math.min(1, camera.aspect * 1.19);
      const hurt = phase.kind === "eject" && phase.target === "keeper" && phase.damage > 0;
      const moving = keeper && (gun.visible || prop);
      resting.idle(edge,scale,!moving && !hurt && !leaning && game?.cuffed !== "keeper");
      const unlock = phase.kind === "skip" ? ease(t,.27,.61) : 0;
      const entry = prop === "cuffs" ? ease(t,0,.44) : 1;
      const lock = prop === "cuffs" ? ease(t,.32,.55) : 1 - unlock;
      const subject = hurt || (leaning && !focus) ? undefined : game?.cuffed;
      resting.restrain(subject,scale,edge,focus,entry - ease(unlock,.56,1),lock);
      if (item) {
        const lift = reduced.matches ? 1 : ease(t, 0, .34);
        const fade = prop === "cuffs" ? ease(t,.24,.44) : ease(t, .77, 1);
        const size = mix(Math.min(box.width, box.height) / height * 82, (keeper ? 16 : 23) * fit, lift);
        const side = x < .5 ? -1 : 1;
        const dx = keeper ? .5 + side * .16 : .5 + side * .045;
        const dy = keeper ? .355 : .51;
        item.position.copy(point(mix(x,dx,lift), mix(y,dy,lift) + fade * .2, 0));
        item.rotation.set(.56 - .42*lift, -.38 + .5*lift + side*.26*Math.sin(9*t), side*.16*Math.sin(12*t));
        item.scale.setScalar(size / 16 * (1 - fade));
        hands[1].palm.visible = hands[1].arm.visible = false;
        const h = hands[0];
        h.palm.visible = h.arm.visible = fade < .99;
        h.palm.position.copy(item.position).add(offset.set(side * size * .24, -size * .26, size * .12));
        h.palm.scale.setScalar(size / 16 * (1 - fade));
        h.palm.rotation.set(.05, side * .38, side * .48);
        h.reach(point(.5 + side * .27, keeper ? .43 : 1.16, keeper ? -25 : 42), keeper);
      } else if (gun.visible) {
        const rest: Pose = { x, y: y - box.height / height * .1, z: 0,
          scale: Math.min(box.width * .93 / height, .73), yaw: 0, pitch: -.05, roll: 0 };
        const ready = { ...rest, z: 22, scale: Math.min(.72, camera.aspect * .66), yaw: -.28, roll: .32 };
        // Local -X follows the barrel. The sign of yaw selects the near or far end of the room.
        const aim: Pose = keeper
          ? targetKeeper
            ? { x: .41, y: .47, z: -9, scale: .96*fit, yaw: -1.97, pitch: .51, roll: -.18 }
            : { x: .58, y: .419, z: 16, scale: 1.12*fit, yaw: 1.32, pitch: -.13, roll: .12 }
          : targetKeeper
            ? { x: .575, y: .744, z: 39, scale: .88*fit, yaw: -1.34, pitch: .69, roll: .08 }
            : { x: .62, y: .67, z: 25, scale: .92*fit, yaw: 1.23, pitch: .31, roll: -.18 };
        const lift = reduced.matches ? 1 : ease(ms, keeper ? 165 : 30, aiming ? 890 : 400);
        const kick = firing && !reduced.matches ? (phase.shell === "live" ? 1 : .16) * (1 - ease(ms,55,335)) : 0;
        const cycle = firing ? ease(ms,360,565) - ease(ms,650,830) : 0;
        const down = firing ? ease(ms,900,1380) : 0;
        const from = firing ? aim : previous ?? rest;
        const to = aiming ? aim : raised ? ready : rest;
        const progress = firing ? down : lift;
        for (const k of poseKeys) pose[k] = mix(from[k],to[k],progress);
        last = pose;
        gun.position.copy(point(pose.x, pose.y, pose.z));
        gun.scale.setScalar(pose.scale);
        gun.rotation.set(pose.roll, pose.yaw, -pose.pitch - kick * .175, "YZX");
        gun.translateX(7 * kick);
        slide.position.x = 9 * cycle;
        bolt.scale.x = 1 - cycle * .92;
        bolt.position.x = 10 + cycle * 3;
        sight.color.setHex((phase.kind === "eject" ? phase.charged : game?.charged) ? 0xff2108 : 0xe8b367);
        flash.visible = firing && phase.shell === "live" && ms < 140 && !reduced.matches;
        flash.scale.setScalar(44 * (1 - ease(ms, 50, 140)));
        grip = firing ? 1 - ease(ms,1250,1490)
          : mix(held, raised || aiming ? 1 : 0, ease(ms,0,keeper ? 225 : 170));
        gun.updateWorldMatrix(true,false);
        if (firing) {
          // The shell leaves the port on the back stroke, then arcs out of frame.
          const flight = Math.max(0, (ms - 480) / 1020);
          shell.visible = ms >= 480;
          shell.position.set(10,0,2).applyMatrix4(gun.matrixWorld).add(offset.set(43 * flight * fit, flight * (99 - 160 * flight), 4));
          shell.material.rotation = flight * -8;
          shell.scale.setScalar(10 * fit);
        }
        hands.forEach((h,i) => {
          h.palm.visible = h.arm.visible = grip > .01;
          const side = i ? 1 : -1;
          point(.5 + side * (keeper ? .09 : .31), keeper ? .417 : 1.09, keeper ? -24 : 61);
          const handle = offset.set(i ? 22 : -16 + slide.position.x, i ? -4.3 : -3.9, 0);
          h.palm.position.lerpVectors(anchor, handle.applyMatrix4(gun.matrixWorld), grip);
          h.palm.quaternion.copy(gun.quaternion);
          h.palm.rotateZ(i ? .45 : -.42);
          h.palm.rotateY(i ? -.17 : .16);
          h.palm.scale.setScalar(pose.scale * (keeper ? 1.31 : 1.32));
          h.reach(anchor, keeper);
        });
      }
      gl.render(scene, camera);
      if (ms < until) frame = requestAnimationFrame(nextFrame);
    };
    let lastFrame = start;
    function nextFrame() {
      const now = performance.now();
      if (now - lastFrame < 15 && now - start < until) {
        frame = requestAnimationFrame(nextFrame);
        return;
      }
      lastFrame = now;
      tick();
    }
    refresh = () => {
      cancelAnimationFrame(frame);
      if (!measure()) return;
      if (!tracking) projectSlot();
      tick();
    };
    refresh();
  }
  function dispose() {
    canvas.removeEventListener("webglcontextlost", onContextLost);
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const texture of textures.values()) texture.dispose();
    flash.material.map?.dispose();
    scene.traverse(o => {
      if (o instanceof T.Mesh || o instanceof T.Sprite) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    gl.dispose();
  }
  return { draw, dispose };
}

export function ActionLayer(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const layer = useRef<ReturnType<typeof createLayer>>();
  useLayoutEffect(() => {
    if (typeof WebGL2RenderingContext === "undefined") return;
    try {
      layer.current = createLayer(ref.current!, props.sprite);
    } catch {
      // The CSS version also works with hardware acceleration disabled.
      return;
    }
    return () => {
      layer.current?.dispose();
      layer.current = undefined;
    };
  }, [props.sprite]);
  useLayoutEffect(() => {
    layer.current?.draw(props);
  }, [props.game, props.raised, props.leaning, props.paused]);
  return <canvas ref={ref} className="r12-action" aria-hidden="true" hidden />;
}
