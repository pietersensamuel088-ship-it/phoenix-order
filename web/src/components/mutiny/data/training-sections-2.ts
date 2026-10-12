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
        example: 'While !blogs is open on your screen right now, press your push-to-talk key (X), click "Always", and then click "Yes" — that way players can still hear you talk while you’re reading logs in a sit.',
        badge: 'Must Do',
        badgeColor: 'teal',
      },
      {
        id: 'blog-deep',
        title: 'Show Deep Storage & Advanced Search',
        detail: 'Explain how to look back at older logs and filter across multiple events.',
        example: 'If an incident happened 20+ minutes ago and isn’t on the first page, click Deep Storage or Advanced Search so you can pull up older logs from earlier in the session.',
      },
      {
        id: 'blog-combat',
        title: 'Cover Player Combats (Most Important)',
        detail: 'Show how to read damage logs, first-shot indicators, HP before/after, and kill logs.',
        example: 'Click on a fight in Player Combats: it shows who fired the very first shot, what weapon they used, and both players’ HP before and after — so you immediately know whether it was RDM or self-defense.',
        badge: 'Most Important',
        badgeColor: 'red',
      },
      {
        id: 'blog-searchid',
        title: 'Show how to Search using SteamID',
        detail: 'Demonstrate filtering logs cleanly by pasting a player’s SteamID.',
        example: 'Always paste the player’s SteamID into the search box instead of typing their name — names can have special fonts or duplicates, but SteamID filters only that exact person.',
      },
      {
        id: 'blog-scene',
        title: 'Show Renderings, Positions & Weapons/SWEPs being held',
        detail: 'Explain how to inspect where players were standing and what weapon/SWEP they had out.',
        example: 'Use the scene rendering / position view to check if a player was inside a base, in spawn tunnels, or holding a raid tool/weapon when they were killed.',
      },
      {
        id: 'blog-avatars',
        title: 'Show Player Avatars + how to grab their IDs',
        example: 'You can click directly on a player’s avatar or name in the log entry to copy their SteamID or SteamID64.',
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
            example: 'If someone says "I adverted Raid!", check the Adverts tab timestamp (e.g. 14:02:10) and compare it to the first lockpick/shot in Player Combats (e.g. 14:02:05) to see if they adverted late.',
          },
          {
            id: 'blog-disconnects',
            title: 'Disconnections (Disconnected by user vs. Timed out)',
            detail: 'Vital for LTAP checks: intentional disconnect vs. genuine crash/timeout.',
            example: 'If a log says "(Disconnected by user)" right after they broke a rule, they intentionally left (LTAP). If it says "(Timed out)", their internet or game crashed, so don’t punish them for LTAP.',
          },
          {
            id: 'blog-jobs',
            title: 'Job Changes & RP / Steam Name Changes',
            example: 'Check Job Changes if someone is accused of switching to CP just to arrest someone or changing their RP name to dodge a sit.',
          },
          {
            id: 'blog-cuffs',
            title: 'Handcuffs & other relevant logs',
            example: 'Use Handcuffs / Arrest logs to verify RDA or kidnapping complaints.',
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
        example: 'If a player’s name has a space like "John Doe", typing !bring John Doe won’t work — wrap their name in quotation marks like !bring "John Doe".',
      },
      {
        id: 'cmd-symbols',
        title: 'Explain Chat Targeting Symbols: @, *, and ^',
        detail: '^ = Yourself | @ = Player you are looking at | * = All players (NEVER use * on destructive commands!).',
        example: '"^" targets yourself (e.g. !goto ^), "@" targets the person right in your crosshair (e.g. !bring @), and "*" targets every player on the server — NEVER type "*" in a !jail, !freeze, or !bring command!',
        badge: '@  *  ^',
        badgeColor: 'orange',
      },
      {
        id: 'cmd-ids',
        title: 'Show targeting by SteamID (and why IDs are preferable)',
        detail: 'Using SteamIDs prevents accidentally punishing the wrong player with a similar name.',
        example: 'Whenever two players have similar names or weird symbols, target them with their SteamID (or !jailid STEAM_0:...) so you never punish the wrong person.',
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
        example: 'You’ll mostly use !goto, !bring, !return, !freeze, !jail / !jailid, !dmgban, !mute, !gag, and !spectate.',
      },
      {
        id: 'cmd-mutetest',
        title: 'Live Practice: Make the trainee mute and unmute themselves',
        detail: 'Have them run !mute ^ 1 Test and !unmute ^ (or via their name) to verify they understand.',
        example: 'Try typing "!mute ^ 1 Test" in chat right now, and then unmute yourself with "!unmute ^".',
        badge: 'Hands-On Test',
        badgeColor: 'teal',
      },
      {
        id: 'cmd-rightclick',
        title: 'Show right-clicking players to copy Name, SteamID & SteamID64',
        example: 'In scoreboard/menu, right-click any player row to immediately copy their Name, SteamID, or SteamID64 to your clipboard.',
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
        example: 'Click the gear icon in !warns and turn on both Table-View and Dark-Mode — it makes seeing active vs. expired warns much easier.',
        badge: 'Settings Setup',
        badgeColor: 'blue',
      },
      {
        id: 'warn-online-offline',
        title: 'Show how to view Online & Offline players’ warnings',
        example: 'For online players, select them in the list. If they already disconnected, click the Offline search tab and paste their SteamID to check their prior warns.',
      },
      {
        id: 'warn-howto',
        title: 'Demonstrate: Standard Warn, LTAP Warn & Multiple Warns at Once',
        example: 'When a player breaks two rules in one sit (like RDM x2 + NLR + LTAP), combine them into a single warn with both offence numbers in parentheses like (4,3) Offence and use the highest punishment.',
      },
      {
        id: 'warn-close',
        title: 'Show how to properly close the menu (DO NOT press the wiping X!)',
        example: 'Always close !warns using the top-right window close button — NEVER click the wiping X icon on a player’s row, because that wipes their warning history!',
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
            example: 'Scenario 1: Warn me as if I just committed RDM x3 and have no active RDM warns on my record.',
            copyText: 'RDM x3 | (3rd) Offence | 1h Dmgban/Weapon Blacklist',
            copyLabel: 'Copy Answer 1',
          },
          {
            id: 'warn-test-2',
            title: 'Test 2: "Has an active NLR 2nd, does one new NLR + LTAPs"',
            detail: 'Expected: NLR + LTAP | (4th) Offence | 3h Jail',
            example: 'Scenario 2: Warn me as if I already have an active NLR 2nd warn, and I just broke NLR again and LTAP’d.',
            copyText: 'NLR + LTAP | (4th) Offence | 3h Jail',
            copyLabel: 'Copy Answer 2',
          },
          {
            id: 'warn-test-3',
            title: 'Test 3: "Has active NLR 1st and RDM 1st, does two new RDM kills + one new NLR + LTAP"',
            detail: 'Expected: RDM x2 + NLR + LTAP | (4,3) Offence | 2h Jail',
            example: 'Scenario 3: Warn me as if I have an active NLR 1st and RDM 1st, and I just did two new RDM kills + one new NLR + LTAP.',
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
        example: 'Open !jblacklist and give me a quick test blacklist while I’m online so you can see how the duration and reason fields work.',
      },
      {
        id: 'jbl-byid',
        title: 'Have the trainee blacklist you by SteamID',
        example: 'Now try issuing a blacklist using my SteamID directly — that’s how you’ll blacklist players who disconnected.',
      },
      {
        id: 'jbl-remove',
        title: 'Have the trainee remove all test blacklists from you',
        example: 'Now go to my active blacklists and remove the test blacklists so my account is clean.',
        badge: 'Clean Up',
        badgeColor: 'teal',
      },
    ],
    smodTips: [
      'Explain when weapon blacklists vs. job blacklists (like CP bans) are used in the punishment table.',
    ],
  },
];
