import './index.css';
import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createRound } from '../shared/engine';
import { Sweep } from './Sweep';

const demo = createRound('splash', 2);
const ignoreOffset = () => {};
export const Splash = () => (
  <main className="shell splash">
    <div className="eyebrow">
      <span className="live-dot" /> THE DAILY PRECISION GAME
    </div>
    <h1 className="wordmark">
      SPLIT<span>50</span>
      <i>.</i>
    </h1>
    <p className="tagline">One tap. Two equal halves.</p>
    <div className="splash-board">
      <Sweep round={demo} result={null} onOffset={ignoreOffset} preview />
    </div>
    <button
      className="primary"
      onClick={(event) => {
        void requestExpandedMode(event.nativeEvent, 'game');
      }}
    >
      <span>✂</span> PLAY NOW <span aria-hidden="true">→</span>
    </button>
    <p className="micro">5 unique shapes each day · One attempt per player</p>
  </main>
);

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
