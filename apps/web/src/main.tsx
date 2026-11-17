import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { captureStartParam } from './app/launch';
import { initTelegram } from './app/telegram';
import './styles/index.css';

initTelegram();
captureStartParam();

const root = document.getElementById('root');
if (!root) throw new Error('#root не найден');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
