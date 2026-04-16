Vue.createApp({
  data: function () {
    return {
      socket: null,
      gameState: "disconnected", // disconnected, lobby, waiting, playing, gameOver
      playerId: null,
      playerName: "",
      gameId: null,
      dice: [],
      waitingRoomPlayers: [],
      currentPlayerId: null,
      isMyTurn: false,
      lastBid: null,
      lastBidPlayerName: null,
      players: [],
      bidQuantity: 1,
      bidValue: 1,
      roundNumber: 0,
      gameMessage: "",
      errorMessage: "",
      allDiceRevealed: null,
      winner: null,
      totalDiceInGame: 0,
      connectionAttempts: 0,
      maxConnectionAttempts: 5,
      showRules: false,
      canJoin: false,
      backgroundMusicPlaying: false,
      soundEffectsEnabled: true,
      debugMode: false, // Set to true for more console logging
      showSkullAnimation: false,
    };
  },

  computed: {
    canChallenge: function () {
      return this.isMyTurn && this.lastBid !== null;
    },
    currentPlayerName: function () {
      if (!this.currentPlayerId) return "";
      if (this.currentPlayerId === this.playerId) return "Ye";
      const player = this.players.find((p) => p.id === this.currentPlayerId);
      return player ? player.name : "Unknown pirate";
    },
    minBidQuantity: function () {
      if (!this.lastBid) return 1;
      return this.lastBid.value === 6 && this.bidValue === 1
        ? this.lastBid.quantity + 1
        : this.lastBid.quantity;
    },
    minBidValue: function () {
      if (!this.lastBid) return 1;
      return this.lastBid.value < 6 ? this.lastBid.value + 1 : 1;
    },
    validBid: function () {
      if (!this.lastBid) return true;

      const quantity = parseInt(this.bidQuantity);
      const value = parseInt(this.bidValue);
      const lastQuantity = parseInt(this.lastBid.quantity);
      const lastValue = parseInt(this.lastBid.value);

      return (
        quantity > lastQuantity ||
        (quantity === lastQuantity && value > lastValue)
      );
    },
    myDiceCount: function () {
      return this.dice.length;
    },
  },

  methods: {
    logDebug: function (message, data) {
      if (this.debugMode) {
        if (data) {
          console.log(message, data);
        } else {
          console.log(message);
        }
      }
    },

    initializeAudio() {
      const bgMusic = document.getElementById("background-music");
      if (bgMusic) {
        bgMusic.muted = true;
        bgMusic
          .play()
          .then(() => {
            bgMusic.pause();
            bgMusic.muted = false;
          })
          .catch((error) => {
            console.log("Initial audio setup:", error);
          });
      }
    },

    toggleBackgroundMusic() {
      const bgMusic = document.getElementById("background-music");
      if (bgMusic) {
        if (this.backgroundMusicPlaying) {
          bgMusic.pause();
          this.backgroundMusicPlaying = false;
        } else {
          bgMusic.volume = 0.3;
          const playPromise = bgMusic.play();

          if (playPromise !== undefined) {
            playPromise
              .then(() => {
                this.backgroundMusicPlaying = true;
              })
              .catch((error) => {
                console.log("Audio play failed:", error);
                this.backgroundMusicPlaying = false;
              });
          }
        }
      }
    },

    connectSocket: function () {
      if (this.connectionAttempts >= this.maxConnectionAttempts) {
        this.gameMessage =
          "Arrr! The ship's telegraph be broken. Reload the page to try again, matey!";
        return;
      }

      this.connectionAttempts++;
      this.gameMessage = "Looking for pirate friends...";

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.hostname;
      const wsUrl = window.location.hostname.includes("render.com")
        ? `${protocol}//${host}/ws`
        : `${protocol}//${host}:3000`;

      this.logDebug(`Connecting to WebSocket at: ${wsUrl}`);

      this.socket = new WebSocket(wsUrl);

      this.socket.addEventListener("open", () => {
        this.logDebug("WebSocket connection opened");
        this.gameState = "lobby";
        this.gameMessage = "Ready to play! Enter your name to join.";
        this.connectionAttempts = 0;
        this.errorMessage = "";
      });

      this.socket.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(event.data);
          this.logDebug("Received message:", data);
          this.handleSocketMessage(data);
        } catch (err) {
          console.error("Error parsing message:", err);
          this.errorMessage =
            "Blast! There be an error with the captain's orders!";
        }
      });

      this.socket.addEventListener("close", (event) => {
        this.logDebug("WebSocket connection closed", event);
        this.gameState = "disconnected";
        this.gameMessage =
          "Oops! Lost connection. Looking for friends again...";
        const delay = Math.min(
          5000 * Math.pow(1.5, this.connectionAttempts - 1),
          30000
        );
        setTimeout(this.connectSocket, delay);
      });

      this.socket.addEventListener("error", (error) => {
        console.error("WebSocket error:", error);
        this.errorMessage = "Oops! Something went wrong with the connection!";
        this.gameMessage = "Try refreshing the page";
      });
    },

    handleSocketMessage: function (message) {
      this.logDebug("Processing message:", message);

      switch (message.action) {
        case "connected":
          this.playerId = message.playerId;
          console.log(
            `TAB SPECIFIC: Received player ID ${this.playerId} for this tab.`
          );
          this.logDebug(`Connected with player ID: ${this.playerId}`);
          break;

        case "nameSet":
          this.gameMessage = `Ahoy, ${message.name}! Welcome aboard!`;
          this.canJoin = true;
          this.errorMessage = "";
          break;

        case "waitingRoomUpdate":
          this.waitingRoomPlayers = message.players;
          this.gameState = "waiting";

          if (this.waitingRoomPlayers.length === 1) {
            this.gameMessage =
              "Ye be waitin' for more scallywags to join the crew...";
          } else {
            this.gameMessage = `${this.waitingRoomPlayers.length} pirates gathered. The voyage will begin soon!`;
          }
          this.errorMessage = "";
          break;

        case "gameStarted":
          this.gameId = message.gameId;
          this.currentPlayerId = message.currentPlayer;
          this.isMyTurn = this.currentPlayerId === this.playerId;
          this.gameState = "playing";
          this.roundNumber = message.roundNumber;
          this.lastBid = null;
          this.allDiceRevealed = null;

          this.totalDiceInGame = 0;
          this.errorMessage = "";

          this.gameMessage = `<span class="game-started">GAME BEGINS!</span><br>Shake yer bones and ready yer wits!`;

          this.logDebug(
            `Game started. Game ID: ${this.gameId}, My turn: ${this.isMyTurn}`
          );

          this.playDiceSound();
          break;

        case "updatePlayerState":
          this.dice = message.dice;
          this.players = message.otherPlayers;

          if (message.gameId && !this.gameId) {
            this.gameId = message.gameId;
            this.logDebug(`Updated game ID: ${this.gameId}`);
          }

          if (message.isMyTurn !== undefined) {
            this.isMyTurn = message.isMyTurn;
          }

          if (message.lastBid) {
            this.lastBid = message.lastBid;
          }

          if (message.roundNumber) {
            this.roundNumber = message.roundNumber;
          }

          this.totalDiceInGame = this.dice.length;
          this.players.forEach((player) => {
            this.totalDiceInGame += player.diceCount;
          });

          this.dice.sort((a, b) => a - b);

          this.logDebug(
            `Updated player state. My dice: ${this.dice.join(", ")}. My turn: ${
              this.isMyTurn
            }`
          );

          if (this.isMyTurn) {
            const suggestion = this.getBidSuggestion();
            this.bidQuantity = suggestion.quantity;
            this.bidValue = suggestion.value;
          }
          break;

        case "newBid":
          this.lastBid = message.bid;
          this.lastBidPlayerName = message.playerName; // Store who made the bid
          this.currentPlayerId = message.nextPlayerId;
          this.isMyTurn = this.currentPlayerId === this.playerId;

          const valueStr = message.bid.value;
          const quantityStr = message.bid.quantity;

          if (message.playerId === this.playerId) {
            this.gameMessage = `Ye guessed there are ${quantityStr} dice showing ${valueStr}${
              message.bid.quantity === 1 ? "" : "'s"
            } in the game. Now it's ${this.currentPlayerName}'s turn.`;
          } else {
            this.gameMessage = `<span class="pirate-name">${
              message.playerName
            }</span> thinks there are ${quantityStr} dice showing ${valueStr}${
              message.bid.quantity === 1 ? "" : "'s"
            } among all players' dice.<br>What will ye do, ${
              this.isMyTurn ? "matey" : this.currentPlayerName
            }?`;
          }

          this.errorMessage = "";

          this.logDebug(
            `New bid from ${message.playerName}: ${quantityStr} ${valueStr}'s. My turn: ${this.isMyTurn}`
          );

          if (this.isMyTurn) {
            const suggestion = this.getBidSuggestion();
            this.bidQuantity = suggestion.quantity;
            this.bidValue = suggestion.value;
          }
          break;

        case "challengeResult":
          this.allDiceRevealed = message.allDice;

          if (
            (message.bidSuccessful && message.challengerId === this.playerId) ||
            (!message.bidSuccessful && message.bidderId === this.playerId)
          ) {
            this.playDiceSound();
          } else {
            this.playSuccessSound();
          }

          const bidValueStr = message.bid.value;
          const bidQuantityStr = message.bid.quantity;
          const wasMyChallenge = message.challengerId === this.playerId;
          const wasMyBid = message.bidderId === this.playerId;

          let mainMessage = `<span class="pirate-name">${message.challengerName}</span> challenged <span class="pirate-name">${message.bidderName}</span>'s guess of ${bidQuantityStr} ${bidValueStr}'s!`;

          let resultMessage = "";
          if (message.bidSuccessful) {
            resultMessage = `Found <strong>${message.totalMatching}</strong> ${bidValueStr}'s - <span class="result-correct">The guess was CORRECT!</span>`;

            if (wasMyChallenge) {
              resultMessage +=
                " <span class='result-lose'>You lose a die!</span>";
            } else if (wasMyBid) {
              resultMessage +=
                " <span class='result-win'>Your guess was right!</span>";
            } else {
              resultMessage += ` <span class='result-lose'>${message.challengerName} loses a die!</span>`;
            }
          } else {
            resultMessage = `Only <strong>${message.totalMatching}</strong> ${bidValueStr}'s found - <span class="result-wrong">The guess was WRONG!</span>`;

            if (wasMyBid) {
              resultMessage +=
                " <span class='result-lose'>You lose a die!</span>";
            } else if (wasMyChallenge) {
              resultMessage +=
                " <span class='result-win'>Your challenge was right!</span>";
            } else {
              resultMessage += ` <span class='result-lose'>${message.bidderName} loses a die!</span>`;
            }
          }

          this.gameMessage = `${mainMessage}<br>${resultMessage}`;
          this.errorMessage = "";
          this.logDebug(`Challenge result: ${this.gameMessage}`);
          break;

        case "newRound":
          this.lastBid = null;
          this.allDiceRevealed = null;
          this.currentPlayerId = message.currentPlayer;
          this.isMyTurn = this.currentPlayerId === this.playerId;
          this.roundNumber = message.roundNumber;

          this.gameMessage = `<span class="new-round-banner">Voyage ${message.roundNumber} Begins!</span><br>The dice have been rolled - what mysteries do they hold?`;

          this.playDiceSound(); // Play dice roll sound for new round

          this.bidQuantity = 1;
          this.bidValue = 1;
          this.errorMessage = "";

          this.logDebug(
            `New round ${this.roundNumber} started. My turn: ${this.isMyTurn}`
          );
          break;

        case "gameOver":
          this.gameState = "gameOver";
          this.winner = message.winnerName;
          this.errorMessage = "";

          let gameOverMessage =
            "<span class='game-over-title'>GAME OVER!</span><br>";

          if (message.reason === "disconnect") {
            gameOverMessage += `<span class="pirate-name">${message.winnerName}</span> wins because other players left the game!`;
          } else if (message.reason === "allDisconnected") {
            gameOverMessage += "Everyone left the game!";
          } else if (message.reason === "noDice") {
            gameOverMessage += "Only one player still has dice!";
          } else {
            gameOverMessage += `<span class="pirate-name">${message.winnerName}</span> is the winner!`;

            if (message.winnerId === this.playerId) {
              gameOverMessage +=
                "<br><span class='winner-message'>Congratulations! You won the treasure!</span>";
            }
          }

          this.gameMessage = gameOverMessage;
          this.logDebug(`Game over: ${this.gameMessage}`);

          setTimeout(() => {
            this.gameState = "lobby";
            this.gameId = null;
            this.dice = [];
            this.players = [];
            this.lastBid = null;
            this.allDiceRevealed = null;
            this.winner = null;
            this.errorMessage = "";
            this.gameMessage = "Ready to play again?";
            this.canJoin = true;
          }, 5000);
          break;

        case "playerDisconnected":
          this.gameMessage = `<span class="pirate-name">${message.playerName}</span> has left the game!`;

          this.players = this.players.filter((p) => p.id !== message.playerId);

          if (message.nextPlayerId) {
            this.currentPlayerId = message.nextPlayerId;
            this.isMyTurn = this.currentPlayerId === this.playerId;
            this.logDebug(
              `Turn updated after disconnect. My turn: ${this.isMyTurn}`
            );
          }

          this.totalDiceInGame = this.dice.length;
          this.players.forEach((player) => {
            this.totalDiceInGame += player.diceCount;
          });
          break;

        case "error":
          this.errorMessage = message.message;
          console.error(`Server error: ${message.message}`);

          if (
            message.message === "You are not in a game" &&
            this.gameState === "playing"
          ) {
            this.logDebug("Attempting to recover from 'not in game' error");

            if (this.gameId) {
              this.sendToSocket({
                action: "recoverGame",
                gameId: this.gameId,
                playerId: this.playerId,
              });
            }
          }
          break;

        default:
          console.warn(`Unknown message action: ${message.action}`);
      }
    },

    setName: function () {
      if (!this.playerName.trim()) {
        this.gameMessage = "Oops! You need to enter a name first!";
        return;
      }

      this.logDebug(`Setting name to: ${this.playerName}`);
      this.sendToSocket({
        action: "setName",
        name: this.playerName,
      });
    },

    joinWaitingRoom: function () {
      this.logDebug("Joining waiting room");
      this.sendToSocket({
        action: "joinWaitingRoom",
      });
    },

    makeBid: function () {
      if (!this.isMyTurn) {
        this.errorMessage = "Wait your turn! It's not your turn yet.";
        return;
      }

      const quantity = parseInt(this.bidQuantity);
      const value = parseInt(this.bidValue);

      if (!this.validBid) {
        if (this.lastBid) {
          this.errorMessage = `Your guess must be higher! Either increase quantity above ${this.lastBid.quantity} or keep ${this.lastBid.quantity} but increase value above ${this.lastBid.value}.`;
        } else {
          this.errorMessage = "Invalid guess!";
        }
        return;
      }

      if (quantity < 1 || quantity > 50) {
        this.errorMessage = "Bid quantity must be between 1 and 50!";
        return;
      }

      if (value < 1 || value > 6) {
        this.errorMessage = "Bid value must be between 1 and 6!";
        return;
      }

      this.logDebug(`Making bid: ${quantity} ${value}'s`);
      this.sendToSocket({
        action: "makeBid",
        quantity: quantity,
        value: value,
        gameId: this.gameId,
      });

      this.errorMessage = "";
    },

    challenge: function () {
      if (!this.isMyTurn) {
        this.errorMessage = "Not your turn yet! Wait your turn.";
        return;
      }

      if (!this.lastBid) {
        this.errorMessage = "There's no guess to challenge yet!";
        return;
      }

      this.logDebug("Challenging the last bid");

      this.showSkullAnimation = true;

      this.$nextTick(() => {
        setTimeout(() => {
          const skullElement = document.querySelector(".skull-animation");
          if (skullElement) {
            skullElement.classList.add("fadeOut");

            setTimeout(() => {
              this.showSkullAnimation = false;
            }, 500);
          } else {
            this.showSkullAnimation = false;
          }
        }, 1500);
      });

      this.playChallengeSound();

      this.sendToSocket({
        action: "challenge",
        gameId: this.gameId, // Send gameId with every challenge to help server
      });

      this.errorMessage = "";

      this.gameMessage = `<span class="dramatic-action">YE CALLED LIAR!</span><br>Let's see who's right...`;
    },

    // Helper methods for handling dice
    countDiceValues: function () {
      const counts = [0, 0, 0, 0, 0, 0, 0]; // Index 0 unused, 1-6 for dice values

      for (const die of this.dice) {
        counts[die]++;
      }

      return counts;
    },

    getDiceFrequency: function (value) {
      return this.dice.filter((d) => d === value).length;
    },

    getBidSuggestion: function () {
      if (!this.lastBid) {
        const counts = this.countDiceValues();
        let maxValue = 1;
        let maxCount = counts[1];

        for (let i = 2; i <= 6; i++) {
          if (counts[i] > maxCount) {
            maxValue = i;
            maxCount = counts[i];
          }
        }

        return {
          quantity: Math.max(1, maxCount),
          value: maxValue,
        };
      } else {
        const lastQuantity = parseInt(this.lastBid.quantity);
        const lastValue = parseInt(this.lastBid.value);

        if (lastValue < 6) {
          return {
            quantity: lastQuantity,
            value: lastValue + 1,
          };
        } else {
          return {
            quantity: lastQuantity + 1,
            value: 1,
          };
        }
      }
    },

    sendToSocket: function (data) {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify(data));
      } else {
        this.gameMessage = "Ye be not connected to the fleet!";
      }
    },

    toggleRules: function () {
      this.showRules = !this.showRules;
    },

    playDiceSound: function () {
      if (!this.soundEffectsEnabled) return;

      const diceSound = document.getElementById("dice-roll-sound");
      if (diceSound) {
        diceSound.currentTime = 0;
        diceSound.volume = 0.5;
        diceSound.play().catch((e) => console.log("Sound play prevented:", e));
      }
    },

    playChallengeSound: function () {
      if (!this.soundEffectsEnabled) return;

      const challengeSound = document.getElementById("challenge-sound");
      if (challengeSound) {
        challengeSound.currentTime = 0;
        challengeSound.volume = 0.6;
        challengeSound
          .play()
          .catch((e) => console.log("Sound play prevented:", e));
      }
    },

    playSuccessSound: function () {
      if (!this.soundEffectsEnabled) return;

      const successSound = document.getElementById("success-sound");
      if (successSound) {
        successSound.currentTime = 0;
        successSound.volume = 0.5;
        successSound
          .play()
          .catch((e) => console.log("Sound play prevented:", e));
      }
    },

    validBidQuantity: function (quantity) {
      if (!this.lastBid) return true;

      const lastQuantity = parseInt(this.lastBid.quantity);
      const value = parseInt(this.bidValue);
      const lastValue = parseInt(this.lastBid.value);

      if (quantity === lastQuantity && value > lastValue) return true;

      return quantity > lastQuantity;
    },

    getDiceCounts: function () {
      if (!this.dice || this.dice.length === 0) return [];

      const counts = [0, 0, 0, 0, 0, 0, 0];

      for (const die of this.dice) {
        counts[die]++;
      }

      return counts.slice(1);
    },

    getProbabilityClass: function (quantity, value) {
      const totalDice = this.totalDiceInGame;

      if (!totalDice) return "probability-medium";

      const myMatching = this.dice.filter((d) => d === value || d === 1).length;
      const percentNeeded =
        (quantity - myMatching) / (totalDice - this.dice.length);
      if (percentNeeded <= 0) {
        return "probability-very-high";
      } else if (percentNeeded < 0.2) {
        return "probability-high";
      } else if (percentNeeded < 0.33) {
        return "probability-medium";
      } else if (percentNeeded < 0.5) {
        return "probability-low";
      } else {
        return "probability-very-low";
      }
    },
  },

  created: function () {
    console.log("Vue loaded. Preparing to set sail!");
    this.connectSocket();
    document.addEventListener("click", this.initializeAudio, { once: true });
  },
}).mount("#app");
