export type TrainingGroupKey = 'interview' | 'training' | 'post' | 'cheatsheet';

export interface TrainingChecklistItem {
  id: string;
  title: string;
  detail?: string;
  example?: string;
  badge?: string;
  badgeColor?: string;
  copyText?: string;
  copyLabel?: string;
}

interface TrainingCopySnippet {
  label: string;
  value: string;
  note?: string;
}

interface TrainingExternalLink {
  label: string;
  url: string;
  description: string;
}

export interface TrainingSection {
  id: string;
  group: TrainingGroupKey;
  groupLabel: string;
  stepNumber: string;
  title: string;
  subtitle: string;
  screenshareOwner?: 'Trainer Screenshares' | 'Trainee MUST Screenshare' | 'Voice / Thread';
  estimatedTime?: string;
  alertBanner?: {
    color: 'red' | 'orange' | 'teal' | 'blue';
    title: string;
    message: string;
  };
  externalLinks?: TrainingExternalLink[];
  copySnippets?: TrainingCopySnippet[];
  checklist: TrainingChecklistItem[];
  subGroups?: {
    title: string;
    badge?: string;
    color?: string;
    items: TrainingChecklistItem[];
  }[];
  smodTips: string[];
}

interface InterviewQuestion {
  id: string;
  category: string;
  question: string;
  fullPoint: string;
  halfPoint?: string;
  trainerTip?: string;
}

export interface InterviewSheet {
  id: 'cheatsheet-int1' | 'cheatsheet-int2' | 'cheatsheet-int3';
  number: 1 | 2 | 3;
  title: string;
  subtitle: string;
  url: string;
  questions: InterviewQuestion[];
}

export const TRAINING_GROUPS: { key: TrainingGroupKey; label: string; countLabel: string }[] = [
  { key: 'interview', label: 'Interview', countLabel: '2 Sections' },
  { key: 'training', label: 'Training', countLabel: '7 Sections' },
  { key: 'post', label: 'Post Training', countLabel: '1 Section' },
  { key: 'cheatsheet', label: 'Interview Cheat Sheet', countLabel: '3 Sections' },
];
