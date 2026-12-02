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

    // Shared generator for Stage 7 (pure subtraction mental math) & Stage 8 (mixed integrated mental math)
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
                    diagnosisReason: `ひき算の向き変化（${opSign}(${formatSignedText(right)}) ➔ ${formatSignedText(effectiveRight)}）でミス → Stage 6（向き変化）・Stage 7（数直線でひき算）へ`
                });
            }
        }

        candidates.push({
            val: -result,
            errorType: 'SIGN_WIN_ERROR',
            remediationLevel: 4,
            diagnosisReason: `絶対値（${Math.abs(result)}）は正解ですが符号が逆です → Stage 4（たし算・符号）・Stage 3（数直線でたし算）へ`
        });

        const wrongMag = sameEffectiveSign ? Math.abs(absL - absR) : (absL + absR);
        const ruleWrongVal = wrongMag === 0 ? 0 : (result > 0 ? wrongMag : -wrongMag);
        if (ruleWrongVal !== result && !candidates.some((c) => c.val === ruleWrongVal)) {
            candidates.push({
                val: ruleWrongVal,
                errorType: 'ADD_RULE_ERROR',
                remediationLevel: 5,
                diagnosisReason: sameEffectiveSign
                    ? `同符号の和（${absL}+${absR}）ではなく引いてしまいました → Stage 5（たし算・数値）・Stage 3（数直線でたし算）へ`
                    : `異符号の差（|${absL}-${absR}|）ではなく足してしまいました → Stage 5（たし算・数値）・Stage 3（数直線でたし算）へ`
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
            stepTag: level === 8 ? 'S8_SUB_CALC' : 'S9_INTEGRATED',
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
        stageOrder: [1, 2, 3, 4, 5, 6, 7, 8, 9],
        integratedLevel: 9,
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
                secondaryLevel: 3,
                colorClass: 'orange'
            },
            ADD_RULE_ERROR: {
                key: 'ADD_RULE_ERROR',
                label: '数値の和/差ミス',
                targetLevel: 5,
                secondaryLevel: 3,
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
                name: '数直線でひき算（2段階移動）',
                shortName: '数直線ひき算',
                shortLabel: 'Stage 7: 数直線ひき算',
                stepTag: 'S7_NL_SUB',
                objective: '前半8拍で「第1項」の位置まで0から移動し、続く後半8拍で「ひき算の向き変化（－(－)は右、－(＋)は左）」を意識しながら第2項のぶん移動します。',
                beatMessages: []
            },
            8: {
                level: 8,
                code: 'S8',
                pageUrl: 'math-s8.html',
                name: 'ひき算の計算（暗算2択）',
                shortName: 'ひき算・暗算',
                shortLabel: 'Stage 8: ひき算の暗算',
                stepTag: 'S8_SUB_CALC',
                objective: 'ひき算（－）のみの暗算2択です。数直線で掴んだ向き変化と移動イメージを頭の中で再現し、5〜8拍目で答えを選んでください。',
                beatMessages: [
                    '1拍目: 第1項を展開。',
                    '2拍目: ひき算（－）を検知。反転に備えよ！',
                    '3拍目: 第2項を受信。向きを変換して計算！',
                    '4拍目: イコライザー同調。解答準備！'
                ]
            },
            9: {
                level: 9,
                code: 'S9',
                pageUrl: 'math-s9.html',
                name: '総合チャレンジ（加減混合）',
                shortName: '加減総合',
                shortLabel: 'Stage 9: 総合チャレンジ',
                stepTag: 'S9_INTEGRATED',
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
                case 8: return generateMathArithmeticStage(8, 1.0);
                case 9: return generateMathArithmeticStage(9, 0.55);
                default: return generateMathArithmeticStage(9, 0.55);
            }
        }
    };

    // =========================================================================
    // Domain 2: ネットワーク基礎 (3-Stage Progression: Protocol & Port)
    // =========================================================================
    const NETWORK_PROTOCOLS = [
        { name: 'HTTP', role: 'Web閲覧', transport: 'TCP', port: 80, confusingPorts: [443, 21, 25] },
        { name: 'HTTPS', role: '暗号化Web', transport: 'TCP', port: 443, confusingPorts: [80, 22, 143] },
        { name: 'SSH', role: '暗号化接続', transport: 'TCP', port: 22, confusingPorts: [23, 21, 443] },
        { name: 'Telnet', role: '平文リモート', transport: 'TCP', port: 23, confusingPorts: [22, 25, 21] },
        { name: 'FTP', role: 'ファイル制御', transport: 'TCP', port: 21, confusingPorts: [22, 69, 23] },
        { name: 'SMTP', role: 'メール送信', transport: 'TCP', port: 25, confusingPorts: [110, 143, 53] },
        { name: 'POP3', role: 'メール受信', transport: 'TCP', port: 110, confusingPorts: [25, 143, 80] },
        { name: 'IMAP', role: 'メール同期', transport: 'TCP', port: 143, confusingPorts: [110, 25, 443] },
        { name: 'DNS', role: '名前解決', transport: 'UDP', port: 53, confusingPorts: [67, 123, 25] },
        { name: 'DHCP', role: 'IP自動割当', transport: 'UDP', port: 67, confusingPorts: [53, 123, 161] },
        { name: 'NTP', role: '時刻同期', transport: 'UDP', port: 123, confusingPorts: [53, 67, 161] },
        { name: 'SNMP', role: '機器監視', transport: 'UDP', port: 161, confusingPorts: [123, 67, 110] },
        { name: 'TFTP', role: '簡易転送', transport: 'UDP', port: 69, confusingPorts: [21, 53, 67] }
    ];

    const TCP_PROTOCOLS = NETWORK_PROTOCOLS.filter((p) => p.transport === 'TCP');
    const UDP_PROTOCOLS = NETWORK_PROTOCOLS.filter((p) => p.transport === 'UDP');
    let lastNetworkName = '';

    function pickBalancedProtocol() {
        const pool = Math.random() < 0.5 ? TCP_PROTOCOLS : UDP_PROTOCOLS;
        let selected = pickRandom(pool);
        for (let i = 0; i < 10 && selected.name === lastNetworkName; i++) {
            selected = pickRandom(pool);
        }
        lastNetworkName = selected.name;
        return selected;
    }

    const networkDomain = {
        id: 'network',
        name: 'ネットワーク基礎',
        shortName: 'ネットワーク',
        englishTitle: 'PACKET ROUTING NAVIGATOR',
        themeClass: 'theme-network',
        stageOrder: [1, 2, 3],
        integratedLevel: 3,
        stageUnitLabel: 'Level',
        errorCategories: {
            STEP1_ERROR: {
                key: 'STEP1_ERROR',
                label: '転送方式(TCP/UDP)ミス',
                targetLevel: 1,
                secondaryLevel: null,
                colorClass: 'pink'
            },
            STEP2_ERROR: {
                key: 'STEP2_ERROR',
                label: 'ポート番号ミス',
                targetLevel: 2,
                secondaryLevel: null,
                colorClass: 'orange'
            }
        },
        levels: {
            1: {
                level: 1,
                code: 'L1',
                pageUrl: 'network-l1.html',
                name: '転送方式判定（TCP/UDP）',
                shortName: 'TCP/UDP',
                shortLabel: 'Level 1: TCP/UDP',
                stepTag: 'STEP1_TRANSPORT',
                objective: '提示されたサービスが TCP（信頼性重視）か UDP（高速・軽量）か だけを瞬時に判定してください。[左A: TCP / 右D: UDP]',
                beatMessages: [
                    '1拍目: サービス名をスキャン。',
                    '2拍目: 通信用途（役割）を展開。',
                    '3拍目: トランスポート層を照合。',
                    '4拍目: 転送方式は TCP か UDP か？'
                ]
            },
            2: {
                level: 2,
                code: 'L2',
                pageUrl: 'network-l2.html',
                name: 'ポート番号判定',
                shortName: 'ポート番号',
                shortLabel: 'Level 2: ポート番号',
                stepTag: 'STEP2_PORT',
                objective: '提示されたサービスに対応する正しいウェルノウンポート番号を5〜8拍目で選択してください。',
                beatMessages: [
                    '1拍目: サービス名をスキャン。',
                    '2拍目: 通信用途（役割）を展開。',
                    '3拍目: ポートテーブルを検索。',
                    '4拍目: 対応するポート番号を選択！'
                ]
            },
            3: {
                level: 3,
                code: 'L3',
                pageUrl: 'network-l3.html',
                name: '統合（方式×ポート）',
                shortName: '統合設定',
                shortLabel: 'Level 3: 統合',
                stepTag: 'STEP3_INTEGRATED',
                objective: 'Level 1（TCP/UDP）と Level 2（ポート番号）を統合し、正しい通信設定（方式 : ポート）を選択してください。',
                beatMessages: [
                    '1拍目: パケットのサービス種別を検知。',
                    '2拍目: 通信用途を解析。',
                    '3拍目: 許可ルール（方式×ポート）照合。',
                    '4拍目: 正しい設定ルールを選択！'
                ]
            }
        },
        generateProblem(level) {
            const proto = pickBalancedProtocol();
            const isTCP = proto.transport === 'TCP';
            const wrongTransport = isTCP ? 'UDP' : 'TCP';
            const wrongPort = pickRandom(proto.confusingPorts);

            const makeBlocks = (queryLabel) => [
                { html: `<span class="net-proto">${proto.name}</span>`, extraClass: 'net-block' },
                { html: `<span class="net-role">${proto.role}</span>`, extraClass: 'net-block role-block' },
                { html: `<span class="net-query">${queryLabel}</span>`, extraClass: 'net-block operator-block' },
                { html: '➔', extraClass: 'equals-block' }
            ];

            if (Number(level) === 1) {
                return {
                    domainId: 'network',
                    level: 1,
                    stepTag: 'STEP1_TRANSPORT',
                    problemText: `${proto.name}(${proto.role}) [TCP/UDP]`,
                    blocks: makeBlocks('転送層'),
                    resultHTML: `<span class="net-badge ${isTCP ? 'tcp' : 'udp'}">${proto.transport}</span>`,
                    correctAnswerText: proto.transport,
                    distractorType: 'STEP1_ERROR',
                    choices: [
                        {
                            labelText: 'TCP',
                            html: `<span class="net-badge tcp">TCP</span><span class="choice-sub">信頼性・順序保証</span>`,
                            isCorrect: isTCP,
                            errorType: isTCP ? null : 'STEP1_ERROR',
                            remediationLevel: isTCP ? null : 1,
                            diagnosisReason: isTCP ? null : `${proto.name}（${proto.role}）は UDP を使用します`
                        },
                        {
                            labelText: 'UDP',
                            html: `<span class="net-badge udp">UDP</span><span class="choice-sub">高速・軽量通信</span>`,
                            isCorrect: !isTCP,
                            errorType: !isTCP ? null : 'STEP1_ERROR',
                            remediationLevel: !isTCP ? null : 1,
                            diagnosisReason: !isTCP ? null : `${proto.name}（${proto.role}）は TCP を使用します`
                        }
                    ],
                    explanation: `${proto.name}（${proto.role}）は ${proto.transport}（ポート ${proto.port}）`
                };
            }

            if (Number(level) === 2) {
                return {
                    domainId: 'network',
                    level: 2,
                    stepTag: 'STEP2_PORT',
                    problemText: `${proto.name}(${proto.role}) [PORT]`,
                    blocks: makeBlocks('PORT'),
                    resultHTML: `<span class="net-port">:${proto.port}</span>`,
                    correctAnswerText: `:${proto.port}`,
                    distractorType: 'STEP2_ERROR',
                    choices: shuffle([
                        {
                            labelText: `:${proto.port}`,
                            html: `<span class="net-port">:${proto.port}</span><span class="choice-sub">PORT</span>`,
                            isCorrect: true,
                            errorType: null,
                            remediationLevel: null,
                            diagnosisReason: null
                        },
                        {
                            labelText: `:${wrongPort}`,
                            html: `<span class="net-port">:${wrongPort}</span><span class="choice-sub">PORT</span>`,
                            isCorrect: false,
                            errorType: 'STEP2_ERROR',
                            remediationLevel: 2,
                            diagnosisReason: `${proto.name} のポート番号は ${proto.port} です`
                        }
                    ]),
                    explanation: `${proto.name}（${proto.role}）のポート番号は ${proto.port}（${proto.transport}）`
                };
            }

            const pickTransportDistractor = Math.random() < 0.5;
            const wrongLabel = pickTransportDistractor ? `${wrongTransport}:${proto.port}` : `${proto.transport}:${wrongPort}`;
            const wrongHTML = pickTransportDistractor
                ? `<span class="net-combo"><span class="net-badge-inline ${wrongTransport.toLowerCase()}">${wrongTransport}</span><span class="net-port-inline">:${proto.port}</span></span>`
                : `<span class="net-combo"><span class="net-badge-inline ${proto.transport.toLowerCase()}">${proto.transport}</span><span class="net-port-inline">:${wrongPort}</span></span>`;
            const correctLabel = `${proto.transport}:${proto.port}`;
            const correctHTML = `<span class="net-combo"><span class="net-badge-inline ${proto.transport.toLowerCase()}">${proto.transport}</span><span class="net-port-inline">:${proto.port}</span></span>`;
            const errorType = pickTransportDistractor ? 'STEP1_ERROR' : 'STEP2_ERROR';

            return {
                domainId: 'network',
                level: 3,
                stepTag: 'STEP3_INTEGRATED',
                problemText: `${proto.name}(${proto.role}) [設定]`,
                blocks: makeBlocks('通信設定'),
                resultHTML: correctHTML,
                correctAnswerText: correctLabel,
                distractorType: errorType,
                choices: shuffle([
                    {
                        labelText: correctLabel,
                        html: correctHTML,
                        isCorrect: true,
                        errorType: null,
                        remediationLevel: null,
                        diagnosisReason: null
                    },
                    {
                        labelText: wrongLabel,
                        html: wrongHTML,
                        isCorrect: false,
                        errorType,
                        remediationLevel: pickTransportDistractor ? 1 : 2,
                        diagnosisReason: pickTransportDistractor
                            ? `ポート(${proto.port})は正解ですがTCP/UDPが逆です → Level 1へ`
                            : `転送方式(${proto.transport})は正解ですがポート番号が誤っています → Level 2へ`
                    }
                ]),
                explanation: `${proto.name}（${proto.role}）の正しい設定は ${proto.transport}:${proto.port}`
            };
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
