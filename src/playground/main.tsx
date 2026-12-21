import React from 'react';
import { createRoot } from 'react-dom/client';
import '@/ui/styles/tokens.css';
import '@/ui/styles/review.css';
import '@/ui/styles/puzzles.css';
import { Playground } from './Playground';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<Playground />);
}
