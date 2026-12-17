// The page's entry: a run on a fresh seed. The seed is the page's own randomness, outside the sim.

import './ui/page.css';
import { startApp } from './platform/app.ts';

const root = document.getElementById('app')!;
const seed = new URLSearchParams(location.search).get('seed') ?? String(100000 + Math.floor(Math.random() * 900000));
startApp(root, seed);
