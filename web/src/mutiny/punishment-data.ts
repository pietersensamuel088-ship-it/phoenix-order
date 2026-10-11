export interface EscalationStep {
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

export const OFFENCE_CATEGORIES: { id: PunishmentRule['category'] | 'all'; label: string }[] = [
  { id: 'all', label: 'All Offences' },
  { id: 'combat', label: 'Combat & RDM' },
  { id: 'rp', label: 'Roleplay & Arrests' },
  { id: 'conduct', label: 'Conduct & Chat/Mic' },
  { id: 'props_exploits', label: 'Props & Exploits' },
];

export const PUNISHMENT_RULES: PunishmentRule[] = [
  {
    id: 'rdm',
    name: 'RDM',
    shortName: 'RDM',
    subtitle: 'Random Death Match',
    category: 'combat',
    points: 1,
    expires: '48 Hours',
    stackable: true,
    massEquivalentId: 'mrdm',
    massEquivalentNote: '5+ Consecutive RDMs escalates to MRDM',
    steps: [
      { level: 1, label: '1st', punishment: 'Warn Player' },
      { level: 2, label: '2nd', punishment: '30m Dmgban/Weapon Blacklist' },
      { level: 3, label: '3rd', punishment: '1h Dmgban/Weapon Blacklist' },
      { level: 4, label: '4th', punishment: '2h Dmgban/Weapon Blacklist' },
      { level: 5, label: '5th', punishment: '4h Dmgban/Weapon Blacklist' },
      { level: 6, label: '6th', punishment: '12h Jail' },
      { level: 7, label: '7th', punishment: '1d Jail (24h)' },
      { level: 8, label: '8th', punishment: '2d Jail (48h)' },
      { level: 9, label: '9th', punishment: '3d Jail (72h)' },
      { level: 10, label: '10th', punishment: '7d (168h) Jail' },
    ],
  },
  {
    id: 'ardm',
    name: 'ARDM',
    shortName: 'ARDM',
    subtitle: 'Attempted Random Death Match',
    category: 'combat',
    points: 1,
    expires: '48 Hours',
    stackable: true,
    massEquivalentId: 'amrdm',
    massEquivalentNote: 'Damage to 5+ people escalates to AMRDM',
    steps: [
      { level: 1, label: '1st', punishment: 'Warn Player' },
      { level: 2, label: '2nd', punishment: '30m Dmgban/Weapon Blacklist' },
      { level: 3, label: '3rd', punishment: '1h Dmgban/Weapon Blacklist' },
      { level: 4, label: '4th', punishment: '2h Dmgban/Weapon Blacklist' },
      { level: 5, label: '5th', punishment: '4h Dmgban/Weapon Blacklist' },
      { level: 6, label: '6th', punishment: '12h Jail' },
      { level: 7, label: '7th', punishment: '1d Jail (24h)' },
      { level: 8, label: '8th', punishment: '2d Jail (48h)' },
      { level: 9, label: '9th', punishment: '3d Jail (72h)' },
      { level: 10, label: '10th', punishment: '7d (168h) Jail' },
    ],
  },
  {
    id: 'nlr',
    name: 'NLR',
    shortName: 'NLR',
    subtitle: 'New Life Rule',
    category: 'rp',
    points: 1,
    expires: '48 Hours',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Warn Player' },
      { level: 2, label: '2nd', punishment: '30m Jail' },
      { level: 3, label: '3rd', punishment: '2h Jail' },
      { level: 4, label: '4th', punishment: '3h Jail' },
      { level: 5, label: '5th', punishment: '6h Jail' },
      { level: 6, label: '6th', punishment: 'Jail 12h' },
      { level: 7, label: '7th', punishment: 'Jail 16h' },
      { level: 8, label: '8th', punishment: '1d (24h) Jail' },
      { level: 9, label: '9th', punishment: '3d Jail (72h)' },
      { level: 10, label: '10th', punishment: '7d (168h) Jail' },
    ],
  },
  {
    id: 'nlr_raid',
    name: 'NLR (Raid)',
    shortName: 'NLR (Raid)',
    subtitle: 'New Life Rule During Raid',
    category: 'rp',
    points: 2,
    expires: '1 Week',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '1h Jail' },
      { level: 2, label: '2nd', punishment: '3h Jail' },
      { level: 3, label: '3rd', punishment: '5h Jail' },
      { level: 4, label: '4th', punishment: '8h Jail' },
      { level: 5, label: '5th', punishment: '12h Jail CPBan' },
      { level: 6, label: '6th', punishment: '1d (24h) Jail CPBan' },
      { level: 7, label: '7th', punishment: '2d (48h) Jail CPBan' },
      { level: 8, label: '8th', punishment: '3d (72h) Jail CPBan' },
      { level: 9, label: '9th', punishment: '7d (168h) Jail CPBan' },
      { level: 10, label: '10th', punishment: '2w (336h) Jail CPBan' },
    ],
  },
  {
    id: 'rda',
    name: 'RDA',
    shortName: 'RDA',
    subtitle: 'Random Arrest',
    category: 'rp',
    points: 1,
    expires: '48 Hours',
    stackable: true,
    massEquivalentId: 'mrda',
    massEquivalentNote: '5+ Consecutive RDAs escalates to MRDA',
    steps: [
      { level: 1, label: '1st', punishment: 'Warn Player' },
      { level: 2, label: '2nd', punishment: 'CPBan 1h' },
      { level: 3, label: '3rd', punishment: 'CPBan 2h & Jail 1h' },
      { level: 4, label: '4th', punishment: 'CPBan 1d (24h) & Jail 2h' },
      { level: 5, label: '5th', punishment: 'CPBan 3d (72h) & Jail 4h' },
      { level: 6, label: '6th', punishment: '1w & Jail 12h' },
      { level: 7, label: '7th', punishment: '1w & Jail 1d (24h)' },
      { level: 8, label: '8th', punishment: '1w & Jail 2d (48h)' },
      { level: 9, label: '9th', punishment: '1w & Jail 3d (72h)' },
      { level: 10, label: '10th', punishment: '1w & Jail 4d (96h)' },
    ],
  },
  {
    id: 'mrdm',
    name: "MRDM (5+ Consecutive RDM's)",
    shortName: 'MRDM',
    subtitle: "5+ Consecutive RDM's",
    category: 'combat',
    points: 5,
    expires: '3 Weeks',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '6h Jail' },
      { level: 2, label: '2nd', punishment: '12h Jail' },
      { level: 3, label: '3rd', punishment: '1d Jail (24h)' },
      { level: 4, label: '4th', punishment: '2d Jail (48h)' },
      { level: 5, label: '5th', punishment: '4d Jail (96h)' },
      { level: 6, label: '6th', punishment: '1w Jail' },
      { level: 7, label: '7th', punishment: '1mo ban' },
      { level: 8, label: '8th', punishment: '2mo Ban' },
      { level: 9, label: '9th', punishment: '4mo Ban' },
      { level: 10, label: '10th', punishment: 'Seek SLT+ to Extend Ban', requiresSlt: true, sltNote: 'Seek SLT+ to Extend Ban' },
    ],
  },
  {
    id: 'amrdm',
    name: 'AMRDM (damage to 5+ people)',
    shortName: 'AMRDM',
    subtitle: 'Damage to 5+ people',
    category: 'combat',
    points: 3,
    expires: '2 Weeks',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '3h Jail' },
      { level: 2, label: '2nd', punishment: '6h Jail' },
      { level: 3, label: '3rd', punishment: '12h Jail' },
      { level: 4, label: '4th', punishment: '36h Jail CPBan' },
      { level: 5, label: '5th', punishment: '2d Jail (48h) CPBan' },
      { level: 6, label: '6th', punishment: '4d Jail (96h) CPBan' },
      { level: 7, label: '7th', punishment: '1w Jail CPBan' },
      { level: 8, label: '8th', punishment: '2w Ban' },
      { level: 9, label: '9th', punishment: '1m Ban' },
      { level: 10, label: '10th', punishment: '1y Ban' },
    ],
  },
  {
    id: 'mrda',
    name: "MRDA (5+ Consecutive RDA's)",
    shortName: 'MRDA',
    subtitle: "5+ Consecutive RDA's",
    category: 'rp',
    points: 5,
    expires: '3 Weeks',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'CPBan 6h' },
      { level: 2, label: '2nd', punishment: 'CPBan 2d (48h)' },
      { level: 3, label: '3rd', punishment: 'CPBan 3d (72h)' },
      { level: 4, label: '4th', punishment: 'CPBan 6d' },
      { level: 5, label: '5th', punishment: 'CPBan 1w' },
      { level: 6, label: '6th', punishment: 'CPBan 2w' },
      { level: 7, label: '7th', punishment: 'CPBan 2mo' },
      { level: 8, label: '8th', punishment: '2w Ban' },
      { level: 9, label: '9th', punishment: '1y Ban' },
      { level: 10, label: '10th', punishment: '1y Ban' },
    ],
  },
  {
    id: 'prop_block',
    name: 'Prop Block',
    shortName: 'Prop Block',
    subtitle: 'Improper Prop Blocking',
    category: 'props_exploits',
    points: 1,
    expires: '48 Hours',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Blacklist Prop/Entities 30m' },
      { level: 2, label: '2nd', punishment: 'Blacklist Prop/Entities 1h' },
      { level: 3, label: '3rd', punishment: 'Blacklist Prop/Entities 2h' },
      { level: 4, label: '4th', punishment: 'Blacklist Prop/Entities 4h' },
      { level: 5, label: '5th', punishment: 'Blacklist Prop/Entities 8h' },
      { level: 6, label: '6th', punishment: 'Jail 12h' },
      { level: 7, label: '7th', punishment: 'Jail 1d (24h)' },
      { level: 8, label: '8th', punishment: 'Jail 2d (48h)' },
      { level: 9, label: '9th', punishment: 'Jail 3d (72h)' },
      { level: 10, label: '10th', punishment: 'Jail 4d (96h)' },
    ],
  },
  {
    id: 'mic_spam',
    name: 'Mic Spam',
    shortName: 'Mic Spam',
    subtitle: 'Voice Chat Spamming',
    category: 'conduct',
    points: 1,
    expires: '48 Hours',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Gag 30m' },
      { level: 2, label: '2nd', punishment: 'Gag 1h' },
      { level: 3, label: '3rd', punishment: 'Gag 2h & 1h Jail' },
      { level: 4, label: '4th', punishment: 'Gag 4h & 2h Jail' },
      { level: 5, label: '5th', punishment: 'Gag 6h & 6h Jail' },
      { level: 6, label: '6th', punishment: 'Gag 8h & 8h Jail' },
      { level: 7, label: '7th', punishment: 'Gag 10h & 10h Jail' },
      { level: 8, label: '8th', punishment: 'Gag 12h & 12h Jail' },
      { level: 9, label: '9th', punishment: 'Gag 1d (24h) & Jail 1d (24h)' },
      { level: 10, label: '10th', punishment: 'Gag 2d (48h) & Jail 2d (48h)' },
    ],
  },
  {
    id: 'failrp',
    name: 'FailRP',
    shortName: 'FailRP',
    subtitle: 'Failure to Roleplay',
    category: 'rp',
    points: 1,
    expires: '48 Hours',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Warn Player' },
      { level: 2, label: '2nd', punishment: '30m Jail' },
      { level: 3, label: '3rd', punishment: '1h Jail' },
      { level: 4, label: '4th', punishment: '2h Jail' },
      { level: 5, label: '5th', punishment: '3h Jail' },
      { level: 6, label: '6th', punishment: '4h Jail' },
      { level: 7, label: '7th', punishment: '5h Jail' },
      { level: 8, label: '8th', punishment: '6h Jail' },
      { level: 9, label: '9th', punishment: '8h Jail' },
      { level: 10, label: '10th', punishment: '12h Jail' },
    ],
  },
  {
    id: 'chat_spam',
    name: 'Chat Spam',
    shortName: 'Chat Spam',
    subtitle: 'Text Chat Spamming',
    category: 'conduct',
    points: 1,
    expires: '48 Hours',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '30m Mute' },
      { level: 2, label: '2nd', punishment: '1h Mute' },
      { level: 3, label: '3rd', punishment: '2h Mute' },
      { level: 4, label: '4th', punishment: '4h Mute' },
      { level: 5, label: '5th', punishment: '6h Mute' },
      { level: 6, label: '6th', punishment: '12h Mute & Jail' },
      { level: 7, label: '7th', punishment: '1d (24h) Mute & Jail' },
      { level: 8, label: '8th', punishment: '2d (48h) Mute & Jail' },
      { level: 9, label: '9th', punishment: '3d (72h) Mute & Jail' },
      { level: 10, label: '10th', punishment: '4d (96h) Mute & Jail' },
    ],
  },
  {
    id: 'rule_1_1_rh',
    name: '1.1R / 1.1H',
    shortName: '1.1R / 1.1H',
    subtitle: 'Racism / Homophobia / Slurs',
    category: 'conduct',
    points: 3,
    expires: '3 Weeks',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Mute/Gag 4h' },
      { level: 2, label: '2nd', punishment: 'MuteGag 6h' },
      { level: 3, label: '3rd', punishment: 'Mute/Gag & Jail 12h' },
      { level: 4, label: '4th', punishment: 'Mute/Gag & Jail 1d (24h)' },
      { level: 5, label: '5th', punishment: 'Mute/Gag & Jail 2d (48h)' },
      { level: 6, label: '6th', punishment: 'Ban 1w' },
      { level: 7, label: '7th', punishment: 'Ban 2w' },
      { level: 8, label: '8th', punishment: 'Ban 1mo' },
      { level: 9, label: '9th', punishment: '(Escalate to 10th Offence)', escalateTo: 10, requiresSlt: true, sltNote: 'Escalates directly to 10th Offence: Seek SLT+ to Extend Ban' },
      { level: 10, label: '10th', punishment: 'Seek SLT+ to Extend Ban', requiresSlt: true, sltNote: 'Seek SLT+ to Extend Ban' },
    ],
  },
  {
    id: 'rule_1_1_toxicity',
    name: '1.1 (Excessive Toxicity)',
    shortName: '1.1 (Excessive Toxicity)',
    subtitle: 'Excessive Toxicity / Harassment',
    category: 'conduct',
    points: 2,
    expires: '2 Week',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: 'Mute/Gag 30m' },
      { level: 2, label: '2nd', punishment: 'Mute/Gag 1h' },
      { level: 3, label: '3rd', punishment: 'Jail 2h & Mute/Gag 2h' },
      { level: 4, label: '4th', punishment: 'Jail 4h & Mute/Gag 4h' },
      { level: 5, label: '5th', punishment: 'Jail 6h & Mute/Gag 6h' },
      { level: 6, label: '6th', punishment: 'Jail 12h & Mute/Gag 1d (24h)' },
      { level: 7, label: '7th', punishment: 'Jail 1d (24h) & Mute/Gag for 2d (48h)' },
      { level: 8, label: '8th', punishment: 'Jail 2d (48h) & Mute/Gag for 5d' },
      { level: 9, label: '9th', punishment: 'Jail 4d (96h) & Mute/Gag for 4d' },
      { level: 10, label: '10th', punishment: 'Seek SLT+ to Extend Ban', requiresSlt: true, sltNote: 'Seek SLT+ to Extend Ban' },
    ],
  },
  {
    id: 'prop_block_spawn',
    name: 'Prop Block of Spawn',
    shortName: 'Prop Block of Spawn',
    subtitle: 'Blocking Spawn Area with Props',
    category: 'props_exploits',
    points: 5,
    expires: 'No Expiry',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '3d Ban (72h)' },
      { level: 2, label: '2nd', punishment: '1w Ban' },
      { level: 3, label: '3rd', punishment: '2w Ban' },
      { level: 4, label: '4th', punishment: '1mo Ban' },
      { level: 5, label: '5th', punishment: '2mo Ban' },
      { level: 6, label: '6th', punishment: '4mo Ban' },
      { level: 7, label: '7th', punishment: 'N/A (Escalate to 9th Offense)', escalateTo: 9 },
      { level: 8, label: '8th', punishment: 'N/A (Escalate to 9th Offense)', escalateTo: 9 },
      { level: 9, label: '9th', punishment: '6mo Ban' },
      { level: 10, label: '10th', punishment: 'Seek SLT+ to Extend Ban', requiresSlt: true, sltNote: 'Seek SLT+ to Extend Ban' },
    ],
  },
  {
    id: 'prop_exploiting',
    name: 'Prop Exploiting',
    shortName: 'Prop Exploiting',
    subtitle: 'Exploiting with Props',
    category: 'props_exploits',
    points: 5,
    expires: '1 Month',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '1w Ban' },
      { level: 2, label: '2nd', punishment: '2w Ban' },
      { level: 3, label: '3rd', punishment: '1mo Ban' },
      { level: 4, label: '4th', punishment: '1mo Ban' },
      { level: 5, label: '5th', punishment: '2mo Ban' },
      { level: 6, label: '6th', punishment: '2mo Ban' },
      { level: 7, label: '7th', punishment: '4mo Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
      { level: 8, label: '8th', punishment: '4mo Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
      { level: 9, label: '9th', punishment: '6mo Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
      { level: 10, label: '10th', punishment: '1y Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
    ],
  },
  {
    id: 'spawn_exploiting',
    name: 'Spawn Exploiting',
    shortName: 'Spawn Exploiting',
    subtitle: 'Exploiting Spawn Mechanics/Boundaries',
    category: 'props_exploits',
    points: 5,
    expires: '1 Month',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '1w Ban' },
      { level: 2, label: '2nd', punishment: '2w Ban' },
      { level: 3, label: '3rd', punishment: '1mo Ban' },
      { level: 4, label: '4th', punishment: '2mo Ban (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Note: Escalates to 8th Offense on subsequent or per table instruction' },
      { level: 5, label: '5th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: 4mo Ban (Consult SLT+)' },
      { level: 6, label: '6th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: 4mo Ban (Consult SLT+)' },
      { level: 7, label: '7th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: 4mo Ban (Consult SLT+)' },
      { level: 8, label: '8th', punishment: '4mo Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
      { level: 9, label: '9th', punishment: '6mo Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
      { level: 10, label: '10th', punishment: '1y Ban (Consult SLT+)', requiresSlt: true, sltNote: 'Consult SLT+' },
    ],
  },
  {
    id: 'exploiting_eco',
    name: 'Exploiting (Eco)',
    shortName: 'Exploiting (Eco)',
    subtitle: 'Economy Exploiting',
    category: 'props_exploits',
    points: 5,
    expires: '2 Months',
    stackable: false,
    steps: [
      { level: 1, label: '1st', punishment: '1d Jail' },
      { level: 2, label: '2nd', punishment: 'Money wipe & 1w Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
      { level: 3, label: '3rd', punishment: 'Money wipe & 1mo Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
      { level: 4, label: '4th', punishment: 'Money wipe & 1mo Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
      { level: 5, label: '5th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: Money wipe & 2mo Jail (Consult SLT To Wipe Money)' },
      { level: 6, label: '6th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: Money wipe & 2mo Jail (Consult SLT To Wipe Money)' },
      { level: 7, label: '7th', punishment: 'N/A (Escalate to 8th Offense)', escalateTo: 8, requiresSlt: true, sltNote: 'Escalates to 8th Offense: Money wipe & 2mo Jail (Consult SLT To Wipe Money)' },
      { level: 8, label: '8th', punishment: 'Money wipe & 2mo Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
      { level: 9, label: '9th', punishment: 'Money wipe & 4mo Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
      { level: 10, label: '10th', punishment: 'Money wipe & 1y Jail (Consult SLT To Wipe Money)', requiresSlt: true, sltNote: 'Consult SLT To Wipe Money' },
    ],
  },
];

/**
 * Helper to extract the duration from an escalated punishment string and convert it to a Jail for LTAP.
 */
export function computeLtapJailConversion(punishmentText: string): string {
  const trimmed = punishmentText.trim();
  if (/seek slt|consult slt/i.test(trimmed) && !/\d+[mhdwy]/i.test(trimmed)) {
    return `${trimmed} (LTAP Escalated)`;
  }

  const durationRegex = /\b(\d+\s*(?:mo|m|h|d|w|y)(?:\s*\(\d+h\))?)/gi;
  const matches = trimmed.match(durationRegex);

  if (!matches || !matches[0]) {
    return `${trimmed} → Convert to Jail`;
  }

  const primaryDuration = matches[0];
  const hasMoneyWipe = /money wipe/i.test(trimmed);
  const hasSlt = /consult slt[^)]*/i.test(trimmed);
  const sltMatch = trimmed.match(/\((Consult SLT[^)]*)\)/i);

  let result = `${primaryDuration} Jail`;
  if (hasMoneyWipe) {
    result = `Money wipe & ${result}`;
  }
  if (hasSlt && sltMatch) {
    result = `${result} (${sltMatch[1]})`;
  }
  return result;
}

/**
 * Extract quick time expression (1m, 1h, 1d, 1w, 1mo, 1y) from a punishment string or segment.
 */
function extractQuickDuration(text: string, fallback = '30m'): string {
  // Note: In AMRDM 9th offence "1m Ban" stands for 1 month ("1mo"), whereas in 30m it's minutes
  if (/\b1m\s+ban\b/i.test(text)) {
    return '1mo';
  }
  const m = text.match(/\b(\d+)\s*(mo|m|h|d|w|y)\b/i);
  if (!m) return fallback;
  return `${m[1]}${m[2].toLowerCase()}`;
}

/**
 * Generates all relevant Trial Moderator in-game commands (!dmgban, !jail, !jailid, !mute, !gag, !cpban, !jblacklist, and Ban Format)
 * based on the calculated punishment string.
 */
export function generatePunishmentActionCommands(params: {
  ruleId: string;
  ruleLabel: string; // e.g. "RDM", "RDM x2", "MRDM + LTAP"
  offenceLabel: string; // e.g. "2nd"
  punishmentText: string; // e.g. "30m Dmgban/Weapon Blacklist", "CPBan 2h & Jail 1h"
  playerName: string;
  steamId: string;
  isLtap: boolean;
}): GeneratedActionCommand[] {
  const { ruleId, ruleLabel, offenceLabel, punishmentText, playerName, steamId, isLtap } = params;
  const actions: GeneratedActionCommand[] = [];
  const p = punishmentText;
  const shortReason = `${ruleLabel} [${offenceLabel}]`;

  // If LTAP is active, the entire punishment converted to a Jail
  if (isLtap) {
    const dur = extractQuickDuration(p, '1h');
    actions.push({
      id: 'jail',
      label: `Jail Player (LTAP Converted — ${dur})`,
      badgeColor: 'red',
      command: `!jail ${playerName} ${dur} ${shortReason}`,
      altLabel: 'Jail by SteamID (!jailid)',
      altCommand: `!jailid ${steamId} ${dur} ${shortReason}`,
    });
    return actions;
  }

  // Split by '&' so compound punishments like "CPBan 2h & Jail 1h" or "Gag 2h & 1h Jail" extract accurate durations per part
  const clauses = p.split('&').map(s => s.trim());

  // Special case for RDA 6th-10th: "1w & Jail 12h" -> the first part "1w" is a 1w CPBan
  if (ruleId === 'rda' && /^1w\s*$/i.test(clauses[0])) {
    actions.push({
      id: 'cpban',
      label: 'CPBan (Government Blacklist — 1w)',
      badgeColor: 'blue',
      command: `!cpban ${playerName} 1w`,
    });
  }

  for (const clause of clauses) {
    const dur = extractQuickDuration(clause, extractQuickDuration(p, '30m'));

    // 1. Dmgban / Weapon Blacklist
    if (/dmgban/i.test(clause)) {
      actions.push({
        id: 'dmgban',
        label: `Damage Ban (${dur})`,
        badgeColor: 'orange',
        command: `!dmgban ${playerName} ${dur}`,
        altLabel: 'Weapon Blacklist Menu',
        altCommand: `!jblacklist`,
      });
    } else if (/blacklist prop/i.test(clause)) {
      // Prop / Entities Blacklist
      actions.push({
        id: 'jblacklist',
        label: `Prop / Entities Blacklist (${dur})`,
        badgeColor: 'orange',
        command: `!jblacklist`,
        note: `Blacklist player from Props/Entities for ${dur}`,
      });
    }

    // 2. CPBan (Note: could be "CPBan 1h" or "12h Jail CPBan")
    if (/\bcpban\b/i.test(clause)) {
      actions.push({
        id: 'cpban',
        label: `CPBan (${dur})`,
        badgeColor: 'blue',
        command: `!cpban ${playerName} ${dur}`,
      });
    }

    // 3. Mute / Gag
    if (/mute\s*\/?\s*gag/i.test(clause)) {
      actions.push({
        id: 'mute',
        label: `Chat Mute (${dur})`,
        badgeColor: 'grape',
        command: `!mute ${playerName} ${dur} ${shortReason}`,
      });
      actions.push({
        id: 'gag',
        label: `Voice Gag (${dur})`,
        badgeColor: 'grape',
        command: `!gag ${playerName} ${dur} ${shortReason}`,
      });
    } else {
      if (/\bmute\b/i.test(clause)) {
        actions.push({
          id: 'mute',
          label: `Chat Mute (${dur})`,
          badgeColor: 'grape',
          command: `!mute ${playerName} ${dur} ${shortReason}`,
        });
      }
      if (/\bgag\b/i.test(clause)) {
        actions.push({
          id: 'gag',
          label: `Voice Gag (${dur})`,
          badgeColor: 'grape',
          command: `!gag ${playerName} ${dur} ${shortReason}`,
        });
      }
    }

    // 4. Jail
    if (/\bjail\b/i.test(clause)) {
      actions.push({
        id: 'jail',
        label: `Jail Player (${dur})`,
        badgeColor: 'yellow',
        command: `!jail ${playerName} ${dur} ${shortReason}`,
        altLabel: 'Jail by SteamID (!jailid)',
        altCommand: `!jailid ${steamId} ${dur} ${shortReason}`,
      });
    }

    // 5. Server Ban (excluding Dmgban and CPBan)
    const strippedForBanCheck = clause.replace(/dmgban|cpban/gi, '');
    if (/\bban\b/i.test(strippedForBanCheck)) {
      const banReasonLine = `${ruleLabel} | ${offenceLabel} Offence | Appeal @ discord.gg/mutiny`;
      actions.push({
        id: 'ban_reason',
        label: `Official Ban Reason Format (${dur})`,
        badgeColor: 'red',
        command: banReasonLine,
        note: `Duration: ${dur} — Format: Reason | Number of Offence | Appeal @ discord.gg/mutiny`,
      });
    }
  }

  return actions;
}
