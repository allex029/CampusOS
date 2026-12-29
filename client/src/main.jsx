import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { triggerOneShotReload } from './components/ui/ErrorBoundary.jsx';
import './styles/index.css';

window.addEventListener('vite:preloadError', (event) => {
  if (triggerOneShotReload()) {
    event.preventDefault();
  }
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
