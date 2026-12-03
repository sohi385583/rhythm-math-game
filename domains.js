/**
 * Generic Rhythm Step-Decomposition Domain Registry
 *
 *   - Domain 1 ("math"): Symmetric 8-Stage Signed Numbers Progression
 *       Stage 1: マイナスの感覚（数直線移動: -5..+4）
 *       Stage 2: 数直線でたし算（前半8拍=第1項 → 後半8拍=第2項）
 *       Stage 3: たし算のしくみ（暗算2択: 答えの符号）
 *       Stage 4: たし算の計算（暗算2択: 符号一致・数値の和/差）
 *       Stage 5: ひき算の向き変化（符号変換: -(+) / -(-)）
 *       Stage 6: 数直線でひき算（前半8拍=第1項 → 後半8拍=第2項）
 *       Stage 7: ひき算の計算（暗算2択: 純粋減法）
 *       Stage 8: 総合チャレンジ（暗算2択: 加減混合）
 *   - Domain 2 ("network"): 3-Stage Network Fundamentals Progression
 */

(function (global) {
    'use strict';

    function shuffle(array) {
        const copy = array.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    function pickRandom(array) {
        return array[Math.floor(Math.random() * array.length)];
    }

    // =========================================================================
    // Domain 1: 正負の数 (Symmetric 8-Stage Progression)
    // =========================================================================
    function formatSignedNumberHTML(val) {
        if (val === 0) {
            return `<span class="signed-num"><span class="digit neutral-digit">0</span></span>`;
        }
        const sign = val > 0 ? '＋' : '－';
        const signClass = val > 0 ? 'positive' : 'negative';
        const magnitude = Math.abs(val);
        return `<span class="signed-num"><span class="sign ${signClass}">${sign}</span><span class="digit ${signClass}">${magnitude}</span></span>`;
    }

    function formatParenNumberHTML(val) {
        if (val === 0) {
            return `<span class="digit neutral-digit">0</span>`;
        }
        return `(${formatSignedNumberHTML(val)})`;
    }

    function formatSignedText(val) {
        if (val === 0) return '0';
        return val > 0 ? `+${val}` : `${val}`;
    }

    let lastMathSig = '';

    // Helper: generate pure addition equation (left + right, result !== 0)
    function generatePureAddition(requireDistinctAbs = false) {
        let left, right, result, sig;
        for (let tries = 0; tries < 60; tries++) {
            left = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            right = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            if (left > 0 && right > 0 && Math.random() < 0.65) {
                right = -right;
            }
            if (requireDistinctAbs && Math.abs(left) === Math.abs(right)) {
                continue;
            }
            result = left + right;
            sig = `ADD:${left}+${right}`;
            if (result !== 0 && Math.abs(result) <= 9 && sig !== lastMathSig) break;
        }
        lastMathSig = sig;
        const sameSign = (left > 0 && right > 0) || (left < 0 && right < 0);
        return { left, right, result, sameSign };
    }

    // Stage 4: たし算のしくみ（答えの符号だけを選ぶ暗算2択）
    function generateMathStage4Sign() {
        const eq = generatePureAddition(false);
        const isPos = eq.result > 0;

        const negChoice = {
            labelText: '－（マイナス）',
            html: `<span class="sign negative">－</span><span class="choice-sub">マイナス</span>`,
            isCorrect: !isPos,
            errorType: !isPos ? null : 'SIGN_WIN_ERROR',
            remediationLevel: !isPos ? null : 3,
            diagnosisReason: !isPos ? null : `(${formatSignedText(eq.left)})＋(${formatSignedText(eq.right)})＝${formatSignedText(eq.result)} → 答えの符号は「＋」です`
        };
        const posChoice = {
            labelText: '＋（プラス）',
            html: `<span class="sign positive">＋</span><span class="choice-sub">プラス</span>`,
            isCorrect: isPos,
            errorType: isPos ? null : 'SIGN_WIN_ERROR',
            remediationLevel: isPos ? null : 3,
            diagnosisReason: isPos ? null : `(${formatSignedText(eq.left)})＋(${formatSignedText(eq.right)})＝${formatSignedText(eq.result)} → 答えの符号は「－」です`
        };

        return {
            domainId: 'math',
            level: 4,
            stepTag: 'S4_ADD_SIGN',
            problemText: `(${formatSignedText(eq.left)}) + (${formatSignedText(eq.right)}) [符号]`,
            blocks: [
                { html: formatParenNumberHTML(eq.left), extraClass: '' },
                { html: '＋', extraClass: 'operator-block' },
                { html: formatParenNumberHTML(eq.right), extraClass: '' },
                { html: '＝', extraClass: 'equals-block' }
            ],
            resultHTML: isPos ? `<span class="sign positive">＋</span>` : `<span class="sign negative">－</span>`,
            correctAnswerText: isPos ? '＋（プラス）' : '－（マイナス）',
            distractorType: 'SIGN_WIN_ERROR',
            choices: [negChoice, posChoice],
            explanation: `(${formatSignedText(eq.left)})＋(${formatSignedText(eq.right)})＝${formatSignedText(eq.result)} → ${eq.sameSign ? '同符号そのまま' : '絶対値が大きい方の符号'}で「${isPos ? '＋' : '－'}」`
        };
    }

    // Stage 5: たし算の計算（二択とも符号一致・数字のみ和/差の暗算2択）
    function generateMathStage5Magnitude() {
        const eq = generatePureAddition(true);
        const absL = Math.abs(eq.left);
        const absR = Math.abs(eq.right);
        const resultSign = eq.result > 0 ? 1 : -1;
        const wrongMag = eq.sameSign ? Math.abs(absL - absR) : (absL + absR);
        const wrongVal = resultSign * wrongMag;

        const diagnosisReason = eq.sameSign
            ? `同符号なので絶対値を足す（${absL}+${absR}=${absL + absR}）ところを引いてしまいました → Stage 3（数直線でたし算）で確認`
            : `異符号なので絶対値を引く（|${absL}-${absR}|=${Math.abs(absL - absR)}）ところを足してしまいました → Stage 3（数直線でたし算）で確認`;

        const choices = shuffle([
            {
                labelText: formatSignedText(eq.result),
                html: formatSignedNumberHTML(eq.result),
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: formatSignedText(wrongVal),
                html: formatSignedNumberHTML(wrongVal),
                isCorrect: false,
                errorType: 'ADD_RULE_ERROR',
                remediationLevel: 3,
                diagnosisReason
            }
        ]);

        return {
            domainId: 'math',
            level: 5,
            stepTag: 'S5_ADD_MAGNITUDE',
            problemText: `(${formatSignedText(eq.left)}) + (${formatSignedText(eq.right)}) [数値]`,
            blocks: [
                { html: formatParenNumberHTML(eq.left), extraClass: '' },
                { html: '＋', extraClass: 'operator-block' },
                { html: formatParenNumberHTML(eq.right), extraClass: '' },
                { html: '＝', extraClass: 'equals-block' }
            ],
            resultHTML: formatSignedNumberHTML(eq.result),
            correctAnswerText: formatSignedText(eq.result),
            distractorType: 'ADD_RULE_ERROR',
            choices,
            explanation: `(${formatSignedText(eq.left)})＋(${formatSignedText(eq.right)}) ＝ ${formatSignedText(eq.result)}（${eq.sameSign ? `同符号→足す ${absL}+${absR}` : `異符号→引く |${absL}-${absR}|`}）`
        };
    }

    // Stage 6: ひき算の向き変化（符号変換）
    function generateMathStage6Convert() {
        let op, num, sig;
        for (let tries = 0; tries < 30; tries++) {
            op = Math.random() < 0.7 ? '-' : '+';
            const sign = Math.random() < 0.5 ? -1 : 1;
            const mag = Math.floor(Math.random() * 8) + 1;
            num = sign * mag;
            sig = `CONV:${op}(${num})`;
            if (sig !== lastMathSig) break;
        }
        lastMathSig = sig;

        const effectiveVal = op === '+' ? num : -num;
        const isPos = effectiveVal > 0;
        const opSign = op === '+' ? '＋' : '－';
        const mag = Math.abs(num);

        const leftNeg = {
            labelText: `-${mag}`,
            html: `${formatSignedNumberHTML(-mag)}<span class="choice-sub">左へ ${mag} 進む</span>`,
            isCorrect: !isPos,
            errorType: !isPos ? null : 'SIGN_CONVERT_ERROR',
            remediationLevel: !isPos ? null : 6,
            diagnosisReason: !isPos ? null : `${opSign}(${formatSignedText(num)}) は「${formatSignedText(effectiveVal)}（右へ進む）」に変換されます`
        };
        const rightPos = {
            labelText: `+${mag}`,
            html: `${formatSignedNumberHTML(mag)}<span class="choice-sub">右へ ${mag} 進む</span>`,
            isCorrect: isPos,
            errorType: isPos ? null : 'SIGN_CONVERT_ERROR',
            remediationLevel: isPos ? null : 6,
            diagnosisReason: isPos ? null : `${opSign}(${formatSignedText(num)}) は「${formatSignedText(effectiveVal)}（左へ進む）」に変換されます`
        };

        const ruleNote = op === '-' && num < 0
            ? 'マイナスを引く ＝ 逆の逆で「＋（右）」'
            : (op === '-' && num > 0
                ? 'プラスを引く ＝ 「－（左）」'
                : (num < 0 ? 'マイナスを足す ＝ そのまま「－（左）」' : 'プラスを足す ＝ そのまま「＋（右）」'));

        return {
            domainId: 'math',
            level: 6,
            stepTag: 'S6_SIGN_CONVERT',
            problemText: `${op}(${formatSignedText(num)}) [向き変化]`,
            blocks: [
                { html: `<span class="q-tag convert-tag">向き変化</span>`, extraClass: 'tag-block' },
                { html: opSign, extraClass: 'operator-block' },
                { html: formatParenNumberHTML(num), extraClass: '' },
                { html: '➔', extraClass: 'equals-block' }
            ],
            resultHTML: formatSignedNumberHTML(effectiveVal),
            correctAnswerText: formatSignedText(effectiveVal),
            distractorType: 'SIGN_CONVERT_ERROR',
            choices: [leftNeg, rightPos],
            explanation: `${opSign}(${formatSignedText(num)}) ➔ ${formatSignedText(effectiveVal)}（${ruleNote}）`
        };
    }

    // Helper: generate pure subtraction equation (left - right, result !== 0)
    function generatePureSubtraction(requireDistinctAbs = false) {
        let left, right, effectiveRight, result, sig;
        for (let tries = 0; tries < 60; tries++) {
            left = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            right = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            if (requireDistinctAbs && Math.abs(left) === Math.abs(right)) {
                continue;
            }
            effectiveRight = -right;
            result = left + effectiveRight;
            sig = `SUB:${left}-${right}`;
            if (result !== 0 && Math.abs(result) <= 9 && sig !== lastMathSig) break;
        }
        lastMathSig = sig;
        const sameEffectiveSign = (left > 0 && effectiveRight > 0) || (left < 0 && effectiveRight < 0);
        return { left, right, effectiveRight, result, sameEffectiveSign };
    }

    // Stage 9: ひき算の暗算①（答えの符号だけを選ぶ）
    function generateMathStage9SubSign() {
        const eq = generatePureSubtraction(false);
        const isPos = eq.result > 0;
        const transformedText = `(${formatSignedText(eq.left)}) + (${formatSignedText(eq.effectiveRight)})`;

        const negChoice = {
            labelText: '－（マイナス）',
            html: `<span class="sign negative">－</span><span class="choice-sub">マイナス</span>`,
            isCorrect: !isPos,
            errorType: !isPos ? null : 'SIGN_WIN_ERROR',
            remediationLevel: !isPos ? null : 8,
            diagnosisReason: !isPos ? null : `${transformedText}＝${formatSignedText(eq.result)} → 答えの符号は「＋」です`
        };
        const posChoice = {
            labelText: '＋（プラス）',
            html: `<span class="sign positive">＋</span><span class="choice-sub">プラス</span>`,
            isCorrect: isPos,
            errorType: isPos ? null : 'SIGN_WIN_ERROR',
            remediationLevel: isPos ? null : 8,
            diagnosisReason: isPos ? null : `${transformedText}＝${formatSignedText(eq.result)} → 答えの符号は「－」です`
        };

        return {
            domainId: 'math',
            level: 9,
            stepTag: 'S9_SUB_SIGN',
            problemText: `(${formatSignedText(eq.left)}) - (${formatSignedText(eq.right)}) [符号]`,
            blocks: [
                { html: formatParenNumberHTML(eq.left), extraClass: '' },
                { html: '－', extraClass: 'operator-block' },
                { html: formatParenNumberHTML(eq.right), extraClass: '' },
                { html: '＝', extraClass: 'equals-block' }
            ],
            resultHTML: isPos ? `<span class="sign positive">＋</span>` : `<span class="sign negative">－</span>`,
            correctAnswerText: isPos ? '＋（プラス）' : '－（マイナス）',
            distractorType: 'SIGN_WIN_ERROR',
            choices: [negChoice, posChoice],
            explanation: `${transformedText} ＝ ${formatSignedText(eq.result)} → 符号は「${isPos ? '＋' : '－'}」`
        };
    }

    // Stage 10: ひき算の暗算②（二択とも符号一致・数字のみ紛らわしい和/差）
    function generateMathStage10SubMagnitude() {
        const eq = generatePureSubtraction(true);
        const absL = Math.abs(eq.left);
        const absR = Math.abs(eq.right);
        const resultSign = eq.result > 0 ? 1 : -1;
        const wrongMag = eq.sameEffectiveSign ? Math.abs(absL - absR) : (absL + absR);
        const wrongVal = resultSign * wrongMag;
        const transformedText = `(${formatSignedText(eq.left)}) + (${formatSignedText(eq.effectiveRight)})`;

        const diagnosisReason = eq.sameEffectiveSign
            ? `${transformedText} は同符号なので絶対値を足す（${absL}+${absR}=${absL + absR}）ところを引いてしまいました`
            : `${transformedText} は異符号なので絶対値を引く（|${absL}-${absR}|=${Math.abs(absL - absR)}）ところを足してしまいました`;

        const choices = shuffle([
            {
                labelText: formatSignedText(eq.result),
                html: formatSignedNumberHTML(eq.result),
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: formatSignedText(wrongVal),
                html: formatSignedNumberHTML(wrongVal),
                isCorrect: false,
                errorType: 'ADD_RULE_ERROR',
                remediationLevel: 8,
                diagnosisReason
            }
        ]);

        return {
            domainId: 'math',
            level: 10,
            stepTag: 'S10_SUB_MAGNITUDE',
            problemText: `(${formatSignedText(eq.left)}) - (${formatSignedText(eq.right)}) [数値]`,
            blocks: [
                { html: formatParenNumberHTML(eq.left), extraClass: '' },
                { html: '－', extraClass: 'operator-block' },
                { html: formatParenNumberHTML(eq.right), extraClass: '' },
                { html: '＝', extraClass: 'equals-block' }
            ],
            resultHTML: formatSignedNumberHTML(eq.result),
            correctAnswerText: formatSignedText(eq.result),
            distractorType: 'ADD_RULE_ERROR',
            choices,
            explanation: `${transformedText} ＝ ${formatSignedText(eq.result)}（${eq.sameEffectiveSign ? `同符号→足す ${absL}+${absR}` : `異符号→引く |${absL}-${absR}|`}）`
        };
    }

    // Stage 11: 総合チャレンジ（加減混合・暗算2択）
    function generateMathArithmeticStage(level, subtractionProb) {
        let left, right, op, effectiveRight, result, sig;
        for (let tries = 0; tries < 60; tries++) {
            left = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            right = (Math.random() < 0.5 ? -1 : 1) * (Math.floor(Math.random() * 5) + 1);
            op = Math.random() < subtractionProb ? '-' : '+';
            effectiveRight = op === '+' ? right : -right;
            result = left + effectiveRight;
            sig = `L${level}:${left}${op}${right}`;
            if (result !== 0 && Math.abs(result) <= 9 && sig !== lastMathSig) break;
        }
        lastMathSig = sig;

        const sameEffectiveSign = (left > 0 && effectiveRight > 0) || (left < 0 && effectiveRight < 0);
        const absL = Math.abs(left);
        const absR = Math.abs(right);
        const opSign = op === '+' ? '＋' : '－';
        const transformedText = `(${formatSignedText(left)}) + (${formatSignedText(effectiveRight)})`;

        const candidates = [];

        if (op === '-') {
            const unflipped = left + right;
            if (unflipped !== result) {
                candidates.push({
                    val: unflipped,
                    errorType: 'SIGN_CONVERT_ERROR',
                    remediationLevel: 6,
                    diagnosisReason: `ひき算の向き変化（${opSign}(${formatSignedText(right)}) ➔ ${formatSignedText(effectiveRight)}）でミス → Stage 6（向き変化）・Stage 7（単体ひき算）へ`
                });
            }
        }

        candidates.push({
            val: -result,
            errorType: 'SIGN_WIN_ERROR',
            remediationLevel: op === '-' ? 9 : 4,
            diagnosisReason: op === '-'
                ? `絶対値（${Math.abs(result)}）は正解ですが符号が逆です → Stage 9（ひき算・符号）・Stage 8（数直線ひき算）へ`
                : `絶対値（${Math.abs(result)}）は正解ですが符号が逆です → Stage 4（たし算・符号）・Stage 3（数直線たし算）へ`
        });

        const wrongMag = sameEffectiveSign ? Math.abs(absL - absR) : (absL + absR);
        const ruleWrongVal = wrongMag === 0 ? 0 : (result > 0 ? wrongMag : -wrongMag);
        if (ruleWrongVal !== result && !candidates.some((c) => c.val === ruleWrongVal)) {
            candidates.push({
                val: ruleWrongVal,
                errorType: 'ADD_RULE_ERROR',
                remediationLevel: op === '-' ? 10 : 5,
                diagnosisReason: sameEffectiveSign
                    ? `同符号の和（${absL}+${absR}）ではなく引いてしまいました → Stage ${op === '-' ? '10（ひき算・数値）' : '5（たし算・数値）'}へ`
                    : `異符号の差（|${absL}-${absR}|）ではなく足してしまいました → Stage ${op === '-' ? '10（ひき算・数値）' : '5（たし算・数値）'}へ`
            });
        }

        const pickedDistractor = pickRandom(candidates);
        const choices = shuffle([
            {
                labelText: formatSignedText(result),
                html: formatSignedNumberHTML(result),
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: formatSignedText(pickedDistractor.val),
                html: formatSignedNumberHTML(pickedDistractor.val),
                isCorrect: false,
                errorType: pickedDistractor.errorType,
                remediationLevel: pickedDistractor.remediationLevel,
                diagnosisReason: pickedDistractor.diagnosisReason
            }
        ]);

        return {
            domainId: 'math',
            level,
            stepTag: 'S11_INTEGRATED',
            problemText: `(${formatSignedText(left)}) ${op} (${formatSignedText(right)})`,
            blocks: [
                { html: formatParenNumberHTML(left), extraClass: '' },
                { html: opSign, extraClass: 'operator-block' },
                { html: formatParenNumberHTML(right), extraClass: '' },
                { html: '＝', extraClass: 'equals-block' }
            ],
            resultHTML: formatSignedNumberHTML(result),
            correctAnswerText: formatSignedText(result),
            distractorType: pickedDistractor.errorType,
            choices,
            explanation: `${op === '-' ? `${transformedText} ＝ ` : ''}${formatSignedText(result)}（${sameEffectiveSign ? '同符号・和' : '異符号・差'}）`
        };
    }

    const mathDomain = {
        id: 'math',
        name: '正負の数（加減）',
        shortName: '正負の数',
        englishTitle: 'DEEP SEA VECTOR NAVIGATOR',
        themeClass: 'theme-math',
        stageOrder: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        integratedLevel: 11,
        stageUnitLabel: 'Stage',
        errorCategories: {
            SIGN_CONVERT_ERROR: {
                key: 'SIGN_CONVERT_ERROR',
                label: 'ひき算の向き変化ミス',
                targetLevel: 6,
                secondaryLevel: 7,
                colorClass: 'pink'
            },
            SIGN_WIN_ERROR: {
                key: 'SIGN_WIN_ERROR',
                label: '答えの符号判定ミス',
                targetLevel: 4,
                secondaryLevel: 9,
                colorClass: 'orange'
            },
            ADD_RULE_ERROR: {
                key: 'ADD_RULE_ERROR',
                label: '数値の和/差ミス',
                targetLevel: 5,
                secondaryLevel: 10,
                colorClass: 'purple'
            }
        },
        levels: {
            1: {
                level: 1,
                code: 'S1',
                pageUrl: 'math-s1.html',
                name: 'マイナスの感覚（数直線移動）',
                shortName: '数直線移動',
                shortLabel: 'Stage 1: 数直線移動',
                stepTag: 'S1_NUMBER_LINE_MOVE',
                objective: '1拍目で表示された数字（－5〜＋5）の位置まで、残りの時間すべてを使って数直線上のマークを「0」から矢印キー（← / →）で移動させてください。',
                beatMessages: []
            },
            2: {
                level: 2,
                code: 'S2',
                pageUrl: 'math-s2.html',
                name: 'たし算の向き（単体・数直線移動）',
                shortName: '単体たし算',
                shortLabel: 'Stage 2: 単体たし算',
                stepTag: 'S2_NL_SINGLE_ADD',
                objective: '「＋(＋3)」や「＋(－4)」のような単体のたし算を見て、0から数直線上のマークを矢印キーで正しい方向・歩数へ動かしてください。',
                beatMessages: []
            },
            3: {
                level: 3,
                code: 'S3',
                pageUrl: 'math-s3.html',
                name: '数直線でたし算（2段階移動）',
                shortName: '数直線たし算',
                shortLabel: 'Stage 3: 数直線たし算',
                stepTag: 'S3_NL_ADD',
                objective: '前半8拍で「第1項」の位置まで0から移動し、続く後半8拍でそこから「第2項」のぶん数直線上で移動してたし算を体感します。',
                beatMessages: []
            },
            4: {
                level: 4,
                code: 'S4',
                pageUrl: 'math-s4.html',
                name: 'たし算のしくみ（暗算・符号判定）',
                shortName: 'たし算・符号',
                shortLabel: 'Stage 4: たし算の符号',
                stepTag: 'S4_ADD_SIGN',
                objective: '数直線なしで暗算！たし算（＋）の答えの符号が「－（マイナス）」か「＋（プラス）」かだけを瞬時に選んでください。[左A: － / 右D: ＋]',
                beatMessages: [
                    '1拍目: 第1項の符号と大きさを確認。',
                    '2拍目: たし算（＋）を検知。',
                    '3拍目: 第2項を受信。同符号か？強いのはどっち？',
                    '4拍目: 答えの符号は「－」か「＋」か！'
                ]
            },
            5: {
                level: 5,
                code: 'S5',
                pageUrl: 'math-s5.html',
                name: 'たし算の計算（暗算・数値判定）',
                shortName: 'たし算・数値',
                shortLabel: 'Stage 5: たし算の数値',
                stepTag: 'S5_ADD_MAGNITUDE',
                objective: 'たし算（＋）の暗算2択。二択とも符号は正解で一致しています！「足す（和）」か「引く（差）」かを見極めて正しい数字を選んでください。',
                beatMessages: [
                    '1拍目: 第1項を展開。',
                    '2拍目: たし算（＋）を検知。',
                    '3拍目: 第2項を受信。同符号なら和、異符号なら差！',
                    '4拍目: イコライザー同調。正しい数字を選択！'
                ]
            },
            6: {
                level: 6,
                code: 'S6',
                pageUrl: 'math-s6.html',
                name: 'ひき算の向き変化（符号変換）',
                shortName: '向き変化',
                shortLabel: 'Stage 6: ひき算の向き変化',
                stepTag: 'S6_SIGN_CONVERT',
                objective: '計算は不要！演算記号と符号のペア（例: －(－4)）が「左（－）」か「右（＋）」のどちら向きになるかだけを反射で選んでください。[左A: － / 右D: ＋]',
                beatMessages: [
                    '1拍目: 向き変化モード起動。',
                    '2拍目: 演算記号（＋／－）を検知。',
                    '3拍目: カッコ内の符号を受信。反転する？',
                    '4拍目: 左（－）か右（＋）か即答せよ！'
                ]
            },
            7: {
                level: 7,
                code: 'S7',
                pageUrl: 'math-s7.html',
                name: 'ひき算の向き（単体・数直線移動）',
                shortName: '単体ひき算',
                shortLabel: 'Stage 7: 単体ひき算',
                stepTag: 'S7_NL_SINGLE_SUB',
                objective: '「－(－3)」や「－(＋4)」のような単体のひき算を見て、向きを反転させて0から数直線上のマークを移動させてください。',
                beatMessages: []
            },
            8: {
                level: 8,
                code: 'S8',
                pageUrl: 'math-s8.html',
                name: '数直線でひき算（2段階移動）',
                shortName: '数直線ひき算',
                shortLabel: 'Stage 8: 数直線ひき算',
                stepTag: 'S8_NL_SUB',
                objective: '前半8拍で「第1項」の位置まで0から移動し、続く後半8拍で「ひき算の向き変化（－(－)は右、－(＋)は左）」を使って第2項のぶん移動します。',
                beatMessages: []
            },
            9: {
                level: 9,
                code: 'S9',
                pageUrl: 'math-s9.html',
                name: 'ひき算のしくみ（暗算・符号判定）',
                shortName: 'ひき算・符号',
                shortLabel: 'Stage 9: ひき算の符号',
                stepTag: 'S9_SUB_SIGN',
                objective: 'ひき算（－）のみ！向き変換を頭の中で行い、答えの符号が「－（マイナス）」か「＋（プラス）」かだけを瞬時に選んでください。[左A: － / 右D: ＋]',
                beatMessages: [
                    '1拍目: 第1項の符号と大きさを確認。',
                    '2拍目: ひき算（－）を検知。反転に注意！',
                    '3拍目: 第2項を受信。変換後にどっちが勝つ？',
                    '4拍目: 答えの符号は「－」か「＋」か！'
                ]
            },
            10: {
                level: 10,
                code: 'S10',
                pageUrl: 'math-s10.html',
                name: 'ひき算の計算（暗算・数値判定）',
                shortName: 'ひき算・数値',
                shortLabel: 'Stage 10: ひき算の数値',
                stepTag: 'S10_SUB_MAGNITUDE',
                objective: 'ひき算（－）のみの暗算2択。二択とも符号は正解で一致しています！向き変換後に「和」か「差」かを見極めて正しい数字を選んでください。',
                beatMessages: [
                    '1拍目: 第1項を展開。',
                    '2拍目: ひき算（－）を検知。',
                    '3拍目: 第2項を反転して同符号か異符号か判定！',
                    '4拍目: イコライザー同調。正しい数字を選択！'
                ]
            },
            11: {
                level: 11,
                code: 'S11',
                pageUrl: 'math-s11.html',
                name: '総合チャレンジ（加減混合）',
                shortName: '加減総合',
                shortLabel: 'Stage 11: 総合チャレンジ',
                stepTag: 'S11_INTEGRATED',
                objective: 'たし算（＋）とひき算（－）が混ざった最終総合ステージです。全ステップを統合して5〜8拍目で瞬時に解答してください。',
                beatMessages: [
                    '1拍目: 第1項を展開。',
                    '2拍目: 演算ベクトル（＋／－）を検知。',
                    '3拍目: 第2項を受信。',
                    '4拍目: イコライザー同調。解答準備！'
                ]
            }
        },
        generateProblem(level) {
            switch (Number(level)) {
                case 4: return generateMathStage4Sign();
                case 5: return generateMathStage5Magnitude();
                case 6: return generateMathStage6Convert();
                case 9: return generateMathStage9SubSign();
                case 10: return generateMathStage10SubMagnitude();
                default: return generateMathArithmeticStage(11, 0.55);
            }
        }
    };

    // =========================================================================
    // Domain 2: ネットワーク基礎 — 2進数 & IPv4 サブネットマスク計算 (7-Stage Progression)
    //   Stage 1: 2進数ビット操作 (binary-game.js, 4ビット [8][4][2][1] スイッチで 1〜15 を構築)
    //   Stage 2: 2進数 ⇔ 10進数（暗算2択：4ビット基本＋8ビットマスク基礎）
    //   Stage 3: 8ビット・マスク境界操作 (bitmask-game.js, ←/→ で /25../30 を身体化)
    //   Stage 4: CIDR ⇔ サブネットマスク暗算変換
    //   Stage 5: ブロックサイズ（刻み幅）判定
    //   Stage 6: ネットワークアドレス算出
    //   Stage 7: 総合 — 同一サブネット＆通信可否判定
    // =========================================================================
    const SUBNET_TABLE = [
        { cidr: 25, ones: 1, lastOctet: 128, mask: '255.255.255.128', blockSize: 128, hosts: 126, bin8: '1000 0000' },
        { cidr: 26, ones: 2, lastOctet: 192, mask: '255.255.255.192', blockSize: 64,  hosts: 62,  bin8: '1100 0000' },
        { cidr: 27, ones: 3, lastOctet: 224, mask: '255.255.255.224', blockSize: 32,  hosts: 30,  bin8: '1110 0000' },
        { cidr: 28, ones: 4, lastOctet: 240, mask: '255.255.255.240', blockSize: 16,  hosts: 14,  bin8: '1111 0000' },
        { cidr: 29, ones: 5, lastOctet: 248, mask: '255.255.255.248', blockSize: 8,   hosts: 6,   bin8: '1111 1000' },
        { cidr: 30, ones: 6, lastOctet: 252, mask: '255.255.255.252', blockSize: 4,   hosts: 2,   bin8: '1111 1100' }
    ];

    let lastSubnetSig = '';
    let lastBinarySig = '';

    function pickSubnetRow(pool = SUBNET_TABLE) {
        let row = pickRandom(pool);
        for (let i = 0; i < 10 && String(row.cidr) === lastSubnetSig; i++) {
            row = pickRandom(pool);
        }
        lastSubnetSig = String(row.cidr);
        return row;
    }

    function pickAdjacentSubnetRow(row, pool = SUBNET_TABLE) {
        const idx = pool.findIndex((r) => r.cidr === row.cidr);
        const neighbors = [];
        if (idx > 0) neighbors.push(pool[idx - 1]);
        if (idx < pool.length - 1) neighbors.push(pool[idx + 1]);
        return pickRandom(neighbors);
    }

    function toBin4(n) {
        return (n & 0xf).toString(2).padStart(4, '0');
    }

    function describeBin4Sum(n) {
        const weights = [8, 4, 2, 1];
        const parts = [];
        for (let i = 0; i < 4; i++) {
            if (n & weights[i]) parts.push(String(weights[i]));
        }
        return parts.length ? parts.join('+') : '0';
    }

    // Stage 2: 2進数 ⇔ 10進数（暗算2択：4ビット基本 60% ＋ 8ビットマスク基礎 40%）
    function generateNetworkStage2Binary() {
        const useMaskBridge = Math.random() < 0.4;

        if (useMaskBridge) {
            const row = pickSubnetRow();
            const wrongRow = pickAdjacentSubnetRow(row);
            const binToDec = Math.random() < 0.7;

            if (binToDec) {
                const choices = shuffle([
                    {
                        labelText: `${row.lastOctet}`,
                        html: `<span class="net-port">${row.lastOctet}</span><span class="choice-sub">1が左から${row.ones}個</span>`,
                        isCorrect: true,
                        errorType: null,
                        remediationLevel: null,
                        diagnosisReason: null
                    },
                    {
                        labelText: `${wrongRow.lastOctet}`,
                        html: `<span class="net-port">${wrongRow.lastOctet}</span><span class="choice-sub">1が左から${wrongRow.ones}個</span>`,
                        isCorrect: false,
                        errorType: 'BINARY_WEIGHT_ERROR',
                        remediationLevel: 1,
                        diagnosisReason: `${row.bin8}（先頭${row.ones}ビットが1）は 10進数で「${row.lastOctet}」です → Stage 1（2進数ビット操作）へ`
                    }
                ]);

                return {
                    domainId: 'network',
                    level: 2,
                    stepTag: 'N2_BIN8_TO_DEC',
                    problemText: `${row.bin8} (2進) ➔ 10進数`,
                    blocks: [
                        { html: `<span class="net-proto bin-code">${row.bin8}</span>`, extraClass: 'net-block' },
                        { html: `<span class="net-role">8bit 2進数</span>`, extraClass: 'net-block' },
                        { html: `<span class="net-query">10進数</span>`, extraClass: 'net-block operator-block' },
                        { html: '➔', extraClass: 'equals-block' }
                    ],
                    resultHTML: `<span class="net-port">${row.lastOctet}</span>`,
                    correctAnswerText: `${row.lastOctet}`,
                    distractorType: 'BINARY_WEIGHT_ERROR',
                    choices,
                    explanation: `${row.bin8}（左${row.ones}ビットが1）＝ ${row.lastOctet}（サブネットマスク .${row.lastOctet} のもと）`
                };
            }

            // 8-bit decimal mask value -> 8-bit binary
            const choices = shuffle([
                {
                    labelText: row.bin8,
                    html: `<span class="net-badge tcp bin-choice">${row.bin8}</span><span class="choice-sub">1が${row.ones}個</span>`,
                    isCorrect: true,
                    errorType: null,
                    remediationLevel: null,
                    diagnosisReason: null
                },
                {
                    labelText: wrongRow.bin8,
                    html: `<span class="net-badge tcp bin-choice">${wrongRow.bin8}</span><span class="choice-sub">1が${wrongRow.ones}個</span>`,
                    isCorrect: false,
                    errorType: 'BINARY_WEIGHT_ERROR',
                    remediationLevel: 1,
                    diagnosisReason: `${row.lastOctet} は 2進数で「${row.bin8}」（左${row.ones}ビットが1）です → Stage 1（2進数ビット操作）へ`
                }
            ]);

            return {
                domainId: 'network',
                level: 2,
                stepTag: 'N2_DEC_TO_BIN8',
                problemText: `${row.lastOctet} (10進) ➔ 8bit 2進数`,
                blocks: [
                    { html: `<span class="net-proto">${row.lastOctet}</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-role">10進数</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-query">2進数</span>`, extraClass: 'net-block operator-block' },
                    { html: '➔', extraClass: 'equals-block' }
                ],
                resultHTML: `<span class="net-badge tcp bin-choice">${row.bin8}</span>`,
                correctAnswerText: row.bin8,
                distractorType: 'BINARY_WEIGHT_ERROR',
                choices,
                explanation: `${row.lastOctet} ＝ ${row.bin8}（左から${row.ones}ビットが1）`
            };
        }

        // 4-bit binary <-> decimal (1..15)
        let val = Math.floor(Math.random() * 15) + 1;
        for (let i = 0; i < 12 && String(val) === lastBinarySig; i++) {
            val = Math.floor(Math.random() * 15) + 1;
        }
        lastBinarySig = String(val);

        // Distractor: flip 1 bit (classic bit-weight misread) staying in 1..15
        const flipCandidates = [1, 2, 4, 8]
            .map((mask) => val ^ mask)
            .filter((v) => v >= 1 && v <= 15 && v !== val);
        const wrongVal = pickRandom(flipCandidates);

        const binStr = toBin4(val);
        const wrongBinStr = toBin4(wrongVal);
        const sumExpr = describeBin4Sum(val);
        const binToDec = Math.random() < 0.6;

        if (binToDec) {
            const choices = shuffle([
                {
                    labelText: `${val}`,
                    html: `<span class="net-port">${val}</span><span class="choice-sub">10進数</span>`,
                    isCorrect: true,
                    errorType: null,
                    remediationLevel: null,
                    diagnosisReason: null
                },
                {
                    labelText: `${wrongVal}`,
                    html: `<span class="net-port">${wrongVal}</span><span class="choice-sub">10進数</span>`,
                    isCorrect: false,
                    errorType: 'BINARY_WEIGHT_ERROR',
                    remediationLevel: 1,
                    diagnosisReason: `${binStr} は重み[8,4,2,1]で ${sumExpr}＝「${val}」です → Stage 1（2進数ビット操作）へ`
                }
            ]);

            return {
                domainId: 'network',
                level: 2,
                stepTag: 'N2_BIN4_TO_DEC',
                problemText: `${binStr} (2進) ➔ 10進数`,
                blocks: [
                    { html: `<span class="net-proto bin-code">${binStr}</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-role">4bit [8,4,2,1]</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-query">10進数</span>`, extraClass: 'net-block operator-block' },
                    { html: '➔', extraClass: 'equals-block' }
                ],
                resultHTML: `<span class="net-port">${val}</span>`,
                correctAnswerText: `${val}`,
                distractorType: 'BINARY_WEIGHT_ERROR',
                choices,
                explanation: `${binStr} ＝ ${sumExpr} ＝ ${val}`
            };
        }

        const choices = shuffle([
            {
                labelText: binStr,
                html: `<span class="net-badge tcp bin-choice">${binStr}</span><span class="choice-sub">4bit 2進数</span>`,
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: wrongBinStr,
                html: `<span class="net-badge tcp bin-choice">${wrongBinStr}</span><span class="choice-sub">4bit 2進数</span>`,
                isCorrect: false,
                errorType: 'BINARY_WEIGHT_ERROR',
                remediationLevel: 1,
                diagnosisReason: `${val} ＝ ${sumExpr} なので 2進数は「${binStr}」です → Stage 1（2進数ビット操作）へ`
            }
        ]);

        return {
            domainId: 'network',
            level: 2,
            stepTag: 'N2_DEC_TO_BIN4',
            problemText: `${val} (10進) ➔ 4bit 2進数`,
            blocks: [
                { html: `<span class="net-proto">${val}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-role">10進数</span>`, extraClass: 'net-block' },
                { html: `<span class="net-query">4bit 2進</span>`, extraClass: 'net-block operator-block' },
                { html: '➔', extraClass: 'equals-block' }
            ],
            resultHTML: `<span class="net-badge tcp bin-choice">${binStr}</span>`,
            correctAnswerText: binStr,
            distractorType: 'BINARY_WEIGHT_ERROR',
            choices,
            explanation: `${val} ＝ ${sumExpr} ＝ ${binStr}`
        };
    }

    // Stage 4: CIDR ⇔ サブネットマスク暗算変換
    function generateNetworkStage4Mask() {
        const row = pickSubnetRow();
        const wrongRow = pickAdjacentSubnetRow(row);
        const cidrToMask = Math.random() < 0.65; // 65% /xx -> .xxx, 35% .xxx -> /xx

        if (cidrToMask) {
            const choices = shuffle([
                {
                    labelText: `.${row.lastOctet}`,
                    html: `<span class="net-port">.${row.lastOctet}</span><span class="choice-sub">${row.mask}</span>`,
                    isCorrect: true,
                    errorType: null,
                    remediationLevel: null,
                    diagnosisReason: null
                },
                {
                    labelText: `.${wrongRow.lastOctet}`,
                    html: `<span class="net-port">.${wrongRow.lastOctet}</span><span class="choice-sub">${wrongRow.mask}</span>`,
                    isCorrect: false,
                    errorType: 'MASK_CONVERT_ERROR',
                    remediationLevel: 3,
                    diagnosisReason: `/${row.cidr} は第4オクテット先頭${row.ones}ビットが1（${row.bin8}）なので「.${row.lastOctet}」です → Stage 3（8ビット操作）へ`
                }
            ]);

            return {
                domainId: 'network',
                level: 4,
                stepTag: 'N4_CIDR_TO_MASK',
                problemText: `/${row.cidr} ➔ サブネットマスク`,
                blocks: [
                    { html: `<span class="net-proto">/${row.cidr}</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-role">第4オクテット</span>`, extraClass: 'net-block' },
                    { html: `<span class="net-query">MASK</span>`, extraClass: 'net-block operator-block' },
                    { html: '➔', extraClass: 'equals-block' }
                ],
                resultHTML: `<span class="net-port">.${row.lastOctet}</span>`,
                correctAnswerText: `.${row.lastOctet}`,
                distractorType: 'MASK_CONVERT_ERROR',
                choices,
                explanation: `/${row.cidr}（${row.bin8}）＝ ${row.mask}`
            };
        }

        // Reverse: Mask -> CIDR
        const choices = shuffle([
            {
                labelText: `/${row.cidr}`,
                html: `<span class="net-badge tcp">/${row.cidr}</span><span class="choice-sub">1が${row.ones}ビット</span>`,
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: `/${wrongRow.cidr}`,
                html: `<span class="net-badge tcp">/${wrongRow.cidr}</span><span class="choice-sub">1が${wrongRow.ones}ビット</span>`,
                isCorrect: false,
                errorType: 'MASK_CONVERT_ERROR',
                remediationLevel: 3,
                diagnosisReason: `.${row.lastOctet}（${row.bin8}）は先頭${row.ones}ビットが1なので「/${row.cidr}」です → Stage 3（8ビット操作）へ`
            }
        ]);

        return {
            domainId: 'network',
            level: 4,
            stepTag: 'N4_MASK_TO_CIDR',
            problemText: `${row.mask} ➔ CIDR`,
            blocks: [
                { html: `<span class="net-proto">.${row.lastOctet}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-role">${row.mask}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-query">CIDR</span>`, extraClass: 'net-block operator-block' },
                { html: '➔', extraClass: 'equals-block' }
            ],
            resultHTML: `<span class="net-badge tcp">/${row.cidr}</span>`,
            correctAnswerText: `/${row.cidr}`,
            distractorType: 'MASK_CONVERT_ERROR',
            choices,
            explanation: `${row.mask} ＝ /${row.cidr}（${row.bin8}）`
        };
    }

    // Stage 5: ブロックサイズ（1サブネットの刻み幅 = 256 - lastOctet）判定
    function generateNetworkStage5BlockSize() {
        const row = pickSubnetRow();
        const wrongRow = pickAdjacentSubnetRow(row);
        const showCidr = Math.random() < 0.6;

        const choices = shuffle([
            {
                labelText: `${row.blockSize}`,
                html: `<span class="net-port">${row.blockSize}</span><span class="choice-sub">${row.blockSize}刻み（ホスト${row.hosts}台）</span>`,
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: `${wrongRow.blockSize}`,
                html: `<span class="net-port">${wrongRow.blockSize}</span><span class="choice-sub">${wrongRow.blockSize}刻み（ホスト${wrongRow.hosts}台）</span>`,
                isCorrect: false,
                errorType: 'BLOCK_SIZE_ERROR',
                remediationLevel: 4,
                diagnosisReason: `/${row.cidr}（.${row.lastOctet}）の刻み幅は 256−${row.lastOctet}＝「${row.blockSize}」です`
            }
        ]);

        return {
            domainId: 'network',
            level: 5,
            stepTag: 'N5_BLOCK_SIZE',
            problemText: `${showCidr ? '/' + row.cidr : row.mask} ➔ 刻み幅`,
            blocks: [
                { html: `<span class="net-proto">${showCidr ? '/' + row.cidr : '.' + row.lastOctet}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-role">${showCidr ? '.' + row.lastOctet : '/' + row.cidr}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-query">刻み幅</span>`, extraClass: 'net-block operator-block' },
                { html: '➔', extraClass: 'equals-block' }
            ],
            resultHTML: `<span class="net-port">${row.blockSize}</span>`,
            correctAnswerText: `${row.blockSize}`,
            distractorType: 'BLOCK_SIZE_ERROR',
            choices,
            explanation: `/${row.cidr}（.${row.lastOctet}）→ 256 − ${row.lastOctet} ＝ ${row.blockSize} 刻み（利用可能ホスト ${row.hosts}台）`
        };
    }

    // Stage 6: ネットワークアドレス算出 (e.g. 192.168.1.75 /26 -> .64)
    function generateNetworkStage6NetAddr() {
        const pool = SUBNET_TABLE.filter((r) => r.cidr >= 25 && r.cidr <= 29);
        const row = pickSubnetRow(pool);
        const bs = row.blockSize;
        const maxBlockIdx = Math.floor(255 / bs);

        let blockIdx, hostOffset, ipLast, netLast, wrongNetLast;
        for (let tries = 0; tries < 40; tries++) {
            blockIdx = Math.floor(Math.random() * (maxBlockIdx + 1));
            hostOffset = Math.floor(Math.random() * (bs - 2)) + 1;
            netLast = blockIdx * bs;
            ipLast = netLast + hostOffset;

            const candidates = [];
            if (blockIdx > 0) candidates.push((blockIdx - 1) * bs);
            if ((blockIdx + 1) * bs <= 255) candidates.push((blockIdx + 1) * bs);
            if (bs >= 16) {
                const halfTrap = Math.floor(ipLast / (bs / 2)) * (bs / 2);
                if (halfTrap !== netLast && halfTrap >= 0 && halfTrap <= 255) candidates.push(halfTrap);
            }
            if (candidates.length > 0) {
                wrongNetLast = pickRandom(candidates);
                break;
            }
        }

        const isHalfTrap = wrongNetLast % bs !== 0;
        const errType = isHalfTrap ? 'BLOCK_SIZE_ERROR' : 'NETWORK_ADDR_ERROR';
        const remLv = isHalfTrap ? 5 : 6;

        const choices = shuffle([
            {
                labelText: `.${netLast}`,
                html: `<span class="net-port">.${netLast}</span><span class="choice-sub">192.168.1.${netLast}</span>`,
                isCorrect: true,
                errorType: null,
                remediationLevel: null,
                diagnosisReason: null
            },
            {
                labelText: `.${wrongNetLast}`,
                html: `<span class="net-port">.${wrongNetLast}</span><span class="choice-sub">192.168.1.${wrongNetLast}</span>`,
                isCorrect: false,
                errorType: errType,
                remediationLevel: remLv,
                diagnosisReason: `/${row.cidr} は ${bs} 刻み。${ipLast} を超えない最大の ${bs} の倍数は「.${netLast}」です`
            }
        ]);

        return {
            domainId: 'network',
            level: 6,
            stepTag: 'N6_NETWORK_ADDR',
            problemText: `192.168.1.${ipLast} /${row.cidr} ➔ NWアドレス`,
            blocks: [
                { html: `<span class="net-proto">192.168.1.${ipLast}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-query">/${row.cidr}</span>`, extraClass: 'net-block operator-block' },
                { html: `<span class="net-role">NWアドレス</span>`, extraClass: 'net-block' },
                { html: '➔', extraClass: 'equals-block' }
            ],
            resultHTML: `<span class="net-port">.${netLast}</span>`,
            correctAnswerText: `.${netLast}`,
            distractorType: errType,
            choices,
            explanation: `/${row.cidr}（${bs}刻み）: ${netLast}〜${netLast + bs - 1} に ${ipLast} が含まれるため NWアドレスは .${netLast}`
        };
    }

    // Stage 7: 総合チャレンジ — 2つのIPが同一サブネット（直接通信可能）か判定
    function generateNetworkStage7SameSubnet() {
        const pool = SUBNET_TABLE.filter((r) => r.cidr >= 25 && r.cidr <= 29);
        const row = pickSubnetRow(pool);
        const bs = row.blockSize;
        const wantSame = Math.random() < 0.5;
        const useDecimalMask = Math.random() < 0.45;

        const maxBlockIdx = Math.floor(255 / bs);
        let ip1, ip2, net1, net2;

        if (wantSame) {
            const bIdx = Math.floor(Math.random() * (maxBlockIdx + 1));
            net1 = bIdx * bs;
            net2 = net1;
            ip1 = net1 + Math.floor(Math.random() * Math.max(1, Math.floor((bs - 2) / 2))) + 1;
            ip2 = net1 + Math.floor(bs / 2) + Math.floor(Math.random() * Math.max(1, Math.floor((bs - 2) / 2)));
            if (ip2 >= net1 + bs - 1) ip2 = net1 + bs - 2;
            if (ip1 === ip2) ip2 = Math.min(net1 + bs - 2, ip1 + 1);
        } else {
            const boundaryIdx = Math.floor(Math.random() * maxBlockIdx) + 1;
            const boundary = boundaryIdx * bs;
            net1 = (boundaryIdx - 1) * bs;
            net2 = boundary;
            const maxGap = Math.max(2, Math.min(bs - 2, Math.floor(bs / 2)));
            ip1 = boundary - (Math.floor(Math.random() * maxGap) + 2);
            ip2 = boundary + (Math.floor(Math.random() * maxGap) + 1);
            if (ip1 <= net1) ip1 = net1 + 1;
            if (ip2 >= net2 + bs - 1) ip2 = net2 + bs - 2;
        }

        const maskDisplay = useDecimalMask ? `.${row.lastOctet}` : `/${row.cidr}`;
        const errType = useDecimalMask ? 'MASK_CONVERT_ERROR' : 'NETWORK_ADDR_ERROR';
        const remLv = useDecimalMask ? 4 : 6;

        const sameChoice = {
            labelText: '同一NW（直接通信）',
            html: `<span class="choice-rule-main positive">同一NW</span><span class="choice-sub">直接通信 OK</span>`,
            isCorrect: wantSame,
            errorType: wantSame ? null : errType,
            remediationLevel: wantSame ? null : remLv,
            diagnosisReason: wantSame
                ? null
                : `/${row.cidr}（${bs}刻み）では .${ip1} は .${net1}、.${ip2} は .${net2} の別ネットワークです`
        };
        const diffChoice = {
            labelText: '別NW（ルータ経由）',
            html: `<span class="choice-rule-main negative">別NW</span><span class="choice-sub">ルータ経由</span>`,
            isCorrect: !wantSame,
            errorType: !wantSame ? null : errType,
            remediationLevel: !wantSame ? null : remLv,
            diagnosisReason: !wantSame
                ? null
                : `/${row.cidr}（${bs}刻み）では両方とも .${net1}〜.${net1 + bs - 1} の同一ネットワークです`
        };

        return {
            domainId: 'network',
            level: 7,
            stepTag: 'N7_SAME_SUBNET',
            problemText: `.${ip1} & .${ip2} (${maskDisplay}) [同一NW?]`,
            blocks: [
                { html: `<span class="net-proto">192.168.1.${ip1}</span>`, extraClass: 'net-block' },
                { html: `<span class="vs-tag">&amp;</span>`, extraClass: 'operator-block' },
                { html: `<span class="net-proto">.${ip2}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-query">${maskDisplay}</span>`, extraClass: 'net-block' }
            ],
            resultHTML: wantSame
                ? `<span class="rule-badge positive">同一</span>`
                : `<span class="rule-badge negative">別NW</span>`,
            correctAnswerText: wantSame ? '同一NW（直接通信）' : '別NW（ルータ経由）',
            distractorType: errType,
            choices: [sameChoice, diffChoice],
            explanation: `/${row.cidr}（.${row.lastOctet} / ${bs}刻み）: .${ip1}→NW .${net1} / .${ip2}→NW .${net2}（${wantSame ? '同一NW' : '境界跨ぎ・別NW'}）`
        };
    }

    const networkDomain = {
        id: 'network',
        name: 'ネットワーク基礎（2進数＆サブネット計算）',
        shortName: 'サブネット',
        englishTitle: 'SUBNET MASK NAVIGATOR',
        themeClass: 'theme-network',
        stageOrder: [1, 2, 3, 4, 5, 6, 7],
        integratedLevel: 7,
        stageUnitLabel: 'Stage',
        errorCategories: {
            BINARY_WEIGHT_ERROR: {
                key: 'BINARY_WEIGHT_ERROR',
                label: '2進数の重み・変換ミス',
                targetLevel: 1,
                secondaryLevel: 2,
                colorClass: 'purple'
            },
            MASK_CONVERT_ERROR: {
                key: 'MASK_CONVERT_ERROR',
                label: 'CIDR⇔マスク変換ミス',
                targetLevel: 4,
                secondaryLevel: 3,
                colorClass: 'pink'
            },
            BLOCK_SIZE_ERROR: {
                key: 'BLOCK_SIZE_ERROR',
                label: '刻み幅(ブロックサイズ)ミス',
                targetLevel: 5,
                secondaryLevel: 4,
                colorClass: 'orange'
            },
            NETWORK_ADDR_ERROR: {
                key: 'NETWORK_ADDR_ERROR',
                label: 'NWアドレス境界判定ミス',
                targetLevel: 6,
                secondaryLevel: 5,
                colorClass: 'purple'
            }
        },
        levels: {
            1: {
                level: 1,
                code: 'N1',
                pageUrl: 'network-s1.html',
                name: '2進数ビット操作（4ビット）',
                shortName: '2進数操作',
                shortLabel: 'Stage 1: 2進数操作',
                stepTag: 'N1_BINARY_BUILD',
                objective: '1拍目で表示された10進数（1〜15）に合わせて、4つのビットスイッチ [8][4][2][1] をON/OFFし、2進数の重みの足し算を身体化します。',
                beatMessages: []
            },
            2: {
                level: 2,
                code: 'N2',
                pageUrl: 'network-s2.html',
                name: '2進数 ⇔ 10進数（暗算2択）',
                shortName: '2進⇔10進',
                shortLabel: 'Stage 2: 2進⇔10進',
                stepTag: 'N2_BINARY_CONVERT',
                objective: '4ビットの基本（1010 ⇔ 10）と8ビット上位マスク（1100 0000 ⇔ 192 など）の2進数・10進数変換をリズム2択で瞬時に選びます。',
                beatMessages: [
                    '1拍目: 提示された数値をスキャン。',
                    '2拍目: ビットの重み（8,4,2,1 / 128,64...）を展開。',
                    '3拍目: 変換ターゲットを確認。',
                    '4拍目: 正しい変換結果を2択から選択！'
                ]
            },
            3: {
                level: 3,
                code: 'N3',
                pageUrl: 'network-s3.html',
                name: '8ビット・マスク境界操作',
                shortName: '8ビット操作',
                shortLabel: 'Stage 3: 8ビット操作',
                stepTag: 'N3_BITMASK_SLIDE',
                objective: '1拍目で表示されたCIDR（/25〜/30）に合わせて、第4オクテットの8ビット境界を矢印キー（← / →）で動かし、サブネットマスク値を身体化します。',
                beatMessages: []
            },
            4: {
                level: 4,
                code: 'N4',
                pageUrl: 'network-s4.html',
                name: 'CIDR ⇔ サブネットマスク変換',
                shortName: 'CIDR変換',
                shortLabel: 'Stage 4: CIDR変換',
                stepTag: 'N4_MASK_CONVERT',
                objective: 'CIDR（/25〜/30）と第4オクテット（.128〜.252）の対応を暗算2択で瞬時に変換してください。',
                beatMessages: [
                    '1拍目: プレフィックス／マスクを受信。',
                    '2拍目: 第4オクテットのビット構成を展開。',
                    '3拍目: 変換ターゲットを照合。',
                    '4拍目: 正しい対応を2択から選択！'
                ]
            },
            5: {
                level: 5,
                code: 'N5',
                pageUrl: 'network-s5.html',
                name: 'ブロックサイズ（刻み幅）判定',
                shortName: '刻み幅判定',
                shortLabel: 'Stage 5: 刻み幅判定',
                stepTag: 'N5_BLOCK_SIZE',
                objective: '提示されたCIDR／マスクから、1サブネットの刻み幅（256 − マスク値：128 / 64 / 32 / 16 / 8 / 4）を瞬時に選んでください。',
                beatMessages: [
                    '1拍目: CIDR／マスクをスキャン。',
                    '2拍目: 対応マスクを確認。',
                    '3拍目: 256からの差（刻み幅）を算出。',
                    '4拍目: 正しい刻み幅を選択！'
                ]
            },
            6: {
                level: 6,
                code: 'N6',
                pageUrl: 'network-s6.html',
                name: 'ネットワークアドレス算出',
                shortName: 'NWアドレス',
                shortLabel: 'Stage 6: NWアドレス',
                stepTag: 'N6_NETWORK_ADDR',
                objective: 'IPアドレスとCIDRから、そのIPが属するネットワークアドレス（刻み幅の倍数）を5〜8拍目で選んでください。',
                beatMessages: [
                    '1拍目: IPアドレスを受信。',
                    '2拍目: CIDRから刻み幅を検知。',
                    '3拍目: 属するブロック境界を検索。',
                    '4拍目: 正しいネットワークアドレスを選択！'
                ]
            },
            7: {
                level: 7,
                code: 'N7',
                pageUrl: 'network-s7.html',
                name: '総合：同一サブネット判定',
                shortName: '同一NW判定',
                shortLabel: 'Stage 7: 同一NW判定',
                stepTag: 'N7_SAME_SUBNET',
                objective: '2つのIPアドレスとマスクを見て、同じサブネット（直接通信OK）か別サブネット（ルータ経由）かを判定してください。[左A: 同一NW / 右D: 別NW]',
                beatMessages: [
                    '1拍目: IPアドレス①をスキャン。',
                    '2拍目: 通信対象と照合。',
                    '3拍目: IPアドレス②をスキャン。',
                    '4拍目: マスク境界を跨ぐか？同一か別か判定！'
                ]
            }
        },
        generateProblem(level) {
            switch (Number(level)) {
                case 2: return generateNetworkStage2Binary();
                case 4: return generateNetworkStage4Mask();
                case 5: return generateNetworkStage5BlockSize();
                case 6: return generateNetworkStage6NetAddr();
                default: return generateNetworkStage7SameSubnet();
            }
        }
    };

    global.RhythmDomains = {
        math: mathDomain,
        network: networkDomain,
        list: [mathDomain, networkDomain],
        get(id) {
            return this[id] || mathDomain;
        },
        getPageUrl(domainId, level) {
            const dom = this.get(domainId);
            return (dom.levels[level] && dom.levels[level].pageUrl) || 'index.html';
        }
    };
})(window);
