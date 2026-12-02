/**
 * Dedicated Bottleneck Analytics & Research Paper Export Controller (analytics.html)
 * Dynamically renders 5 stages for Math, 3 levels for Network, or combined stats.
 */

(function () {
    'use strict';

    const Domains = window.RhythmDomains;
    const Logger = window.BottleneckLogger;

    const params = new URLSearchParams(window.location.search);
    const initialDomain = params.get('domain');
    let analyticsFilter = ['math', 'network', 'all'].includes(initialDomain) ? initialDomain : 'all';

    const filterContainer = document.getElementById('analytics-domain-filter');
    const btnExportCsv = document.getElementById('btn-export-csv');
    const btnExportJson = document.getElementById('btn-export-json');
    const btnCopyMarkdown = document.getElementById('btn-copy-markdown');
    const btnClearLogs = document.getElementById('btn-clear-logs');
    const copyToast = document.getElementById('copy-toast');

    const kpiGrid = document.getElementById('analytics-kpi-grid');
    const attributionGrid = document.getElementById('analytics-attribution');
    const chartAccuracyBars = document.getElementById('chart-accuracy-bars');
    const chartRtBars = document.getElementById('chart-rt-bars');
    const chartBeatDist = document.getElementById('chart-beat-dist');
    const summaryTableBody = document.getElementById('summary-table-body');
    const markdownPreview = document.getElementById('markdown-preview');
    const remediationLogBody = document.getElementById('remediation-log-body');
    const trialLogBody = document.getElementById('trial-log-body');

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function syncFilterPills() {
        filterContainer.querySelectorAll('.filter-pill').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.filter === analyticsFilter);
        });
    }

    function render() {
        const sum = Logger.summarize(analyticsFilter);
        const domainObj = analyticsFilter !== 'all' ? Domains.get(analyticsFilter) : null;
        const trials = Logger.getTrials(analyticsFilter);
        const remediations = Logger.getRemediations(analyticsFilter);

        const fmtPct = (v) => (v === null ? '-' : `${v.toFixed(1)}%`);
        const fmtMs = (v) => (v === null ? '-' : `${v} ms`);

        // 1. KPI Grid
        kpiGrid.innerHTML = `
            <div class="kpi-card">
                <div class="kpi-label">総試行数 (N)</div>
                <div class="kpi-value">${sum.overall.total}</div>
                <div class="kpi-sub">正解 ${sum.overall.correct} / ミス ${sum.overall.missTotal}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">全体正答率</div>
                <div class="kpi-value">${fmtPct(sum.overall.accuracy)}</div>
                <div class="kpi-sub">誤答 ${sum.overall.wrong} / 時間切れ ${sum.overall.timeout}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">平均反応時間</div>
                <div class="kpi-value">${fmtMs(sum.overall.rt.mean)}</div>
                <div class="kpi-sub">SD: ${fmtMs(sum.overall.rt.sd)} / 中央値: ${fmtMs(sum.overall.rt.median)}</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">反応遅延率</div>
                <div class="kpi-value">${fmtPct(sum.overall.delayRate)}</div>
                <div class="kpi-sub">Beat 7–8 または時間切れ (${sum.overall.delayed}回)</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">立ち返り遷移</div>
                <div class="kpi-value">${sum.remediationCount}</div>
                <div class="kpi-sub">リザルト等からのページ遷移回数</div>
            </div>
        `;

        // 2. Dynamic Bottleneck Attribution Cards
        let targetDomainId = domainObj ? domainObj.id : 'math';
        if (!domainObj) {
            const mMiss = Logger.summarize('math').overall.missTotal;
            const nMiss = Logger.summarize('network').overall.missTotal;
            if (nMiss > mMiss) targetDomainId = 'network';
        }
        const jumpDomain = Domains.get(targetDomainId);

        let verdictLinkHTML = '';
        if (sum.recommendedLevel && jumpDomain.levels[sum.recommendedLevel]) {
            const recMeta = jumpDomain.levels[sum.recommendedLevel];
            const originPage = jumpDomain.levels[jumpDomain.integratedLevel].pageUrl;
            const targetUrl = `${recMeta.pageUrl}?from=${encodeURIComponent(originPage)}&reason=${encodeURIComponent('分析ページ自動診断による立ち返り')}`;
            verdictLinkHTML = `
                <a class="btn-remediate link-btn" id="btn-analytics-jump-rec" href="${escapeHtml(targetUrl)}" style="margin-top:8px; width:100%;">
                    ↩ ${escapeHtml(jumpDomain.shortName)} ${escapeHtml(jumpDomain.stageUnitLabel)} ${recMeta.level}（${escapeHtml(recMeta.shortName || recMeta.name)}）へ飛ぶ
                </a>
            `;
        }

        const errorCardsHTML = sum.errorBreakdown.map((eb) => `
            <div class="attr-card">
                <div class="attr-title">${escapeHtml(eb.label)}</div>
                <div class="attr-num ${escapeHtml(eb.colorClass || 'pink')}">${eb.allCount}</div>
                <div class="attr-detail">統合ステージ内: ${eb.integratedCount}回<br>対応: ${escapeHtml(eb.targetLabel)}</div>
            </div>
        `).join('');

        attributionGrid.innerHTML = `
            ${errorCardsHTML}
            <div class="attr-card">
                <div class="attr-title">時間切れ（反応遅延超過）</div>
                <div class="attr-num yellow">${sum.timeoutsAll}</div>
                <div class="attr-detail">統合ステージ内: ${sum.integratedTimeouts}回</div>
            </div>
            <div class="attr-card highlight-verdict">
                <div class="attr-title">自動診断・推奨立ち返り先</div>
                <div class="attr-detail" style="margin-top:0;">${escapeHtml(sum.recommendationReason)}</div>
                ${verdictLinkHTML}
            </div>
        `;

        const jumpLink = document.getElementById('btn-analytics-jump-rec');
        if (jumpLink && sum.recommendedLevel) {
            jumpLink.addEventListener('click', () => {
                Logger.recordRemediationEvent({
                    sessionId: 'analytics_page',
                    domainId: targetDomainId,
                    fromLevel: jumpDomain.integratedLevel,
                    toLevel: sum.recommendedLevel,
                    action: 'STEP_BACK',
                    reason: '分析画面の自動診断より基礎ページへ遷移'
                });
            });
        }

        // 3. Step Comparison Charts (dynamic stageOrder!)
        const delayThresholdMs = 1200;
        const maxWindowMs = 2400;
        const thresholdPct = 50;
        const levelName = (lv) => {
            if (domainObj && domainObj.levels[lv]) {
                return `${domainObj.stageUnitLabel} ${lv}: ${domainObj.levels[lv].shortName || domainObj.levels[lv].name}`;
            }
            return `Stage / Level ${lv}`;
        };

        chartAccuracyBars.innerHTML = sum.stageOrder.map((lv) => {
            const m = sum.byLevel[lv];
            const acc = m.accuracy !== null ? m.accuracy : 0;
            return `
                <div class="bar-row">
                    <div class="bar-meta">
                        <span>${escapeHtml(levelName(lv))} (N=${m.total})</span>
                        <span>正答 ${fmtPct(m.accuracy)} / 遅延 ${fmtPct(m.delayRate)}</span>
                    </div>
                    <div class="bar-track">
                        <div class="bar-fill acc" style="width:${acc}%;"></div>
                    </div>
                </div>
            `;
        }).join('');

        chartRtBars.innerHTML = sum.stageOrder.map((lv) => {
            const m = sum.byLevel[lv];
            const mean = m.rt.mean !== null ? m.rt.mean : 0;
            const widthPct = m.rt.mean !== null ? Math.min(100, Math.round((mean / maxWindowMs) * 100)) : 0;
            const delayedClass = m.rt.mean !== null && m.rt.mean >= delayThresholdMs ? 'delayed' : '';
            return `
                <div class="bar-row">
                    <div class="bar-meta">
                        <span>${escapeHtml(levelName(lv))}</span>
                        <span>${m.rt.mean !== null ? `${m.rt.mean} ± ${m.rt.sd} ms` : 'データなし'}</span>
                    </div>
                    <div class="bar-track">
                        <div class="bar-fill rt ${delayedClass}" style="width:${widthPct}%;"></div>
                        <div class="threshold-line" style="left:${thresholdPct}%;" title="基準遅延しきい値 (1200ms)"></div>
                    </div>
                </div>
            `;
        }).join('');

        const beatLegend = `
            <div class="beat-legend">
                <span><i class="legend-dot" style="background:#39ff14;"></i>Beat 5 (最速)</span>
                <span><i class="legend-dot" style="background:#00f3ff;"></i>Beat 6 (正常)</span>
                <span><i class="legend-dot" style="background:#ffea00;"></i>Beat 7 (遅延)</span>
                <span><i class="legend-dot" style="background:#ff9f1c;"></i>Beat 8 (遅延)</span>
                <span><i class="legend-dot" style="background:#ff007f;"></i>Timeout</span>
            </div>
        `;
        const beatRows = sum.stageOrder.map((lv) => {
            const m = sum.byLevel[lv];
            const total = m.total;
            const b = m.beatDist;
            if (total === 0) {
                return `
                    <div class="bar-row">
                        <div class="bar-meta"><span>${escapeHtml(levelName(lv))}</span><span>データなし</span></div>
                        <div class="beat-stacked-bar"></div>
                    </div>
                `;
            }
            const seg = (count, cls, label) => {
                if (!count) return '';
                const pct = (count / total) * 100;
                return `<div class="beat-seg ${cls}" style="width:${pct.toFixed(1)}%;" title="${label}: ${count}回 (${pct.toFixed(1)}%)">${pct >= 10 ? count : ''}</div>`;
            };
            return `
                <div class="bar-row">
                    <div class="bar-meta">
                        <span>${escapeHtml(levelName(lv))} (N=${total})</span>
                        <span>B5:${b[5]} / B6:${b[6]} / B7:${b[7]} / B8:${b[8]} / TO:${b.timeout}</span>
                    </div>
                    <div class="beat-stacked-bar">
                        ${seg(b[5], 'b5', 'Beat 5')}
                        ${seg(b[6], 'b6', 'Beat 6')}
                        ${seg(b[7], 'b7', 'Beat 7')}
                        ${seg(b[8], 'b8', 'Beat 8')}
                        ${seg(b.timeout, 'bto', 'Timeout')}
                    </div>
                </div>
            `;
        }).join('');
        chartBeatDist.innerHTML = beatLegend + beatRows;

        // 4. Summary Table
        summaryTableBody.innerHTML = sum.stageOrder.map((lv) => {
            const m = sum.byLevel[lv];
            return `
                <tr>
                    <td><strong>${escapeHtml(levelName(lv))}</strong></td>
                    <td>${m.total}</td>
                    <td>${fmtPct(m.accuracy)}</td>
                    <td>${m.wrong}</td>
                    <td>${m.timeout}</td>
                    <td>${m.rt.mean !== null ? `${m.rt.mean} ± ${m.rt.sd} ms` : '-'}</td>
                    <td>${fmtMs(m.rt.median)}</td>
                    <td>${fmtPct(m.delayRate)}</td>
                </tr>
            `;
        }).join('');

        // 5. Markdown Preview
        markdownPreview.textContent = Logger.toMarkdownReport(analyticsFilter);

        // 6. Remediation Transitions
        if (remediations.length === 0) {
            remediationLogBody.innerHTML = `<tr><td colspan="5" class="empty-state">立ち返り・復帰の遷移履歴はまだありません。統合ステージのリザルト画面から基礎ページへ遷移すると記録されます。</td></tr>`;
        } else {
            remediationLogBody.innerHTML = remediations.slice(-30).reverse().map((r) => {
                const dom = Domains.get(r.domainId);
                const unit = dom.stageUnitLabel || 'Level';
                const actionTag = r.action === 'STEP_BACK'
                    ? `<span class="tag-pill tag-timeout">立ち返り</span>`
                    : `<span class="tag-pill tag-ok">統合へ復帰</span>`;
                const timeStr = new Date(r.timestamp).toLocaleTimeString('ja-JP');
                return `
                    <tr>
                        <td>${escapeHtml(timeStr)}</td>
                        <td>${escapeHtml(dom.name)}</td>
                        <td>${actionTag}</td>
                        <td>${escapeHtml(unit)} ${r.fromLevel} ➔ ${escapeHtml(unit)} ${r.toLevel}</td>
                        <td>${escapeHtml(r.reason)}</td>
                    </tr>
                `;
            }).join('');
        }

        // 7. Trial Log
        if (trials.length === 0) {
            trialLogBody.innerHTML = `<tr><td colspan="9" class="empty-state">まだ試行ログがありません。ポータルから各ゲームページをプレイすると自動記録されます。</td></tr>`;
        } else {
            trialLogBody.innerHTML = trials.slice(-50).reverse().map((t) => {
                const outcomeTag = t.outcome === 'CORRECT'
                    ? (t.isDelayed ? `<span class="tag-pill tag-delayed">正解(遅延)</span>` : `<span class="tag-pill tag-ok">正解</span>`)
                    : (t.outcome === 'TIMEOUT' ? `<span class="tag-pill tag-timeout">時間切れ</span>` : `<span class="tag-pill tag-wrong">誤答</span>`);
                const errTag = t.errorType
                    ? `<span class="tag-pill tag-wrong">${escapeHtml(t.errorType)}</span>`
                    : (t.isRemediationDrill ? `<span class="tag-pill tag-step">立ち返り中</span>` : '-');
                return `
                    <tr>
                        <td>#${t.id}</td>
                        <td>${escapeHtml(t.domainName)}</td>
                        <td>S${t.level} (${escapeHtml(t.levelName)})</td>
                        <td>${escapeHtml(t.problemText)}</td>
                        <td>${escapeHtml(t.userAnswer)} / <strong>${escapeHtml(t.correctAnswer)}</strong></td>
                        <td>${outcomeTag}</td>
                        <td>${errTag}</td>
                        <td>${t.reactionTimeMs !== null ? t.reactionTimeMs : '-'}</td>
                        <td>${t.answeredBeat !== null ? `Beat ${t.answeredBeat}` : 'TO'}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    function copyMarkdown() {
        const md = Logger.toMarkdownReport(analyticsFilter);
        const showCopied = () => {
            copyToast.style.display = 'block';
            setTimeout(() => { copyToast.style.display = 'none'; }, 2600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(md).then(showCopied).catch(() => fallbackCopy(md, showCopied));
        } else {
            fallbackCopy(md, showCopied);
        }
    }

    function fallbackCopy(text, onDone) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            onDone();
        } catch (e) {
            console.warn('Copy failed:', e);
        }
        document.body.removeChild(ta);
    }

    filterContainer.addEventListener('click', (e) => {
        const pill = e.target.closest('.filter-pill');
        if (!pill) return;
        analyticsFilter = pill.dataset.filter;
        syncFilterPills();
        render();
    });

    btnExportCsv.addEventListener('click', () => Logger.exportCSV(analyticsFilter));
    btnExportJson.addEventListener('click', () => Logger.exportJSON(analyticsFilter));
    btnCopyMarkdown.addEventListener('click', copyMarkdown);
    btnClearLogs.addEventListener('click', () => {
        if (confirm('記録されているすべてのつまずきログ・遷移履歴を削除しますか？')) {
            Logger.clearAll();
            render();
        }
    });

    syncFilterPills();
    render();
})();
