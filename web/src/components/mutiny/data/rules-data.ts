export interface ServerRuleItem {
  number: string;
  title: string;
  paragraphs: string[];
  subsections?: ServerRuleItem[];
}

export interface ServerRuleSection {
  sectionNumber: number;
  title: string;
  description?: string;
  rules: ServerRuleItem[];
  locations?: string[];
}

export const SERVER_RULES_META = {
  intro: 'Everyone who plays on MUTINY is expected to know and follow these rules. Staff may interpret them to ensure a fair outcome and have the final say in every situation. If you are ever unsure, ask a member of staff.',
  lastUpdated: 'Last updated Oct 5, 2026 by Treatment',
  summary: '81 rules across 8 sections',
};

export const SERVER_RULE_SECTIONS: ServerRuleSection[] = [
  {
    sectionNumber: 1,
    title: 'Community Rules & Guidelines',
    rules: [
      {
        number: '1.1',
        title: 'Conduct',
        paragraphs: [
          'MUTINY Roleplay does not tolerate discrimination, bullying or harassment in any form. Ethnic slurs, bigotry, etc. and similar are zero tolerance towards anyone, both within Mutiny and individuals in other communities. Political and religious debates/discussions fall under this as well. Flags also fall under this rule, whether country flags or flags in general. Lying to staff and malicious impersonation of individuals also fall under this rule. Falsifying evidence also falls under this rule if it is designed to harm others.',
          'Any and all content that is deemed 18+ on our server is strictly forbidden. You will be warned only once before a one-year ban is enforced. This applies to radios, media /screens, and music/sounds played through the microphone.',
        ],
      },
      {
        number: '1.2',
        title: 'Advertisement',
        paragraphs: [
          'The advertisement of other communities (Game Servers, Discords, or Forums) that are not affiliated with Mutiny will result in a permanent ban. This applies to in-game and in Discord.',
        ],
      },
      {
        number: '1.3',
        title: 'Exploiting & Third-party software',
        paragraphs: [
          'The use of any exploits, third-party software, or console commands in order to gain some sort of advantage; an auto-clicker, movement macro, or any other third-party programs to stimulate movement, an action or etc. is not allowed.',
        ],
      },
      {
        number: '1.4',
        title: 'Alternative Account Usage',
        paragraphs: [
          'The usage of Alternative Accounts to actively avoid punishments or to gain any unfair advantage over any other player is strictly prohibited. Players found using multiple accounts for these reasons will run the risk of their alternative account being banned permanently and their main account eco-wiped completely.',
        ],
      },
      {
        number: '1.5',
        title: 'Real-life trading',
        paragraphs: [
          'The trading of in-game currency, entities, VIP status etc, for real life money or items will result in a permanent ban. You may sell items from the MUTINY web-store ( mutiny.tebex.io ) in exchange for in-game currency.',
        ],
      },
      {
        number: '1.6',
        title: 'English',
        paragraphs: [
          'Mutiny is an English-speaking community. Please stick to speaking English within OOC chat, in-game Voice Chat, and Discord.',
        ],
      },
      {
        number: '1.7',
        title: 'Compliance',
        paragraphs: [
          'The Staff may interpret the rules to ensure a fair outcome for all involved. If you have a complaint or feel you were treated unreasonably by a member of staff, please make a staff report on the Discord. Please do not backseat or try to administrate and attempt to take matters into your own hands. Furthermore, the member of staff has the final say and any decision is absolute - unless appealed on the Discord.',
        ],
      },
      {
        number: '1.8',
        title: 'Refunds',
        paragraphs: [
          'All refunds will be reviewed by a Senior Moderator or above and they will decide on a case-by-case basis if the refund is warranted. However, we do not compensate/refund for client-related crashes. We can refund for unexpected server-wide crashes and forced downtime.',
        ],
      },
    ],
  },
  {
    sectionNumber: 2,
    title: 'General Rules',
    rules: [
      {
        number: '2.1',
        title: 'RDM (Random Death Match)',
        paragraphs: [
          'RDM is the unprovoked act of killing or attempting to kill another player.',
          'You may only kill another player within reason i.e. raiding, after warning someone twice, etc.',
          'KOS applies for these following examples; your text screen for a base/shop states a reason for KOS, you catch someone clearly pickpocketing you or a terrorist has just adverted terror.',
          'Crossfire and Misclick are not valid reasons for you killing someone, you are fully responsible for the bullets that you fire. RDM still applies even if nobody reports you.',
        ],
      },
      {
        number: '2.2',
        title: 'NLR (New Life Rule)',
        paragraphs: [
          'After you die you must forget everything from your previous life, with the exception of friends, where you live, occupation and money.',
          'You cannot however remember who killed you or was involved in your death, the reason and place of death.',
          'When a player is arrested and pays bail or is unarrested for any reason; players are considered to have a "new life" and the RP situation is over. Therefore players may return to the place of arrest but may not continue any RP situation that led to their arrest.',
          'Switching jobs at any point and retaining any information from your previous employment is a violation of this rule.',
          'You must not return to the same situation or place you died for 3 minutes. You may not return to your base unless the raider has adverted over, or the raider has died and 3 minutes has passed. dying in public allows them to return to the location but not the situation.',
          'Exemptions to this rule:\nAlthough Sewer Dwellers do not have NLR while in the Sewers. Sewer Dwellers do have NLR if they are killed inside a base or trigger any entities that can be seen as starting a raid.',
          'Oil Refiners do not have NLR while killed in their mining area; they still must follow normal rules when outside, for example, when going to sell.',
          'Being killed in a valid terror attack, the RP scene is considered instantly over and you may return instantly.',
        ],
      },
      {
        number: '2.3',
        title: 'Realism',
        paragraphs: [
          'You must always act appropriately to your job and role in the server i.e. if you are playing as a Gun Dealer you must set up a shop and sell guns, a gangster cannot enforce Government law etc. Custom Class Player Models do not contribute towards this rule. You should attempt to preserve your life and act as if you cannot just respawn, including changing jobs or killing yourself midway through a situation. You also may not switch jobs just to raid and then switch back. This is considered FailRP. An example of this would be switching to a police job using the battering ram to enter a base as a raid and once finished with the raid, switch back to your original job.',
        ],
      },
      {
        number: '2.4',
        title: 'Spawn',
        paragraphs: [
          'Spawn is the large area you see when you first load into the server, spawn expands until after the two large tunnels you see on the left, right hand side and including the small tunnel that leads to the fountain. “Spawn Ends Here” text-screen is an indicator of where the tunnels are; you can not RP until past these tunnels. This means any entities such as Gunshelves, Casino Machines, Fruit Slicer Carts etc. cannot be placed anywhere within the boundaries as stated. All other rules still apply within this area.',
        ],
      },
      {
        number: '2.5',
        title: 'Props',
        paragraphs: [
          'You may not use props to gain an unfair advantage in any way i.e. propclimbing/propblocking. You may also not block off NPCs, server entities, or etc. with the use of Props. Only 1 person may use their prop count per base.',
        ],
      },
      {
        number: '2.6',
        title: 'Casino',
        paragraphs: [
          'Casino Managers must own a building or have a man-made structure where they will place their Casino Machines down for Public use. This structure may not exceed itself onto the road. The structure props cannot block off any access to any building, or any doorways. Casino Machines cannot be purchased or privately owned by players. Therefore they cannot be inside another player’s base/building. Casinos owned by Casino Managers are a separate entity. Casino Managers cannot own a base and a Casino. They are to own either, not both.',
          'Therefore Casino Managers cannot be based with Criminals. Custom Class Owners with Casino Manager perk can place their machines inside their base but these machines need to be publicly accessible as stated above and cannot be placed after the base defences. The machines/tables that are placed by Custom Class cannot be played by the base users / party members / gang members even if the Machines/Tables are placed in other Casinos or placed publicly. No raidables are permitted inside the spawn casino.',
        ],
        subsections: [
          {
            number: '2.6.1',
            title: 'Custom Job Machines',
            paragraphs: [
              "Custom job owners can give their casino machines to another casino while having a separate base, however they cannot gamble at the casino their machine is placed in. Casinos can have a max of 3 people's machines inside (Including the owner).",
            ],
          },
        ],
      },
      {
        number: '2.7',
        title: 'Personal Entities',
        paragraphs: [
          "You may not sell-on, donate or trade your VIP and above printers, bots and entities for in-game money. In addition to this, ALL bots are non-tradeable/sellable. All entities must be accessible via basic standards of a raid; they cannot be hidden or placed out of reach. You may also not use other players' weed creation entities (excluding weed bricks), meth creation entities (excluding meth crates).",
        ],
        subsections: [
          {
            number: '2.7.1',
            title: 'Police CC',
            paragraphs: [
              'Police Department are allowed to have printers but they must be stored in the Bank and only inside the Bank Vault area.',
            ],
          },
        ],
      },
      {
        number: '2.8',
        title: 'Weapon Checks & Arrests/Warrants',
        paragraphs: [
          'Government may not randomly weapon-check a player on private property i.e a base/house/shop etc. without a valid warrant. However, in Public, the Government can weapon check if you are found to be breaking any of the perma-laws or laws set by the Mayor or within a checkpoint that is stationed outside of the PD. You may not arrest or warrant unless they’ve broken any laws or perma-laws set out by the Mayor at the time. You need reasonable suspicion that contraband exists.',
        ],
      },
      {
        number: '2.9',
        title: 'Fear RP',
        paragraphs: [
          "You must follow 'Fear RP' when being mugged or kidnapped, meaning if a mugger/kidnapper has a gun pointed at you and you are at a disadvantage, you must not fight back or run away. If you have friends with you and outnumber the mugger/kidnapper, you may fight back. If you are already holding a gun before the roleplay event takes place you may fight back. FearRP is void in the following circumstances; a shot is fired, damage is done to the victim/attacker or the event is countered.",
        ],
      },
      {
        number: '2.10',
        title: 'Mayor, The Laws, PD, and Lockdown',
        paragraphs: [
          'The Mayor may create any law within reason. Unreasonable laws include:',
          'Laws that encourage rule-breaking or contradict perma-laws. Laws that are extremely unrealistic and unavoidable, these are seen as loopholes to RDA. For example, it is unrealistic to enforce jaywalking laws as the map is walkable and does not have vehicle traffic. Also, laws similar to disrespect of police are invalid, as you cannot decide what disrespect is and what is not.',
          'Laws related to weapons have to be specific and no effect inside and on private property. Players with a Weapon licence are not affected by weapon laws.',
          'Laws cannot be strictly KOS and must encourage an attempt to arrest. If the individual is resisting non-violently then the use of the Taser is permitted. An officer should only return fire or use lethal force when the individual is violently resisting arrest.',
          'Laws regarding Movement SWEPs (e.g., Rocket Boots, Climb SWEP, and Spiderman Gun) apply equally to all players, including Civil Protection. If such a law is active, Civil Protection is prohibited from using these tools, and violating this rule will result in a FailRP warning.\nIf criminals are caught using Movement SWEP tools, then Civil Protection is permitted to use them as well in response.',
          "Laws regarding items must also be followed by cops, for example 'Vapes AOS' cops must not use vapes or it is classed as FailRP.",
          'Additionally, the Mayor has the authority to outlaw the use of lightsabers, but only when the lightsaber is equipped in a player’s hands. Lightsabers cannot be unequipped and are considered a permanent part of the character’s player model.',
          'You may also not limit any specific jobs i.e. You may not make Crypto Mining illegal or Gambling illegal, as it is the sole purpose of those intended jobs. This also applies to laws targeting players.',
          'The Mayor must have valid RP reasons to fire any member of his police force.',
          "Laws must follow the rules, especially 1.1 Conduct. The Mayor can only initiate a lockdown with a valid roleplay reason and cannot be random, for example, if the PD is being raided, Attempts on the mayor's life, terrorism on the PD etc. These reasons must be adverted. This may only last up to 10 minutes with a cooldown of 10 minutes after the lockdown has ended. During Lockdown, the PD jobs must give a verbal / voice warning people to go inside. During Lockdown, Civil Protection cannot arrest players who are leaving the Spawn; they must pass through either the small or large tunnel at Spawn before they can be given a warning to get inside. If they do not comply within 5 seconds then they may be arrested. If met with violence, then the PD may use their weapons. However, the Mayor may essentially create any laws they wish as long as they do not encourage the breaking of rules or contradict perma-laws (they can make weed legal but define the legality of it for personal use only).",
        ],
        subsections: [
          {
            number: '2.10.1',
            title: 'PD Defences',
            paragraphs: [
              "Mayors must authorise the Government to build inside and around the Police building. The lobby must be publicly accessible and beyond that can be used for defences. This means you cannot use any other entrance but the main lobby area. All Government Officials, TSF, Mayor should be on the keypads at all times. The Mayor can also ask PD to remove a building/defences if he requests. The Mayor is the only person allowed to build inside the Mayor's office.",
            ],
          },
        ],
      },
      {
        number: '2.11',
        title: 'Scamming',
        paragraphs: [
          'Scamming is defined as intentionally mis-fulfilling an agreed trade between two players when one side has already provided their goods or services. Scamming is not allowed and will result in a Trade or Server ban. This covers Weapons, Skins, Knives, CC Credits and DarkRP Ranks.',
          'You are at your own risk if you choose to borrow or loan someone your own weapon, skin, or knife. Players are required to use the trading system in !unbox when trading any items. This is because all trades are logged, and cases can be easily resolved. Trades that violate any other Server rule will not get any protection from this rule.',
          'Attempting to hide any of your prices on a gun shelf will result in an Economy wipe and a blacklist from all gun dealer jobs.',
        ],
      },
      {
        number: '2.12',
        title: 'Stealing',
        paragraphs: [
          'You may advert Steal if you witness a PD Raid, Bank Raid, or a Normal Raid.',
          'When adverting Steal towards a Meth Cook or Weed Grower - you need to have seen the product they are "carrying" beforehand. Stealing without having the RP reason to do so will grant you a warning. We urge all Cooks & Growers to use clipping software and provide evidence should this issue ever escalate.',
        ],
      },
      {
        number: '2.13',
        title: 'Mayor Immunity',
        paragraphs: [
          'You cannot raid the PD or kill the Mayor up to 5 minutes after one has been elected. If you happen to be raiding and a new Mayor is elected, the Mayor is immune for the duration of the raid and cannot participate.',
        ],
      },
    ],
  },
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
  {
    sectionNumber: 5,
    title: 'The Purge',
    rules: [
      {
        number: '5.1',
        title: 'Purge',
        paragraphs: [
          'During the purge, you can RDM and do any RP event without advertisement. NLR does not apply during this time.',
        ],
      },
      {
        number: '5.2',
        title: 'Government',
        paragraphs: [
          'Government jobs may partake in the purge but cannot uphold the law i.e. arresting or tasing people.',
        ],
      },
      {
        number: '5.3',
        title: 'Drugs',
        paragraphs: [
          'Drugs must not be used during purge.',
        ],
      },
    ],
  },
  {
    sectionNumber: 6,
    title: 'Job Rules',
    rules: [
      {
        number: '6.1',
        title: 'Hobos',
        paragraphs: [
          'Hobo & Hobo King - You may not own property but may own a firearm to protect yourself. During a lockdown you must return to your begging area: Your begging area is where your tip jar is placed. During lockdown, you may not move your tip jar.',
        ],
      },
      {
        number: '6.2',
        title: 'Hackers',
        paragraphs: [
          'There can be only one player playing as the Hacker job per base/party.',
        ],
      },
      {
        number: '6.3',
        title: 'Merchants',
        paragraphs: [
          'As a legal merchant, your role is to sell items to the public; you must not refuse to sell weapons to anyone without a viable reason. Anyone caught supplying themselves with their own goods (Self-Supplying) could have their inventories wiped. This applies to all jobs that create/sell legal items.',
          'Also you may break the law by having money printers, You also may own property and can use legal weapons.',
        ],
        subsections: [
          {
            number: '6.3.1',
            title: 'Illegal Merchants',
            paragraphs: [
              'Playing as an illegal merchant (black market dealer/drug dealer) your role is to sell items to fellow criminals; this must be done in a building to prevent the Government arresting you and fellow criminals. Failure to hide your sales may result in a FailRP warning or the shelves to be deleted.',
            ],
          },
        ],
      },
      {
        number: '6.4',
        title: 'Drug Dealers',
        paragraphs: [
          'As a Drug Dealer, your job is to sell your products to the masses. You may own property but only to sell your products hidden away from the Government.',
        ],
      },
      {
        number: '6.5',
        title: 'Police/Government',
        paragraphs: [
          'In the Government, your role is to protect the general public from crime and to contain the law. You must follow your orders given by higher officials (e.g. SWAT Leader/Police Chief/Mayor). You can build the police HQ and/or a checkpoint ensuring it has access to all government staff. You may not unarrest any person(s) in jail without a viable reason. You are encouraged to try to arrest criminals before killing them, however, this is not always viable in situations where your life/others is in danger i.e. you witnessed a violent crime, a criminal has a gun pointed at you etc.',
        ],
      },
      {
        number: '6.6',
        title: 'Hotel Manager',
        paragraphs: [
          'The hotel manager can only build within the hotel by the fountain. The hotel owner must allow all players to occupy and show no bias towards any gang or party and must also not be in the same gang or party of any occupants. In order to raid a single hotel room a raider must not go through more than 6 keypads. This is divided up into 3 keypads placed by the Hotel Owner defending the main building and a maximum of 3 keypads per room. Which means each room, as long as it is owned by a different occupant, may have their own set of 3 keypads. The lobby (near the NPC) should be used as the main entrance to the hotel, this means the rooftop cannot be used as an entrance.',
        ],
      },
      {
        number: '6.7',
        title: 'Selling Jobs',
        paragraphs: [
          'You may not sell your job slot to another player; this is considered FailRP.',
        ],
      },
      {
        number: '6.8',
        title: 'Disguises',
        paragraphs: [
          'It will be considered FailRP to use disguises for the following: Disguising as a government job to raid the PD and or bank.',
        ],
      },
      {
        number: '6.9',
        title: 'Street Vender(s) and Performer(s)',
        paragraphs: [
          'During a lockdown, the Street Performer must return to their performing area. They do not have to go inside a building. Street Venders must also return to their place of business i.e. fruit slicer goes back to their cart. However, all vendors must cease activity and cannot perform their job until lockdown is over.',
        ],
      },
      {
        number: '6.12',
        title: 'Sewer Dwellers',
        paragraphs: [
          'Sewer Dwellers are KOS to all and may KOS all. They may only go above ground during a purge. Sewer Dwellers cannot affiliate with, cooperate with, or assist any other job.',
        ],
      },
      {
        number: '6.13',
        title: 'Oil Refiners',
        paragraphs: [
          'Oil Refiners may create a space on the beach to protect themselves but they must not take up the entire beach or a large area that takes up all the Oil spots on the beach. If keypads are added to the created structure, then the keypad must allow all Oil Refiners in and out on both keypads.',
        ],
      },
      {
        number: '6.14',
        title: 'Spies',
        paragraphs: [
          'It is not considered RDM if a Government member kills a Spy disguised as another role who is breaking an active law.',
        ],
      },
      {
        number: '6.15',
        title: 'Miner Safezone',
        paragraphs: [
          'Inside the miner safezones you can build to protect your area, this should be accessible to other miners who want to use the area. Buildings are not allowed to have printers or money making entities. These buildings are not raidable as per 4.8 pointless raids.',
        ],
      },
    ],
  },
  {
    sectionNumber: 7,
    title: 'Custom Class Rules',
    rules: [
      {
        number: '7.1',
        title: 'Models',
        paragraphs: [
          'Models must be humanoid in size and shape; the models cannot be any form of animal/creature or an entity. They also cannot be full blackout, whiteout or any colour that can blend into surroundings, see-through, or disorienting in any way. Models must be easy on the eyes so everyone can see them in raids and base defences. All models must allow the player’s name and job title to be visible at all times. Models must comply with 1.1 Conduct as well, this includes politics, flags, or religion; models found in breach will have their classes disabled until the model is changed to a suitable model.',
          'All models should be adult. Models cannot have excessively large body parts such as breasts or buttocks, and these models should not have any sort of physics applied to them. The models over clothing must be sufficient enough so that at no point on a character, or character animation (i.e. sitting down), their underwear is exposed.',
          'All models and job titles must not copy any government job models that are currently used for pre-existing jobs within the server i.e. TSF, Police Officer, etc.',
        ],
      },
      {
        number: '7.2',
        title: 'Names',
        paragraphs: [
          'Names of Custom Classes must not be the same as other Custom Classes or default jobs, examples of this are “Citizen” “Police Chief” “SWAT” etc. or being similar.',
        ],
      },
      {
        number: '7.3',
        title: 'Custom Class Strikes',
        paragraphs: [
          'Custom Classes are subject to a 3-strike basis. These strikes will be handled by the Management Team and above. These strikes will be given out depending on the violation of the rules. The Custom Class Owner may appeal these by contacting the Management Team in a Discord ticket. If you do reach 3 strikes on your custom class, the class owner must create a ticket within Discord to explain why the class was disabled.',
        ],
      },
      {
        number: '7.4',
        title: 'Permanent Bans and Custom Class',
        paragraphs: [
          'If a Player own a Custom Job and receive a permanent ban, the class will remain active however if it goes into inactivity after 30 days, the class will be disabled and will not be re-enabled for any reason unless the Owner is unbanned.',
        ],
      },
      {
        number: '7.5',
        title: 'Custom Class Slot Trading',
        paragraphs: [
          'Players may sell slots on their custom classes for in-game items such as in-game money, in-game weapons or mutiny shop items as long as the trade does not violate any other rules. Before removing anything from your CC all parties on the job must agree before the changes are made.',
        ],
      },
    ],
  },
  {
    sectionNumber: 8,
    title: 'Whitelisted Free-build Locations',
    description:
      'The following locations are the only areas where free-building is permitted outside of a purchasable property. All other building rules still apply within them.',
    rules: [],
    locations: [
      'Beach Island',
      'Beach Pier',
      'Sunken Lot',
      '“Atlantic” Lot',
      'Subway Tunnel',
    ],
  },
];
