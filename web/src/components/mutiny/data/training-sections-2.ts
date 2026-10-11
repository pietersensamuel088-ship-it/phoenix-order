import type { TrainingSection } from './training-meta';

export const TRAINING_SECTIONS_2: TrainingSection[] = [
  {
    id: 'training-blogs',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '2 / 7',
    title: '!bLogs Mastery',
    subtitle: 'Have the trainee screenshare and drive the !bLogs menu themselves while you guide them.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '10 mins',
    alertBanner: {
      color: 'orange',
      title: 'Trainee Screenshare Required — Don’t Over-Explain Every Tab',
      message: 'The trainee MUST be the one clicking and testing. Cover the essential tabs below and do NOT drain them by reading every single bLogs category.',
    },
    copySnippets: [
      {
        label: 'Console Bind for !bLogs',
        value: 'bind <chosen key> "say !blogs"',
        note: 'Have the trainee paste this in their F10 game console with their preferred key.',
      },
    ],
    checklist: [
      {
        id: 'blog-bind',
        title: 'Show how to open & bind bLogs in console',
        detail: 'bind <chosen key> "say !blogs"',
        copyText: 'bind p "say !blogs"',
        copyLabel: 'Copy Sample Bind',
      },
      {
        id: 'blog-voice',
        title: 'Make trainee press "X" -> "Always" -> "Yes" while bLogs is open',
        detail: 'This lets them use push-to-talk voice chat while having the logs window open — makes sits 10x easier!',
        badge: 'Must Do',
        badgeColor: 'teal',
      },
      {
        id: 'blog-deep',
        title: 'Show Deep Storage & Advanced Search',
        detail: 'Explain how to look back at older logs and filter across multiple events.',
      },
      {
        id: 'blog-combat',
        title: 'Cover Player Combats (Most Important)',
        detail: 'Show how to read damage logs, first-shot indicators, HP before/after, and kill logs.',
        badge: 'Most Important',
        badgeColor: 'red',
      },
      {
        id: 'blog-searchid',
        title: 'Show how to Search using SteamID',
        detail: 'Demonstrate filtering logs cleanly by pasting a player’s SteamID.',
      },
      {
        id: 'blog-scene',
        title: 'Show Renderings, Positions & Weapons/SWEPs being held',
        detail: 'Explain how to inspect where players were standing and what weapon/SWEP they had out.',
      },
      {
        id: 'blog-avatars',
        title: 'Show Player Avatars + how to grab their IDs',
      },
    ],
    subGroups: [
      {
        title: 'Other Essential Logs to Cover Quickly',
        badge: 'Quick Tour',
        color: 'blue',
        items: [
          {
            id: 'blog-adverts',
            title: 'Adverts (Compare advert timestamp vs. action timestamp)',
            detail: 'Crucial for checking if a player adverted Raid/Mug/Carjack before shooting or lockpicking.',
          },
          {
            id: 'blog-disconnects',
            title: 'Disconnections (Disconnected by user vs. Timed out)',
            detail: 'Vital for LTAP checks: intentional disconnect vs. genuine crash/timeout.',
          },
          {
            id: 'blog-jobs',
            title: 'Job Changes & RP / Steam Name Changes',
          },
          {
            id: 'blog-cuffs',
            title: 'Handcuffs & other relevant logs',
          },
        ],
      },
    ],
    smodTips: [
      'Having the trainee press X -> Always -> Yes right away prevents the #1 new-staff frustration of going silent every time they open logs in a sit.',
      'Point out the exact difference between "Disconnected by user" (intentional) and "Timed out" so they never falsely LTAP someone whose internet dropped.',
    ],
  },
  {
    id: 'training-commands',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '3 / 7',
    title: 'Commands & Chat Targeting',
    subtitle: 'Teach chat targeting symbols (@, *, ^), quotation marks, IDs, and the !menu interface.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '6–8 mins',
    copySnippets: [
      {
        label: 'Console Bind for !menu',
        value: 'bind <chosen key> "say !menu"',
        note: 'Opens the admin command menu.',
      },
    ],
    checklist: [
      {
        id: 'cmd-quotes',
        title: 'Explain Multi-Targeting & using "" for names with spaces',
        detail: 'Example: !bring "John Doe" — quotes prevent the command from breaking on spaces.',
      },
      {
        id: 'cmd-symbols',
        title: 'Explain Chat Targeting Symbols: @, *, and ^',
        detail: '^ = Yourself | @ = Player you are looking at | * = All players (NEVER use * on destructive commands!).',
        badge: '@  *  ^',
        badgeColor: 'orange',
      },
      {
        id: 'cmd-ids',
        title: 'Show targeting by SteamID (and why IDs are preferable)',
        detail: 'Using SteamIDs prevents accidentally punishing the wrong player with a similar name.',
      },
      {
        id: 'cmd-bindmenu',
        title: 'Show how to open & bind !menu',
        detail: 'bind <chosen key> "say !menu"',
        copyText: 'bind m "say !menu"',
        copyLabel: 'Copy Sample Bind',
      },
      {
        id: 'cmd-overview',
        title: 'Briefly explain the T-Mod commands available in !menu',
      },
      {
        id: 'cmd-mutetest',
        title: 'Live Practice: Make the trainee mute and unmute themselves',
        detail: 'Have them run !mute ^ 1 Test and !unmute ^ (or via their name) to verify they understand.',
        badge: 'Hands-On Test',
        badgeColor: 'teal',
      },
      {
        id: 'cmd-rightclick',
        title: 'Show right-clicking players to copy Name, SteamID & SteamID64',
      },
    ],
    smodTips: [
      'Have them test `^` when muting/unmuting themselves so the symbol sticks in muscle memory immediately.',
      'Warn them clearly about `*` (all players) so they never accidentally jail or freeze the entire server.',
    ],
  },
  {
    id: 'training-warns',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '4 / 7',
    title: 'Warns & 3 Live Practice Scenarios',
    subtitle: 'Configure !warns settings, teach warning workflows, and run the 3 mandatory practice warns on yourself.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '12–15 mins',
    alertBanner: {
      color: 'red',
      title: 'CRITICAL: Never Press the Wiping "X" Button!',
      message: 'At the end of this section, show the trainee how to properly close the !warns menu and explicitly warn them NEVER to press the wiping X button.',
    },
    copySnippets: [
      {
        label: 'Console Bind for !warns',
        value: 'bind <chosen key> "say !warns"',
      },
      {
        label: 'Practice Scenario 1 — Expected Answer',
        value: 'RDM x3 | (3rd) Offence | 1h Dmgban/Weapon Blacklist',
        note: 'Prompt: RDM x3, no active RDM history.',
      },
      {
        label: 'Practice Scenario 2 — Expected Answer',
        value: 'NLR + LTAP | (4th) Offence | 3h Jail',
        note: 'Prompt: Has an active NLR 2nd, does one new NLR + LTAPs.',
      },
      {
        label: 'Practice Scenario 3 — Expected Answer',
        value: 'RDM x2 + NLR + LTAP | (4,3) Offence | 2h Jail',
        note: 'Prompt: Has active NLR 1st and RDM 1st, does two new RDM kills + one new NLR + LTAP.',
      },
    ],
    checklist: [
      {
        id: 'warn-bind',
        title: 'Show how to open & bind the warn menu',
        detail: 'bind <chosen key> "say !warns"',
        copyText: 'bind l "say !warns"',
        copyLabel: 'Copy Sample Bind',
      },
      {
        id: 'warn-settings',
        title: 'Open Settings -> Enable Table-View and Dark-Mode',
        detail: 'Makes reading active/expired warnings much cleaner.',
        badge: 'Settings Setup',
        badgeColor: 'blue',
      },
      {
        id: 'warn-online-offline',
        title: 'Show how to view Online & Offline players’ warnings',
      },
      {
        id: 'warn-howto',
        title: 'Demonstrate: Standard Warn, LTAP Warn & Multiple Warns at Once',
      },
      {
        id: 'warn-close',
        title: 'Show how to properly close the menu (DO NOT press the wiping X!)',
        badge: 'Critical',
        badgeColor: 'red',
      },
    ],
    subGroups: [
      {
        title: '3 Mandatory Practice Warnings (Trainee Warns You)',
        badge: 'Let Trainee Solve Alone First',
        color: 'orange',
        items: [
          {
            id: 'warn-test-1',
            title: 'Test 1: "RDM x3, no active RDM history"',
            detail: 'Expected: RDM x3 | (3rd) Offence | 1h Dmgban/Weapon Blacklist',
            copyText: 'RDM x3 | (3rd) Offence | 1h Dmgban/Weapon Blacklist',
            copyLabel: 'Copy Answer 1',
          },
          {
            id: 'warn-test-2',
            title: 'Test 2: "Has an active NLR 2nd, does one new NLR + LTAPs"',
            detail: 'Expected: NLR + LTAP | (4th) Offence | 3h Jail',
            copyText: 'NLR + LTAP | (4th) Offence | 3h Jail',
            copyLabel: 'Copy Answer 2',
          },
          {
            id: 'warn-test-3',
            title: 'Test 3: "Has active NLR 1st and RDM 1st, does two new RDM kills + one new NLR + LTAP"',
            detail: 'Expected: RDM x2 + NLR + LTAP | (4,3) Offence | 2h Jail',
            copyText: 'RDM x2 + NLR + LTAP | (4,3) Offence | 2h Jail',
            copyLabel: 'Copy Answer 3',
          },
        ],
      },
    ],
    smodTips: [
      'Give the trainee the scenario verbally or in chat and let them work it out on their own — only step in if they get stuck.',
      'Remember to remove the 3 practice warnings from your own profile once they finish!',
    ],
  },
  {
    id: 'training-jblacklist',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '5 / 7',
    title: 'jBlacklist',
    subtitle: 'Teach job/weapon blacklisting by player and by SteamID, then clean up the test blacklists.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '4–5 mins',
    copySnippets: [
      {
        label: 'Console Bind for !jblacklist',
        value: 'bind <chosen key> "say !jblacklist"',
      },
    ],
    checklist: [
      {
        id: 'jbl-bind',
        title: 'Show how to open & bind the jBlacklist menu',
        detail: 'bind <chosen key> "say !jblacklist"',
        copyText: 'bind k "say !jblacklist"',
        copyLabel: 'Copy Sample Bind',
      },
      {
        id: 'jbl-trainer',
        title: 'Have the trainee blacklist you (the trainer) while online',
      },
      {
        id: 'jbl-byid',
        title: 'Have the trainee blacklist you by SteamID',
      },
      {
        id: 'jbl-remove',
        title: 'Have the trainee remove all test blacklists from you',
        badge: 'Clean Up',
        badgeColor: 'teal',
      },
    ],
    smodTips: [
      'Explain when weapon blacklists vs. job blacklists (like CP bans) are used in the punishment table.',
    ],
  },
];
