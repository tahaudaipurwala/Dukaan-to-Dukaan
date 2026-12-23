import { initSpatial } from './spatial/initSpatial.js';
import './styles/fonts.js';
import './styles/tokens.css';
import './styles.css';
import './styles/assistant-theme.css';
import './styles/spatial-polish.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

initSpatial();
