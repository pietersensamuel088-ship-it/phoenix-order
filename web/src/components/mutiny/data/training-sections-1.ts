import type { TrainingSection } from './training-meta';

export const TRAINING_SECTIONS_1: TrainingSection[] = [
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
        example: 'Hey! How is your day going? Don’t stress at all — this interview is just a relaxed chat where I’ll ask you a few basic server rule and staff scenario questions in your own words.',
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
      'Keep the matching Interview Cheat Sheet open in the sub-sidebar below so you can reference the answers as they speak.',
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
            example: 'Unfortunately you didn’t quite hit the passing score today, so we can’t move forward just yet. Give the server rules a good read through and feel free to reapply in 2 days — we’d love to see you try again!',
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
            example: 'Awesome job, you passed the interview! That’s all the quiz questions done — congrats! Are you free to do your Trial Moderator training right now, or would you like to schedule a time?',
          },
          {
            id: 'pass-review',
            title: 'Briefly explain any questions/rules they got wrong',
            detail: 'Since they passed, clarify any missed or partial answers now so they start training with 100% clarity.',
            example: 'Before we start training, let’s quickly go over the question you missed: for a Legal Megabase, remember it requires BOTH 6+ players in the same party when created AND approval from a Moderator+.',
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
        example: 'Here is our Staff Hub and Handbook — as a T-Mod, you’ll mainly use the Punishment Calculator, Staff Handbook, and Server Rules tabs during sits.',
      },
      {
        id: 'hb-points',
        title: 'Cover every relevant T-Mod point in the Staff Handbook',
        detail: 'Keep your tone conversational and skip higher-rank responsibilities or in-game command lists.',
        example: 'As a Trial Moderator, your main focus is taking F11 sits in-game, being fair and lenient, and asking a Senior Moderator+ whenever a punishment requires a server ban.',
      },
      {
        id: 'hb-offenses',
        title: 'Punishment Table: Explain Offenses (with examples)',
        detail: 'Show how each rule maps to its escalation ladder and penalty points.',
        example: 'If a player commits RDM with 0 active RDM warns, that’s a [1st] Offence (1 Point — Verbal/Warning). If they RDM again while that warn is still active, it moves to [2nd] Offence (30m Dmgban/Weapon Blacklist), and [3rd] is 1h Dmgban/Weapon Blacklist.',
      },
      {
        id: 'hb-expiration',
        title: 'Punishment Table: Explain Warning Expiration clearly',
        detail: 'Emphasize that warnings ONLY start to expire AFTER the punishment has been fully served.',
        example: 'Say a player gets a 3-day ban for an offence with a 1-month expiration: that 1-month timer does NOT start ticking until AFTER their 3-day ban is completely finished.',
        badge: 'Crucial Detail',
        badgeColor: 'orange',
      },
      {
        id: 'hb-stacking',
        title: 'Punishment Table: Explain Stacking (with examples)',
        detail: 'Only RDM, ARDM, and RDA stack (up to 4 counts = 1 single warn escalated by count; 5+ = Mass).',
        example: 'Only RDM, ARDM, and RDA stack. If someone has 0 active RDM warns and kills 3 players in one sit (RDM x3), you do NOT give 3 separate warns — you issue 1 single warn escalated to the 3rd step: "RDM x3 | (3rd) Offence | 1h Dmgban/Weapon Blacklist". If they hit 5+ kills, it becomes MRDM.',
      },
      {
        id: 'hb-ltap',
        title: 'Punishment Table: Explain LTAP (+1 Offence & Jail Conversion)',
        detail: 'Show how disconnecting to avoid punishment adds + LTAP, escalates by +1 offence, and converts the punishment to a Jail.',
        example: 'If a player has an active RDM 1st warn, commits 1 new RDM (which would be 2nd — 30m Dmgban), and disconnects to avoid the sit, LTAP bumps it +1 offence to [3rd] AND converts the punishment to a Jail: "RDM + LTAP | (3rd) Offence | 2h Jail".',
      },
    ],
    smodTips: [
      'Ask the trainee one quick check question on Expiration ("When does the 1-month timer start?") to make sure they caught that it starts after the punishment ends.',
      'Show them the Mutiny Staff Hub Punishment Calculator so they know how to verify offence escalations in seconds.',
    ],
  },
];
