import * as THREE from 'three';
import { ARENA_SCALE } from '../../shared/constants';
import { POWERUPS } from '../../shared/powerups';
import type {
  PowerUpId,
  SnapshotPowerUpPickup,
  SnapshotSecondaryProjectile,
  SnapshotVacuum,
} from '../../shared/types';
import { soundEngine } from '../audio/soundEngine';
import type { GlowFx } from './glowFx';
import type { ConfettiFx } from './impactFx';
import { ItemTracker } from './itemTracker';
import type { ParticleAndProjectilePool } from './particlePool';
import { powerUpIconTexture } from './powerUpIcons';
import type { SmokeFx } from './smokeFx';
import { addCartoonOutline, createCelMaterial } from './toonMaterials';

interface PickupVisual {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshToonMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  badge: THREE.Sprite;
  badgeMat: THREE.SpriteMaterial;
  powerUpId: PowerUpId | null;
  /** Colour of its glow in the dark */
  glowHex: number;
}

interface SecondaryProjVisual {
  group: THREE.Group;
  missileBody: THREE.Mesh;
  waterSphere: THREE.Mesh;
  firecrackerBody: THREE.Mesh;
  glueMineBody: THREE.Mesh;
  heavyBombBody: THREE.Mesh;
  dartBody: THREE.Mesh;
  topBody: THREE.Group;
  boomerangBody: THREE.Group;
}

/** Effects the special items and pickups draw with (shared with the rest of the match). */
export interface ExtrasFx {
  glow: GlowFx;
  smoke: SmokeFx;
  pool: ParticleAndProjectilePool;
  confetti: ConfettiFx;
  /** « Qualité graphique » multiplier on the number of effect particles */
  effects: number;
  dt: number;
  /** Seconds since the last server update: items in flight are drawn that much further on */
  age: number;
  /** 1 normally, down to ~0.16 during a blackout: pickups then shine brighter */
  lightLevel: number;
}

const MAX_PICKUPS = 16;
const MAX_SEC_PROJ = 24;

export class MatchExtrasRenderer {
  private pickups: PickupVisual[] = [];
  private secProjs: SecondaryProjVisual[] = [];
  /** Items followed from one update to the next: their end (hit, ran out, taken) gets an effect */
  private readonly projTracker = new ItemTracker<number, SnapshotSecondaryProjectile>((p) => p.id);
  private readonly pickupTracker = new ItemTracker<string, SnapshotPowerUpPickup>((p) => p.id);
  /** Countdown to the next trail puff / spark / drip of each item in flight */
  private readonly trailTimers = new Map<number, number>();

  private vacuumGroup: THREE.Group;
  private vacuumNozzleHead: THREE.Group;
  private vacuumHoseSegments: THREE.Mesh[] = [];
  private vacuumRingMesh: THREE.Mesh;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(scene: THREE.Scene) {
    // 1. Pre-allocated floating Power-Up Pickups pool: a badge with the power-up's pictogram (always
    // facing the camera, readable from afar), a spinning ring in its colour, a soft halo
    const pickupRingGeo = new THREE.TorusGeometry(4.4, 0.34, 8, 32);
    const haloGeo = new THREE.SphereGeometry(5.6, 12, 10);
    this.disposables.push(pickupRingGeo, haloGeo);

    for (let i = 0; i < MAX_PICKUPS; i++) {
      const group = new THREE.Group();
      group.visible = false;

      // The ring never hides the badge: drawn with the see-through things (after the room) without
      // writing depth, the badge comes last
      const ringMat = createCelMaterial(0xfacc15) as THREE.MeshToonMaterial;
      ringMat.transparent = true;
      ringMat.depthWrite = false;
      const ringMesh = new THREE.Mesh(pickupRingGeo, ringMat);
      ringMesh.renderOrder = 1;

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.renderOrder = 1;

      const badgeMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
      const badge = new THREE.Sprite(badgeMat);
      badge.scale.set(6.4, 6.4, 1);
      badge.renderOrder = 2;

      group.add(ringMesh, haloMesh, badge);
      scene.add(group);
      this.disposables.push(ringMat, haloMat, badgeMat);
      this.pickups.push({
        group,
        ringMesh,
        ringMat,
        haloMesh,
        haloMat,
        badge,
        badgeMat,
        powerUpId: null,
        glowHex: 0xfacc15,
      });
    }

    // 2. Pre-allocated Secondary Projectiles pool (nose toward +Z: lookAt aims +Z along the flight)
    const missileGeo = new THREE.ConeGeometry(1.3, 5.4, 10);
    missileGeo.rotateX(Math.PI / 2);
    const waterGeo = new THREE.SphereGeometry(2.4, 12, 10);
    const firecrackerGeo = new THREE.CylinderGeometry(0.95, 0.95, 5.0, 10);
    firecrackerGeo.rotateX(Math.PI / 2);
    const mineGeo = new THREE.DodecahedronGeometry(3.1, 0);
    // The bomber's heavy bomb: a dark egg with tail fins
    const bombGeo = new THREE.SphereGeometry(3, 14, 10);
    bombGeo.scale(1, 1, 1.45);
    const finGeo = new THREE.BoxGeometry(5.4, 0.35, 2);

    const missileMat = createCelMaterial(0xef4444);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.1,
      transparent: true,
      opacity: 0.88,
    });
    const firecrackerMat = createCelMaterial(0xf97316);
    const mineMat = createCelMaterial(0xeab308);
    const bombMat = createCelMaterial(0x374151);
    const finMat = createCelMaterial(0xdc2626);
    // Darts: a thin teal shaft, a silver point, white feathers
    const dartGeo = new THREE.CylinderGeometry(0.32, 0.32, 4.2, 6).rotateX(Math.PI / 2);
    const dartTipGeo = new THREE.ConeGeometry(0.42, 1.4, 6).rotateX(Math.PI / 2).translate(0, 0, 2.8);
    const featherGeo = new THREE.BoxGeometry(0.06, 1.1, 1.3).translate(0, 0.45, -1.7);
    const dartMat = createCelMaterial(0x14b8a6);
    const dartTipMat = createCelMaterial(0xe2e8f0);
    const featherMat = createCelMaterial(0xffffff);
    // Spinning top: indigo body pointing down, a yellow rim, a little handle
    const topBodyGeo = new THREE.ConeGeometry(3.6, 4.4, 16).rotateX(Math.PI).translate(0, -1.6, 0);
    const topRimGeo = new THREE.CylinderGeometry(3.9, 3.9, 1.1, 18).translate(0, 0.9, 0);
    const topHandleGeo = new THREE.CylinderGeometry(0.55, 0.55, 2.6, 8).translate(0, 2.6, 0);
    const topMat = createCelMaterial(0x6366f1);
    const topRimMat = createCelMaterial(0xfde68a);
    this.disposables.push(dartGeo, dartTipGeo, featherGeo, dartMat, dartTipMat, featherMat, topBodyGeo, topRimGeo, topHandleGeo, topMat, topRimMat);
    // Cardboard boomerang: two flat arms in a wide V, spinning flat
    const boomerangArmGeo = new THREE.BoxGeometry(1.6, 0.45, 6.2).translate(0, 0, -2.6);
    const boomerangMat = createCelMaterial(0xc2844a);
    this.disposables.push(boomerangArmGeo, boomerangMat);

    this.disposables.push(
      missileGeo,
      waterGeo,
      firecrackerGeo,
      mineGeo,
      bombGeo,
      finGeo,
      bombMat,
      finMat,
      missileMat,
      waterMat,
      firecrackerMat,
      mineMat
    );

    for (let i = 0; i < MAX_SEC_PROJ; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const missileBody = new THREE.Mesh(missileGeo, missileMat);
      addCartoonOutline(missileBody, 1.1, undefined, 'toy');
      const waterSphere = new THREE.Mesh(waterGeo, waterMat);
      addCartoonOutline(waterSphere, 1.08, undefined, 'toy');
      const firecrackerBody = new THREE.Mesh(firecrackerGeo, firecrackerMat);
      addCartoonOutline(firecrackerBody, 1.1, undefined, 'toy');
      const glueMineBody = new THREE.Mesh(mineGeo, mineMat);
      addCartoonOutline(glueMineBody, 1.08, undefined, 'toy');

      const heavyBombBody = new THREE.Mesh(bombGeo, bombMat);
      addCartoonOutline(heavyBombBody, 1.08, undefined, 'toy');
      for (const rot of [0, Math.PI / 2]) {
        const fin = new THREE.Mesh(finGeo, finMat);
        fin.position.z = -4;
        fin.rotation.z = rot;
        heavyBombBody.add(fin);
      }

      const dartBody = new THREE.Mesh(dartGeo, dartMat);
      dartBody.add(new THREE.Mesh(dartTipGeo, dartTipMat));
      for (const rot of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
        const f = new THREE.Mesh(featherGeo, featherMat);
        f.rotation.z = rot;
        dartBody.add(f);
      }
      addCartoonOutline(dartBody, 1.25, undefined, 'toy');
      const topBody = new THREE.Group();
      const topCone = new THREE.Mesh(topBodyGeo, topMat);
      addCartoonOutline(topCone, 1.08, undefined, 'toy');
      const topRim = new THREE.Mesh(topRimGeo, topRimMat);
      addCartoonOutline(topRim, 1.08, undefined, 'toy');
      topBody.add(topCone, topRim, new THREE.Mesh(topHandleGeo, topMat));

      const boomerangBody = new THREE.Group();
      for (const a of [-0.7, 0.7]) {
        const arm = new THREE.Mesh(boomerangArmGeo, boomerangMat);
        arm.rotation.y = a;
        addCartoonOutline(arm, 1.1, undefined, 'toy');
        boomerangBody.add(arm);
      }

      group.add(missileBody, waterSphere, firecrackerBody, glueMineBody, heavyBombBody, dartBody, topBody, boomerangBody);
      scene.add(group);
      this.secProjs.push({
        group,
        missileBody,
        waterSphere,
        firecrackerBody,
        glueMineBody,
        heavyBombBody,
        dartBody,
        topBody,
        boomerangBody,
      });
    }

    // 3. Giant Cartoon Vacuum Cleaner ("L'aspirateur arrive !") + Shrinking Safe Ring
    this.vacuumGroup = new THREE.Group();
    this.vacuumGroup.visible = false;
    this.vacuumNozzleHead = new THREE.Group();

    const vacRedMat = createCelMaterial(0xdc2626);
    const vacChromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.78,
      roughness: 0.22,
    });
    const vacDarkMat = createCelMaterial(0x1e293b);
    const vacEyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const vacEyePupil = new THREE.MeshBasicMaterial({ color: 0x09090b });

    // Wide flared suction mouth + neck collar
    const mouthGeo = new THREE.BoxGeometry(36, 15, 18);
    const neckGeo = new THREE.CylinderGeometry(9.5, 11.5, 22, 14);
    const intakeRimGeo = new THREE.BoxGeometry(38, 17, 4);
    const eyeGeo = new THREE.SphereGeometry(3.2, 10, 8);
    const pupilGeo = new THREE.SphereGeometry(1.6, 8, 8);
    const hoseSegGeo = new THREE.CylinderGeometry(8.5, 8.5, 14, 12);

    this.disposables.push(
      vacRedMat,
      vacChromeMat,
      vacDarkMat,
      vacEyeWhite,
      vacEyePupil,
      mouthGeo,
      neckGeo,
      intakeRimGeo,
      eyeGeo,
      pupilGeo,
      hoseSegGeo
    );

    const mouthMesh = new THREE.Mesh(mouthGeo, vacRedMat);
    mouthMesh.castShadow = true;
    addCartoonOutline(mouthMesh, 1.04, undefined, 'toy');

    const rimMesh = new THREE.Mesh(intakeRimGeo, vacChromeMat);
    rimMesh.position.set(0, -1, 8.5);
    addCartoonOutline(rimMesh, 1.04, undefined, 'toy');

    const neckMesh = new THREE.Mesh(neckGeo, vacChromeMat);
    neckMesh.position.set(0, 16, -2);
    addCartoonOutline(neckMesh, 1.05, undefined, 'toy');

    // Cartoon angry/googly eyes on top of the vacuum head
    for (const sx of [-7.5, 7.5]) {
      const eye = new THREE.Mesh(eyeGeo, vacEyeWhite);
      eye.position.set(sx, 8.5, 7);
      const pupil = new THREE.Mesh(pupilGeo, vacEyePupil);
      pupil.position.set(sx, 8.2, 9.6);
      this.vacuumNozzleHead.add(eye, pupil);
    }

    this.vacuumNozzleHead.add(mouthMesh, rimMesh, neckMesh);
    this.vacuumGroup.add(this.vacuumNozzleHead);

    // Flexible dark ribbed vacuum hose curving up toward the ceiling
    for (let s = 0; s < 10; s++) {
      const seg = new THREE.Mesh(hoseSegGeo, s % 2 === 0 ? vacDarkMat : vacChromeMat);
      seg.position.set(0, 28 + s * 13, -4 - s * 5);
      seg.rotation.x = -0.32;
      this.vacuumGroup.add(seg);
      this.vacuumHoseSegments.push(seg);
    }
    // Giant room-scale prop: grows with the arena (its suction radius does too)
    this.vacuumGroup.scale.setScalar(ARENA_SCALE);
    scene.add(this.vacuumGroup);

    // Shrinking safe-zone perimeter danger ring
    const ringGeo = new THREE.TorusGeometry(1, 0.02, 8, 48);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.42,
    });
    this.disposables.push(ringGeo, ringMat);
    this.vacuumRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.vacuumRingMesh.position.y = 82 * ARENA_SCALE;
    this.vacuumRingMesh.visible = false;
    scene.add(this.vacuumRingMesh);
  }

  /** New match or new round: items cleared by the server must not burst all at once. */
  public resetTracking(): void {
    this.projTracker.reset();
    this.pickupTracker.reset();
    this.trailTimers.clear();
  }

  public syncAndAnimate(
    elapsedTime: number,
    powerUps: SnapshotPowerUpPickup[],
    secProjectiles: SnapshotSecondaryProjectile[],
    vacuum: SnapshotVacuum | null,
    activeMode: boolean,
    fx?: ExtrasFx
  ): void {
    if (!activeMode || !fx) {
      this.resetTracking();
    } else {
      // Items that just ended (hit something, ran out, were taken) get their burst
      for (const sp of this.projTracker.update(secProjectiles).removed) {
        this.trailTimers.delete(sp.id);
        this.itemEnded(sp, fx);
      }
      for (const pu of this.pickupTracker.update(powerUps).removed) this.pickupTaken(pu, fx);
    }

    // 1. Power-ups
    const blackout = fx ? Math.max(0, Math.min(1, (1 - fx.lightLevel) / 0.84)) : 0;
    for (let i = 0; i < MAX_PICKUPS; i++) {
      const slot = this.pickups[i];
      if (!activeMode || i >= powerUps.length) {
        slot.group.visible = false;
        continue;
      }
      const pu = powerUps[i];
      slot.group.visible = true;
      slot.group.position.set(pu.x, pu.y + Math.sin(elapsedTime * 3.4 + i) * 2.2, pu.z);
      slot.ringMesh.rotation.y = elapsedTime * 2.4 + i;
      slot.ringMesh.rotation.x = Math.sin(elapsedTime * 1.8 + i) * 0.35;
      const pulse = 1 + Math.sin(elapsedTime * 4.5 + i) * 0.14;
      slot.haloMesh.scale.setScalar(pulse);
      slot.badge.scale.setScalar(6.4 * (1 + Math.sin(elapsedTime * 4.5 + i + 1.2) * 0.05));

      if (slot.powerUpId !== pu.powerUpId) {
        slot.powerUpId = pu.powerUpId;
        const def = POWERUPS[pu.powerUpId];
        slot.ringMat.color.set(def.colorHex);
        slot.haloMat.color.set(def.accentHex);
        slot.badgeMat.map = powerUpIconTexture(pu.powerUpId);
        slot.badgeMat.needsUpdate = true;
        slot.glowHex = new THREE.Color(def.colorHex).getHex();
      }
      // In the dark (blackout) the pickups glow so they can still be found
      if (fx && blackout > 0.02) {
        fx.glow.add(slot.group.position.x, slot.group.position.y, slot.group.position.z, 9 * pulse, slot.glowHex, 0.65 * blackout);
      }
    }

    // 2. Secondary projectiles (drawn a little further along their flight since the last update)
    const age = fx ? Math.min(0.1, Math.max(0, fx.age)) : 0;
    for (let i = 0; i < MAX_SEC_PROJ; i++) {
      const slot = this.secProjs[i];
      if (!activeMode || i >= secProjectiles.length) {
        slot.group.visible = false;
        continue;
      }
      const sp = secProjectiles[i];
      slot.group.visible = true;
      slot.group.position.set(sp.x + sp.vx * age, sp.y + sp.vy * age, sp.z + sp.vz * age);
      const speed = Math.hypot(sp.vx, sp.vy, sp.vz);
      if (speed > 0.5) {
        slot.group.lookAt(slot.group.position.x + sp.vx, slot.group.position.y + sp.vy, slot.group.position.z + sp.vz);
      }

      slot.missileBody.visible = sp.kind === 'rubber_missile';
      slot.waterSphere.visible = sp.kind === 'water_bomb';
      slot.firecrackerBody.visible = sp.kind === 'firecracker';
      slot.glueMineBody.visible = sp.kind === 'glue_mine';
      slot.heavyBombBody.visible = sp.kind === 'heavy_bomb';
      slot.dartBody.visible = sp.kind === 'dart';
      slot.topBody.visible = sp.kind === 'spinning_top';
      slot.boomerangBody.visible = sp.kind === 'boomerang';
      if (sp.kind === 'boomerang') {
        // Flat and whirling
        slot.group.rotation.set(0, elapsedTime * 22 + i, 0);
      }
      if (sp.kind === 'spinning_top') {
        // The top stays upright and spins, wobbling a little
        slot.group.rotation.set(Math.sin(elapsedTime * 5 + i) * 0.18, elapsedTime * 16, Math.cos(elapsedTime * 5 + i) * 0.18);
      }
      slot.waterSphere.scale.set(1, 1, 1);
      slot.glueMineBody.scale.setScalar(1);
      if (sp.kind === 'glue_mine') {
        slot.glueMineBody.rotation.y = elapsedTime * 2.5 + i;
        slot.glueMineBody.rotation.z = elapsedTime * 1.6;
        slot.glueMineBody.scale.setScalar(1 + Math.sin(elapsedTime * 4.5 + i) * 0.1);
      } else if (sp.kind === 'water_bomb') {
        // The water balloon wobbles as it flies
        const w = Math.sin(elapsedTime * 18 + i) * 0.12;
        slot.waterSphere.scale.set(1 + w, 1 - w, 1 + w * 0.5);
      }
      if (fx) this.itemTrail(sp, slot.group.position, speed, fx);
    }

    // 3. Giant Cartoon Vacuum Cleaner
    if (activeMode && vacuum?.active) {
      this.vacuumGroup.visible = true;
      this.vacuumGroup.position.set(vacuum.x, vacuum.y, vacuum.z);
      // Tilt nozzle slightly toward room center while sweeping
      this.vacuumNozzleHead.rotation.y = Math.atan2(-vacuum.x, -vacuum.z);
      this.vacuumNozzleHead.rotation.z = Math.sin(elapsedTime * 4) * 0.08;

      this.vacuumRingMesh.visible = true;
      this.vacuumRingMesh.scale.setScalar(Math.max(12, vacuum.safeRadius));
      this.vacuumRingMesh.position.y = (82 + Math.sin(elapsedTime * 3) * 4) * ARENA_SCALE;
    } else {
      this.vacuumGroup.visible = false;
      this.vacuumRingMesh.visible = false;
    }
  }

  /**
   * What an item leaves behind as it flies: smoke and engine glow for the missile, a crackling
   * fuse for the firecracker, drops for the water balloon and the glue.
   */
  private itemTrail(sp: SnapshotSecondaryProjectile, pos: THREE.Vector3, speed: number, fx: ExtrasFx): void {
    const inv = speed > 0.5 ? 1 / speed : 0;
    // Tail of the item (opposite its flight)
    const back = sp.kind === 'rubber_missile' ? 3.2 : sp.kind === 'firecracker' ? 2.9 : 0;
    const tx = pos.x - sp.vx * inv * back;
    const ty = pos.y - sp.vy * inv * back;
    const tz = pos.z - sp.vz * inv * back;
    const flicker = 0.7 + 0.3 * Math.sin(performance.now() * 0.05 + sp.id);
    if (sp.kind === 'rubber_missile') fx.glow.add(tx, ty, tz, 3.2 * flicker, 0xff9a3c, 0.9);
    else if (sp.kind === 'spinning_top') fx.glow.add(pos.x, pos.y, pos.z, 6 * flicker, 0xa5b4fc, 0.45);
    else if (sp.kind === 'glitter_decoy') {
      // The cloud shimmers in every colour
      const hue = (performance.now() * 0.0004 + sp.id * 0.13) % 1;
      fx.glow.add(pos.x, pos.y, pos.z, 16 * flicker, new THREE.Color().setHSL(hue, 0.9, 0.7).getHex(), 0.5);
    }
    else if (sp.kind === 'firecracker') {
      fx.glow.add(tx, ty, tz, 2.6 * flicker, 0xfff1b0, 1);
      fx.glow.add(tx, ty, tz, 4.5 * flicker, 0xff7a1a, 0.5);
    }

    let wait = Math.max(-0.2, (this.trailTimers.get(sp.id) ?? 0) - fx.dt);
    const rate = Math.max(0.3, fx.effects);
    while (wait <= 0) {
      if (sp.kind === 'rubber_missile') {
        fx.smoke.puff(tx, ty, tz, 0.12, 2.3, 0.75);
        wait += 0.035 / rate;
      } else if (sp.kind === 'firecracker') {
        fx.pool.spawnBurst(tx, ty, tz, 2, [0xfde047, 0xffffff, 0xf97316], 22, 0.55, 30, 0.22);
        fx.smoke.puff(tx, ty, tz, 0.25, 1.2, 0.45);
        wait += 0.03 / rate;
      } else if (sp.kind === 'water_bomb') {
        fx.pool.spawnBurst(pos.x, pos.y - 2, pos.z, 1, [0x7dd3fc, 0xe0f2fe], 6, 0.6, 90, 0.5);
        wait += 0.07 / rate;
      } else if (sp.kind === 'dart') {
        // A faint streak behind the dart
        fx.pool.spawnBurst(pos.x, pos.y, pos.z, 1, [0x5eead4, 0xffffff], 4, 0.25, 0, 0.18);
        wait += 0.025 / rate;
      } else if (sp.kind === 'spinning_top') {
        // Sparks thrown off the rim as it spins
        const a = performance.now() * 0.02 + sp.id;
        fx.pool.spawnBurst(pos.x + Math.cos(a) * 4, pos.y + 1, pos.z + Math.sin(a) * 4, 1, [0xfde68a, 0xa5b4fc, 0xffffff], 18, 0.4, 20, 0.25);
        wait += 0.05 / rate;
      } else if (sp.kind === 'glitter_decoy') {
        // A swirl of glitter: little sparks of every colour all around the cloud
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 10;
          fx.pool.spawnBurst(
            pos.x + Math.cos(a) * r,
            pos.y + (Math.random() - 0.5) * 8,
            pos.z + Math.sin(a) * r,
            1,
            [0xf0abfc, 0xfde047, 0x67e8f9, 0xffffff, 0x86efac],
            10,
            0.8,
            -4,
            0.7
          );
        }
        wait += 0.03 / rate;
      } else if (sp.kind === 'boomerang') {
        // A faint whirl of dust behind it
        fx.pool.spawnBurst(pos.x, pos.y, pos.z, 1, [0xe7c9a0, 0xffffff], 5, 0.3, 0, 0.2);
        wait += 0.04 / rate;
      } else if (sp.kind === 'heavy_bomb') {
        // A thin trail of smoke behind the falling bomb
        fx.smoke.puff(pos.x, pos.y, pos.z, 0.1, 1.6, 0.5);
        wait += 0.06 / rate;
      } else {
        // Glue drips slowly off the mine
        fx.pool.spawnBurst(pos.x, pos.y - 2.8, pos.z, 1, [0xeab308, 0xfef08a], 3, 0.9, 60, 0.7);
        wait += 0.28 / rate;
      }
    }
    this.trailTimers.set(sp.id, wait);
  }

  /** A special item just ended (hit something or ran out): its burst. The water bomb has its own splash. */
  private itemEnded(sp: SnapshotSecondaryProjectile, fx: ExtrasFx): void {
    const { x, y, z } = sp;
    const pos = { x, y, z };
    const n = (base: number, extra: number) => Math.round(base + extra * fx.effects);
    if (sp.kind === 'rubber_missile') {
      fx.glow.flash(x, y, z, 12, 0xff8a65, 0.25, 0.9);
      fx.glow.shockwave(x, y, z, 11, 0xfca5a5, 0.35);
      fx.pool.spawnBurst(x, y, z, n(6, 10), [0xef4444, 0xfef08a, 0xffffff], 55, 1.3, 30, 0.45);
      fx.smoke.puff(x, y, z, 0.2, 5, 0.9);
    } else if (sp.kind === 'firecracker') {
      // Bang: flash, shockwave, red and gold confetti
      fx.glow.flash(x, y, z, 20, 0xffd27a, 0.35, 0.8);
      fx.glow.flash(x, y, z, 8, 0xffffff, 0.15, 1.5);
      fx.glow.shockwave(x, y, z, 22, 0xfde68a, 0.45);
      fx.pool.spawnBurst(x, y, z, n(8, 14), [0xfde047, 0xffffff, 0xf97316], 75, 1.2, 30, 0.4);
      fx.confetti.burst(x, y, z, n(10, 34), [0xef4444, 0xfacc15, 0xf97316, 0xffffff], 65);
      fx.smoke.puff(x, y, z, 0.35, 6, 1);
      soundEngine.playPopExplosion(pos);
      soundEngine.playConfetti(pos);
    } else if (sp.kind === 'heavy_bomb') {
      // Big blast: flash, wide shockwave, sparks and a cloud of smoke
      fx.glow.flash(x, y, z, 30, 0xffb347, 0.4, 0.9);
      fx.glow.flash(x, y, z, 12, 0xffffff, 0.18, 1.4);
      fx.glow.shockwave(x, y, z, 50, 0xfdba74, 0.5);
      fx.pool.spawnBurst(x, y, z, n(12, 18), [0xf97316, 0xfde047, 0x374151], 85, 1.4, 40, 0.5);
      fx.smoke.puff(x, y, z, 0.5, 9, 1.3);
      soundEngine.playPopExplosion(pos);
      soundEngine.playPopExplosion(pos);
    } else if (sp.kind === 'dart') {
      fx.glow.flash(x, y, z, 6, 0x99f6e4, 0.15, 0.8);
      fx.pool.spawnBurst(x, y, z, n(4, 6), [0x14b8a6, 0xffffff, 0xe2e8f0], 35, 0.9, 30, 0.3);
    } else if (sp.kind === 'spinning_top') {
      fx.glow.flash(x, y, z, 16, 0xa5b4fc, 0.3, 0.9);
      fx.glow.shockwave(x, y, z, 16, 0xfde68a, 0.4);
      fx.pool.spawnBurst(x, y, z, n(8, 12), [0x6366f1, 0xfde68a, 0xffffff], 60, 1.2, 30, 0.45);
      fx.confetti.burst(x, y, z, n(6, 18), [0x6366f1, 0xfde68a, 0xa5b4fc], 50);
      soundEngine.playPopExplosion(pos);
    } else if (sp.kind === 'glitter_decoy') {
      // The last glitter falls like snow
      fx.pool.spawnBurst(x, y, z, n(10, 16), [0xf0abfc, 0xfde047, 0x67e8f9, 0xffffff], 25, 1.4, 20, 0.6);
    } else if (sp.kind === 'boomerang') {
      fx.pool.spawnBurst(x, y, z, n(4, 6), [0xc2844a, 0xe7c9a0, 0xffffff], 30, 0.9, 40, 0.35);
    } else if (sp.kind === 'glue_mine') {
      fx.glow.flash(x, y, z, 9, 0xfde047, 0.25, 0.7);
      fx.pool.spawnBurst(x, y, z, n(8, 10), [0xeab308, 0xfef9c3, 0xfacc15], 30, 1.4, 70, 0.6);
      soundEngine.playSplash('glue', pos);
    }
  }

  /** Someone took a pickup: a coloured pop where it was. */
  private pickupTaken(pu: SnapshotPowerUpPickup, fx: ExtrasFx): void {
    const def = POWERUPS[pu.powerUpId];
    const color = new THREE.Color(def.colorHex).getHex();
    const accent = new THREE.Color(def.accentHex).getHex();
    fx.glow.flash(pu.x, pu.y, pu.z, 14, color, 0.3, 1.1);
    fx.glow.shockwave(pu.x, pu.y, pu.z, 9, accent, 0.35);
    fx.pool.spawnBurst(pu.x, pu.y, pu.z, Math.round(8 + 12 * fx.effects), [color, accent, 0xffffff], 45, 1.2, 25, 0.5);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
