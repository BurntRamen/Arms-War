const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 4173;
const PUBLIC_DIR = path.join(__dirname, "public");
const STARTING_GOLD = 10;
const MAX_FIGHT_BET = 5;
const MAX_PLAYERS = 4;
const SOCIAL_DATA_FILE = process.env.ARMS_WAR_DATA_FILE || path.join(__dirname, "data", "arms-war-db.json");

const rooms = new Map();
const profiles = new Map();
const messages = [];
const roomStreams = new Map();
const sessions = new Map();

const CAMPAIGN_CHAPTERS = {
  rumin: [
    { id: "brothers-of-rumie", title: "Brothers of Rumie", opponentFactionId: "frumo", opponentName: "Remex, Wall Captain", briefing: "Rumie is still a promise between brothers. Prove the empire begins with discipline, roads, and the first defended market." },
    { id: "senate-of-debt", title: "Senate of Debt", opponentFactionId: "bizi", opponentName: "Severan's Coin Engine", briefing: "The Republic's books are poisoned. Break the machinery of debt before it owns the legions." },
    { id: "the-gaulic-road", title: "The Gaulic Road", opponentFactionId: "sheen", opponentName: "Vercan of the Living Wood", briefing: "Northern forests close around the frontier. Open the road and bring Rumie's standards home." },
    { id: "ides-of-the-jewel", title: "Ides of the Jewel", opponentFactionId: "rumin", opponentName: "Brutus, Last Republican", briefing: "The Jewel has become a crown. Survive the final argument over what Rumie was meant to be." }
  ],
  sheen: [
    { id: "iron-roots", title: "Iron Roots", opponentFactionId: "bizi", opponentName: "Emperor Blackthorn", briefing: "Iron outposts drink the forest dry. Teach the first rebellion how roots break chains." },
    { id: "beli-awakens", title: "Beli Awakens", opponentFactionId: "rumin", opponentName: "Imperial Surveyors", briefing: "The living city must prove it is more than a refuge. Defend Beli while its roots are still young." },
    { id: "thorned-crown", title: "Thorned Crown", opponentFactionId: "sheen", opponentName: "Tang, Crown of Thorns", briefing: "Reform has become command. Face the crown before the forest forgets how to breathe." },
    { id: "green-era", title: "Green Era", opponentFactionId: "frumo", opponentName: "Tide Raiders of Ristus", briefing: "After civil war, renewal is fragile. Protect the Root Network from raiders chasing soft borders." }
  ],
  frumo: [
    { id: "tax-of-tides", title: "Tax of Tides", opponentFactionId: "rumin", opponentName: "Royal Tax Fleet", briefing: "King Ludvik's collectors empty every harbor. Turn grievance into open water." },
    { id: "silver-shoals", title: "Silver Shoals", opponentFactionId: "bizi", opponentName: "The Lockwork Fortress", briefing: "A treasure fortress anchors the old order. Break it before the revolution runs out of powder." },
    { id: "lord-commander", title: "Lord Commander", opponentFactionId: "frumo", opponentName: "Council Rivals", briefing: "Polea saved the republic, and now the republic fears him. Win command without losing the tide." },
    { id: "last-tide", title: "Last Tide", opponentFactionId: "sheen", opponentName: "The Green Blockade", briefing: "The empire's fleets return wounded. One last battle decides whether command or council survives." }
  ],
  bizi: [
    { id: "kharons-vision", title: "Kharon's Vision", opponentFactionId: "rumin", opponentName: "Maxor the Usurper", briefing: "A city of gears begins with one impossible vision. Defeat the usurper at Iron River." },
    { id: "riot-of-sparks", title: "Riot of Sparks", opponentFactionId: "frumo", opponentName: "Factory Rioters", briefing: "Constanti burns from within. Restore order without letting progress become ash." },
    { id: "the-schism", title: "The Schism", opponentFactionId: "sheen", opponentName: "Archon Severus", briefing: "Faith fractures into competing machines. Hold the center before certainty tears the city apart." },
    { id: "last-gear", title: "Last Gear", opponentFactionId: "bizi", opponentName: "The Iron Sultan", briefing: "The engines fail and the Titans are silent. Defend the last gear so Bizi knowledge survives." }
  ]
};

const CAMPAIGN_OPPONENT_PROFILES = {
  "brothers-of-rumie": {
    commander: {
      name: "Remex, Wall Captain",
      image: "/assets/factions/frumo-commander.jpg",
      text: "Wall Captain: Remex turns the first lane into a shield wall."
    },
    city: {
      name: "First Market Palisade",
      image: "/assets/factions/frumo-city.jpg",
      text: "Campaign rule: Remex's lane 1 card gets +2 value."
    },
    rule: "Lane 1 gets +2.",
    effect: "remex"
  },
  "senate-of-debt": {
    commander: {
      name: "Severan's Coin Engine",
      image: "/assets/factions/bizi-commander.jpg",
      text: "Debt Engine: Severan makes gold itself into pressure."
    },
    city: {
      name: "Poisoned Ledger House",
      image: "/assets/factions/bizi-city.jpg",
      text: "Campaign rule: Severan's cards get +1 while Severan has 8+ gold, or +2 at 12+ gold."
    },
    rule: "+1 with 8+ gold, +2 with 12+ gold.",
    effect: "severan"
  },
  "the-gaulic-road": {
    commander: {
      name: "Vercan of the Living Wood",
      image: "/assets/factions/sheen-commander.jpg",
      text: "Living Wood: Vercan fights hardest from the dark of the road."
    },
    city: {
      name: "Closing Northern Forest",
      image: "/assets/factions/sheen-city.jpg",
      text: "Campaign rule: Vercan's spades and clubs get +2 value."
    },
    rule: "Spades and clubs get +2.",
    effect: "vercan"
  },
  "ides-of-the-jewel": {
    commander: {
      name: "Brutus, Last Republican",
      image: "/assets/factions/rumin-commander.jpg",
      text: "Last Republican: Brutus turns weak lanes into political traps."
    },
    city: {
      name: "The Senate Floor",
      image: "/assets/factions/rumin-city.jpg",
      text: "Campaign rule: Brutus's cards with value 7 or less get +3 value."
    },
    rule: "Cards with value 7 or less get +3.",
    effect: "brutus"
  },
  "iron-roots": {
    commander: {
      name: "Emperor Blackthorn",
      image: "/assets/factions/bizi-commander.jpg",
      text: "Iron Roots: Blackthorn rewards force, fire, and red-suited pressure."
    },
    city: {
      name: "Iron Outpost Line",
      image: "/assets/factions/bizi-city.jpg",
      text: "Campaign rule: Blackthorn's hearts and diamonds get +2 value."
    },
    rule: "Hearts and diamonds get +2.",
    effect: "blackthorn"
  },
  "beli-awakens": {
    commander: {
      name: "Imperial Surveyors",
      image: "/assets/factions/rumin-commander.jpg",
      text: "Survey Grid: The surveyors are strongest when responding to your turn."
    },
    city: {
      name: "Staked Survey Camp",
      image: "/assets/factions/rumin-city.jpg",
      text: "Campaign rule: Surveyor cards get +2 while they do not have initiative."
    },
    rule: "+2 while defending.",
    effect: "surveyors"
  },
  "thorned-crown": {
    commander: {
      name: "Tang, Crown of Thorns",
      image: "/assets/factions/sheen-commander.jpg",
      text: "Thorned Crown: Tang reinforces the strongest lane."
    },
    city: {
      name: "Crownroot Court",
      image: "/assets/factions/sheen-city.jpg",
      text: "Campaign rule: Tang's highest-value card gets +2 value."
    },
    rule: "Highest card gets +2.",
    effect: "tang"
  },
  "green-era": {
    commander: {
      name: "Tide Raiders of Ristus",
      image: "/assets/factions/frumo-commander.jpg",
      text: "Raider Wake: Ristus raiders punish predictable sequences."
    },
    city: {
      name: "Soft Border Shoals",
      image: "/assets/factions/frumo-city.jpg",
      text: "Campaign rule: Consecutive raider cards get an extra +1 value."
    },
    rule: "Consecutive cards get an extra +1.",
    effect: "raiders"
  },
  "tax-of-tides": {
    commander: {
      name: "Royal Tax Fleet",
      image: "/assets/factions/rumin-commander.jpg",
      text: "Harbor Levy: The tax fleet grows stronger as it hoards gold."
    },
    city: {
      name: "Collector's Harbor",
      image: "/assets/factions/rumin-city.jpg",
      text: "Campaign rule: Tax Fleet cards get +1 for every 5 gold the fleet has, up to +3."
    },
    rule: "+1 per 5 gold, max +3.",
    effect: "taxFleet"
  },
  "silver-shoals": {
    commander: {
      name: "The Lockwork Fortress",
      image: "/assets/factions/bizi-commander.jpg",
      text: "Locked Center: The fortress anchors the middle lane."
    },
    city: {
      name: "Silver Shoals Bastion",
      image: "/assets/factions/bizi-city.jpg",
      text: "Campaign rule: The fortress's lane 2 card gets +3 value."
    },
    rule: "Lane 2 gets +3.",
    effect: "lockwork"
  },
  "lord-commander": {
    commander: {
      name: "Council Rivals",
      image: "/assets/factions/frumo-commander.jpg",
      text: "Divided Council: The rivals are strongest when every suit has a voice."
    },
    city: {
      name: "Council Chamber of Polea",
      image: "/assets/factions/frumo-city.jpg",
      text: "Campaign rule: If the rivals have three different suits, all their cards get +1 value."
    },
    rule: "Three suits gives all cards +1.",
    effect: "council"
  },
  "last-tide": {
    commander: {
      name: "The Green Blockade",
      image: "/assets/factions/sheen-commander.jpg",
      text: "Blockade Line: The blockade guards the far lane."
    },
    city: {
      name: "Root-Closed Harbor",
      image: "/assets/factions/sheen-city.jpg",
      text: "Campaign rule: The blockade's lane 3 card gets +2 value."
    },
    rule: "Lane 3 gets +2.",
    effect: "blockade"
  },
  "kharons-vision": {
    commander: {
      name: "Maxor the Usurper",
      image: "/assets/factions/rumin-commander.jpg",
      text: "Usurper's Claim: Maxor leans on court cards and old authority."
    },
    city: {
      name: "Iron River Court",
      image: "/assets/factions/rumin-city.jpg",
      text: "Campaign rule: Maxor's Jacks, Queens, Kings, and Aces get +2 value."
    },
    rule: "Face cards and Aces get +2.",
    effect: "maxor"
  },
  "riot-of-sparks": {
    commander: {
      name: "Factory Rioters",
      image: "/assets/factions/frumo-commander.jpg",
      text: "Riot Rhythm: The rioters surge on odd-numbered cards."
    },
    city: {
      name: "Burning Factory Row",
      image: "/assets/factions/frumo-city.jpg",
      text: "Campaign rule: Odd-value rioter cards get +2 value."
    },
    rule: "Odd-value cards get +2.",
    effect: "rioters"
  },
  "the-schism": {
    commander: {
      name: "Archon Severus",
      image: "/assets/factions/sheen-commander.jpg",
      text: "Schism Rite: Severus empowers red-suited doctrine."
    },
    city: {
      name: "Schism Cathedral",
      image: "/assets/factions/sheen-city.jpg",
      text: "Campaign rule: Severus's hearts and diamonds get +2 value."
    },
    rule: "Hearts and diamonds get +2.",
    effect: "severus"
  },
  "last-gear": {
    commander: {
      name: "The Iron Sultan",
      image: "/assets/factions/bizi-commander.jpg",
      text: "Final Engine: The Sultan converts technology into raw lane strength."
    },
    city: {
      name: "The Last Gear",
      image: "/assets/factions/bizi-city.jpg",
      text: "Campaign rule: Sultan cards get +1 value for each technology, up to +3."
    },
    rule: "+1 per technology, max +3.",
    effect: "ironSultan"
  }
};

const FACTIONS = {
  rumin: {
    id: "rumin",
    name: "Rumin",
    abilityFamily: "rumin",
    commander: {
      name: "Kaiser, the Jewel",
      image: "/assets/factions/rumin-commander.jpg",
      text: "Once per fight, target card you control gets +X until end of turn, where X is half the top card of your main deck, rounded down."
    },
    city: {
      name: "Rumie, City of the Empire",
      image: "/assets/factions/rumin-city.jpg",
      text: "Your cards of the same suit get +2 as long as you have 2 or more cards of that suit."
    }
  },
  sheen: {
    id: "sheen",
    name: "Sheen",
    abilityFamily: "sheen",
    commander: {
      name: "Munchu, the Eye",
      image: "/assets/factions/sheen-commander.jpg",
      text: "Once per fight, target card in play gets -X until end of turn, where X is half the top card of your main deck, rounded down."
    },
    city: {
      name: "Beli, Living City",
      image: "/assets/factions/sheen-city.jpg",
      text: "When you have initiative, your cards with value 10 or higher get +2 until end of turn."
    }
  },
  frumo: {
    id: "frumo",
    name: "Frumo",
    abilityFamily: "frumo",
    commander: {
      name: "Lord Captain Polea",
      image: "/assets/factions/frumo-commander.jpg",
      text: "Once per fight, swap two different cards you control. Cards that switched lanes this way get +1 until end of turn."
    },
    city: {
      name: "Ristus, Sunken City",
      image: "/assets/factions/frumo-city.jpg",
      text: "Your consecutive cards get +2."
    }
  },
  bizi: {
    id: "bizi",
    name: "Bizi",
    abilityFamily: "bizi",
    commander: {
      name: "Focus, Conductor of Progress",
      image: "/assets/factions/bizi-commander.jpg",
      text: "Whenever you play a card, put an acceleration counter on Focus. Remove an acceleration counter to give a card +1 base value."
    },
    city: {
      name: "Constanti, Technology Hub",
      image: "/assets/factions/bizi-city.jpg",
      text: "Your cards get +2 as long as they are three different suits."
    }
  }
};

const EXPANDED_FACTION_SPECS = [
  ["mekan", "Mekan", "Allegro, Celebrator of Life", "San Mikal, Burial Ground", "rumin"],
  ["jali", "Jali", "Watane", "Katana, Floating City", "frumo"],
  ["gracus", "Gracus", "Epicura, Voice of the Arena", "Athun, Coastline of Giants", "bizi"],
  ["indela", "Indela", "Katel, Magus Operandi", "Kashi, Academy of Omens", "sheen"],
  ["ingles", "Ingles", "Queen Victoria Ashbourne", "Ashbourne", "rumin"],
  ["mercaw", "Mercaw", "Gerrick Warclaw", "Accord Spire", "frumo"],
  ["mtano", "M'Tano", "Rainkeeper Amari", "Mawingu Terraces", "sheen"],
  ["russo", "Russo", "Warden Irina Volkov", "Novaya Hearth", "rumin"],
  ["khevar", "Khejari", "Pharaoh Atenkar", "Iru-Nemeth", "bizi"],
  ["vardun", "Varkyn", "Ulfrik Ironjaw", "Skeldheim", "rumin"],
  ["qhantari", "Qhantari", "Courier-General Amaru", "The High Storehouse", "bizi"],
  ["sahravi", "Sahravi", "Commander Naya", "Sahra Gate", "frumo"],
  ["intari", "Intari", "Sapa Intar", "Intiray", "sheen"],
  ["thalassari", "Thalassari", "King Hiramor", "Tyrassa", "frumo"],
  ["zynarth", "Zynarth", "Broodmother Zalara", "Brood Nest", "sheen"],
  ["astral-vanguard", "Astral Vanguard", "High Marshal Alden", "Vanguard Outpost", "bizi"],
  ["voltari", "Voltari", "Stormlord Veyra", "Voltara Skyhold", "bizi"],
  ["xendra", "XenDra", "Elias Varen, Final Conduit", "The Deep Currents", "sheen"],
  ["morphlings", "The Continuants", "Captain Ilyra Vale, Keeper of the First Shape", "The Refuge of Returning Light", "frumo"]
];

const FAMILY_COPY = {
  rumin: {
    commander: "Once per fight, reveal the top card of your main deck and give one of your cards half its value, rounded down.",
    city: "Your cards of the same suit get +2 while you have at least two cards of that suit."
  },
  sheen: {
    commander: "Once per fight, reveal the top card of your main deck and reduce any card by half its value, rounded down.",
    city: "While you have initiative, your cards with value 10 or higher get +2."
  },
  frumo: {
    commander: "Once per fight, swap two cards you control. Both cards get +1 for the fight.",
    city: "Your consecutive-value cards get +2."
  },
  bizi: {
    commander: "Playing cards builds acceleration. Once per fight, spend 1 acceleration to permanently improve one card by +1.",
    city: "When your three lanes show three different suits, your cards get +2."
  }
};

for (const [id, name, commanderName, cityName, abilityFamily] of EXPANDED_FACTION_SPECS) {
  const family = FACTIONS[abilityFamily];
  FACTIONS[id] = {
    id,
    name,
    abilityFamily,
    commander: { name: commanderName, image: family.commander.image, text: FAMILY_COPY[abilityFamily].commander },
    city: { name: cityName, image: family.city.image, text: FAMILY_COPY[abilityFamily].city }
  };
}

const FACTION_CARD_THEMES = {
  rumin: ["Legion", "Forum", "Aquila", "Road"], sheen: ["Thorn", "Bloom", "Canopy", "Root"],
  frumo: ["Corsair", "Tide", "Treasure", "Shoal"], bizi: ["Gear", "Spark", "Ledger", "Foundry"],
  mekan: ["Reveler", "Memory", "Gilding", "Procession"], jali: ["Revenant", "Reflection", "Sky-River", "Floating Court"],
  gracus: ["Arena", "Laurel", "Monument", "Coast Titan"], indela: ["Omen", "Concord", "Star Script", "Academy"],
  ingles: ["Crown Guard", "Charter", "Rail Writ", "Ashbourne Works"], mercaw: ["Warclaw", "Pact", "Treaty Gold", "Accord Spire"],
  mtano: ["Storm Heron", "Raincall", "Harvest", "Terrace"], russo: ["Snow Warden", "Hearth", "Redoubt", "Winter Works"],
  khevar: ["Jackal Guard", "Weighed Heart", "Sun-Barge", "Testament"], vardun: ["Huscarl", "Oath", "Rune Hoard", "Longship"],
  qhantari: ["Courier", "Balanced Scale", "Storehouse Bond", "Caravan"], sahravi: ["Dune Rider", "Cistern", "Caravan Gold", "Mirage"],
  intari: ["Condor Guard", "Invocation", "Sun Disc", "Mountain Shrine"], thalassari: ["Cedar Marine", "Purple Sail", "Harbor Contract", "Tidecraft"],
  zynarth: ["Brood Stalker", "Molting", "Nutrient", "Hive"], "astral-vanguard": ["Waygate Marine", "Concord", "Hybrid Signal", "Vanguard Post"],
  voltari: ["Process Servitor", "Protocol", "Transfer Array", "Optimization"], xendra: ["Fracture Shape", "Resonance", "Borrowed Aspect", "Impossible Geometry"],
  morphlings: ["Changed Vanguard", "Remembered Shape", "Refuge Graft", "Adaptation"]
};

const FACTION_CARD_MECHANICS = {
  rumin: ["formation", "initiative", "wealth", "sequence"], sheen: ["response", "high", "solitary", "low"],
  frumo: ["sequence", "flank", "wealth", "initiative"], bizi: ["diverse", "technology", "even", "center"],
  mekan: ["odd", "pair", "initiative", "high"], jali: ["response", "solitary", "pair", "flank"],
  gracus: ["high", "center", "initiative", "odd"], indela: ["diverse", "response", "pair", "even"],
  ingles: ["formation", "center", "technology", "high"], mercaw: ["pair", "sequence", "wealth", "response"],
  mtano: ["response", "sequence", "even", "flank"], russo: ["formation", "low", "center", "response"],
  khevar: ["pair", "high", "wealth", "solitary"], vardun: ["high", "initiative", "odd", "flank"],
  qhantari: ["wealth", "diverse", "pair", "even"], sahravi: ["flank", "response", "sequence", "solitary"],
  intari: ["diverse", "high", "initiative", "pair"], thalassari: ["sequence", "flank", "wealth", "even"],
  zynarth: ["formation", "low", "odd", "sequence"], "astral-vanguard": ["diverse", "pair", "initiative", "response"],
  voltari: ["technology", "even", "center", "diverse"], xendra: ["solitary", "response", "odd", "pair"],
  morphlings: ["low", "sequence", "solitary", "response"]
};

const CARD_EFFECT_TEXT = {
  formation: (amount) => `Formation — +${amount} while another friendly lane has this suit.`,
  initiative: (amount) => `Advance — +${amount} while you have initiative.`,
  response: (amount) => `Reprisal — +${amount} while an opponent has initiative.`,
  wealth: (amount) => `Investment — +${amount} while you have at least ${amount * 5} gold.`,
  technology: (amount) => `Engineered — +${amount} while you control at least ${amount} technology.`,
  sequence: (amount) => `Sequence — +${amount} while beside a consecutive-value card.`,
  diverse: (amount) => `Convergence — +${amount} when your three lanes show three suits.`,
  pair: (amount) => `Echo — +${amount} while another friendly lane has this rank.`,
  solitary: (amount) => `Independent — +${amount} if this is your only card of its suit.`,
  high: (amount) => `Ascendant — +${amount} if this card's value is 10 or higher.`,
  low: (amount) => `Underdog — +${amount} if this card's value is 7 or lower.`,
  odd: (amount) => `Odd Rhythm — +${amount} if this card has an odd value.`,
  even: (amount) => `Even Rhythm — +${amount} if this card has an even value.`,
  center: (amount) => `Anchor — +${amount} in the center lane.`,
  flank: (amount) => `Outflank — +${amount} in an outer lane.`
};

function cardEffectAmount(value) {
  if (value >= 13) return 3;
  if (value >= 8) return 2;
  return 1;
}

function applyFactionCardIdentity(player) {
  const faction = FACTIONS[player?.factionId];
  const themes = FACTION_CARD_THEMES[player?.factionId];
  if (!faction || !themes) return;
  const suitIndex = { S: 0, H: 1, D: 2, C: 3 };
  const mechanics = FACTION_CARD_MECHANICS[player.factionId];
  for (const card of [...(player.mainDeck || []), ...(player.sideDeck || []), ...(player.fightCards || []), ...(player.fightLanes || [])].filter(Boolean)) {
    const index = suitIndex[card.suit] ?? 0;
    const effectId = mechanics[index];
    const effectAmount = cardEffectAmount(card.value);
    card.factionId = faction.id;
    card.faction = faction.name;
    card.title = `${themes[index]} ${card.rank}`;
    card.effectId = effectId;
    card.effectAmount = effectAmount;
    card.ability = CARD_EFFECT_TEXT[effectId](effectAmount);
  }
}

function id(prefix = "") {
  return `${prefix}${crypto.randomBytes(5).toString("hex")}`;
}

function normalizeName(name) {
  return String(name || "Guest").replace(/[<>]/g, "").trim().slice(0, 24) || "Guest";
}

function profileKey(name) {
  return normalizeName(name).toLowerCase();
}

function normalizePassword(password) {
  return String(password || "").trim();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(normalizePassword(password), salt, 120000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function passwordMatches(profile, password) {
  if (!profile?.passwordHash || !profile?.passwordSalt) return false;
  const attempt = hashPassword(password, profile.passwordSalt);
  const saved = Buffer.from(profile.passwordHash, "hex");
  const submitted = Buffer.from(attempt.hash, "hex");
  return saved.length === submitted.length && crypto.timingSafeEqual(saved, submitted);
}

function issueSession(profile) {
  const token = id("acct_");
  profile.sessions.add(token);
  sessions.set(token, profileKey(profile.name));
  return token;
}

function getSessionProfile(token) {
  const key = sessions.get(String(token || ""));
  return key ? profiles.get(key) || null : null;
}

function getProfile(name, options = {}) {
  const displayName = normalizeName(name);
  const key = profileKey(displayName);
  if (!profiles.has(key)) {
    if (options.existingOnly) return null;
    profiles.set(key, {
      name: displayName,
      wins: 0,
      games: 0,
      friends: new Set(),
      sessions: new Set(),
      passwordSalt: "",
      passwordHash: ""
    });
  }
  const profile = profiles.get(key);
  if (profile.name !== displayName) profile.name = displayName;
  return profile;
}

function requireAccount(body) {
  const profile = getSessionProfile(body.accountToken);
  if (!profile) throw new Error("Please log in first.");
  return profile;
}

function serializeProfile(profile) {
  return {
    name: profile.name,
    wins: profile.wins,
    games: profile.games,
    friends: [...profile.friends].map((friendKey) => profiles.get(friendKey)?.name || friendKey),
    savedAccount: Boolean(profile.passwordHash)
  };
}

function loadSocialData() {
  if (!SOCIAL_DATA_FILE) return;
  try {
    if (!fs.existsSync(SOCIAL_DATA_FILE)) return;
    const saved = JSON.parse(fs.readFileSync(SOCIAL_DATA_FILE, "utf8"));
    for (const item of saved.profiles || []) {
      const profile = {
        name: normalizeName(item.name),
        wins: Number(item.wins) || 0,
        games: Number(item.games) || 0,
        friends: new Set((item.friends || []).map(profileKey)),
        sessions: new Set((item.sessions || []).map(String)),
        passwordSalt: String(item.passwordSalt || ""),
        passwordHash: String(item.passwordHash || "")
      };
      profiles.set(profileKey(profile.name), profile);
      for (const token of profile.sessions) sessions.set(token, profileKey(profile.name));
    }
    for (const message of saved.messages || []) {
      if (!message.from || !message.to || !message.text) continue;
      messages.push({
        id: String(message.id || id("msg_")),
        from: normalizeName(message.from),
        to: normalizeName(message.to),
        text: String(message.text).slice(0, 240),
        sentAt: message.sentAt || new Date().toISOString()
      });
    }
    while (messages.length > 300) messages.shift();
    console.log(`Loaded Arms War social data from ${SOCIAL_DATA_FILE}`);
  } catch (error) {
    console.warn(`Could not load Arms War social data: ${error.message}`);
  }
}

function saveSocialData() {
  if (!SOCIAL_DATA_FILE) return;
  try {
    fs.mkdirSync(path.dirname(SOCIAL_DATA_FILE), { recursive: true });
    const payload = {
      profiles: [...profiles.values()].map((profile) => ({
        name: profile.name,
        wins: profile.wins,
        games: profile.games,
        friends: [...profile.friends],
        sessions: [...profile.sessions],
        passwordSalt: profile.passwordSalt,
        passwordHash: profile.passwordHash
      })),
      messages
    };
    fs.writeFileSync(SOCIAL_DATA_FILE, JSON.stringify(payload, null, 2));
  } catch (error) {
    console.warn(`Could not save Arms War social data: ${error.message}`);
  }
}

function getLeaderboard() {
  return [...profiles.values()]
    .map((profile) => ({
      name: profile.name,
      wins: profile.wins,
      games: profile.games,
      winRate: profile.games ? Math.round((profile.wins / profile.games) * 100) : 0
    }))
    .sort((a, b) => b.wins - a.wins || b.games - a.games || a.name.localeCompare(b.name))
    .slice(0, 12);
}

function recordGameResult(room, winnerSeat) {
  if (room.resultRecorded) return;
  room.resultRecorded = true;
  for (const player of livePlayers(room)) {
    const profile = getProfile(player.name);
    profile.games += 1;
    if (player.seat === winnerSeat) profile.wins += 1;
  }
  saveSocialData();
}

function getSocialPayload(name) {
  const profile = getProfile(name);
  const ownKey = profileKey(profile.name);
  const friendKeys = new Set(profile.friends);
  return {
    profile: serializeProfile(profile),
    leaderboard: getLeaderboard(),
    messages: messages
      .filter((message) => {
        const fromKey = profileKey(message.from);
        const toKey = profileKey(message.to);
        return fromKey === ownKey || toKey === ownKey || friendKeys.has(fromKey) || friendKeys.has(toKey);
      })
      .slice(-40)
  };
}

function getSocialPayloadForRequest(body) {
  const account = getSessionProfile(body.accountToken);
  return getSocialPayload(account?.name || body.name);
}

function registerAccount(body) {
  const name = normalizeName(body.name);
  const password = normalizePassword(body.password);
  if (name.toLowerCase() === "guest") throw new Error("Choose a name other than Guest.");
  if (password.length < 4) throw new Error("Use at least 4 characters for your password.");
  const existing = getProfile(name, { existingOnly: true });
  if (existing?.passwordHash) throw new Error("That account name is already saved. Log in instead.");
  const profile = existing || getProfile(name);
  const passwordData = hashPassword(password);
  profile.passwordSalt = passwordData.salt;
  profile.passwordHash = passwordData.hash;
  const accountToken = issueSession(profile);
  saveSocialData();
  return { accountToken, ...getSocialPayload(profile.name) };
}

function loginAccount(body) {
  const profile = getProfile(body.name, { existingOnly: true });
  if (!profile?.passwordHash || !passwordMatches(profile, body.password)) {
    throw new Error("Account name or password is incorrect.");
  }
  const accountToken = issueSession(profile);
  saveSocialData();
  return { accountToken, ...getSocialPayload(profile.name) };
}

function logoutAccount(body) {
  const token = String(body.accountToken || "");
  const profile = getSessionProfile(token);
  if (profile) profile.sessions.delete(token);
  sessions.delete(token);
  saveSocialData();
  return getSocialPayload(body.name);
}

function roomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function rollDie() {
  return Math.floor(Math.random() * 6) + 1;
}

function shuffle(cards) {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function createDeck() {
  const suits = ["S", "H", "D", "C"];
  const ranks = [
    ["2", 2],
    ["3", 3],
    ["4", 4],
    ["5", 5],
    ["6", 6],
    ["7", 7],
    ["8", 8],
    ["9", 9],
    ["10", 10],
    ["J", 11],
    ["Q", 12],
    ["K", 13],
    ["A", 14]
  ];
  return shuffle(
    suits.flatMap((suit) =>
      ranks.map(([rank, value]) => ({
        id: id("card_"),
        suit,
        rank,
        value,
        name: `${rank}${suit}`
      }))
    )
  );
}

function createPlayer(seat, name, options = {}) {
  const deck = createDeck();
  const playerName = normalizeName(name || `Player ${seat}`);
  if (!options.isBot) getProfile(playerName);
  return {
    seat,
    name: playerName,
    token: id("tok_"),
    connected: !options.isBot,
    isBot: Boolean(options.isBot),
    factionId: null,
    accelerationCounters: 0,
    mainDeck: deck.slice(0, 26),
    sideDeck: deck.slice(26),
    gold: STARTING_GOLD,
    technologies: 0,
    peek: null,
    fightCards: [],
    fightLanes: [null, null, null],
    commanderUsed: false,
    commanderPassed: false,
    fightConceded: false,
    agreedBet: 0,
    readyToStart: false
  };
}

function createRoom(name) {
  let code = roomCode();
  while (rooms.has(code)) code = roomCode();
  const room = {
    code,
    players: Object.fromEntries(Array.from({ length: MAX_PLAYERS }, (_, index) => [index + 1, index === 0 ? createPlayer(1, name) : null])),
    spectators: new Set(),
    phase: "lobby",
    turn: 0,
    activePlayer: 1,
    startingRolls: null,
    actionRoll: null,
    actionChoices: [],
    selectedAction: null,
    pending: {},
    fight: null,
    winner: null,
    resultRecorded: false,
    notice: "Room created.",
    noticeId: 1,
    message: "Room created. Waiting for players.",
    log: ["Room created."],
    version: 1
  };
  rooms.set(code, room);
  return room;
}

function getCampaignChapter(factionId, chapterId) {
  return (CAMPAIGN_CHAPTERS[factionId] || []).find((chapter) => chapter.id === chapterId) || null;
}

function campaignOpponentProfile(chapterId) {
  return CAMPAIGN_OPPONENT_PROFILES[chapterId] || null;
}

function createCampaignRoom(name, factionId, chapterId) {
  if (!FACTIONS[factionId]) throw new Error("Choose a campaign faction.");
  const chapter = getCampaignChapter(factionId, chapterId);
  if (!chapter) throw new Error("Choose an available campaign chapter.");
  const opponentProfile = campaignOpponentProfile(chapter.id);
  const room = createRoom(name || "Campaign Player");
  const player = room.players[1];
  player.factionId = factionId;
  applyFactionCardIdentity(player);
  player.readyToStart = true;
  const bot = createPlayer(2, chapter.opponentName, { isBot: true });
  bot.factionId = chapter.opponentFactionId;
  applyFactionCardIdentity(bot);
  bot.campaignOpponent = opponentProfile;
  bot.readyToStart = true;
  room.players[2] = bot;
  room.campaign = {
    factionId,
    chapterId,
    title: chapter.title,
    briefing: chapter.briefing,
    opponentName: chapter.opponentName,
    opponentFactionId: chapter.opponentFactionId,
    opponentProfile
  };
  room.message = `Campaign: ${chapter.title}. ${chapter.briefing}${opponentProfile ? ` Opponent rule: ${opponentProfile.rule}` : ""}`;
  room.log.unshift(`Campaign chapter started: ${chapter.title}.`);
  startGame(room);
  runCampaignBots(room);
  rooms.set(room.code, room);
  return room;
}

function bumpRoom(room) {
  room.version = (room.version || 1) + 1;
}

function roomStreamSet(code) {
  if (!roomStreams.has(code)) roomStreams.set(code, new Set());
  return roomStreams.get(code);
}

function sendRoomStream(client, room) {
  client.res.write("event: state\n");
  client.res.write(`data: ${JSON.stringify({ room: sanitize(room, client.token) })}\n\n`);
}

function notifyRoom(room) {
  if (!room) return;
  bumpRoom(room);
  const clients = roomStreams.get(room.code);
  if (!clients) return;
  for (const client of [...clients]) {
    try {
      sendRoomStream(client, room);
    } catch (error) {
      clients.delete(client);
    }
  }
}

function handleRoomStream(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const code = String(requestUrl.searchParams.get("code") || "").toUpperCase();
  const token = requestUrl.searchParams.get("token") || "";
  const room = rooms.get(code);
  if (!room) {
    sendJson(res, 404, { error: "Room not found." });
    return;
  }

  const player = getPlayer(room, token);
  if (player) player.connected = true;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.write("retry: 1500\n\n");

  const client = { res, token };
  roomStreamSet(code).add(client);
  if (runCampaignBots(room)) notifyRoom(room);
  sendRoomStream(client, room);
  notifyRoom(room);

  const heartbeat = setInterval(() => {
    res.write(`event: ping\ndata: ${Date.now()}\n\n`);
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    roomStreams.get(code)?.delete(client);
    if (player) {
      player.connected = false;
      notifyRoom(room);
    }
  });
}

function getPlayer(room, token) {
  return Object.values(room.players).find((p) => p && p.token === token) || null;
}

function seatNumbers() {
  return Array.from({ length: MAX_PLAYERS }, (_, index) => index + 1);
}

function livePlayers(room) {
  return seatNumbers().map((seat) => room.players[seat]).filter(Boolean);
}

function emptySeat(room) {
  return seatNumbers().find((seat) => !room.players[seat]) || null;
}

function nextSeat(room, seat) {
  const players = livePlayers(room);
  if (players.length === 0) return 1;
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  return seats.find((candidate) => candidate > seat) || seats[0];
}

function actionOptions(roll) {
  return {
    1: ["event", "fight"],
    2: ["burn", "craft"],
    3: ["craft", "fight"],
    4: ["burn", "fight"],
    5: ["waygate", "event"],
    6: ["waygate", "fight"]
  }[roll] || [];
}

function cardLabel(card) {
  return card ? card.name : "No card";
}

function getFaction(player) {
  const faction = FACTIONS[player?.factionId] || null;
  if (!faction || !player?.campaignOpponent) return faction;
  return {
    ...faction,
    commander: {
      ...faction.commander,
      ...player.campaignOpponent.commander
    },
    city: {
      ...faction.city,
      ...player.campaignOpponent.city
    },
    campaignRule: {
      text: player.campaignOpponent.rule,
      effect: player.campaignOpponent.effect
    }
  };
}

function log(room, text) {
  room.log.unshift(text);
  room.log = room.log.slice(0, 80);
  room.message = text;
}

function announce(room, text) {
  log(room, text);
  room.notice = text;
  room.noticeId = (room.noticeId || 0) + 1;
}

function drawTop(deck, count) {
  return deck.splice(0, count);
}

function putBottom(deck, cards) {
  deck.push(...cards.filter(Boolean));
}

function resetTemporaryChoices(room) {
  for (const player of livePlayers(room)) {
    player.peek = null;
    player.fightCards = [];
    player.fightLanes = [null, null, null];
    player.commanderUsed = false;
    player.commanderPassed = false;
    player.fightConceded = false;
    player.agreedBet = 0;
    player.resultsAcknowledged = false;
  }
  room.pending = {};
  room.fight = null;
}

function returnFightCards(player) {
  const cards = [...(player.fightLanes || []), ...(player.fightCards || [])].filter(Boolean);
  for (const card of cards) card.tempBuff = 0;
  putBottom(player.sideDeck, cards);
  player.fightCards = [];
  player.fightLanes = [null, null, null];
}

function startGame(room) {
  const players = livePlayers(room);
  if (players.length < 2) {
    throw new Error("At least two players must join first.");
  }
  if (players.some((player) => !player.factionId)) {
    throw new Error("All joined players must choose a faction first.");
  }
  if (players.some((player) => !player.readyToStart)) {
    throw new Error("All joined players must press Start Game first.");
  }
  room.startingRolls = Object.fromEntries(players.map((player) => [player.seat, rollDie()]));
  const highestRoll = Math.max(...Object.values(room.startingRolls));
  const firstSeat = players.find((player) => room.startingRolls[player.seat] === highestRoll).seat;
  room.activePlayer = firstSeat;
  room.turn = 1;
  room.phase = "turnStart";
  log(room, `${players.map((player) => `Player ${player.seat} rolled ${room.startingRolls[player.seat]}`).join(", ")}. Player ${room.activePlayer} goes first.`);
}

function nextTurn(room) {
  resetTemporaryChoices(room);
  room.activePlayer = nextSeat(room, room.activePlayer);
  room.turn += 1;
  room.phase = "turnStart";
  room.actionRoll = null;
  room.actionChoices = [];
  room.selectedAction = null;
  log(room, `Turn ${room.turn}. Player ${room.activePlayer} is active.`);
}

function checkWaygate(room, seat, noticePrefix = "") {
  const player = room.players[seat];
  const opponents = livePlayers(room).filter((candidate) => candidate.seat !== seat);
  if (player.technologies >= 3 && opponents.every((opponent) => player.gold > opponent.gold)) {
    room.phase = "gameOver";
    room.winner = seat;
    recordGameResult(room, seat);
    const result = `${player.name} opened the Waygate with ${player.technologies} technologies and the most gold.`;
    announce(room, noticePrefix ? `${noticePrefix} Result: ${result}` : result);
    return true;
  }
  log(room, `${player.name} triggered the Waygate, but does not yet have 3 technologies and more gold than everyone else.`);
  return false;
}

function startActionRoll(room) {
  resetTemporaryChoices(room);
  room.actionRoll = rollDie();
  room.actionChoices = actionOptions(room.actionRoll);
  room.phase = "chooseAction";
  log(room, `Player ${room.activePlayer} rolled ${room.actionRoll}: choose ${room.actionChoices.join(" or ")}.`);
}

function beginCraft(room) {
  room.phase = "craft";
  room.selectedAction = "craft";
  for (const player of livePlayers(room)) {
    player.peek = drawTop(player.sideDeck, Math.min(3, player.sideDeck.length));
    if (player.peek.length) {
      room.pending[player.seat] = true;
    } else {
      player.peek = null;
      log(room, `${player.name} had no side-deck cards to craft with.`);
    }
  }
  log(room, "Craft started. Each player chooses one side-deck card for the top of their main deck.");
  completeSharedDeckAction(room);
}

function beginBurn(room) {
  room.phase = "burn";
  room.selectedAction = "burn";
  for (const player of livePlayers(room)) {
    player.peek = drawTop(player.mainDeck, Math.min(3, player.mainDeck.length));
    if (player.peek.length) {
      room.pending[player.seat] = true;
    } else {
      player.peek = null;
      log(room, `${player.name} had no main-deck cards to burn.`);
    }
  }
  log(room, "Burn started. Each player chooses one main-deck card for the bottom of their side deck.");
  completeSharedDeckAction(room);
}

function completeSharedDeckAction(room) {
  if (Object.keys(room.pending).length === 0) nextTurn(room);
}

function choosePeekCard(room, player, cardId) {
  if (!Array.isArray(player.peek) || !player.peek.length) throw new Error("You have no revealed cards to choose from.");
  const chosenIndex = player.peek.findIndex((card) => card.id === cardId);
  if (chosenIndex < 0) throw new Error("Choose one of your revealed cards.");
  const [chosen] = player.peek.splice(chosenIndex, 1);

  if (room.phase === "craft") {
    player.mainDeck.unshift(chosen);
    putBottom(player.sideDeck, player.peek);
    log(room, `${player.name} finished crafting.`);
  } else if (room.phase === "burn") {
    player.sideDeck.push(chosen);
    putBottom(player.mainDeck, player.peek);
    log(room, `${player.name} finished burning.`);
  } else {
    throw new Error("No craft or burn choice is pending.");
  }

  player.peek = null;
  delete room.pending[player.seat];
  completeSharedDeckAction(room);
}

function findRank(player, rank) {
  let index = player.mainDeck.findIndex((card) => card.rank === rank);
  if (index >= 0) {
    const [card] = player.mainDeck.splice(index, 1);
    player.mainDeck.unshift(card);
    return card;
  }
  index = player.sideDeck.findIndex((card) => card.rank === rank);
  if (index >= 0) {
    const [card] = player.sideDeck.splice(index, 1);
    player.mainDeck.unshift(card);
    return card;
  }
  return null;
}

function splitGold(room, winners, pot) {
  const share = Math.floor(pot / winners.length);
  let remainder = pot % winners.length;
  winners.forEach((seat) => {
    room.players[seat].gold += share;
  });
  while (remainder > 0) {
    const reveals = winners.map((seat) => ({ seat, card: room.players[seat].mainDeck.shift() })).filter((r) => r.card);
    if (reveals.length === 0) break;
    const high = Math.max(...reveals.map((r) => r.card.value));
    const best = reveals.filter((r) => r.card.value === high);
    if (best.length === 1) {
      room.players[best[0].seat].gold += remainder;
      remainder = 0;
    } else {
      winners = best.map((r) => r.seat);
    }
    reveals.forEach((r) => {
      if (r.card) room.players[r.seat].sideDeck.push(r.card);
    });
  }
}

function eventWager(room) {
  let pot = 0;
  const reveals = [];
  for (const player of livePlayers(room)) {
    if (player.gold > 0) {
      player.gold -= 1;
      pot += 1;
    }
    const card = player.mainDeck.shift();
    if (card) {
      reveals.push({ seat: player.seat, card });
      player.sideDeck.push(card);
    }
  }
  if (reveals.length === 0 || pot === 0) return "No wager could be resolved.";
  const high = Math.max(...reveals.map((r) => r.card.value));
  const winners = reveals.filter((r) => r.card.value === high).map((r) => r.seat);
  splitGold(room, winners, pot);
  return `Wager reveals: ${reveals.map((r) => `P${r.seat} ${cardLabel(r.card)}`).join(", ")}. ${winners.map((s) => room.players[s].name).join(" and ")} won the pot.`;
}

const EVENT_DEFINITIONS = {
  1: {
    name: "Main Deck Drain",
    effect: "Each player moves the top two cards of their main deck face-down to the bottom of their side deck."
  },
  2: {
    name: "Find the Twos",
    effect: "Each player searches their main deck or side deck for a 2, reveals it, and puts it on top of their main deck."
  },
  3: {
    name: "Gold Wager",
    effect: "Each player wagers 1 gold, then reveals the top card of their main deck. Highest value wins the pot."
  },
  4: {
    name: "Side Deck Surge",
    effect: "Each player puts the top two cards of their side deck face-down on top of their main deck."
  },
  5: {
    name: "Find the Kings",
    effect: "Each player searches their main deck or side deck for a King, reveals it, and puts it on top of their main deck."
  },
  6: {
    name: "Waygate",
    effect: "The active player checks whether they have three or more technologies and more gold than every other player."
  }
};

function eventNotice(roll, result) {
  const event = EVENT_DEFINITIONS[roll];
  if (!event) return `Event ${roll}. Result: ${result}`;
  return `Event ${roll}: ${event.name}. Effect: ${event.effect} Result: ${result}`;
}

function searchedRankText(player, rank) {
  const card = findRank(player, rank);
  return card ? `${player.name} found ${cardLabel(card)}` : `${player.name} did not find a ${rank}`;
}

function resolveEvent(room, forcedRoll) {
  const roll = forcedRoll || rollDie();
  let detail = "";
  if (roll === 1) {
    for (const player of livePlayers(room)) putBottom(player.sideDeck, drawTop(player.mainDeck, 2));
    detail = "All players moved those cards.";
  } else if (roll === 2) {
    detail = livePlayers(room)
      .map((player) => searchedRankText(player, "2"))
      .join(". ");
  } else if (roll === 3) {
    detail = eventWager(room);
  } else if (roll === 4) {
    for (const player of livePlayers(room)) player.mainDeck.unshift(...drawTop(player.sideDeck, 2));
    detail = "All players moved those cards.";
  } else if (roll === 5) {
    detail = livePlayers(room)
      .map((player) => searchedRankText(player, "K"))
      .join(". ");
  } else if (roll === 6) {
    const event = EVENT_DEFINITIONS[roll];
    const won = checkWaygate(room, room.activePlayer, `Event ${roll}: ${event.name}. Effect: ${event.effect}`);
    if (won) return;
    detail = "The active player did not have three or more technologies and more gold than every other player.";
  }
  const summary = eventNotice(roll, detail);
  announce(room, summary);
  if (room.phase !== "gameOver") {
    nextTurn(room);
    room.notice = summary;
    room.noticeId = (room.noticeId || 0) + 1;
  }
}

function beginFight(room) {
  const active = room.players[room.activePlayer];
  if (active.gold <= 0) throw new Error("The active player needs at least 1 gold to start a fight.");
  if (active.gold < 1) throw new Error("The active player needs enough gold to open the fight.");
  room.phase = "fightBet";
  room.selectedAction = "fight";
  room.fight = {
    bettor: room.activePlayer,
    currentBet: 1,
    maxBet: MAX_FIGHT_BET,
    lastRaiser: room.activePlayer,
    pot: 0,
    opened: false,
    resolved: false,
    paymentTrail: [],
    results: null
  };
  for (const player of livePlayers(room)) {
    player.fightCards = drawTop(player.mainDeck, Math.min(3, player.mainDeck.length));
    player.fightLanes = [null, null, null];
    player.commanderUsed = false;
    player.commanderPassed = false;
    player.fightConceded = false;
    player.agreedBet = 0;
    player.resultsAcknowledged = false;
  }
  log(room, `Fight started. Player ${room.activePlayer} must open the wager.`);
}

function placeFightCard(room, player, lane, cardId) {
  if (room.phase !== "fightPlace") throw new Error("Cards cannot be placed yet.");
  if (lane < 0 || lane > 2) throw new Error("Choose lane 1, 2, or 3.");
  if (player.fightLanes[lane]) throw new Error("That lane already has a card.");
  const index = player.fightCards.findIndex((card) => card.id === cardId);
  if (index < 0) throw new Error("Choose one of your fight cards.");
  const [card] = player.fightCards.splice(index, 1);
  player.fightLanes[lane] = card;
  if (FACTIONS[player.factionId]?.abilityFamily === "bizi") {
    player.accelerationCounters += 1;
  }
  log(room, `${player.name} placed a fight card in lane ${lane + 1}.`);
  if (livePlayers(room).every((p) => p.fightConceded || p.fightLanes.every(Boolean))) {
    room.phase = "fightAbility";
    log(room, "All fight cards are placed. Use a commander ability or pass.");
  }
}

function betFight(room, player, action, amount) {
  if (room.phase !== "fightBet") throw new Error("No fight bet is pending.");
  if (player.fightConceded) throw new Error("You already conceded this fight.");
  if (action === "concede") {
    if (!room.fight.opened) throw new Error("Wait for the active fighter to open the wager.");
    if (player.agreedBet === room.fight.currentBet) throw new Error("You already matched the current wager.");
    player.fightConceded = true;
    recordFightPayment(room, player, {
      type: "concede",
      label: `${player.name} conceded instead of matching the fight wager.`
    });
    log(room, `${player.name} conceded the fight.`);
  } else {
    const bet = Number(amount);
    if (!Number.isInteger(bet)) throw new Error("Choose a whole number of gold.");
    if (!room.fight.opened && player.seat !== room.activePlayer) {
      throw new Error("Wait for the active fighter to open the wager.");
    }
    if (bet < room.fight.currentBet) throw new Error(`You must agree to at least ${room.fight.currentBet} gold.`);
    if (bet > MAX_FIGHT_BET) throw new Error(`Fight wagers cannot be more than ${MAX_FIGHT_BET} gold.`);
    if (bet > player.gold) throw new Error("You do not have that much gold.");
    if (bet > room.fight.currentBet) {
      room.fight.currentBet = bet;
      room.fight.lastRaiser = player.seat;
      for (const p of livePlayers(room)) p.agreedBet = p.fightConceded ? p.agreedBet : 0;
      recordFightPayment(room, player, {
        type: "wager",
        amount: bet,
        label: `${player.name} raised the fight wager to ${bet} gold.`
      });
      log(room, `${player.name} raised the fight to ${bet} gold.`);
    }
    room.fight.opened = true;
    player.agreedBet = bet;
    recordFightPayment(room, player, {
      type: "wager",
      amount: bet,
      label: `${player.name} committed ${bet} gold to the fight.`
    });
    log(room, `${player.name} agreed to ${bet} gold.`);
  }

  const activePlayers = livePlayers(room).filter((p) => !p.fightConceded);
  if (activePlayers.length === 1) {
    const winner = activePlayers[0];
    const triggersEvent = winner.technologies >= 3;
    if (!triggersEvent) winner.technologies += 1;
    const summary = triggersEvent
      ? `${winner.name} wins the fight by concession and already has 3 technologies, so an event triggers.`
      : `${winner.name} wins the fight by concession and gains a technology.`;
    announce(room, summary);
    for (const p of livePlayers(room)) returnFightCards(p);
    if (triggersEvent) {
      resolveEvent(room);
      return;
    }
    nextTurn(room);
    room.notice = summary;
    room.noticeId = (room.noticeId || 0) + 1;
    return;
  }
  if (activePlayers.every((p) => p.agreedBet === room.fight.currentBet)) {
    for (const p of activePlayers) {
      p.gold -= room.fight.currentBet;
      room.fight.pot += room.fight.currentBet;
    }
    recordFightPayment(room, room.players[room.activePlayer], {
      type: "pot",
      amount: room.fight.pot,
      label: `The fight pot is locked at ${room.fight.pot} gold.`
    });
    room.phase = "fightPlace";
    log(room, `Bets are locked at ${room.fight.currentBet}. Place one card in each lane.`);
  }
}

function drawCommanderPower(player) {
  const reveal = player.mainDeck.shift();
  if (!reveal) return { amount: 0, reveal: null };
  player.sideDeck.push(reveal);
  return { amount: Math.floor(reveal.value / 2), reveal };
}

function getLaneCard(room, seat, lane) {
  const player = room.players[seat];
  if (!player || lane < 0 || lane > 2) return null;
  return player.fightLanes[lane] || null;
}

function addTempBuff(card, amount) {
  if (!card) return;
  card.tempBuff = (card.tempBuff || 0) + amount;
}

function recordFightPayment(room, player, entry) {
  if (!room.fight) return;
  room.fight.paymentTrail = room.fight.paymentTrail || [];
  room.fight.paymentTrail.push({
    id: id("pay_"),
    seat: player.seat,
    playerName: player.name,
    ...entry
  });
}

function useCommanderAbility(room, player, body) {
  if (room.phase !== "fightAbility") throw new Error("Commander abilities can only be used after fight cards are placed.");
  if (player.commanderUsed) throw new Error("You already used your commander this fight.");
  if (player.commanderPassed) throw new Error("You already passed your commander ability.");

  const faction = FACTIONS[player.factionId];
  const abilityFamily = faction?.abilityFamily;
  const commanderName = faction?.commander?.name || "Commander";

  if (abilityFamily === "rumin") {
    const lane = Number(body.lane);
    const target = getLaneCard(room, player.seat, lane);
    if (!target) throw new Error("Choose one of your cards in play.");
    const power = drawCommanderPower(player);
    addTempBuff(target, power.amount);
    player.commanderUsed = true;
    recordFightPayment(room, player, {
      type: "commander",
      ability: commanderName,
      card: power.reveal,
      amount: power.amount,
      lane,
      label: `${player.name} revealed ${cardLabel(power.reveal)} to give lane ${lane + 1} +${power.amount}.`
    });
    log(room, `${player.name} used ${commanderName} on lane ${lane + 1}, revealing ${cardLabel(power.reveal)} for +${power.amount}.`);
  } else if (abilityFamily === "sheen") {
    const targetSeat = Number(body.targetSeat);
    const lane = Number(body.lane);
    const target = getLaneCard(room, targetSeat, lane);
    if (!target) throw new Error("Choose a card in play.");
    const power = drawCommanderPower(player);
    addTempBuff(target, -power.amount);
    player.commanderUsed = true;
    recordFightPayment(room, player, {
      type: "commander",
      ability: commanderName,
      card: power.reveal,
      amount: -power.amount,
      lane,
      targetSeat,
      label: `${player.name} revealed ${cardLabel(power.reveal)} to give Player ${targetSeat} lane ${lane + 1} -${power.amount}.`
    });
    log(room, `${player.name} used ${commanderName} on Player ${targetSeat} lane ${lane + 1}, revealing ${cardLabel(power.reveal)} for -${power.amount}.`);
  } else if (abilityFamily === "frumo") {
    const laneA = Number(body.laneA);
    const laneB = Number(body.laneB);
    if (laneA === laneB || laneA < 0 || laneA > 2 || laneB < 0 || laneB > 2) throw new Error("Choose two different lanes.");
    if (!player.fightLanes[laneA] || !player.fightLanes[laneB]) throw new Error("Both lanes need your cards.");
    [player.fightLanes[laneA], player.fightLanes[laneB]] = [player.fightLanes[laneB], player.fightLanes[laneA]];
    addTempBuff(player.fightLanes[laneA], 1);
    addTempBuff(player.fightLanes[laneB], 1);
    player.commanderUsed = true;
    recordFightPayment(room, player, {
      type: "commander",
      ability: commanderName,
      laneA,
      laneB,
      label: `${player.name} swapped lanes ${laneA + 1} and ${laneB + 1}; both cards gained +1.`
    });
    log(room, `${player.name} used ${commanderName} to swap lanes ${laneA + 1} and ${laneB + 1}. Both cards get +1.`);
  } else if (abilityFamily === "bizi") {
    const lane = Number(body.lane);
    const target = getLaneCard(room, player.seat, lane);
    if (!target) throw new Error("Choose one of your cards in play.");
    if (player.accelerationCounters <= 0) throw new Error("Focus has no acceleration counters.");
    player.accelerationCounters -= 1;
    target.value += 1;
    target.name = `${target.rank}${target.suit}`;
    player.commanderUsed = true;
    recordFightPayment(room, player, {
      type: "commander",
      ability: commanderName,
      amount: 1,
      lane,
      label: `${player.name} spent 1 acceleration counter to improve lane ${lane + 1}.`
    });
    log(room, `${player.name} used ${commanderName} on lane ${lane + 1}. That card gets +1 base value.`);
  } else {
    throw new Error("Choose a faction before using a commander.");
  }

  finishCommanderWindow(room);
}

function passCommanderAbility(room, player) {
  if (room.phase !== "fightAbility") throw new Error("No commander ability is pending.");
  player.commanderPassed = true;
  log(room, `${player.name} passed their commander ability.`);
  finishCommanderWindow(room);
}

function finishCommanderWindow(room) {
  const participants = livePlayers(room).filter((player) => !player.fightConceded);
  if (participants.every((player) => player.commanderUsed || player.commanderPassed)) {
    prepareFightResults(room);
  }
}

function campaignOpponentBonus(room, player, lane, cards) {
  const card = player.fightLanes[lane];
  const effect = player.campaignOpponent?.effect;
  if (!effect || !card) return { amount: 0, notes: [] };
  let amount = 0;
  const notes = [];
  const highestOwnValue = Math.max(...cards.map((candidate) => candidate.value));
  const hasConsecutive = cards.some((other) => other.id !== card.id && Math.abs(other.value - card.value) === 1);
  const suitIsRed = card.suit === "H" || card.suit === "D";
  const suitIsBlack = card.suit === "S" || card.suit === "C";

  if (effect === "remex" && lane === 0) {
    amount += 2;
    notes.push("Remex +2");
  } else if (effect === "severan" && player.gold >= 8) {
    const goldBonus = player.gold >= 12 ? 2 : 1;
    amount += goldBonus;
    notes.push(`Debt +${goldBonus}`);
  } else if (effect === "vercan" && suitIsBlack) {
    amount += 2;
    notes.push("Vercan +2");
  } else if (effect === "brutus" && card.value <= 7) {
    amount += 3;
    notes.push("Brutus +3");
  } else if (effect === "blackthorn" && suitIsRed) {
    amount += 2;
    notes.push("Blackthorn +2");
  } else if (effect === "surveyors" && room.activePlayer !== player.seat) {
    amount += 2;
    notes.push("Survey +2");
  } else if (effect === "tang" && card.value === highestOwnValue) {
    amount += 2;
    notes.push("Tang +2");
  } else if (effect === "raiders" && hasConsecutive) {
    amount += 1;
    notes.push("Raid +1");
  } else if (effect === "taxFleet") {
    const taxBonus = Math.min(3, Math.floor(player.gold / 5));
    if (taxBonus > 0) {
      amount += taxBonus;
      notes.push(`Tax +${taxBonus}`);
    }
  } else if (effect === "lockwork" && lane === 1) {
    amount += 3;
    notes.push("Fortress +3");
  } else if (effect === "council") {
    const suits = new Set(cards.map((candidate) => candidate.suit));
    if (cards.length === 3 && suits.size === 3) {
      amount += 1;
      notes.push("Council +1");
    }
  } else if (effect === "blockade" && lane === 2) {
    amount += 2;
    notes.push("Blockade +2");
  } else if (effect === "maxor" && card.value >= 11) {
    amount += 2;
    notes.push("Maxor +2");
  } else if (effect === "rioters" && card.value % 2 === 1) {
    amount += 2;
    notes.push("Riot +2");
  } else if (effect === "severus" && suitIsRed) {
    amount += 2;
    notes.push("Severus +2");
  } else if (effect === "ironSultan") {
    const techBonus = Math.min(3, player.technologies);
    if (techBonus > 0) {
      amount += techBonus;
      notes.push(`Sultan +${techBonus}`);
    }
  }

  return { amount, notes };
}

function factionCardBonus(room, player, lane, cards) {
  const card = player.fightLanes[lane];
  const amount = Number(card?.effectAmount) || 0;
  if (!card?.effectId || !amount) return { amount: 0, notes: [] };
  const otherCards = cards.filter((candidate) => candidate.id !== card.id);
  const suitCount = cards.filter((candidate) => candidate.suit === card.suit).length;
  const suits = new Set(cards.map((candidate) => candidate.suit));
  let active = false;

  if (card.effectId === "formation") active = suitCount >= 2;
  else if (card.effectId === "initiative") active = room.activePlayer === player.seat;
  else if (card.effectId === "response") active = room.activePlayer !== player.seat;
  else if (card.effectId === "wealth") active = player.gold >= amount * 5;
  else if (card.effectId === "technology") active = player.technologies >= amount;
  else if (card.effectId === "sequence") active = otherCards.some((candidate) => Math.abs(candidate.value - card.value) === 1);
  else if (card.effectId === "diverse") active = cards.length === 3 && suits.size >= 3;
  else if (card.effectId === "pair") active = otherCards.some((candidate) => candidate.rank === card.rank);
  else if (card.effectId === "solitary") active = suitCount === 1;
  else if (card.effectId === "high") active = card.value >= 10;
  else if (card.effectId === "low") active = card.value <= 7;
  else if (card.effectId === "odd") active = card.value % 2 === 1;
  else if (card.effectId === "even") active = card.value % 2 === 0;
  else if (card.effectId === "center") active = lane === 1;
  else if (card.effectId === "flank") active = lane === 0 || lane === 2;

  return active ? { amount, notes: [`${card.title} +${amount}`] } : { amount: 0, notes: [] };
}

function cityBonus(room, player, lane) {
  const faction = getFaction(player);
  const card = player.fightLanes[lane];
  if (!faction || !card) return { amount: 0, notes: [] };
  const cards = player.fightLanes.filter(Boolean);
  let amount = 0;
  const notes = [];

  if (faction.abilityFamily === "rumin") {
    const sameSuitCount = cards.filter((c) => c.suit === card.suit).length;
    if (sameSuitCount >= 2) {
      amount += 2;
      notes.push(`${faction.city.name} +2`);
    }
  }

  if (faction.abilityFamily === "sheen" && room.activePlayer === player.seat && card.value >= 10) {
    amount += 2;
    notes.push(`${faction.city.name} +2`);
  }

  if (faction.abilityFamily === "frumo") {
    const hasConsecutive = cards.some((other) => other.id !== card.id && Math.abs(other.value - card.value) === 1);
    if (hasConsecutive) {
      amount += 2;
      notes.push(`${faction.city.name} +2`);
    }
  }

  if (faction.abilityFamily === "bizi") {
    const suits = new Set(cards.map((c) => c.suit));
    if (cards.length === 3 && suits.size === 3) {
      amount += 2;
      notes.push(`${faction.city.name} +2`);
    }
  }

  const factionCard = factionCardBonus(room, player, lane, cards);
  amount += factionCard.amount;
  notes.push(...factionCard.notes);

  const campaign = campaignOpponentBonus(room, player, lane, cards);
  amount += campaign.amount;
  notes.push(...campaign.notes);

  return { amount, notes };
}

function effectiveFightCard(room, player, lane) {
  const card = player.fightLanes[lane];
  if (!card) return null;
  const city = cityBonus(room, player, lane);
  return {
    card,
    value: card.value + (card.tempBuff || 0) + city.amount,
    notes: [...city.notes, card.tempBuff ? `Commander ${card.tempBuff > 0 ? "+" : ""}${card.tempBuff}` : null].filter(Boolean)
  };
}

function prepareFightResults(room) {
  const participants = livePlayers(room).filter((p) => !p.fightConceded);
  const laneWins = Object.fromEntries(participants.map((p) => [p.seat, 0]));
  const lanes = [];
  for (let lane = 0; lane < 3; lane += 1) {
    const cards = participants
      .map((p) => {
        const effective = effectiveFightCard(room, p, lane);
        return effective ? { seat: p.seat, ...effective } : null;
      })
      .filter(Boolean);
    const high = Math.max(...cards.map((x) => x.value));
    const winners = cards.filter((x) => x.value === high);
    winners.forEach((x) => {
      laneWins[x.seat] += 1 / winners.length;
    });
    lanes.push({
      lane,
      high,
      winners: winners.map((x) => x.seat),
      cards: cards.map((x) => ({
        seat: x.seat,
        card: x.card,
        value: x.value,
        notes: x.notes
      }))
    });
  }
  const best = Math.max(...Object.values(laneWins));
  const winners = Object.entries(laneWins).filter(([, wins]) => wins === best).map(([seat]) => Number(seat));
  room.fight.results = {
    lanes,
    laneWins,
    winners,
    summary: `${winners.map((seat) => room.players[seat].name).join(" and ")} won the fight.`
  };
  room.phase = "fightResults";
  for (const player of participants) player.resultsAcknowledged = false;
  announce(room, "Fight results are ready. Review the lanes, then all remaining players must proceed.");
}

function finalizeFightResults(room) {
  if (!room.fight?.results) throw new Error("Fight results are not ready.");
  const winners = room.fight.results.winners;
  const laneNotes = room.fight.results.lanes.map((lane) =>
    `Lane ${lane.lane + 1}: ${lane.cards.map((x) => `P${x.seat} ${cardLabel(x.card)} (${x.value}${x.notes.length ? `; ${x.notes.join(", ")}` : ""})`).join(" vs ")}`
  );
  splitGold(room, winners, room.fight.pot);
  for (const player of livePlayers(room)) returnFightCards(player);

  const techWinners = [];
  const eventWinners = [];
  for (const seat of winners) {
    const player = room.players[seat];
    if (player.technologies >= 3) {
      eventWinners.push(seat);
    } else {
      player.technologies += 1;
      techWinners.push(seat);
    }
  }
  if (eventWinners.length) {
    const techText = techWinners.length
      ? `${techWinners.map((seat) => room.players[seat].name).join(" and ")} gained technology.`
      : "No winner gained technology.";
    const summary = `${laneNotes.join(" | ")}. ${winners.map((seat) => room.players[seat].name).join(" and ")} won the fight. ${techText} ${eventWinners.map((seat) => room.players[seat].name).join(" and ")} already had 3 technologies and triggered an event.`;
    announce(room, summary);
    resolveEvent(room);
    return;
  }
  const summary = `${laneNotes.join(" | ")}. ${winners.map((seat) => room.players[seat].name).join(" and ")} won the fight and gained technology.`;
  announce(room, summary);
  nextTurn(room);
  room.notice = summary;
  room.noticeId = (room.noticeId || 0) + 1;
}

function acknowledgeFightResults(room, player) {
  if (room.phase !== "fightResults") throw new Error("There are no fight results to acknowledge.");
  player.resultsAcknowledged = true;
  log(room, `${player.name} is ready to leave the fight results.`);
  const participants = livePlayers(room).filter((p) => !p.fightConceded);
  if (participants.every((p) => p.resultsAcknowledged)) {
    finalizeFightResults(room);
  }
}

function selectAction(room, player, action) {
  if (room.phase !== "chooseAction") throw new Error("Roll the action die first.");
  if (player.seat !== room.activePlayer) throw new Error("Only the active player chooses the action.");
  if (!room.actionChoices.includes(action)) throw new Error("That action is not available from this roll.");
  if (action === "craft") beginCraft(room);
  if (action === "burn") beginBurn(room);
  if (action === "event") resolveEvent(room);
  if (action === "fight") beginFight(room);
  if (action === "waygate") {
    if (!checkWaygate(room, player.seat)) nextTurn(room);
  }
}

function chooseBotAction(room, bot) {
  const choices = room.actionChoices || [];
  if (choices.includes("waygate") && bot.technologies >= 3 && livePlayers(room).every((player) => player.seat === bot.seat || bot.gold > player.gold)) return "waygate";
  if (choices.includes("fight") && bot.gold > 0 && bot.mainDeck.length >= 3) return "fight";
  if (choices.includes("event")) return "event";
  if (choices.includes("craft") && bot.sideDeck.length) return "craft";
  if (choices.includes("burn") && bot.mainDeck.length) return "burn";
  return choices[0];
}

function botBetAmount(room, bot) {
  const cap = Math.min(room.fight?.maxBet || MAX_FIGHT_BET, bot.gold);
  const current = room.fight?.currentBet || 1;
  if (!room.fight?.opened) return Math.max(1, Math.min(cap, 2));
  if (current < cap && bot.gold >= current + 2 && bot.technologies < 2) return Math.min(cap, current + 1);
  return Math.min(cap, current);
}

function runCampaignBots(room) {
  if (!room?.campaign || room.phase === "gameOver") return false;
  let actedAny = false;
  for (let step = 0; step < 80; step += 1) {
    const botPlayers = livePlayers(room).filter((player) => player.isBot && !player.fightConceded);
    let acted = false;

    if (room.phase === "turnStart") {
      const active = room.players[room.activePlayer];
      if (active?.isBot) {
        startActionRoll(room);
        acted = true;
      }
    } else if (room.phase === "chooseAction") {
      const active = room.players[room.activePlayer];
      if (active?.isBot) {
        selectAction(room, active, chooseBotAction(room, active));
        acted = true;
      }
    } else if (room.phase === "craft" || room.phase === "burn") {
      for (const bot of botPlayers) {
        if (bot.peek?.length) {
          choosePeekCard(room, bot, bot.peek[0].id);
          acted = true;
          break;
        }
      }
    } else if (room.phase === "fightBet") {
      for (const bot of botPlayers) {
        if (!room.fight.opened && bot.seat !== room.activePlayer) continue;
        if (bot.agreedBet === room.fight.currentBet) continue;
        const amount = botBetAmount(room, bot);
        if (amount >= room.fight.currentBet && amount <= bot.gold) {
          betFight(room, bot, amount > room.fight.currentBet ? "raise" : "agree", amount);
          acted = true;
          break;
        }
        if (room.fight.opened) {
          betFight(room, bot, "concede");
          acted = true;
          break;
        }
      }
    } else if (room.phase === "fightPlace") {
      for (const bot of botPlayers) {
        const lane = bot.fightLanes.findIndex((card) => !card);
        if (lane >= 0 && bot.fightCards.length) {
          placeFightCard(room, bot, lane, bot.fightCards[0].id);
          acted = true;
          break;
        }
      }
    } else if (room.phase === "fightAbility") {
      for (const bot of botPlayers) {
        if (!bot.commanderUsed && !bot.commanderPassed) {
          passCommanderAbility(room, bot);
          acted = true;
          break;
        }
      }
    } else if (room.phase === "fightResults") {
      for (const bot of botPlayers) {
        if (!bot.resultsAcknowledged) {
          acknowledgeFightResults(room, bot);
          acted = true;
          break;
        }
      }
    }

    if (acted) actedAny = true;
    if (!acted || room.phase === "gameOver") break;
  }
  return actedAny;
}

function sanitize(room, token) {
  const viewer = getPlayer(room, token);
  return {
    code: room.code,
    version: room.version || 1,
    factions: Object.values(FACTIONS),
    phase: room.phase,
    turn: room.turn,
    activePlayer: room.activePlayer,
    startingRolls: room.startingRolls,
    actionRoll: room.actionRoll,
    actionChoices: room.actionChoices,
    selectedAction: room.selectedAction,
    fight: room.fight,
    campaign: room.campaign,
    winner: room.winner,
    notice: room.notice,
    noticeId: room.noticeId || 0,
    message: room.message,
    log: room.log,
    maxPlayers: MAX_PLAYERS,
    you: viewer ? viewer.seat : null,
    players: Object.fromEntries(
      seatNumbers().map((seat) => {
        const player = room.players[seat];
        if (!player) return [seat, null];
        const isViewer = viewer && viewer.seat === seat;
        return [
          seat,
          {
            seat,
            name: player.name,
            connected: player.connected,
            isBot: player.isBot,
            factionId: player.factionId,
            faction: getFaction(player),
            accelerationCounters: player.accelerationCounters,
            gold: player.gold,
            technologies: player.technologies,
            mainDeckCount: player.mainDeck.length,
            sideDeckCount: player.sideDeck.length,
            peek: isViewer ? player.peek : player.peek ? player.peek.map(() => null) : null,
            fightCards: isViewer ? player.fightCards : [],
            fightLanes: player.fightLanes.map((card) => {
              if (room.phase === "fightPlace" && card && !isViewer) return { hidden: true };
              return card;
            }),
            commanderUsed: player.commanderUsed,
            commanderPassed: player.commanderPassed,
            fightConceded: player.fightConceded,
            agreedBet: player.agreedBet,
            resultsAcknowledged: player.resultsAcknowledged,
            readyToStart: player.readyToStart
          }
        ];
      })
    )
  };
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function serveStatic(req, res) {
  const requested = req.url === "/" ? "/index.html" : decodeURIComponent(req.url);
  const safePath = path.normalize(requested).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    const types = {
      ".css": "text/css",
      ".html": "text/html",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".js": "text/javascript",
      ".json": "application/json",
      ".png": "image/png",
      ".m4a": "audio/mp4",
      ".mp3": "audio/mpeg",
      ".ogg": "audio/ogg",
      ".svg": "image/svg+xml"
    };
    const type = types[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
}

async function handleApi(req, res) {
  try {
    const body = await readBody(req);
    if (req.url === "/api/health" && req.method === "POST") {
      return sendJson(res, 200, { ok: true, name: "Arms War", rooms: rooms.size });
    }
    if (req.url === "/api/register" && req.method === "POST") {
      return sendJson(res, 200, registerAccount(body));
    }
    if (req.url === "/api/login" && req.method === "POST") {
      return sendJson(res, 200, loginAccount(body));
    }
    if (req.url === "/api/logout" && req.method === "POST") {
      return sendJson(res, 200, logoutAccount(body));
    }
    if (req.url === "/api/social" && req.method === "POST") {
      return sendJson(res, 200, getSocialPayloadForRequest(body));
    }
    if (req.url === "/api/add-friend" && req.method === "POST") {
      const profile = requireAccount(body);
      const friend = getProfile(body.friendName, { existingOnly: true });
      if (!friend?.passwordHash) throw new Error("That friend needs to create an account first.");
      if (profileKey(profile.name) === profileKey(friend.name)) throw new Error("You cannot add yourself.");
      profile.friends.add(profileKey(friend.name));
      friend.friends.add(profileKey(profile.name));
      saveSocialData();
      return sendJson(res, 200, getSocialPayload(profile.name));
    }
    if (req.url === "/api/send-message" && req.method === "POST") {
      const from = requireAccount(body);
      const to = getProfile(body.to, { existingOnly: true });
      if (!to?.passwordHash) throw new Error("That player needs to create an account first.");
      if (!from.friends.has(profileKey(to.name))) throw new Error("You can only message friends.");
      const text = String(body.text || "").trim().slice(0, 240);
      if (!text) throw new Error("Write a message first.");
      messages.push({
        id: id("msg_"),
        from: from.name,
        to: to.name,
        text,
        sentAt: new Date().toISOString()
      });
      while (messages.length > 300) messages.shift();
      saveSocialData();
      return sendJson(res, 200, getSocialPayload(from.name));
    }
    if (req.url === "/api/create" && req.method === "POST") {
      const room = createRoom(body.name);
      return sendJson(res, 200, { room: sanitize(room, room.players[1].token), token: room.players[1].token });
    }
    if (req.url === "/api/create-campaign" && req.method === "POST") {
      const room = createCampaignRoom(body.name, body.factionId, body.chapterId);
      return sendJson(res, 200, { room: sanitize(room, room.players[1].token), token: room.players[1].token });
    }
    if (req.url === "/api/join" && req.method === "POST") {
      const room = rooms.get(String(body.code || "").toUpperCase());
      if (!room) throw new Error("Room not found.");
      if (room.phase !== "lobby") throw new Error("That game already started.");
      const seat = emptySeat(room);
      if (seat) {
        room.players[seat] = createPlayer(seat, body.name);
        log(room, `${room.players[seat].name} joined the room as Player ${seat}.`);
        notifyRoom(room);
        return sendJson(res, 200, { room: sanitize(room, room.players[seat].token), token: room.players[seat].token });
      }
      throw new Error(`That table already has ${MAX_PLAYERS} players.`);
    }
    if (req.url === "/api/state" && req.method === "POST") {
      const room = rooms.get(String(body.code || "").toUpperCase());
      if (!room) throw new Error("Room not found.");
      if (runCampaignBots(room)) notifyRoom(room);
      return sendJson(res, 200, { room: sanitize(room, body.token) });
    }

    const room = rooms.get(String(body.code || "").toUpperCase());
    if (!room) throw new Error("Room not found.");
    const player = getPlayer(room, body.token);
    if (!player) throw new Error("You are spectating or your player token is missing.");

    if (req.url === "/api/start" && req.method === "POST") {
      if (livePlayers(room).length < 2) throw new Error("At least two players must join first.");
      if (room.phase !== "lobby") throw new Error("This game already started.");
      player.readyToStart = true;
      if (livePlayers(room).every((p) => p.readyToStart)) {
        startGame(room);
      } else {
        log(room, `${player.name} is ready. Waiting on the other players to start.`);
      }
    } else if (req.url === "/api/select-faction" && req.method === "POST") {
      if (room.phase !== "lobby") throw new Error("Factions can only be chosen in the lobby.");
      if (!FACTIONS[body.factionId]) throw new Error("Choose one of the available factions.");
      player.factionId = body.factionId;
      applyFactionCardIdentity(player);
      player.readyToStart = false;
      log(room, `${player.name} chose ${FACTIONS[body.factionId].name}.`);
    } else if (req.url === "/api/roll-action" && req.method === "POST") {
      if (room.phase !== "turnStart") throw new Error("It is not time to roll.");
      if (player.seat !== room.activePlayer) throw new Error("Only the active player can roll.");
      startActionRoll(room);
    } else if (req.url === "/api/select-action" && req.method === "POST") {
      selectAction(room, player, body.action);
    } else if (req.url === "/api/choose-peek" && req.method === "POST") {
      choosePeekCard(room, player, body.cardId);
    } else if (req.url === "/api/bet" && req.method === "POST") {
      betFight(room, player, body.betAction, body.amount);
    } else if (req.url === "/api/place-fight-card" && req.method === "POST") {
      placeFightCard(room, player, Number(body.lane), body.cardId);
    } else if (req.url === "/api/use-commander" && req.method === "POST") {
      useCommanderAbility(room, player, body);
    } else if (req.url === "/api/pass-commander" && req.method === "POST") {
      passCommanderAbility(room, player);
    } else if (req.url === "/api/ack-results" && req.method === "POST") {
      acknowledgeFightResults(room, player);
    } else {
      return sendJson(res, 404, { error: "Unknown endpoint." });
    }
    runCampaignBots(room);
    notifyRoom(room);
    return sendJson(res, 200, { room: sanitize(room, body.token) });
  } catch (error) {
    return sendJson(res, 400, { error: error.message });
  }
}

loadSocialData();

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/stream") && req.method === "GET") {
    handleRoomStream(req, res);
    return;
  }
  if (req.url.startsWith("/api/")) {
    handleApi(req, res);
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`Arms War running at http://localhost:${PORT}`);
});
