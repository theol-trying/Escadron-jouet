import * as THREE from 'three';
import type { MapDefinition } from '../../shared/maps/types';
import { getSockBases } from '../../shared/objectives';
import type { SockRoomState, SockTeam } from '../../shared/sockSteal';
import { addCartoonOutline, createCelMaterial } from './toonMaterials';

/**
 * « Vole la chaussette », in 3D: each team's base (a ring of its colour with a faint light column)
 * and its knitted sock (striped, hanging and turning at home, blinking on the floor when dropped,
 * dangling under its carrier).
 */

const TEAM_HEX: Record<SockTeam, number> = { red: 0xef4444, blue: 0x3b82f6 };

function buildSock(team: SockTeam, disposables: Array<{ dispose: () => void }>): THREE.Group {
  const g = new THREE.Group();
  const knit = createCelMaterial(TEAM_HEX[team]);
  const stripe = createCelMaterial(0xffffff);
  const legGeo = new THREE.CylinderGeometry(2.1, 2.1, 7.5, 14);
  const footGeo = new THREE.CylinderGeometry(2.1, 2.1, 5, 14).rotateZ(Math.PI / 2).translate(2.4, -3.75, 0);
  const toeGeo = new THREE.SphereGeometry(2.1, 14, 10).translate(4.9, -3.75, 0);
  const heelGeo = new THREE.SphereGeometry(2.1, 14, 10).translate(0, -3.75, 0);
  const cuffGeo = new THREE.TorusGeometry(2.2, 0.55, 8, 18).rotateX(Math.PI / 2).translate(0, 3.7, 0);
  const bandGeo = new THREE.CylinderGeometry(2.16, 2.16, 0.9, 14);
  disposables.push(knit, stripe, legGeo, footGeo, toeGeo, heelGeo, cuffGeo, bandGeo);
  for (const geo of [legGeo, footGeo, toeGeo, heelGeo]) {
    const m = new THREE.Mesh(geo, knit);
    addCartoonOutline(m, 1.08, undefined, 'toy');
    g.add(m);
  }
  g.add(new THREE.Mesh(cuffGeo, stripe));
  for (const y of [-0.5, 1.6]) {
    const band = new THREE.Mesh(bandGeo, stripe);
    band.position.y = y;
    g.add(band);
  }
  return g;
}

function buildBase(team: SockTeam, height: number, disposables: Array<{ dispose: () => void }>): THREE.Group {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.75 });
  const beamMat = new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.1, depthWrite: false });
  const ringGeo = new THREE.TorusGeometry(13, 0.9, 8, 40).rotateX(Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(4.5, 4.5, height, 16, 1, true);
  disposables.push(ringMat, beamMat, ringGeo, beamGeo);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.name = 'ring';
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.name = 'beam';
  g.add(ring, beam);
  return g;
}

export class SockRenderer {
  readonly group = new THREE.Group();
  private socks: Record<SockTeam, THREE.Group>;
  private bases: Record<SockTeam, THREE.Group>;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(map: MapDefinition) {
    const b = getSockBases(map);
    const hb = map.hardBounds;
    this.socks = { red: buildSock('red', this.disposables), blue: buildSock('blue', this.disposables) };
    this.bases = {
      red: buildBase('red', hb.maxY - hb.minY, this.disposables),
      blue: buildBase('blue', hb.maxY - hb.minY, this.disposables),
    };
    for (const team of ['red', 'blue'] as const) {
      const base = this.bases[team];
      base.position.set(b[team].x, b[team].y, b[team].z);
      const beam = base.getObjectByName('beam');
      if (beam) beam.position.y = (hb.minY + hb.maxY) / 2 - b[team].y;
      this.group.add(base, this.socks[team]);
    }
  }

  /** Places the socks: at home, dropped, or under their carrier (its drawn position, if in sight). */
  public update(state: SockRoomState | null, carrierPos: (id: string) => THREE.Vector3 | null, time: number): void {
    for (const team of ['red', 'blue'] as const) {
      const sock = this.socks[team];
      const base = this.bases[team];
      const s = state?.[team];
      if (!s) {
        sock.visible = false;
        continue;
      }
      const ring = base.getObjectByName('ring');
      if (ring) {
        ring.rotation.y = time * 0.8;
        ring.scale.setScalar(s.home ? 1 + Math.sin(time * 3) * 0.04 : 0.8);
      }
      const carried = s.carrierId ? carrierPos(s.carrierId) : null;
      if (s.carrierId && !carried) {
        sock.visible = false;
        continue;
      }
      sock.visible = true;
      if (carried) {
        // Dangling under the carrier, swinging
        sock.position.set(carried.x, carried.y - 7, carried.z);
        sock.rotation.set(Math.sin(time * 7) * 0.35, time * 2, Math.cos(time * 6) * 0.25);
        sock.scale.setScalar(0.9);
      } else if (s.home) {
        sock.position.set(s.x, s.y + Math.sin(time * 2.2) * 1.2, s.z);
        sock.rotation.set(0, time * 1.2, Math.sin(time * 1.7) * 0.12);
        sock.scale.setScalar(1.1);
      } else {
        // On the floor (or wherever it fell): blinking faster as its return comes near
        sock.position.set(s.x, s.y + 2, s.z);
        sock.rotation.set(0, time * 0.6, Math.PI / 2);
        const fast = s.returnIn < 5 ? 10 : 4;
        sock.visible = Math.sin(time * fast) > -0.6;
        sock.scale.setScalar(1);
      }
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
