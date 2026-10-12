import type { TrainingSection } from './training-meta';

export const TRAINING_SECTIONS_3: TrainingSection[] = [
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
        example: 'Equip the Admin Keypad Tool from your Q-menu first and look at the doors — it highlights which keypad controls which fading door and shows if the hold timer is at least 5 seconds.',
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
          { id: 'fb-out-1', title: 'KOS sign is invalid', example: 'Point out why the KOS text/line is invalid (e.g. vague "KOS near base" instead of valid raid/entry conditions).' },
          { id: 'fb-out-2', title: 'Camera is covered', example: 'Show where the security camera is hidden/covered by a prop.' },
        ],
      },
      {
        title: 'Door Fails (3)',
        badge: '3 Fails',
        color: 'blue',
        items: [
          { id: 'fb-door-1', title: 'Keypads placed too low', example: 'Keypads must be at normal chest/eye height, not hidden down by the floor.' },
          { id: 'fb-door-2', title: 'Doors are invisible', example: 'Fading doors must be clearly visible textures, never invisible material.' },
          { id: 'fb-door-3', title: 'One of the doors is a tiny prop', example: 'Show the tiny prop being used as a door.' },
        ],
      },
      {
        title: 'Entrance Fails (3)',
        badge: '3 Fails',
        color: 'teal',
        items: [
          { id: 'fb-ent-1', title: 'Zig-Zag structure', example: 'Raiders cannot be forced through tight zig-zagging corridors.' },
          { id: 'fb-ent-2', title: 'Disorientating materials used', example: 'Flashing/confusing textures that hide geometry or ramps are not allowed.' },
          { id: 'fb-ent-3', title: 'Entrance is 1 player wide', example: 'Entrances must be wide enough to walk through normally without squeezing 1-player-wide.' },
        ],
      },
      {
        title: 'Peek Fails (4)',
        badge: '4 Fails',
        color: 'red',
        items: [
          { id: 'fb-peek-1', title: 'No-collided props + head-glitch peek', example: 'Show where the defender can walk/shoot through a no-collided prop or head-glitch over a ledge.' },
          { id: 'fb-peek-2', title: 'Funneling with ramp at the end of the zig-zags', example: 'Show how the ramp forces raiders up into a pre-aimed kill funnel.' },
          { id: 'fb-peek-3', title: 'Crouch peeks with too many buttons', example: 'Defenders cannot use crouch peeks or multiple button-activated shooter windows.' },
          { id: 'fb-peek-4', title: 'Top-down one-way peek', example: 'Show the steep top-down angle where defenders can shoot raiders’ feet/heads without being seen.' },
        ],
      },
      {
        title: 'Common Fail (1)',
        badge: '1 Fail',
        color: 'red',
        items: [
          { id: 'fb-common-1', title: 'Whole base is a Blackout base', example: 'The entire interior is made pitch-black so raiders cannot distinguish walls, ramps, or defenders.' },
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
        example: 'Stay off Staff on Duty unless you have a specific administrative reason — never switch to SOD just to fly around in noclip or hang out.',
        badge: 'Discourage SOD',
        badgeColor: 'red',
      },
      {
        id: 'sit-spectate',
        title: 'Show !spectate and encourage it as the better alternative',
        example: 'Instead of flying around in noclip, use "!spectate <player>" (out of 3rd person) to watch suspicious players invisibly without interrupting RP.',
      },
      {
        id: 'sit-f11',
        title: 'Show F11 Menu — Sits are ALWAYS taken from the BOTTOM',
        detail: 'Bottom-most sit is the oldest waiting player.',
        example: 'Press F11 to open the sit queue — always take the sit at the very BOTTOM of the list first because they have been waiting the longest.',
        badge: 'Bottom Up',
        badgeColor: 'orange',
      },
      {
        id: 'sit-f11-ids',
        title: 'Show how to grab SteamID & SteamID64 from F11 menu',
        detail: 'SteamID is right beneath their name; SteamID64 is copied from the link when clicking their avatar picture.',
        example: 'In F11, click the SteamID right underneath their name to copy their SteamID32, or click their avatar picture link to grab their 17-digit SteamID64.',
      },
      {
        id: 'sit-workflow',
        title: 'Show how to Claim, Goto, Bring & use the Sit Box',
        example: 'Claim the sit first, bring the reporter to a quiet roof or sit box, check if the reported player is in an active raid/RP before bringing them, and always !return both players when done.',
      },
      {
        id: 'sit-glitch',
        title: 'Show how to fix sit-glitched players',
        example: 'If a player is stuck/frozen when brought into a sit, unfreeze or return and re-bring them (or respawn if needed) so their movement resets.',
      },
      {
        id: 'sit-leniency',
        title: 'Thoroughly explain Leniency + Rule 1.7 (Non-Negotiable)',
        detail: 'De-escalate, educate, and resolve amicably whenever possible rather than hunting for warns.',
        example: 'Mutiny is built around leniency (Rule 1.7). If someone made an honest mistake, apologizes, and both players are happy to resolve it with a refund or verbal warning, let them off with a verbal — we are here to help players enjoy the server, not farm warns.',
        badge: 'Rule 1.7',
        badgeColor: 'teal',
      },
      {
        id: 'sit-prep',
        title: 'Explain how to greet & structure a sit BEFORE Sit #1',
        detail: 'Many trainees panic on their first sit — walk them through greeting the reporter, checking logs, then bringing the reported player.',
        example: 'Don’t be nervous on your first sit! Just follow this simple 4-step rhythm: 1) Claim the bottom F11 sit & bring the reporter, 2) Say "Hey! How can I help you today?", 3) Check !blogs with their SteamID, 4) Bring the other player, hear their side, and wrap up with leniency.',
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
        example: 'One quick rule for Discord: as a Trial Moderator, do not claim or reply to Discord tickets unless a higher-up specifically asks you to — you’ll get trained on tickets when you promote to Moderator.',
        badge: 'No Tickets Yet',
        badgeColor: 'orange',
      },
      {
        id: 'post-leniency',
        title: 'Repeat Leniency + Rule 1.7 one final time',
        detail: 'Reinforce that Mutiny is built around leniency and positive player experiences.',
        example: 'Remember our golden rule: always lead with leniency (Rule 1.7), stay calm in sits, and ask in staff chat anytime you’re unsure!',
      },
      {
        id: 'post-roster',
        title: 'Show Sit-Count, Staff Roster & explain Staff Rewards',
        example: 'Here is where you can see your weekly sit count, check the staff roster, and see the rewards for hitting your weekly sit goals.',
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
