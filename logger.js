/**
 * Bottleneck Telemetry Logger & Research Paper Exporter
 *
 * Domain-agnostic & stage-count-agnostic telemetry system:
 * Supports 5-stage Math (Stage 1..5), 3-stage Network (Level 1..3), or any future domain
 * registered in window.RhythmDomains.
 */

(function (global) {
    'use strict';

    const STORAGE_KEY = 'rhythm_navigator_telemetry_v2';

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                return { trials: [], remediations: [], nextId: 1 };
            }
            const parsed = JSON.parse(raw);
            return {
                trials: Array.isArray(parsed.trials) ? parsed.trials : [],
                remediations: Array.isArray(parsed.remediations) ? parsed.remediations : [],
                nextId: typeof parsed.nextId === 'number' ? parsed.nextId : (parsed.trials ? parsed.trials.length + 1 : 1)
            };
        } catch (e) {
            console.warn('Failed to load telemetry state:', e);
            return { trials: [], remediations: [], nextId: 1 };
        }
    }

    let state = loadState();

    function saveState() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) {
            console.warn('Failed to save telemetry state:', e);
        }
    }

    function createSessionId(domainId, level) {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        return `${domainId}_S${level}_${stamp}`;
    }

    function recordTrial(entry) {
        const record = {
            id: state.nextId++,
            timestamp: new Date().toISOString(),
            sessionId: entry.sessionId || 'unknown',
            domainId: entry.domainId,
            domainName: entry.domainName,
            level: Number(entry.level),
            levelName: entry.levelName,
            stepTag: entry.stepTag,
            bpm: entry.bpm,
            windowMs: entry.windowMs,
            delayThresholdMs: entry.delayThresholdMs,
            isRemediationDrill: Boolean(entry.isRemediationDrill),
            returnTargetLevel: entry.returnTargetLevel || null,
            problemText: entry.problemText,
            distractorType: entry.distractorType || 'STANDARD',
            userAnswer: entry.userAnswer,
            correctAnswer: entry.correctAnswer,
            outcome: entry.outcome, // 'CORRECT' | 'WRONG' | 'TIMEOUT'
            errorType: entry.errorType || null,
            remediationTargetLevel: entry.remediationTargetLevel || null,
            reactionTimeMs: typeof entry.reactionTimeMs === 'number' ? Math.round(entry.reactionTimeMs) : null,
            answeredBeat: entry.answeredBeat || null,
            isDelayed: Boolean(entry.isDelayed)
        };
        state.trials.push(record);
        saveState();
        return record;
    }

    function recordRemediationEvent(evt) {
        const record = {
            timestamp: new Date().toISOString(),
            sessionId: evt.sessionId || 'unknown',
            domainId: evt.domainId,
            fromLevel: Number(evt.fromLevel),
            toLevel: Number(evt.toLevel),
            action: evt.action, // 'STEP_BACK' | 'RETURN_UP'
            reason: evt.reason || ''
        };
        state.remediations.push(record);
        saveState();
        return record;
    }

    function getTrials(filterDomainId = 'all', sessionId = null) {
        return state.trials.filter((t) => {
            if (filterDomainId && filterDomainId !== 'all' && t.domainId !== filterDomainId) return false;
            if (sessionId && t.sessionId !== sessionId) return false;
            return true;
        });
    }

    function getRemediations(filterDomainId = 'all') {
        return state.remediations.filter((r) => {
            if (filterDomainId && filterDomainId !== 'all' && r.domainId !== filterDomainId) return false;
            return true;
        });
    }

    function computeNumericStats(values) {
        if (!values || values.length === 0) {
            return { mean: null, sd: null, median: null, min: null, max: null };
        }
        const sorted = values.slice().sort((a, b) => a - b);
        const n = sorted.length;
        const mean = sorted.reduce((acc, v) => acc + v, 0) / n;
        const variance = n > 1
            ? sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1)
            : 0;
        const sd = Math.sqrt(variance);
        const mid = Math.floor(n / 2);
        const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
        return {
            mean: Math.round(mean),
            sd: Math.round(sd),
            median: Math.round(median),
            min: Math.round(sorted[0]),
            max: Math.round(sorted[n - 1])
        };
    }

    function computeGroupMetrics(trials) {
        const total = trials.length;
        const correct = trials.filter((t) => t.outcome === 'CORRECT').length;
        const wrong = trials.filter((t) => t.outcome === 'WRONG').length;
        const timeout = trials.filter((t) => t.outcome === 'TIMEOUT').length;
        const delayed = trials.filter((t) => t.isDelayed).length;
        const rts = trials
            .filter((t) => typeof t.reactionTimeMs === 'number')
            .map((t) => t.reactionTimeMs);
        const rtStats = computeNumericStats(rts);

        const beatDist = { 5: 0, 6: 0, 7: 0, 8: 0, timeout: 0 };
        trials.forEach((t) => {
            if (t.outcome === 'TIMEOUT' || !t.answeredBeat) {
                beatDist.timeout++;
            } else if (t.answeredBeat <= 5) {
                beatDist[5]++;
            } else if (beatDist[t.answeredBeat] !== undefined) {
                beatDist[t.answeredBeat]++;
            }
        });

        return {
            total,
            correct,
            wrong,
            timeout,
            missTotal: wrong + timeout,
            accuracy: total > 0 ? Math.round((correct / total) * 1000) / 10 : null,
            errorRate: total > 0 ? Math.round(((wrong + timeout) / total) * 1000) / 10 : null,
            delayed,
            delayRate: total > 0 ? Math.round((delayed / total) * 1000) / 10 : null,
            rt: rtStats,
            beatDist
        };
    }

    function getStageOrderForFilter(filterDomainId) {
        if (filterDomainId !== 'all' && global.RhythmDomains) {
            const dom = global.RhythmDomains.get(filterDomainId);
            if (dom && Array.isArray(dom.stageOrder)) return dom.stageOrder.slice();
        }
        if (global.RhythmDomains && Array.isArray(global.RhythmDomains.list)) {
            const maxStage = global.RhythmDomains.list.reduce(
                (max, d) => Math.max(max, d.integratedLevel || 3),
                3
            );
            return Array.from({ length: maxStage }, (_, i) => i + 1);
        }
        return [1, 2, 3, 4, 5, 6];
    }

    function summarize(filterDomainId = 'all', sessionId = null) {
        const trials = getTrials(filterDomainId, sessionId);
        const overall = computeGroupMetrics(trials);
        const stageOrder = getStageOrderForFilter(filterDomainId);
        const byLevel = {};
        stageOrder.forEach((lv) => {
            byLevel[lv] = computeGroupMetrics(trials.filter((t) => t.level === lv));
        });

        const domainObj = filterDomainId !== 'all' && global.RhythmDomains
            ? global.RhythmDomains.get(filterDomainId)
            : null;
        const integratedLv = domainObj ? domainObj.integratedLevel : null;

        // Build dynamic error breakdown
        const errorBreakdown = [];
        if (domainObj && domainObj.errorCategories) {
            Object.values(domainObj.errorCategories).forEach((cat) => {
                const allCount = trials.filter((t) => t.errorType === cat.key).length;
                const integratedCount = integratedLv
                    ? trials.filter((t) => t.level === integratedLv && t.errorType === cat.key).length
                    : 0;
                const targetMeta = domainObj.levels[cat.targetLevel];
                errorBreakdown.push({
                    key: cat.key,
                    label: cat.label,
                    allCount,
                    integratedCount,
                    targetLevel: cat.targetLevel,
                    secondaryLevel: cat.secondaryLevel || null,
                    targetLabel: targetMeta ? `${domainObj.stageUnitLabel} ${targetMeta.level}: ${targetMeta.shortName || targetMeta.name}` : `Step ${cat.targetLevel}`,
                    colorClass: cat.colorClass || 'pink'
                });
            });
        } else {
            // Cross-domain combined view: group all observed non-timeout errorTypes
            const counts = {};
            trials.forEach((t) => {
                if (t.errorType && t.errorType !== 'TIMEOUT') {
                    counts[t.errorType] = (counts[t.errorType] || 0) + 1;
                }
            });
            Object.keys(counts).forEach((key) => {
                errorBreakdown.push({
                    key,
                    label: key,
                    allCount: counts[key],
                    integratedCount: trials.filter((t) => t.errorType === key && t.level >= 3).length,
                    targetLevel: null,
                    targetLabel: '-',
                    colorClass: 'pink'
                });
            });
        }

        const timeoutsAll = trials.filter((t) => t.outcome === 'TIMEOUT').length;
        const integratedTimeouts = integratedLv
            ? trials.filter((t) => t.level === integratedLv && t.outcome === 'TIMEOUT').length
            : 0;

        // Determine recommended foundational stage
        let recommendedLevel = null;
        let recommendationReason = 'まだ十分なミス・遅延データがありません。プレイを続けて分析データを蓄積してください。';

        const totalMistakesOrDelays = overall.missTotal + overall.delayed;
        if (totalMistakesOrDelays > 0) {
            const ranked = errorBreakdown
                .filter((e) => e.allCount > 0 && e.targetLevel)
                .sort((a, b) => (b.integratedCount - a.integratedCount) || (b.allCount - a.allCount));

            if (ranked.length > 0) {
                const top = ranked[0];
                recommendedLevel = top.targetLevel;
                recommendationReason =
                    `「${top.label}」が最多（計${top.allCount}回${integratedLv ? ` / 統合内${top.integratedCount}回` : ''}）です。${top.targetLabel} へ立ち返って反射を固めましょう。`;
            } else if (timeoutsAll > 0 || overall.delayed > 0) {
                // Pick the foundational stage with worst latency/error, or stage 1
                const foundational = stageOrder.filter((lv) => !integratedLv || lv < integratedLv);
                const tested = foundational.filter((lv) => byLevel[lv] && byLevel[lv].total > 0);
                if (tested.length > 0) {
                    tested.sort((a, b) => {
                        const sa = (byLevel[a].errorRate || 0) * 10 + (byLevel[a].rt.mean || 0) / 100;
                        const sb = (byLevel[b].errorRate || 0) * 10 + (byLevel[b].rt.mean || 0) / 100;
                        return sb - sa;
                    });
                    recommendedLevel = tested[0];
                    recommendationReason = `反応遅延（${overall.delayed}回）・時間切れ（${timeoutsAll}回）が発生しています。負荷が高めのステップ（${domainObj ? `${domainObj.stageUnitLabel} ${recommendedLevel}` : `Step ${recommendedLevel}`}）を反復しましょう。`;
                } else {
                    recommendedLevel = domainObj ? (domainObj.integratedLevel - 1) : 1;
                    recommendationReason = `反応遅延（${overall.delayed}回）・時間切れ（${timeoutsAll}回）が発生しています。直前の基礎ステップへ立ち返って判断速度を上げましょう。`;
                }
            }
        }

        return {
            filterDomainId,
            sessionId,
            stageOrder,
            integratedLevel: integratedLv,
            overall,
            byLevel,
            errorBreakdown,
            timeoutsAll,
            integratedTimeouts,
            recommendedLevel,
            recommendationReason,
            remediationCount: getRemediations(filterDomainId).length
        };
    }

    function escapeCsv(val) {
        if (val === null || val === undefined) return '';
        const str = String(val);
        if (/[",\r\n]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    function toCSV(filterDomainId = 'all') {
        const trials = getTrials(filterDomainId);
        const headers = [
            'trial_id',
            'timestamp',
            'session_id',
            'domain_id',
            'domain_name',
            'stage_level',
            'stage_name',
            'step_tag',
            'bpm',
            'is_remediation_drill',
            'return_target_level',
            'problem',
            'distractor_type',
            'user_answer',
            'correct_answer',
            'outcome',
            'error_type',
            'remediation_target_level',
            'reaction_time_ms',
            'answered_beat',
            'delay_threshold_ms',
            'is_delayed'
        ];

        const lines = [headers.join(',')];
        trials.forEach((t) => {
            lines.push([
                t.id,
                t.timestamp,
                t.sessionId,
                t.domainId,
                t.domainName,
                t.level,
                t.levelName,
                t.stepTag,
                t.bpm,
                t.isRemediationDrill,
                t.returnTargetLevel ?? '',
                t.problemText,
                t.distractorType,
                t.userAnswer,
                t.correctAnswer,
                t.outcome,
                t.errorType ?? '',
                t.remediationTargetLevel ?? '',
                t.reactionTimeMs ?? '',
                t.answeredBeat ?? '',
                t.delayThresholdMs,
                t.isDelayed
            ].map(escapeCsv).join(','));
        });

        return '\uFEFF' + lines.join('\r\n');
    }

    function toJSON(filterDomainId = 'all') {
        const payload = {
            exportedAt: new Date().toISOString(),
            filterDomainId,
            summary: summarize(filterDomainId),
            remediationEvents: getRemediations(filterDomainId),
            trials: getTrials(filterDomainId)
        };
        return JSON.stringify(payload, null, 2);
    }

    function toMarkdownReport(filterDomainId = 'all') {
        const sum = summarize(filterDomainId);
        const domainObj = filterDomainId !== 'all' && global.RhythmDomains
            ? global.RhythmDomains.get(filterDomainId)
            : null;
        const titleLabel = domainObj ? domainObj.name : '全題材（正負の数＋ネットワーク基礎）';

        const lvlLabel = (lv) => {
            if (domainObj && domainObj.levels[lv]) {
                return `${domainObj.stageUnitLabel} ${lv}: ${domainObj.levels[lv].shortName || domainObj.levels[lv].name}`;
            }
            return `Stage/Level ${lv}`;
        };

        const fmtPct = (v) => (v === null ? '-' : `${v.toFixed(1)}%`);
        const fmtRt = (rt) => (rt.mean === null ? '-' : `${rt.mean} ± ${rt.sd} ms`);
        const fmtMed = (rt) => (rt.median === null ? '-' : `${rt.median} ms`);

        const lines = [
            `### つまずき特定ログ サマリー（${titleLabel}）`,
            `- 出力日時: ${new Date().toLocaleString('ja-JP')}`,
            `- 総試行数: ${sum.overall.total}回 / 全体正答率: ${fmtPct(sum.overall.accuracy)} / 反応遅延率: ${fmtPct(sum.overall.delayRate)} / 立ち返り遷移回数: ${sum.remediationCount}回`,
            '',
            '#### 1. ステップ別パフォーマンス比較',
            '| ステップ | 試行数 (N) | 正答率 | 誤答 | 時間切れ | 平均反応時間 (Mean ± SD) | 中央値RT | 遅延率 (Beat 7-8/TO) |',
            '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
        ];

        sum.stageOrder.forEach((lv) => {
            const m = sum.byLevel[lv];
            lines.push(
                `| ${lvlLabel(lv)} | ${m.total} | ${fmtPct(m.accuracy)} | ${m.wrong} | ${m.timeout} | ${fmtRt(m.rt)} | ${fmtMed(m.rt)} | ${fmtPct(m.delayRate)} |`
            );
        });

        lines.push(
            '',
            '#### 2. つまずき原因の内訳（エラー帰属）',
            '| 原因カテゴリ | 全体ミス数 | 統合ステージ内 | 立ち返り先ステップ |',
            '| --- | ---: | ---: | --- |'
        );

        sum.errorBreakdown.forEach((eb) => {
            lines.push(`| ${eb.label} | ${eb.allCount} | ${eb.integratedCount} | ${eb.targetLabel} |`);
        });
        lines.push(`| 時間切れ（反応遅延超過） | ${sum.timeoutsAll} | ${sum.integratedTimeouts} | リズム定着・直前基礎ステップ |`);

        lines.push(
            '',
            '#### 3. 解答拍（Beat 5〜8）分布',
            '| ステップ | Beat 5 (最速) | Beat 6 | Beat 7 (遅延) | Beat 8 (遅延) | Timeout |',
            '| --- | ---: | ---: | ---: | ---: | ---: |'
        );

        sum.stageOrder.forEach((lv) => {
            const b = sum.byLevel[lv].beatDist;
            lines.push(`| ${lvlLabel(lv)} | ${b[5]} | ${b[6]} | ${b[7]} | ${b[8]} | ${b.timeout} |`);
        });

        lines.push('', `> 診断所見: ${sum.recommendationReason}`);
        return lines.join('\n');
    }

    function downloadTextFile(filename, content, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function getFileStamp() {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    }

    function exportCSV(filterDomainId = 'all') {
        const csv = toCSV(filterDomainId);
        downloadTextFile(`rhythm_log_${filterDomainId}_${getFileStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
    }

    function exportJSON(filterDomainId = 'all') {
        const json = toJSON(filterDomainId);
        downloadTextFile(`rhythm_log_${filterDomainId}_${getFileStamp()}.json`, json, 'application/json;charset=utf-8;');
    }

    function clearAll() {
        state = { trials: [], remediations: [], nextId: 1 };
        saveState();
    }

    global.BottleneckLogger = {
        createSessionId,
        recordTrial,
        recordRemediationEvent,
        getTrials,
        getRemediations,
        summarize,
        toCSV,
        toJSON,
        toMarkdownReport,
        exportCSV,
        exportJSON,
        clearAll
    };
})(window);
