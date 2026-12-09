import * as THREE from 'three';
import { LIVING_ROOM_MAP_DESIGN } from '../../../shared/maps/livingRoom';
import type { OrbitMover } from '../../../shared/maps/movers';
import { createWallpaperTexture, createWoodGrainTexture } from '../toonMaterials';
import type { SceneBuildOptions } from '../sceneSetup';
import { createRoomKit } from './sceneKit';
import { addCornerShading, addSunShafts } from './sunShafts';
import type { MapSceneHandles } from './types';
import { markNight } from './nightTags';

/** Cartoon on the television: sky, hills, a sun and a little red plane (the hills scroll). */
function createCartoonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 144);
  sky.addColorStop(0, '#60a5fa');
  sky.addColorStop(1, '#bae6fd');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 144);
  g.fillStyle = '#fde047';
  g.beginPath();
  g.arc(206, 34, 18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  for (const [x, y] of [[40, 30], [120, 22], [170, 52]]) {
    g.beginPath();
    g.arc(x, y, 10, 0, Math.PI * 2);
    g.arc(x + 12, y - 4, 12, 0, Math.PI * 2);
    g.arc(x + 25, y, 9, 0, Math.PI * 2);
    g.fill();
  }
  // Hills drawn so that the left and right edges meet (the texture scrolls sideways)
  g.fillStyle = '#4ade80';
  g.beginPath();
  g.moveTo(0, 144);
  for (let x = 0; x <= 256; x += 4) g.lineTo(x, 108 - Math.sin((x / 256) * Math.PI * 4) * 12 - Math.sin((x / 256) * Math.PI * 2) * 8);
  g.lineTo(256, 144);
  g.fill();
  g.fillStyle = '#16a34a';
  g.beginPath();
  g.moveTo(0, 144);
  for (let x = 0; x <= 256; x += 4) g.lineTo(x, 126 - Math.sin((x / 256) * Math.PI * 6 + 1) * 8);
  g.lineTo(256, 144);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/**
 * « Le salon »: sofa under the windows at the back, coffee table on the rug, television on its
 * cabinet at the front, fireplace with a real fire in the right wall, bookcase and armchair on the
 * left, a ceiling fan turning. Every solid piece mirrors a collider of LIVING_ROOM_MAP_DESIGN; the fan
 * blades follow shared/maps/movers.ts on the room clock.
 */
export function buildLivingRoomScene(scene: THREE.Scene, maxAniso: number, opts: SceneBuildOptions = {}): MapSceneHandles {
  const kit = createRoomKit(scene);
  const { rootGroup, own, mat, addMesh, addBox, addBeam, addSphere } = kit;

  const parquet = own(createWoodGrainTexture(maxAniso));
  parquet.wrapS = parquet.wrapT = THREE.RepeatWrapping;
  parquet.repeat.set(5, 4);
  const wallpaper = own(createWallpaperTexture(maxAniso));
  const wood = own(createWoodGrainTexture(maxAniso));
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;

  const floorMat = mat(0xe8c39e, { map: parquet });
  const wallMat = mat(0xfde7d0, { map: wallpaper });
  const ceilingMat = mat(0xfffbf5);
  const woodMat = mat(0xffffff, { map: wood });
  const darkWoodMat = mat(0x8b5a2b, { map: wood });
  const sofaMat = mat(0x0f766e);
  const sofaLightMat = mat(0x14b8a6);
  const cushionMat = mat(0xfbbf24);
  const cushionMat2 = mat(0xf472b6);
  const armchairMat = mat(0xb91c1c);
  const armchairLightMat = mat(0xef4444);
  const darkMat = mat(0x1f2937);
  const brickMat = mat(0x9a3412);
  const stoneMat = mat(0xd6d3d1);
  const sootMat = mat(0x292524);
  const brassMat = mat(0xd4a017);
  const leafMat = mat(0x16a34a);
  const leafLightMat = mat(0x4ade80);
  const potMat = mat(0xc2410c);
  const shadeMat = mat(0xfef3c7, { emissive: 0xfde68a, emissiveIntensity: 0.6 });
  const bookMats = [mat(0x2563eb), mat(0xdc2626), mat(0x16a34a), mat(0xfacc15), mat(0x7c3aed), mat(0xf97316), mat(0x0ea5e9)];

  kit.addShell(floorMat, wallMat, ceilingMat);

  // Rug under the coffee table: dark border, red field, golden medallion
  for (const [w, d, y, color] of [[190, 120, 0.3, 0x7c2d12], [174, 104, 0.5, 0xdc2626]] as const) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const m = addMesh(g, mat(color), rootGroup, false, false);
    m.position.set(0, y, -40);
    m.castShadow = false;
  }
  const medGeo = new THREE.CircleGeometry(1, 32);
  medGeo.rotateX(-Math.PI / 2);
  medGeo.scale(52, 1, 30);
  const medallion = addMesh(medGeo, mat(0xfbbf24), rootGroup, false, false);
  medallion.position.set(0, 0.7, -40);
  medallion.castShadow = false;

  // Sofa: base, back, arms, seat cushions and two throw cushions
  addBox(-115, 0, -183, 115, 40, -118, sofaMat);
  addBox(-115, 40, -183, 115, 92, -158, sofaMat);
  addBox(-115, 40, -183, -95, 62, -118, sofaLightMat);
  addBox(95, 40, -183, 115, 62, -118, sofaLightMat);
  for (const x0 of [-95, -32, 31]) addBox(x0 + 1, 40, -158, x0 + 63, 46, -120, sofaLightMat, rootGroup, false, false);
  addSphere(-72, 54, -150, 12, cushionMat);
  addSphere(72, 54, -150, 12, cushionMat2);
  for (const x of [-108, 108]) for (const z of [-178, -124]) addBeam(x, -1, z, x, 0.5, z, 3, darkWoodMat, rootGroup, false);

  // Coffee table: top and four legs
  addBox(-65, 32, -72, 65, 40, -10, woodMat);
  for (const [x, z] of [[-58, -65], [58, -65], [-58, -17], [58, -17]]) addBeam(x, 0, z, x, 32, z, 3, darkWoodMat);

  // Television cabinet with its doors, the foot and the screen
  addBox(-95, 0, 148, 95, 44, 183, darkWoodMat);
  for (const x0 of [-92, -1]) addBox(x0, 6, 147.4, x0 + 90, 38, 148, woodMat, rootGroup, false, false);
  for (const x of [-6, 6]) addSphere(x, 22, 147, 2, brassMat, rootGroup, false);
  addBox(-20, 44, 160, 20, 50, 176, darkMat);
  addBox(-80, 50, 166, 80, 140, 174, darkMat);
  const cartoon = own(createCartoonTexture());
  const screenMat = own(new THREE.MeshBasicMaterial({ map: cartoon, color: 0xffffff }));
  const screen = addMesh(new THREE.PlaneGeometry(150, 82), screenMat, rootGroup, false, false);
  screen.position.set(0, 95, 165.6);
  screen.rotation.y = Math.PI;
  // Little plane flying across the cartoon
  const tvPlane = addMesh(new THREE.ConeGeometry(3, 12, 4), own(new THREE.MeshBasicMaterial({ color: 0xef4444 })), rootGroup, false, false);
  tvPlane.rotation.z = Math.PI / 2;
  const tvLight = kit.lamp(new THREE.PointLight(0x93c5fd, 0.5, 260, 1.6));
  tvLight.position.set(0, 95, 140);

  // Fireplace: brick pillars and lintel, stone mantelpiece, sooty back, hearth slab, logs and fire
  addBox(212, 0, -62, 250, 112, -32, brickMat);
  addBox(212, 0, 32, 250, 112, 62, brickMat);
  addBox(212, 72, -32, 250, 112, 32, brickMat);
  addBox(206, 112, -70, 250, 118, 70, stoneMat);
  addBox(246, 0, -32, 250, 72, 32, sootMat, rootGroup, false, false);
  addBox(180, 0, -64, 212, 1.2, 64, stoneMat, rootGroup, false, false);
  addBeam(222, 4, -20, 242, 6, 16, 4, darkWoodMat, rootGroup, false);
  addBeam(224, 4, 18, 242, 6, -14, 4, darkWoodMat, rootGroup, false);
  const flameMats = [0xf97316, 0xfacc15, 0xfef08a].map((color) =>
    own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }))
  );
  const flames: Array<{ mesh: THREE.Mesh; base: number; phase: number }> = [];
  for (let i = 0; i < 9; i++) {
    const layer = i % 3;
    const h = [30, 22, 14][layer];
    const m = addMesh(new THREE.ConeGeometry([9, 6, 3.5][layer], h, 8), flameMats[layer], rootGroup, false, false);
    m.position.set(232 - layer * 1.5, 8 + h / 2, -14 + ((i * 11) % 28));
    m.castShadow = false;
    flames.push({ mesh: m, base: h, phase: i * 1.7 });
  }
  const fireLight = new THREE.PointLight(0xff9a3c, 1.1, 320, 1.5);
  fireLight.position.set(215, 30, 0);
  rootGroup.add(fireLight);
  // Painting above the mantelpiece (a sailing boat)
  addBox(248, 140, -45, 250, 196, 45, woodMat, rootGroup, false, false);
  const paint = addMesh(new THREE.PlaneGeometry(80, 46), mat(0x7dd3fc), rootGroup, false, false);
  paint.position.set(247.8, 168, 0);
  paint.rotation.y = -Math.PI / 2;
  const sail = addMesh(new THREE.ConeGeometry(10, 22, 3), mat(0xffffff), rootGroup, false, false);
  sail.position.set(247.4, 170, 0);
  addBox(246.8, 156, -14, 247.4, 160, 14, mat(0x92400e), rootGroup, false, false);

  // Bookcase: back, sides, shelves and rows of books
  addBox(-250, 0, -110, -246, 192, 30, darkWoodMat);
  addBox(-250, 0, -110, -214, 192, -106, darkWoodMat);
  addBox(-250, 0, 26, -214, 192, 30, darkWoodMat);
  for (let k = 0; k < 6; k++) addBox(-246, k * 37.6, -106, -214, k * 37.6 + 4, 26, darkWoodMat, rootGroup, false);
  addBox(-246, 188, -106, -214, 192, 26, darkWoodMat, rootGroup, false);
  for (let k = 0; k < 5; k++) {
    let z = -104;
    let n = k * 3;
    while (z < 22) {
      const w = 5 + ((n * 7) % 5);
      const h = 22 + ((n * 13) % 10);
      if (z + w > 24) break;
      const tilt = n % 11 === 5;
      const b = addBox(-244, 0, 0, -217, h, w, bookMats[n % bookMats.length], rootGroup, false, false);
      b.position.set(-230.5, k * 37.6 + 4 + h / 2, z + w / 2);
      if (tilt) b.rotation.x = 0.18;
      z += w + 0.6;
      n++;
    }
  }

  // Armchair (seat cushion, back, arms)
  addBox(-232, 0, 92, -158, 38, 168, armchairMat);
  addBox(-212, 38, 108, -160, 44, 152, armchairLightMat, rootGroup, false, false);
  addBox(-232, 38, 92, -212, 90, 168, armchairMat);
  addBox(-232, 38, 92, -158, 58, 108, armchairLightMat);
  addBox(-232, 38, 152, -158, 58, 168, armchairLightMat);

  // Standard lamp with its warm light
  addBeam(196, 0, 150, 196, 165, 150, 2.5, brassMat);
  const lampBase = addMesh(new THREE.CylinderGeometry(14, 16, 3, 20), brassMat);
  lampBase.position.set(196, 1.5, 150);
  const shade = addMesh(new THREE.CylinderGeometry(11, 18, 24, 20, 1, true), shadeMat);
  shade.position.set(196, 178, 150);
  (shade.material as THREE.Material).side = THREE.DoubleSide;
  const lampLight = kit.lamp(new THREE.PointLight(0xffd7a8, 0.9, 320, 1.4));
  lampLight.position.set(196, 172, 150);

  // Big potted plant
  addBox(-205, 0, -180, -165, 34, -140, potMat);
  addBox(-207, 30, -182, -163, 36, -138, potMat, rootGroup, false);
  addBeam(-185, 34, -160, -185, 110, -160, 3, darkWoodMat);
  addSphere(-185, 108, -160, 26, leafMat);
  addSphere(-180, 142, -166, 20, leafLightMat);

  // Windows above the sofa (the draught comes in there) with curtains
  const sky = own(markNight(new THREE.MeshBasicMaterial({ color: 0xbae6fd }), { kind: 'sky' }));
  const win = addMesh(new THREE.PlaneGeometry(150, 72), sky, rootGroup, false, false);
  win.position.set(0, 150, -186.4);
  addBox(-78, 112, -186, 78, 116, -182, mat(0xffffff), rootGroup, false, false);
  addBox(-1.5, 114, -186, 1.5, 186, -184, mat(0xffffff), rootGroup, false, false);
  const curtains: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const c = addBox(-14, 0, -1.5, 14, 104, 1.5, mat(0xfcd34d), rootGroup, false, false);
    c.position.set(side * 92, 148, -182);
    curtains.push(c);
  }
  addBeam(-112, 202, -181, 112, 202, -181, 1.5, brassMat, rootGroup, false);

  // Picture frames on the front wall, either side of the television
  for (const [x, color] of [[-150, 0xfda4af], [150, 0xa5b4fc]] as const) {
    addBox(x - 24, 120, 185, x + 24, 160, 187, woodMat, rootGroup, false, false);
    const p = addMesh(new THREE.PlaneGeometry(40, 32), mat(color), rootGroup, false, false);
    p.position.set(x, 140, 184.8);
    p.rotation.y = Math.PI;
  }

  // Ceiling fan: rod, motor, turning arms and four blades
  const fan = LIVING_ROOM_MAP_DESIGN.movers!.find((m): m is OrbitMover => m.kind === 'orbit')!;
  addBeam(0, 222, 0, 0, 200, 0, 2, brassMat);
  addSphere(0, 196, 0, 9, brassMat);
  const blades = new THREE.Group();
  blades.position.set(fan.cx, fan.cy, fan.cz);
  rootGroup.add(blades);
  for (let i = 0; i < fan.arms; i++) {
    const a = (i * Math.PI * 2) / fan.arms;
    const arm = new THREE.Group();
    arm.rotation.y = -a;
    blades.add(arm);
    addBox(8, -1, -1.5, 30, 1, 1.5, brassMat, arm, false, false);
    addBox(fan.radius - 13, -1.2, -8, fan.radius + 13, 1.2, 8, darkWoodMat, arm, true, false);
  }

  // Destructible props
  const game = kit.destructible('board_game');
  addBox(-45, 40, -55, -12, 46, -28, mat(0x2563eb), game);
  addBox(-44, 46, -54, -13, 47, -29, mat(0xfacc15), game, false);

  const vase = kit.destructible('flower_vase');
  addBeam(29, 40, -41, 29, 56, -41, 6, mat(0x60a5fa), vase);
  const flowerColors = [0xef4444, 0xfacc15, 0xf472b6];
  flowerColors.forEach((color, i) => {
    const a = (i * Math.PI * 2) / 3;
    addBeam(29, 56, -41, 29 + Math.cos(a) * 4, 64, -41 + Math.sin(a) * 4, 0.6, leafMat, vase, false);
    addSphere(29 + Math.cos(a) * 4, 65, -41 + Math.sin(a) * 4, 3, mat(color), vase, false);
  });

  const clock = kit.destructible('mantel_clock');
  addBox(222, 118, -12, 240, 136, 12, woodMat, clock);
  const face = addMesh(new THREE.CircleGeometry(7, 20), mat(0xfffbeb), clock, false, false);
  face.position.set(221.6, 128, 0);
  face.rotation.y = -Math.PI / 2;

  const robot = kit.destructible('toy_robot');
  addBox(122, 0, 99, 140, 6, 115, darkMat, robot);
  addBox(123, 6, 100, 139, 24, 114, mat(0x94a3b8), robot);
  addBox(125, 24, 102, 137, 33, 112, mat(0xcbd5e1), robot);
  for (const dz of [-3, 3]) addSphere(124.5, 29, 107 + dz, 1.6, mat(0xef4444), robot, false);
  addBeam(131, 33, 107, 131, 38, 107, 0.6, darkMat, robot, false);

  const mags = kit.destructible('magazines');
  [0xf472b6, 0x38bdf8, 0xfacc15, 0x4ade80].forEach((color, i) => {
    const m = addBox(-157 + i, i * 3, -111 + i, -129 - i, i * 3 + 3, -89 - i, mat(color), mags);
    m.rotation.y = (i - 1.5) * 0.15;
  });

  // Sun shafts through the windows (with dust) and soft shading in the corners
  const roomFx = [
    kit.own(
      addSunShafts(
        rootGroup,
        [{ center: [0, 150, -185], right: [1, 0, 0], up: [0, 1, 0], width: 150, height: 72, panes: [2, 1], dir: [-0.15, -0.5, 0.85], length: 300, floorY: 0, strength: 0.15 }],
        opts.profile
      )
    ),
    kit.own(addCornerShading(rootGroup, { minX: -251, maxX: 251, minZ: -187, maxZ: 187, height: 224, ceiling: true })),
  ];

  kit.addPowerUpRings(LIVING_ROOM_MAP_DESIGN.powerUpSpots);

  let power = 1;
  return kit.finish(
    (t) => {
      for (const f of roomFx) f.update(t);
      // Fan blades on the shared clock (same place as their colliders)
      blades.rotation.y = -fan.speed * t;
      // The cartoon scrolls; the little plane crosses the screen; the screen goes dark in a blackout
      cartoon.offset.x = (t * 0.04) % 1;
      const k = (t * 0.12) % 1;
      tvPlane.position.set(70 - k * 140, 100 + Math.sin(t * 2) * 10, 165.2);
      tvPlane.visible = power > 0.5;
      screenMat.color.setScalar(0.08 + 0.92 * power);
      shadeMat.emissiveIntensity = 0.6 * power;
      // Flames flicker (the fire does not care about the blackout)
      for (const f of flames) {
        const s = 0.75 + 0.3 * Math.sin(t * 9 + f.phase) * Math.sin(t * 5.3 + f.phase * 2);
        f.mesh.scale.set(1, s, 1);
        f.mesh.position.y = 8 + (f.base * s) / 2;
      }
      fireLight.intensity = 1 + Math.sin(t * 11) * 0.15 + Math.sin(t * 17.3) * 0.1;
      // Curtains sway in the draught
      curtains.forEach((c, i) => (c.rotation.x = Math.sin(t * 0.8 + i) * 0.05));
    },
    (level) => {
      power = level;
    }
  );
}
