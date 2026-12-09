import { useSyncExternalStore } from 'react';
import { capture } from '../../capture/captureController';
import { FR } from '../../i18n/fr';

/** « Enregistrement — 12 s » while a clip records, and the short message after a photo or a clip. */
export function CaptureIndicator({ clipKeyLabel }: { clipKeyLabel: string }) {
  const state = useSyncExternalStore(capture.subscribe, capture.getState);
  if (!state.recording && !state.notice) return null;
  return (
    <div className="pointer-events-none fixed left-1/2 top-16 z-50 flex -translate-x-1/2 flex-col items-center gap-2" data-testid="capture-indicator">
      {state.recording && (
        <div className="toy-panel flex items-center gap-2 rounded-full bg-slate-950/85 px-3.5 py-1.5 text-xs font-extrabold text-white">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
          {FR.capture.recording(state.secondsLeft, clipKeyLabel)}
        </div>
      )}
      {state.notice && (
        <div className="toy-panel rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-slate-900">{state.notice}</div>
      )}
    </div>
  );
}
