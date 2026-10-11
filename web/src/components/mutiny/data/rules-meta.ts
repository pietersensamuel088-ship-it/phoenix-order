export interface ServerRuleItem {
  number: string;
  title: string;
  paragraphs: string[];
  subsections?: ServerRuleItem[];
}

export interface ServerRuleSection {
  sectionNumber: number;
  title: string;
  description?: string;
  rules: ServerRuleItem[];
  locations?: string[];
}

export const SERVER_RULES_META = {
  intro: 'Everyone who plays on MUTINY is expected to know and follow these rules. Staff may interpret them to ensure a fair outcome and have the final say in every situation. If you are ever unsure, ask a member of staff.',
  lastUpdated: 'Last updated Oct 5, 2026 by Treatment',
  summary: '81 rules across 8 sections',
};

