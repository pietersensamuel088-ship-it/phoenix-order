import React from 'react';
import { LuCalendarClock, LuHistory, LuSiren, LuClipboardList, LuCrown, LuGift, LuHouse, LuLayoutDashboard, LuMegaphone, LuScrollText, LuSettings, LuShieldBan, LuTags, LuTicket, LuUsers } from 'react-icons/lu';
import { Row } from '../../lib/api';

export const navSections = [
  { label: 'Overview', items: ['Dashboard', 'Members'] },
  { label: 'Operations', items: ['Game Alerts', 'Blacklist', 'LOA', 'Base Info', 'Giveaway'] },
  { label: 'Administration', items: ['Tickets', 'Meetings', 'Meeting History', 'Announcements'] },
  { label: 'System', items: ['Ranks', 'Discord Roles', 'Audit Logs', 'Settings'] },
];
// Collapsed sidebar groups are remembered per browser.
export const readCollapsed = (): string[] => { try { return JSON.parse(localStorage.getItem('po_nav_collapsed') || '[]'); } catch { return []; } };
export const saveCollapsed = (labels: string[]) => { try { localStorage.setItem('po_nav_collapsed', JSON.stringify(labels)); } catch {} };
export const pageSlug = (page: string) => page.toLowerCase().replaceAll(' ', '-');
export const allPages = navSections.flatMap(section => section.items);
export const CC = '/command-center';
export const navPermission:Record<string,string>={Meetings:'meetings.manage','Meeting History':'meetings.manage',Members:'members.read',Tickets:'members.read',Blacklist:'blacklist.manage',LOA:'loa.read','Discord Roles':'admin',Announcements:'admin','Audit Logs':'audit.read','Game Alerts':'members.read'};
export const navIcons:Record<string,React.ReactNode>={Dashboard:<LuLayoutDashboard/>,Members:<LuUsers/>,Tickets:<LuTicket/>,Blacklist:<LuShieldBan/>,LOA:<LuCalendarClock/>,Meetings:<LuClipboardList/>,'Meeting History':<LuHistory/>,'Base Info':<LuHouse/>,Giveaway:<LuGift/>,Ranks:<LuCrown/>,'Discord Roles':<LuTags/>,Announcements:<LuMegaphone/>,'Audit Logs':<LuScrollText/>,Settings:<LuSettings/>,'Game Alerts':<LuSiren/>};




