import { useSyncExternalStore } from 'react';
import { getStoreState, subscribeStore, type StoreState } from '../services/workoutStore';
import { getLinkState, subscribeLink, type LinkState } from '../services/fileSyncService';
import { getLocalFileState, subscribeLocalFile, type LocalFileState } from '../services/localFileService';

export function useWorkouts(): StoreState {
  return useSyncExternalStore(subscribeStore, getStoreState);
}

export function useLinkState(): LinkState {
  return useSyncExternalStore(subscribeLink, getLinkState);
}

export function useLocalFileState(): LocalFileState {
  return useSyncExternalStore(subscribeLocalFile, getLocalFileState);
}
