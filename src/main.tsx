import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { initPWA } from './lib/pwa';
import './index.css';

initPWA();

createRoot(document.getElementById('root')!).render(<App />);
