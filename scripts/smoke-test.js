const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = process.env.SMOKE_PORT || "4183";
const BASE_URL = `http://127.0.0.1:${PORT}`;
const FACTIONS = ["rumin", "sheen", "frumo", "bizi"];
const CANONICAL_FACTIONS = [
  "rumin", "sheen", "frumo", "bizi", "mekan", "jali", "gracus", "indela", "ingles", "mercaw", "mtano",
  "russo", "khevar", "vardun", "qhantari", "sahravi", "intari", "thalassari", "zynarth", "astral-vanguard",
  "voltari", "xendra", "morphlings"
];
const DATA_FILE = path.join(os.tmpdir(), `arms-war-smoke-${Date.now()}.json`);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function post(path, body = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(`${path} failed: ${data.error || response.statusText}`);
  }
  return data;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await post("/api/health");
      return;
    } catch (error) {
      await delay(100);
    }
  }
  throw new Error("Smoke test server did not start.");
}

async function state(code, token) {
  return (await post("/api/state", { code, token })).room;
}

async function getViewer(code, player) {
  const room = await state(code, player.token);
  return { room, me: room.players[player.seat] };
}

async function finishSharedDeckAction(code, players) {
  for (const player of players) {
    const { room, me } = await getViewer(code, player);
    if (room.phase !== "craft" && room.phase !== "burn") return room;
    if (me.peek?.length) {
      await post("/api/choose-peek", { code, token: player.token, cardId: me.peek[0].id });
    }
  }
  return state(code, players[0].token);
}

async function findFight(code, players) {
  for (let turn = 0; turn < 80; turn += 1) {
    let room = await state(code, players[0].token);
    if (room.phase === "fightBet") return room;
    if (room.phase !== "turnStart") {
      if (room.phase === "craft" || room.phase === "burn") {
        room = await finishSharedDeckAction(code, players);
      } else {
        throw new Error(`Unexpected phase while looking for a fight: ${room.phase}`);
      }
      if (room.phase === "fightBet") return room;
    }

    const active = players.find((player) => player.seat === room.activePlayer);
    room = (await post("/api/roll-action", { code, token: active.token })).room;
    const choice = room.actionChoices.includes("fight") ? "fight" : room.actionChoices[0];
    room = (await post("/api/select-action", { code, token: active.token, action: choice })).room;
    if (room.phase === "fightBet") return room;
    if (room.phase === "craft" || room.phase === "burn") {
      await finishSharedDeckAction(code, players);
    }
  }
  throw new Error("Could not find a fight within 80 turns.");
}

async function placeFightCards(code, player) {
  let { room, me } = await getViewer(code, player);
  for (let lane = 0; lane < 3; lane += 1) {
    const cardId = me.fightCards[0]?.id;
    if (!cardId) throw new Error(`Player ${player.seat} has no fight card for lane ${lane + 1}.`);
    room = (await post("/api/place-fight-card", { code, token: player.token, lane, cardId })).room;
    me = room.players[player.seat];
  }
  return room;
}

async function testAccounts() {
  const suffix = Date.now().toString(36);
  const oneName = `SmokeAcctA${suffix}`;
  const twoName = `SmokeAcctB${suffix}`;
  const one = await post("/api/register", { name: oneName, password: "testpass1" });
  const two = await post("/api/register", { name: twoName, password: "testpass2" });
  if (!one.accountToken || !two.accountToken) throw new Error("Account registration did not return tokens.");

  const befriended = await post("/api/add-friend", {
    accountToken: one.accountToken,
    friendName: twoName
  });
  if (!befriended.profile.friends.includes(twoName)) throw new Error("Friend was not added to the saved account.");

  await post("/api/send-message", {
    accountToken: one.accountToken,
    to: twoName,
    text: "Smoke test message"
  });
  const inbox = await post("/api/social", { accountToken: two.accountToken });
  if (!inbox.messages.some((message) => message.from === oneName && message.text === "Smoke test message")) {
    throw new Error("Friend message was not visible to the recipient.");
  }
}

async function testCampaignMode() {
  const created = await post("/api/create-campaign", {
    name: "Campaign Smoke",
    factionId: "rumin",
    chapterId: "brothers-of-rumie"
  });
  if (!created.token) throw new Error("Campaign creation did not return a player token.");
  if (!created.room?.campaign) throw new Error("Campaign room did not include campaign details.");
  if (!created.room.players[2]?.isBot) throw new Error("Campaign opponent was not marked as a bot.");
  if (created.room.players[2]?.factionId !== "frumo") {
    throw new Error("Campaign opponent faction did not match the chapter.");
  }

  let room = created.room;
  for (let step = 0; step < 40 && room.phase !== "gameOver"; step += 1) {
    const me = room.players[room.you];
    if (room.phase === "turnStart" && room.activePlayer === room.you) {
      room = (await post("/api/roll-action", { code: room.code, token: created.token })).room;
    } else if (room.phase === "chooseAction" && room.activePlayer === room.you) {
      const action = room.actionChoices.includes("fight") ? "fight" : room.actionChoices[0];
      room = (await post("/api/select-action", { code: room.code, token: created.token, action })).room;
    } else if ((room.phase === "craft" || room.phase === "burn") && me.peek?.length) {
      room = (await post("/api/choose-peek", { code: room.code, token: created.token, cardId: me.peek[0].id })).room;
    } else if (room.phase === "fightBet") {
      const amount = Math.max(1, Math.min(5, me.gold, room.fight.currentBet || 1));
      room = (await post("/api/bet", { code: room.code, token: created.token, betAction: "bet", amount })).room;
    } else if (room.phase === "fightPlace" && me.fightCards?.length) {
      const lane = me.fightLanes.findIndex((card) => !card);
      room = (await post("/api/place-fight-card", { code: room.code, token: created.token, lane, cardId: me.fightCards[0].id })).room;
    } else if (room.phase === "fightAbility" && !me.commanderUsed && !me.commanderPassed) {
      room = (await post("/api/pass-commander", { code: room.code, token: created.token })).room;
    } else if (room.phase === "fightResults" && !me.resultsAcknowledged) {
      room = (await post("/api/ack-results", { code: room.code, token: created.token })).room;
    } else {
      room = await state(room.code, created.token);
    }
  }
  if (!["turnStart", "chooseAction", "craft", "burn", "fightBet", "fightPlace", "fightAbility", "fightResults", "gameOver"].includes(room.phase)) {
    throw new Error(`Campaign smoke ended in an unexpected phase: ${room.phase}.`);
  }
}

async function run() {
  await testAccounts();
  await testCampaignMode();

  const created = await post("/api/create", { name: "Smoke One" });
  const availableFactions = new Set(created.room.factions.map((faction) => faction.id));
  for (const factionId of CANONICAL_FACTIONS) {
    if (!availableFactions.has(factionId)) throw new Error(`Missing playable faction: ${factionId}`);
  }
  const code = created.room.code;
  const players = [{ name: "Smoke One", token: created.token, seat: created.room.you }];

  for (const name of ["Smoke Two", "Smoke Three", "Smoke Four"]) {
    const joined = await post("/api/join", { code, name });
    players.push({ name, token: joined.token, seat: joined.room.you });
  }

  for (const [index, player] of players.entries()) {
    await post("/api/select-faction", { code, token: player.token, factionId: FACTIONS[index] });
  }
  const themedRoom = await state(code, players[0].token);
  for (const player of Object.values(themedRoom.players).filter(Boolean)) {
    if (![...(player.mainDeck || []), ...(player.sideDeck || [])].every((card) => card.title && card.ability && card.effectId && card.effectAmount && card.factionId === player.factionId)) {
      throw new Error(`Faction card identity was not applied for ${player.factionId}.`);
    }
  }
  for (const player of players) {
    await post("/api/start", { code, token: player.token });
  }

  let room = await findFight(code, players);
  const firstViewerRoom = await state(code, players[0].token);
  if (!firstViewerRoom.players[players[0].seat].fightCards.length) {
    throw new Error("Viewer could not see their own fight hand.");
  }
  const visibleOpponentHand = players
    .filter((player) => player.seat !== players[0].seat)
    .some((player) => firstViewerRoom.players[player.seat].fightCards.length);
  if (visibleOpponentHand) {
    throw new Error("Viewer could see an opponent fight hand before showdown.");
  }
  const active = players.find((player) => player.seat === room.activePlayer);
  const responders = players.filter((player) => player.seat !== active.seat);

  await post("/api/bet", { code, token: active.token, betAction: "bet", amount: 1 });
  room = (await post("/api/bet", { code, token: responders[0].token, betAction: "bet", amount: 5 })).room;
  if (room.fight.currentBet !== 5) {
    throw new Error(`Expected fight wager to increase to 5, got ${room.fight.currentBet}.`);
  }
  await post("/api/bet", { code, token: responders[1].token, betAction: "concede" });
  await post("/api/bet", { code, token: responders[2].token, betAction: "bet", amount: 5 });
  room = (await post("/api/bet", { code, token: active.token, betAction: "bet", amount: 5 })).room;

  if (room.phase !== "fightPlace") {
    throw new Error(`Expected fightPlace after matched wagers, got ${room.phase}.`);
  }
  if (!room.players[responders[1].seat].fightConceded) {
    throw new Error("Conceding player was not marked as conceded.");
  }

  const remaining = players.filter((player) => player.seat !== responders[1].seat);
  for (const player of remaining) {
    room = await placeFightCards(code, player);
  }
  if (room.phase !== "fightAbility") {
    throw new Error(`Expected fightAbility after cards were placed, got ${room.phase}.`);
  }

  for (const player of remaining) {
    room = (await post("/api/pass-commander", { code, token: player.token })).room;
  }
  if (room.phase !== "fightResults") {
    throw new Error(`Expected fightResults after commander passes, got ${room.phase}.`);
  }
  if (!room.fight?.results?.lanes?.length) {
    throw new Error("Fight results did not include lane details.");
  }

  for (const player of remaining) {
    room = (await post("/api/ack-results", { code, token: player.token })).room;
  }
  if (room.phase !== "turnStart" && room.phase !== "gameOver") {
    throw new Error(`Expected the fight to finish, got ${room.phase}.`);
  }
  for (const player of players) {
    const viewerRoom = await state(code, player.token);
    const seatState = viewerRoom.players[player.seat];
    const cardTotal = seatState.mainDeckCount + seatState.sideDeckCount + seatState.fightCards.length + seatState.fightLanes.filter(Boolean).length;
    if (cardTotal !== 52) {
      throw new Error(`Player ${player.seat} should still have 52 cards after the fight, got ${cardTotal}.`);
    }
  }

  console.log(`Smoke test passed: ${code} reached ${room.phase} with ${players.length} players.`);
}

async function main() {
  try {
    fs.rmSync(DATA_FILE, { force: true });
  } catch (error) {
  }
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT, ARMS_WAR_DATA_FILE: DATA_FILE },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForServer();
    await run();
  } finally {
    child.kill();
  }

  if (stderr.trim()) {
    console.warn(stderr.trim());
  }
  try {
    fs.rmSync(DATA_FILE, { force: true });
  } catch (error) {
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
