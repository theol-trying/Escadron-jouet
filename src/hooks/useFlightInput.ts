import { capture } from '../capture/captureController';
import { useEffect, useRef, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react';
import type { RoomState } from '../../shared/types';
import { soundEngine, type AudioSettings } from '../audio/soundEngine';
import type { TouchInputState } from '../components/TouchControls';
import type { ThreeGameEngine } from '../engine/ThreeGameEngine';
import { flightKeyCodes, quickMessageIndex } from '../input/keyBindings';
import {
  PAD_RELEASED,
  aimAssistStrength,
  flightKeyAction,
  gamepadStep,
  keyboardFlightStep,
  mouseStickAim,
  mouseStickRadius,
  pushMouseStick,
} from '../input/flightControls';
import { captureMouse, mouseStick, releaseMouse, takeReleaseOnPurpose } from '../input/mouseCapture';
import { getSocket } from '../net/socketClient';
import { TEAM_MESSAGE_FIRST } from '../../shared/types';
import type { GameplaySettings } from '../settings/gameplaySettings';

export interface FlightInputDeps {
  engineRef: MutableRefObject<ThreeGameEngine | null>;
  canvasMountRef: RefObject<HTMLDivElement | null>;
  roomRef: MutableRefObject<RoomState | null>;
  pausedRef: MutableRefObject<boolean>;
  gameplayRef: MutableRefObject<GameplaySettings>;
  touchEnabledRef: MutableRefObject<boolean>;
  touchInputRef: MutableRefObject<TouchInputState>;
  localPlayerIdRef: MutableRefObject<string>;
  showHangar: boolean;
  showControls: boolean;
  showSettings: boolean;
  joinRoom: (mode: 'quick') => void;
  setShowScoreboard: Dispatch<SetStateAction<boolean>>;
  setPaused: Dispatch<SetStateAction<boolean>>;
  setGameplaySettings: Dispatch<SetStateAction<GameplaySettings>>;
  setAudioSettings: Dispatch<SetStateAction<AudioSettings>>;
  setTouchEnabled: Dispatch<SetStateAction<boolean>>;
}

/**
 * Keyboard, mouse, gamepad and touch input, and the 30 Hz loop that steps our predicted plane and
 * sends the input to the server. Global shortcuts too: Enter/Space quick play on the title screen,
 * M mute, Tab scoreboard, P/Échap pause, V camera view. The key mapping itself is in
 * src/input/flightControls.ts (tested).
 */
export function useFlightInput(deps: FlightInputDeps): void {
  const {
    engineRef,
    canvasMountRef,
    roomRef,
    pausedRef,
    gameplayRef,
    touchEnabledRef,
    touchInputRef,
    localPlayerIdRef,
    showHangar,
    showControls,
    showSettings,
    joinRoom,
    setShowScoreboard,
    setPaused,
    setGameplaySettings,
    setAudioSettings,
    setTouchEnabled,
  } = deps;
  const keysHeldRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef(false);
  const gamepadLatchRef = useRef(PAD_RELEASED);
  const wasTouchAimActiveRef = useRef(false);
  // Browsers emit compatibility mouse events right after a tap: ignore them so a tap on the
  // 3D view neither jerks the aim nor fires, while a real mouse keeps working everywhere.
  const lastTouchAtRef = useRef(-Infinity);

  useEffect(() => {
    // « Clavier + souris »: the mouse is captured by the view during a match (a click takes it,
    // Échap frees it and opens the pause menu)
    const wantsMouseCapture = () => gameplayRef.current.controlScheme === 'mouse' && !touchEnabledRef.current;
    let lastUncaptureAt = -Infinity;

    const clearInputs = () => {
      keysHeldRef.current.clear();
      mouseDownRef.current = false;
      touchInputRef.current = {
        aimActive: false,
        aimX: 0,
        aimY: 0,
        throttle: 0,
        boost: false,
        fire: false,
      };
      wasTouchAimActiveRef.current = false;
      setShowScoreboard(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Allow normal typing in text inputs
      const target = e.target as HTMLElement | null;
      const inTextInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (inTextInput) {
        if (e.code === 'Enter' && !roomRef.current && target.id === 'nickname-input') {
          joinRoom('quick');
        }
        return;
      }

      if (!roomRef.current && !showHangar && !showControls && !showSettings) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          joinRoom('quick');
          return;
        }
      }
      // Settings or keys opened from the pause menu: the game keys wait
      if (roomRef.current && (showControls || showSettings)) return;

      const keys = gameplayRef.current.keyBindings;
      if (keys.mute.includes(e.code)) {
        setAudioSettings((prev) => {
          const next = { ...prev, muted: !prev.muted };
          soundEngine.updateSettings(next);
          return next;
        });
        return;
      }

      const activePhase = roomRef.current?.phase;
      // Photo / clip of the 3D view, anywhere in a room
      if (roomRef.current && (keys.photo.includes(e.code) || keys.clip.includes(e.code))) {
        e.preventDefault();
        if (e.repeat) return;
        if (keys.photo.includes(e.code)) void capture.takePhoto();
        else capture.toggleClip();
        return;
      }
      // « Revoir l'action » once shot down (also between two rounds)
      if (keys.replay.includes(e.code) && (activePhase === 'playing' || activePhase === 'round_end')) {
        e.preventDefault();
        if (!e.repeat) engineRef.current?.toggleReplay();
        return;
      }
      // Quick messages, everywhere in a room (lobby, flight, podium): 1 to 4 to everyone, 5 to 8 to
      // the team. « Survie »: while cards are offered between two waves, 1 to 3 choose one
      const quick = roomRef.current ? quickMessageIndex(keys, e.code) : -1;
      if (quick >= 0) {
        e.preventDefault();
        if (e.repeat) return;
        const me = roomRef.current?.players.find((p) => p.id === localPlayerIdRef.current);
        if (activePhase === 'playing' && me?.upgradeOffer && quick < me.upgradeOffer.length) {
          getSocket().emit('survival:pick', quick);
        } else if (quick < TEAM_MESSAGE_FIRST || (me && me.team !== 'none')) {
          getSocket().emit('chat:quick', quick);
        }
        return;
      }

      const inMatch = activePhase === 'playing' || activePhase === 'countdown';
      if (!inMatch) return;

      // « Signaler un ennemi »: the opponent under the crosshair, marked for the team
      if (keys.signal.includes(e.code)) {
        e.preventDefault();
        if (e.repeat || activePhase !== 'playing') return;
        const target = engineRef.current?.pickSignalTarget();
        if (target) getSocket().emit('chat:signal', target);
        return;
      }

      // Toy horn (« klaxon »): heard by everyone in the room
      if (keys.honk.includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) getSocket().emit('chat:honk');
        return;
      }

      if (keys.scoreboard.includes(e.code)) {
        e.preventDefault();
        setShowScoreboard(true);
        return;
      }

      if (keys.pause.includes(e.code) || e.code === 'Escape') {
        e.preventDefault();
        // The Échap that just freed the mouse already opened the menu
        if (e.code === 'Escape' && performance.now() - lastUncaptureAt < 500) {
          setPaused(true);
          return;
        }
        const next = !pausedRef.current;
        setPaused(next);
        if (next) releaseMouse();
        else if (wantsMouseCapture()) captureMouse(canvasMountRef.current);
        return;
      }

      if (keys.camera.includes(e.code) && !e.repeat) {
        e.preventDefault();
        // Out of the round: « réalisateur » or the pilot we choose
        if (engineRef.current?.toggleSpectatorMode()) return;
        setGameplaySettings((prev) => ({
          ...prev,
          cameraView: prev.cameraView === 'cockpit' ? 'chase' : 'cockpit',
        }));
        return;
      }

      // Flight keys must not scroll the page, press a focused button (Space/Enter) or trigger a
      // Ctrl shortcut of the browser (Ctrl+S, Ctrl+D…). Ctrl+W cannot be blocked: see the leave guard.
      if (flightKeyCodes(keys).has(e.code) || e.ctrlKey) {
        e.preventDefault();
      }

      const engine = engineRef.current;
      if (!e.repeat && engine) {
        const action = flightKeyAction(e.code, keys);
        if (action.useSecondary) engine.inputState.useSecondaryQueued = true;
        if (action.usePower) engine.inputState.usePowerQueued = true;
        if (action.barrelRoll) engine.inputState.barrelRollQueued = action.barrelRoll;
        if (action.spectate) engine.cycleSpectator(action.spectate);
      }

      keysHeldRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (gameplayRef.current.keyBindings.scoreboard.includes(e.code)) {
        setShowScoreboard(false);
      }
      keysHeldRef.current.delete(e.code);
    };

    const isCompatMouseEvent = () => performance.now() - lastTouchAtRef.current < 800;

    const onMouseMove = (e: MouseEvent) => {
      if (isCompatMouseEvent()) return;
      // "Clavier seul": the mouse never steers (ZQSD does)
      if (gameplayRef.current.controlScheme === 'keyboard') return;
      if (touchEnabledRef.current && touchInputRef.current.aimActive) return;
      // Pause menu: the cursor moves freely, the stick stays where it was
      if (pausedRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-touch-control="true"]')) return;
      const engine = engineRef.current;
      const mount = canvasMountRef.current;
      if (!engine || !mount) return;
      const rect = mount.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Virtual stick: captured, the mouse motion pushes it; not captured (yet), it sits under the
      // cursor. The farther from the centre, the faster the turn
      const settings = gameplayRef.current;
      const radius = mouseStickRadius(rect.width, rect.height, settings.mouseSensitivity);
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const next =
        document.pointerLockElement === mount
          ? pushMouseStick(mouseStick, e.movementX, e.movementY, radius)
          : pushMouseStick({ x: 0, y: 0 }, e.clientX - cx, e.clientY - cy, radius);
      mouseStick.x = next.x;
      mouseStick.y = next.y;
      mouseStick.radius = radius;
      mouseStick.cx = cx;
      mouseStick.cy = cy;
      const aim = mouseStickAim(next, radius, settings.invertY);
      engine.inputState.aimX = aim.aimX;
      engine.inputState.aimY = aim.aimY;
    };

    // Mouse captured: the stick starts from the centre. Freed by Échap (or a change of window)
    // during a match: the pause menu opens, as in any game
    const onPointerLockChange = () => {
      const mount = canvasMountRef.current;
      const captured = !!mount && document.pointerLockElement === mount;
      mouseStick.captured = captured;
      if (captured) {
        mouseStick.x = 0;
        mouseStick.y = 0;
        const engine = engineRef.current;
        if (engine) {
          engine.inputState.aimX = 0;
          engine.inputState.aimY = 0;
        }
        return;
      }
      const onPurpose = takeReleaseOnPurpose();
      lastUncaptureAt = performance.now();
      const phase = roomRef.current?.phase;
      if (!onPurpose && (phase === 'playing' || phase === 'countdown') && !pausedRef.current) {
        setPaused(true);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const phase = roomRef.current?.phase;
      if ((phase === 'playing' || phase === 'countdown') && !pausedRef.current) {
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, input, select, [data-touch-control="true"]')) return;
        if (isCompatMouseEvent()) return;
        soundEngine.unlock();
        // A click in the view takes the mouse (and still fires)
        if (e.button === 0 && wantsMouseCapture()) captureMouse(canvasMountRef.current);
        if (phase !== 'playing') return;
        if (e.button === 0) {
          mouseDownRef.current = true;
        } else if (e.button === 2 && engineRef.current) {
          engineRef.current.inputState.useSecondaryQueued = true;
        }
      }
    };

    const onPointerDownGlobal = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastTouchAtRef.current = performance.now();
        soundEngine.unlock();
        if (!touchEnabledRef.current) {
          setTouchEnabled(true);
        }
      } else if (e.pointerType === 'mouse' && touchEnabledRef.current) {
        // Touchscreen laptop: the player went back to the mouse, hide the on-screen controls
        setTouchEnabled(false);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (roomRef.current?.phase === 'playing' && !pausedRef.current) {
        e.preventDefault();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDownRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('pointerdown', onPointerDownGlobal, { passive: true });
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // 30 Hz input step & send loop
    let lastInputTime = performance.now();
    const inputTimer = window.setInterval(() => {
      // The mouse stays captured only in flight, out of the pause menu, with mouse steering
      const phaseNow = roomRef.current?.phase;
      mouseStick.active = wantsMouseCapture() && (phaseNow === 'playing' || phaseNow === 'countdown');
      if (document.pointerLockElement && (!mouseStick.active || pausedRef.current)) releaseMouse();

      const engine = engineRef.current;
      const currentRoom = roomRef.current;
      if (!engine || !currentRoom) return;
      if (currentRoom.phase !== 'playing' && currentRoom.phase !== 'countdown') return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.005, (now - lastInputTime) / 1000));
      lastInputTime = now;

      const settings = gameplayRef.current;
      const kb = keyboardFlightStep(
        keysHeldRef.current,
        { scheme: settings.controlScheme, keyboardSensitivity: settings.keyboardSensitivity, invertY: settings.invertY, dt },
        engine.inputState,
        settings.keyBindings
      );
      engine.inputState.aimX = kb.aimX;
      engine.inputState.aimY = kb.aimY;
      const { throttle, roll } = kb;
      let boost = kb.boost;
      let fire = mouseDownRef.current || kb.fire;

      // Optional gamepad
      const gp = navigator.getGamepads?.()?.[0];
      if (gp) {
        const pad = gamepadStep(gp, settings.invertY, gamepadLatchRef.current);
        if (pad.aimX !== null) engine.inputState.aimX = pad.aimX;
        if (pad.aimY !== null) engine.inputState.aimY = pad.aimY;
        boost ||= pad.boost;
        fire ||= pad.fire;
        if (pad.useSecondary) engine.inputState.useSecondaryQueued = true;
        if (pad.usePower) engine.inputState.usePowerQueued = true;
        if (pad.barrelRoll) engine.inputState.barrelRollQueued = pad.barrelRoll;
        gamepadLatchRef.current = pad.latch;
      } else {
        gamepadLatchRef.current = PAD_RELEASED;
      }

      engine.aimAssistStrength = aimAssistStrength(settings.aimAssist, settings.controlScheme);

      const touch = touchInputRef.current;
      if (touch.aimActive) {
        engine.inputState.aimX = touch.aimX;
        engine.inputState.aimY = settings.invertY ? -touch.aimY : touch.aimY;
        wasTouchAimActiveRef.current = true;
      } else if (wasTouchAimActiveRef.current) {
        engine.inputState.aimX = 0;
        engine.inputState.aimY = 0;
        wasTouchAimActiveRef.current = false;
      }

      engine.inputState.throttle = Math.max(-1, Math.min(1, throttle + touch.throttle));
      engine.inputState.roll = roll;
      engine.inputState.boost = boost || touch.boost;
      engine.inputState.fire = fire || touch.fire;
      // The countdown: planes wait on the starting line (nothing simulated, nothing sent)
      if (currentRoom.phase !== 'playing') {
        engine.dropQueuedActions();
        return;
      }

      const canControl = !pausedRef.current && !engine.isReplaying();
      const socket = getSocket();
      engine.stepAndSendInput(
        dt,
        (inp) => {
          if (socket.connected) {
            socket.emit('game:input', inp);
          }
        },
        canControl
      );
    }, 1000 / 30);

    return () => {
      clearInterval(inputTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('pointerdown', onPointerDownGlobal);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }, [joinRoom, showHangar, showControls, showSettings]);
}
