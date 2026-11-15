import React from 'react';
import {
  LuAward, LuBookOpen, LuBot, LuBuilding2, LuCalculator, LuClipboardCheck, LuDatabase, LuGraduationCap, LuLayoutDashboard,
  LuScrollText, LuUserRound,
} from 'react-icons/lu';

export const MUTINY_PATH = '/mutiny';

interface DiscordRoleBadge {
  id: string;
  name: string;
  color?: number;
}

interface DiscordDetails {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  joined_at: string | null;
  status?: string | null;
  roles?: (string | number)[];
  role_badges?: DiscordRoleBadge[];
}

interface SteamDetails {
  steam_id64: string;
  persona_name: string | null;
  avatar_url: string | null;
  profile_url: string;
}

interface MutinyRoleTier {
  key: 'tmod' | 'mod' | 'smod' | 'admin' | 'sadmin' | 'hadmin';
  name: string;
  short: string;
  level: number; // 1 = T-Mod, 2 = Mod, 3 = S-Mod, 4 = Admin, 5 = Senior Admin, 6 = Head Admin
  can_ban: boolean;
  can_train: boolean;
  role_id?: string;
  color?: string;
}

export interface MutinyMe {
  discord: DiscordDetails;
  steam: SteamDetails | null;
  rank: {
    name: string;
    position: number;
    role_id?: string;
  } | null;
  mutiny_role?: MutinyRoleTier | null;
  mutiny_roles?: MutinyRoleTier[];
  permissions: string[];
}

export interface MutinyNavItem {
  slug: string;
  label: string;
  icon: React.ReactNode;
  category: 'core' | 'operations' | 'resources';
  description?: string;
  minLevel?: number; // e.g., 3 = Senior Moderator+
  minRankLabel?: string;
}

export const MUTINY_STAFF_HIERARCHY: {
  role_id: string;
  name: string;
  short: string;
  level: number;
  can_ban: boolean;
  can_train: boolean;
  color: string;
}[] = [
  { role_id: '1558914146249220167', name: 'Trial Moderator', short: 'T-Mod', level: 1, can_ban: false, can_train: false, color: 'teal' },
  { role_id: '1558914202746495088', name: 'Moderator', short: 'Mod', level: 2, can_ban: false, can_train: false, color: 'cyan' },
  { role_id: '1558914208048091136', name: 'Senior Moderator', short: 'S-Mod', level: 3, can_ban: true, can_train: true, color: 'blue' },
  { role_id: '1558914210761805884', name: 'Admin', short: 'Admin', level: 4, can_ban: true, can_train: true, color: 'violet' },
  { role_id: '1558914213680775288', name: 'Senior Admin', short: 'Senior Admin', level: 5, can_ban: true, can_train: true, color: 'orange' },
  { role_id: '1558914241141014548', name: 'Head Admin', short: 'Head Admin', level: 6, can_ban: true, can_train: true, color: 'red' },
];

export const MUTINY_NAV_ITEMS: MutinyNavItem[] = [
  {
    slug: 'welcome',
    label: 'Welcome',
    icon: <LuLayoutDashboard />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'player-db',
    label: 'Player Database',
    icon: <LuDatabase />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'base-checklists',
    label: 'Base Checklists',
    icon: <LuClipboardCheck />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'megabase-templates',
    label: 'Gang Megabase Templates',
    icon: <LuBuilding2 />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'staff-ai',
    label: 'Staff AI',
    icon: <LuBot />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'sits',
    label: 'Sits & Credits',
    icon: <LuAward />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'calculator',
    label: 'Punishment Calculator',
    icon: <LuCalculator />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'handbook',
    label: 'Staff Handbook & Table',
    icon: <LuBookOpen />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'rules',
    label: 'Server Rules',
    icon: <LuScrollText />,
    category: 'core',
    minLevel: 1,
  },
  {
    slug: 'training',
    label: 'Staff Training',
    icon: <LuGraduationCap />,
    category: 'core',
    minLevel: 3, // Restricted to Senior Moderator (level 3) and above
    minRankLabel: 'S-Mod+',
  },
  {
    slug: 'details',
    label: 'My Details',
    icon: <LuUserRound />,
    category: 'core',
    minLevel: 1,
  },
];

let lastLoggedCommand = '';
let lastLoggedTime = 0;

export function logMutinyStaffEntry(page: string) {
  fetch('/api/mutiny/log-entry', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page }),
  }).catch(() => {});
}

export function logMutinyCommandCopy(
  command: string,
  label: string,
  context?: Record<string, any>
) {
  const trimmed = (command || '').trim();
  if (!trimmed) return;
  const now = Date.now();
  if (trimmed === lastLoggedCommand && now - lastLoggedTime < 1500) {
    return;
  }
  lastLoggedCommand = trimmed;
  lastLoggedTime = now;

  fetch('/api/mutiny/log-command-copy', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      command: trimmed,
      label: label || 'Command',
      context: context || { page: location.pathname },
    }),
  }).catch(() => {});
}

