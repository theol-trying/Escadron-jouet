import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { PlayerCosmetics, RoomState } from '../../shared/types';
import { isTeamMode, matchWinnerIds } from '../../shared/rules';
import { music } from '../audio/music';
import { matchJingle, roundJingle, survivalJingle } from '../audio/jingleScores';
import { soundEngine } from '../audio/soundEngine';
import type { ThreeGameEngine } from '../engine/ThreeGameEngine';
import { claimMatch } from '../countedMatch';
import { recordMatch, saveProgress, type PlayerProgress, type UnlockedItem } from '../progression';
import { loadFlightLog, recordMatchInLog, saveFlightLog, type ChallengeDef } from '../flightLog';

export interface MatchPhaseDeps {
  engineRef: MutableRefObject<ThreeGameEngine | null>;
  room: RoomState | null;
  showHangar: boolean;
  paused: boolean;
  engineReady: boolean;
  cosmeticsRef: MutableRefObject<PlayerCosmetics>;
  localPlayerIdRef: MutableRefObject<string>;
  progressRef: MutableRefObject<PlayerProgress>;
  setProgress: Dispatch<SetStateAction<PlayerProgress>>;
  setNewUnlocks: Dispatch<SetStateAction<UnlockedItem[]>>;
  /** Daily challenges of the flight log done by this match (shown on the podium) */
  setNewChallenges: Dispatch<SetStateAction<ChallengeDef[]>>;
}

/**
 * Follows the room phase: page state (body data-state), room and mode of the 3D view, music
 * (menus / flight), flight sounds, and at the end of a match the fanfare, the podium and the
 * unlocks earned.
 */
export function useMatchPhase(deps: MatchPhaseDeps): void {
  const {
    engineRef,
    room,
    showHangar,
    paused,
    engineReady,
    cosmeticsRef,
    localPlayerIdRef,
    progressRef,
    setProgress,
    setNewUnlocks,
    setNewChallenges,
  } = deps;
  const lastPhaseRef = useRef<string>('title');
  /** « Survie »: last wave seen (to play the wave / wave beaten jingles once) */
  const lastWaveRef = useRef<{ wave: number; waiting: boolean; boss: boolean } | null>(null);

  useEffect(() => {
    const engine = engineRef.current;
    // Music: menus vs flight; the victory fanfare plays once when the match ends
    const phase = room?.phase ?? 'title';
    const inFlight = phase === 'countdown' || phase === 'playing' || phase === 'round_end';
    // Each room has its own theme in flight, softer at night
    music.setRoom(room?.settings.mapId ?? 'desk');
    music.setNight(room?.night === true || room?.dayRule === 'dark');
    music.setMoment(inFlight ? 'match' : 'menu');
    const prevPhase = lastPhaseRef.current;
    const phaseChanged = prevPhase !== phase;
    lastPhaseRef.current = phase;
    // (a round over: the music sped up by the sudden death slows down)
    if (phaseChanged && phase !== 'playing') music.setIntensity(false);
    if (phaseChanged && phase !== 'match_end') {
      setNewUnlocks([]);
      setNewChallenges([]);
    }

    // Jingles of the match moments
    if (room && phaseChanged && !paused) {
      if (phase === 'countdown') music.playJingle('countdown');
      else if (phase === 'playing' && prevPhase === 'countdown') music.playJingle('go');
      else if (phase === 'round_end') {
        const j = roundJingle(room, localPlayerIdRef.current);
        if (j) music.playJingle(j);
        // « Coup de grâce »: the hit that ended the round, in slow motion for everyone
        if (room.finalBlow) engine?.playFinalBlow(room.finalBlow.victimId, room.finalBlow.killerId);
      }
      if (prevPhase === 'round_end') engine?.endFinalBlow();
    }
    const sv = room?.survival;
    const wave = sv ? { wave: sv.wave, waiting: sv.nextWaveAtTimer !== null, boss: !!sv.bossId } : null;
    if (room && phase === 'playing') {
      const j = survivalJingle(lastWaveRef.current, wave);
      if (j) music.playJingle(j);
    }
    lastWaveRef.current = wave;

    if (!room) {
      document.body.dataset.state = 'title';
      engine?.setDayRule(null);
      engine?.setMap('desk');
      engine?.setNight(false);
      engine?.setMode(showHangar ? 'hangar_preview' : 'title_tour', cosmeticsRef.current);
      soundEngine.stopFlightAudio();
      return;
    }

    engine?.setDayRule(room.dayRule ?? null);
    engine?.setMap(room.settings.mapId);
    engine?.setGameMode(room.settings.mode);
    // (« Nuit noire »: the room at night, and its lights kept low by the engine)
    engine?.setNight(room.night === true || room.dayRule === 'dark');

    if (room.phase === 'lobby') {
      document.body.dataset.state = 'lobby';
      engine?.setMode(showHangar ? 'hangar_preview' : 'title_tour', cosmeticsRef.current);
      soundEngine.stopFlightAudio();
    } else if (room.phase === 'match_end') {
      document.body.dataset.state = 'gameover';
      soundEngine.stopFlightAudio();
      if (phaseChanged) {
        // Count the match for unlocks: kills, and a win (same winners as the server's evening board)
        const me = room.scoreboard.find((e) => e.playerId === localPlayerIdRef.current);
        const won = !!me && matchWinnerIds(room.settings.mode, room.teamRoundWins, room.scoreboard).includes(me.playerId);
        const wonMatch = me ? won : null;
        // (once: not again after a reload on the podium)
        if (me && claimMatch(room.matchId)) {
          // Flight log (this device): history, totals and the daily challenges (not the tutorial)
          let challengesDone = 0;
          if (room.settings.mode !== 'tutorial') {
            const now = new Date();
            const logged = recordMatchInLog(
              loadFlightLog(now),
              {
                mode: room.settings.mode,
                mapId: room.settings.mapId,
                kills: me.kills,
                deaths: me.deaths,
                crashes: me.crashes,
                pickups: me.pickups,
                propsBroken: me.propsBroken,
                roundWins: me.roundWins,
                score: me.score,
                won,
                rank: room.scoreboard.indexOf(me) + 1,
                pilots: room.scoreboard.length,
              },
              now
            );
            saveFlightLog(logged.log);
            setNewChallenges(logged.completed);
            challengesDone = logged.completed.length;
          }
          const result = recordMatch(progressRef.current, { kills: me.kills, won, challenges: challengesDone });
          saveProgress(result.progress);
          setProgress(result.progress);
          setNewUnlocks(result.unlocked);
          if (result.unlocked.length > 0) window.setTimeout(() => music.playJingle('unlock'), 2600);
        }
        // Fanfare for the winners (and the spectators), « Pas mal ! » for the others
        const j = matchJingle(room, wonMatch);
        if (j) music.playJingle(j);
        else soundEngine.playVictoryFanfare();
        // 3D podium with the top-3 planes in their own colours
        const teams = isTeamMode(room.settings.mode);
        engine?.showPodium(
          room.scoreboard.slice(0, 3).map((e) => ({
            planeId: e.planeId,
            paintId: e.paintId,
            stickerId: room.players.find((p) => p.id === e.playerId)?.cosmetics.stickerId ?? 'star',
            team: teams ? e.team : 'none',
          }))
        );
      }
    } else {
      document.body.dataset.state = paused ? 'paused' : 'playing';
      engine?.setMode('playing');
      if (room.phase === 'playing' && !paused) {
        const me = room.players.find((p) => p.id === localPlayerIdRef.current);
        soundEngine.startFlightAudio(me?.cosmetics.planeId ?? cosmeticsRef.current.planeId);
      } else {
        soundEngine.stopFlightAudio();
      }
    }
  }, [room, showHangar, paused, engineReady]);
}
