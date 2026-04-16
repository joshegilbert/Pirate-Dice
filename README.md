# Pirate's Deception Dice

A multiplayer online dice game based on the classic bluffing dice game, also
known as Liar's Dice. Players take turns making bids about how many dice of a
certain value exist among all players, with each bid needing to be higher than
the last. Challenge others when you think they're bluffing!

## Live Demo

Try the game at: https://s25-websocket-joshegilbert.onrender.com/

## Features

- Real-time multiplayer gameplay using WebSockets
- Pirate-themed UI with animations and sound effects
- Automatic game matching with waiting room
- Mobile-responsive design
- Background music and sound effects

## How to Play

1. **Goal**: Be the last player with dice remaining.

2. **Setup**:

   - Each player starts with 5 dice
   - Only you can see your own dice

3. **Gameplay**:

   - Players take turns making bids
   - A bid consists of a quantity and a value (e.g., "four 3's")
   - Each bid must be higher than the previous bid
   - Instead of making a bid, you can challenge the previous player's bid

4. **Challenging**:

   - When you challenge, all dice are revealed
   - If there are fewer dice matching the bid than claimed, the bidder loses a
     die
   - If there are equal or more dice matching the bid than claimed, the
     challenger loses a die

5. **Winning**:
   - The last player with dice remaining wins!

## Technologies Used

- **Frontend**: HTML, CSS, JavaScript, Vue.js
- **Backend**: Node.js, Express, WebSockets (ws library)
- **Deployment**: [Add your deployment platform]

## Getting Started

### Prerequisites

- Node.js (v14 or higher recommended)
- npm (v6 or higher)

### Installation

1. Clone the repository:

   ```
   git clone https://github.com/yourusername/pirate_dice.git
   cd pirate_dice
   ```

2. Install dependencies:

   ```
   npm install
   ```

3. Start the server:

   ```
   node index.js
   ```

4. Open your browser and visit:
   ```
   http://localhost:3000
   ```

## Project Structure

```
pirate_dice/
├── index.js            # Main server file with game logic and WebSocket handling
├── public/             # Static files
│   ├── index.html      # Main HTML file
│   ├── app.js          # Vue.js application
│   ├── style.css       # CSS styles
│   ├── images/         # Game images and dice
│   └── audio/          # Sound effects and music
└── README.md           # Project documentation
```

## Credits

- Background music: "Fearsome Tipsy Pirates" from
  https://pixabay.com/music/main-title-fearsome-tipsy-pirates-pirates-epic-trailer-200229/
- Dice rolling sound effects from https://pixabay.com/sound-effects/search/dice/
- Pirate themed graphics by ChatGPT
