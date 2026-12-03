/**
 * Network Stage 1 Interactive 4-Bit Binary Switch Engine (network-s1.html)
 *
 * Displays 4 binary bit switches: [8][4][2][1] (2^3 .. 2^0).
 * On Beat 1, reveals a target decimal (1..15) and immediately opens input across all 8 beats.
 * Learner toggles bits via keys 1/2/3/4 (or Q/W/E/R), ArrowLeft/ArrowRight + Space/ArrowUp/ArrowDown,
 * or direct click on each bit card, watching the binary string and decimal sum update live!
 * Uses the unified 4/4 metronome (880Hz on Beat 1 & 5, 440Hz on other beats).
 */

(function () {
    'use strict';

    const Domains = window.RhythmDomains;
    const Logger = window.BottleneckLogger;

    const BIT_WEIGHTS = [8, 4, 2, 1];
    const BIT_POWERS = ['2³', '2²', '2¹', '2⁰'];
    const BIT_KEYS = ['1', '2', '3', '4'];

    const domain = Domains.get('network');
    const currentLevel = Number(document.body.dataset.level) || 1;
    const levelMeta = domain.levels[currentLevel] || domain.levels[1];

    // Parse step-back context (?from=network-s2.html&reason=...)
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

    let targetValue = null;
    let lastTargetValue = null;
    let bits = [0, 0, 0, 0];
    let cursorIdx = 0;
    let hasToggled = false;
    let inputOpenedAt = null;

    let currentSessionId = null;
    let sessionStats = {
        wrongCount: 0,
        timeouts: 0,
        delayedCount: 0,
        rts: []
    };

    // =========================================================================
    // Audio (Unified 4/4 Metronome)
    // =========================================================================
    let audioCtx = null;
    function initAudio() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtx) audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') audioCtx.resume();
    }

    function playTone(freq, type, duration, vol = 0.14) {
        if (!isSoundOn) return;
        initAudio();
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(vol, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    }

    function playMetronomeClick(beat) {
        const isBarDownbeat = (beat - 1) % 4 === 0;
        playTone(isBarDownbeat ? 880 : 440, 'triangle', 0.055, isBarDownbeat ? 0.11 : 0.07);
    }

    function playBitToggleSound(isOn, idx) {
        const base = isOn ? 520 : 300;
        playTone(base + (3 - idx) * 55, 'sine', 0.06, 0.1);
    }

    function playSuccessSound() {
        playTone(587.33, 'sine', 0.1, 0.16);
        setTimeout(() => playTone(880, 'sine', 0.18, 0.16), 75);
    }

    function playFailureSound() {
        playTone(170, 'sawtooth', 0.24, 0.16);
        setTimeout(() => playTone(125, 'sawtooth', 0.3, 0.16), 95);
    }

    // =========================================================================
    // DOM References
    // =========================================================================
    const gameContainer = document.getElementById('game-container');
    const startOverlay = document.getElementById('start-overlay');
    const endOverlay = document.getElementById('end-overlay');
    const fromContextBox = document.getElementById('from-context-box');
    const btnStartGame = document.getElementById('btn-start-game');
    const btnFinishSession = document.getElementById('btn-finish-session');
    const btnSoundToggle = document.getElementById('btn-sound-toggle');
    const bpmSelect = document.getElementById('bpm-select');
    const logCountBadge = document.getElementById('log-count-badge');

    const lifeDisplay = document.getElementById('life-display');
    const comboDisplay = document.getElementById('combo-display');
    const scoreDisplay = document.getElementById('score-display');
    const rtDisplay = document.getElementById('rt-display');
    const feedback = document.getElementById('feedback');

    const targetDecEl = document.getElementById('bin-target-dec');
    const currentBinEl = document.getElementById('bin-current-val');
    const bitGridEl = document.getElementById('bin-bit-grid');
    const sumFormulaEl = document.getElementById('bin-sum-formula');

    const btnResetBits = document.getElementById('btn-bin-reset');
    const btnConfirmBits = document.getElementById('btn-bin-confirm');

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
    // 4-Bit Switch Board Rendering
    // =========================================================================
    const bitCells = [];

    function calcDecimalSum() {
        let sum = 0;
        for (let i = 0; i < 4; i++) {
            if (bits[i]) sum += BIT_WEIGHTS[i];
        }
        return sum;
    }

    function getBinaryString() {
        return bits.join('');
    }

    function toBin4(n) {
        return (n & 0xf).toString(2).padStart(4, '0');
    }

    function describeDecimalWeights(n) {
        const parts = [];
        for (let i = 0; i < 4; i++) {
            if (n & BIT_WEIGHTS[i]) parts.push(String(BIT_WEIGHTS[i]));
        }
        return parts.length ? parts.join(' + ') : '0';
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
            btn.className = 'bm-cell bin-cell';
            btn.dataset.index = String(idx);
            btn.innerHTML = `
                <span class="bm-weight">+${weight} <span class="bin-pow">(${BIT_POWERS[idx]})</span></span>
                <span class="bm-bit">0</span>
                <span class="bm-pos">KEY ${BIT_KEYS[idx]}</span>
            `;
            btn.addEventListener('click', () => {
                if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') {
                    cursorIdx = idx;
                    toggleBit(idx, true);
                }
            });
            bitGridEl.appendChild(btn);
            bitCells.push(btn);
        });
    }

    function clearCellEvalStates() {
        bitCells.forEach((cell) => cell.classList.remove('eval-correct', 'eval-miss'));
    }

    function renderBits() {
        const sum = calcDecimalSum();
        const binStr = getBinaryString();
        const activeWeights = BIT_WEIGHTS.filter((_, i) => bits[i] === 1);

        bitCells.forEach((cell, idx) => {
            const isOne = bits[idx] === 1;
            cell.classList.toggle('is-one', isOne);
            cell.classList.toggle('is-cursor', idx === cursorIdx && playState === 'AWAITING_INPUT');
            const bitEl = cell.querySelector('.bm-bit');
            if (bitEl) bitEl.textContent = isOne ? '1' : '0';
        });

        currentBinEl.innerHTML =
            `<span class="bm-mask-val bin-val-code">${binStr}</span>` +
            `<span class="bm-mask-prefix"> ＝ ${sum}</span>`;

        if (sumFormulaEl) {
            if (activeWeights.length === 0) {
                sumFormulaEl.textContent = '合計: 0（キー 1〜4 またはクリックで [8][4][2][1] をON/OFF）';
            } else {
                sumFormulaEl.textContent = `${activeWeights.join(' + ')} = ${sum}（2進数: ${binStr}）`;
            }
        }
    }

    function toggleBit(idx, withSound = true) {
        if (idx < 0 || idx >= 4) return;
        bits[idx] = bits[idx] ? 0 : 1;
        hasToggled = true;
        renderBits();
        if (withSound) playBitToggleSound(bits[idx] === 1, idx);
    }

    function resetBits(withSound = true) {
        bits = [0, 0, 0, 0];
        cursorIdx = 0;
        renderBits();
        if (withSound) playTone(240, 'sine', 0.05, 0.08);
    }

    function moveCursor(delta) {
        cursorIdx = Math.max(0, Math.min(3, cursorIdx + delta));
        renderBits();
    }

    function resetBeatNodes() {
        for (let i = 1; i <= 8; i++) {
            const el = document.getElementById(`node-${i}`);
            if (el) el.classList.remove('active', 'status-success', 'status-failure', 'status-delayed');
        }
    }

    function setControlsEnabled(enabled) {
        if (btnResetBits) btnResetBits.disabled = !enabled;
        if (btnConfirmBits) btnConfirmBits.disabled = !enabled;
    }

    function updateLogBadge() {
        if (logCountBadge) logCountBadge.textContent = String(Logger.getTrials('network').length);
    }

    function stopRhythmLoop() {
        if (rhythmInterval) {
            clearInterval(rhythmInterval);
            rhythmInterval = null;
        }
    }

    // =========================================================================
    // Session Lifecycle
    // =========================================================================
    function startGame() {
        initAudio();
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
        targetValue = null;
        bits = [0, 0, 0, 0];
        cursorIdx = 0;
        hasToggled = false;

        sessionStats = { wrongCount: 0, timeouts: 0, delayedCount: 0, rts: [] };
        currentSessionId = Logger.createSessionId('network', currentLevel);

        scoreDisplay.textContent = '0000';
        comboDisplay.textContent = '0';
        lifeDisplay.textContent = '❤️❤️❤️';
        rtDisplay.textContent = '--- ms';
        rtDisplay.className = 'status-value';

        startOverlay.style.display = 'none';
        endOverlay.style.display = 'none';

        targetDecEl.textContent = '?';
        clearCellEvalStates();
        renderBits();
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
                `Stage ${currentLevel}（${levelMeta.shortName}）の正答率は ${accuracy}%（${correctCount}/${totalAnswered}）でした。2進数の重み [8,4,2,1] が掴めたら元の Stage ${originMeta.level} へ復帰しましょう！`;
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
                    reason: `Stage ${currentLevel}（2進数操作）補強後に復帰（正答率 ${accuracy}%）`
                })
            });
            if (nextMeta && originMeta.level > nextMeta.level) {
                addResultLink({
                    label: `→ 次の Stage ${nextMeta.level}（${nextMeta.shortName}）も確認`,
                    href: `${nextMeta.pageUrl}?from=${encodeURIComponent(validFromPage)}&reason=${encodeURIComponent('Stage 1補強後の連続確認')}`,
                    className: 'btn-secondary link-btn'
                });
            }
        } else {
            endDiagnosisHeader.textContent = '▶ 次の思考ステップへ進む';
            endDiagnosisText.textContent =
                `Stage ${currentLevel}（2進数ビット操作）の結果を保存しました。次は暗算2択の Stage ${nextMeta.level}（${nextMeta.shortName}）へ進みましょう！`;
            if (nextMeta) {
                addResultLink({
                    label: `→ Stage ${nextMeta.level}（${nextMeta.shortName}）ページへ進む`,
                    href: nextMeta.pageUrl,
                    className: 'btn-return-up link-btn'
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
                evaluateBinary(true);
                if (gameMode !== 'PLAYING') return;
            }
            currentBeat = 1;
        }

        for (let i = 1; i <= 8; i++) {
            const el = document.getElementById(`node-${i}`);
            if (el) el.classList.remove('active');
        }
        const curNode = document.getElementById(`node-${currentBeat}`);
        if (curNode) curNode.classList.add('active');

        playMetronomeClick(currentBeat);

        if (currentBeat === 1) {
            startNewRound();
        } else if (currentBeat === 7 && playState === 'AWAITING_INPUT') {
            feedback.textContent = '残り2拍！ビットを合わせて ENTER で決定（8拍目で自動判定）';
            feedback.className = 'feedback-message neutral';
        }
    }

    function pickNextTarget() {
        let next = Math.floor(Math.random() * 15) + 1;
        for (let i = 0; i < 12 && next === lastTargetValue; i++) {
            next = Math.floor(Math.random() * 15) + 1;
        }
        lastTargetValue = next;
        return next;
    }

    function startNewRound() {
        resetBeatNodes();
        const node1 = document.getElementById('node-1');
        if (node1) node1.classList.add('active');

        targetValue = pickNextTarget();
        bits = [0, 0, 0, 0];
        cursorIdx = 0;
        hasToggled = false;
        clearCellEvalStates();

        targetDecEl.innerHTML = `<span class="net-proto">${targetValue}</span>`;
        playState = 'AWAITING_INPUT';
        inputOpenedAt = performance.now();
        setControlsEnabled(true);
        renderBits();

        feedback.textContent = `目標「${targetValue}」を [8][4][2][1] で作ろう！（1〜4キー / クリック / ENTER決定）`;
        feedback.className = 'feedback-message neutral';
    }

    function evaluateBinary(isEndOfBar) {
        if (playState !== 'AWAITING_INPUT' || !targetValue) return;
        playState = 'EVALUATED';
        setControlsEnabled(false);

        const now = performance.now();
        const userSum = calcDecimalSum();
        const userBin = getBinaryString();
        const correctBin = toBin4(targetValue);
        const isCorrect = userSum === targetValue;
        const isTimeout = isEndOfBar && !hasToggled && !isCorrect;
        const beatForEval = isEndOfBar ? 8 : currentBeat;

        const fullWindowMs = Math.round(beatMs * 8);
        const delayThresholdMs = Math.round(beatMs * 6);
        const rtMs = isTimeout
            ? null
            : Math.max(0, Math.round(now - (inputOpenedAt || now)));
        const isDelayed = isTimeout || beatForEval >= 7 || (rtMs !== null && rtMs > delayThresholdMs);

        totalAnswered++;
        if (rtMs !== null) {
            sessionStats.rts.push(rtMs);
            rtDisplay.textContent = `${rtMs} ms`;
            rtDisplay.className = `status-value ${isDelayed ? 'rt-delayed' : 'rt-fast'}`;
        } else {
            rtDisplay.textContent = 'TIMEOUT';
            rtDisplay.className = 'status-value rt-timeout';
        }
        if (isDelayed) sessionStats.delayedCount++;

        let outcome = 'CORRECT';
        let errorType = null;
        if (isTimeout) {
            outcome = 'TIMEOUT';
            errorType = 'TIMEOUT';
            sessionStats.timeouts++;
        } else if (!isCorrect) {
            outcome = 'WRONG';
            errorType = 'BINARY_WEIGHT_ERROR';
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
            problemText: `4bit構築 ${targetValue}`,
            distractorType: 'BINARY_WEIGHT_ERROR',
            userAnswer: isTimeout ? 'TIMEOUT' : `${userBin} (${userSum})`,
            correctAnswer: `${correctBin} (${targetValue})`,
            outcome,
            errorType,
            remediationTargetLevel: isCorrect ? null : currentLevel,
            reactionTimeMs: rtMs,
            answeredBeat: isTimeout ? null : beatForEval,
            isDelayed
        });
        updateLogBadge();

        const activeNode = document.getElementById(`node-${beatForEval}`);
        const sumText = describeDecimalWeights(targetValue);

        if (isCorrect) {
            correctCount++;
            combo++;
            comboDisplay.textContent = combo;

            const speedBonus = !isDelayed ? 30 : 0;
            const points = 100 + Math.min(combo * 10, 100) + speedBonus;
            score += points;
            scoreDisplay.textContent = String(score).padStart(4, '0');

            playSuccessSound();
            bitCells.forEach((cell, i) => {
                if (bits[i] === 1) cell.classList.add('eval-correct');
            });
            if (activeNode) activeNode.classList.add(isDelayed ? 'status-delayed' : 'status-success');

            gameContainer.classList.add('success-flash');
            setTimeout(() => gameContainer.classList.remove('success-flash'), 240);

            feedback.textContent = `PERFECT! ${targetValue} ＝ ${correctBin}（${sumText}）+${points} pts`;
            feedback.className = isDelayed ? 'feedback-message delayed' : 'feedback-message success';
        } else {
            combo = 0;
            comboDisplay.textContent = '0';
            lives--;
            lifeDisplay.textContent = lives > 0 ? '❤️'.repeat(lives) : 'DEAD';

            playFailureSound();
            bitCells.forEach((cell, i) => {
                const shouldBeOn = (targetValue & BIT_WEIGHTS[i]) !== 0;
                const isOn = bits[i] === 1;
                if (shouldBeOn && isOn) cell.classList.add('eval-correct');
                else if (shouldBeOn !== isOn) cell.classList.add('eval-miss');
            });
            if (activeNode) activeNode.classList.add('status-failure');

            gameContainer.classList.add('error-flash');
            setTimeout(() => gameContainer.classList.remove('error-flash'), 250);

            feedback.textContent = isTimeout
                ? `TIME OVER: ${targetValue} ＝ ${correctBin}（${sumText}）`
                : `MISS: 入力 ${userBin}（${userSum}）／ 正解 ${correctBin}（${sumText}＝${targetValue}）`;
            feedback.className = 'feedback-message error';

            if (lives <= 0) {
                stopRhythmLoop();
                setTimeout(endGame, 650);
            }
        }
        renderBits();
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
        renderBits();

        if (isRemediationDrill && fromContextBox) {
            const originMeta = returnTargetLevel && domain.levels[returnTargetLevel]
                ? domain.levels[returnTargetLevel]
                : null;
            const originLabel = originMeta ? `Stage ${originMeta.level}（${originMeta.shortName}）` : '元のページ';
            const reasonPart = fromReason ? `（診断理由: ${escapeHtml(fromReason)}）` : '';
            fromContextBox.innerHTML =
                `<strong>↩ 基礎ステップ立ち返りモード</strong><br>` +
                `${escapeHtml(originLabel)} からの補強として遷移しました${reasonPart}。<br>` +
                `4ビット [8, 4, 2, 1] の重みを手で操作して身体化してから元のステージへ復帰しましょう。`;
            fromContextBox.style.display = 'block';
        }
        updateLogBadge();
    }

    btnStartGame.addEventListener('click', startGame);
    btnRestartGame.addEventListener('click', startGame);
    if (btnResetBits) {
        btnResetBits.addEventListener('click', () => {
            if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') resetBits(true);
        });
    }
    if (btnConfirmBits) {
        btnConfirmBits.addEventListener('click', () => evaluateBinary(false));
    }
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
            const k = e.key.toLowerCase();
            if (k === '1' || k === 'q') {
                e.preventDefault();
                cursorIdx = 0;
                toggleBit(0, true);
            } else if (k === '2' || k === 'w') {
                e.preventDefault();
                cursorIdx = 1;
                toggleBit(1, true);
            } else if (k === '3' || k === 'e') {
                e.preventDefault();
                cursorIdx = 2;
                toggleBit(2, true);
            } else if (k === '4' || k === 'r') {
                e.preventDefault();
                cursorIdx = 3;
                toggleBit(3, true);
            } else if (e.key === 'ArrowLeft' || k === 'a') {
                e.preventDefault();
                moveCursor(-1);
            } else if (e.key === 'ArrowRight' || k === 'd') {
                e.preventDefault();
                moveCursor(1);
            } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                toggleBit(cursorIdx, true);
            } else if (e.key === '0' || e.key === 'Backspace') {
                e.preventDefault();
                resetBits(true);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                evaluateBinary(false);
            }
        }
    });

    initPage();
})();
