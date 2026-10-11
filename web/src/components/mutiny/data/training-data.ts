import { TRAINING_SECTIONS_1 } from './training-sections-1';
import { TRAINING_SECTIONS_2 } from './training-sections-2';
import { TRAINING_SECTIONS_3 } from './training-sections-3';
import type { TrainingSection } from './training-meta';

export * from './training-meta';
export { INTERVIEW_CHEAT_SHEETS } from './training-interviews';

export const TRAINING_SECTIONS: TrainingSection[] = [...TRAINING_SECTIONS_1, ...TRAINING_SECTIONS_2, ...TRAINING_SECTIONS_3];
