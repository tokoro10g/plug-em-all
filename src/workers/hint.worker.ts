import { findHint } from '../core/hint';
import type { GameSnapshot } from '../core/gameState';

// Uncaught errors surface through the main thread's worker.onerror.
self.onmessage = (event: MessageEvent<GameSnapshot>) => {
  self.postMessage(findHint(event.data));
};
