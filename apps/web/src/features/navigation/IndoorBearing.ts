import { createContext } from 'react';

// Snapshot only on entry. Rotating the city behind a dialog must never undo a pinch.
export const IndoorBearing = createContext<() => number>(() => 0);
