const express = require("express");
const Websocket = require("ws");
const path = require("path");

const app = express();

app.use(
  express.static(path.join(__dirname, "public"), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".js")) {
        res.setHeader("Content-Type", "application/javascript");
      } else if (filePath.endsWith(".css")) {
        res.setHeader("Content-Type", "text/css");
      } else if (filePath.endsWith(".png")) {
        res.setHeader("Content-Type", "image/png");
      } else if (filePath.endsWith(".mp3")) {
        res.setHeader("Content-Type", "audio/mpeg");
      }
    },
    index: false,
    redirect: false,
  })
);

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 3000;

const server = app.listen(port, function () {
  console.log(`Server is ready on port ${port}...`);
});

const wss = new Websocket.WebSocketServer({ server });

let games = {};
let waitingRoom = [];

function createGame(players) {
  const gameId = `game_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;

  console.log(
    `Creating new game with ID: ${gameId}, Players: ${players
      .map((p) => p.name)
      .join(", ")}`
  );

  const gamePlayers = players.map((player) => {
    console.log(`Adding player to game: ${player.name} (${player.id})`);
    return {
      id: player.id,
      name: player.name,
      dice: Array(5).fill(0),
      diceCount: 5,
      socket: player.socket,
    };
  });

  games[gameId] = {
    id: gameId,
    players: gamePlayers,
    currentPlayerIndex: 0,
    lastBid: null,
    gameState: "waiting", // waiting, rolling, bidding, revealing
    roundNumber: 0,
    createdAt: Date.now(),
  };

  return gameId;
}

function rollDice(player) {
  for (let i = 0; i < player.diceCount; i++) {
    player.dice[i] = Math.floor(Math.random() * 6) + 1;
  }
}

function startGame(gameId) {
  const game = games[gameId];
  if (!game) {
    console.error(`Cannot start non-existent game: ${gameId}`);
    return false;
  }

  console.log(`Starting game ${gameId} with ${game.players.length} players`);

  game.players.forEach((player) => {
    rollDice(player);
    console.log(
      `Rolled dice for ${player.name} (${player.id}): ${player.dice.join(", ")}`
    );
  });

  game.gameState = "bidding";
  game.currentPlayerIndex = Math.floor(Math.random() * game.players.length);
  game.roundNumber = 1;

  const firstPlayer = game.players[game.currentPlayerIndex];
  console.log(`First player will be: ${firstPlayer.name} (${firstPlayer.id})`);

  broadcastToGame(gameId, {
    action: "gameStarted",
    gameId: gameId,
    currentPlayer: firstPlayer.id,
    roundNumber: game.roundNumber,
  });

  setTimeout(() => {
    game.players.forEach((player) => {
      console.log(
        `Sending initial state to player ${player.name} (${player.id})`
      );
      sendPlayerState(gameId, player.id);
    });
  }, 100);

  return true;
}

function sendPlayerState(gameId, playerId) {
  const game = games[gameId];
  if (!game) {
    console.error(`Cannot send player state for non-existent game: ${gameId}`);
    return;
  }

  const player = game.players.find((p) => p.id === playerId);

  if (!player) {
    console.error(`Player ${playerId} not found in game ${gameId}`);
    return;
  }

  if (!player.socket || player.socket.readyState !== Websocket.OPEN) {
    console.error(
      `Cannot send state to player ${player.name} (${playerId}): No open socket connection`
    );
    return;
  }

  console.log(
    `Sending state to ${player.name} (${playerId}). Dice: ${player.dice
      .slice(0, player.diceCount)
      .join(", ")}`
  );

  const otherPlayers = game.players
    .filter((p) => p.id !== playerId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      diceCount: p.diceCount,
      isCurrentPlayer:
        game.currentPlayerIndex ===
        game.players.findIndex((gp) => gp.id === p.id),
    }));

  const playerData = {
    action: "updatePlayerState",
    gameId: gameId,
    dice: player.dice.slice(0, player.diceCount), // Only send the active dice
    diceCount: player.diceCount,
    otherPlayers: otherPlayers,
    isMyTurn: game.players[game.currentPlayerIndex].id === playerId,
    lastBid: game.lastBid,
    roundNumber: game.roundNumber,
  };

  try {
    player.socket.send(JSON.stringify(playerData));
  } catch (err) {
    console.error(
      `Error sending state to player ${player.name} (${playerId}):`,
      err
    );
  }
}

function broadcastToGame(gameId, message) {
  const game = games[gameId];
  if (!game) {
    console.error(`Cannot broadcast to non-existent game: ${gameId}`);
    return;
  }

  console.log(`Broadcasting to game ${gameId}: ${message.action}`);

  let deliveredCount = 0;

  game.players.forEach((player) => {
    if (!player.socket) {
      console.error(
        `Player ${player.name} (${player.id}) has no socket connection`
      );
      return;
    }

    try {
      if (player.socket.readyState === Websocket.OPEN) {
        const messageStr = JSON.stringify(message);
        player.socket.send(messageStr);
        deliveredCount++;
      } else {
        console.warn(
          `Socket not open for player ${player.name} (${player.id}). State: ${player.socket.readyState}`
        );
      }
    } catch (err) {
      console.error(
        `Error sending to player ${player.name} (${player.id}):`,
        err
      );
    }
  });

  console.log(
    `Message delivered to ${deliveredCount}/${game.players.length} players`
  );
}

function processBid(gameId, playerId, bid) {
  const game = games[gameId];
  if (!game || game.gameState !== "bidding") {
    console.log(
      `Game not found or not in bidding state: ${gameId}, state: ${
        game ? game.gameState : "undefined"
      }`
    );
    return false;
  }

  const playerIndex = game.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) {
    console.log(`Player ${playerId} not found in game ${gameId}`);
    return false;
  }

  const currentPlayer = game.players[game.currentPlayerIndex];
  if (currentPlayer.id !== playerId) {
    console.log(
      `Not player's turn. Expected: ${currentPlayer.id}, Actual: ${playerId}`
    );
    return false;
  }

  if (game.lastBid) {
    const lastBid = game.lastBid;
    const isHigherBid =
      bid.quantity > lastBid.quantity ||
      (bid.quantity === lastBid.quantity && bid.value > lastBid.value);

    if (!isHigherBid) {
      console.log(
        `Invalid bid: ${JSON.stringify(bid)}, last bid: ${JSON.stringify(
          lastBid
        )}. Bid must be higher in quantity or same quantity with higher value.`
      );
      return {
        success: false,
        reason: "Your guess must be higher than the previous guess.",
      };
    }
  }

  game.lastBid = bid;

  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;

  while (game.players[game.currentPlayerIndex].diceCount === 0) {
    game.currentPlayerIndex =
      (game.currentPlayerIndex + 1) % game.players.length;
    if (game.currentPlayerIndex === playerIndex) {
      break;
    }
  }

  const nextPlayer = game.players[game.currentPlayerIndex];
  broadcastToGame(gameId, {
    action: "newBid",
    playerId: playerId,
    playerName: currentPlayer.name,
    bid: bid,
    nextPlayerId: nextPlayer.id,
  });

  console.log(
    `Bid successful. Player: ${playerId}, Bid: ${JSON.stringify(
      bid
    )}, Next player: ${nextPlayer.id}`
  );
  return { success: true };
}

function processChallenge(gameId, playerId) {
  const game = games[gameId];
  if (!game || game.gameState !== "bidding" || !game.lastBid) {
    console.log(
      `Invalid challenge: Game ${gameId} not found, not in bidding state, or no last bid`
    );
    return false;
  }

  const playerIndex = game.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) {
    console.log(`Player ${playerId} not found in game ${gameId} for challenge`);
    return false;
  }

  const currentPlayer = game.players[game.currentPlayerIndex];
  if (currentPlayer.id !== playerId) {
    console.log(
      `Not player's turn for challenge. Expected: ${currentPlayer.id}, Actual: ${playerId}`
    );
    return false;
  }

  console.log(
    `Processing challenge from player ${currentPlayer.name} (${playerId})`
  );

  const lastBidderIndex =
    (game.currentPlayerIndex - 1 + game.players.length) % game.players.length;
  const lastBidder = game.players[lastBidderIndex];

  console.log(
    `Last bidder was ${lastBidder.name} (${lastBidder.id}) who bid ${game.lastBid.quantity} ${game.lastBid.value}'s`
  );

  const bid = game.lastBid;
  let totalMatching = 0;
  let diceDetails = [];

  game.players.forEach((player) => {
    if (player.diceCount > 0) {
      const playerMatching = player.dice
        .slice(0, player.diceCount)
        .filter((die) => {
          return die === bid.value || die === 1;
        }).length;

      totalMatching += playerMatching;

      diceDetails.push({
        playerId: player.id,
        playerName: player.name,
        matching: playerMatching,
        totalDice: player.diceCount,
      });

      console.log(
        `${player.name}'s dice (${player.dice
          .slice(0, player.diceCount)
          .join(", ")}) has ${playerMatching} matching dice`
      );
    }
  });

  console.log(`Total matching dice in game: ${totalMatching}`);
  const bidSuccessful = totalMatching >= bid.quantity;
  let loser;

  if (bidSuccessful) {
    loser = currentPlayer;
    console.log(
      `Bid was correct (${totalMatching} >= ${bid.quantity}). Challenger ${currentPlayer.name} loses.`
    );
  } else {
    loser = lastBidder;
    console.log(
      `Bid was incorrect (${totalMatching} < ${bid.quantity}). Bidder ${lastBidder.name} loses.`
    );
  }

  if (loser.diceCount > 0) {
    loser.diceCount--;
    console.log(`${loser.name} now has ${loser.diceCount} dice left`);
  }

  const loserIndex = game.players.findIndex((p) => p.id === loser.id);
  if (loserIndex !== -1) {
    game.currentPlayerIndex = loserIndex;
    console.log(
      `Next round will start with the loser: ${loser.name} at index ${loserIndex}`
    );
  } else {
    console.warn(
      `Could not find loser ${loser.name} (${loser.id}) in player list to set next turn.`
    );
  }

  game.gameState = "revealing";

  const allDice = game.players
    .filter((p) => p.diceCount > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      dice: p.dice.slice(0, p.diceCount),
    }));

  broadcastToGame(gameId, {
    action: "challengeResult",
    challengerId: currentPlayer.id,
    challengerName: currentPlayer.name,
    bidderId: lastBidder.id,
    bidderName: lastBidder.name,
    bid: bid,
    totalMatching: totalMatching,
    diceDetails: diceDetails,
    bidSuccessful: bidSuccessful,
    allDice: allDice,
    loserId: loser.id,
    loserName: loser.name,
    loserNewDiceCount: loser.diceCount,
  });

  const playersWithDice = game.players.filter((p) => p.diceCount > 0);
  if (playersWithDice.length <= 1) {
    if (playersWithDice.length === 1) {
      const winner = playersWithDice[0];
      console.log(`Game over. ${winner.name} wins!`);

      broadcastToGame(gameId, {
        action: "gameOver",
        winnerId: winner.id,
        winnerName: winner.name,
      });
    } else {
      console.log(`Game over. No players left with dice!`);

      broadcastToGame(gameId, {
        action: "gameOver",
        reason: "noDice",
      });
    }

    setTimeout(() => {
      if (games[gameId]) {
        console.log(`Removing game ${gameId} after game over`);
        delete games[gameId];
      }
    }, 10000);
  } else {
    setTimeout(() => {
      startNewRound(gameId);
    }, 5000);
  }

  return true;
}

function startNewRound(gameId) {
  const game = games[gameId];
  if (!game) {
    console.error(`Cannot start new round for non-existent game: ${gameId}`);
    return false;
  }

  console.log(`Starting new round for game ${gameId}`);
  game.players.forEach((player) => {
    if (player.diceCount > 0) {
      rollDice(player);
      console.log(
        `Rolled dice for ${player.name} (${player.id}): ${player.dice
          .slice(0, player.diceCount)
          .join(", ")}`
      );
    }
  });

  game.lastBid = null;
  game.gameState = "bidding";
  game.roundNumber++;

  let startingPlayerIndex = game.currentPlayerIndex;

  if (game.players[startingPlayerIndex].diceCount === 0) {
    let nextPlayerIndex = (startingPlayerIndex + 1) % game.players.length;
    let loopCheck = 0;

    while (game.players[nextPlayerIndex].diceCount === 0) {
      nextPlayerIndex = (nextPlayerIndex + 1) % game.players.length;
      loopCheck++;
      if (loopCheck >= game.players.length) {
        console.error(
          `Could not find player with dice to start new round. This should not happen.`
        );
        return false;
      }
    }

    startingPlayerIndex = nextPlayerIndex;
  }

  game.currentPlayerIndex = startingPlayerIndex;

  const firstPlayer = game.players[game.currentPlayerIndex];
  console.log(
    `First player for round ${game.roundNumber} will be: ${firstPlayer.name} (${firstPlayer.id})`
  );

  broadcastToGame(gameId, {
    action: "newRound",
    gameId: gameId,
    roundNumber: game.roundNumber,
    currentPlayer: firstPlayer.id,
  });

  setTimeout(() => {
    game.players.forEach((player) => {
      if (player.diceCount > 0) {
        console.log(
          `Sending state to player ${player.name} (${player.id}) for new round`
        );
        sendPlayerState(gameId, player.id);
      }
    });
  }, 100);

  return true;
}

setInterval(() => {
  const now = Date.now();
  const staleGameIds = [];

  for (const gameId in games) {
    const game = games[gameId];
    const gameAge = now - (game.createdAt || 0);
    const activePlayers = game.players.filter(
      (p) =>
        p.diceCount > 0 && p.socket && p.socket.readyState === Websocket.OPEN
    ).length;

    if (gameAge > 3600000 || (activePlayers === 0 && gameAge > 300000)) {
      staleGameIds.push(gameId);
    }
  }
  staleGameIds.forEach((gameId) => {
    console.log(`Cleaning up stale game: ${gameId}`);
    delete games[gameId];
  });

  if (staleGameIds.length > 0) {
    console.log(`Cleaned up ${staleGameIds.length} stale games`);
  }
}, 300000); // Run every 5 minutes

function findGameIdForPlayer(playerId) {
  for (const gameId in games) {
    const game = games[gameId];
    if (game.players.some((player) => player.id === playerId)) {
      return gameId;
    }
  }
  return null;
}

wss.on("connection", function connection(ws) {
  console.log("Client Connected!");

  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000000);
  const playerId = `player_${timestamp}_${random}`;
  console.log(`SERVER: Generated playerId ${playerId} for new connection.`);

  let playerName = null;
  let currentGameId = null;
  ws.gameState = "lobby";

  ws.playerId = playerId;

  ws.on("error", function (err) {
    console.error("Error with socket:", err);
  });

  ws.send(
    JSON.stringify({
      action: "connected",
      playerId: playerId,
    })
  );

  console.log(`New connection established. Player ID: ${playerId}`);

  ws.on("message", function (data) {
    try {
      let message;
      try {
        message = JSON.parse(data);
      } catch (parseError) {
        console.error("Failed to parse message:", data);
        ws.send(
          JSON.stringify({
            action: "error",
            message: "Invalid message format",
          })
        );
        return;
      }

      console.log(
        `Received message from ${playerId} (${playerName || "unnamed"}):`,
        message.action
      );

      if (
        (message.action === "makeBid" || message.action === "challenge") &&
        !currentGameId
      ) {
        currentGameId = findGameIdForPlayer(playerId);
        console.log(
          `Recovered game ID for player ${playerId}: ${currentGameId}`
        );
      }

      switch (message.action) {
        case "setName":
          playerName = message.name.trim();
          if (!playerName) {
            ws.send(
              JSON.stringify({
                action: "error",
                message: "Name cannot be empty",
              })
            );
            break;
          }

          console.log(`Player ${playerId} set name to ${playerName}`);
          ws.send(
            JSON.stringify({
              action: "nameSet",
              name: playerName,
            })
          );
          break;

        case "joinWaitingRoom":
          if (!playerName) {
            ws.send(
              JSON.stringify({
                action: "error",
                message: "Please set your name first",
              })
            );
            break;
          }

          const existingIndex = waitingRoom.findIndex((p) => p.id === playerId);
          if (existingIndex !== -1) {
            waitingRoom.splice(existingIndex, 1);
          }

          waitingRoom.push({
            id: playerId,
            name: playerName,
            socket: ws,
          });

          ws.gameState = "waiting";

          console.log(
            `Player ${playerName} (${playerId}) joined waiting room. Total waiting: ${waitingRoom.length}`
          );

          wss.clients.forEach(function (client) {
            if (client.readyState === Websocket.OPEN) {
              if (client.gameState === "waiting" || !client.gameState) {
                client.send(
                  JSON.stringify({
                    action: "waitingRoomUpdate",
                    players: waitingRoom.map((p) => ({
                      id: p.id,
                      name: p.name,
                    })),
                  })
                );
              }
            }
          });

          if (waitingRoom.length >= 2) {
            const gamePlayers = [...waitingRoom];
            waitingRoom = [];

            console.log(`Starting new game with ${gamePlayers.length} players`);

            const gameId = createGame(gamePlayers);

            gamePlayers.forEach((player) => {
              if (player.socket) {
                player.socket.gameId = gameId;
                player.socket.gameState = "playing";

                if (player.id === playerId) {
                  currentGameId = gameId;
                  console.log(`Set currentGameId for ${playerId} to ${gameId}`);
                }
              }
            });

            startGame(gameId);
          }
          break;

        case "makeBid":
          if (!currentGameId) {
            currentGameId = findGameIdForPlayer(playerId);

            if (!currentGameId) {
              console.log(
                `Player ${playerId} tried to make a bid but is not in a game`
              );
              ws.send(
                JSON.stringify({
                  action: "error",
                  message: "You are not in a game",
                })
              );
              break;
            }
          }

          console.log(
            `Player ${playerId} is making a bid in game ${currentGameId}: ${message.quantity} ${message.value}'s`
          );

          const bidResult = processBid(currentGameId, playerId, {
            quantity: parseInt(message.quantity, 10),
            value: parseInt(message.value, 10),
          });

          if (!bidResult.success) {
            console.log(
              `Bid failed for player ${playerId}: ${bidResult.reason}`
            );
            ws.send(
              JSON.stringify({
                action: "error",
                message: bidResult.reason || "Invalid bid",
              })
            );
          }
          break;

        case "challenge":
          if (!currentGameId) {
            currentGameId = findGameIdForPlayer(playerId);

            if (!currentGameId) {
              console.log(
                `Player ${playerId} tried to challenge but is not in a game`
              );
              ws.send(
                JSON.stringify({
                  action: "error",
                  message: "You are not in a game",
                })
              );
              break;
            }
          }

          console.log(
            `Player ${playerId} is challenging in game ${currentGameId}`
          );

          const challengeSuccess = processChallenge(currentGameId, playerId);

          if (!challengeSuccess) {
            console.log(`Challenge failed for player ${playerId}`);
            ws.send(
              JSON.stringify({
                action: "error",
                message: "Invalid challenge",
              })
            );
          }
          break;

        default:
          console.log(
            `Unknown message action from ${playerId}: ${message.action}`
          );
      }
    } catch (err) {
      console.error(`Error processing message from ${playerId}:`, err);
      ws.send(
        JSON.stringify({
          action: "error",
          message: "Server error processing your request",
        })
      );
    }
  });

  ws.on("close", function () {
    console.log(
      `Client disconnected: ${playerName || "unnamed"} (${playerId})`
    );

    const waitingIndex = waitingRoom.findIndex((p) => p.id === playerId);
    if (waitingIndex !== -1) {
      console.log(`Removing player ${playerId} from waiting room`);
      waitingRoom.splice(waitingIndex, 1);

      wss.clients.forEach(function (client) {
        if (client.readyState === Websocket.OPEN) {
          if (client.gameState === "waiting" || !client.gameState) {
            client.send(
              JSON.stringify({
                action: "waitingRoomUpdate",
                players: waitingRoom.map((p) => ({ id: p.id, name: p.name })),
              })
            );
          }
        }
      });
    }

    if (!currentGameId) {
      currentGameId = findGameIdForPlayer(playerId);
    }

    if (currentGameId && games[currentGameId]) {
      const game = games[currentGameId];
      console.log(`Player ${playerId} disconnected from game ${currentGameId}`);

      const playerIndex = game.players.findIndex((p) => p.id === playerId);

      if (playerIndex !== -1) {
        const disconnectedPlayer = game.players[playerIndex];
        console.log(
          `Found player ${disconnectedPlayer.name} at index ${playerIndex}`
        );

        disconnectedPlayer.diceCount = 0;
        disconnectedPlayer.socket = null;

        const playersWithDice = game.players.filter((p) => p.diceCount > 0);
        console.log(`Players with dice remaining: ${playersWithDice.length}`);

        if (playersWithDice.length <= 1) {
          if (playersWithDice.length === 1) {
            const winner = playersWithDice[0];
            console.log(`Game over. ${winner.name} wins due to disconnections`);

            broadcastToGame(currentGameId, {
              action: "gameOver",
              winnerId: winner.id,
              winnerName: winner.name,
              reason: "disconnect",
            });
          } else {
            console.log(`Game over. All players disconnected`);

            broadcastToGame(currentGameId, {
              action: "gameOver",
              reason: "allDisconnected",
            });
          }

          delete games[currentGameId];
        } else if (game.currentPlayerIndex === playerIndex) {
          let nextPlayerIndex =
            (game.currentPlayerIndex + 1) % game.players.length;
          let loopCheck = 0;

          while (game.players[nextPlayerIndex].diceCount === 0) {
            nextPlayerIndex = (nextPlayerIndex + 1) % game.players.length;
            loopCheck++;

            if (loopCheck >= game.players.length) {
              console.error(
                `Could not find next player with dice. This should not happen.`
              );
              break;
            }
          }

          game.currentPlayerIndex = nextPlayerIndex;
          const nextPlayer = game.players[nextPlayerIndex];

          console.log(
            `It was disconnected player's turn. Next player: ${nextPlayer.name}`
          );

          broadcastToGame(currentGameId, {
            action: "playerDisconnected",
            playerId: playerId,
            playerName: disconnectedPlayer.name,
            nextPlayerId: nextPlayer.id,
          });
        } else {
          console.log(
            `Notifying other players about disconnection of ${disconnectedPlayer.name}`
          );

          broadcastToGame(currentGameId, {
            action: "playerDisconnected",
            playerId: playerId,
            playerName: disconnectedPlayer.name,
          });
        }
      }
    }
  });
});
