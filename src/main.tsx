import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Car textures are drawn on canvas, so wait (briefly) for the web fonts first.
const fonts = ['800 32px "Barlow Condensed"', '700 32px "Plus Jakarta Sans"', '500 12px "JetBrains Mono"'];
Promise.race([
  Promise.all(fonts.map((f) => document.fonts.load(f))),
  new Promise((r) => setTimeout(r, 1500)),
]).finally(() => createRoot(document.getElementById('root')!).render(<App />));
