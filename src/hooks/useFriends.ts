import { useSyncExternalStore } from 'react';
import { getFriends, subscribeFriends, type Friend } from '../services/friendsService';

export function useFriends(): Friend[] {
  return useSyncExternalStore(subscribeFriends, getFriends);
}
