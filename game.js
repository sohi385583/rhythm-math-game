/**
 * Rhythm Step Navigator — Single-Stage Focused Rhythm Engine (Multi-Page Architecture)
 *
 * Domain-agnostic & stage-count-agnostic:
 * Works identically for 5-stage Math (math-s1..s5.html) and 3-stage Network (network-l1..l3.html).
 * Keeps gameplay distraction-free and centralizes error diagnosis & step-back / next-step
 * navigation links inside the Session Result screen.
 */

(function () {
    'use strict';

    const Domains = window.RhythmDomains;
    const Logger = window.BottleneckLogger;

    const currentDomainId = document.body.dataset.domain || 'math';
    const currentLevel = Number(document.body.dataset.level) || 1;
    const domain = Domains.get(currentDomainId);
    const levelMeta = domain.levels[currentLevel];
    const stageUnit = domain.stageUnitLabel || 'Level';

    // Parse step-back context from URL (?from=math-s5.html&reason=...)
    const urlParams = new URLSearchParams(window.location.search);
    const fromPage = urlParams.get('from');
    const fromReason = urlParams.get('reason');
    const isSafeLocalHtml = (p) => typeof p === 'string' && /^[a-z0-9_-]+\.html$/i.test(p);
    const validFromPage = isSafeLocalHtml(fromPage) ? fromPage : null;
    const isRemediationDrill = Boolean(validFromPage);

    function parseLevelFromFilename(filename) {
        if (!filename) return null;
        const m = filename.match(/-[sl]([1-9])\.html$/i);
        return m ? Number(m[1]) : null;
    }
    const returnTargetLevel = parseLevelFromFilename(validFromPage);

    // =========================================================================
    // Core Game State
    // =========================================================================
    let gameMode = 'START_SCREEN'; // 'START_SCREEN' | 'PLAYING' | 'GAME_OVER'
    let playState = 'REVEALING';   // 'REVEALING' | 'AWAITING_INPUT' | 'EVALUATED'

    let score = 0;
    let correctCount = 0;
    let totalAnswered = 0;
    let lives = 3;
    let combo = 0;

    // Rhythm state
    let bpm = 100;
    let beatMs = 60000 / bpm;
    let currentBeat = 0;
    let rhythmInterval = null;
    let isSoundOn = true;

    let currentProblem = null;
    let currentSessionId = null;
    let inputOpenedAt = null;

    let sessionStats = {
        errorCounts: {},
        timeouts: 0,
        delayedCount: 0,
        rts: []
    };

    // =========================================================================
    // Web Audio API Synthesizer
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
    const mainTitle = document.getElementById('main-title');
    const mainSubtitle = document.getElementById('main-subtitle');
    const logCountBadge = document.getElementById('log-count-badge');

    const lifeDisplay = document.getElementById('life-display');
    const comboDisplay = document.getElementById('combo-display');
    const scoreDisplay = document.getElementById('score-display');
    const rtDisplay = document.getElementById('rt-display');
    const bpmSelect = document.getElementById('bpm-select');
    const btnSoundToggle = document.getElementById('btn-sound-toggle');
    const btnFinishSession = document.getElementById('btn-finish-session');

    const instructionTitle = document.getElementById('instruction-title');
    const instructionMsg = document.getElementById('instruction-msg');
    const blockTerm1 = document.getElementById('formula-term1');
    const blockOperator = document.getElementById('formula-operator');
    const blockTerm2 = document.getElementById('formula-term2');
    const blockEquals = document.getElementById('formula-equals');
    const blockResult = document.getElementById('formula-result');
    const helperAxisSlot = document.getElementById('helper-axis-slot');

    const btnChoiceLeft = document.getElementById('btn-choice-left');
    const btnChoiceRight = document.getElementById('btn-choice-right');
    const valChoiceLeft = document.getElementById('val-choice-left');
    const valChoiceRight = document.getElementById('val-choice-right');
    const feedback = document.getElementById('feedback');

    const startOverlay = document.getElementById('start-overlay');
    const startTitle = document.getElementById('start-title');
    const fromContextBox = document.getElementById('from-context-box');
    const startDesc = document.getElementById('start-desc');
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
    // Helpers & Initialization
    // =========================================================================
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function updateLogBadge() {
        if (logCountBadge) {
            logCountBadge.textContent = Logger.getTrials(currentDomainId).length;
        }
    }

    function initPageUI() {
        mainTitle.textContent = domain.englishTitle;
        mainSubtitle.textContent = `${domain.name} — ${stageUnit.toUpperCase()} ${levelMeta.level}: ${levelMeta.name}`;
        startTitle.textContent = `${stageUnit.toUpperCase()} ${levelMeta.level}: ${levelMeta.shortName || levelMeta.name}`;
        instructionTitle.textContent = `MISSION OBJECTIVE — ${stageUnit.toUpperCase()} ${levelMeta.level}（${levelMeta.name}）`;
        instructionMsg.textContent = levelMeta.objective;

        if (isRemediationDrill && fromContextBox) {
            const originMeta = returnTargetLevel && domain.levels[returnTargetLevel]
                ? domain.levels[returnTargetLevel]
                : null;
            const originLabel = originMeta
                ? `${stageUnit} ${originMeta.level}（${originMeta.shortName || originMeta.name}）`
                : '元のページ';
            const reasonPart = fromReason ? `（診断理由: ${escapeHtml(fromReason)}）` : '';
            fromContextBox.innerHTML =
                `<strong>↩ 基礎ステップ立ち返りモード</strong><br>` +
                `${escapeHtml(originLabel)} からの補強として遷移しました${reasonPart}。<br>` +
                `基礎リズムを固めた後、リザルト画面から元のページへ復帰できます。`;
            fromContextBox.style.display = 'block';
        }

        startDesc.innerHTML =
            `${escapeHtml(levelMeta.objective)}<br><br>` +
            `<strong>【8拍のルール】</strong><br>` +
            `・1〜4拍目: 問題要素が1拍ごとに展開されます。<br>` +
            `・5〜8拍目: 解答ウィンドウです。2択から瞬時に選んでください。<br>` +
            `・持ちライフは 3 です（右上の RESULT ボタンでいつでも終了し、診断リザルトへ進めます）。<br><br>` +
            `<span style="color: var(--neon-green);">[左の選択肢 ➔ A / ←]</span> &nbsp; ` +
            `<span style="color: var(--neon-pink);">[右の選択肢 ➔ D / →]</span>`;

        updateLogBadge();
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

    function clearFormulaDisplay() {
        blockTerm1.innerHTML = '&nbsp;';
        blockOperator.innerHTML = '&nbsp;';
        blockTerm2.innerHTML = '&nbsp;';
        blockEquals.innerHTML = '&nbsp;';
        blockResult.innerHTML = '?';

        blockTerm1.className = 'formula-block';
        blockOperator.className = 'formula-block operator-block';
        blockTerm2.className = 'formula-block';
        blockEquals.className = 'formula-block equals-block';
        blockResult.className = 'formula-block result-block';

        if (helperAxisSlot) {
            helperAxisSlot.innerHTML = '';
        }
    }

    function disableChoiceButtons() {
        btnChoiceLeft.disabled = true;
        btnChoiceRight.disabled = true;
    }

    function resetBeatNodes() {
        for (let i = 1; i <= 8; i++) {
            const node = document.getElementById(`node-${i}`);
            if (node) {
                node.className = `beat-node ${i >= 5 ? 'target-node' : ''}`;
            }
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
        currentProblem = null;

        sessionStats = {
            errorCounts: {},
            timeouts: 0,
            delayedCount: 0,
            rts: []
        };

        currentSessionId = Logger.createSessionId(currentDomainId, currentLevel);

        scoreDisplay.textContent = '0000';
        comboDisplay.textContent = '0';
        lifeDisplay.textContent = '❤️❤️❤️';
        rtDisplay.textContent = '--- ms';
        rtDisplay.className = 'status-value';

        startOverlay.style.display = 'none';
        endOverlay.style.display = 'none';

        feedback.textContent = 'RHYTHM INITIALIZED. 1拍目の展開を開始します。';
        feedback.className = 'feedback-message neutral';

        resetBeatNodes();
        clearFormulaDisplay();
        disableChoiceButtons();

        rhythmInterval = setInterval(onBeatTick, beatMs);
        onBeatTick();
    }

    function endGame() {
        stopRhythmLoop();
        gameMode = 'GAME_OVER';
        disableChoiceButtons();

        finalMode.textContent = `${domain.name} — ${stageUnit} ${levelMeta.level}: ${levelMeta.shortName || levelMeta.name}`;
        finalScore.textContent = String(score).padStart(4, '0');
        finalCorrect.textContent = `${correctCount} / ${totalAnswered}`;

        const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
        const avgRt = sessionStats.rts.length > 0
            ? Math.round(sessionStats.rts.reduce((a, b) => a + b, 0) / sessionStats.rts.length)
            : null;
        finalAccuracy.textContent = `${accuracy}% / ${avgRt !== null ? `${avgRt} ms` : '- ms'}`;
        if (finalDelayed) {
            finalDelayed.textContent = `${sessionStats.delayedCount}回（うち時間切れ ${sessionStats.timeouts}回）`;
        }

        renderResultNavigationCard(accuracy);

        endOverlay.style.display = 'flex';
        updateLogBadge();
    }

    // =========================================================================
    // Result Screen: Dynamic Error Diagnosis & Cross-Page Navigation Links
    // =========================================================================
    function addResultLink({ label, href, className = 'btn-remediate link-btn', onNavigate = null }) {
        const a = document.createElement('a');
        a.className = className;
        a.href = href;
        a.textContent = label;
        if (onNavigate) {
            a.addEventListener('click', onNavigate);
        }
        endDiagnosisActions.appendChild(a);
    }

    function buildStepBackUrl(targetLevel, reason) {
        const targetUrl = Domains.getPageUrl(currentDomainId, targetLevel);
        const selfUrl = levelMeta.pageUrl;
        return `${targetUrl}?from=${encodeURIComponent(selfUrl)}&reason=${encodeURIComponent(reason)}`;
    }

    function getRankedSessionErrors() {
        const cats = domain.errorCategories || {};
        return Object.values(cats)
            .map((cat) => ({
                ...cat,
                count: sessionStats.errorCounts[cat.key] || 0
            }))
            .filter((item) => item.count > 0)
            .sort((a, b) => b.count - a.count);
    }

    function renderResultNavigationCard(accuracy) {
        const integratedLv = domain.integratedLevel;
        const rankedErrors = getRankedSessionErrors();
        const totalWrong = rankedErrors.reduce((acc, e) => acc + e.count, 0);
        const totalIssues = totalWrong + sessionStats.timeouts + sessionStats.delayedCount;

        endDiagnosisActions.innerHTML = '';
        endDiagnosisCard.classList.remove('positive-card');

        // Helper to push a step-back link avoiding duplicates
        const addedTargetLevels = new Set();
        const pushStepBackLink = (targetLv, reason, isPrimary = true) => {
            if (!targetLv || targetLv >= currentLevel || addedTargetLevels.has(targetLv)) return;
            const targetMeta = domain.levels[targetLv];
            if (!targetMeta) return;
            addedTargetLevels.add(targetLv);
            addResultLink({
                label: `↩ ${stageUnit} ${targetMeta.level}（${targetMeta.shortName || targetMeta.name}）へ飛ぶ`,
                href: buildStepBackUrl(targetLv, reason),
                className: isPrimary ? 'btn-remediate link-btn' : 'btn-secondary link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: currentDomainId,
                    fromLevel: currentLevel,
                    toLevel: targetLv,
                    action: 'STEP_BACK',
                    reason: `リザルト診断: ${reason}`
                })
            });
        };

        // Case 1: Integrated Stage (Math Stage 5 / Network Level 3)
        if (currentLevel === integratedLv) {
            if (totalIssues > 0) {
                endDiagnosisHeader.textContent = '⚠ つまずき診断（原因の基礎ステージへ立ち返る）';

                const catSummary = Object.values(domain.errorCategories || {})
                    .map((cat) => `${cat.label}: ${sessionStats.errorCounts[cat.key] || 0}回`)
                    .join(' / ');
                const breakdown = `内訳 — ${catSummary} / 時間切れ: ${sessionStats.timeouts}回 / 反応遅延: ${sessionStats.delayedCount}回。`;

                if (rankedErrors.length > 0) {
                    const top = rankedErrors[0];
                    const topMeta = domain.levels[top.targetLevel];
                    const reason = `${top.label}(${top.count}回)`;
                    endDiagnosisText.textContent =
                        `${breakdown} 「${top.label}」が最多です。まずは ${stageUnit} ${topMeta.level}（${topMeta.shortName || topMeta.name}）専用ページで基礎反射を補強しましょう。`;

                    // Primary link to top bottleneck stage
                    pushStepBackLink(top.targetLevel, reason, true);
                    // Secondary link (either category's secondaryLevel or second-ranked error)
                    if (top.secondaryLevel) {
                        pushStepBackLink(top.secondaryLevel, reason, false);
                    }
                    if (rankedErrors.length > 1) {
                        const second = rankedErrors[1];
                        pushStepBackLink(second.targetLevel, `${second.label}(${second.count}回)`, false);
                    }
                } else {
                    // Only timeouts / delays
                    const reason = `時間切れ(${sessionStats.timeouts}回)・反応遅延(${sessionStats.delayedCount}回)`;
                    endDiagnosisText.textContent =
                        `${breakdown} 処理速度がリズムに追いついていません。直前の基礎ステージで判断スピードを上げましょう。`;
                    pushStepBackLink(integratedLv - 1, reason, true);
                    if (integratedLv - 2 >= 1) {
                        pushStepBackLink(integratedLv - 2, reason, false);
                    }
                }
            } else {
                // Clean run on integrated stage!
                endDiagnosisCard.classList.add('positive-card');
                endDiagnosisHeader.textContent = `✓ ${stageUnit} ${integratedLv}（統合）の反射が安定しています！`;
                const otherDomain = Domains.get(currentDomainId === 'math' ? 'network' : 'math');
                const otherIntegrated = otherDomain.levels[otherDomain.integratedLevel];
                endDiagnosisText.textContent = totalAnswered > 0
                    ? `ミス・反応遅延ゼロ（正答率 ${accuracy}%）を達成しました。もう一つの題材「${otherDomain.name}」にも挑戦できます。`
                    : `基礎ステージから順番に確認することもできます。`;
                addResultLink({
                    label: `🌐 別題材「${otherDomain.name}」統合ページへ`,
                    href: otherIntegrated.pageUrl,
                    className: 'btn-return-up link-btn'
                });
                addResultLink({
                    label: `${stageUnit} 1 から復習`,
                    href: domain.levels[1].pageUrl,
                    className: 'btn-secondary link-btn'
                });
            }
            endDiagnosisCard.style.display = 'block';
            return;
        }

        // Case 2: Foundational / Intermediate Stage (e.g., Math Stage 1..4 / Network Level 1..2)
        if (isRemediationDrill && validFromPage) {
            // Came here from a higher stage (e.g. Stage 5 -> Stage 4)
            endDiagnosisCard.classList.add('positive-card');
            const originLv = returnTargetLevel || integratedLv;
            const originMeta = domain.levels[originLv] || domain.levels[integratedLv];
            endDiagnosisHeader.textContent = '🚀 基礎立ち返り練習の結果 — 元のステージへ復帰';
            endDiagnosisText.textContent =
                `${stageUnit} ${currentLevel}（${levelMeta.shortName || levelMeta.name}）の正答率は ${accuracy}%（${correctCount}/${totalAnswered}）でした。準備ができたら元の ${stageUnit} ${originMeta.level} へ戻って再挑戦しましょう！`;

            addResultLink({
                label: `🚀 元の ${stageUnit} ${originMeta.level}（${originMeta.shortName || originMeta.name}）へ復帰する`,
                href: validFromPage,
                className: 'btn-return-up link-btn',
                onNavigate: () => Logger.recordRemediationEvent({
                    sessionId: currentSessionId,
                    domainId: currentDomainId,
                    fromLevel: currentLevel,
                    toLevel: originMeta.level,
                    action: 'RETURN_UP',
                    reason: `基礎補強完了（正答率 ${accuracy}%）後に復帰`
                })
            });

            // If there's an intermediate stage between current and origin, offer stepping through it too
            if (currentLevel + 1 < originMeta.level && domain.levels[currentLevel + 1]) {
                const nextMeta = domain.levels[currentLevel + 1];
                addResultLink({
                    label: `→ 次の ${stageUnit} ${nextMeta.level}（${nextMeta.shortName || nextMeta.name}）も確認`,
                    href: `${nextMeta.pageUrl}?from=${encodeURIComponent(validFromPage)}&reason=${encodeURIComponent(`${stageUnit} ${currentLevel} 補強後の連続確認`)}`,
                    className: 'btn-secondary link-btn'
                });
            }
        } else {
            // Standalone play on Stage 1..4
            const nextMeta = domain.levels[currentLevel + 1];
            const hasStepBackCandidate = currentLevel > 1 && rankedErrors.some((e) => e.targetLevel < currentLevel);

            if (hasStepBackCandidate) {
                const top = rankedErrors.find((e) => e.targetLevel < currentLevel);
                endDiagnosisHeader.textContent = `⚠ つまずき検知 — 前の基礎ステージへ立ち返ることもできます`;
                endDiagnosisText.textContent =
                    `「${top.label}」が ${top.count}回 発生しました。${stageUnit} ${top.targetLevel} へ立ち返って土台を固めるか、次の ${stageUnit} ${nextMeta.level} へ進めます。`;
                pushStepBackLink(top.targetLevel, `${stageUnit} ${currentLevel}での${top.label}(${top.count}回)`, true);
                if (nextMeta) {
                    addResultLink({
                        label: `→ 次の ${stageUnit} ${nextMeta.level}（${nextMeta.shortName || nextMeta.name}）へ進む`,
                        href: nextMeta.pageUrl,
                        className: 'btn-secondary link-btn'
                    });
                }
            } else {
                endDiagnosisCard.classList.add('positive-card');
                endDiagnosisHeader.textContent = '▶ 次の思考ステップへ進む';
                endDiagnosisText.textContent = nextMeta
                    ? `${stageUnit} ${currentLevel}（${levelMeta.shortName || levelMeta.name}）の結果を保存しました。次は ${stageUnit} ${nextMeta.level}（${nextMeta.shortName || nextMeta.name}）へ進みましょう！`
                    : `記録を保存しました。`;
                if (nextMeta) {
                    addResultLink({
                        label: `→ ${stageUnit} ${nextMeta.level}（${nextMeta.shortName || nextMeta.name}）ページへ進む`,
                        href: nextMeta.pageUrl,
                        className: 'btn-return-up link-btn'
                    });
                }
                if (currentLevel + 1 < integratedLv) {
                    const intMeta = domain.levels[integratedLv];
                    addResultLink({
                        label: `${stageUnit} ${integratedLv}（${intMeta.shortName || intMeta.name}）へ直接挑戦`,
                        href: intMeta.pageUrl,
                        className: 'btn-secondary link-btn'
                    });
                }
            }
        }

        endDiagnosisCard.style.display = 'block';
    }

    // =========================================================================
    // 8-Beat Rhythm Loop
    // =========================================================================
    function onBeatTick() {
        if (gameMode !== 'PLAYING') return;

        currentBeat++;
        if (currentBeat > 8) {
            if (playState === 'AWAITING_INPUT') {
                handleTimeout();
                if (lives <= 0) return;
            }
            currentBeat = 1;
            resetBeatNodes();
        }

        playMetronomeClick(currentBeat);

        gameContainer.classList.add('beat-flash');
        setTimeout(() => gameContainer.classList.remove('beat-flash'), 60);

        const node = document.getElementById(`node-${currentBeat}`);
        if (node) node.classList.add('active-beat');

        switch (currentBeat) {
            case 1: {
                currentProblem = domain.generateProblem(currentLevel);
                clearFormulaDisplay();
                playState = 'REVEALING';
                inputOpenedAt = null;

                if (helperAxisSlot && currentProblem.helperAxisHTML) {
                    helperAxisSlot.innerHTML = currentProblem.helperAxisHTML;
                }

                const b0 = currentProblem.blocks[0];
                blockTerm1.innerHTML = b0.html;
                blockTerm1.className = `formula-block ${b0.extraClass || ''} visible`.trim();

                btnChoiceLeft.classList.remove('selected-success', 'selected-failure');
                btnChoiceRight.classList.remove('selected-success', 'selected-failure');
                disableChoiceButtons();
                valChoiceLeft.textContent = '?';
                valChoiceRight.textContent = '?';

                feedback.textContent = levelMeta.beatMessages[0];
                feedback.className = 'feedback-message neutral';
                break;
            }
            case 2: {
                const b1 = currentProblem.blocks[1];
                blockOperator.innerHTML = b1.html;
                blockOperator.className = `formula-block ${b1.extraClass || 'operator-block'} visible`.trim();
                feedback.textContent = levelMeta.beatMessages[1];
                break;
            }
            case 3: {
                const b2 = currentProblem.blocks[2];
                blockTerm2.innerHTML = b2.html;
                blockTerm2.className = `formula-block ${b2.extraClass || ''} visible`.trim();
                feedback.textContent = levelMeta.beatMessages[2];
                break;
            }
            case 4: {
                const b3 = currentProblem.blocks[3];
                blockEquals.innerHTML = b3.html;
                blockEquals.className = `formula-block ${b3.extraClass || 'equals-block'} visible`.trim();
                feedback.textContent = levelMeta.beatMessages[3];
                break;
            }
            case 5: {
                playState = 'AWAITING_INPUT';
                inputOpenedAt = performance.now();

                valChoiceLeft.innerHTML = currentProblem.choices[0].html;
                valChoiceRight.innerHTML = currentProblem.choices[1].html;

                btnChoiceLeft.disabled = false;
                btnChoiceRight.disabled = false;

                feedback.textContent = 'DECISION WINDOW OPEN (Beat 5–8): 瞬時に選択！';
                feedback.className = 'feedback-message selected-state';
                break;
            }
            default:
                break;
        }
    }

    // =========================================================================
    // Answer & Timeout Evaluation
    // =========================================================================
    function makeChoice(side) {
        if (gameMode !== 'PLAYING' || playState !== 'AWAITING_INPUT' || !currentProblem) return;

        playState = 'EVALUATED';
        totalAnswered++;
        disableChoiceButtons();

        const rtMs = inputOpenedAt !== null ? Math.max(1, Math.round(performance.now() - inputOpenedAt)) : null;
        const delayThresholdMs = Math.round(beatMs * 2);
        const isDelayed = currentBeat >= 7 || (rtMs !== null && rtMs >= delayThresholdMs);

        if (rtMs !== null) {
            sessionStats.rts.push(rtMs);
            rtDisplay.textContent = `${rtMs} ms`;
            rtDisplay.className = `status-value ${isDelayed ? 'rt-delayed' : 'rt-fast'}`;
        }
        if (isDelayed) sessionStats.delayedCount++;

        const chosen = currentProblem.choices[side === 'left' ? 0 : 1];
        const isCorrect = chosen.isCorrect;
        const activeNode = document.getElementById(`node-${currentBeat}`);

        Logger.recordTrial({
            sessionId: currentSessionId,
            domainId: currentDomainId,
            domainName: domain.name,
            level: currentLevel,
            levelName: levelMeta.shortName || levelMeta.name,
            stepTag: currentProblem.stepTag,
            bpm,
            windowMs: Math.round(beatMs * 4),
            delayThresholdMs,
            isRemediationDrill,
            returnTargetLevel,
            problemText: currentProblem.problemText,
            distractorType: currentProblem.distractorType,
            userAnswer: chosen.labelText,
            correctAnswer: currentProblem.correctAnswerText,
            outcome: isCorrect ? 'CORRECT' : 'WRONG',
            errorType: isCorrect ? null : chosen.errorType,
            remediationTargetLevel: isCorrect ? null : chosen.remediationLevel,
            reactionTimeMs: rtMs,
            answeredBeat: currentBeat,
            isDelayed
        });
        updateLogBadge();

        if (isCorrect) {
            correctCount++;
            combo++;
            comboDisplay.textContent = combo;

            const speedBonus = !isDelayed ? 30 : 0;
            const points = 100 + Math.min(combo * 10, 100) + speedBonus;
            score += points;
            scoreDisplay.textContent = String(score).padStart(4, '0');

            playSuccessSound();

            (side === 'left' ? btnChoiceLeft : btnChoiceRight).classList.add('selected-success');
            if (activeNode) activeNode.classList.add(isDelayed ? 'status-delayed' : 'status-success');

            blockResult.innerHTML = currentProblem.resultHTML;
            blockResult.className = 'formula-block result-block visible evaluated';

            gameContainer.classList.add('success-flash');
            setTimeout(() => gameContainer.classList.remove('success-flash'), 240);

            if (isDelayed) {
                feedback.textContent = `CORRECT (反応遅延 ${rtMs}ms / Beat ${currentBeat}) +${points} pts`;
                feedback.className = 'feedback-message delayed';
            } else {
                feedback.textContent = `FAST REFLEX! (${rtMs}ms / Beat ${currentBeat}) +${points} pts`;
                feedback.className = 'feedback-message success';
            }
        } else {
            combo = 0;
            comboDisplay.textContent = '0';
            lives--;
            lifeDisplay.textContent = lives > 0 ? '❤️'.repeat(lives) : 'DEAD';

            if (chosen.errorType) {
                sessionStats.errorCounts[chosen.errorType] = (sessionStats.errorCounts[chosen.errorType] || 0) + 1;
            }

            playFailureSound();

            (side === 'left' ? btnChoiceLeft : btnChoiceRight).classList.add('selected-failure');
            (currentProblem.choices[0].isCorrect ? btnChoiceLeft : btnChoiceRight).classList.add('selected-success');
            if (activeNode) activeNode.classList.add('status-failure');

            blockResult.innerHTML = currentProblem.resultHTML;
            blockResult.className = 'formula-block result-block visible incorrect';

            gameContainer.classList.add('error-flash');
            setTimeout(() => gameContainer.classList.remove('error-flash'), 250);

            feedback.textContent = `MISS: ${currentProblem.explanation}`;
            feedback.className = 'feedback-message error';

            if (lives <= 0) {
                stopRhythmLoop();
                setTimeout(endGame, 650);
            }
        }
    }

    function handleTimeout() {
        if (!currentProblem) return;
        playState = 'EVALUATED';
        totalAnswered++;
        combo = 0;
        comboDisplay.textContent = '0';
        lives--;
        lifeDisplay.textContent = lives > 0 ? '❤️'.repeat(lives) : 'DEAD';

        sessionStats.timeouts++;
        sessionStats.delayedCount++;

        rtDisplay.textContent = 'TIMEOUT';
        rtDisplay.className = 'status-value rt-timeout';

        disableChoiceButtons();
        playFailureSound();

        Logger.recordTrial({
            sessionId: currentSessionId,
            domainId: currentDomainId,
            domainName: domain.name,
            level: currentLevel,
            levelName: levelMeta.shortName || levelMeta.name,
            stepTag: currentProblem.stepTag,
            bpm,
            windowMs: Math.round(beatMs * 4),
            delayThresholdMs: Math.round(beatMs * 2),
            isRemediationDrill,
            returnTargetLevel,
            problemText: currentProblem.problemText,
            distractorType: currentProblem.distractorType,
            userAnswer: 'TIMEOUT',
            correctAnswer: currentProblem.correctAnswerText,
            outcome: 'TIMEOUT',
            errorType: 'TIMEOUT',
            remediationTargetLevel: currentLevel > 1 ? currentLevel - 1 : 1,
            reactionTimeMs: null,
            answeredBeat: null,
            isDelayed: true
        });
        updateLogBadge();

        const node8 = document.getElementById('node-8');
        if (node8) node8.classList.add('status-failure');

        blockResult.innerHTML = currentProblem.resultHTML;
        blockResult.className = 'formula-block result-block visible incorrect';

        gameContainer.classList.add('error-flash');
        setTimeout(() => gameContainer.classList.remove('error-flash'), 250);

        feedback.textContent = `TIME OVER: ${currentProblem.explanation}`;
        feedback.className = 'feedback-message error';

        if (lives <= 0) {
            stopRhythmLoop();
            setTimeout(endGame, 650);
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
    // Event Listeners
    // =========================================================================
    btnChoiceLeft.addEventListener('click', () => makeChoice('left'));
    btnChoiceRight.addEventListener('click', () => makeChoice('right'));

    btnStartGame.addEventListener('click', startGame);
    btnRestartGame.addEventListener('click', startGame);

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
            if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
                e.preventDefault();
                makeChoice('left');
            } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
                e.preventDefault();
                makeChoice('right');
            }
        }
    });

    initPageUI();
})();
