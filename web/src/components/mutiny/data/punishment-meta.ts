interface EscalationStep {
  level: number; // 1 to 10
  label: string; // '1st', '2nd', etc.
  punishment: string; // Exact string from source of truth
  escalateTo?: number; // If step says (Escalate to Xth Offense), target level
  requiresSlt?: boolean; // Consult SLT+ / Seek SLT+
  sltNote?: string;
}

export interface PunishmentRule {
  id: string;
  name: string;
  shortName: string;
  subtitle?: string;
  category: 'combat' | 'rp' | 'conduct' | 'props_exploits';
  points: number;
  expires: string;
  stackable: boolean;
  massEquivalentId?: string;
  massEquivalentNote?: string;
  steps: EscalationStep[];
}

export interface GeneratedActionCommand {
  id: string;
  label: string;
  badgeColor: string;
  command: string;
  altCommand?: string;
  altLabel?: string;
  note?: string;
}

export interface StaffCommandDoc {
  command: string;
  syntax: string;
  description: string;
  category: 'punishment' | 'teleport' | 'utility';
}

export const TRIAL_MODERATOR_COMMANDS: StaffCommandDoc[] = [
  { command: '!warn', syntax: '!warn (name) (points) (reason)', description: 'Warns a player (can also open the warn menu)', category: 'punishment' },
  { command: '!dmgban', syntax: '!dmgban (name) (mins)', description: 'Stops the player from doing damage', category: 'punishment' },
  { command: '!undmgban', syntax: '!undmgban (name)', description: 'Removes a damage ban', category: 'punishment' },
  { command: '!mute', syntax: '!mute (name) (mins) (reason)', description: 'Stops the player from talking in chat', category: 'punishment' },
  { command: '!unmute', syntax: '!unmute (name)', description: "Removes a player's mute", category: 'punishment' },
  { command: '!gag', syntax: '!gag (name) (mins) (reason)', description: 'Stops the player from using voice chat', category: 'punishment' },
  { command: '!ungag', syntax: '!ungag (name)', description: 'Removes a gag from the player', category: 'punishment' },
  { command: '!jail', syntax: '!jail (name) (mins) (reason)', description: 'Places a user in jail', category: 'punishment' },
  { command: '!jailid', syntax: '!jailid (SteamID) (mins) (reason)', description: 'Places a user in jail by SteamID', category: 'punishment' },
  { command: '!unjail', syntax: '!unjail (name)', description: 'Removes a user from jail', category: 'punishment' },
  { command: '!jailtime', syntax: '!jailtime (name)', description: "Check the player's jail time", category: 'punishment' },
  { command: '!cpban', syntax: '!cpban (name) (time)', description: 'Blacklist from all government jobs', category: 'punishment' },
  { command: '!jblacklist', syntax: '!jblacklist', description: 'Opens the JBlacklist menu', category: 'punishment' },
  { command: '!freeze', syntax: '!freeze (name)', description: 'Stops a user from being able to use any inputs', category: 'teleport' },
  { command: '!goto', syntax: '!goto (name)', description: 'Teleports you to the user', category: 'teleport' },
  { command: '!bring', syntax: '!bring (name)', description: 'Teleports a user to you', category: 'teleport' },
  { command: '!return', syntax: '!return (name)', description: 'Returns a teleported user to their original position', category: 'teleport' },
  { command: '!spectate', syntax: '!spectate (user)', description: "Watch from a player's point of view (use out of 3rd person)", category: 'teleport' },
  { command: '!forcename', syntax: '!forcename (name) (new name)', description: "Force changes a user's name", category: 'utility' },
  { command: '!sellall', syntax: '!sellall (name)', description: "Sells all of a user's doors", category: 'utility' },
  { command: '!blogs', syntax: '!blogs', description: 'Opens the log menu', category: 'utility' },
  { command: '!menu', syntax: '!menu', description: 'Shows all useable commands', category: 'utility' },
];

