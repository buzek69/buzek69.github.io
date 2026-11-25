export type MovementAction = 'DOWN' | 'HOLD_DOWN' | 'UP' | 'HOLD_UP';

export const MOVEMENT_ACTIONS: MovementAction[] = ['DOWN', 'HOLD_DOWN', 'UP', 'HOLD_UP'];

export interface TimelineEvent {
  /** Seconds from the start of the MP3. */
  time: number;
  action: MovementAction;
}
