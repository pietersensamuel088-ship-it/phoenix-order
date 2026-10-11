import React from 'react';
import {
  LuBookOpen, LuCalculator, LuGamepad2, LuGavel, LuGraduationCap, LuLayoutDashboard,
  LuScrollText, LuTerminal, LuUserRound, LuWrench,
} from 'react-icons/lu';
import { Row } from '../api';

export const MUTINY_PATH = '/mutiny';

export interface DiscordDetails {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  joined_at: string | null;
  status?: string | null;
  roles?: (string | number)[];
}

export interface SteamDetails {
  steam_id64: string;
  persona_name: string | null;
  avatar_url: string | null;
  profile_url: string;
}

export interface MutinyMe {
  discord: DiscordDetails;
  steam: SteamDetails | null;
  rank: {
    name: string;
    position: number;
    role_id?: string;
  } | null;
  permissions: string[];
}

export interface MutinyNavItem {
  slug: string;
  label: string;
  icon: React.ReactNode;
  category: 'core' | 'operations' | 'resources';
  description?: string;
  isFuture?: boolean;
}

export const MUTINY_NAV_ITEMS: MutinyNavItem[] = [
  // Core Dashboard Tabs
  {
    slug: 'welcome',
    label: 'Welcome',
    icon: <LuLayoutDashboard />,
    category: 'core',
    description: 'Staff Hub overview, operational status, and quick links.',
  },
  {
    slug: 'details',
    label: 'My Details',
    icon: <LuUserRound />,
    category: 'core',
    description: 'Your verified Discord and Steam profile details.',
  },

  // Live Operations & Reference Tools
  {
    slug: 'calculator',
    label: 'Punishment Calculator',
    icon: <LuCalculator />,
    category: 'operations',
    description: 'Interactive offence calculator, LTAP converter, stacking engine, and !warn generator.',
  },
  {
    slug: 'rules',
    label: 'Server Rules',
    icon: <LuScrollText />,
    category: 'operations',
    description: 'Official 8-section Mutiny Server Rules & Guidelines reference with instant search.',
  },
  {
    slug: 'commands',
    label: 'Server Commands',
    icon: <LuTerminal />,
    category: 'operations',
    description: 'In-game moderation commands, console bindings, and syntaxes.',
    isFuture: true,
  },
  {
    slug: 'tools',
    label: 'Moderation Tools',
    icon: <LuWrench />,
    category: 'operations',
    description: 'Live moderation tools, player lookup, and evidence logs.',
    isFuture: true,
  },

  // Staff Resources
  {
    slug: 'handbook',
    label: 'Staff Handbook',
    icon: <LuBookOpen />,
    category: 'resources',
    description: 'Staff code of conduct, ticket handling, and escalation steps.',
    isFuture: true,
  },
  {
    slug: 'training',
    label: 'Training Resources',
    icon: <LuGraduationCap />,
    category: 'resources',
    description: 'Staff onboarding walkthroughs, situational guides, and FAQs.',
    isFuture: true,
  },
];
