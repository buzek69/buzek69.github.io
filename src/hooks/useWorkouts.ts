import { useSyncExternalStore } from 'react';
import { getStoreState, subscribeStore, type StoreState } from '../services/workoutStore';
import { getLocalFileState, subscribeLocalFile, type LocalFileState } from '../services/localFileService';

export function useWorkouts(): StoreState {
  return useSyncExternalStore(subscribeStore, getStoreState);
}

export function useLocalFileState(): LocalFileState {
  return useSyncExternalStore(subscribeLocalFile, getLocalFileState);
}
