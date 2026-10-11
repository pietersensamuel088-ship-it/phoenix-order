import type { ServerRuleSection } from './rules-meta';

export const SERVER_RULE_SECTIONS_2: ServerRuleSection[] = [
  {
    sectionNumber: 3,
    title: 'Property/Building Rules',
    rules: [
      {
        number: '3.1',
        title: 'Building & KOS Signs',
        paragraphs: [
          'Building Signs exempt you from RP. This includes having any/using entities to produce money/entities. KOS signs serve the purpose of showing different rules for Kill on Sight on your property, bases are implied KOS if you are obviously attempting to raid it. You must show up to three KOS signs for your base, these must carry up to 3 legitimate and justifiable reasons, and must be the same reasons on all signs. Loitering, Unwanted, or Annoying etc. are examples of non-legitimate nor justifiable reasons. The KOS signs must follow 1.1 and cannot target specific players or groups.',
          'KOS Signs must be placed in visible areas and must be formed of a legible font and colour with a minimal font-size lettering of 50. Bases may not impact the experience of other users or the roleplay effect of a location; your base may not funnel or force non-raiders to alter, or otherwise navigate around base-obstacles while they follow a traditional path, with the exception of a small walkway or building supports. You may also not use no-collided props as part of your base defences, and no-collided props in your base cannot be an opaque material/colour.',
        ],
      },
      {
        number: '3.2',
        title: 'Keypad Fading Doors',
        paragraphs: [
          'You may have a maximum of 4 keypad-controlled (fading) doors for normal bases and 3 keypad-controlled (fading) doors for mega bases, PD and the bank that a raider must keypad crack to enter the base. The fading doors must have a 0-second delay, open immediately, and must be owned by the same person who placed the keypads. Additionally, these props cannot be hollowed out and must follow cube05x1x05 in size or larger. A raider must be able to access all items of value (e.g. printers, bitminers, meth, etc.) by cracking no more than 4 keypads for normal bases and 3 keypads for mega bases, PD and the bank. Each keypad can control a maximum of one fading door. You may not hide keypads in an attempt to prevent access. Keypads used for shooting windows do not and can not count as doors, so do not use them as such.',
        ],
        subsections: [
          {
            number: '3.2.1',
            title: 'Viable Entrance',
            paragraphs: [
              'You may prop block an entrance as long as there is at least one viable entrance.',
            ],
          },
        ],
      },
      {
        number: '3.3',
        title: 'Button Fading Doors (Shooting Windows)',
        paragraphs: [
          'You may not have any button-controlled fading doors that an attacker must use to enter the main base whilst raiding to slow them down, shooting windows and doors to small rooms/shelves within the base may be controlled by buttons. You may not hide buttons in an attempt to prevent access. You may only use a button to open/close fading doors, toggle must be enabled and the fading door must be open for a minimum of 3 seconds. You also may not have more than 3 buttons inside your base. Shooting windows/positions must allow the attacker to see your head/torso when you open the window or peek over your elevated position. You may use World-Glow to spot raiders through your window but this must open so both parties are visible when gunfire begins.',
        ],
      },
      {
        number: '3.4',
        title: 'Fading Door Abuse (Doors & Entrances)',
        paragraphs: [
          'You may only use keypads/buttons to open and close fading doors. Keypad-controlled fading doors must be open for at least 5 seconds. You may not have more than one keypad or button on either side of the door, and each must be clearly identifiable.',
        ],
      },
      {
        number: '3.5',
        title: 'Location',
        paragraphs: [
          'You may not base in or around the tunnels leading to spawn. You may base above other tunnels but your KOS sign must be at your front door not on your ramp; This applies to all buildings. You may not free-build i.e. on the road, or on the street. Unless, you are Hobo/Hobo King; then you are permitted to build on the sidewalk/pavement or within the fountain area as long as it is a small area and Purge is disabled. This is limited to 15 small props to set up a begging area. You may not build any of the tunnels around the map. You may only build around the fountain area as a hobo because inside holds Spawn Points for the Purge. A staff member is also entitled to ask you to remove or edit a base if it violates any of the other building rules. Bases can not be floating off the ground - Further information for rooftop bases (View 3.14).',
        ],
      },
      {
        number: '3.6',
        title: 'Accessibility',
        paragraphs: [
          'You must be able to access the property on foot, without having to perform specific actions (IE: crouching/jumping), this includes bases that utilise world doors, sewer pipes, windows, ledges and using water to jump up onto a prop. Bases must not be disorientating or use invisible props, this includes blackout bases. Bases using the "Wire" material are allowed as long as they are not disorienting. The entrance to the base must be linear, not a maze designed with dead ends and without the use of zig-zags (so that a raider must move left and right to continue), or anything else designed to unfairly extend the access to the base. Entry to your base must not contain more than 4 turns. You may only have 90 and 180-degree turns. 90 degrees counts as 1 turn, therefore 180 degrees counts as 2 turns. The number of turns includes both world and player props. You cannot shoot through one-way props. Camera and scanner entities must be able to be destroyed by players, meaning you cannot place a camera behind an invisible prop or within a prop or other entity.',
        ],
      },
      {
        number: '3.7',
        title: 'Raiding/Defence',
        paragraphs: [
          'Bases must be designed in a way where both raiders and defenders can see each other and shoot each other. One-way props and World-Glow are allowed, however, both parties of the raid must be able to see each other without any kind of distortion when firing.',
          'Shooting windows must be at least the size of the 075x1x075 cube (See Rule 3.3 for more information on Shooting Windows). There can only be a maximum 3 Trip Scanners per base.',
          'You may not shoot through the map floors/walls/ceilings to try and kill any attackers during a raid, an attacker may blind fire through World and player props when raiding.',
          "During a Raid, you're not allowed to edit your base at all or use explosives during a raid as a defender. An attacker may use explosives when raiding a mega-base, the PD or Bank. This includes incendiary items such as the Dragon’s Breath Vape and Explosive Rounds.",
          'You may “inside” a base as a raid but you must leave the party and leave the base to advert raid outside. You cannot be part of the party as this would make you invincible to the other members of the party who are to be defending the raid. You cannot leave a party you are a part of and join another player’s party to bypass the keypad scanners. If this happens, the raid is void.',
          'You can not have a ceiling that allows you to shoot from directly above the players head. However, you may still use an elevated shooting position provided your head and upper torso are visible.',
          'Shooting below is allowed but must follow the rule stated above. (No head glitching or unfair angles that conceal your head and upper torso from the raiders perspective).',
        ],
      },
      {
        number: '3.8',
        title: 'Pixel Perfect Bases',
        paragraphs: [
          'You may not use pixel-perfect bases, for example a really narrow gap a player must get through that is only a few pixels larger than the player to slow them down.',
        ],
      },
      {
        number: '3.9',
        title: 'Checkpoints',
        paragraphs: [
          "Government checkpoints are allowed however, they must be positioned in the vicinity of the PD and must have a path through them at all times. You can't have more than two 'turns' in a checkpoint (they must be quick and easy to walk through). The checkpoint must fit at least two players side by side to avoid blockages. Players are prohibited from adding charges to the entrance/exit of checkpoints. Checkpoints must also follow Rule 3.5 and 3.6. Once a Checkpoint is placed, the PD take authority of the area the Checkpoint is present, therefore hobo/street performers must move their begging stand, stage or etc.",
        ],
      },
      {
        number: '3.10',
        title: 'Blocking areas of the map',
        paragraphs: [
          'You may not block off large areas of the map (e.g. industrial, residential, beach etc.) You may section off smaller dead ends without interfering with players RP. NPCs must be inaccessible from within the base.',
        ],
      },
      {
        number: '3.11',
        title: 'Space',
        paragraphs: [
          'The distance between fading doors must support 2 players in all directions; this is best understood as 2x2 or 4 players in a box formation. This also affects tunnel usage. This space must not be designed in a manner that funnels raiders. Funnelling is designing your base entry point to keep the raiders in a confined place and allowing gunfire to be directed to be head-on. (Refer to Rule 3.3) Defenders may shoot directly down a tunnel but must be completely visible at all times and not behind cover.',
        ],
      },
      {
        number: '3.12',
        title: 'Police Department',
        paragraphs: [
          'The Government may build a base encompassing the entire police department except for the lobby as past the lobby is considered as private property (law 5). The mayor may regulate access to such a base. Access prohibition must only be enforced if there is an apparent attempt to breach the defense, i.e. a PD raid. Using the shield to blow off any doors would classify you as raiding.',
        ],
      },
      {
        number: '3.13',
        title: 'Bank',
        paragraphs: [
          'The only job permitted to build in the bank is the Banker, however with permission from the Banker OR if there is no banker online - the Government may build defences in the bank vault area, all building rules still apply.',
          'The only thing that can be stored in the bank vault is printers.',
          "The Bank Vault area is the only legal way to store Printers. Printers inside the Bank Vault area are not to be destroyed by Civil Protection as this directly affects both the Banker and his Guards' payroll.",
          'Banker and Bank Security must be on ALL keypads however Civil Protection only needs to be on lobby keypads with restriction to the vault being allowed. banker has a right to reserve access to the Bank on normal circumstance.',
          'The only jobs allowed to base within the Bank are Banker and Bank Guards. The government may enter the vault in the event of a security breach i.e. a Bank Raid.',
        ],
        subsections: [
          {
            number: '3.13.1',
            title: 'AFK Blacklisted jobs',
            paragraphs: [
              'You may not go AFK as the following jobs; Banker or the Bank Guards, Mayor, Civil Protection (Including SWAT and TSF), Casino Manager/CCs with casino machines down (Unless machines are played), Crypto Miner/Hacker (Unless Bots and Rack are present), Fisherman and both Hotel and Cinema Owner.',
            ],
          },
        ],
      },
      {
        number: '3.14',
        title: 'Rooftop bases',
        paragraphs: [
          'You can build on the rooftop of a single building, this cannot extend to another rooftop or a tunnel nearby if applicable. If someone owns the building below you must have their permission. The base cannot overhang onto the street below with the only exception to this is the walkway leading to it and must be easily accessible on foot, e.g. you cannot have an unnecessarily long walkway leading from the street or another building or force players to parkour, crouch, jump or navigate a narrow/difficult pathway to reach the entrance of your base.',
        ],
      },
      {
        number: '3.15',
        title: 'Traps',
        paragraphs: [
          'You may not have traps in your base e.g. floors/ditches that players fall through or get stuck in when raiding. Players must also be able to exit the same way they came in (e.g. no slopes with steep ledges that prevent their retreat).',
        ],
      },
      {
        number: '3.16',
        title: 'Megabase',
        paragraphs: [
          'For a megabase to be considered "legal" it must have at least 6 players inside of a single party when it\'s created and be approved by a Moderator or above. Megabases are limited to 15 players within the base and all members are required to be part of the same party. Megabases are allowed but each base owner/base user has to keep their entities within their own base/building. You cannot pre-build the base. Megabases require 6-players at the time of construction and require a Moderator or above approval to build location. A Megabase is defined by how large the player has created their base and if they’ve taken up one or more buildings/rooftops, limiting them up to three buildings. Megabases cannot block off a large/full section of the map. (See 3.10). The base is also classed as a megabase if you have 6+ people basing with you. This also applies if a player has taken up a large amount of space that is usually a public space which would mean the area around Territory Flags, Crypto ATMs, and other map entities. It must be stated in your KOS sign that you are a mega-base and formatted in clear and legible lettering. A maximum of 5 megabases can be approved at one time, this includes single-structure megabases.',
        ],
        subsections: [
          {
            number: '3.16.1',
            title: 'Megabase Limitations (Gang Restriction)',
            paragraphs: [
              'Each gang is limited to one megabase per area of the map. If a gang wishes to have multiple megabases, each one must be located in a different area of the map. This means a gang cannot have two megabases within the same area, such as both in the Sewers. This restriction is in place to prevent any single gang from dominating a particular area of the map.',
            ],
          },
        ],
      },
      {
        number: '3.17',
        title: 'Street Vendors',
        paragraphs: [
          'Vendor Jobs, for example, Gun Dealers, may set up their own Street Vendor stands. Stands must not block any access to part of the map, road, building, door or be outside of Spawn. This extends to the small and large Tunnels within spawn. Gun Shelves, for example, must be placed either standalone or within a purchasable building. Casino Machines must be accessible to the Public. Casino Machines cannot be standalone. (Refer to 2.5). However, you may choose to have a High Roller area.',
        ],
      },
      {
        number: '3.18',
        title: 'Smoothies',
        paragraphs: [
          'TSF/CC Police Jobs can ONLY use Smoothies during mega base raids. Anyone defending a base CANNOT use smoothies to defend. All other jobs can use smoothies to raid any base.',
        ],
      },
    ],
  },
  {
    sectionNumber: 4,
    title: 'Roleplay Rules',
    rules: [
      {
        number: '4.1',
        title: 'Adverts',
        paragraphs: [
          'An advert is a written message within the advert chat using /advert. This should only used when performing actions like raiding, assisting, mugging, stealing, kidnapping, or issuing warnings. You must post a clear written message in the advert chat. This message should clearly state your intentions (e.g., “/advert Mug: Drop 30k or die” or “/advert Warn: Leave me alone”).',
          'Adverts involving bases or buildings must be adverted outside the building/base. When advertising a raid, you must actively attempt to access the base to obtain loot through keypad cracking or lockpicking. If you advertise a false raid or terror ("/advert False"), it will count toward your cooldown for that specific person, terror or building (refer to rules 4.4 & 4.7 for cooldown details). All adverts must remain the same colour of default yellow for the action you are taking. Adverts cannot be colour-edited in a way that makes it difficult to read by adding effects such as a strobe effect, rainbow effect, or any other effects. Adverts must not include “(OOC)” or similar to make the advert seem not like an advert, including Staff global messages such as “*Someone jailed” etc.',
          'Government jobs (e.g., SWAT, TSF, Police) must advert when performing a warrant on warranted criminals or individuals.',
          'Hitmen can only raid bases in which there is an active target. When needing to raid a base in order to kill a target they must follow normal raiding rules such as advertising. If their target can be killed without raiding then they may do this. Hitmen must not destroy any player-owned entities such as printers, or botnet bots. If your target is within the PD or the Bank. You must interact with the NPC to start your raid, you will not need to advert for this.',
        ],
      },
      {
        number: '4.2',
        title: 'Warnings',
        paragraphs: [
          'You may only warn people for justifiable reasons (e.g., refusing to leave your house). You must warn them twice, with 5 seconds between the warning and afterwards. Examples of warnings can be given for someone trespassing on your property, someone threatening your friend, etc.',
          'As any of the Police jobs, you are not required to advert warning',
          'You must warn someone then wait another 5 seconds to warn again therefore there is 10 Seconds in total before that person is KOS.',
        ],
      },
      {
        number: '4.3',
        title: 'Evading (Leaving to Avoid) mugging',
        paragraphs: [
          'Leaving to evade RP events or punishments is unacceptable. This includes using alternative accounts to join the server to avoid punishments.',
        ],
      },
      {
        number: '4.4',
        title: 'Raiding',
        paragraphs: [
          'You must wait 20 minutes from the end of the last raid before you can raid the same person again. Destroying cameras and/or scanners (tripping these) means you are attempting to raid. If you are destroying cameras and/or tripping scanners, blowing doors off the hinges for no reason is considered FailRP. Players must actively be attacking the base using Lockpicks, Keypad Crackers, etc.\nPlayers must not spawn in any props or entities to help them during the Raid; the only exception to this is smoothies for specific roles, please refer to rule 3.18 for more details.\nYou have 10 minutes to raid a base, If the base is a mega-base then you have 15 minutes to complete the raid and upon respawn you must act as if you are not aware of the raid.',
          'When interacting with the Raid NPC outside of either PD or Bank. This will tie you to that particular raid; this means you cannot start a new one until that one is completed or failed. That means you cannot start a PD Raid then immediately go start a Bank Raid and do them both simultaneously.',
        ],
      },
      {
        number: '4.5',
        title: 'Mugging',
        paragraphs: [
          'When you mug someone for a maximum of $30,000, you must give the victim at least 10 seconds to comply with demands. You must wait 5 minutes before mugging again. You must wait 15 minutes before mugging the same person. You must be somewhat realistic when mugging, e.g. you cannot mug in public view.',
        ],
      },
      {
        number: '4.6',
        title: 'Kidnapping',
        paragraphs: [
          'When you kidnap someone and demand a ransom of a maximum of up to $75,000 for non-government officials, and up to $250,000 for government officials. You may keep a hostage for a maximum of 10 minutes. You must wait 10 minutes before kidnapping someone again, and 30 minutes before kidnapping the same person again. You must be somewhat realistic when kidnapping, e.g. you cannot kidnap in public view such as on the streets, or within casinos.',
        ],
      },
      {
        number: '4.7',
        title: 'PD & Bank',
        paragraphs: [
          'If you are a criminal class, you may raid to break out prisoners or raid the vault. You must be outside the bank/PD to raid. You must interact with the NPC before you can raid the bank & PD.',
        ],
      },
      {
        number: '4.8',
        title: 'Pointless Raids',
        paragraphs: [
          "You may not raid a base that clearly has nothing inside. If you have a reasonable suspicion that there may be something inside, this can be overlooked, but if the doors are open/windows unblocked and there's nothing, you may not raid.",
        ],
      },
      {
        number: '4.9',
        title: 'Countering',
        paragraphs: [
          'Only Criminal Jobs and Law Enforcement may counter RP events, such as raids, kidnaps and muggings; this must be adverted. Countering any RP event must have a valid RP reason. Civil Protection are not required to advert for countering any RP events.',
          'You may only counter RP events involving a gang member, party member or someone you are basing with, this would mean you have entities within that base. If you are countering a raid, you may not continue the raid that was started by the other.',
        ],
      },
      {
        number: '4.10',
        title: 'Terror Attack',
        paragraphs: [
          'Terror attacks can only be performed once every 20 minutes and must be adverted. You may not advert a terror attack inside casinos or purchasable property; all adverts must be said outside before going inside to Terror. Taliban Members may only raid PD but must be with Osama.',
          'Terror attacks also must take place after the tunnels of Spawn, not just after the ‘Spawn Ends Here’ sign. Terror attacks must last for a maximum of 10 seconds. A terror attack ends when the terrorist adverts that it is over or dies. You can not use your IED, C4, or Suicide Vest before adverting terror.',
          'Terror attacks are not permitted on the bank.',
        ],
      },
      {
        number: '4.11',
        title: 'Mic Spam',
        paragraphs: [
          'Mic-spamming is restricted to the Hobo and Street Performer jobs, you may not follow and harass a player via mic-spam. You may play music, sound clips, soundboards, etc. however they cannot be at a super loud volume, if found to be super loud then our Staff will ask you to turn the music/sounds down. The music you play must not say any slurs of any kind or you will be muted by Staff. You also may not play content that is deemed to be 18+.',
        ],
      },
      {
        number: '4.12',
        title: 'Territory Flags',
        paragraphs: [
          'If a gang is capturing a flag that your gang controls, you may only KOS the people inside the Red Zone circle. Laws do not apply within the Red Zone circle. You may only kill within the red zone; you cannot be at any other distance. (Refer 4.13)',
          'Bases cannot be built to encase or block off a Territory Flag. All flags must be accessible even to the public. The flags should not be accessible to the occupants of the base from the inside.',
        ],
      },
      {
        number: '4.13',
        title: 'Red Zones',
        paragraphs: [
          "In a Red Zone, you must be within the zone in order to KOS other players inside the Red Zone. If you are within the red zone you may not shoot at players outside of the red zone - If you are outside of the red zone you must wait until you are inside to shoot at others inside the red zone. You may not break NLR to come back to kill those who are capturing your flag or capturing the care package in the Red Zone. You cannot shoot into the Red Zone either, only within the circle. Upon entering the circle, even if you leave you are still vulnerable to be KOS'd for the next minute this must be at a reasonable distance.",
        ],
      },
      {
        number: '4.14',
        title: 'Defending Other Players',
        paragraphs: [
          'Outside of raids, you may not initiate combat with or kill somebody who has initiated combat with, killed, or been attacked by another player. There are only two exceptions to this rule; the first exception being you are in a party and basing with the player involved in the combat. Players are permitted to defend other players within their party without the use of adverts.',
          "The second exception being the use of adverts. You may defend another player that is in your gang and is involved in an RP situation with you after adverting 'Friend Defence'. This is not valid if the player involved in a combat is not in your gang, or if a staff member deems the reason to be invalid. Failure to comply with the above will render the kill 'RDM'.",
          'Players are permitted to defend other players within their party without the use of adverts.',
          'You may not defend your party member if that party member initiated the RP event. This includes, but is not limited to, muggings, kidnappings, robberies, and assaults.',
          'This restriction does not apply to raids. Defending a party member during a raid is governed by the raid rules.',
          "Defending a party member under this rule is not considered countering and is exempt from the advert requirements of Rule 4.9.'",
        ],
      },
      {
        number: '4.15',
        title: 'Dynamic Event Zones',
        paragraphs: [
          'Dynamic Event zones, such as the ones created by Turf Wars or Nuclear Warhead Defusal, may be any colour but will be marked with a ping that is visible through walls. These zones act exactly the same as a red zone, allowing you to kill any players that are in the zone if you are also inside the zone.\nTurf War circles are treated like Territory flags. You may not leave the circle for any reason, as doing so will make you immune from incoming damage from those inside the circle. Leaving the circle after instigating combat will result in a warning for the first time; after that will result in a week ban.',
          'Drugs must not be used during these events.',
        ],
      },
    ],
  },
];
