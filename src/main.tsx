import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RootErrorBoundary } from './core/components/RootErrorBoundary';
import './index.css';
import { AppRoot } from './AppRoot';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <AppRoot />
    </RootErrorBoundary>
  </StrictMode>
);
