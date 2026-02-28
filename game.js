// ===== ESCAPE FROM CREEPY PETE =====
// Main game logic

(function() {
    'use strict';

    // ===== CONSTANTS =====
    const CELL = 40;          // Cell size in pixels
    const WALL = 2;           // Wall thickness
    const PLAYER_SPEED = 4;   // Pixels per frame
    const PETE_BASE_SPEED = 1.8;
    const BOOST_SPEED = 7;
    const BOOST_DURATION = 5000;   // ms
    const FLASH_DURATION = 4000;   // ms
    const PETE_UPDATE_INTERVAL = 16; // ms between Pete AI updates

    // Colors
    const COLORS = {
        wall: '#1a1a2e',
        wallBorder: '#2a2a4e',
        floor: '#0d0d1a',
        floorAlt: '#0f0f1e',
        player: '#44ff88',
        playerGlow: 'rgba(68,255,136,0.4)',
        pete: '#ff4444',
        peteGlow: 'rgba(255,68,68,0.5)',
        peteBody: '#2244aa',
        peteGlasses: '#88ccff',
        peteBackpack: '#884422',
        safeZone: '#00cc44',
        safeZoneGlow: 'rgba(0,204,68,0.3)',
        boost: '#ffee00',
        boostGlow: 'rgba(255,238,0,0.4)',
        flash: '#44aaff',
        flashGlow: 'rgba(68,170,255,0.4)',
        fog: 'rgba(0,0,0,0.85)',
        peteReveal: 'rgba(255,68,68,0.2)',
    };

    // ===== STATE =====
    let state = {
        screen: 'start',
        level: 1,
        score: 0,
        time: 0,
        paused: false,
        gameOver: false,
        won: false,
        boostActive: false,
        boostTimer: 0,
        flashActive: false,
        flashTimer: 0,
        statusMsg: '',
        statusTimer: 0,
    };

    // ===== MAZE =====
    let maze = {
        cols: 0,
        rows: 0,
        cells: [],   // 2D array of cell objects {n,s,e,w} walls
        width: 0,
        height: 0,
    };

    // ===== ENTITIES =====
    let player = { x: 0, y: 0, px: 0, py: 0, moving: false };
    let pete = { x: 0, y: 0, px: 0, py: 0, path: [], pathTimer: 0, angry: false };
    let safeZone = { col: 0, row: 0 };
    let powerups = [];

    // ===== INPUT =====
    let keys = {};
    let lastMoveTime = 0;
    const MOVE_COOLDOWN = 150; // ms between moves

    // ===== CANVAS =====
    let canvas, ctx;
    let animFrame;
    let lastTime = 0;
    let timerInterval;

    // ===== DOM ELEMENTS =====
    const screens = {};
    const elements = {};

    // ===== INIT =====
    function init() {
        canvas = document.getElementById('maze-canvas');
        ctx = canvas.getContext('2d');

        // Cache screens
        ['start', 'howto', 'game', 'pause', 'win', 'lose'].forEach(id => {
            screens[id] = document.getElementById(id + '-screen');
        });

        // Cache elements
        elements.levelDisplay = document.getElementById('level-display');
        elements.scoreDisplay = document.getElementById('score-display');
        elements.timerDisplay = document.getElementById('timer-display');
        elements.statusMsg = document.getElementById('status-msg');
        elements.boostIndicator = document.getElementById('boost-indicator');
        elements.flashIndicator = document.getElementById('flash-indicator');
        elements.winTime = document.getElementById('win-time');
        elements.winScore = document.getElementById('win-score');
        elements.winLevel = document.getElementById('win-level');
        elements.loseTime = document.getElementById('lose-time');
        elements.loseScore = document.getElementById('lose-score');

        // Button events
        document.getElementById('start-btn').addEventListener('click', startGame);
        document.getElementById('how-to-btn').addEventListener('click', () => showScreen('howto'));
        document.getElementById('back-btn').addEventListener('click', () => showScreen('start'));
        document.getElementById('pause-btn').addEventListener('click', togglePause);
        document.getElementById('resume-btn').addEventListener('click', togglePause);
        document.getElementById('restart-btn').addEventListener('click', () => { hidePause(); startGame(); });
        document.getElementById('menu-btn').addEventListener('click', () => { hidePause(); showScreen('start'); });
        document.getElementById('next-level-btn').addEventListener('click', nextLevel);
        document.getElementById('win-menu-btn').addEventListener('click', () => showScreen('start'));
        document.getElementById('retry-btn').addEventListener('click', startGame);
        document.getElementById('lose-menu-btn').addEventListener('click', () => showScreen('start'));

        // Keyboard
        document.addEventListener('keydown', e => {
            keys[e.key] = true;
            if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
                if (state.screen === 'game') togglePause();
            }
            e.preventDefault();
        });
        document.addEventListener('keyup', e => { keys[e.key] = false; });

        // Mobile controls
        addMobileControls();

        showScreen('start');
    }

    function addMobileControls() {
        const wrapper = document.createElement('div');
        wrapper.id = 'mobile-controls';
        wrapper.innerHTML = `
            <button class="mobile-btn" id="mb-up">▲</button>
            <button class="mobile-btn" id="mb-left">◀</button>
            <button class="mobile-btn" id="mb-down">▼</button>
            <button class="mobile-btn" id="mb-right">▶</button>
        `;
        document.getElementById('game-screen').appendChild(wrapper);

        const dirs = { 'mb-up': 'ArrowUp', 'mb-down': 'ArrowDown', 'mb-left': 'ArrowLeft', 'mb-right': 'ArrowRight' };
        Object.entries(dirs).forEach(([id, key]) => {
            const btn = document.getElementById(id);
            btn.addEventListener('touchstart', e => { keys[key] = true; e.preventDefault(); }, { passive: false });
            btn.addEventListener('touchend', e => { keys[key] = false; e.preventDefault(); }, { passive: false });
            btn.addEventListener('mousedown', () => keys[key] = true);
            btn.addEventListener('mouseup', () => keys[key] = false);
        });
    }

    // ===== SCREEN MANAGEMENT =====
    function showScreen(name) {
        Object.values(screens).forEach(s => s.classList.remove('active'));
        screens[name].classList.add('active');
        state.screen = name;
    }

    function hidePause() {
        screens.pause.classList.remove('active');
        state.paused = false;
        state.screen = 'game';
        lastTime = performance.now();
        requestAnimationFrame(gameLoop);
    }

    function togglePause() {
        if (state.screen === 'game') {
            state.paused = true;
            screens.pause.classList.add('active');
            cancelAnimationFrame(animFrame);
            clearInterval(timerInterval);
        } else if (state.screen === 'pause') {
            hidePause();
            startTimer();
        }
    }

    // ===== MAZE GENERATION (Recursive Backtracker) =====
    function generateMaze(cols, rows) {
        const cells = [];
        for (let r = 0; r < rows; r++) {
            cells[r] = [];
            for (let c = 0; c < cols; c++) {
                cells[r][c] = { n: true, s: true, e: true, w: true, visited: false };
            }
        }

        function carve(r, c) {
            cells[r][c].visited = true;
            const dirs = shuffle([
                { dr: -1, dc: 0, from: 's', to: 'n' },
                { dr: 1,  dc: 0, from: 'n', to: 's' },
                { dr: 0,  dc: -1, from: 'e', to: 'w' },
                { dr: 0,  dc: 1,  from: 'w', to: 'e' },
            ]);
            for (const d of dirs) {
                const nr = r + d.dr, nc = c + d.dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !cells[nr][nc].visited) {
                    cells[r][c][d.to] = false;
                    cells[nr][nc][d.from] = false;
                    carve(nr, nc);
                }
            }
        }

        carve(0, 0);
        return cells;
    }

    function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    // ===== GAME SETUP =====
    function getMazeDimensions(level) {
        const base = 8;
        const extra = Math.min(level - 1, 8);
        const cols = base + extra;
        const rows = base + extra;
        return { cols, rows };
    }

    function startGame() {
        state.level = 1;
        state.score = 0;
        setupLevel();
    }

    function nextLevel() {
        state.level++;
        state.score += 500;
        setupLevel();
    }

    function setupLevel() {
        state.paused = false;
        state.gameOver = false;
        state.won = false;
        state.boostActive = false;
        state.boostTimer = 0;
        state.flashActive = false;
        state.flashTimer = 0;
        state.time = 0;
        state.statusMsg = '';

        clearInterval(timerInterval);
        cancelAnimationFrame(animFrame);

        const { cols, rows } = getMazeDimensions(state.level);
        maze.cols = cols;
        maze.rows = rows;
        maze.cells = generateMaze(cols, rows);
        maze.width = cols * CELL;
        maze.height = rows * CELL;

        // Resize canvas
        const maxW = window.innerWidth - 40;
        const maxH = window.innerHeight - 100;
        const scale = Math.min(maxW / maze.width, maxH / maze.height, 1);
        canvas.width = Math.floor(maze.width * scale);
        canvas.height = Math.floor(maze.height * scale);
        canvas.style.width = canvas.width + 'px';
        canvas.style.height = canvas.height + 'px';
        ctx.scale(scale, scale);

        // Player starts top-left
        player.col = 0;
        player.row = 0;
        player.x = CELL / 2;
        player.y = CELL / 2;

        // Safe zone at bottom-right
        safeZone.col = cols - 1;
        safeZone.row = rows - 1;

        // Pete starts at a distance from player
        pete.col = Math.floor(cols / 2);
        pete.row = Math.floor(rows / 2);
        pete.x = pete.col * CELL + CELL / 2;
        pete.y = pete.row * CELL + CELL / 2;
        pete.path = [];
        pete.pathTimer = 0;
        pete.angry = false;

        // Spawn powerups
        spawnPowerups(cols, rows);

        // Update HUD
        updateHUD();

        // Show game screen
        showScreen('game');
        elements.boostIndicator.classList.add('hidden');
        elements.flashIndicator.classList.add('hidden');

        // Start timer
        startTimer();

        // Start game loop
        lastTime = performance.now();
        animFrame = requestAnimationFrame(gameLoop);
    }

    function spawnPowerups(cols, rows) {
        powerups = [];
        const count = 2 + Math.floor(state.level / 2);
        const occupied = new Set(['0,0', `${cols-1},${rows-1}`, `${pete.col},${pete.row}`]);

        for (let i = 0; i < count; i++) {
            let col, row, key;
            let attempts = 0;
            do {
                col = Math.floor(Math.random() * cols);
                row = Math.floor(Math.random() * rows);
                key = `${col},${row}`;
                attempts++;
            } while (occupied.has(key) && attempts < 100);

            if (attempts < 100) {
                occupied.add(key);
                powerups.push({
                    col, row,
                    x: col * CELL + CELL / 2,
                    y: row * CELL + CELL / 2,
                    type: Math.random() < 0.5 ? 'boost' : 'flash',
                    collected: false,
                    pulse: Math.random() * Math.PI * 2,
                });
            }
        }
    }

    function startTimer() {
        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            if (!state.paused && !state.gameOver) {
                state.time++;
                elements.timerDisplay.textContent = `Time: ${state.time}s`;
            }
        }, 1000);
    }

    // ===== PATHFINDING (BFS) =====
    function bfsPath(fromCol, fromRow, toCol, toRow) {
        const queue = [{ col: fromCol, row: fromRow, path: [] }];
        const visited = new Set([`${fromCol},${fromRow}`]);

        while (queue.length > 0) {
            const { col, row, path } = queue.shift();

            if (col === toCol && row === toRow) return path;

            const cell = maze.cells[row][col];
            const neighbors = [
                { dc: 0, dr: -1, wall: 'n' },
                { dc: 0, dr: 1,  wall: 's' },
                { dc: -1, dr: 0, wall: 'w' },
                { dc: 1,  dr: 0, wall: 'e' },
            ];

            for (const n of neighbors) {
                const nc = col + n.dc, nr = row + n.dr;
                const key = `${nc},${nr}`;
                if (!cell[n.wall] && !visited.has(key) &&
                    nr >= 0 && nr < maze.rows && nc >= 0 && nc < maze.cols) {
                    visited.add(key);
                    queue.push({ col: nc, row: nr, path: [...path, { col: nc, row: nr }] });
                }
            }
        }
        return [];
    }

    // ===== GAME LOOP =====
    function gameLoop(timestamp) {
        if (state.paused || state.gameOver) return;

        const dt = Math.min(timestamp - lastTime, 50);
        lastTime = timestamp;

        update(dt, timestamp);
        render();

        animFrame = requestAnimationFrame(gameLoop);
    }

    function update(dt, timestamp) {
        // Update powerup timers
        if (state.boostActive) {
            state.boostTimer -= dt;
            if (state.boostTimer <= 0) {
                state.boostActive = false;
                elements.boostIndicator.classList.add('hidden');
            }
        }
        if (state.flashActive) {
            state.flashTimer -= dt;
            if (state.flashTimer <= 0) {
                state.flashActive = false;
                elements.flashIndicator.classList.add('hidden');
            }
        }

        // Status message timer
        if (state.statusTimer > 0) {
            state.statusTimer -= dt;
            if (state.statusTimer <= 0) {
                state.statusMsg = '';
                elements.statusMsg.textContent = '';
            }
        }

        // Update powerup pulses
        powerups.forEach(p => { p.pulse += dt * 0.003; });

        // Player movement
        handlePlayerMovement(timestamp);

        // Pete AI
        pete.pathTimer -= dt;
        if (pete.pathTimer <= 0) {
            pete.pathTimer = PETE_UPDATE_INTERVAL;
            updatePete(dt);
        }

        // Check collisions
        checkCollisions();
    }

    function handlePlayerMovement(timestamp) {
        if (timestamp - lastMoveTime < MOVE_COOLDOWN) return;

        const speed = state.boostActive ? BOOST_SPEED : PLAYER_SPEED;
        const col = Math.round((player.x - CELL / 2) / CELL);
        const row = Math.round((player.y - CELL / 2) / CELL);

        let moved = false;
        let newCol = col, newRow = row;

        if ((keys['ArrowUp'] || keys['w'] || keys['W']) && !maze.cells[row][col].n) {
            newRow = row - 1;
            moved = true;
        } else if ((keys['ArrowDown'] || keys['s'] || keys['S']) && !maze.cells[row][col].s) {
            newRow = row + 1;
            moved = true;
        } else if ((keys['ArrowLeft'] || keys['a'] || keys['A']) && !maze.cells[row][col].w) {
            newCol = col - 1;
            moved = true;
        } else if ((keys['ArrowRight'] || keys['d'] || keys['D']) && !maze.cells[row][col].e) {
            newCol = col + 1;
            moved = true;
        }

        if (moved && newRow >= 0 && newRow < maze.rows && newCol >= 0 && newCol < maze.cols) {
            player.col = newCol;
            player.row = newRow;
            player.x = newCol * CELL + CELL / 2;
            player.y = newRow * CELL + CELL / 2;
            lastMoveTime = timestamp;

            // Score for movement
            state.score += 1;
            updateHUD();
        }
    }

    function updatePete(dt) {
        const pCol = Math.round((pete.x - CELL / 2) / CELL);
        const pRow = Math.round((pete.y - CELL / 2) / CELL);
        const plCol = player.col;
        const plRow = player.row;

        // Recalculate path periodically
        if (pete.path.length === 0 || Math.random() < 0.1) {
            pete.path = bfsPath(pCol, pRow, plCol, plRow);
        }

        if (pete.path.length > 0) {
            const next = pete.path[0];
            const targetX = next.col * CELL + CELL / 2;
            const targetY = next.row * CELL + CELL / 2;

            const peteSpeed = PETE_BASE_SPEED + (state.level - 1) * 0.15;
            const dx = targetX - pete.x;
            const dy = targetY - pete.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < peteSpeed + 1) {
                pete.x = targetX;
                pete.y = targetY;
                pete.col = next.col;
                pete.row = next.row;
                pete.path.shift();
            } else {
                pete.x += (dx / dist) * peteSpeed;
                pete.y += (dy / dist) * peteSpeed;
            }
        }

        // Pete gets angry when close
        const distToPlayer = Math.hypot(pete.x - player.x, pete.y - player.y);
        pete.angry = distToPlayer < CELL * 3;
    }

    function checkCollisions() {
        // Check powerup collection
        powerups.forEach(p => {
            if (!p.collected) {
                const dist = Math.hypot(player.x - p.x, player.y - p.y);
                if (dist < CELL * 0.6) {
                    p.collected = true;
                    if (p.type === 'boost') {
                        state.boostActive = true;
                        state.boostTimer = BOOST_DURATION;
                        elements.boostIndicator.classList.remove('hidden');
                        showStatus('⚡ SPEED BOOST!');
                        state.score += 50;
                    } else {
                        state.flashActive = true;
                        state.flashTimer = FLASH_DURATION;
                        elements.flashIndicator.classList.remove('hidden');
                        showStatus('🔦 FLASHLIGHT ON!');
                        state.score += 50;
                    }
                    updateHUD();
                }
            }
        });

        // Check Pete collision
        const peteDist = Math.hypot(player.x - pete.x, player.y - pete.y);
        if (peteDist < CELL * 0.55) {
            triggerLose();
            return;
        }

        // Check safe zone
        if (player.col === safeZone.col && player.row === safeZone.row) {
            triggerWin();
        }
    }

    function showStatus(msg) {
        state.statusMsg = msg;
        state.statusTimer = 2000;
        elements.statusMsg.textContent = msg;
    }

    function triggerWin() {
        state.gameOver = true;
        state.won = true;
        cancelAnimationFrame(animFrame);
        clearInterval(timerInterval);

        const timeBonus = Math.max(0, 300 - state.time * 2);
        state.score += timeBonus + state.level * 100;

        elements.winTime.textContent = state.time + 's';
        elements.winScore.textContent = state.score;
        elements.winLevel.textContent = state.level;

        setTimeout(() => showScreen('win'), 300);
    }

    function triggerLose() {
        state.gameOver = true;
        cancelAnimationFrame(animFrame);
        clearInterval(timerInterval);

        elements.loseTime.textContent = state.time + 's';
        elements.loseScore.textContent = state.score;

        setTimeout(() => showScreen('lose'), 300);
    }

    function updateHUD() {
        elements.levelDisplay.textContent = `Level: ${state.level}`;
        elements.scoreDisplay.textContent = `Score: ${state.score}`;
    }

    // ===== RENDERING =====
    function render() {
        ctx.clearRect(0, 0, maze.width, maze.height);

        drawFloor();
        drawSafeZone();
        drawPowerups();
        drawMazeWalls();
        drawPlayer();
        drawPete();
        drawFog();
    }

    function drawFloor() {
        for (let r = 0; r < maze.rows; r++) {
            for (let c = 0; c < maze.cols; c++) {
                const x = c * CELL;
                const y = r * CELL;
                ctx.fillStyle = (r + c) % 2 === 0 ? COLORS.floor : COLORS.floorAlt;
                ctx.fillRect(x, y, CELL, CELL);
            }
        }
    }

    function drawSafeZone() {
        const x = safeZone.col * CELL;
        const y = safeZone.row * CELL;

        // Pulsing glow
        const pulse = (Math.sin(Date.now() * 0.003) + 1) / 2;
        const grad = ctx.createRadialGradient(
            x + CELL/2, y + CELL/2, 0,
            x + CELL/2, y + CELL/2, CELL
        );
        grad.addColorStop(0, `rgba(0,204,68,${0.3 + pulse * 0.2})`);
        grad.addColorStop(1, 'rgba(0,204,68,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x - CELL/2, y - CELL/2, CELL * 2, CELL * 2);

        // Safe zone tile
        ctx.fillStyle = `rgba(0,180,60,${0.2 + pulse * 0.15})`;
        ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);

        // Border
        ctx.strokeStyle = `rgba(0,255,80,${0.6 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);

        // EXIT text
        ctx.fillStyle = `rgba(0,255,80,${0.8 + pulse * 0.2})`;
        ctx.font = `bold ${CELL * 0.28}px Courier New`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('EXIT', x + CELL/2, y + CELL/2);
    }

    function drawPowerups() {
        powerups.forEach(p => {
            if (p.collected) return;
            const x = p.x;
            const y = p.y;
            const pulse = (Math.sin(p.pulse) + 1) / 2;
            const size = CELL * 0.25 + pulse * CELL * 0.05;

            if (p.type === 'boost') {
                // Glow
                const grad = ctx.createRadialGradient(x, y, 0, x, y, CELL * 0.5);
                grad.addColorStop(0, `rgba(255,238,0,${0.3 + pulse * 0.2})`);
                grad.addColorStop(1, 'rgba(255,238,0,0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(x, y, CELL * 0.5, 0, Math.PI * 2);
                ctx.fill();

                // Lightning bolt
                ctx.fillStyle = COLORS.boost;
                ctx.font = `${size * 2.5}px serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('⚡', x, y);
            } else {
                // Glow
                const grad = ctx.createRadialGradient(x, y, 0, x, y, CELL * 0.5);
                grad.addColorStop(0, `rgba(68,170,255,${0.3 + pulse * 0.2})`);
                grad.addColorStop(1, 'rgba(68,170,255,0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(x, y, CELL * 0.5, 0, Math.PI * 2);
                ctx.fill();

                // Flashlight
                ctx.fillStyle = COLORS.flash;
                ctx.font = `${size * 2.5}px serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('🔦', x, y);
            }
        });
    }

    function drawMazeWalls() {
        ctx.strokeStyle = COLORS.wallBorder;
        ctx.lineWidth = WALL;

        for (let r = 0; r < maze.rows; r++) {
            for (let c = 0; c < maze.cols; c++) {
                const cell = maze.cells[r][c];
                const x = c * CELL;
                const y = r * CELL;

                ctx.beginPath();

                if (cell.n) {
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + CELL, y);
                }
                if (cell.s) {
                    ctx.moveTo(x, y + CELL);
                    ctx.lineTo(x + CELL, y + CELL);
                }
                if (cell.w) {
                    ctx.moveTo(x, y);
                    ctx.lineTo(x, y + CELL);
                }
                if (cell.e) {
                    ctx.moveTo(x + CELL, y);
                    ctx.lineTo(x + CELL, y + CELL);
                }

                ctx.strokeStyle = COLORS.wallBorder;
                ctx.stroke();
            }
        }

        // Draw wall fills
        ctx.fillStyle = COLORS.wall;
        const W = WALL;
        for (let r = 0; r < maze.rows; r++) {
            for (let c = 0; c < maze.cols; c++) {
                const cell = maze.cells[r][c];
                const x = c * CELL;
                const y = r * CELL;

                if (cell.n) ctx.fillRect(x, y - W/2, CELL, W + 1);
                if (cell.s) ctx.fillRect(x, y + CELL - W/2, CELL, W + 1);
                if (cell.w) ctx.fillRect(x - W/2, y, W + 1, CELL);
                if (cell.e) ctx.fillRect(x + CELL - W/2, y, W + 1, CELL);
            }
        }
    }

    function drawPlayer() {
        const x = player.x;
        const y = player.y;
        const r = CELL * 0.3;

        // Glow
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
        grad.addColorStop(0, state.boostActive ? 'rgba(255,238,0,0.5)' : COLORS.playerGlow);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Body
        ctx.fillStyle = state.boostActive ? '#ffee00' : COLORS.player;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        // Face
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x - r * 0.3, y - r * 0.1, r * 0.2, 0, Math.PI * 2);
        ctx.arc(x + r * 0.3, y - r * 0.1, r * 0.2, 0, Math.PI * 2);
        ctx.fill();

        // Pupils
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(x - r * 0.3, y - r * 0.1, r * 0.1, 0, Math.PI * 2);
        ctx.arc(x + r * 0.3, y - r * 0.1, r * 0.1, 0, Math.PI * 2);
        ctx.fill();

        // Smile
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y + r * 0.1, r * 0.3, 0.1, Math.PI - 0.1);
        ctx.stroke();
    }

    function drawPete() {
        const x = pete.x;
        const y = pete.y;

        // If flash active, show Pete's location with a red glow
        if (state.flashActive) {
            const grad = ctx.createRadialGradient(x, y, 0, x, y, CELL * 2);
            grad.addColorStop(0, COLORS.peteReveal);
            grad.addColorStop(1, 'rgba(255,68,68,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, CELL * 2, 0, Math.PI * 2);
            ctx.fill();
        }

        // Angry glow
        if (pete.angry) {
            const pulse = (Math.sin(Date.now() * 0.01) + 1) / 2;
            const grad = ctx.createRadialGradient(x, y, 0, x, y, CELL * 1.5);
            grad.addColorStop(0, `rgba(255,0,0,${0.2 + pulse * 0.3})`);
            grad.addColorStop(1, 'rgba(255,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, CELL * 1.5, 0, Math.PI * 2);
            ctx.fill();
        }

        const s = CELL * 0.85; // scale factor
        const bx = x - s * 0.45;
        const by = y - s * 0.5;

        // === PETE BODY ===
        // Backpack (behind body)
        ctx.fillStyle = COLORS.peteBackpack;
        roundRect(ctx, bx + s * 0.72, by + s * 0.35, s * 0.28, s * 0.45, 3);
        ctx.fill();
        // Backpack straps
        ctx.strokeStyle = '#663311';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx + s * 0.72, by + s * 0.4);
        ctx.lineTo(bx + s * 0.6, by + s * 0.45);
        ctx.moveTo(bx + s * 0.72, by + s * 0.65);
        ctx.lineTo(bx + s * 0.6, by + s * 0.7);
        ctx.stroke();

        // Body (shirt)
        ctx.fillStyle = COLORS.peteBody;
        roundRect(ctx, bx + s * 0.15, by + s * 0.5, s * 0.6, s * 0.45, 4);
        ctx.fill();

        // Arms
        ctx.fillStyle = COLORS.peteBody;
        // Left arm
        ctx.save();
        ctx.translate(bx + s * 0.15, by + s * 0.55);
        ctx.rotate(pete.angry ? -0.8 : 0.3);
        roundRect(ctx, -s * 0.1, 0, s * 0.12, s * 0.35, 3);
        ctx.fill();
        ctx.restore();
        // Right arm
        ctx.save();
        ctx.translate(bx + s * 0.75, by + s * 0.55);
        ctx.rotate(pete.angry ? 0.8 : -0.3);
        roundRect(ctx, -s * 0.02, 0, s * 0.12, s * 0.35, 3);
        ctx.fill();
        ctx.restore();

        // Legs
        ctx.fillStyle = '#1a1a3a';
        roundRect(ctx, bx + s * 0.18, by + s * 0.88, s * 0.25, s * 0.3, 3);
        ctx.fill();
        roundRect(ctx, bx + s * 0.47, by + s * 0.88, s * 0.25, s * 0.3, 3);
        ctx.fill();

        // Shoes
        ctx.fillStyle = '#111';
        roundRect(ctx, bx + s * 0.15, by + s * 1.12, s * 0.3, s * 0.1, 2);
        ctx.fill();
        roundRect(ctx, bx + s * 0.44, by + s * 1.12, s * 0.3, s * 0.1, 2);
        ctx.fill();

        // === PETE HEAD ===
        // Hair
        ctx.fillStyle = '#3a2010';
        ctx.beginPath();
        ctx.ellipse(x, by + s * 0.2, s * 0.32, s * 0.18, 0, Math.PI, 0);
        ctx.fill();

        // Head
        ctx.fillStyle = '#f5c89a';
        ctx.beginPath();
        ctx.ellipse(x, by + s * 0.32, s * 0.3, s * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();

        // Ears
        ctx.fillStyle = '#e8b88a';
        ctx.beginPath();
        ctx.ellipse(x - s * 0.3, by + s * 0.32, s * 0.07, s * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(x + s * 0.3, by + s * 0.32, s * 0.07, s * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();

        // === GLASSES ===
        // Frames
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 1.5;
        ctx.fillStyle = 'rgba(100,180,255,0.25)';
        // Left lens
        roundRect(ctx, x - s * 0.28, by + s * 0.22, s * 0.22, s * 0.16, 3);
        ctx.fill();
        ctx.stroke();
        // Right lens
        roundRect(ctx, x + s * 0.06, by + s * 0.22, s * 0.22, s * 0.16, 3);
        ctx.fill();
        ctx.stroke();
        // Bridge
        ctx.beginPath();
        ctx.moveTo(x - s * 0.06, by + s * 0.3);
        ctx.lineTo(x + s * 0.06, by + s * 0.3);
        ctx.stroke();
        // Temples
        ctx.beginPath();
        ctx.moveTo(x - s * 0.28, by + s * 0.3);
        ctx.lineTo(x - s * 0.35, by + s * 0.28);
        ctx.moveTo(x + s * 0.28, by + s * 0.3);
        ctx.lineTo(x + s * 0.35, by + s * 0.28);
        ctx.stroke();

        // Eyes (behind glasses)
        ctx.fillStyle = '#222';
        ctx.beginPath();
        ctx.arc(x - s * 0.17, by + s * 0.3, s * 0.04, 0, Math.PI * 2);
        ctx.arc(x + s * 0.17, by + s * 0.3, s * 0.04, 0, Math.PI * 2);
        ctx.fill();

        // Creepy mouth
        ctx.strokeStyle = '#8b2200';
        ctx.lineWidth = 1.5;
        if (pete.angry) {
            // Wide creepy grin
            ctx.beginPath();
            ctx.arc(x, by + s * 0.44, s * 0.14, 0.2, Math.PI - 0.2);
            ctx.stroke();
            // Teeth
            ctx.fillStyle = '#fff';
            for (let i = 0; i < 4; i++) {
                const tx = x - s * 0.1 + i * s * 0.07;
                ctx.fillRect(tx, by + s * 0.44, s * 0.05, s * 0.05);
            }
        } else {
            // Slight creepy smile
            ctx.beginPath();
            ctx.arc(x, by + s * 0.42, s * 0.1, 0.3, Math.PI - 0.3);
            ctx.stroke();
        }

        // Eyebrows (creepy angled)
        ctx.strokeStyle = '#3a2010';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.26, by + s * 0.19);
        ctx.lineTo(x - s * 0.08, by + s * 0.22);
        ctx.moveTo(x + s * 0.08, by + s * 0.22);
        ctx.lineTo(x + s * 0.26, by + s * 0.19);
        ctx.stroke();

        // "PETE" label when angry
        if (pete.angry) {
            ctx.fillStyle = 'rgba(255,68,68,0.9)';
            ctx.font = `bold ${CELL * 0.22}px Courier New`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('PETE!', x, by - s * 0.05);
        }
    }

    function drawFog() {
        if (state.flashActive) return; // No fog when flashlight is active

        // Fog of war - darken areas far from player
        const px = player.x;
        const py = player.y;
        const visRadius = CELL * 3.5;

        // Create a dark overlay with a hole around the player
        ctx.save();
        ctx.fillStyle = COLORS.fog;
        ctx.beginPath();
        ctx.rect(0, 0, maze.width, maze.height);
        ctx.arc(px, py, visRadius, 0, Math.PI * 2, true);
        ctx.fill('evenodd');

        // Soft edge gradient
        const grad = ctx.createRadialGradient(px, py, visRadius * 0.6, px, py, visRadius);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.85)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, visRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // ===== UTILITY =====
    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    // ===== START =====
    window.addEventListener('load', init);

})();
