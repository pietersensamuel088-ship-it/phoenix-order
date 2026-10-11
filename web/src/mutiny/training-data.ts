export type TrainingGroupKey = 'interview' | 'training' | 'post' | 'cheatsheet';

export interface TrainingChecklistItem {
  id: string;
  title: string;
  detail?: string;
  badge?: string;
  badgeColor?: string;
  copyText?: string;
  copyLabel?: string;
}

export interface TrainingCopySnippet {
  label: string;
  value: string;
  note?: string;
}

export interface TrainingExternalLink {
  label: string;
  url: string;
  description: string;
}

export interface TrainingSection {
  id: string;
  group: TrainingGroupKey;
  groupLabel: string;
  stepNumber: string;
  title: string;
  subtitle: string;
  screenshareOwner?: 'Trainer Screenshares' | 'Trainee MUST Screenshare' | 'Voice / Thread';
  estimatedTime?: string;
  alertBanner?: {
    color: 'red' | 'orange' | 'teal' | 'blue';
    title: string;
    message: string;
  };
  externalLinks?: TrainingExternalLink[];
  copySnippets?: TrainingCopySnippet[];
  checklist: TrainingChecklistItem[];
  subGroups?: {
    title: string;
    badge?: string;
    color?: string;
    items: TrainingChecklistItem[];
  }[];
  smodTips: string[];
}

export interface InterviewQuestion {
  id: string;
  category: string;
  question: string;
  fullPoint: string;
  halfPoint?: string;
  trainerTip?: string;
}

export interface InterviewSheet {
  id: 'cheatsheet-int1' | 'cheatsheet-int2' | 'cheatsheet-int3';
  number: 1 | 2 | 3;
  title: string;
  subtitle: string;
  url: string;
  questions: InterviewQuestion[];
}

export const TRAINING_GROUPS: { key: TrainingGroupKey; label: string; countLabel: string }[] = [
  { key: 'interview', label: 'Interview', countLabel: '2 Sections' },
  { key: 'training', label: 'Training', countLabel: '7 Sections' },
  { key: 'post', label: 'Post Training', countLabel: '1 Section' },
  { key: 'cheatsheet', label: 'Interview Cheat Sheet', countLabel: '4 Sections' },
];

export const TRAINING_SECTIONS: TrainingSection[] = [
  // =========================================================================
  // INTERVIEW (2 SECTIONS)
  // =========================================================================
  {
    id: 'interview-prep',
    group: 'interview',
    groupLabel: 'Interview',
    stepNumber: '1 / 2',
    title: 'Preparation',
    subtitle: 'Set a welcoming, calm tone and open the required recruitment tools before starting.',
    screenshareOwner: 'Voice / Thread',
    estimatedTime: '2–3 mins',
    externalLinks: [
      {
        label: 'Interview Search',
        url: 'https://staff.mty.gg/recruitment/search',
        description: 'Look up the player’s STEAMID64 to see which interview # they are currently on.',
      },
      {
        label: 'New Interview Form',
        url: 'https://staff.mty.gg/recruitment/interview',
        description: 'Select the interview # they are on and fill out their applicant information.',
      },
    ],
    checklist: [
      {
        id: 'prep-mindset',
        title: 'Get into a relaxed, welcoming mindset',
        detail: 'The interviewee is almost always much more nervous than you — be kind, warm, and approachable.',
      },
      {
        id: 'prep-smalltalk',
        title: 'Start with friendly small-talk & explain the format',
        detail: 'Ask how their day is going, explain what the interview is, and let them know you will ask a few quick scenario and rule questions.',
      },
      {
        id: 'prep-search',
        title: 'Look up their SteamID64 in Interview Search',
        detail: 'Verify whether they are on Interview #1, #2, or #3 before opening the form.',
      },
      {
        id: 'prep-openform',
        title: 'Open New Interview & fill out their details',
        detail: 'Select the matching Interview # (1, 2, or 3) and populate their SteamID64 and Discord info.',
      },
    ],
    smodTips: [
      'Break the ice for 30–60 seconds before jumping into Question 1 — a calm candidate gives much more accurate answers.',
      'Remind them to answer in their own words and that they should not have the server rules open during the quiz.',
      'Keep the matching Interview Cheat Sheet open in the sub-sidebar below so you can grade 1 / 0.5 / 0 smoothly as they speak.',
    ],
  },
  {
    id: 'interview-conduct',
    group: 'interview',
    groupLabel: 'Interview',
    stepNumber: '2 / 2',
    title: 'Conducting the Interview',
    subtitle: 'Grade responses live, watch for rule-reading, and follow the exact Pass or Fail protocol.',
    screenshareOwner: 'Voice / Thread',
    estimatedTime: '10–15 mins',
    alertBanner: {
      color: 'orange',
      title: 'Integrity Rule — Never Give Answers Input on Failed Attempts',
      message: 'Do not help with questions during the quiz, watch for long pauses or reading rules word-for-word, and NEVER reveal the answers if they fail.',
    },
    externalLinks: [
      {
        label: 'Interview 1 Cheat Sheet (External)',
        url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-1',
        description: 'Official mty.gg Interview 1 reference (also built into the sidebar below).',
      },
      {
        label: 'Interview 2 Cheat Sheet (External)',
        url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-2',
        description: 'Official mty.gg Interview 2 reference (also built into the sidebar below).',
      },
      {
        label: 'Interview 3 Cheat Sheet (External)',
        url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-3',
        description: 'Official mty.gg Interview 3 reference (also built into the sidebar below).',
      },
    ],
    copySnippets: [
      {
        label: 'Thread Reply — If Failed',
        value: 'interview failed',
        note: 'Post in thread, remove needs-interview role, then lock & close thread.',
      },
      {
        label: 'Thread Reply — If Passed (Training Later)',
        value: 'interview passed, training pending',
        note: 'Post in thread if they cannot be trained right now and schedule a time.',
      },
    ],
    checklist: [
      {
        id: 'cond-fill',
        title: 'Fill out the interview sheet live as they talk',
        detail: 'Stay encouraging in tone without hinting at whether their answer is right or wrong.',
      },
      {
        id: 'cond-cheating',
        title: 'Watch for signs of cheating or having the rules open',
        detail: 'Look out for unnatural stalls, keyboard typing/scrolling sounds, or robotic word-for-word reading.',
      },
    ],
    subGroups: [
      {
        title: 'If They FAILED the Interview',
        badge: 'Fail Protocol',
        color: 'red',
        items: [
          {
            id: 'fail-letdown',
            title: 'Let them down easy & encourage reapplying in 2 days',
            detail: 'Suggest giving the server rules a thorough read before reapplying in 2 days.',
          },
          {
            id: 'fail-noanswers',
            title: 'DO NOT give them the interview answers',
            detail: 'Keep the test questions secure for their next attempt.',
            badge: 'Strict Rule',
            badgeColor: 'red',
          },
          {
            id: 'fail-removerole',
            title: 'Remove their needs-interview Discord role',
          },
          {
            id: 'fail-thread',
            title: 'Write "interview failed" in the thread, then lock & close it',
            copyText: 'interview failed',
            copyLabel: 'Copy Thread Text',
          },
          {
            id: 'fail-third',
            title: 'Failed 3rd Interview? Ping @Recruitment Team for blacklist',
            detail: 'If this was their 3rd failed interview, ping @Recruitment Team to notify them and have the applicant blacklisted.',
            badge: '3rd Fail Only',
            badgeColor: 'red',
          },
        ],
      },
      {
        title: 'If They PASSED the Interview',
        badge: 'Pass Protocol',
        color: 'teal',
        items: [
          {
            id: 'pass-congrats',
            title: 'Congratulate them & let them know the quiz is finished',
            detail: 'Tell them they passed and will receive no more quiz questions!',
          },
          {
            id: 'pass-review',
            title: 'Briefly explain any questions/rules they got wrong',
            detail: 'Since they passed, clarify any 0 or 0.5 point answers now so they start training with 100% clarity.',
          },
          {
            id: 'pass-schedule',
            title: 'Ask if they can be trained right now',
            detail: 'If NOT available now: schedule a time and post "interview passed, training pending" in the thread.',
            copyText: 'interview passed, training pending',
            copyLabel: 'Copy Pending Text',
          },
          {
            id: 'pass-roles',
            title: 'If training NOW: Grant in-game role (!menu) + ALL 3 Discord roles',
            detail: 'Assign their Trial Moderator rank in-game via !menu and ensure all 3 required Discord staff roles are assigned.',
            badge: 'All 3 Discord Roles',
            badgeColor: 'teal',
          },
        ],
      },
    ],
    smodTips: [
      'Always double-check that you gave all 3 Discord roles (Staff, T-Mod, and department/sync roles) before moving into the Staff Handbook section.',
      'Reviewing the 1–2 questions they missed right after passing takes 60 seconds and prevents mistakes during their first sits.',
    ],
  },

  // =========================================================================
  // TRAINING (7 SECTIONS)
  // =========================================================================
  {
    id: 'training-handbook',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '1 / 7',
    title: 'Staff Handbook & Punishment Table',
    subtitle: 'Screenshare the staff site and walk through the handbook & punishment rules in your own words.',
    screenshareOwner: 'Trainer Screenshares',
    estimatedTime: '8–10 mins',
    alertBanner: {
      color: 'teal',
      title: 'Trainer Delivery Tip — Keep It Natural & Focused',
      message: 'Explain points in your own words instead of reading word-for-word robotically. Skip higher-rank duties and skip reading commands here (you will do commands live in-game).',
    },
    checklist: [
      {
        id: 'hb-access',
        title: 'Show how to access the Staff Site + Staff Handbook',
        detail: 'Do NOT waste time showing tabs they won’t need as a Trial Moderator.',
      },
      {
        id: 'hb-points',
        title: 'Cover every relevant T-Mod point in the Staff Handbook',
        detail: 'Keep your tone conversational and skip higher-rank responsibilities or in-game command lists.',
      },
      {
        id: 'hb-offenses',
        title: 'Punishment Table: Explain Offenses (with examples)',
        detail: 'Show how each rule maps to its escalation ladder and penalty points.',
      },
      {
        id: 'hb-expiration',
        title: 'Punishment Table: Explain Warning Expiration clearly',
        detail: 'Emphasize that warnings ONLY start to expire AFTER the punishment has been fully served.',
        badge: 'Crucial Detail',
        badgeColor: 'orange',
      },
      {
        id: 'hb-stacking',
        title: 'Punishment Table: Explain Stacking (with examples)',
        detail: 'Only RDM, ARDM, and RDA stack (up to 4 counts = 1 single warn escalated by count; 5+ = Mass).',
      },
      {
        id: 'hb-ltap',
        title: 'Punishment Table: Explain LTAP (+1 Offence & Jail Conversion)',
        detail: 'Show how disconnecting to avoid punishment adds + LTAP, escalates by +1 offence, and converts the punishment to a Jail.',
      },
    ],
    smodTips: [
      'Ask the trainee one quick check question on Expiration ("When does the 1-month timer start?") to make sure they caught that it starts after the punishment ends.',
      'Show them the Mutiny Staff Hub Punishment Calculator so they know how to verify offence escalations in seconds.',
    ],
  },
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
  {
    id: 'training-failbase',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '6 / 7',
    title: 'Fail-Base Training (12 Fails Checklist)',
    subtitle: 'Spawn the official fail-base dupe, show the Admin Keypad Tool first, and let the trainee find all fails.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '10–15 mins',
    externalLinks: [
      {
        label: 'Download Official Fail-Base Dupe (Discord)',
        url: 'https://discord.com/channels/1304250154345304147/1304256816552742912/1539343072947863623',
        description: 'Direct Discord message link to download the official training fail-base dupe.',
      },
    ],
    checklist: [
      {
        id: 'fb-keypadtool',
        title: 'Show the trainee the Admin Keypad Tool BEFORE starting (Important!)',
        detail: 'Explain how to inspect linked fading doors, hold lengths (5s minimum), and keypad placement.',
        badge: 'Do First',
        badgeColor: 'orange',
      },
    ],
    subGroups: [
      {
        title: 'Outside Fails (2)',
        badge: '2 Fails',
        color: 'orange',
        items: [
          { id: 'fb-out-1', title: 'KOS sign is invalid' },
          { id: 'fb-out-2', title: 'Camera is covered' },
        ],
      },
      {
        title: 'Door Fails (3)',
        badge: '3 Fails',
        color: 'blue',
        items: [
          { id: 'fb-door-1', title: 'Keypads placed too low' },
          { id: 'fb-door-2', title: 'Doors are invisible' },
          { id: 'fb-door-3', title: 'One of the doors is a tiny prop' },
        ],
      },
      {
        title: 'Entrance Fails (3)',
        badge: '3 Fails',
        color: 'teal',
        items: [
          { id: 'fb-ent-1', title: 'Zig-Zag structure' },
          { id: 'fb-ent-2', title: 'Disorientating materials used' },
          { id: 'fb-ent-3', title: 'Entrance is 1 player wide' },
        ],
      },
      {
        title: 'Peek Fails (4)',
        badge: '4 Fails',
        color: 'red',
        items: [
          { id: 'fb-peek-1', title: 'No-collided props + head-glitch peek' },
          { id: 'fb-peek-2', title: 'Funneling with ramp at the end of the zig-zags' },
          { id: 'fb-peek-3', title: 'Crouch peeks with too many buttons' },
          { id: 'fb-peek-4', title: 'Top-down one-way peek' },
        ],
      },
      {
        title: 'Common Fail (1)',
        badge: '1 Fail',
        color: 'red',
        items: [
          { id: 'fb-common-1', title: 'Whole base is a Blackout base' },
        ],
      },
    ],
    smodTips: [
      'Let the trainee walk through from outside to inside on their own first — check off each item above as they spot it.',
      'Only give hints for the remaining fails after they have finished their own full pass.',
    ],
  },
  {
    id: 'training-sits',
    group: 'training',
    groupLabel: 'Training',
    stepNumber: '7 / 7',
    title: 'Sits, Leniency (1.7) & 5 Live Sits',
    subtitle: 'Teach F11 sit mechanics, Rule 1.7 Leniency, calm pre-sit structure, and supervise at least 5 live sits.',
    screenshareOwner: 'Trainee MUST Screenshare',
    estimatedTime: '20–30 mins',
    alertBanner: {
      color: 'teal',
      title: 'Core Mutiny Philosophy — Leniency & Rule 1.7 (Non-Negotiable)',
      message: 'Mutiny is built around leniency. Punishments are a last resort when players are uncooperative, repeat offenders, or acting in bad faith. Make sure the trainee deeply understands this before taking their first sit.',
    },
    checklist: [
      {
        id: 'sit-sod',
        title: 'Explain Staff on Duty — Discourage using it!',
        detail: 'Do NOT use Staff on Duty without a specific purpose (never to noclip around or be seen).',
        badge: 'Discourage SOD',
        badgeColor: 'red',
      },
      {
        id: 'sit-spectate',
        title: 'Show !spectate and encourage it as the better alternative',
      },
      {
        id: 'sit-f11',
        title: 'Show F11 Menu — Sits are ALWAYS taken from the BOTTOM',
        detail: 'Bottom-most sit is the oldest waiting player.',
        badge: 'Bottom Up',
        badgeColor: 'orange',
      },
      {
        id: 'sit-f11-ids',
        title: 'Show how to grab SteamID & SteamID64 from F11 menu',
        detail: 'SteamID is right beneath their name; SteamID64 is copied from the link when clicking their avatar picture.',
      },
      {
        id: 'sit-workflow',
        title: 'Show how to Claim, Goto, Bring & use the Sit Box',
      },
      {
        id: 'sit-glitch',
        title: 'Show how to fix sit-glitched players',
      },
      {
        id: 'sit-leniency',
        title: 'Thoroughly explain Leniency + Rule 1.7 (Non-Negotiable)',
        detail: 'De-escalate, educate, and resolve amicably whenever possible rather than hunting for warns.',
        badge: 'Rule 1.7',
        badgeColor: 'teal',
      },
      {
        id: 'sit-prep',
        title: 'Explain how to greet & structure a sit BEFORE Sit #1',
        detail: 'Many trainees panic on their first sit — walk them through greeting the reporter, checking logs, then bringing the reported player.',
      },
    ],
    subGroups: [
      {
        title: 'Minimum 5 Supervised Live Sits Tracker',
        badge: 'Do More If Needed',
        color: 'teal',
        items: [
          { id: 'sit-live-1', title: 'Supervised Live Sit #1 Completed', detail: 'Stay invisible/quiet; do not take over unless absolutely necessary.' },
          { id: 'sit-live-2', title: 'Supervised Live Sit #2 Completed' },
          { id: 'sit-live-3', title: 'Supervised Live Sit #3 Completed' },
          { id: 'sit-live-4', title: 'Supervised Live Sit #4 Completed' },
          { id: 'sit-live-5', title: 'Supervised Live Sit #5 Completed', detail: 'If the trainee is still nervous or struggling, do 2–3 extra sits until they feel confident.' },
        ],
      },
    ],
    smodTips: [
      'Stay invisible or observe quietly via their screenshare during the 5 sits — appearing next to them makes players talk to you instead of the trainee.',
      'Give calm feedback in Discord voice between sits rather than interrupting them mid-sentence in front of players.',
    ],
  },

  // =========================================================================
  // POST TRAINING (1 SECTION)
  // =========================================================================
  {
    id: 'post-finishing',
    group: 'post',
    groupLabel: 'Post Training',
    stepNumber: '1 / 1',
    title: 'Finishing Up & Graduation',
    subtitle: 'Final T-Mod reminders, leniency recap, #new-staff announcement, and closing the recruitment thread.',
    screenshareOwner: 'Voice / Thread',
    estimatedTime: '5 mins',
    copySnippets: [
      {
        label: 'Closing Message to Trainee',
        value: 'The training is now done! If you need any help or have questions don\'t be afraid to DM me or hop in vc! We would love to help you',
      },
      {
        label: 'Recruitment Thread Final Status',
        value: 'interview passed, training completed',
        note: 'Post in thread, then lock + close the thread and verify roles.',
      },
    ],
    checklist: [
      {
        id: 'post-tickets',
        title: 'Explain T-Mod Ticket Restriction',
        detail: 'They are a T-Mod and are NOT allowed to get involved with Discord tickets unless specifically requested. (Do not over-explain tickets; they are trained on tickets upon promotion to Mod).',
        badge: 'No Tickets Yet',
        badgeColor: 'orange',
      },
      {
        id: 'post-leniency',
        title: 'Repeat Leniency + Rule 1.7 one final time',
        detail: 'Reinforce that Mutiny is built around leniency and positive player experiences.',
      },
      {
        id: 'post-roster',
        title: 'Show Sit-Count, Staff Roster & explain Staff Rewards',
      },
      {
        id: 'post-farewell',
        title: 'Give warm closing encouragement & invite them to ask questions anytime',
        detail: '"The training is now done! If you need any help or have questions don\'t be afraid to DM me or hop in vc! We would love to help you"',
        copyText: 'The training is now done! If you need any help or have questions don\'t be afraid to DM me or hop in vc! We would love to help you',
        copyLabel: 'Copy Message',
      },
      {
        id: 'post-announce',
        title: 'Announce the new staff member in #new-staff',
      },
      {
        id: 'post-thread',
        title: 'Write "interview passed, training completed", lock & close thread',
        copyText: 'interview passed, training completed',
        copyLabel: 'Copy Thread Text',
      },
      {
        id: 'post-rolescheck',
        title: 'Double-check they have all 3 staff roles & "needs-interview" is removed',
        badge: 'Final Audit',
        badgeColor: 'teal',
      },
    ],
    smodTips: [
      'A welcoming shoutout in #new-staff makes a huge difference in helping new Trial Moderators feel part of the team!',
    ],
  },
];

// ===========================================================================
// INTERVIEW CHEAT SHEETS (SCORING + INTERVIEWS 1, 2, 3)
// ===========================================================================
export const SCORING_GUIDELINES = [
  {
    score: '1 Point',
    color: 'teal',
    summary: 'The answer is correct and includes all important parts.',
  },
  {
    score: '0.5 Points',
    color: 'orange',
    summary: 'Part of the answer is correct, but part is missing or wrong.',
  },
  {
    score: '0 Points',
    color: 'red',
    summary: 'The answer is incorrect or they don’t know.',
  },
];

export const SCORING_NOTES = [
  'Don’t deduct points for slightly off wording or small technicalities if they clearly understand the rule.',
  'If they give the correct answer but then add something directly incorrect or change their answer, 0.5 points may be appropriate.',
  'Some questions are binary (either right or wrong) and do not have a reasonable 0.5-point answer.',
];

export const INTERVIEW_CHEAT_SHEETS: InterviewSheet[] = [
  {
    id: 'cheatsheet-int1',
    number: 1,
    title: 'Interview 1 Cheat Sheet',
    subtitle: 'Basic Knowledge Quiz (5), Staff Knowledge Questions (4), and Staff Scenarios (4).',
    url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-1',
    questions: [
      // Basic Knowledge Quiz
      {
        id: 'int1-q1',
        category: 'Basic Knowledge Quiz',
        question: 'Warnings / KOS',
        fullPoint: '2 warnings, 5 seconds apart. (10 seconds total before KOS.)',
        halfPoint: 'Gets either 2 warnings or 5 seconds correct, but misses the other.',
      },
      {
        id: 'int1-q2',
        category: 'Basic Knowledge Quiz',
        question: 'Civil Protection during Purge',
        fullPoint: 'Cannot uphold/enforce laws, such as arresting or tasing.',
      },
      {
        id: 'int1-q3',
        category: 'Basic Knowledge Quiz',
        question: 'Building in tunnels',
        fullPoint: 'Spawn/non-whitelisted tunnels are off-limits for building. Only specifically whitelisted free-build areas are exceptions.',
        halfPoint: 'Only identifies the spawn tunnels.',
      },
      {
        id: 'int1-q4',
        category: 'Basic Knowledge Quiz',
        question: 'Third-party software',
        fullPoint: 'No — macros, auto-clickers, movement macros, etc. used to gain an advantage are not allowed.',
      },
      {
        id: 'int1-q5',
        category: 'Basic Knowledge Quiz',
        question: 'Destroying cameras/scanners/doors',
        fullPoint: 'Only as part of an actual raid/raid attempt. Doing it for no reason is FailRP.',
      },
      // Staff Knowledge Questions
      {
        id: 'int1-q6',
        category: 'Staff Knowledge Questions',
        question: 'New Mayor during a PD raid',
        fullPoint: 'Mayor is immune for 5 minutes and cannot participate/kill the raiders during that immunity.',
        halfPoint: 'Gets either the 5 minutes or the Mayor being unable to participate.',
      },
      {
        id: 'int1-q7',
        category: 'Staff Knowledge Questions',
        question: 'Raiding the same player cooldown',
        fullPoint: '20 minutes from the end of the previous raid.',
      },
      {
        id: 'int1-q8',
        category: 'Staff Knowledge Questions',
        question: 'Kidnap ransom — CP / Citizen',
        fullPoint: 'Government: $250,000. Citizen/non-government: $75,000.',
        halfPoint: 'Gets one of the two amounts correct.',
      },
      {
        id: 'int1-q9',
        category: 'Staff Knowledge Questions',
        question: 'Megabase players / approval',
        fullPoint: 'At least 6 players in the same party when created, approved by Moderator+.',
        halfPoint: 'Gets either the player requirement or approval rank correct.',
      },
      // Staff Scenarios
      {
        id: 'int1-q10',
        category: 'Staff Scenarios',
        question: 'Reporter screaming during an RDM sit',
        fullPoint: 'Tell them to stop. If they keep disrupting the sit, gag/mute as needed and continue dealing with the RDM report.',
      },
      {
        id: 'int1-q11',
        category: 'Staff Scenarios',
        question: 'You are RDM\'d as staff',
        fullPoint: 'Report it / have another staff member handle it. Do not punish your own case.',
      },
      {
        id: 'int1-q12',
        category: 'Staff Scenarios',
        question: 'Wrong player was reported for RDM',
        fullPoint: 'Clear/return the innocent player, find the actual killer through evidence/logs and continue with the correct player.',
      },
      {
        id: 'int1-q13',
        category: 'Staff Scenarios',
        question: 'Player disconnects before punishment',
        fullPoint: 'LTAP — Still gives punishment with added LTAP.',
      },
    ],
  },
  {
    id: 'cheatsheet-int2',
    number: 2,
    title: 'Interview 2 Cheat Sheet',
    subtitle: 'Rules Questionnaire (5), Failbase Questionnaire (4), and Staff Scenarios (4).',
    url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-2',
    questions: [
      // Rules Questionnaire
      {
        id: 'int2-q1',
        category: 'Rules Questionnaire',
        question: 'NLR',
        fullPoint: 'New Life Rule. Forget who killed you/was involved, the reason for your death and where you died.',
        halfPoint: 'Understands you forget your previous death/life but no specifics.',
      },
      {
        id: 'int2-q2',
        category: 'Rules Questionnaire',
        question: 'Mugging',
        fullPoint: 'Must be realistic/not in public view, maximum $30,000.',
      },
      {
        id: 'int2-q3',
        category: 'Rules Questionnaire',
        question: 'Gang Zone / Air Drop KOS',
        fullPoint: 'KOS while inside, after leaving you remain vulnerable for 1 minute at a reasonable distance.',
      },
      {
        id: 'int2-q4',
        category: 'Rules Questionnaire',
        question: 'Terror Attack',
        fullPoint: '20-minute cooldown. Must be past the spawn tunnels and can\'t be done at the bank.',
        halfPoint: 'Gets either the 20-minute cooldown or the locations.',
      },
      {
        id: 'int2-q5',
        category: 'Rules Questionnaire',
        question: 'Legal Megabase — two stipulations',
        fullPoint: 'Both requirements: 6+ players in party and Moderator+ approval.',
        halfPoint: 'Gives only 1 valid requirement.',
      },
      // Failbase Questionnaire
      {
        id: 'int2-q6',
        category: 'Failbase Questionnaire',
        question: 'Keypad fading-door time',
        fullPoint: '5 seconds.',
      },
      {
        id: 'int2-q7',
        category: 'Failbase Questionnaire',
        question: 'Crouch/jump entrances',
        fullPoint: 'No, the base must be accessible on foot without crouching or jumping.',
        halfPoint: 'Says no but can\'t explain the requirements.',
      },
      {
        id: 'int2-q8',
        category: 'Failbase Questionnaire',
        question: 'Blackout base',
        fullPoint: 'A base made so dark that players cannot properly see or distinguish ramps etc.',
      },
      {
        id: 'int2-q9',
        category: 'Failbase Questionnaire',
        question: 'No-collided prop in the entrance',
        fullPoint: 'No, not as part of the defensive entrance/base defences. No-collided props also can\'t be invisible.',
        halfPoint: 'Says no but can\'t explain why.',
      },
      // Staff Scenarios
      {
        id: 'int2-q10',
        category: 'Staff Scenarios',
        question: 'Discriminatory/offensive language',
        fullPoint: 'For discriminatory language, treat it as the relevant 1.1R/H offence and mute/gag + warn according to the punishment table.',
      },
      {
        id: 'int2-q11',
        category: 'Staff Scenarios',
        question: 'Friends RDMing each other',
        fullPoint: 'It is still RDM even if they are friends and consent — deal with/punish the RDM.',
      },
      {
        id: 'int2-q12',
        category: 'Staff Scenarios',
        question: '5+ kills during a PD/Bank raid',
        fullPoint: 'Check whether they actually used the NPC. If not, the raid is invalid and MRDM.',
        halfPoint: 'Knows it\'s invalid but misses MRDM.',
      },
      {
        id: 'int2-q13',
        category: 'Staff Scenarios',
        question: 'Casino being built in Fountain after being told to stop',
        fullPoint: 'Remove the build. If they keep rebuilding, use a prop/entity blacklist as appropriate.',
      },
    ],
  },
  {
    id: 'cheatsheet-int3',
    number: 3,
    title: 'Interview 3 Cheat Sheet',
    subtitle: 'Rules Questionnaire (5), Rules Extended (4), and Staff Scenarios (4).',
    url: 'https://staff.mty.gg/recruitment/training#tm-item-interview-cheat-sheet-interview-3',
    questions: [
      // Rules Questionnaire
      {
        id: 'int3-q1',
        category: 'Rules Questionnaire',
        question: 'Kidnapping location / cooldown',
        fullPoint: 'Not in public view, 10 minutes before kidnapping again and 30 minutes before kidnapping the same person.',
        halfPoint: 'Gets either the location requirement or the cooldown.',
      },
      {
        id: 'int3-q2',
        category: 'Rules Questionnaire',
        question: 'Returning to base after raider dies/adverts over',
        fullPoint: 'No NLR. The raid has ended, so they may return.',
      },
      {
        id: 'int3-q3',
        category: 'Rules Questionnaire',
        question: '"/advert Raid/assist/counter"',
        fullPoint: 'Invalid — an advert must clearly state the single action you\'re doing, not bundle several together.',
      },
      {
        id: 'int3-q4',
        category: 'Rules Questionnaire',
        question: 'Stealing Meth/Weed products',
        fullPoint: 'You must have actually seen the product beforehand.',
      },
      {
        id: 'int3-q5',
        category: 'Rules Questionnaire',
        question: 'Where spawn ends',
        fullPoint: 'Past either of the two large spawn tunnels or past the end of the small tunnel leading to Fountain.',
      },
      // Rules Extended
      {
        id: 'int3-q6',
        category: 'Rules Extended',
        question: 'Selling your job',
        fullPoint: 'You cannot sell your job slot.',
      },
      {
        id: 'int3-q7',
        category: 'Rules Extended',
        question: 'Random warrants',
        fullPoint: 'No, there must be a valid reason/law break.',
        halfPoint: 'Knows random warrants are not allowed but can\'t explain why.',
      },
      {
        id: 'int3-q8',
        category: 'Rules Extended',
        question: 'Government basing with non-government',
        fullPoint: 'No, Government can\'t base with non-government jobs.',
      },
      {
        id: 'int3-q9',
        category: 'Rules Extended',
        question: 'Giving enemy information in Discord after dying',
        fullPoint: 'No, NLR means you must forget the enemy/location from your previous life. It\'s also valid to explain it\'s FailRP to lay dead and give shotcalls.',
      },
      // Staff Scenarios
      {
        id: 'int3-q10',
        category: 'Staff Scenarios',
        question: 'Argument escalating in chat',
        fullPoint: 'Try to de-escalate/tell them to stop. If it continues, then mute/punish.',
      },
      {
        id: 'int3-q11',
        category: 'Staff Scenarios',
        question: 'Custom Class using police model and enforcing laws',
        fullPoint: 'Copying a Government model is not allowed, and enforcing laws as a non-Government job is FailRP — punish the FailRP and get the invalid model dealt with.',
        halfPoint: 'Identifies only one of the two issues.',
      },
      {
        id: 'int3-q12',
        category: 'Staff Scenarios',
        question: 'Clearly illegal failbase supposedly approved by Senior Admin',
        fullPoint: 'A Senior Admin supposedly approving a fail-base does not make it valid.',
      },
      {
        id: 'int3-q13',
        category: 'Staff Scenarios',
        question: 'You get RDM\'d by someone clearly MRDMing',
        fullPoint: 'Immediately stop the ongoing MRDM with freeze or other means, then have another staff member handle the punishment if possible. If you must handle it yourself, rely on clear evidence/logs.',
        halfPoint: 'Only stops the MRDM or only reports it to another staff member while not stopping the MRDM.',
      },
    ],
  },
];
