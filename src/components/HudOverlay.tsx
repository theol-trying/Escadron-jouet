import { PLANE_ARCHETYPES } from '../../shared/planes';
import { a11y, hullColor } from '../settings/accessibility';
import { mouseStick } from '../input/mouseCapture';
import type { ControlScheme } from '../settings/gameplaySettings';
import { useImperativeHandle, useRef, useState, forwardRef, type MutableRefObject } from 'react';
import { ChevronLeft, ChevronRight, Pause, Volume2, VolumeX } from 'lucide-react';
import { POWERUPS } from '../../shared/powerups';
import type { KillFeedEntry, PlaneId, RoomState } from '../../shared/types';
import type { HudFrameData } from '../engine/engineTypes';
import { powerUpIconUrl } from '../engine/powerUpIconDraw';
import { FR } from '../i18n/fr';
import { CockpitDashboard, type CockpitHandle } from './CockpitDashboard';
import { drawMinimap } from './hud/drawMinimap';
import { contagionPanelText, escalationPanelText, firecrackerPanelText, formatTimer, objectivePanelText, planeLabelPieces, statusBadgesHtml, survivalPanelText } from './hud/hudText';
import { isTeamMode } from '../../shared/rules';
import { KillFeedList } from './hud/KillFeedList';
import { OwnedUpgrades, UpgradeCards } from './hud/UpgradeCards';
import { QuickChatList } from './hud/QuickChat';
import { CountdownOverlay, PauseModal, RoundEndBanner, ScoreboardModal, SpeedLinesSvg } from './hud/MatchOverlays';
import { TouchControls, type TouchInputState } from './TouchControls';
import type { QuickChatLine } from '../hooks/useGameSocket';

export interface HudHandle {
  updateFrame: (data: HudFrameData, aimX: number, aimY: number, boosting: boolean) => void;
}

interface HudOverlayProps {
  room: RoomState;
  localPlayerId: string;
  ping: number;
  muted: boolean;
  paused: boolean;
  showScoreboard: boolean;
  killFeed: KillFeedEntry[];
  quickChat: QuickChatLine[];
  touchEnabled: boolean;
  touchInputRef: MutableRefObject<TouchInputState>;
  onUseSecondary: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onResume: () => void;
  onQuitToMenu: () => void;
  /** Pause menu: steering scheme, settings and keys */
  controlScheme: ControlScheme;
  onChangeControlScheme: (scheme: ControlScheme) => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onSpectatorCycle: (dir: -1 | 1) => void;
  /** « Revoir l'action »: key name (as set by the player) and the toggle */
  replayKeyLabel: string;
  /** Camera key name (out of the round: « réalisateur » ↔ chosen pilot) */
  cameraKeyLabel: string;
  /** Keys of the plane's power and of the special item, as set by the player */
  powerKeyLabel: string;
  specialKeyLabel: string;
  onToggleReplay: () => void;
  /** « Survie »: the improvement card chosen between two waves */
  onPickUpgrade: (index: number) => void;
}

export const HudOverlay = forwardRef<HudHandle, HudOverlayProps>(function HudOverlay(
  {
    room,
    localPlayerId,
    ping,
    muted,
    paused,
    showScoreboard,
    killFeed,
    quickChat,
    touchEnabled,
    touchInputRef,
    onUseSecondary,
    onToggleMute,
    onTogglePause,
    onResume,
    onQuitToMenu,
    controlScheme,
    onChangeControlScheme,
    onOpenSettings,
    onOpenControls,
    onSpectatorCycle,
    replayKeyLabel,
    cameraKeyLabel,
    powerKeyLabel,
    specialKeyLabel,
    onToggleReplay,
    onPickUpgrade,
  },
  ref
) {
  const survivalMe = room.settings.mode === 'survival' ? room.players.find((p) => p.id === localPlayerId) : undefined;
  // Our team (allies / enemies of the markers for colour-blind players)
  const localTeam = room.players.find((p) => p.id === localPlayerId)?.team ?? null;
  const bossBarRef = useRef<HTMLDivElement>(null);
  const bossFillRef = useRef<HTMLDivElement>(null);
  const hpFillRef = useRef<HTMLDivElement>(null);
  const hpTextRef = useRef<HTMLSpanElement>(null);
  const boostFillRef = useRef<HTMLDivElement>(null);
  const heatFillRef = useRef<HTMLDivElement>(null);
  const overheatBadgeRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const mobileSpeedRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const livesWrapRef = useRef<HTMLDivElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  /** « Clavier + souris »: line from the centre to the virtual stick (longer = faster turn) */
  const stickSvgRef = useRef<SVGSVGElement>(null);
  const stickLineRef = useRef<SVGLineElement>(null);
  const stickShadowRef = useRef<SVGLineElement>(null);
  const stickDotRef = useRef<SVGCircleElement>(null);
  const stickRingRef = useRef<SVGCircleElement>(null);
  const captureHintRef = useRef<HTMLDivElement>(null);
  const pausedNowRef = useRef(paused);
  pausedNowRef.current = paused;
  /** The real crosshair (where pellets go), its hit marker, damage arrows, low-hull vignette */
  const crosshairRef = useRef<HTMLDivElement>(null);
  const hitMarkRef = useRef<SVGSVGElement>(null);
  const damageArrowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const missileAlertRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const speedLinesRef = useRef<SVGSVGElement>(null);
  const oobBannerRef = useRef<HTMLDivElement>(null);
  const oobCountdownRef = useRef<HTMLSpanElement>(null);
  const spectatorBarRef = useRef<HTMLDivElement>(null);
  const touchWrapRef = useRef<HTMLDivElement>(null);
  const spectatorNameRef = useRef<HTMLSpanElement>(null);
  const spectatorModeRef = useRef<HTMLDivElement>(null);
  const spectatorHintRef = useRef<HTMLDivElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);
  const labelsContainerRef = useRef<HTMLDivElement>(null);
  /** Name tags reused from frame to frame (content rewritten only when it changes) */
  const labelPoolRef = useRef<Array<{ el: HTMLDivElement; html: string; transform: string; shown: boolean }>>([]);
  const lastBadgesRef = useRef('');
  const secondarySlotRef = useRef<HTMLDivElement>(null);
  const secondaryNameRef = useRef<HTMLDivElement>(null);
  const secondaryUsesRef = useRef<HTMLSpanElement>(null);
  const secondaryIconRef = useRef<HTMLImageElement>(null);
  const powerSlotRef = useRef<HTMLDivElement>(null);
  const powerIconRef = useRef<HTMLSpanElement>(null);
  const powerNameRef = useRef<HTMLDivElement>(null);
  const powerBarRef = useRef<HTMLDivElement>(null);
  const powerStateRef = useRef<HTMLSpanElement>(null);
  // Read by the per-frame update (props of the last render)
  const keyLabelsRef = useRef({ power: powerKeyLabel, special: specialKeyLabel });
  keyLabelsRef.current = { power: powerKeyLabel, special: specialKeyLabel };
  const touchSecondaryBtnRef = useRef<HTMLButtonElement>(null);
  const touchSecondaryLabelRef = useRef<HTMLSpanElement>(null);
  const statusBadgesRef = useRef<HTMLDivElement>(null);
  const mobileStatusBadgesRef = useRef<HTMLDivElement>(null);
  const vacuumBannerRef = useRef<HTMLDivElement>(null);
  // Objective modes: panel under the round bar + marker toward the next ring / the zone
  const objectivePanelRef = useRef<HTMLDivElement>(null);
  const objTitleRef = useRef<HTMLDivElement>(null);
  const objMainRef = useRef<HTMLDivElement>(null);
  const objSubRef = useRef<HTMLDivElement>(null);
  const objBarRef = useRef<HTMLDivElement>(null);
  const objMarkerRef = useRef<HTMLDivElement>(null);
  const roomEventRef = useRef<HTMLDivElement>(null);
  const objArrowRef = useRef<HTMLDivElement>(null);
  const objDistRef = useRef<HTMLSpanElement>(null);
  const topLeftPanelRef = useRef<HTMLDivElement>(null);
  const bottomRightPanelRef = useRef<HTMLDivElement>(null);
  const cockpitRef = useRef<CockpitHandle>(null);
  const replayPromptRef = useRef<HTMLButtonElement>(null);
  const replayBannerRef = useRef<HTMLDivElement>(null);
  const replayBarRef = useRef<HTMLDivElement>(null);
  const replayKillerRef = useRef<HTMLSpanElement>(null);
  const replayTitleRef = useRef<HTMLSpanElement>(null);
  const replayHintRef = useRef<HTMLSpanElement>(null);
  // Plane whose instrument panel is shown (null = chase view); changes rarely, so React state is fine
  const [cockpitPlane, setCockpitPlane] = useState<PlaneId | null>(null);
  const cockpitPlaneRef = useRef<PlaneId | null>(null);

  useImperativeHandle(ref, () => ({
    updateFrame(data: HudFrameData, aimX: number, aimY: number, boosting: boolean) {
      // Cockpit view: the plane's own instrument panel replaces the status and speed panels
      const cockpitNow = data.cockpit && data.alive ? data.planeId : null;
      if (cockpitNow !== cockpitPlaneRef.current) {
        cockpitPlaneRef.current = cockpitNow;
        setCockpitPlane(cockpitNow);
      }
      if (cockpitNow) cockpitRef.current?.update(data);

      // « Revoir l'action »: offer once shot down, banner and progress while replaying
      if (replayPromptRef.current) replayPromptRef.current.style.display = data.replay.available ? 'flex' : 'none';
      if (replayBannerRef.current) replayBannerRef.current.style.display = data.replay.active ? 'flex' : 'none';
      if (data.replay.active) {
        if (replayBarRef.current) replayBarRef.current.style.width = `${Math.min(100, data.replay.progress * 100)}%`;
        const fb = data.replay.finalBlow;
        if (replayTitleRef.current) {
          const title = fb ? FR.hud.finalBlowTitle : FR.hud.replayTitle;
          if (replayTitleRef.current.textContent !== title) replayTitleRef.current.textContent = title;
        }
        if (replayHintRef.current) {
          const hint = fb ? FR.hud.finalBlowSkip : FR.hud.replayLive;
          if (replayHintRef.current.textContent !== hint) replayHintRef.current.textContent = hint;
        }
        if (replayKillerRef.current) {
          const who = fb
            ? data.replay.killerName
              ? FR.hud.finalBlowBy(data.replay.killerName, fb.victimName)
              : FR.hud.finalBlowCrash(fb.victimName)
            : data.replay.killerName
              ? `${FR.hud.replayBy} ${data.replay.killerName}`
              : '';
          if (replayKillerRef.current.textContent !== who) replayKillerRef.current.textContent = who;
        }
      }

      // Objective modes panel
      const obj = data.objective;
      if (objectivePanelRef.current) objectivePanelRef.current.style.display = obj ? 'block' : 'none';
      if (obj && objTitleRef.current && objMainRef.current && objSubRef.current && objBarRef.current) {
        const t = objectivePanelText(obj);
        objTitleRef.current.textContent = t.title;
        objMainRef.current.textContent = t.main;
        objSubRef.current.textContent = t.sub;
        objBarRef.current.style.width = `${t.barPct}%`;
        objBarRef.current.style.backgroundColor = t.barColor;
      }
      // « Survie »: the wave panel takes the objective panel place
      const surv = room.settings.mode === 'survival' ? room.survival : null;
      if (surv && objectivePanelRef.current && objTitleRef.current && objMainRef.current && objSubRef.current && objBarRef.current) {
        const t = survivalPanelText(surv, data.roundTimer);
        objectivePanelRef.current.style.display = 'block';
        objTitleRef.current.textContent = t.title;
        objMainRef.current.textContent = t.main;
        objSubRef.current.textContent = t.sub;
        objBarRef.current.style.width = `${t.barPct}%`;
        objBarRef.current.style.backgroundColor = t.barColor;
      }
      // « Contagion »: pilots and flies left, in the same place
      if (room.settings.mode === 'contagion' && objectivePanelRef.current && objTitleRef.current && objMainRef.current && objSubRef.current && objBarRef.current) {
        const t = contagionPanelText(room.players, localPlayerId);
        objectivePanelRef.current.style.display = 'block';
        objTitleRef.current.textContent = t.title;
        objMainRef.current.textContent = t.main;
        objSubRef.current.textContent = t.sub;
        objBarRef.current.style.width = `${t.barPct}%`;
        objBarRef.current.style.backgroundColor = t.barColor;
      }
      // « Escalade des jouets »: our step on the ladder, in the same place
      if (room.settings.mode === 'toy_escalation' && objectivePanelRef.current && objTitleRef.current && objMainRef.current && objSubRef.current && objBarRef.current) {
        const t = escalationPanelText(room.players, localPlayerId, (id) => PLANE_ARCHETYPES[id].nameFr);
        objectivePanelRef.current.style.display = 'block';
        objTitleRef.current.textContent = t.title;
        objMainRef.current.textContent = t.main;
        objSubRef.current.textContent = t.sub;
        objBarRef.current.style.width = `${t.barPct}%`;
        objBarRef.current.style.backgroundColor = t.barColor;
      }
      // « Pétard à mèche »: who has it and the fuse left
      if (room.settings.mode === 'firecracker_tag' && objectivePanelRef.current && objTitleRef.current && objMainRef.current && objSubRef.current && objBarRef.current) {
        const t = firecrackerPanelText(room.firecracker, room.players, localPlayerId, data.roundTimer, room.firecracker?.stillIn ?? 0);
        objectivePanelRef.current.style.display = 'block';
        objTitleRef.current.textContent = t.title;
        objMainRef.current.textContent = t.main;
        objSubRef.current.textContent = t.sub;
        objBarRef.current.style.width = `${t.barPct}%`;
        objBarRef.current.style.backgroundColor = t.barColor;
      }
      // « Survie »: the boss health bar
      if (bossBarRef.current) {
        bossBarRef.current.style.display = data.boss ? 'flex' : 'none';
        if (data.boss && bossFillRef.current) {
          bossFillRef.current.style.width = `${Math.max(0, Math.min(100, (data.boss.hp / Math.max(1, data.boss.maxHp)) * 100))}%`;
        }
      }
      if (roomEventRef.current) {
        const label = data.roomEvent && data.alive ? FR.roomEvents[data.roomEvent] : '';
        if (roomEventRef.current.textContent !== label) roomEventRef.current.textContent = label;
        roomEventRef.current.style.display = label ? 'block' : 'none';
      }
      const mk = data.objectiveMarker;
      if (objMarkerRef.current) {
        objMarkerRef.current.style.display = mk && data.alive ? 'flex' : 'none';
        if (mk) {
          objMarkerRef.current.style.transform = `translate(${mk.x}px, ${mk.y}px) translate(-50%, -50%)`;
          if (objArrowRef.current) {
            objArrowRef.current.style.display = mk.onScreen ? 'none' : 'block';
            objArrowRef.current.style.transform = `rotate(${(-mk.angle * 180) / Math.PI}deg)`;
          }
          if (objDistRef.current) objDistRef.current.textContent = `${Math.round(mk.distance)} cm`;
        }
      }
      if (topLeftPanelRef.current) topLeftPanelRef.current.style.display = cockpitNow ? 'none' : '';
      if (bottomRightPanelRef.current) bottomRightPanelRef.current.style.display = cockpitNow ? 'none' : '';

      const hpPct = Math.max(0, Math.min(100, (data.hp / Math.max(1, data.maxHp)) * 100));
      if (hpFillRef.current) {
        hpFillRef.current.style.width = `${hpPct}%`;
        hpFillRef.current.style.backgroundColor = hullColor(hpPct / 100);
      }
      if (hpTextRef.current) {
        hpTextRef.current.textContent = `${data.hp}/${data.maxHp}`;
      }
      if (boostFillRef.current) {
        boostFillRef.current.style.width = `${Math.max(0, Math.min(100, data.boost))}%`;
      }
      if (heatFillRef.current) {
        heatFillRef.current.style.width = `${Math.max(0, Math.min(100, data.heat))}%`;
        heatFillRef.current.style.backgroundColor = data.overheated ? '#EF4444' : '#F97316';
      }
      if (overheatBadgeRef.current) {
        overheatBadgeRef.current.style.display = data.overheated ? 'inline' : 'none';
      }
      if (speedRef.current) {
        speedRef.current.textContent = `${data.speed}`;
      }
      if (mobileSpeedRef.current) {
        mobileSpeedRef.current.textContent = `${data.speed}`;
      }
      if (timerRef.current) {
        timerRef.current.textContent = formatTimer(data.roundTimer);
      }

      if (livesWrapRef.current) {
        const children = livesWrapRef.current.children;
        for (let i = 0; i < children.length; i++) {
          const el = children[i] as HTMLElement;
          el.style.opacity = i < data.lives ? '1' : '0.22';
        }
      }

      // Crosshair where the pellets actually go (the nose is below the screen centre in chase view)
      if (crosshairRef.current) {
        const p = data.aimPoint;
        crosshairRef.current.style.left = p ? `${p.x}px` : '50%';
        crosshairRef.current.style.top = p ? `${p.y}px` : '50%';
      }
      // Hit marker: our pellet hit someone (bigger and red when it brought the plane down)
      if (hitMarkRef.current) {
        const hm = data.hitMarker;
        const life = hm.fatal ? 0.35 : 0.16;
        const k = hm.age < life ? 1 - hm.age / life : 0;
        hitMarkRef.current.style.opacity = String(k);
        hitMarkRef.current.style.transform = `translate(-50%, -50%) scale(${(hm.fatal ? 1.5 : 1) * (1 + (1 - k) * 0.3)})`;
        hitMarkRef.current.style.color = hm.fatal ? '#EF4444' : '#FFFFFF';
        hitMarkRef.current.style.left = data.aimPoint ? `${data.aimPoint.x}px` : '50%';
        hitMarkRef.current.style.top = data.aimPoint ? `${data.aimPoint.y}px` : '50%';
      }
      // Arrows toward whoever just hit us
      damageArrowRefs.current.forEach((el, i) => {
        if (!el) return;
        const d = data.damageArrows[i];
        if (!d || !data.alive) {
          el.style.opacity = '0';
          return;
        }
        el.style.opacity = String(Math.max(0, 1 - d.age / 0.9));
        el.style.transform = `translate(-50%, -50%) rotate(${d.angle}rad) translateY(-150px)`;
      });
      // « Alerte de verrouillage »: a missile or a top flying at us
      if (missileAlertRef.current) {
        const m = data.alive ? data.missileAlert : null;
        missileAlertRef.current.style.display = m ? 'block' : 'none';
        if (m) {
          const blink = 0.55 + 0.45 * Math.max(0, Math.sin(performance.now() / 1000 * (8 + 18 * m.near)));
          missileAlertRef.current.style.opacity = String(blink);
          const arrow = missileAlertRef.current.firstElementChild as HTMLElement | null;
          if (arrow) arrow.style.transform = `translate(-50%, -50%) rotate(${m.angle}rad) translateY(-118px)`;
        }
      }
      // Low hull: a red vignette beating like a heart (and a flash when hit)
      if (vignetteRef.current) {
        const low = data.alive && data.maxHp > 0 && data.hp / data.maxHp < 0.35;
        // (« Réduire les effets »: no flash on hits, a steady vignette instead of the heartbeat)
        const calm = a11y.reduceEffects;
        const flash = !calm && data.damageArrows.length > 0 && data.alive ? Math.max(0, 1 - data.damageArrows[data.damageArrows.length - 1].age / 0.25) * 0.35 : 0;
        const beat = low ? (calm ? 0.3 : 0.32 + 0.18 * Math.max(0, Math.sin(performance.now() / 1000 * 6.5)) ** 3) : 0;
        vignetteRef.current.style.opacity = String(Math.min(0.75, beat + flash));
      }

      // Mouse steering: a line from the centre to the stick; keyboard / gamepad: the round reticle
      const stick = mouseStick.active && data.alive;
      if (stickSvgRef.current) stickSvgRef.current.style.display = stick ? 'block' : 'none';
      if (stick) {
        const cx = mouseStick.cx || window.innerWidth / 2;
        const cy = mouseStick.cy || window.innerHeight / 2;
        const x2 = cx + mouseStick.x;
        const y2 = cy + mouseStick.y;
        const k = Math.min(1, Math.hypot(mouseStick.x, mouseStick.y) / Math.max(1, mouseStick.radius));
        for (const line of [stickShadowRef.current, stickLineRef.current]) {
          if (!line) continue;
          line.setAttribute('x1', String(cx));
          line.setAttribute('y1', String(cy));
          line.setAttribute('x2', String(x2));
          line.setAttribute('y2', String(y2));
        }
        // Brighter and warmer as the turn gets sharper
        stickLineRef.current?.setAttribute('stroke', k > 0.85 ? '#F59E0B' : '#38BDF8');
        stickLineRef.current?.setAttribute('opacity', String(0.45 + 0.55 * k));
        stickDotRef.current?.setAttribute('cx', String(x2));
        stickDotRef.current?.setAttribute('cy', String(y2));
        stickRingRef.current?.setAttribute('cx', String(cx));
        stickRingRef.current?.setAttribute('cy', String(cy));
        stickRingRef.current?.setAttribute('r', String(mouseStick.radius));
      }
      if (reticleRef.current) {
        reticleRef.current.style.display = mouseStick.active ? 'none' : '';
        const rx = aimX * 160;
        const ry = -aimY * 110;
        reticleRef.current.style.transform = `translate(calc(-50% + ${rx}px), calc(-50% + ${ry}px))`;
      }
      if (captureHintRef.current) {
        captureHintRef.current.style.display =
          mouseStick.active && !mouseStick.captured && !mouseStick.unavailable && !pausedNowRef.current && data.alive
            ? 'block'
            : 'none';
      }

      if (speedLinesRef.current) {
        speedLinesRef.current.style.opacity = boosting && data.alive && data.boost > 2 ? '0.65' : '0';
      }

      if (oobBannerRef.current && oobCountdownRef.current) {
        if (data.alive && data.outOfBounds > 0.05) {
          oobBannerRef.current.style.display = 'flex';
          const rem = Math.max(0, 4.0 - data.outOfBounds);
          oobCountdownRef.current.textContent = `${rem.toFixed(1)}s`;
        } else {
          oobBannerRef.current.style.display = 'none';
        }
      }

      const spectating = !data.alive && data.lives <= 0 && room.phase === 'playing';
      if (spectatorBarRef.current && spectatorNameRef.current) {
        if (spectating) {
          spectatorBarRef.current.style.display = 'flex';
          spectatorNameRef.current.textContent = data.spectatingName || '—';
          if (spectatorModeRef.current && spectatorHintRef.current) {
            const key = cameraKeyLabel;
            spectatorModeRef.current.textContent = data.spectatingDirector ? FR.hud.spectatorDirector : FR.hud.spectatorMode;
            spectatorHintRef.current.textContent = data.spectatingDirector
              ? FR.hud.spectatorDirectorHint(key)
              : FR.hud.spectatorFollowHint(key);
          }
        } else {
          spectatorBarRef.current.style.display = 'none';
        }
      }

      // Eliminated for the round: hide the flight controls (they overlapped the spectator bar)
      // and release any held touch input so nothing stays "pressed" until the next round.
      if (touchWrapRef.current) {
        const wasHidden = touchWrapRef.current.style.display === 'none';
        touchWrapRef.current.style.display = spectating ? 'none' : '';
        if (spectating && !wasHidden) {
          touchInputRef.current = {
            aimActive: false,
            aimX: 0,
            aimY: 0,
            throttle: 0,
            boost: false,
            fire: false,
          };
        }
      }

      if (secondarySlotRef.current && secondaryNameRef.current && secondaryUsesRef.current) {
        if (data.secondaryPowerUp && data.secondaryUses > 0) {
          const def = POWERUPS[data.secondaryPowerUp];
          secondarySlotRef.current.style.borderStyle = 'solid';
          secondarySlotRef.current.style.borderColor = def.colorHex;
          secondarySlotRef.current.style.backgroundColor = 'rgba(15, 23, 42, 0.94)';
          secondaryNameRef.current.textContent = def.nameFr;
          secondaryNameRef.current.style.color = def.accentHex;
          secondaryUsesRef.current.style.display = 'inline-flex';
          secondaryUsesRef.current.textContent = `x${data.secondaryUses} · ${FR.hud.secondaryHint(keyLabelsRef.current.special)}`;
          const icon = secondaryIconRef.current;
          if (icon && icon.dataset.id !== data.secondaryPowerUp) {
            icon.dataset.id = data.secondaryPowerUp;
            icon.src = powerUpIconUrl(data.secondaryPowerUp);
          }
          if (icon) icon.style.display = 'block';
        } else {
          if (secondaryIconRef.current) secondaryIconRef.current.style.display = 'none';
          secondarySlotRef.current.style.borderStyle = 'dashed';
          secondarySlotRef.current.style.borderColor = '#475569';
          secondarySlotRef.current.style.backgroundColor = 'rgba(30, 41, 59, 0.8)';
          secondaryNameRef.current.textContent = FR.hud.secondaryEmpty;
          secondaryNameRef.current.style.color = '#94A3B8';
          secondaryUsesRef.current.style.display = 'none';
        }
      }

      // The plane's own power: icon, name, charge bar, « Prêt · G » when it can be used
      if (powerSlotRef.current) {
        const pw = data.power;
        powerSlotRef.current.style.display = pw && data.alive ? 'flex' : 'none';
        if (pw && powerIconRef.current && powerNameRef.current && powerBarRef.current && powerStateRef.current) {
          const txt = FR.powers[pw.id];
          if (powerSlotRef.current.dataset.id !== pw.id) {
            powerSlotRef.current.dataset.id = pw.id;
            powerIconRef.current.textContent = txt.icon;
            powerNameRef.current.textContent = txt.name;
          }
          const ready = pw.charge >= 0.999;
          powerBarRef.current.style.width = `${Math.round(Math.max(0, Math.min(1, pw.charge)) * 100)}%`;
          powerBarRef.current.style.backgroundColor = pw.active ? '#f472b6' : ready ? '#facc15' : '#64748b';
          powerSlotRef.current.style.borderColor = ready ? '#facc15' : '#475569';
          powerSlotRef.current.dataset.ready = ready ? '1' : '0';
          powerStateRef.current.textContent = pw.active
            ? FR.powerHud.active
            : ready
              ? `${FR.powerHud.ready} · ${keyLabelsRef.current.power}`
              : `${Math.round(pw.charge * 100)} %`;
        }
      }

      if (touchSecondaryBtnRef.current && touchSecondaryLabelRef.current) {
        if (data.secondaryPowerUp && data.secondaryUses > 0) {
          const def = POWERUPS[data.secondaryPowerUp];
          touchSecondaryBtnRef.current.style.borderColor = def.colorHex;
          touchSecondaryBtnRef.current.style.backgroundColor = 'rgba(15, 23, 42, 0.94)';
          touchSecondaryBtnRef.current.style.color = def.accentHex;
          touchSecondaryLabelRef.current.textContent = `${def.nameFr} x${data.secondaryUses}`;
        } else {
          touchSecondaryBtnRef.current.style.borderColor = '#18181B';
          touchSecondaryBtnRef.current.style.backgroundColor = 'rgba(30, 41, 59, 0.85)';
          touchSecondaryBtnRef.current.style.color = '#94A3B8';
          touchSecondaryLabelRef.current.textContent = FR.touch.secondaryEmpty;
        }
      }

      const badgesHtml = statusBadgesHtml(data);
      if (badgesHtml !== lastBadgesRef.current) {
        lastBadgesRef.current = badgesHtml;
        if (statusBadgesRef.current) statusBadgesRef.current.innerHTML = badgesHtml;
        if (mobileStatusBadgesRef.current) mobileStatusBadgesRef.current.innerHTML = badgesHtml;
      }

      if (vacuumBannerRef.current) {
        vacuumBannerRef.current.style.display = data.suddenDeath ? 'flex' : 'none';
      }

      if (minimapCanvasRef.current) {
        drawMinimap(minimapCanvasRef.current, room.settings.mapId, data.minimapBlips, localTeam);
      }

      // Projected name tags & off-screen arrows of the other pilots
      if (labelsContainerRef.current) {
        const box = labelsContainerRef.current;
        const pieces = planeLabelPieces(data.labels, window.innerWidth, window.innerHeight, localTeam);
        const pool = labelPoolRef.current;
        while (pool.length < pieces.length) {
          const el = document.createElement('div');
          el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;text-align:center;will-change:transform;';
          box.appendChild(el);
          pool.push({ el, html: '', transform: '', shown: true });
        }
        pieces.forEach((p, i) => {
          const slot = pool[i];
          if (slot.html !== p.html) {
            slot.el.innerHTML = p.html;
            slot.html = p.html;
          }
          const transform = `translate3d(${p.x}px,${p.y}px,0) ${p.transform}`;
          if (slot.transform !== transform) {
            slot.el.style.transform = transform;
            slot.transform = transform;
          }
          if (!slot.shown) {
            slot.el.style.display = '';
            slot.shown = true;
          }
        });
        for (let i = pieces.length; i < pool.length; i++) {
          if (pool[i].shown) {
            pool[i].el.style.display = 'none';
            pool[i].shown = false;
          }
        }
      }
    },
  }));

  const aliveCount = room.scoreboard.filter((s) => s.alive || s.livesRemaining > 0).length;
  const maxLives = room.settings.livesPerRound;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Boost Speed Lines SVG */}
      <SpeedLinesSvg svgRef={speedLinesRef} />

      {/* Enemy floating labels & off-screen arrows */}
      <div ref={labelsContainerRef} className="pointer-events-none fixed inset-0" />

      {/* Low hull vignette */}
      <div
        ref={vignetteRef}
        className="pointer-events-none fixed inset-0"
        style={{ opacity: 0, background: 'radial-gradient(ellipse at center, transparent 55%, rgba(220, 38, 38, 0.85) 100%)' }}
        aria-hidden="true"
      />

      {/* « Alerte de verrouillage »: arrow toward the missile and a warning under the crosshair */}
      <div ref={missileAlertRef} className="pointer-events-none fixed left-1/2 top-1/2" style={{ display: 'none' }} aria-hidden="true">
        <div className="absolute left-0 top-0">
          <svg width="40" height="30" viewBox="0 0 40 30">
            <path d="M4 26 L20 4 L36 26 Z" fill="#F59E0B" stroke="#18181B" strokeWidth="4" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="absolute left-0 top-16 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-black bg-amber-400 px-3 py-0.5 text-xs font-black uppercase tracking-wide text-slate-950">
          {FR.hud.missileAlert}
        </div>
      </div>

      {/* Arrows toward whoever just hit us */}
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          ref={(el) => {
            damageArrowRefs.current[i] = el;
          }}
          className="pointer-events-none fixed left-1/2 top-1/2"
          style={{ opacity: 0 }}
          aria-hidden="true"
        >
          <svg width="44" height="26" viewBox="0 0 44 26">
            <path d="M4 22 L22 4 L40 22" fill="none" stroke="#18181B" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 22 L22 4 L40 22" fill="none" stroke="#EF4444" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      ))}

      {/* Crosshair: where the pellets go (follows the nose), with the hit marker */}
      <svg
        ref={hitMarkRef}
        className="pointer-events-none fixed"
        style={{ opacity: 0, left: '50%', top: '50%' }}
        width="44"
        height="44"
        viewBox="0 0 44 44"
        aria-hidden="true"
      >
        {[
          [8, 8, 16, 16],
          [36, 8, 28, 16],
          [8, 36, 16, 28],
          [36, 36, 28, 28],
        ].map(([x1, y1, x2, y2], i) => (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#18181B" strokeWidth="6" strokeLinecap="round" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </g>
        ))}
      </svg>
      <div
        ref={crosshairRef}
        className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        aria-hidden="true"
      >
        <svg width="28" height="28" viewBox="0 0 28 28">
          <circle cx="14" cy="14" r="2.5" fill="#FACC15" stroke="#18181B" strokeWidth="1.5" />
          <line x1="14" y1="2" x2="14" y2="8" stroke="#FFFFFF" strokeWidth="2" />
          <line x1="14" y1="20" x2="14" y2="26" stroke="#FFFFFF" strokeWidth="2" />
          <line x1="2" y1="14" x2="8" y2="14" stroke="#FFFFFF" strokeWidth="2" />
          <line x1="20" y1="14" x2="26" y2="14" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      </div>

      {/* « Clavier + souris »: line from the centre to the stick, and the edge of a full turn */}
      <svg
        ref={stickSvgRef}
        className="pointer-events-none fixed inset-0 h-full w-full"
        style={{ display: 'none' }}
        aria-hidden="true"
      >
        <circle ref={stickRingRef} r="200" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="3 9" opacity="0.22" />
        <line ref={stickShadowRef} stroke="#0F172A" strokeWidth="6" strokeLinecap="round" opacity="0.35" />
        <line ref={stickLineRef} stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
        <circle ref={stickDotRef} r="6" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
      </svg>
      <div
        ref={captureHintRef}
        className="pointer-events-none fixed bottom-32 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/75 px-4 py-1.5 text-xs font-extrabold text-white"
        style={{ display: 'none' }}
      >
        {FR.hud.mouseCaptureHint}
      </div>

      {/* Keyboard / gamepad steering reticle */}
      <div
        ref={reticleRef}
        className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        aria-hidden="true"
      >
        <svg width="36" height="36" viewBox="0 0 36 36">
          <circle
            cx="18"
            cy="18"
            r="13"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
          <circle cx="18" cy="18" r="2" fill="#38BDF8" />
        </svg>
      </div>

      {/* Objective marker (next ring / king zone), pinned to the screen edge when off-screen */}
      <div
        ref={objMarkerRef}
        className="pointer-events-none fixed left-0 top-0 hidden flex-col items-center"
        aria-hidden="true"
      >
        <div className="relative flex h-7 w-7 items-center justify-center">
          <div className="h-4 w-4 rotate-45 rounded-sm border-2 border-slate-950 bg-amber-300 shadow-[0_0_10px_#facc15]" />
          <div ref={objArrowRef} className="absolute inset-0 hidden">
            <div className="absolute right-[-10px] top-1/2 h-0 w-0 -translate-y-1/2 border-y-[7px] border-l-[11px] border-y-transparent border-l-amber-300" />
          </div>
        </div>
        <span ref={objDistRef} className="font-mono-num mt-0.5 rounded bg-slate-900/80 px-1 text-[0.625rem] font-bold text-amber-200" />
      </div>

      {/* Room event banner (cat, blackout, fridge) */}
      <div
        ref={roomEventRef}
        className="pointer-events-none fixed left-1/2 top-36 -translate-x-1/2 rounded-xl border-2 border-slate-950 bg-violet-200 px-4 py-1.5 text-sm font-extrabold text-slate-900 shadow-[0_4px_0_#09090b] sm:top-40"
        style={{ display: 'none' }}
      />

      {/* Objective modes panel (race progress / king of the sky) */}
      <div
        ref={objectivePanelRef}
        className="toy-panel-dark pointer-events-none fixed left-1/2 top-[4.6rem] w-[min(420px,90vw)] -translate-x-1/2 rounded-2xl px-4 py-2 text-center text-white sm:top-20"
        style={{ display: 'none' }}
      >
        <div ref={objTitleRef} className="text-[0.625rem] font-extrabold uppercase tracking-wider text-amber-300" />
        <div ref={objMainRef} className="text-sm font-extrabold" />
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-700">
          <div ref={objBarRef} className="h-full w-0 rounded" />
        </div>
        <div ref={objSubRef} className="font-mono-num mt-0.5 text-[0.6875rem] font-semibold text-slate-300" />
      </div>

      {/* « Survie »: health of the giant bumblebee */}
      <div
        ref={bossBarRef}
        className="pointer-events-none fixed left-1/2 top-[9.8rem] hidden w-[min(460px,90vw)] -translate-x-1/2 flex-col items-center gap-1 sm:top-[10.4rem]"
      >
        <div className="rounded-lg bg-slate-950/80 px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
          👑 {FR.survival.bossName}
        </div>
        <div className="h-3.5 w-full overflow-hidden rounded-lg border-2 border-slate-950 bg-slate-800 shadow-[0_3px_0_#09090b]">
          <div ref={bossFillRef} className="h-full w-full bg-gradient-to-r from-amber-400 to-red-500 transition-[width] duration-150" />
        </div>
      </div>

      {/* « Survie »: cards to choose between two waves, and those kept */}
      {survivalMe?.upgradeOffer && room.phase === 'playing' && !paused && (
        <UpgradeCards offer={survivalMe.upgradeOffer} owned={survivalMe.upgrades ?? []} onPick={onPickUpgrade} />
      )}

      {/* Top Row on Mobile (<640px): Match Status Pill + Utility Buttons cleanly separated */}
      <div className="fixed inset-x-2 top-2 flex items-start justify-between gap-2 sm:contents">
        {/* Top-Center: Round, Score/Alive, Timer, Ping */}
        <div
          data-testid="hud-top-center"
          className="toy-panel-dark flex items-center gap-2 rounded-2xl px-2.5 py-1.5 text-white sm:fixed sm:left-1/2 sm:top-4 sm:-translate-x-1/2 sm:gap-4 sm:px-4 sm:py-2"
        >
          <div className="text-center">
            <div className="text-[0.5625rem] font-bold uppercase text-slate-400 sm:text-[0.625rem]">
              {FR.hud.round}
            </div>
            <div className="font-mono-num text-xs font-extrabold text-amber-300 sm:text-sm">
              {room.roundNumber}/{room.maxRounds}
            </div>
          </div>

          <div className="h-5 w-px bg-slate-700 sm:h-6" />

          {isTeamMode(room.settings.mode) ? (
            <div className="flex items-center gap-1.5 font-mono-num text-xs font-extrabold sm:gap-2.5 sm:text-sm">
              <span className="text-red-400">{room.teamRoundWins.red}</span>
              <span className="text-slate-500">-</span>
              <span className="text-sky-400">{room.teamRoundWins.blue}</span>
            </div>
          ) : (
            <div className="text-center">
              <div className="text-[0.5625rem] font-bold uppercase text-slate-400 sm:text-[0.625rem]">
                {FR.hud.alive}
              </div>
              <div className="font-mono-num text-xs font-extrabold text-emerald-400 sm:text-sm">
                {aliveCount}
              </div>
            </div>
          )}

          <div className="h-5 w-px bg-slate-700 sm:h-6" />

          <span ref={timerRef} className="font-mono-num text-base font-extrabold text-white sm:text-xl">
            04:00
          </span>

          <div className="h-5 w-px bg-slate-700 sm:h-6" />

          <span className="font-mono-num whitespace-nowrap text-[0.6875rem] font-bold text-slate-300 sm:text-xs">
            {ping} {FR.hud.pingUnit}
          </span>
        </div>

        {/* Top-Right Utility Buttons */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:fixed sm:right-4 sm:top-4 sm:gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={FR.hud.mute}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="toy-btn flex h-9 w-9 items-center justify-center rounded-xl bg-amber-300 text-slate-950 sm:h-10 sm:w-10"
          >
            {muted ? <VolumeX className="h-4 w-4 sm:h-5 sm:w-5" /> : <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={FR.hud.pause}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="toy-btn flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-950 sm:h-10 sm:w-10"
          >
            <Pause className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </div>
      </div>

      {/* Top-Left (Row 2 Left on <640px): Vitality, Lives, Boost, Overheat */}
      <div
        ref={topLeftPanelRef}
        data-testid="hud-top-left"
        className="toy-panel-dark fixed left-2 top-14 flex w-36 flex-col gap-1.5 rounded-2xl p-2 text-white sm:left-4 sm:top-4 sm:w-56 sm:gap-2 sm:p-3"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[0.625rem] font-bold uppercase tracking-wider text-amber-300 sm:text-[0.6875rem]">
            {FR.hud.lives}
          </span>
          <div ref={livesWrapRef} className="flex items-center gap-0.5 sm:gap-1">
            {Array.from({ length: maxLives }).map((_, i) => (
              <svg key={i} className="h-3.5 w-3.5 sm:h-4 sm:w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 2L15 9L22 12L15 14L14 21L12 19L10 21L9 14L2 12L9 9Z"
                  fill="#FACC15"
                  stroke="#09090B"
                  strokeWidth="1.5"
                />
              </svg>
            ))}
          </div>
        </div>

        {/* HP */}
        <div>
          <div className="mb-0.5 flex justify-between text-[0.625rem] font-bold sm:text-[0.6875rem]">
            <span className="text-slate-300">{FR.hud.hp}</span>
            <span ref={hpTextRef} className="font-mono-num">
              100/100
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-md border border-black bg-slate-800 sm:h-3">
            <div ref={hpFillRef} className="h-full w-full bg-emerald-500 transition-[width] duration-75" />
          </div>
        </div>

        {/* Boost */}
        <div>
          <div className="mb-0.5 flex justify-between text-[0.625rem] font-bold sm:text-[0.6875rem]">
            <span className="text-sky-300">{FR.hud.boost}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-md border border-black bg-slate-800 sm:h-2.5">
            <div ref={boostFillRef} className="h-full w-full bg-sky-400 transition-[width] duration-75" />
          </div>
        </div>

        {/* Heat */}
        <div>
          <div className="mb-0.5 flex items-center justify-between text-[0.625rem] font-bold sm:text-[0.6875rem]">
            <span className="text-orange-300">{FR.hud.heat}</span>
            <span ref={overheatBadgeRef} className="hidden text-[0.5625rem] font-extrabold text-red-400 sm:text-[0.625rem]">
              {FR.hud.overheated}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-md border border-black bg-slate-800">
            <div ref={heatFillRef} className="h-full w-0 bg-orange-500 transition-[width] duration-75" />
          </div>
        </div>
        {survivalMe?.upgrades && survivalMe.upgrades.length > 0 && <OwnedUpgrades owned={survivalMe.upgrades} />}
        {room.dayRule && (
          <div
            className="rounded-lg border border-fuchsia-300/60 bg-fuchsia-500/25 px-1.5 py-0.5 text-[0.625rem] font-bold text-fuchsia-100 sm:text-[0.6875rem]"
            title={FR.dayRules.desc[room.dayRule]}
            data-testid="hud-day-rule"
          >
            {FR.dayRules.icon[room.dayRule]} {FR.dayRules.name[room.dayRule]}
          </div>
        )}
      </div>

      {/* Right Column below utility buttons: Mobile Speed + Buffs + Kill Feed */}
      <div className="fixed right-2 top-14 flex max-w-[185px] flex-col items-end gap-1 sm:right-4 sm:top-16 sm:max-w-xs sm:gap-1.5">
        <div
          className={`${
            touchEnabled ? 'flex' : 'flex sm:hidden'
          } toy-panel-dark items-baseline gap-1 rounded-xl px-2.5 py-1 text-white`}
        >
          <span ref={mobileSpeedRef} className="font-mono-num text-sm font-extrabold text-amber-300">
            95
          </span>
          <span className="text-[0.5625rem] font-bold uppercase text-slate-400">{FR.hud.speedUnit}</span>
        </div>

        <div
          ref={mobileStatusBadgesRef}
          className={`${touchEnabled ? 'flex' : 'flex sm:hidden'} flex-wrap justify-end gap-1`}
        />

        <KillFeedList entries={killFeed} />
      </div>

      {/* « Revoir l'action »: offered once shot down */}
      <button
        ref={replayPromptRef}
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleReplay();
        }}
        className="toy-btn pointer-events-auto fixed bottom-36 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-xl bg-amber-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-950"
      >
        <span className="font-mono-num rounded border-2 border-slate-900 bg-white px-1.5">{replayKeyLabel}</span>
        {FR.hud.replayPrompt}
      </button>

      {/* Replay banner, with its progress */}
      <div
        ref={replayBannerRef}
        className="pointer-events-none fixed inset-x-0 top-0 hidden h-full flex-col items-center justify-between border-[6px] border-amber-300/70 py-3"
      >
        <div className="toy-panel-dark mt-14 flex flex-col items-center rounded-2xl px-4 py-2 text-white">
          <div className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
            ⏪ <span ref={replayTitleRef}>{FR.hud.replayTitle}</span>
          </div>
          <span ref={replayKillerRef} className="text-xs font-bold" />
          <div className="mt-1 h-1.5 w-40 overflow-hidden rounded bg-slate-700">
            <div ref={replayBarRef} className="h-full w-0 rounded bg-amber-300" />
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 px-3 py-1 text-xs font-bold text-white">
          {replayKeyLabel} <span ref={replayHintRef}>{FR.hud.replayLive}</span>
        </div>
      </div>

      {/* Quick messages of the pilots (keys 1 to 8) and enemies signalled (F), above the minimap
          (on the podium, the dock shows them) */}
      {quickChat.length > 0 && room.phase !== 'match_end' && (
        <div className="fixed bottom-36 left-2 sm:left-4">
          <QuickChatList lines={quickChat} />
        </div>
      )}

      {/* Bottom-Left: Minimap (hidden on touch/narrow mobile to keep joystick clear) */}
      <div
        className={`${
          touchEnabled ? 'hidden' : 'hidden sm:block'
        } toy-panel-dark fixed bottom-4 left-4 overflow-hidden rounded-2xl p-1.5`}
      >
        <canvas ref={minimapCanvasRef} width={144} height={108} className="block rounded-xl" />
      </div>

      {/* Cockpit instrument panel (cockpit view only) */}
      {cockpitPlane && <CockpitDashboard ref={cockpitRef} planeId={cockpitPlane} />}

      {/* Bottom-Right: Active Buffs + Secondary Power-Up Slot + Speed (desktop) */}
      <div
        ref={bottomRightPanelRef}
        className={`${
          touchEnabled ? 'hidden' : 'hidden sm:flex'
        } fixed bottom-4 right-4 flex-col items-end gap-2`}
      >
        <div ref={statusBadgesRef} className="flex flex-wrap justify-end gap-1.5" />
        <div className="toy-panel-dark flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-white">
          <div
            ref={powerSlotRef}
            data-testid="hud-power"
            className="hidden min-w-28 flex-col gap-1 rounded-xl border-2 border-slate-600 bg-slate-800/80 px-2.5 py-1.5"
            title={FR.powerHud.label}
          >
            <div className="flex items-center gap-1.5">
              <span ref={powerIconRef} className="text-lg leading-none" />
              <div ref={powerNameRef} className="text-xs font-extrabold text-amber-200" />
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div ref={powerBarRef} className="h-full rounded-full" style={{ width: '100%' }} />
            </div>
            <span ref={powerStateRef} className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-300" />
          </div>
          <div
            ref={secondarySlotRef}
            data-testid="hud-secondary-slot"
            className="flex min-w-36 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-600 bg-slate-800/80 px-3 py-1.5 text-center"
          >
            <img ref={secondaryIconRef} alt="" className="hidden h-9 w-9 shrink-0" />
            <div className="flex flex-col items-center">
              <div ref={secondaryNameRef} className="text-xs font-extrabold text-slate-400">
                {FR.hud.secondaryEmpty}
              </div>
              <span
                ref={secondaryUsesRef}
                className="mt-0.5 hidden text-[0.625rem] font-bold uppercase tracking-wide text-slate-300"
              />
            </div>
          </div>
          <div className="text-right">
            <span ref={speedRef} className="font-mono-num block text-xl font-extrabold text-amber-300">
              95
            </span>
            <div className="text-[0.625rem] font-bold uppercase text-slate-400">{FR.hud.speedUnit}</div>
          </div>
        </div>
      </div>

      {/* Mobile / Touch Flight Controls (wrapper hidden imperatively while spectating) */}
      <div ref={touchWrapRef}>
        <TouchControls
          visible={touchEnabled && room.phase === 'playing' && !paused && !showScoreboard}
          touchInputRef={touchInputRef}
          onUseSecondary={onUseSecondary}
          secondaryBtnRef={touchSecondaryBtnRef}
          secondaryLabelRef={touchSecondaryLabelRef}
        />
      </div>

      {/* Sudden Death: Giant Vacuum Alert */}
      <div
        ref={vacuumBannerRef}
        className="fixed left-1/2 top-28 hidden -translate-x-1/2 flex-col items-center rounded-2xl border-3 border-slate-950 bg-rose-600 px-4 py-1.5 text-center text-white shadow-[0_5px_0_#09090b] sm:top-20 sm:px-6 sm:py-2"
      >
        <div className="font-display text-sm font-extrabold uppercase tracking-wide text-amber-200 sm:text-base">
          {FR.hud.vacuumWarning}
        </div>
        <div className="text-[0.625rem] font-semibold text-rose-100 sm:text-[0.6875rem]">
          {FR.hud.vacuumDangerSub}
        </div>
      </div>

      {/* Out of bounds alert */}
      <div
        ref={oobBannerRef}
        className="fixed left-1/2 top-44 hidden -translate-x-1/2 flex-col items-center rounded-2xl border-3 border-slate-950 bg-red-600 px-4 py-2 text-center text-white shadow-[0_5px_0_#09090b] sm:top-36 sm:px-6 sm:py-2.5"
      >
        <div className="font-display text-base font-extrabold sm:text-lg">
          {FR.hud.outOfBounds} <span ref={oobCountdownRef} className="font-mono-num">4.0s</span>
        </div>
        <div className="text-[0.6875rem] font-semibold text-red-100 sm:text-xs">{FR.hud.outOfBoundsSub}</div>
      </div>

      {/* Spectator Mode Bar */}
      <div
        ref={spectatorBarRef}
        className="pointer-events-auto fixed bottom-6 left-1/2 hidden -translate-x-1/2 items-center gap-4 rounded-2xl border-3 border-slate-950 bg-slate-900/95 px-5 py-2.5 text-white shadow-[0_5px_0_#09090b]"
      >
        <button
          type="button"
          onClick={() => onSpectatorCycle(-1)}
          aria-label={FR.hud.spectatorPrev}
          className="toy-btn flex h-8 w-8 items-center justify-center rounded-lg bg-amber-300 text-slate-950"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center">
          <div ref={spectatorModeRef} className="text-[0.6875rem] font-bold uppercase text-amber-300">
            {FR.hud.spectatorMode}
          </div>
          <div className="text-sm font-extrabold">
            {FR.hud.spectating} <span ref={spectatorNameRef}>—</span>
          </div>
          <div ref={spectatorHintRef} className="text-[0.625rem] font-semibold text-sky-200" />
          <div className="text-[0.625rem] font-semibold text-slate-300">{FR.hud.spectatorNextRound}</div>
        </div>
        <button
          type="button"
          onClick={() => onSpectatorCycle(1)}
          aria-label={FR.hud.spectatorNext}
          className="toy-btn flex h-8 w-8 items-center justify-center rounded-lg bg-amber-300 text-slate-950"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Countdown Overlay */}
      {room.phase === 'countdown' && <CountdownOverlay roundNumber={room.roundNumber} dayRule={room.dayRule ?? null} />}

      {/* Round End Banner */}
      {room.phase === 'round_end' && room.lastRoundWinner && (
        <RoundEndBanner winnerName={room.lastRoundWinner.winnerName} compact={!!room.finalBlow} />
      )}

      {/* Tab Scoreboard */}
      {showScoreboard && <ScoreboardModal room={room} localPlayerId={localPlayerId} />}

      {/* Pause Modal */}
      {paused && (
        <PauseModal
          onResume={onResume}
          onQuitToMenu={onQuitToMenu}
          scheme={controlScheme}
          onChangeScheme={onChangeControlScheme}
          onOpenSettings={onOpenSettings}
          onOpenControls={onOpenControls}
        />
      )}
    </div>
  );
});

