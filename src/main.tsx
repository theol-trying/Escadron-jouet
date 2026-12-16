import { applyAccessibility } from './settings/accessibility';
import { loadGameplaySettings } from './settings/gameplaySettings';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { syncAtStart } from './cloudSave/cloudSave';
import './index.css';
import { christmasActive, festive } from './season';

// Seasonal decor, decided once for the page (before any plane or room is built)
festive.christmas = christmasActive(new Date(), window.location.search);
// Accessibility settings before the first frame (colours, text size, effects)
applyAccessibility(loadGameplaySettings());

// « Sauvegarde en ligne »: with a code pilote, the progress of the other devices is merged in first
// (a couple of seconds at most; nothing is fetched without a code)
void syncAtStart()
  .catch(() => {})
  .finally(() => createRoot(document.getElementById('root')!).render(<App />));
