import { initSpatial } from './spatial/initSpatial';
import './styles/fonts';
import './styles/tokens.css';
import './styles.css';
import './styles/assistant-theme.css';
import './styles/spatial-polish.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

document.documentElement.dataset.supplier = 'RETAILER';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element in index.html');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

initSpatial();
