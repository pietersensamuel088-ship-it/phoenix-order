import { SERVER_RULE_SECTIONS_1 } from './rules-sections-1';
import { SERVER_RULE_SECTIONS_2 } from './rules-sections-2';
import { SERVER_RULE_SECTIONS_3 } from './rules-sections-3';
import type { ServerRuleSection } from './rules-meta';

export * from './rules-meta';

export const SERVER_RULE_SECTIONS: ServerRuleSection[] = [...SERVER_RULE_SECTIONS_1, ...SERVER_RULE_SECTIONS_2, ...SERVER_RULE_SECTIONS_3];
