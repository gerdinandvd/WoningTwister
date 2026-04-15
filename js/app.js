async function init() {
    const response = await fetch('movement_and_tiles.json');
    const data = await response.json();

    const GRID_SIZE = 4;
    const ROWS = ['A', 'B', 'C', 'D'];
    const COLUMNS = [1, 2, 3, 4];
    
    // Game State
    let tiles = [];
    let limbs = {
        'LEFT ARM': { tile: null, emoji: '💪' },
        'RIGHT ARM': { tile: null, emoji: '💪' },
        'LEFT LEG': { tile: null, emoji: '🦶' },
        'RIGHT LEG': { tile: null, emoji: '🦶' }
    };
    let gameActive = false;
    let startTime = 0;
    const TOTAL_DURATION = 40000; // 40 seconds target

    const gridEl = document.getElementById('grid');
    const commandTextEl = document.getElementById('command-text');
    const statusEl = document.getElementById('system-status');
    const progressEl = document.getElementById('game-progress');

    // Create Grid
    function createGrid() {
        gridEl.innerHTML = '';
        tiles = [];
        for (let r = 0; r < GRID_SIZE; r++) {
            for (let c = 0; c < GRID_SIZE; c++) {
                const id = `${ROWS[r]}${COLUMNS[c]}`;
                const tile = {
                    id: id,
                    row: r,
                    col: c,
                    status: 'AVAILABLE',
                    element: null
                };
                
                const el = document.createElement('div');
                el.className = 'tile available';
                el.innerHTML = `<span class="tile-id">${id}</span>`;
                gridEl.appendChild(el);
                tile.element = el;
                tiles.push(tile);
            }
        }
    }

    createGrid();

    // Voice Engine
    const synth = window.speechSynthesis;
    let systemVoice = null;

    function loadVoices() {
        const voices = synth.getVoices();
        if (voices.length === 0) return;

        // Strict priority list for "Authoritarian English" vibes
        const priorityNames = [
            'Google UK English Male',
            'Google US English',
            'Microsoft David - English (United States)',
            'Microsoft James - English (United Kingdom)',
            'Microsoft Zira - English (United States)',
            'English United Kingdom',
            'English United States'
        ];

        // 1. Try to find by exact priority name
        for (const name of priorityNames) {
            systemVoice = voices.find(v => v.name === name);
            if (systemVoice) break;
        }

        // 2. If not found, try any English voice (excluding Dutch/others)
        if (!systemVoice) {
            systemVoice = voices.find(v => v.lang.startsWith('en-GB')) || 
                          voices.find(v => v.lang.startsWith('en-US')) ||
                          voices.find(v => v.lang.startsWith('en'));
        }

        if (systemVoice) {
            console.log(`System Initialized with voice: ${systemVoice.name} (${systemVoice.lang})`);
        } else {
            console.warn("No suitable English voice found. Falling back to system default.");
        }
    }
    
    // Voices are loaded asynchronously
    if (synth.onvoiceschanged !== undefined) {
        synth.onvoiceschanged = loadVoices;
    }
    loadVoices();

    function speak(text, rate = 0.9) {
        if (!text) return;
        // Cancel any ongoing speech to make it feel more "interruptive" and responsive
        synth.cancel();
        
        const utterance = new SpeechSynthesisUtterance(text);
        if (systemVoice) utterance.voice = systemVoice;
        utterance.rate = rate;
        utterance.pitch = 0.85; 
        utterance.volume = 1.0;
        synth.speak(utterance);
    }

    // Gameplay Loops
    function getRandomAvailableTile() {
        const available = tiles.filter(t => t.status === 'AVAILABLE');
        if (available.length === 0) return null;
        return available[Math.floor(Math.random() * available.length)];
    }

    async function issueMovementCommand() {
        if (!gameActive) return;

        const available = tiles.filter(t => t.status === 'AVAILABLE');
        const limbKeys = Object.keys(limbs);
        const limbName = limbKeys[Math.floor(Math.random() * limbKeys.length)];
        const limbData = limbs[limbName];
        const targetTile = getRandomAvailableTile();

        if (targetTile) {
            // Remove previous emoji for this limb if it exists
            tiles.forEach(t => {
                const limbIcon = t.element.querySelector(`.limb-icon-${limbName.replace(' ', '-')}`);
                if (limbIcon) limbIcon.remove();
            });

            limbData.tile = targetTile.id;
            
            // Highlight target tile and add emoji
            targetTile.element.classList.add('highlight');
            
            const iconEl = document.createElement('div');
            iconEl.className = `limb-icon limb-icon-${limbName.replace(' ', '-')}`;
            iconEl.textContent = limbData.emoji;
            targetTile.element.appendChild(iconEl);

            setTimeout(() => targetTile.element.classList.remove('highlight'), 3000);

            // Choose from movement or constraint based on scarcity
            let pool = (available.length < 7 && Math.random() > 0.5) 
                       ? data.constraint_commands 
                       : data.movement_commands;
            
            let template = pool[Math.floor(Math.random() * pool.length)];
            const command = template.replace('{TILE}', targetTile.id);
            
            // Inject limb name if needed
            let finalCommand = command;
            if (command.includes('{TILE}') || !command.match(/ARM|LEG|FOOT|BODY/)) {
                finalCommand = `${limbName} ${command.replace('{TILE}', targetTile.id)}`;
            } else {
                finalCommand = command.replace('{TILE}', targetTile.id);
            }
            
            commandTextEl.textContent = finalCommand;
            speak(finalCommand);
        }

        // Schedule next command (faster as time goes on)
        const elapsed = Date.now() - startTime;
        const delay = Math.max(2000, 5000 - (elapsed / TOTAL_DURATION) * 3000);
        setTimeout(issueMovementCommand, delay);
    }

    async function removeTile() {
        if (!gameActive) return;

        const targetTile = getRandomAvailableTile();
        if (targetTile) {
            // Visual feedback of "glitching" before removal
            targetTile.element.classList.add('removing');
            
            setTimeout(() => {
                targetTile.status = 'REMOVED';
                targetTile.element.classList.remove('removing');
                targetTile.element.classList.remove('available');
                targetTile.element.classList.add('removed');
                
                let eventTemplate = data.tile_events[Math.floor(Math.random() * data.tile_events.length)];
                const eventMsg = eventTemplate.replace('{TILE}', targetTile.id);
                
                statusEl.textContent = `SYSTEM ALERT: ${eventMsg}`;
                statusEl.classList.add('alert');
                setTimeout(() => statusEl.classList.remove('alert'), 2000);
                
                speak(eventMsg, 1.2); // Speak faster for alerts

                // Check if any limb was on this tile
                for (let limb in limbs) {
                    if (limbs[limb].tile === targetTile.id) {
                        speak(`REASSIGNMENT REQUIRED FOR ${limb}`, 1.4);
                        // Remove emoji if it was there
                        const limbIcon = targetTile.element.querySelector(`.limb-icon-${limb.replace(' ', '-')}`);
                        if (limbIcon) limbIcon.remove();
                    }
                }
            }, 500);
        }

        // Schedule next removal (faster as time goes on)
        const elapsed = Date.now() - startTime;
        const delay = Math.max(3000, 7000 - (elapsed / TOTAL_DURATION) * 5000);
        setTimeout(removeTile, delay);
    }

    function updateProgress() {
        if (!gameActive) return;
        const elapsed = Date.now() - startTime;
        const percent = (elapsed / TOTAL_DURATION) * 100;
        progressEl.style.width = Math.min(percent, 100) + '%';
        
        if (percent > 70) {
            progressEl.classList.add('scarcity');
        }

        if (percent < 100) {
            requestAnimationFrame(updateProgress);
        } else {
            endGame();
        }
    }

    function endGame() {
        gameActive = false;
        commandTextEl.textContent = "SYSTEM COLLAPSE: NO REMAINING UNITS";
        statusEl.textContent = "STATUS: UNAVAILABLE";
        speak("All space has been privatized. Your residency has been revoked. Goodbye.");
        
        // Final visual collapse
        tiles.forEach(t => {
            if (t.status === 'AVAILABLE') {
                t.element.classList.add('removed');
            }
        });

        setTimeout(() => {
            const overlay = document.getElementById('overlay');
            overlay.style.display = 'flex';
            overlay.innerHTML = `
                <div class="intro-card">
                    <h1 style="color: var(--warning-color)">SESSION TERMINATED</h1>
                    <p>The system has reached 100% capacity. No further movement is possible within the current economic framework.</p>
                    <button onclick="location.reload()">RE-APPLY FOR ALLOCATION</button>
                </div>
            `;
        }, 5000);
    }

    // Start Game
    document.getElementById('start-btn').addEventListener('click', () => {
        const startBtn = document.getElementById('start-btn');
        startBtn.disabled = true;
        startBtn.textContent = "CALIBRATING MARKET...";
        
        // Brief "Boot-up" simulation for tragicomical effect
        const bootSequence = [
            "Accessing Housing Database...",
            "Quantifying Scarcity...",
            "Revoking Lease Agreements...",
            "System Ready."
        ];
        
        let i = 0;
        const interval = setInterval(() => {
            if (i < bootSequence.length) {
                statusEl.textContent = `SYSTEM: ${bootSequence[i]}`;
                i++;
            } else {
                clearInterval(interval);
                document.getElementById('overlay').style.display = 'none';
                gameActive = true;
                startTime = Date.now();
                
                speak("Welcome. You are now entering the housing allocation system. Follow all instructions precisely.");
                
                setTimeout(() => {
                    speak("Initial units assigned. Place your limbs on any available surfaces.");
                    issueMovementCommand();
                    setTimeout(removeTile, 3000);
                    updateProgress();
                }, 3000);
            }
        }, 800);
    });
}

init();
