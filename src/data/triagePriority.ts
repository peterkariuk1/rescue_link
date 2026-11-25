import type { TriageCategory } from '@/types';

export type EmergencyPriority = 1 | 2 | 3 | 4 | 5 | 6;

export const priorityToTriageCategory: Record<EmergencyPriority, TriageCategory> = {
  1: 'pure_red',
  2: 'pure_red',
  3: 'orange_red',
  4: 'yellow_amber',
  5: 'light_green',
  6: 'pure_green',
};
