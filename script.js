/**
 * Ludo X - Game Logic
 * Vanilla JavaScript
 */

const CONFIG = {
    COLORS: {
        RED: '#ff3131',
        BLUE: '#00d2ff',
        GREEN: '#39ff14',
        YELLOW: '#fff01f',
        ORANGE: '#ff9100',
        PURPLE: '#b026ff',
        PINK: '#ff00ff',
        CYAN: '#00ffff'
    },
    PLAYER_COLORS: [
        'RED', 'BLUE', 'YELLOW', 'GREEN', 'ORANGE', 'PURPLE', 'PINK', 'CYAN'
    ],
    SAFE_SPOTS: [1, 9, 14, 22, 27, 35, 40, 48] // Relative to start of each arm
};

class SoundManager {
    constructor() {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }

    playVibration(duration = 0.2, frequency = 60, volume = 0.1) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(frequency, this.ctx.currentTime);
        
        // Rapid amplitude modulation to simulate vibration buzz
        gain.gain.setValueAtTime(0, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(volume, this.ctx.currentTime + 0.01);
        
        // Create a "buzzing" effect by oscillating the gain
        for (let i = 0; i < duration * 20; i++) {
            const time = this.ctx.currentTime + (i / 20);
            gain.gain.setValueAtTime(volume, time);
            gain.gain.setValueAtTime(volume * 0.5, time + 0.025);
        }

        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
        
        // Also trigger real device vibration if supported
        if (navigator.vibrate) {
            navigator.vibrate(duration * 1000);
        }
    }

    playDiceRoll() {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        this.playVibration(0.5, 50, 0.15);
    }

    playMove() {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        this.playVibration(0.1, 70, 0.1);
    }

    playCapture() {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        
        // Create a dramatic "crash/destroy" sound
        const duration = 0.6;
        
        // 1. Low thud oscillator
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + duration);
        
        gain.gain.setValueAtTime(0.4, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.start();
        osc.stop(this.ctx.currentTime + duration);

        // 2. White noise for the "crunch" impact
        const bufferSize = this.ctx.sampleRate * 0.3;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        
        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.2, this.ctx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.3);
        
        noise.connect(noiseGain);
        noiseGain.connect(this.ctx.destination);
        noise.start();
        
        // 3. Physical vibration
        if (navigator.vibrate) {
            navigator.vibrate([100, 50, 100]);
        }
    }

    playWin() {
        // A series of vibration pulses
        for (let i = 0; i < 4; i++) {
            setTimeout(() => this.playVibration(0.2, 80 - i * 10, 0.15), i * 250);
        }
    }
}

class Game {
    constructor() {
        this.canvas = document.getElementById('ludo-board');
        this.ctx = this.canvas.getContext('2d');
        this.sound = new SoundManager();
        this.numPlayers = 4;
        this.players = [];
        this.currentPlayerIndex = 0;
        this.diceValue = 0;
        this.isRolling = false;
        this.canRoll = true;
        this.canMove = false;
        this.winners = [];
        this.animatingToken = null;
        
        this.bgImage = new Image();
        this.bgImage.src = 'https://thumbs.dreamstime.com/b/vibrant-digital-painting-mystical-japanese-garden-featuring-large-vibrant-digital-painting-mystical-japanese-391751972.jpg';
        this.bgImage.onload = () => this.draw();
        
        this.initEventListeners();
        this.resize();
        
        // Robust resizing
        const resizeObserver = new ResizeObserver(() => this.resize());
        const wrapper = document.querySelector('.board-wrapper');
        if (wrapper) resizeObserver.observe(wrapper);
        
        window.addEventListener('resize', () => this.resize());
        this.animate();
    }

    initEventListeners() {
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.numPlayers = parseInt(e.target.dataset.players);
                this.startGame();
            });
        });

        document.getElementById('roll-btn').addEventListener('click', () => this.rollDice());
        document.getElementById('restart-btn').addEventListener('click', () => location.reload());
        document.getElementById('play-again-btn').addEventListener('click', () => location.reload());
        
        document.getElementById('fullscreen-btn').addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(err => {
                    console.log(`Error attempting to enable full-screen mode: ${err.message}`);
                });
            } else {
                document.exitFullscreen();
            }
        });
        
        this.canvas.addEventListener('pointerdown', (e) => this.handleBoardClick(e));
    }

    resize() {
        const wrapper = document.querySelector('.board-wrapper');
        if (!wrapper) return;
        
        const rect = wrapper.getBoundingClientRect();
        const size = Math.min(rect.width, rect.height, 800);
        
        this.canvas.width = size;
        this.canvas.height = size;
        this.cellSize = size / (this.numPlayers === 4 ? 15 : 20);
        
        if (this.players.length > 0) {
            // Update token positions to new scale
            this.players.forEach(p => {
                p.tokens.forEach(t => {
                    const coords = this.getTokenCoords(p.id, t.pos, t.id);
                    t.x = t.targetX = coords.x;
                    t.y = t.targetY = coords.y;
                });
            });
            this.draw();
        }
    }

    startGame() {
        const nameInput = document.getElementById('player-name-input').value.trim();
        const firstPlayerName = nameInput || "Player 1";
        
        this.players = [];
        const colors = CONFIG.PLAYER_COLORS;

        for (let i = 0; i < this.numPlayers; i++) {
            this.players.push({
                id: i,
                name: i === 0 ? firstPlayerName : `Player ${i + 1}`,
                color: colors[i],
                tokens: [
                    { pos: -1, id: 0, x: 0, y: 0, targetX: 0, targetY: 0 },
                    { pos: -1, id: 1, x: 0, y: 0, targetX: 0, targetY: 0 },
                    { pos: -1, id: 2, x: 0, y: 0, targetX: 0, targetY: 0 },
                    { pos: -1, id: 3, x: 0, y: 0, targetX: 0, targetY: 0 }
                ],
                finished: false
            });
        }

        // Initial positions
        this.players.forEach(p => {
            p.tokens.forEach(t => {
                const coords = this.getTokenCoords(p.id, t.pos, t.id);
                t.x = t.targetX = coords.x;
                t.y = t.targetY = coords.y;
            });
        });

        document.getElementById('start-screen').classList.remove('active');
        document.getElementById('game-screen').classList.add('active');
        document.getElementById('game-container').classList.add('game-active');
        
        this.updateTurnUI();
        this.updateLeaderboard();
        this.resize(); // Recalculate cell size for new player count
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        
        let needsRedraw = false;
        this.players.forEach(p => {
            p.tokens.forEach(t => {
                const dx = t.targetX - t.x;
                const dy = t.targetY - t.y;
                if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
                    t.x += dx * 0.2;
                    t.y += dy * 0.2;
                    needsRedraw = true;
                } else {
                    t.x = t.targetX;
                    t.y = t.targetY;
                }
            });
        });

        if (needsRedraw) this.draw();
    }

    updateTurnUI() {
        const p = this.players[this.currentPlayerIndex];
        const nameEl = document.getElementById('player-turn-name');
        const dotEl = document.getElementById('turn-color-dot');
        
        nameEl.innerText = p.name;
        dotEl.style.backgroundColor = CONFIG.COLORS[p.color];
        dotEl.style.color = CONFIG.COLORS[p.color];
        
        document.getElementById('game-status').innerText = this.canRoll ? "Your turn! Roll the dice." : "Select a token to move.";
        document.getElementById('roll-btn').disabled = !this.canRoll;
    }

    updateLeaderboard() {
        const list = document.getElementById('leaderboard-list');
        list.innerHTML = '';
        this.players.forEach(p => {
            const li = document.createElement('li');
            li.className = 'leaderboard-item';
            const finishedCount = p.tokens.filter(t => t.pos === 57).length;
            li.innerHTML = `
                <span style="color: ${CONFIG.COLORS[p.color]}">${p.name}</span>
                <span>${finishedCount}/4</span>
            `;
            list.appendChild(li);
        });
    }

    rollDice() {
        if (!this.canRoll || this.isRolling) return;
        
        this.sound.playDiceRoll();
        this.isRolling = true;
        this.canRoll = false;
        const diceEl = document.getElementById('dice');
        diceEl.classList.add('rolling');
        
        setTimeout(() => {
            this.diceValue = Math.floor(Math.random() * 6) + 1;
            this.isRolling = false;
            diceEl.classList.remove('rolling');
            this.updateDiceUI(this.diceValue);
            
            this.checkMoves();
        }, 600);
    }

    updateDiceUI(val) {
        const diceEl = document.getElementById('dice');
        diceEl.innerHTML = '';
        const face = document.createElement('div');
        face.className = `dice-face face-${val}`;
        
        const dots = {
            1: [4],
            2: [0, 8],
            3: [0, 4, 8],
            4: [0, 2, 6, 8],
            5: [0, 2, 4, 6, 8],
            6: [0, 2, 3, 5, 6, 8]
        };
        
        for (let i = 0; i < 9; i++) {
            const dot = document.createElement('div');
            if (dots[val].includes(i)) dot.className = 'dot';
            face.appendChild(dot);
        }
        diceEl.appendChild(face);
    }

    checkMoves() {
        const p = this.players[this.currentPlayerIndex];
        const movableTokens = p.tokens.filter(t => {
            if (t.pos === -1) return this.diceValue === 6;
            if (t.pos === 57) return false;
            return t.pos + this.diceValue <= 57;
        });

        if (movableTokens.length === 0) {
            document.getElementById('game-status').innerText = "No moves possible!";
            setTimeout(() => this.nextTurn(), 1000);
        } else {
            this.canMove = true;
            document.getElementById('game-status').innerText = "Select a token to move.";
            this.draw();
        }
    }

    handleBoardClick(e) {
        if (!this.canMove) return;
        
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) * (this.canvas.width / rect.width);
        const y = (e.clientY - rect.top) * (this.canvas.height / rect.height);
        
        const p = this.players[this.currentPlayerIndex];
        for (const token of p.tokens) {
            const dist = Math.sqrt((x - token.x)**2 + (y - token.y)**2);
            
            if (dist < this.cellSize * 0.8) {
                if (token.pos === -1 && this.diceValue !== 6) continue;
                if (token.pos + this.diceValue > 57) continue;
                if (token.pos === 57) continue;

                this.moveToken(token);
                break;
            }
        }
    }

    moveToken(token) {
        this.canMove = false;
        this.sound.playMove();
        const p = this.players[this.currentPlayerIndex];
        
        if (token.pos === -1) {
            token.pos = 0;
        } else {
            token.pos += this.diceValue;
        }

        const coords = this.getTokenCoords(p.id, token.pos, token.id);
        token.targetX = coords.x;
        token.targetY = coords.y;

        this.checkCapture(token);
        this.updateLeaderboard();

        if (token.pos === 57) {
            if (p.tokens.every(t => t.pos === 57)) {
                this.handleWin(p);
                return;
            }
        }

        if (this.diceValue === 6) {
            this.canRoll = true;
            this.updateTurnUI();
        } else {
            setTimeout(() => this.nextTurn(), 500);
        }
    }

    checkCapture(movedToken) {
        const p = this.players[this.currentPlayerIndex];
        if (movedToken.pos === 57 || movedToken.pos === 0) return;
        
        const movedAbs = this.getAbsPos(p.id, movedToken.pos);
        if (movedAbs === null) return;

        const isSafe = [0, 8, 13, 21, 26, 34, 39, 47].includes(movedAbs);
        if (isSafe) return;

        this.players.forEach(otherP => {
            if (otherP.id === p.id) return;
            otherP.tokens.forEach(otherT => {
                if (otherT.pos === -1 || otherT.pos >= 52) return;
                const otherAbs = this.getAbsPos(otherP.id, otherT.pos);
                if (movedAbs === otherAbs) {
                    otherT.pos = -1;
                    this.sound.playCapture();
                    const coords = this.getTokenCoords(otherP.id, -1, otherT.id);
                    otherT.targetX = coords.x;
                    otherT.targetY = coords.y;
                    document.getElementById('game-status').innerText = "Captured!";
                }
            });
        });
    }

    getAbsPos(playerId, pos) {
        if (pos < 0 || pos >= 52) return null;
        // For 4 players, this works. For 6/8, we'd need a different mapping.
        // For simplicity, we'll stick to 4-player capture logic or disable it for 6/8.
        if (this.numPlayers !== 4) return null; 
        return (pos + playerId * 13) % 52;
    }

    nextTurn() {
        this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.numPlayers;
        this.canRoll = true;
        this.canMove = false;
        this.updateTurnUI();
        this.draw();
    }

    handleWin(player) {
        this.winners.push(player);
        this.sound.playWin();
        if (this.winners.length === 1) {
            document.getElementById('winner-text').innerText = `${player.name.toUpperCase()} WINS!`;
            document.getElementById('winner-modal').classList.add('active');
        }
    }

    draw() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (this.bgImage.complete) {
            this.ctx.drawImage(this.bgImage, 0, 0, this.canvas.width, this.canvas.height);
            // Add a very slight overlay to make board more readable
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }

        this.drawBoard();
        this.drawTokens();
    }

    drawBoard() {
        const c = this.cellSize;
        this.draw4PlayerBoard(c);
    }

    draw4PlayerBoard(c) {
        this.drawBase(0, 0, CONFIG.COLORS.RED);
        this.drawBase(9 * c, 0, CONFIG.COLORS.BLUE);
        this.drawBase(9 * c, 9 * c, CONFIG.COLORS.YELLOW);
        this.drawBase(0, 9 * c, CONFIG.COLORS.GREEN);

        const safeIndices = [0, 8, 13, 21, 26, 34, 39, 47];
        const fullPath = [
            [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6]
        ];

        for (let i = 0; i < 15; i++) {
            for (let j = 0; j < 15; j++) {
                if ((i < 6 && j < 6) || (i > 8 && j < 6) || (i < 6 && j > 8) || (i > 8 && j > 8) || (i >= 6 && i <= 8 && j >= 6 && j <= 8)) continue;
                this.ctx.strokeStyle = 'rgba(255,255,255,0.2)';
                this.ctx.strokeRect(i * c, j * c, c, c);
                this.drawSpecialCells(i, j, c);
            }
        }

        safeIndices.forEach(idx => {
            const [i, j] = fullPath[idx];
            this.drawStar(i * c + c/2, j * c + c/2, 5, c * 0.4, 'rgba(255,255,255,0.8)');
        });

        this.drawCenter(c);
    }

    drawStar(cx, cy, spikes, outerRadius, color) {
        let rot = Math.PI / 2 * 3;
        let x = cx;
        let y = cy;
        let step = Math.PI / spikes;
        let innerRadius = outerRadius * 0.5;

        this.ctx.beginPath();
        this.ctx.moveTo(cx, cy - outerRadius);
        for (let i = 0; i < spikes; i++) {
            x = cx + Math.cos(rot) * outerRadius;
            y = cy + Math.sin(rot) * outerRadius;
            this.ctx.lineTo(x, y);
            rot += step;

            x = cx + Math.cos(rot) * innerRadius;
            y = cy + Math.sin(rot) * innerRadius;
            this.ctx.lineTo(x, y);
            rot += step;
        }
        this.ctx.lineTo(cx, cy - outerRadius);
        this.ctx.closePath();
        this.ctx.fillStyle = color;
        this.ctx.fill();
    }

    drawBase(x, y, color) {
        const c = this.cellSize;
        // 3D Base effect
        const gradient = this.ctx.createLinearGradient(x, y, x + 6 * c, y + 6 * c);
        gradient.addColorStop(0, color + '44');
        gradient.addColorStop(1, color + '11');
        
        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(x, y, 6 * c, 6 * c);
        
        // Inner border for 3D look
        this.ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(x + 2, y + 2, 6 * c - 4, 6 * c - 4);
        
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = 3;
        this.ctx.strokeRect(x + 5, y + 5, 6 * c - 10, 6 * c - 10);
        
        // Corner highlights
        this.ctx.fillStyle = 'rgba(255,255,255,0.2)';
        this.ctx.fillRect(x + 5, y + 5, 10, 10);
    }

    drawSpecialCells(i, j, c) {
        let color;
        if (j === 7 && i > 0 && i < 6) color = CONFIG.COLORS.RED;
        else if (i === 1 && j === 6) color = CONFIG.COLORS.RED;
        else if (i === 7 && j > 0 && j < 6) color = CONFIG.COLORS.BLUE;
        else if (i === 8 && j === 1) color = CONFIG.COLORS.BLUE;
        else if (j === 7 && i > 8 && i < 14) color = CONFIG.COLORS.YELLOW;
        else if (i === 13 && j === 8) color = CONFIG.COLORS.YELLOW;
        else if (i === 7 && j > 8 && j < 14) color = CONFIG.COLORS.GREEN;
        else if (i === 6 && j === 13) color = CONFIG.COLORS.GREEN;
        else return;

        // 3D Cell effect
        const x = i * c;
        const y = j * c;
        
        this.ctx.globalAlpha = 0.4;
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x, y, c, c);
        
        this.ctx.globalAlpha = 0.2;
        this.ctx.strokeStyle = 'white';
        this.ctx.strokeRect(x + 2, y + 2, c - 4, c - 4);
        
        this.ctx.globalAlpha = 1.0;
    }

    drawCenter(c) {
        const colors = [CONFIG.COLORS.BLUE, CONFIG.COLORS.YELLOW, CONFIG.COLORS.GREEN, CONFIG.COLORS.RED];
        const points = [
            [[6,6],[9,6],[7.5,7.5]],
            [[9,6],[9,9],[7.5,7.5]],
            [[9,9],[6,9],[7.5,7.5]],
            [[6,9],[6,6],[7.5,7.5]]
        ];
        points.forEach((p, idx) => {
            const gradient = this.ctx.createRadialGradient(
                7.5 * c, 7.5 * c, 0,
                7.5 * c, 7.5 * c, 2 * c
            );
            gradient.addColorStop(0, colors[idx]);
            gradient.addColorStop(1, this.shadeColor(colors[idx], -30));

            this.ctx.beginPath();
            this.ctx.moveTo(p[0][0]*c, p[0][1]*c);
            this.ctx.lineTo(p[1][0]*c, p[1][1]*c);
            this.ctx.lineTo(p[2][0]*c, p[2][1]*c);
            this.ctx.fillStyle = gradient;
            this.ctx.fill();
            
            this.ctx.strokeStyle = 'rgba(255,255,255,0.2)';
            this.ctx.lineWidth = 1;
            this.ctx.stroke();
        });
    }

    drawTokens() {
        const positions = {};

        // Group tokens by their absolute position on the board
        this.players.forEach(p => {
            p.tokens.forEach(t => {
                if (t.pos === 57) return;
                
                let key;
                if (t.pos === -1) {
                    key = `base_${p.id}_${t.id}`; // Bases are unique
                } else {
                    key = this.getAbsPos(p.id, t.pos);
                    if (key === null) {
                        // Home stretch is unique to each player
                        key = `home_${p.id}_${t.pos}`;
                    }
                }

                if (!positions[key]) positions[key] = [];
                positions[key].push({ player: p, token: t });
            });
        });

        // Draw tokens with offsets if multiple are in the same cell
        Object.keys(positions).forEach(key => {
            const tokensAtPos = positions[key];
            const count = tokensAtPos.length;
            
            tokensAtPos.forEach((item, index) => {
                const p = item.player;
                const t = item.token;
                
                let offsetX = 0;
                let offsetY = 0;

                // Apply offset if more than one token in the same cell
                // (Except for bases which are already handled by tokenId in getTokenCoords)
                if (count > 1 && !key.startsWith('base')) {
                    const angle = (index / count) * Math.PI * 2;
                    const dist = this.cellSize * 0.2;
                    offsetX = Math.cos(angle) * dist;
                    offsetY = Math.sin(angle) * dist;
                }

                const radius = this.cellSize * (count > 1 && !key.startsWith('base') ? 0.25 : 0.35);
                const drawX = t.x + offsetX;
                const drawY = t.y + offsetY;
                
                // Token shadow
                this.ctx.beginPath();
                this.ctx.arc(drawX + 2, drawY + 4, radius, 0, Math.PI * 2);
                this.ctx.fillStyle = 'rgba(0,0,0,0.4)';
                this.ctx.fill();

                // 3D Spherical Token
                const gradient = this.ctx.createRadialGradient(
                    drawX - radius * 0.3, drawY - radius * 0.3, radius * 0.1,
                    drawX, drawY, radius
                );
                const baseColor = CONFIG.COLORS[p.color];
                gradient.addColorStop(0, '#ffffff'); // Highlight
                gradient.addColorStop(0.2, baseColor);
                gradient.addColorStop(1, this.shadeColor(baseColor, -40)); // Darker base
                
                this.ctx.beginPath();
                this.ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
                this.ctx.fillStyle = gradient;
                this.ctx.fill();
                
                this.ctx.strokeStyle = 'rgba(255,255,255,0.5)';
                this.ctx.lineWidth = 1;
                this.ctx.stroke();

                if (p.id === this.currentPlayerIndex && this.canMove) {
                    this.ctx.beginPath();
                    this.ctx.arc(drawX, drawY, radius * 1.3, 0, Math.PI * 2);
                    this.ctx.strokeStyle = 'rgba(255,255,255,0.6)';
                    this.ctx.setLineDash([2, 2]);
                    this.ctx.stroke();
                    this.ctx.setLineDash([]);
                }
            });
        });
    }

    shadeColor(color, percent) {
        let R = parseInt(color.substring(1,3),16);
        let G = parseInt(color.substring(3,5),16);
        let B = parseInt(color.substring(5,7),16);

        R = parseInt(R * (100 + percent) / 100);
        G = parseInt(G * (100 + percent) / 100);
        B = parseInt(B * (100 + percent) / 100);

        R = (R<255)?R:255;  
        G = (G<255)?G:255;  
        B = (B<255)?B:255;  

        const RR = ((R.toString(16).length==1)?"0"+R.toString(16):R.toString(16));
        const GG = ((G.toString(16).length==1)?"0"+G.toString(16):G.toString(16));
        const BB = ((B.toString(16).length==1)?"0"+B.toString(16):B.toString(16));

        return "#"+RR+GG+BB;
    }

    getTokenCoords(playerId, pos, tokenId) {
        const c = this.cellSize;
        const size = this.canvas.width;
        const center = size / 2;

        if (pos === 57) return { x: center, y: center };

        if (pos === -1) {
            const baseOffsets = [[0, 0], [9, 0], [9, 9], [0, 9]];
            const tokenOffsets = [[1.5, 1.5], [4.5, 1.5], [1.5, 4.5], [4.5, 4.5]];
            const base = baseOffsets[playerId];
            const offset = tokenOffsets[tokenId];
            return { x: (base[0] + offset[0]) * c, y: (base[1] + offset[1]) * c };
        }
        const path = this.getPath(playerId);
        const cell = path[pos];
        return { x: (cell[0] + 0.5) * c, y: (cell[1] + 0.5) * c };
    }

    getPath(playerId) {
        const fullPath = [
            [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6]
        ];
        const startIdx = playerId * 13;
        let p = [];
        for (let i = 0; i < 51; i++) p.push(fullPath[(startIdx + i) % 52]);
        const homeStretches = [
            [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
            [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
            [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
            [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]
        ];
        return p.concat(homeStretches[playerId % 4]);
    }
}


// Initialize Game
window.onload = () => {
    new Game();
};
