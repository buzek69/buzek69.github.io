import { useSyncExternalStore } from 'react';
import { getEngine, type EngineSnapshot } from '../services/timerService';

export function useEngine(): EngineSnapshot {
  const engine = getEngine();
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
}
