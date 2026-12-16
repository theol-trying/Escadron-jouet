import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatSaveCode } from '../../shared/saveCode';
import {
  cloudSaveEnabled,
  createCode,
  forgetCode,
  lastSavedAt,
  pushNow,
  restoreWithCode,
  savedCode,
  subscribeCloudSave,
  type CloudError,
} from '../cloudSave/cloudSave';
import { FR } from '../i18n/fr';

/**
 * « Sauvegarde en ligne » (in the settings): create a code pilote, see it to write it down, or type the
 * code of another device to get its progress back.
 */
export function CloudSavePanel() {
  const t = FR.cloudSave;
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [typed, setTyped] = useState('');
  const [confirmForget, setConfirmForget] = useState(false);
  const code = useSyncExternalStore(subscribeCloudSave, savedCode);
  const savedAt = useSyncExternalStore(subscribeCloudSave, lastSavedAt);

  useEffect(() => {
    let alive = true;
    void cloudSaveEnabled().then((on) => alive && setEnabled(on));
    return () => {
      alive = false;
    };
  }, []);

  const fail = (error: CloudError) => setMessage({ text: t.errors[error] ?? t.errors.indisponible, ok: false });

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  const onCreate = () =>
    run(async () => {
      const r = await createCode();
      if (r.ok) setMessage({ text: t.created, ok: true });
      else fail(r.error);
    });

  const onRestore = () =>
    run(async () => {
      const r = await restoreWithCode(typed);
      if (!r.ok) return fail(r.error);
      setMessage({ text: t.restored, ok: true });
      // The game reads its progress when the page opens
      window.setTimeout(() => window.location.reload(), 900);
    });

  const onSaveNow = () =>
    run(async () => {
      const r = await pushNow();
      if (r.ok) setMessage({ text: t.savedNow, ok: true });
      else fail(r.error);
    });

  const onCopy = () => {
    if (!code) return;
    void navigator.clipboard?.writeText(formatSaveCode(code)).then(
      () => setMessage({ text: t.copied, ok: true }),
      () => setMessage({ text: t.copyFailed, ok: false })
    );
  };

  const box = 'mt-2 rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3';
  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold">{t.title}</div>
      <div className={box}>
        {enabled === null ? (
          <p className="text-xs font-medium text-slate-500">{t.checking}</p>
        ) : !enabled ? (
          <p className="text-xs font-medium text-slate-500">{t.unavailable}</p>
        ) : code ? (
          <>
            <p className="text-xs font-medium text-slate-500">{t.yourCode}</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono-num select-all text-lg font-extrabold tracking-wider text-slate-900">
                {formatSaveCode(code)}
              </span>
              <button type="button" onClick={onCopy} className="toy-btn rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold">
                {t.copy}
              </button>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-500">
              {savedAt ? t.lastSaved(new Date(savedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) : t.notSavedYet}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onSaveNow}
                className="toy-btn rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-60"
              >
                {t.saveNow}
              </button>
              {confirmForget ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    forgetCode();
                    setConfirmForget(false);
                    setMessage({ text: t.forgotten, ok: true });
                  }}
                  className="toy-btn rounded-lg bg-rose-300 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-60"
                >
                  {t.forgetConfirm}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmForget(true)}
                  className="toy-btn rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                >
                  {t.forget}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-xs font-medium text-slate-500">{t.explain}</p>
            <button
              type="button"
              disabled={busy}
              onClick={onCreate}
              className="toy-btn mt-2 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-60"
            >
              {t.create}
            </button>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void onRestore();
              }}
            >
              <input
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={t.placeholder}
                aria-label={t.haveCode}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-lg border-2 border-slate-300 bg-white px-2 py-1.5 font-mono-num text-sm uppercase"
              />
              <button
                type="submit"
                disabled={busy || typed.trim().length < 12}
                className="toy-btn rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-60"
              >
                {t.restore}
              </button>
            </form>
          </>
        )}
        {message && (
          <p className={`mt-2 text-xs font-bold ${message.ok ? 'text-emerald-700' : 'text-rose-700'}`} role="status">
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
