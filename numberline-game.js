/**
 * Interactive Number-Line Rhythm Engine (math-s1.html, math-s2.html, math-s6.html)
 *
 * Modes via <body data-nl-mode="...">:
 *   - "single" (Stage 1): -5..+4, reveal target on Beat 1, move from 0 to target in Beats 1-8.
 *   - "add"    (Stage 2): -6..+6, pure addition (a) + (b).
 *       Phase 1 (first 8 beats): move from 0 to (a).
 *       Phase 2 (next  8 beats): from pinned anchor (a), move by +(b) to result.
 *   - "sub"    (Stage 6): -6..+6, pure subtraction (a) - (b).
 *       Phase 1 (first 8 beats): move from 0 to (a).
 *       Phase 2 (next  8 beats): from pinned anchor (a), apply sign flip -(b) and move to result.
 */

(function () {
    'use strict';

    const Domains = window.RhythmDomains;
    const Logger = window.BottleneckLogger;

    const currentLevel = Number(document.body.dataset.level) || 1;
    const nlMode = document.body.dataset.nlMode || 'single'; // 'single' | 'single-add' | 'single-sub' | 'add' | 'sub'
    const isTwoStep = nlMode === 'add' || nlMode === 'sub';
    const isSingleAdd = nlMode === 'single-add';
    const isSingleSub = nlMode === 'single-sub';

    const MIN_VAL = isTwoStep ? -6 : -5;
    const MAX_VAL = isTwoStep ? 6 : 5;
    const SINGLE_TARGET_POOL = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5];

    const domain = Domains.get('math');
    const levelMeta = domain.levels[currentLevel];

    // Parse step-back context from URL (?from=math-s8.html&reason=...)
    const urlParams = new URLSearchParams(window.location.search);
    const fromPage = urlParams.get('from');
    const fromReason = urlParams.get('reason');
    const isSafeLocalHtml = (p) => typeof p === 'string' && /^[a-z0-9_-]+\.html$/i.test(p);
    const validFromPage = isSafeLocalHtml(fromPage) ? fromPage : null;
    const isRemediationDrill = Boolean(validFromPage);
    const returnMatch = validFromPage ? validFromPage.match(/-[sl](\d+)\.html$/i) : null;
    const returnTargetLevel = returnMatch ? Number(returnMatch[1]) : null;

    // =========================================================================
    // Game State
    // =========================================================================
    let gameMode = 'START_SCREEN'; // 'START_SCREEN' | 'PLAYING' | 'GAME_OVER'
    let playState = 'REVEALING';   // 'REVEALING' | 'AWAITING_INPUT' | 'EVALUATED'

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

    // Active problem & 2-step phase state
    let currentEq = null;    // { left, right, op, effectiveRight, result } (for 2-step) or { target } (single)
    let lastProblemSig = '';
    let stepPhase = 1;       // 1 = Term 1 (first 8 beats), 2 = Term 2 (second 8 beats)
    let pendingPhase2 = false;

    let anchorPos = 0;       // 0 in Phase 1 (and single), left in Phase 2
    let markerPos = 0;
    let hasMoved = false;
    let currentSessionId = null;
    let inputOpenedAt = null;

    let sessionStats = {
        term1Errors: 0,
        convertErrors: 0,
        wrongSign: 0,
        wrongSteps: 0,
        timeouts: 0,
        delayedCount: 0,
        rts: []
    };

    // =========================================================================
    // Web Audio API (Pitch-Mapped Number-Line Movement Sound)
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

    function playMoveSound(pos) {
        const freq = 330 * Math.pow(2, (pos + 2) / 12);
        playSynthSound(freq, 'triangle', 0.055, null, 0.09);
    }

    function playStep1ClearSound() {
        playSynthSound(587.33, 'sine', 0.08, 783.99, 0.1);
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

    // Single-step display (Stage 1)
    const targetValueEl = document.getElementById('nl-target-value');
    const currentValueEl = document.getElementById('nl-current-value');

    // 2-step equation banner (Stage 2 / Stage 6)
    const phaseBadgeEl = document.getElementById('nl-phase-badge');
    const eqTerm1El = document.getElementById('nl-eq-term1');
    const eqTerm2El = document.getElementById('nl-eq-term2');
    const eqResultEl = document.getElementById('nl-eq-result');

    // Number line track elements
    const nlPhase1Fill = document.getElementById('nl-phase1-fill');
    const nlVectorFill = document.getElementById('nl-vector-fill');
    const nlAnchorPin = document.getElementById('nl-anchor-pin');
    const nlMarker = document.getElementById('nl-marker');
    const nlMarkerLabel = document.getElementById('nl-marker-label');
    const nlTicksRow = document.getElementById('nl-ticks-row');

    const btnMoveLeft = document.getElementById('btn-move-left');
    const btnConfirmPos = document.getElementById('btn-confirm-pos');
    const btnMoveRight = document.getElementById('btn-move-right');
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
    // Formatting & Geometry Helpers
    // =========================================================================
    const tickElements = {};

    function valToPct(v) {
        return ((v - MIN_VAL) / (MAX_VAL - MIN_VAL)) * 100;
    }

    function formatSignedText(val) {
        if (val === 0) return '0';
        return val > 0 ? `+${val}` : `${val}`;
    }

    function formatSignedDisplayHTML(val) {
        if (val === 0) return `<span class="signed-num"><span class="digit neutral-digit">0</span></span>`;
        const sign = val > 0 ? '＋' : '－';
        const cls = val > 0 ? 'positive' : 'negative';
        return `<span class="signed-num"><span class="sign ${cls}">${sign}</span><span class="digit ${cls}">${Math.abs(val)}</span></span>`;
    }

    function formatParenHTML(val) {
        return `(${formatSignedDisplayHTML(val)})`;
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function buildNumberLineTicks() {
        nlTicksRow.innerHTML = '';
        for (let v = MIN_VAL; v <= MAX_VAL; v++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `nl-tick ${v === 0 ? 'is-zero' : (v < 0 ? 'is-neg' : 'is-pos')}`;
            btn.style.left = `${valToPct(v)}%`;
            btn.dataset.val = String(v);
            btn.innerHTML = `
                <span class="nl-tick-dot"></span>
                <span class="nl-tick-num">${v > 0 ? `+${v}` : v}</span>
            `;
            btn.addEventListener('click', () => {
                if (gameMode === 'PLAYING' && playState === 'AWAITING_INPUT') {
                    setMarkerPos(v, true);
                }
            });
            nlTicksRow.appendChild(btn);
            tickElements[v] = btn;
        }
    }

    function clearTickHighlights() {
        for (let v = MIN_VAL; v <= MAX_VAL; v++) {
            const el = tickElements[v];
            if (el) el.classList.remove('is-target-correct', 'is-target-miss');
        }
    }

    function renderMarker() {
        const pct = valToPct(markerPos);
        const anchorPct = valToPct(anchorPos);
        const zeroPct = valToPct(0);

        nlMarker.style.left = `${pct}%`;
        nlMarker.classList.remove('pos-neg', 'pos-pos', 'pos-zero');
        if (markerPos < 0) nlMarker.classList.add('pos-neg');
        else if (markerPos > 0) nlMarker.classList.add('pos-pos');
        else nlMarker.classList.add('pos-zero');

        const labelText = formatSignedText(markerPos);
        nlMarkerLabel.textContent = labelText;
        if (currentValueEl) {
            currentValueEl.innerHTML = formatSignedDisplayHTML(markerPos);
        }

        // Phase 1 trail bar & anchor pin (visible in Phase 2 of 2-step stages)
        if (nlPhase1Fill && nlAnchorPin) {
            if (isTwoStep && stepPhase === 2) {
                nlAnchorPin.style.display = 'block';
                nlAnchorPin.style.left = `${anchorPct}%`;
                nlPhase1Fill.style.display = 'block';
                nlPhase1Fill.className = `nl-phase1-fill ${anchorPos < 0 ? 'neg' : 'pos'}`;
                if (anchorPos < 0) {
                    nlPhase1Fill.style.left = `${anchorPct}%`;
                    nlPhase1Fill.style.width = `${zeroPct - anchorPct}%`;
                } else {
                    nlPhase1Fill.style.left = `${zeroPct}%`;
                    nlPhase1Fill.style.width = `${anchorPct - zeroPct}%`;
                }
            } else {
                nlAnchorPin.style.display = 'none';
                nlPhase1Fill.style.display = 'none';
            }
        }

        // Live active vector beam from anchorPos -> markerPos
        const delta = markerPos - anchorPos;
        nlVectorFill.className = 'nl-vector-fill';
        if (delta < 0) {
            nlVectorFill.classList.add('neg');
            nlVectorFill.style.left = `${pct}%`;
            nlVectorFill.style.width = `${anchorPct - pct}%`;
        } else if (delta > 0) {
            nlVectorFill.classList.add('pos');
            nlVectorFill.style.left = `${anchorPct}%`;
            nlVectorFill.style.width = `${pct - anchorPct}%`;
        } else {
            nlVectorFill.style.left = `${anchorPct}%`;
            nlVectorFill.style.width = '0%';
        }

        for (let v = MIN_VAL; v <= MAX_VAL; v++) {
            if (tickElements[v]) {
                tickElements[v].classList.toggle('is-active', v === markerPos);
            }
        }
    }

    function setMarkerPos(newPos, withSound = true) {
        const clamped = Math.max(MIN_VAL, Math.min(MAX_VAL, newPos));
        if (clamped !== markerPos) {
            markerPos = clamped;
            hasMoved = true;
            renderMarker();
            if (withSound) playMoveSound(markerPos);
        }
    }

    function moveMarkerBy(delta) {
        if (gameMode !== 'PLAYING' || playState !== 'AWAITING_INPUT') return;
        setMarkerPos(markerPos + delta, true);
    }

    function generateNextProblem() {
        if (!isTwoStep) {
            let picked = SINGLE_TARGET_POOL[Math.floor(Math.random() * SINGLE_TARGET_POOL.length)];
            for (let i = 0; i < 10 && String(picked) === lastProblemSig; i++) {
                picked = SINGLE_TARGET_POOL[Math.floor(Math.random() * SINGLE_TARGET_POOL.length)];
            }
            lastProblemSig = String(picked);
            // For single-sub: display －(raw), so true target position is -raw!
            if (isSingleSub) {
                return { raw: picked, target: -picked };
            }
            return { raw: picked, target: picked };
        }

        // 2-step addition or subtraction within [-6..+6]
        const op = nlMode === 'add' ? '+' : '-';
        let left, right, effectiveRight, result, sig;
        for (let tries = 0; tries < 80; tries++) {
            left = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 4) + 1);  // -4..4 excl 0
            right = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 4) + 1); // -4..4 excl 0
            // Emphasize negative-involved formulas
            if (op === '+' && left > 0 && right > 0 && Math.random() < 0.65) right = -right;
            effectiveRight = op === '+' ? right : -right;
            result = left + effectiveRight;
            sig = `${left}${op}${right}`;
            if (result >= MIN_VAL && result <= MAX_VAL && result !== 0 && sig !== lastProblemSig) break;
        }
        lastProblemSig = sig;
        return { left, right, op, effectiveRight, result };
    }

    function renderEquationBanner(showAnswer = false) {
        if (!isTwoStep || !currentEq) return;
        const opSign = currentEq.op === '+' ? '＋' : '－';

        if (eqTerm1El) {
            eqTerm1El.innerHTML = formatParenHTML(currentEq.left);
            eqTerm1El.className = `nl-eq-part ${stepPhase === 1 ? 'active-part' : 'done-part'}`;
        }
        if (eqTerm2El) {
            eqTerm2El.innerHTML = `<span class="nl-eq-op">${opSign}</span> ${formatParenHTML(currentEq.right)}`;
            eqTerm2El.className = `nl-eq-part ${stepPhase === 2 ? 'active-part' : 'dim-part'}`;
        }
        if (eqResultEl) {
            if (showAnswer) {
                eqResultEl.innerHTML = formatSignedDisplayHTML(currentEq.result);
                eqResultEl.className = 'nl-eq-result revealed';
            } else {
                eqResultEl.textContent = '?';
                eqResultEl.className = 'nl-eq-result';
            }
        }
        if (phaseBadgeEl) {
            if (stepPhase === 1) {
                phaseBadgeEl.textContent = `前半 8拍（STEP 1/2）：0 から第1項 ${formatSignedText(currentEq.left)} へ移動`;
                phaseBadgeEl.className = 'nl-phase-badge phase-1';
            } else {
                const opWord = currentEq.op === '+' ? 'たし算' : 'ひき算（向き変化に注意！）';
                phaseBadgeEl.textContent = `後半 8拍（STEP 2/2）：${formatSignedText(currentEq.left)} から ${opSign}(${formatSignedText(currentEq.right)}) を移動【${opWord}】`;
                phaseBadgeEl.className = 'nl-phase-badge phase-2';
            }
        }
    }

    function setControlsEnabled(enabled) {
        btnMoveLeft.disabled = !enabled;
        btnConfirmPos.disabled = !enabled;
        btnMoveRight.disabled = !enabled;
    }

    function updateLogBadge() {
        if (logCountBadge) {
            logCountBadge.textContent = Logger.getTrials('math').length;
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
        currentEq = null;
        stepPhase = 1;
        pendingPhase2 = false;
        anchorPos = 0;
        markerPos = 0;
        hasMoved = false;

        sessionStats = {
            term1Errors: 0,
            convertErrors: 0,
            wrongSign: 0,
            wrongSteps: 0,
            timeouts: 0,
            delayedCount: 0,
            rts: []
        };

        currentSessionId = Logger.createSessionId('math', currentLevel);

        scoreDisplay.textContent = '0000';
        comboDisplay.textContent = '0';
        lifeDisplay.textContent = '❤️❤️❤️';
        rtDisplay.textContent = '--- ms';
        rtDisplay.className = 'status-value';

        startOverlay.style.display = 'none';
        endOverlay.style.display = 'none';

        if (targetValueEl) targetValueEl.textContent = '?';
        clearTickHighlights();
        renderMarker();
        resetBeatNodes();
        setControlsEnabled(false);

        rhythmInterval = setInterval(onBeatTick, beatMs);
        onBeatTick();
    }

    function endGame() {
        stopRhythmLoop();
        gameMode = 'GAME_OVER';
        setControlsEnabled(false);

        finalMode.textContent = `正負の数 — Stage ${currentLevel}: ${levelMeta.shortName}`;
        finalScore.textContent = String(score).padStart(4, '0');
        finalCorrect.textContent = `${correctCount} / ${totalAnswered}`;

        const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
        const avgRt = sessionStats.rts.length > 0
            ? Math.round(sessionStats.rts.reduce((a, b) => a + b, 0) / sessionStats.rts.length)
            : null;
        finalAccuracy.textContent = `${accuracy}% / ${avgRt !== null ? `${avgRt} ms` : '- ms'}`;
        if (finalDelayed) {
            finalDelayed.textContent = `${sessionStats.delayedCount}回（うち未移動タイムアウト ${sessionStats.timeouts}回）`;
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

    function buildStepBackUrl(targetLevel, reason) {
        const targetUrl = Domains.getPageUrl('math', targetLevel);
        return `${targetUrl}?from=${encodeURIComponent(levelMeta.pageUrl)}&reason=${encodeURIComponent(reason)}`;
    }

    function renderResultNavigationCard(accuracy) {
        endDiagnosisActions.innerHTML = '';
        endDiagnosisCard.classList.remove('positive-card');

        const intLv = domain.integratedLevel;
        const intMeta = domain.levels[intLv];
        const nextMeta = domain.levels[currentLevel + 1];

        if (isRemediationDrill && validFromPage) {
            endDiagnosisCard.classList.add('positive-card');
            const originLv = returnTargetLevel || intLv;
            const originMeta = domain.levels[originLv] || intMeta;
            endDiagnosisHeader.textContent = '🚀 基礎立ち返り練習の結果 — 元のステージへ復帰';
            endDiagnosisText.textContent =
                `Stage ${currentLevel}（${levelMeta.shortName}）の正答率は ${accuracy}%（${correctCount}/${totalAnswered}）でした。準備ができたら元の Stage ${originMeta.level} へ復帰しましょう！`;
            addResultLink({
                label: `🚀 元の Stage ${originMeta.level}（${originMeta.shortName}）へ復帰する`,
                href: validFromPage,
                className: 'btn-return-up link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: 'math',
                    fromLevel: currentLevel,
                    toLevel: originMeta.level,
                    action: 'RETURN_UP',
                    reason: `Stage ${currentLevel}（${levelMeta.shortName}）補強後に復帰（正答率 ${accuracy}%）`
                })
            });
            if (nextMeta && nextMeta.level < originMeta.level) {
                addResultLink({
                    label: `→ 次の Stage ${nextMeta.level}（${nextMeta.shortName}）も確認`,
                    href: `${nextMeta.pageUrl}?from=${encodeURIComponent(validFromPage)}&reason=${encodeURIComponent(`Stage ${currentLevel}補強後の連続確認`)}`,
                    className: 'btn-secondary link-btn'
                });
            }
            endDiagnosisCard.style.display = 'block';
            return;
        }

        // Standalone diagnosis & progression
        if ((nlMode === 'sub' || isSingleSub) && sessionStats.convertErrors > 0) {
            const convLv = 6; // Stage 6: ひき算の向き変化
            const convMeta = domain.levels[convLv];
            endDiagnosisHeader.textContent = '⚠ ひき算の向き変化でつまずきを検知';
            endDiagnosisText.textContent =
                `逆向きに移動するミスが ${sessionStats.convertErrors}回 ありました。Stage ${convLv}（${convMeta.shortName}）へ立ち返って反射を固めるか、Stage ${nextMeta.level}（${nextMeta.shortName}）へ進めます。`;
            addResultLink({
                label: `↩ Stage ${convLv}（${convMeta.shortName}）へ立ち返る`,
                href: buildStepBackUrl(convLv, `数直線ひき算での向きミス(${sessionStats.convertErrors}回)`),
                className: 'btn-remediate link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: 'math',
                    fromLevel: currentLevel,
                    toLevel: convLv,
                    action: 'STEP_BACK',
                    reason: `数直線ひき算での向きミス(${sessionStats.convertErrors}回)`
                })
            });
            if (nextMeta) {
                addResultLink({
                    label: `→ Stage ${nextMeta.level}（${nextMeta.shortName}）へ進む`,
                    href: nextMeta.pageUrl,
                    className: 'btn-secondary link-btn'
                });
            }
        } else if (isTwoStep && sessionStats.term1Errors > 0) {
            endDiagnosisHeader.textContent = '⚠ 第1項（0からの移動）でつまずきを検知';
            endDiagnosisText.textContent =
                `前半8拍（0からの移動）でのミスが ${sessionStats.term1Errors}回 ありました。Stage 1（数直線移動）へ立ち返るか、次の Stage ${nextMeta.level} へ進めます。`;
            addResultLink({
                label: `↩ Stage 1（${domain.levels[1].shortName}）へ立ち返る`,
                href: buildStepBackUrl(1, `第1項移動ミス(${sessionStats.term1Errors}回)`),
                className: 'btn-remediate link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: 'math',
                    fromLevel: currentLevel,
                    toLevel: 1,
                    action: 'STEP_BACK',
                    reason: `Stage ${currentLevel} 第1項ミス(${sessionStats.term1Errors}回)`
                })
            });
            if (nextMeta) {
                addResultLink({
                    label: `→ Stage ${nextMeta.level}（${nextMeta.shortName}）へ進む`,
                    href: nextMeta.pageUrl,
                    className: 'btn-secondary link-btn'
                });
            }
        } else {
            endDiagnosisCard.classList.add('positive-card');
            endDiagnosisHeader.textContent = '▶ 次の思考ステップへ進む';
            endDiagnosisText.textContent = nextMeta
                ? `Stage ${currentLevel}（${levelMeta.shortName}）の記録を保存しました。数直線イメージをそのまま保って、次は Stage ${nextMeta.level}（${nextMeta.shortName}）へ進みましょう！`
                : `記録を保存しました。`;
            if (nextMeta) {
                addResultLink({
                    label: `→ Stage ${nextMeta.level}（${nextMeta.shortName}）ページへ進む`,
                    href: nextMeta.pageUrl,
                    className: 'btn-return-up link-btn'
                });
            }
            if (currentLevel + 1 < intLv) {
                addResultLink({
                    label: `Stage ${intLv}（${intMeta.shortName}）へ直接挑戦`,
                    href: intMeta.pageUrl,
                    className: 'btn-secondary link-btn'
                });
            }
        }
        endDiagnosisCard.style.display = 'block';
    }

    // =========================================================================
    // 8-Beat (Single) / 8+8-Beat (Two-Step) Rhythm Loop
    // =========================================================================
    function onBeatTick() {
        if (gameMode !== 'PLAYING') return;

        currentBeat++;
        if (currentBeat > 8) {
            if (playState === 'AWAITING_INPUT') {
                evaluatePosition(true);
                if (lives <= 0) return;
            }
            currentBeat = 1;
            resetBeatNodes();
        }

        if (currentBeat === 1) {
            if (isTwoStep && pendingPhase2 && currentEq) {
                // Begin Phase 2 (second 8 beats): move from anchorPos (= left) by second term!
                stepPhase = 2;
                pendingPhase2 = false;
                anchorPos = currentEq.left;
                markerPos = currentEq.left;
                hasMoved = false;
                playState = 'AWAITING_INPUT';
                inputOpenedAt = performance.now();

                clearTickHighlights();
                renderEquationBanner(false);
                renderMarker();
                setControlsEnabled(true);

                const opSign = currentEq.op === '+' ? '＋' : '－';
                feedback.textContent = `後半8拍 START! 現在地 ${formatSignedText(anchorPos)} から ${opSign}(${formatSignedText(currentEq.right)}) を移動`;
                feedback.className = 'feedback-message selected-state';
            } else {
                // Begin Phase 1 (or single-step)
                stepPhase = 1;
                pendingPhase2 = false;
                currentEq = generateNextProblem();
                anchorPos = 0;
                markerPos = 0;
                hasMoved = false;
                playState = 'AWAITING_INPUT';
                inputOpenedAt = performance.now();

                clearTickHighlights();
                renderMarker();
                setControlsEnabled(true);

                if (isTwoStep) {
                    renderEquationBanner(false);
                    feedback.textContent = `前半8拍 START! 0 から第1項 ${formatSignedText(currentEq.left)} へ移動して ENTER`;
                } else if (isSingleAdd) {
                    if (targetValueEl) {
                        targetValueEl.innerHTML = `<span class="nl-eq-op">＋</span>${formatParenHTML(currentEq.raw)}`;
                    }
                    feedback.textContent = `SINGLE ADD (Beat 1–8): 0 から ＋(${formatSignedText(currentEq.raw)}) の方向へ移動して ENTER`;
                } else if (isSingleSub) {
                    if (targetValueEl) {
                        targetValueEl.innerHTML = `<span class="nl-eq-op">－</span>${formatParenHTML(currentEq.raw)}`;
                    }
                    feedback.textContent = `SINGLE SUB (Beat 1–8): 向きを反転！0 から －(${formatSignedText(currentEq.raw)}) の方向へ移動して ENTER`;
                } else {
                    if (targetValueEl) targetValueEl.innerHTML = formatSignedDisplayHTML(currentEq.target);
                    feedback.textContent = 'TARGET ACTIVE (Beat 1–8): ← / → で移動して ENTER（8拍終了で自動判定）';
                }
                feedback.className = 'feedback-message selected-state';
            }
        }

        playMetronomeClick(currentBeat);

        gameContainer.classList.add('beat-flash');
        setTimeout(() => gameContainer.classList.remove('beat-flash'), 60);

        const node = document.getElementById(`node-${currentBeat}`);
        if (node) node.classList.add('active-beat');
    }

    // =========================================================================
    // Position Evaluation & Telemetry
    // =========================================================================
    function evaluatePosition(isAutoBeatEnd = false) {
        if (gameMode !== 'PLAYING' || playState !== 'AWAITING_INPUT' || !currentEq) return;

        playState = 'EVALUATED';
        setControlsEnabled(false);

        const beatForEval = isAutoBeatEnd ? 8 : currentBeat;
        const fullWindowMs = Math.round(beatMs * 8);
        const rtMs = isAutoBeatEnd
            ? (hasMoved ? fullWindowMs : null)
            : (inputOpenedAt !== null ? Math.max(1, Math.round(performance.now() - inputOpenedAt)) : null);
        const delayThresholdMs = Math.round(beatMs * 5);
        const isTimeout = isAutoBeatEnd && !hasMoved;
        const expectedPos = !isTwoStep ? currentEq.target : (stepPhase === 1 ? currentEq.left : currentEq.result);
        const isCorrect = !isTimeout && markerPos === expectedPos;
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

        const activeNode = document.getElementById(`node-${beatForEval}`);
        const targetTick = tickElements[expectedPos];

        // Case A: Phase 1 of 2-step succeeded -> pin anchor & queue Phase 2 on next Beat 1!
        if (isTwoStep && stepPhase === 1 && isCorrect) {
            pendingPhase2 = true;
            playStep1ClearSound();
            if (targetTick) targetTick.classList.add('is-target-correct');
            if (activeNode) activeNode.classList.add(isDelayed ? 'status-delayed' : 'status-success');

            gameContainer.classList.add('success-flash');
            setTimeout(() => gameContainer.classList.remove('success-flash'), 200);

            const opSign = currentEq.op === '+' ? '＋' : '－';
            feedback.textContent = `✓ STEP 1 OK (${formatSignedText(expectedPos)})！ 次の1拍目から ${opSign}(${formatSignedText(currentEq.right)}) を移動します`;
            feedback.className = 'feedback-message success';
            return;
        }

        // Case B: Final evaluation (Single-step, OR Phase 2 of 2-step, OR Phase 1 failure)
        totalAnswered++;

        let outcome = 'CORRECT';
        let errorType = null;
        let remLevel = null;

        if (isTimeout) {
            outcome = 'TIMEOUT';
            errorType = 'TIMEOUT';
            sessionStats.timeouts++;
            if (isTwoStep && stepPhase === 1) sessionStats.term1Errors++;
            remLevel = currentLevel > 1 ? currentLevel - 1 : 1;
        } else if (!isCorrect) {
            outcome = 'WRONG';
            if (!isTwoStep) {
                const sameSide = (markerPos < 0 && expectedPos < 0) || (markerPos > 0 && expectedPos > 0);
                if (isSingleSub && !sameSide) {
                    errorType = 'SIGN_CONVERT_ERROR';
                    remLevel = 6;
                    sessionStats.convertErrors++;
                } else {
                    errorType = 'SIGN_WIN_ERROR';
                    remLevel = isSingleAdd ? 1 : currentLevel;
                    if (!sameSide) sessionStats.wrongSign++;
                    else sessionStats.wrongSteps++;
                }
            } else if (stepPhase === 1) {
                errorType = 'SIGN_WIN_ERROR';
                remLevel = 1;
                sessionStats.term1Errors++;
            } else {
                const movedDelta = markerPos - anchorPos;
                const expectedDelta = currentEq.effectiveRight;
                const movedOppositeDir = Math.sign(movedDelta) !== 0 && Math.sign(movedDelta) !== Math.sign(expectedDelta);

                if (nlMode === 'sub' && movedOppositeDir) {
                    errorType = 'SIGN_CONVERT_ERROR';
                    remLevel = 6;
                    sessionStats.convertErrors++;
                } else if (movedOppositeDir) {
                    errorType = 'SIGN_WIN_ERROR';
                    remLevel = 1;
                    sessionStats.wrongSign++;
                } else {
                    errorType = 'ADD_RULE_ERROR';
                    remLevel = currentLevel;
                    sessionStats.wrongSteps++;
                }
            }
        }

        const problemText = !isTwoStep
            ? (isSingleAdd
                ? `単体たし算 ＋(${formatSignedText(currentEq.raw)})`
                : (isSingleSub ? `単体ひき算 －(${formatSignedText(currentEq.raw)})` : `数直線 0 ➔ ${formatSignedText(currentEq.target)}`))
            : `(${formatSignedText(currentEq.left)}) ${currentEq.op} (${formatSignedText(currentEq.right)}) [数直線${stepPhase === 1 ? '・第1項' : ''}]`;

        const stepTag = !isTwoStep
            ? (isSingleAdd ? 'S2_NL_SINGLE_ADD' : (isSingleSub ? 'S7_NL_SINGLE_SUB' : 'S1_NUMBER_LINE_MOVE'))
            : (nlMode === 'add'
                ? (stepPhase === 1 ? 'S3_NL_ADD_TERM1' : 'S3_NL_ADD_FINAL')
                : (stepPhase === 1 ? 'S8_NL_SUB_TERM1' : 'S8_NL_SUB_FINAL'));

        Logger.recordTrial({
            sessionId: currentSessionId,
            domainId: 'math',
            domainName: domain.name,
            level: currentLevel,
            levelName: levelMeta.shortName,
            stepTag,
            bpm,
            windowMs: fullWindowMs,
            delayThresholdMs,
            isRemediationDrill,
            returnTargetLevel,
            problemText,
            distractorType: errorType || levelMeta.stepTag,
            userAnswer: isTimeout ? 'TIMEOUT' : formatSignedText(markerPos),
            correctAnswer: formatSignedText(expectedPos),
            outcome,
            errorType,
            remediationTargetLevel: remLevel,
            reactionTimeMs: rtMs,
            answeredBeat: isTimeout ? null : beatForEval,
            isDelayed
        });
        updateLogBadge();

        if (isCorrect) {
            correctCount++;
            combo++;
            comboDisplay.textContent = combo;

            const speedBonus = !isDelayed ? 30 : 0;
            const points = (isTwoStep ? 150 : 100) + Math.min(combo * 10, 100) + speedBonus;
            score += points;
            scoreDisplay.textContent = String(score).padStart(4, '0');

            playSuccessSound();
            if (isTwoStep) renderEquationBanner(true);
            if (targetTick) targetTick.classList.add('is-target-correct');
            if (activeNode) activeNode.classList.add(isDelayed ? 'status-delayed' : 'status-success');

            gameContainer.classList.add('success-flash');
            setTimeout(() => gameContainer.classList.remove('success-flash'), 240);

            if (!isTwoStep) {
                const dirText = expectedPos < 0 ? `左へ ${Math.abs(expectedPos)}` : `右へ ${expectedPos}`;
                feedback.textContent = isDelayed
                    ? `CORRECT! 0から${dirText}（${rtMs}ms / Beat ${beatForEval}）+${points} pts`
                    : `PERFECT VECTOR! 0から${dirText}（${rtMs}ms / Beat ${beatForEval}）+${points} pts`;
            } else {
                const moveDir = currentEq.effectiveRight > 0 ? `右へ ${currentEq.effectiveRight}` : `左へ ${Math.abs(currentEq.effectiveRight)}`;
                feedback.textContent = `CLEAR! ${formatSignedText(currentEq.left)} から${moveDir} ➔ 答え ${formatSignedText(currentEq.result)} (+${points} pts)`;
            }
            feedback.className = isDelayed ? 'feedback-message delayed' : 'feedback-message success';
        } else {
            pendingPhase2 = false;
            combo = 0;
            comboDisplay.textContent = '0';
            lives--;
            lifeDisplay.textContent = lives > 0 ? '❤️'.repeat(lives) : 'DEAD';

            playFailureSound();
            if (isTwoStep && stepPhase === 2) renderEquationBanner(true);
            if (targetTick) targetTick.classList.add('is-target-correct');
            if (tickElements[markerPos] && markerPos !== expectedPos) {
                tickElements[markerPos].classList.add('is-target-miss');
            }
            if (activeNode) activeNode.classList.add('status-failure');

            gameContainer.classList.add('error-flash');
            setTimeout(() => gameContainer.classList.remove('error-flash'), 250);

            if (!isTwoStep) {
                const dirHint = expectedPos < 0 ? `0から左へ ${Math.abs(expectedPos)} マス` : `0から右へ ${expectedPos} マス`;
                feedback.textContent = isTimeout
                    ? `TIME OVER: 正解は ${formatSignedText(expectedPos)}（${dirHint}）`
                    : `MISS: 現在地 ${formatSignedText(markerPos)} ／ 正解は ${formatSignedText(expectedPos)}（${dirHint}）`;
            } else if (stepPhase === 1) {
                feedback.textContent = `STEP 1 MISS: 第1項は 0 から ${formatSignedText(currentEq.left)} です`;
            } else {
                const opSign = currentEq.op === '+' ? '＋' : '－';
                const moveHint = currentEq.effectiveRight > 0 ? `右（＋）へ ${currentEq.effectiveRight}` : `左（－）へ ${Math.abs(currentEq.effectiveRight)}`;
                feedback.textContent = `STEP 2 MISS: ${opSign}(${formatSignedText(currentEq.right)}) は ${moveHint} ➔ 正解 ${formatSignedText(currentEq.result)}`;
            }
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
        buildNumberLineTicks();
        renderMarker();

        if (isRemediationDrill && fromContextBox) {
            const originMeta = returnTargetLevel && domain.levels[returnTargetLevel]
                ? domain.levels[returnTargetLevel]
                : null;
            const originLabel = originMeta ? `Stage ${originMeta.level}（${originMeta.shortName}）` : '元のページ';
            const reasonPart = fromReason ? `（診断理由: ${escapeHtml(fromReason)}）` : '';
            fromContextBox.innerHTML =
                `<strong>↩ 基礎ステップ立ち返りモード</strong><br>` +
                `${escapeHtml(originLabel)} からの補強として遷移しました${reasonPart}。<br>` +
                `数直線上で動きを身体化してから元のステージへ復帰しましょう。`;
            fromContextBox.style.display = 'block';
        }
        updateLogBadge();
    }

    btnStartGame.addEventListener('click', startGame);
    btnRestartGame.addEventListener('click', startGame);

    btnMoveLeft.addEventListener('click', () => moveMarkerBy(-1));
    btnMoveRight.addEventListener('click', () => moveMarkerBy(1));
    btnConfirmPos.addEventListener('click', () => evaluatePosition(false));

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
                moveMarkerBy(-1);
            } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
                e.preventDefault();
                moveMarkerBy(1);
            } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                evaluatePosition(false);
            }
        }
    });

    initPage();
})();
