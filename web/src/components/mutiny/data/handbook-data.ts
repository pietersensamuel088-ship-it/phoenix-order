export const QUICK_TIME_EXPRESSIONS = [
  { expr: '1m', meaning: '1 minute' },
  { expr: '1h', meaning: '1 hour' },
  { expr: '1d', meaning: '1 day' },
  { expr: '1w', meaning: '1 week' },
  { expr: '1mo', meaning: '1 month' },
];

export const WHITELISTED_BUILD_AREAS = [
  { title: '1. Large Spawn Tunnel Side Room', note: 'Only the side room inside the large spawn tunnel.' },
  { title: '2. Sewers Under Fountain', note: 'Whitelisted underground sewer area.' },
  { title: '3. Beach Warehouse & Pier', note: 'Open warehouse and pier area by the beach.' },
  { title: '4. Big Rooftop near PD', note: 'Accessible rooftop zone near Police Department.' },
  { title: '5. Parking Lot / Garage Roof', note: 'Top level of the parking garage.' },
];

export const ESSENTIAL_BINDS = [
  {
    name: 'Open !bLogs Menu',
    command: 'bind p "say !blogs"',
    tip: 'Press X -> Always -> Yes while bLogs is open so you can talk in voice chat during sits!',
  },
  {
    name: 'Open Admin !menu',
    command: 'bind m "say !menu"',
    tip: 'Quickly open the SAM admin menu for teleporting, jailing, or rank tools.',
  },
  {
    name: 'Open !warns Menu',
    command: 'bind l "say !warns"',
    tip: 'Go to Settings -> Enable Table-View & Dark-Mode. Never press the wiping X!',
  },
  {
    name: 'Open !jblacklist Menu',
    command: 'bind k "say !jblacklist"',
    tip: 'Used for weapon blacklists (Dmgban/Blacklist) and job blacklists.',
  },
];

export const CHAT_TARGETING_RULES = [
  {
    symbol: '^',
    meaning: 'Target Yourself',
    example: '!mute ^ 1 Test',
    detail: 'Targets yourself in any chat command.',
    color: 'teal',
  },
  {
    symbol: '@',
    meaning: 'Target Player in Crosshair',
    example: '!bring @',
    detail: 'Targets the player you are currently looking directly at.',
    color: 'blue',
  },
  {
    symbol: '"Name"',
    meaning: 'Names with Spaces',
    example: '!goto "John Doe"',
    detail: 'Always wrap player names containing spaces inside quotation marks.',
    color: 'orange',
  },
  {
    symbol: 'SteamID',
    meaning: 'Unambiguous ID Target',
    example: '!jailid STEAM_0:1:12345 60 RDM',
    detail: 'Preferred when players have similar names or special characters.',
    color: 'cyan',
  },
  {
    symbol: '*',
    meaning: 'All Players (DANGER)',
    example: 'NEVER use on !jail / !freeze',
    detail: 'Targets every player on the server. Never use * on moderation commands!',
    color: 'red',
  },
];

export const FAILBASE_CATEGORIES = [
  {
    title: '1. Door & Keypad Rules',
    badge: 'Check with Admin Keypad Tool',
    color: 'orange',
    rules: [
      { label: '5-Second Hold Minimum', detail: 'Every fading door must stay open for at least 5 full seconds when triggered.' },
      { label: 'Keypad Height & Visibility', detail: 'Keypads must be clearly visible at normal eye/chest level — never hidden or placed too low on the floor.' },
      { label: 'Visible Normal Doors', detail: 'Fading doors cannot be invisible and cannot be a tiny prop used as a fake door.' },
      { label: 'Max Fading Doors', detail: 'Maximum 3 fading doors per base (up to 4 only for an approved 6+ player Megabase).' },
    ],
  },
  {
    title: '2. Entrance & Movement Rules',
    badge: 'Must Walk In On Foot',
    color: 'teal',
    rules: [
      { label: 'No Crouch or Jump Entrances', detail: 'Raiders must be able to walk through the entire entrance normally on foot without crouching or jumping.' },
      { label: 'No Zig-Zags or 1-Player Mazes', detail: 'Entrances cannot force players through tight 1-player-wide zig-zags or funneling ramps.' },
      { label: 'No Blackout / Disorientating Materials', detail: 'Bases cannot be pitch-black (Blackout) or use flashing/reflective textures that hide ramps or players.' },
      { label: 'No No-Collided Entrance Props', detail: 'No-collided props are strictly forbidden in defensive entrances/base defences and can never be invisible.' },
    ],
  },
  {
    title: '3. Peek & Shooting Rules',
    badge: 'Fair Line of Sight',
    color: 'red',
    rules: [
      { label: 'No Head-Glitch or No-Collide Peeks', detail: 'Defenders cannot shoot over/through props where only the tip of their head is exposed or via no-collided props.' },
      { label: 'No One-Way Top-Down Peeks', detail: 'Peeks must allow raiders a fair two-way line of sight — no steep top-down one-way angles.' },
      { label: 'No Crouch Peeks with Excessive Buttons', detail: 'Defenders cannot use crouch-only peeks or spam multiple buttons to control shooter windows.' },
      { label: 'No Funneling Ramps at Zig-Zag Ends', detail: 'Forcing raiders up an angled ramp at the end of a narrow corridor into gunfire is a fail-base.' },
    ],
  },
  {
    title: '4. Outside, KOS Signs & Raid Timers',
    badge: 'Raid & Sign Checks',
    color: 'blue',
    rules: [
      { label: 'Valid KOS Sign Wording', detail: 'KOS signs may only enforce KOS for raid actions (lockpicking/keypad cracking), entering past the sign, or lingering after warnings — never "KOS near base".' },
      { label: 'Uncovered Cameras', detail: 'Security cameras cannot be hidden inside props or covered up.' },
      { label: 'Raid Cooldowns & Mayor Immunity', detail: '20m cooldown before raiding the same player again. Max 15m raid duration. New Mayor has 5m immunity during a PD raid and cannot fight raiders.' },
      { label: 'Legal Megabase Requirements', detail: 'Requires BOTH: (1) at least 6 players in the same party when created, AND (2) approval from a Moderator+.' },
    ],
  },
];

