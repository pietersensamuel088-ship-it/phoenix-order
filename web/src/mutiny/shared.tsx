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
  {
    slug: 'welcome',
    label: 'Welcome',
    icon: <LuLayoutDashboard />,
    category: 'core',
  },
  {
    slug: 'calculator',
    label: 'Punishment Calculator',
    icon: <LuCalculator />,
    category: 'core',
  },
  {
    slug: 'rules',
    label: 'Server Rules',
    icon: <LuScrollText />,
    category: 'core',
  },
  {
    slug: 'details',
    label: 'My Details',
    icon: <LuUserRound />,
    category: 'core',
  },
];
