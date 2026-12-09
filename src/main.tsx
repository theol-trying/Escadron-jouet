import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { christmasActive, festive } from './season';

// Seasonal decor, decided once for the page (before any plane or room is built)
festive.christmas = christmasActive(new Date(), window.location.search);

createRoot(document.getElementById('root')!).render(<App />);
