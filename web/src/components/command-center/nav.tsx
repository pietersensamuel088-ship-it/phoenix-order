import React from 'react';
import { LuBuilding2, LuCalendarClock, LuClipboardCheck, LuDatabase, LuFileText, LuHistory, LuSiren, LuClipboardList, LuCrown, LuGift, LuHouse, LuLayoutDashboard, LuMegaphone, LuScrollText, LuSettings, LuShieldBan, LuSlidersHorizontal, LuTags, LuTicket, LuTrophy, LuUsers } from 'react-icons/lu';
import { Row } from '../../lib/api';

export const navSections = [
  { label: 'Overview', items: ['Dashboard', 'Hall of Fame', 'Members'] },
  { label: 'Operations', items: ['Game Alerts', 'Player Database', 'Gang Megabase Templates', 'Blacklist', 'LOA', 'Base Info', 'Base Checklists', 'Giveaway'] },
  { label: 'Administration', items: ['Tickets', 'Discord Ticket Transcripts', 'Ticket Settings', 'Meetings', 'Meeting History', 'Announcements'] },
  { label: 'System', items: ['Ranks', 'Discord Roles', 'Audit Logs', 'Settings'] },
];
// Collapsed sidebar groups are remembered per browser (useStoredState with this key).
export const COLLAPSED_KEY = 'po_nav_collapsed';
export const parseCollapsed = (raw: string | null): string[] => { try { return JSON.parse(raw || '[]'); } catch { return []; } };
export const pageSlug = (page: string) => page.toLowerCase().replaceAll(' ', '-');
export const allPages = navSections.flatMap(section => section.items);
export const CC = '/command-center';
export const navPermission:Record<string,string>={Meetings:'meetings.manage','Meeting History':'meetings.manage',Members:'members.read',Tickets:'members.read','Discord Ticket Transcripts':'admin','Ticket Settings':'admin',Blacklist:'blacklist.manage',LOA:'loa.read','Discord Roles':'admin',Announcements:'admin','Audit Logs':'audit.read','Game Alerts':'members.read','Base Checklists':'members.read','Player Database':'members.read','Gang Megabase Templates':'members.read'};
export const navIcons:Record<string,React.ReactNode>={Dashboard:<LuLayoutDashboard/>,'Hall of Fame':<LuTrophy/>,Members:<LuUsers/>,Tickets:<LuTicket/>,'Discord Ticket Transcripts':<LuFileText/>,'Ticket Settings':<LuSlidersHorizontal/>,Blacklist:<LuShieldBan/>,LOA:<LuCalendarClock/>,Meetings:<LuClipboardList/>,'Meeting History':<LuHistory/>,'Base Info':<LuHouse/>,'Base Checklists':<LuClipboardCheck/>,'Player Database':<LuDatabase/>,'Gang Megabase Templates':<LuBuilding2/>,Giveaway:<LuGift/>,Ranks:<LuCrown/>,'Discord Roles':<LuTags/>,Announcements:<LuMegaphone/>,'Audit Logs':<LuScrollText/>,Settings:<LuSettings/>,'Game Alerts':<LuSiren/>};






