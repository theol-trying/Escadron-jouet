import { useSyncExternalStore, type Ref } from 'react';
import { capture } from '../../capture/captureController';
import type { ActiveDayRule } from '../../../shared/dayRules';
import type { RoomState } from '../../../shared/types';
import { isTeamMode } from '../../../shared/rules';
import { FR } from '../../i18n/fr';
import type { ControlScheme } from '../../settings/gameplaySettings';

/** Full-screen moments of a match: countdown, round winner, Tab scoreboard, pause menu. */

export function CountdownOverlay({ roundNumber, dayRule = null }: { roundNumber: number; dayRule?: ActiveDayRule | null }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center">
      <div className="toy-panel rounded-3xl bg-amber-300 px-10 py-6 text-center text-slate-950">
        <div className="font-display text-4xl font-extrabold">
          {FR.hud.round} {roundNumber}
        </div>
        <div className="mt-1 text-lg font-extrabold text-sky-800">{FR.hud.countdownGo}</div>
        {dayRule && (
          <div className="mt-3 max-w-xs rounded-2xl border-2 border-slate-950 bg-fuchsia-200 px-4 py-2" data-testid="countdown-day-rule">
            <div className="text-[0.625rem] font-bold uppercase text-fuchsia-800">{FR.dayRules.inForce}</div>
            <div className="font-display text-xl font-extrabold">
              {FR.dayRules.icon[dayRule]} {FR.dayRules.name[dayRule]}
            </div>
            <div className="text-xs font-semibold text-slate-700">{FR.dayRules.desc[dayRule]}</div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RoundEndBanner({ winnerName, compact = false }: { winnerName: string; compact?: boolean }) {
  // While the « coup de grâce » plays, the winner is shown low on the screen, out of the way
  if (compact) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-24 flex justify-center">
        <div className="toy-panel rounded-2xl px-5 py-2 text-center text-slate-900">
          <span className="text-xs font-bold uppercase text-slate-500">{FR.hud.roundEndTitle}</span>
          <span className="font-display ml-2 text-lg font-extrabold text-amber-600">
            {FR.hud.roundWinnerPrefix} {winnerName}
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-950/45">
      <div className="toy-panel rounded-3xl px-8 py-6 text-center text-slate-900">
        <div className="text-xs font-bold uppercase text-slate-500">{FR.hud.roundEndTitle}</div>
        <h2 className="font-display mt-1 text-3xl font-extrabold text-amber-600">
          {FR.hud.roundWinnerPrefix} {winnerName}
        </h2>
        <p className="mt-2 text-sm font-semibold text-slate-600">{FR.hud.nextRoundSoon}</p>
      </div>
    </div>
  );
}

export function ScoreboardModal({ room, localPlayerId }: { room: RoomState; localPlayerId: string }) {
  const teams = isTeamMode(room.settings.mode);
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="toy-panel w-full max-w-2xl rounded-2xl p-5 text-slate-900">
        <h2 className="font-display text-xl font-extrabold">{FR.hud.scoreboardTitle}</h2>
        <table className="mt-3 w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-slate-900 text-xs uppercase text-slate-500">
              <th className="py-2">{FR.hud.colPilot}</th>
              {teams && <th className="py-2">{FR.hud.colTeam}</th>}
              <th className="py-2 text-right">{FR.hud.colKills}</th>
              <th className="py-2 text-right">{FR.hud.colAssists}</th>
              <th className="py-2 text-right">{FR.hud.colDeaths}</th>
              <th className="py-2 text-right">{FR.hud.colLives}</th>
              <th className="py-2 text-right">{FR.hud.colRounds}</th>
              <th className="py-2 text-right">{FR.hud.colScore}</th>
            </tr>
          </thead>
          <tbody>
            {room.scoreboard.map((row) => (
              <tr
                key={row.playerId}
                className={`border-b border-slate-200 font-semibold ${row.playerId === localPlayerId ? 'bg-amber-100' : ''}`}
              >
                <td className="py-2 font-extrabold">{row.nickname}</td>
                {teams && (
                  <td className="py-2">
                    <span className={`text-xs font-extrabold ${row.team === 'red' ? 'text-red-600' : 'text-blue-600'}`}>
                      {row.team === 'red' ? FR.lobby.teamRed : FR.lobby.teamBlue}
                    </span>
                  </td>
                )}
                <td className="font-mono-num py-2 text-right">{row.kills}</td>
                <td className="font-mono-num py-2 text-right">{row.assists ?? 0}</td>
                <td className="font-mono-num py-2 text-right">{row.deaths}</td>
                <td className="font-mono-num py-2 text-right">{row.livesRemaining}</td>
                <td className="font-mono-num py-2 text-right">{row.roundWins}</td>
                <td className="font-mono-num py-2 text-right font-extrabold">{row.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PauseModal({
  onResume,
  onQuitToMenu,
  scheme,
  onChangeScheme,
  onOpenSettings,
  onOpenControls,
}: {
  onResume: () => void;
  onQuitToMenu: () => void;
  scheme: ControlScheme;
  onChangeScheme: (scheme: ControlScheme) => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
}) {
  const { recording } = useSyncExternalStore(capture.subscribe, capture.getState);
  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="toy-panel w-full max-w-sm rounded-2xl p-6 text-center text-slate-900">
        <h2 className="font-display text-2xl font-extrabold">{FR.hud.pauseTitle}</h2>
        <p className="mt-1.5 text-xs font-semibold text-slate-600">{FR.hud.pauseSubtitle}</p>
        <div className="mt-5 flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="toy-btn w-full rounded-xl bg-emerald-400 px-4 py-3 text-sm font-extrabold text-slate-950"
          >
            {FR.hud.resume}
          </button>
          {/* Steering: keyboard only, or keyboard + mouse (captured, a line shows the turn) */}
          <div className="text-left">
            <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">{FR.hud.pauseSteering}</div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={FR.hud.pauseSteering}>
              {(['keyboard', 'mouse'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={scheme === s}
                  onClick={() => onChangeScheme(s)}
                  className={`toy-btn rounded-xl px-3 py-2 text-sm font-extrabold ${
                    scheme === s ? 'bg-sky-400 text-slate-950' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {s === 'mouse' ? FR.settings.schemeMouse : FR.settings.schemeKeyboard}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenSettings}
              className="toy-btn rounded-xl bg-violet-300 px-3 py-2.5 text-sm font-extrabold text-slate-950"
            >
              {FR.hud.pauseSettings}
            </button>
            <button
              type="button"
              onClick={onOpenControls}
              className="toy-btn rounded-xl bg-violet-300 px-3 py-2.5 text-sm font-extrabold text-slate-950"
            >
              {FR.hud.pauseKeys}
            </button>
          </div>
          {/* Photo of the scene behind the menu; the clip starts and the flight resumes */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void capture.takePhoto()}
              className="toy-btn rounded-xl bg-sky-300 px-3 py-2.5 text-sm font-extrabold text-slate-950"
            >
              {FR.capture.photoButton}
            </button>
            <button
              type="button"
              onClick={() => {
                if (recording) capture.stopClip();
                else if (capture.startClip()) onResume();
              }}
              className="toy-btn rounded-xl bg-amber-300 px-3 py-2.5 text-sm font-extrabold text-slate-950"
            >
              {recording ? FR.capture.clipStop : FR.capture.clipButton}
            </button>
          </div>
          <button
            type="button"
            onClick={onQuitToMenu}
            className="toy-btn w-full rounded-xl bg-rose-400 px-4 py-3 text-sm font-extrabold text-slate-950"
          >
            {FR.hud.quitToMenu}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Radial white streaks shown while boosting (opacity driven by the HUD frame). */
export function SpeedLinesSvg({ svgRef }: { svgRef: Ref<SVGSVGElement> }) {
  return (
    <svg
      ref={svgRef}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className="pointer-events-none fixed inset-0 h-full w-full opacity-0 transition-opacity duration-150"
      aria-hidden="true"
    >
      {Array.from({ length: 24 }).map((_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={500 + Math.cos(a) * 340}
            y1={500 + Math.sin(a) * 340}
            x2={500 + Math.cos(a) * 560}
            y2={500 + Math.sin(a) * 560}
            stroke="#FFFFFF"
            strokeWidth={i % 2 === 0 ? '4' : '2'}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}
