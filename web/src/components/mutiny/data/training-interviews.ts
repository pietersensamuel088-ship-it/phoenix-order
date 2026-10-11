import type { InterviewSheet } from './training-meta';


// ===========================================================================
// INTERVIEW CHEAT SHEETS (SCORING + INTERVIEWS 1, 2, 3)
// ===========================================================================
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
