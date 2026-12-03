/**
 * Network Stage 1 Interactive 8-Bit Subnet Mask Engine (network-s1.html)
 *
 * Displays the 8 bits of the 4th octet: [128][64][32][16][8][4][2][1].
 * On Beat 1, reveals a target CIDR (/25../30) and immediately opens input across all 8 beats.
 * Learner slides the network/host boundary left/right via ArrowLeft/ArrowRight (or A/D),
 * watching the decimal subnet mask sum (.128, .192, .224, .240, .248, .252) update live!
 * Uses the unified 4/4 metronome (880Hz on Beat 1 & 5, 440Hz on other beats).
 */

(function () {
    'use strict';

    const Domains = window.RhythmDomains;
    const Logger = window.BottleneckLogger;

    const BIT_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1];
    const TARGET_POOL = [
        { cidr: 25, ones: 1, lastOctet: 128, blockSize: 128 },
        { cidr: 26, ones: 2, lastOctet: 192, blockSize: 64 },
        { cidr: 27, ones: 3, lastOctet: 224, blockSize: 32 },
        { cidr: 28, ones: 4, lastOctet: 240, blockSize: 16 },
        { cidr: 29, ones: 5, lastOctet: 248, blockSize: 8 },
        { cidr: 30, ones: 6, lastOctet: 252, blockSize: 4 }
    ];

    const domain = Domains.get('network');
    const currentLevel = Number(document.body.dataset.level) || 3;
    const levelMeta = domain.levels[currentLevel] || domain.levels[3];

    // Parse step-back context (?from=network-s5.html&reason=...)
    const urlParams = new URLSearchParams(window.location.search);
    const fromPage = urlParams.get('from');
    const fromReason = urlParams.get('reason');
    const isSafeLocalHtml = (p) => typeof p === 'string' && /^[a-z0-9_-]+\.html$/i.test(p);
    const validFromPage = isSafeLocalHtml(fromPage) ? fromPage : null;
    const isRemediationDrill = Boolean(validFromPage);
    const returnMatch = validFromPage ? validFromPage.match(/-[sl](\d+)\.html$/i) : null;
    const returnTargetLevel = returnMatch ? Number(returnMatch[1]) : null;

    // =========================================================================
    // State
    // =========================================================================
    let gameMode = 'START_SCREEN';
    let playState = 'REVEALING';

    let score = 0;
    let correctCount = 0;
    let totalAnswered = 0;
    let lives = 3;
    let combo = 0;

    let bpm = 100;
    let beatMs = 60000 / bpm;
    let currentBeat = 0;
    let rhythmInterval = null;
    let isSoundOn = true;

    let targetRow = null;
    let lastCidr = null;
    let onesCount = 0; // 0..8
    let hasMoved = false;
    let currentSessionId = null;
    let inputOpenedAt = null;

    let sessionStats = {
        wrongCount: 0,
        timeouts: 0,
        delayedCount: 0,
        rts: []
    };

    // =========================================================================
    // Web Audio API (Unified 4/4 Metronome + Pitch-Mapped Bit Slide)
    // =========================================================================
    let audioCtx = null;

    function initAudio() {
        if (!audioCtx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            try {
                audioCtx = new AudioCtx();
            } catch (e) {
                console.warn('AudioContext not supported:', e);
            }
        }
    }

    function playSynthSound(freq, type, duration, slideTo, vol = 0.11) {
        initAudio();
        if (!audioCtx || !isSoundOn) return;
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        if (slideTo) {
            osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + duration);
        }
        gain.gain.setValueAtTime(vol, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    }

    function playMetronomeClick(beat) {
        if ((beat - 1) % 4 === 0) {
            playSynthSound(880, 'sine', 0.05, null, 0.11);
        } else {
            playSynthSound(440, 'sine', 0.03, null, 0.07);
        }
    }

    function playBitSound(count) {
        const freq = 330 * Math.pow(2, count / 12);
        playSynthSound(freq, 'triangle', 0.055, null, 0.09);
    }

    function playSuccessSound() {
        playSynthSound(523.25, 'sine', 0.09, 783.99);
    }

    function playFailureSound() {
        playSynthSound(150, 'sawtooth', 0.24, 80);
    }

    // =========================================================================
    // DOM Elements
    // =========================================================================
    const gameContainer = document.getElementById('game-container');
    const logCountBadge = document.getElementById('log-count-badge');

    const lifeDisplay = document.getElementById('life-display');
    const comboDisplay = document.getElementById('combo-display');
    const scoreDisplay = document.getElementById('score-display');
    const rtDisplay = document.getElementById('rt-display');
    const bpmSelect = document.getElementById('bpm-select');
    const btnSoundToggle = document.getElementById('btn-sound-toggle');
    const btnFinishSession = document.getElementById('btn-finish-session');

    const targetCidrEl = document.getElementById('bm-target-cidr');
    const currentMaskEl = document.getElementById('bm-current-mask');
    const bitGridEl = document.getElementById('bm-bit-grid');
    const bitFormulaEl = document.getElementById('bm-sum-formula');

    const btnBitLeft = document.getElementById('btn-bit-left');
    const btnConfirmMask = document.getElementById('btn-confirm-mask');
    const btnBitRight = document.getElementById('btn-bit-right');
    const feedback = document.getElementById('feedback');

    const startOverlay = document.getElementById('start-overlay');
    const fromContextBox = document.getElementById('from-context-box');
    const btnStartGame = document.getElementById('btn-start-game');

    const endOverlay = document.getElementById('end-overlay');
    const finalMode = document.getElementById('final-mode');
    const finalScore = document.getElementById('final-score');
    const finalCorrect = document.getElementById('final-correct');
    const finalAccuracy = document.getElementById('final-accuracy');
    const finalDelayed = document.getElementById('final-delayed');
    const endDiagnosisCard = document.getElementById('end-diagnosis-card');
    const endDiagnosisHeader = document.getElementById('end-diagnosis-header');
    const endDiagnosisText = document.getElementById('end-diagnosis-text');
    const endDiagnosisActions = document.getElementById('end-diagnosis-actions');
    const btnRestartGame = document.getElementById('btn-restart-game');

    // =========================================================================
    // Bitmask Grid Rendering
    // =========================================================================
    const bitCells = [];

    function calcOctetSum(count) {
        let sum = 0;
        for (let i = 0; i < count && i < 8; i++) sum += BIT_WEIGHTS[i];
        return sum;
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function buildBitCells() {
        bitGridEl.innerHTML = '';
        bitCells.length = 0;
        BIT_WEIGHTS.forEach((weight, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bm-cell';
            btn.dataset.index = String(idx + 1);
            btn.innerHTML = `
                <span class="bm-weight">${weight}</span>
                <span class="bm-bit">0</span>
                <span class="bm-pos">/${25 + idx}</span>
            `;
            btn.addEventListener('click', () => {
                if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') {
                    setOnesCount(idx + 1, true);
                }
            });
            bitGridEl.appendChild(btn);
            bitCells.push(btn);
        });
    }

    function clearCellEvalStates() {
        bitCells.forEach((cell) => cell.classList.remove('eval-correct', 'eval-miss'));
    }

    function renderBitmask() {
        const sum = calcOctetSum(onesCount);
        const activeWeights = BIT_WEIGHTS.slice(0, onesCount);

        bitCells.forEach((cell, idx) => {
            const isOne = idx < onesCount;
            cell.classList.toggle('is-one', isOne);
            cell.classList.toggle('is-boundary', idx === onesCount - 1);
            const bitEl = cell.querySelector('.bm-bit');
            if (bitEl) bitEl.textContent = isOne ? '1' : '0';
        });

        currentMaskEl.innerHTML = `<span class="bm-mask-prefix">255.255.255.</span><span class="bm-mask-val">${sum}</span>`;
        if (bitFormulaEl) {
            if (onesCount === 0) {
                bitFormulaEl.textContent = '1ビット: 0個 ➔ マスク値 .0（→キーで左から1を増やす）';
            } else {
                const block = 256 - sum;
                bitFormulaEl.textContent = `${activeWeights.join(' + ')} = .${sum}（1が${onesCount}ビット ／ 刻み幅 ${block}）`;
            }
        }
    }

    function setOnesCount(newCount, withSound = true) {
        const clamped = Math.max(0, Math.min(8, newCount));
        if (clamped !== onesCount) {
            onesCount = clamped;
            hasMoved = true;
            renderBitmask();
            if (withSound) playBitSound(onesCount);
        }
    }

    function pickTargetRow() {
        let picked = TARGET_POOL[Math.floor(Math.random() * TARGET_POOL.length)];
        for (let i = 0; i < 10 && picked.cidr === lastCidr; i++) {
            picked = TARGET_POOL[Math.floor(Math.random() * TARGET_POOL.length)];
        }
        lastCidr = picked.cidr;
        return picked;
    }

    function setControlsEnabled(enabled) {
        btnBitLeft.disabled = !enabled;
        btnConfirmMask.disabled = !enabled;
        btnBitRight.disabled = !enabled;
    }

    function updateLogBadge() {
        if (logCountBadge) {
            logCountBadge.textContent = Logger.getTrials('network').length;
        }
    }

    // =========================================================================
    // Session Lifecycle
    // =========================================================================
    function stopRhythmLoop() {
        if (rhythmInterval) {
            clearInterval(rhythmInterval);
            rhythmInterval = null;
        }
    }

    function resetBeatNodes() {
        for (let i = 1; i <= 8; i++) {
            const node = document.getElementById(`node-${i}`);
            if (node) node.className = 'beat-node target-node';
        }
    }

    function startGame() {
        stopRhythmLoop();
        score = 0;
        correctCount = 0;
        totalAnswered = 0;
        lives = 3;
        combo = 0;
        currentBeat = 0;
        playState = 'REVEALING';
        gameMode = 'PLAYING';
        inputOpenedAt = null;
        targetRow = null;
        onesCount = 0;
        hasMoved = false;

        sessionStats = { wrongCount: 0, timeouts: 0, delayedCount: 0, rts: [] };
        currentSessionId = Logger.createSessionId('network', currentLevel);

        scoreDisplay.textContent = '0000';
        comboDisplay.textContent = '0';
        lifeDisplay.textContent = '❤️❤️❤️';
        rtDisplay.textContent = '--- ms';
        rtDisplay.className = 'status-value';

        startOverlay.style.display = 'none';
        endOverlay.style.display = 'none';

        targetCidrEl.textContent = '?';
        clearCellEvalStates();
        renderBitmask();
        resetBeatNodes();
        setControlsEnabled(false);

        rhythmInterval = setInterval(onBeatTick, beatMs);
        onBeatTick();
    }

    function endGame() {
        stopRhythmLoop();
        gameMode = 'GAME_OVER';
        setControlsEnabled(false);

        finalMode.textContent = `サブネット計算 — Stage ${currentLevel}: ${levelMeta.shortName}`;
        finalScore.textContent = String(score).padStart(4, '0');
        finalCorrect.textContent = `${correctCount} / ${totalAnswered}`;

        const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
        const avgRt = sessionStats.rts.length > 0
            ? Math.round(sessionStats.rts.reduce((a, b) => a + b, 0) / sessionStats.rts.length)
            : null;
        finalAccuracy.textContent = `${accuracy}% / ${avgRt !== null ? `${avgRt} ms` : '- ms'}`;
        if (finalDelayed) {
            finalDelayed.textContent = `${sessionStats.delayedCount}回（うち未操作タイムアウト ${sessionStats.timeouts}回）`;
        }

        renderResultNavigationCard(accuracy);
        endOverlay.style.display = 'flex';
        updateLogBadge();
    }

    function addResultLink({ label, href, className = 'btn-return-up link-btn', onNavigate = null }) {
        const a = document.createElement('a');
        a.className = className;
        a.href = href;
        a.textContent = label;
        if (onNavigate) a.addEventListener('click', onNavigate);
        endDiagnosisActions.appendChild(a);
    }

    function renderResultNavigationCard(accuracy) {
        endDiagnosisActions.innerHTML = '';
        endDiagnosisCard.classList.add('positive-card');

        const intLv = domain.integratedLevel;
        const intMeta = domain.levels[intLv];
        const nextMeta = domain.levels[currentLevel + 1];

        if (isRemediationDrill && validFromPage) {
            const originLv = returnTargetLevel || intLv;
            const originMeta = domain.levels[originLv] || intMeta;
            endDiagnosisHeader.textContent = '🚀 基礎立ち返り練習の結果 — 元のステージへ復帰';
            endDiagnosisText.textContent =
                `Stage ${currentLevel}（${levelMeta.shortName}）の正答率は ${accuracy}%（${correctCount}/${totalAnswered}）でした。ビット境界の感覚が掴めたら元の Stage ${originMeta.level} へ復帰しましょう！`;
            addResultLink({
                label: `🚀 元の Stage ${originMeta.level}（${originMeta.shortName}）へ復帰する`,
                href: validFromPage,
                className: 'btn-return-up link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: 'network',
                    fromLevel: currentLevel,
                    toLevel: originMeta.level,
                    action: 'RETURN_UP',
                    reason: `Stage ${currentLevel}（8ビット操作）補強後に復帰（正答率 ${accuracy}%）`
                })
            });
            if (nextMeta && originMeta.level > nextMeta.level) {
                addResultLink({
                    label: `→ 次の Stage ${nextMeta.level}（${nextMeta.shortName}）も確認`,
                    href: `${nextMeta.pageUrl}?from=${encodeURIComponent(validFromPage)}&reason=${encodeURIComponent(`Stage ${currentLevel}補強後の連続確認`)}`,
                    className: 'btn-secondary link-btn'
                });
            }
        } else {
            endDiagnosisHeader.textContent = '▶ 次の思考ステップへ進む';
            endDiagnosisText.textContent =
                `Stage ${currentLevel}（8ビット操作）の結果を保存しました。次はビット図を外して Stage ${nextMeta ? nextMeta.level : intLv}（${nextMeta ? nextMeta.shortName : intMeta.shortName}）へ進みましょう！`;
            if (nextMeta) {
                addResultLink({
                    label: `→ Stage ${nextMeta.level}（${nextMeta.shortName}）ページへ進む`,
                    href: nextMeta.pageUrl,
                    className: 'btn-return-up link-btn'
                });
            }
            if (sessionStats.wrongCount > 0 && domain.levels[2]) {
                addResultLink({
                    label: `↩ Stage 2（${domain.levels[2].shortName}）で2進数を復習`,
                    href: `${domain.levels[2].pageUrl}?from=${encodeURIComponent(levelMeta.pageUrl)}&reason=${encodeURIComponent('8ビット操作の2進数補強')}`,
                    className: 'btn-remediate link-btn'
                });
            }
            addResultLink({
                label: `Stage ${intLv}（${intMeta.shortName}）へ直接挑戦`,
                href: intMeta.pageUrl,
                className: 'btn-secondary link-btn'
            });
        }
        endDiagnosisCard.style.display = 'block';
    }

    // =========================================================================
    // 8-Beat Rhythm Loop (Immediate Beat 1 Reveal & Full 8-Beat Input)
    // =========================================================================
    function onBeatTick() {
        if (gameMode !== 'PLAYING') return;

        currentBeat++;
        if (currentBeat > 8) {
            if (playState === 'AWAITING_INPUT') {
                evaluateMask(true);
                if (lives <= 0) return;
            }
            currentBeat = 1;
            resetBeatNodes();
        }

        if (currentBeat === 1) {
            targetRow = pickTargetRow();
            onesCount = 0;
            hasMoved = false;
            playState = 'AWAITING_INPUT';
            inputOpenedAt = performance.now();

            clearCellEvalStates();
            renderBitmask();
            targetCidrEl.innerHTML = `<span class="net-badge tcp">/${targetRow.cidr}</span>`;
            setControlsEnabled(true);

            feedback.textContent = `CIDR /${targetRow.cidr}（24 + ${targetRow.ones}ビット）: →キーで左から1を増やして ENTER`;
            feedback.className = 'feedback-message selected-state';
        }

        playMetronomeClick(currentBeat);

        gameContainer.classList.add('beat-flash');
        setTimeout(() => gameContainer.classList.remove('beat-flash'), 60);

        const node = document.getElementById(`node-${currentBeat}`);
        if (node) node.classList.add('active-beat');
    }

    // =========================================================================
    // Evaluation & Logging
    // =========================================================================
    function evaluateMask(isAutoBeatEnd = false) {
        if (gameMode !== 'PLAYING' || playState !== 'AWAITING_INPUT' || !targetRow) return;

        playState = 'EVALUATED';
        totalAnswered++;
        setControlsEnabled(false);

        const beatForEval = isAutoBeatEnd ? 8 : currentBeat;
        const fullWindowMs = Math.round(beatMs * 8);
        const rtMs = isAutoBeatEnd
            ? (hasMoved ? fullWindowMs : null)
            : (inputOpenedAt !== null ? Math.max(1, Math.round(performance.now() - inputOpenedAt)) : null);
        const delayThresholdMs = Math.round(beatMs * 5);
        const isTimeout = isAutoBeatEnd && !hasMoved;
        const isCorrect = !isTimeout && onesCount === targetRow.ones;
        const isDelayed = isTimeout || beatForEval >= 7 || (rtMs !== null && rtMs >= delayThresholdMs);

        if (rtMs !== null) {
            sessionStats.rts.push(rtMs);
            rtDisplay.textContent = `${rtMs} ms`;
            rtDisplay.className = `status-value ${isDelayed ? 'rt-delayed' : 'rt-fast'}`;
        } else {
            rtDisplay.textContent = 'TIMEOUT';
            rtDisplay.className = 'status-value rt-timeout';
        }
        if (isDelayed) sessionStats.delayedCount++;

        const userOctet = calcOctetSum(onesCount);
        let outcome = 'CORRECT';
        let errorType = null;
        if (isTimeout) {
            outcome = 'TIMEOUT';
            errorType = 'TIMEOUT';
            sessionStats.timeouts++;
        } else if (!isCorrect) {
            outcome = 'WRONG';
            errorType = 'MASK_CONVERT_ERROR';
            sessionStats.wrongCount++;
        }

        Logger.recordTrial({
            sessionId: currentSessionId,
            domainId: 'network',
            domainName: domain.name,
            level: currentLevel,
            levelName: levelMeta.shortName,
            stepTag: levelMeta.stepTag,
            bpm,
            windowMs: fullWindowMs,
            delayThresholdMs,
            isRemediationDrill,
            returnTargetLevel,
            problemText: `8bit境界 /${targetRow.cidr}`,
            distractorType: 'MASK_CONVERT_ERROR',
            userAnswer: isTimeout ? 'TIMEOUT' : `.${userOctet} (${onesCount}bit)`,
            correctAnswer: `.${targetRow.lastOctet} (${targetRow.ones}bit)`,
            outcome,
            errorType,
            remediationTargetLevel: isCorrect ? null : currentLevel,
            reactionTimeMs: rtMs,
            answeredBeat: isTimeout ? null : beatForEval,
            isDelayed
        });
        updateLogBadge();

        const activeNode = document.getElementById(`node-${beatForEval}`);
        const targetCell = bitCells[targetRow.ones - 1];

        if (isCorrect) {
            correctCount++;
            combo++;
            comboDisplay.textContent = combo;

            const speedBonus = !isDelayed ? 30 : 0;
            const points = 100 + Math.min(combo * 10, 100) + speedBonus;
            score += points;
            scoreDisplay.textContent = String(score).padStart(4, '0');

            playSuccessSound();
            if (targetCell) targetCell.classList.add('eval-correct');
            if (activeNode) activeNode.classList.add(isDelayed ? 'status-delayed' : 'status-success');

            gameContainer.classList.add('success-flash');
            setTimeout(() => gameContainer.classList.remove('success-flash'), 240);

            feedback.textContent = `LOCKED! /${targetRow.cidr} ＝ 255.255.255.${targetRow.lastOctet}（刻み幅 ${targetRow.blockSize}）+${points} pts`;
            feedback.className = isDelayed ? 'feedback-message delayed' : 'feedback-message success';
        } else {
            combo = 0;
            comboDisplay.textContent = '0';
            lives--;
            lifeDisplay.textContent = lives > 0 ? '❤️'.repeat(lives) : 'DEAD';

            playFailureSound();
            if (targetCell) targetCell.classList.add('eval-correct');
            if (onesCount > 0 && bitCells[onesCount - 1] && onesCount !== targetRow.ones) {
                bitCells[onesCount - 1].classList.add('eval-miss');
            }
            if (activeNode) activeNode.classList.add('status-failure');

            gameContainer.classList.add('error-flash');
            setTimeout(() => gameContainer.classList.remove('error-flash'), 250);

            feedback.textContent = isTimeout
                ? `TIME OVER: /${targetRow.cidr} は左から ${targetRow.ones} ビット（.${targetRow.lastOctet}）`
                : `MISS: 選択 ${onesCount}bit（.${userOctet}）／ 正解 ${targetRow.ones}bit（.${targetRow.lastOctet}）`;
            feedback.className = 'feedback-message error';

            if (lives <= 0) {
                stopRhythmLoop();
                setTimeout(endGame, 650);
            }
        }
    }

    function setBpm(newBpm) {
        const val = Number(newBpm);
        if (!val || val < 60 || val > 180) return;
        bpm = val;
        beatMs = 60000 / bpm;
        bpmSelect.value = String(bpm);
        if (gameMode === 'PLAYING') {
            stopRhythmLoop();
            rhythmInterval = setInterval(onBeatTick, beatMs);
        }
    }

    // =========================================================================
    // Init & Event Listeners
    // =========================================================================
    function initPage() {
        buildBitCells();
        renderBitmask();

        if (isRemediationDrill && fromContextBox) {
            const originMeta = returnTargetLevel && domain.levels[returnTargetLevel]
                ? domain.levels[returnTargetLevel]
                : null;
            const originLabel = originMeta ? `Stage ${originMeta.level}（${originMeta.shortName}）` : '元のページ';
            const reasonPart = fromReason ? `（診断理由: ${escapeHtml(fromReason)}）` : '';
            fromContextBox.innerHTML =
                `<strong>↩ 基礎ステップ立ち返りモード</strong><br>` +
                `${escapeHtml(originLabel)} からの補強として遷移しました${reasonPart}。<br>` +
                `8ビット境界でCIDRとマスク値の関係を身体化してから元のステージへ復帰しましょう。`;
            fromContextBox.style.display = 'block';
        }
        updateLogBadge();
    }

    btnStartGame.addEventListener('click', startGame);
    btnRestartGame.addEventListener('click', startGame);
    btnBitLeft.addEventListener('click', () => {
        if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') setOnesCount(onesCount - 1, true);
    });
    btnBitRight.addEventListener('click', () => {
        if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') setOnesCount(onesCount + 1, true);
    });
    btnConfirmMask.addEventListener('click', () => evaluateMask(false));

    if (btnFinishSession) {
        btnFinishSession.addEventListener('click', () => {
            if (gameMode === 'PLAYING') endGame();
        });
    }

    btnSoundToggle.addEventListener('click', () => {
        isSoundOn = !isSoundOn;
        btnSoundToggle.textContent = `SOUND: ${isSoundOn ? 'ON' : 'OFF'}`;
    });

    bpmSelect.addEventListener('change', (e) => setBpm(e.target.value));

    window.addEventListener('keydown', (e) => {
        if (gameMode === 'START_SCREEN' || gameMode === 'GAME_OVER') {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                startGame();
            }
            return;
        }
        if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') {
            if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
                e.preventDefault();
                setOnesCount(onesCount - 1, true);
            } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
                e.preventDefault();
                setOnesCount(onesCount + 1, true);
            } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                evaluateMask(false);
            }
        }
    });

    initPage();
})();
