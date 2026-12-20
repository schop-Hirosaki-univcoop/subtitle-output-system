// question-fit.js: ディスプレイの質問文の行数と長体（横の縮め）を決めます。
// 行の区切りは CSS（word-break: auto-phrase。文節で改行する）に任せ、ここは「何行で、横を何割に縮めるか」だけを決める。
// 縮めは CSS の scaleX で行い、文字は「枠の幅 ÷ 縮める割合」の幅で組む（縮めたあとで枠に収まる）。

/**
 * 決まり（上から順に試す）
 * 1. 縮めずに1行に収まる → そのまま
 * 2. 横 90% 以上に縮めれば1行に収まる → 1行で縮める
 * 3. 縮めずに2行に収まる → 2行
 * 4. 2行に収まるまで縮める（75% まで）
 * 5. それでも収まらなければ3行（3行に収まるいちばん縮めない割合。75% まで）
 * 質問は60文字までなので、3行・75% で収まらないことはまず無い。そのときは 75% のまま行を増やす。
 */
export const QUESTION_FIT_RULES = Object.freeze({
  singleLineMinScale: 0.9,
  minScale: 0.75,
  maxLines: 2,
  overflowLines: 3
});

/**
 * 行数と縮める割合を決めます（DOM を使わない）。
 * @param {{
 *   naturalWidth: number,           // 縮めずに1行で組んだときの幅
 *   availableWidth: number,         // 質問文に使える幅
 *   linesAt: (scale: number) => number, // 幅 availableWidth / scale で組んだときの行数
 *   rules?: typeof QUESTION_FIT_RULES,
 *   precision?: number
 * }} input
 * @returns {{ scale: number, lines: number }}
 */
export function chooseQuestionFit({ naturalWidth, availableWidth, linesAt, rules = QUESTION_FIT_RULES, precision = 0.005 }) {
  if (!(availableWidth > 0) || !(naturalWidth > 0)) return { scale: 1, lines: 1 };
  const singleLineScale = availableWidth / naturalWidth;
  if (singleLineScale >= 1) return { scale: 1, lines: 1 };
  if (singleLineScale >= rules.singleLineMinScale) {
    return { scale: Math.floor(singleLineScale * 1000) / 1000, lines: 1 };
  }
  for (const limit of [rules.maxLines, rules.overflowLines]) {
    const linesAtFull = linesAt(1);
    if (linesAtFull <= limit) return { scale: 1, lines: linesAtFull };
    if (linesAt(rules.minScale) > limit) continue;
    // limit 行に収まる、いちばん縮めない割合を二分探索で探す（縮めるほど1行に入る文字が増え、行は減る）
    let fits = rules.minScale;
    let tooWide = 1;
    while (tooWide - fits > precision) {
      const mid = (fits + tooWide) / 2;
      if (linesAt(mid) <= limit) fits = mid;
      else tooWide = mid;
    }
    const scale = Math.floor(fits * 1000) / 1000;
    return { scale, lines: linesAt(scale) };
  }
  return { scale: rules.minScale, lines: linesAt(rules.minScale) };
}

/**
 * 組んだ文字の行数を数えます。ルビは行を高くするので、高さではなく文字の行の箱で数える（ルビの箱は小さいので除く）。
 * @param {HTMLElement} textEl
 */
export function countRenderedLines(textEl) {
  const doc = textEl.ownerDocument;
  const fontSize = parseFloat(doc.defaultView.getComputedStyle(textEl).fontSize) || 16;
  const range = doc.createRange();
  range.selectNodeContents(textEl);
  const tops = [];
  for (const rect of range.getClientRects()) {
    if (rect.width < 1 || rect.height < fontSize * 0.6) continue;
    if (!tops.some((top) => Math.abs(top - rect.top) < fontSize * 0.5)) tops.push(rect.top);
  }
  return Math.max(1, tops.length);
}

/**
 * 質問文の枠（#question）と文字（#question-text）に、決めた行数と縮めを当てます。
 * CSS の変数を3つ書くだけで、形は display.html の CSS が決める：
 *   --q-scale：横の縮め、--q-text-width：文字を組む幅、--q-box-width：枠の幅（縮めたあとの見た目の幅）
 * @param {{ questionEl: HTMLElement, textEl: HTMLElement }} els
 */
export function createQuestionFitter({ questionEl, textEl }) {
  const view = questionEl.ownerDocument.defaultView;
  const set = (name, value) => questionEl.style.setProperty(name, value);
  const clear = () => ["--q-scale", "--q-text-width", "--q-box-width"].forEach((name) => questionEl.style.removeProperty(name));

  function fit() {
    if (!textEl.textContent.trim()) {
      clear();
      return { scale: 1, lines: 0 };
    }
    // 使える幅：枠を列いっぱいに広げて測る（padding は除く）。
    // 100% だと padding のぶん列からはみ出し、ジャンルの列が細くなるので、fill-available（今までの fit-content と同じ幅）で測る
    set("--q-scale", "1");
    set("--q-box-width", "-webkit-fill-available");
    set("--q-text-width", "100%");
    const paddingLeft = parseFloat(view.getComputedStyle(questionEl).paddingLeft) || 0;
    // 小数まで測って切り捨てる。枠が 1px でも列より広いと、ジャンルの列が細くなって「ジャンル」が折り返す
    const availableWidth = Math.floor(questionEl.getBoundingClientRect().width - paddingLeft);
    // 縮めずに1行で組んだ幅
    set("--q-text-width", "max-content");
    const naturalWidth = textEl.getBoundingClientRect().width;
    const linesAt = (scale) => {
      set("--q-text-width", `${availableWidth / scale}px`);
      return countRenderedLines(textEl);
    };
    const result = chooseQuestionFit({ naturalWidth, availableWidth, linesAt });
    const { scale, lines } = result;
    if (lines === 1) {
      // 1行：文字は折り返さないよう 1px 余裕を持たせて組み、枠は縮めたあとの幅（使える幅を超えない）
      set("--q-text-width", `${Math.ceil(naturalWidth) + 1}px`);
      set("--q-box-width", `${Math.min(availableWidth, Math.ceil(naturalWidth * scale))}px`);
    } else {
      set("--q-text-width", `${availableWidth / scale}px`);
      set("--q-box-width", `${availableWidth}px`);
    }
    set("--q-scale", String(scale));
    return result;
  }

  return { fit };
}

// --- display2.html（質問を大きく出す版）：箱に収まる、いちばん大きな字にする ---

/**
 * 字の大きさの範囲（画面の幅に対する vw）。いちばん大きいときは今の display.html の 1.35 倍（セーフエリアに 17.5 文字）、
 * いちばん小さいときは display.html と同じ（23.7 文字）。それでも収まらなければ、いちばん小さい字のまま（箱の外は隠す）。
 */
export const LARGE_QUESTION_RULES = Object.freeze({
  maxSize: 90 / 17.5,
  minSize: 90 / 23.7
});

/**
 * 箱に収まる、いちばん大きな字の大きさ（vw）を、二分探索で決めます（DOM を使わない）。
 * 大きくするほど行が増えて高くなるので、「収まる」は大きさについて単調。
 * @param {{ fitsAt: (size: number) => boolean, rules?: typeof LARGE_QUESTION_RULES, precision?: number }} input
 * @returns {number}
 */
export function chooseLargeQuestionSize({ fitsAt, rules = LARGE_QUESTION_RULES, precision = 0.02 }) {
  if (fitsAt(rules.maxSize)) return rules.maxSize;
  if (!fitsAt(rules.minSize)) return rules.minSize;
  let fits = rules.minSize;
  let tooBig = rules.maxSize;
  while (tooBig - fits > precision) {
    const mid = (fits + tooBig) / 2;
    if (fitsAt(mid)) fits = mid;
    else tooBig = mid;
  }
  return Math.floor(fits * 100) / 100;
}

/**
 * display2.html の質問文（#question）に、箱に収まるいちばん大きな字の大きさを当てます。
 * CSS の変数 --q-font-size を書くだけで、形は display2.css が決める（#question は残りの高さいっぱいの枠）。
 * @param {{ questionEl: HTMLElement, textEl: HTMLElement }} els
 */
export function createLargeQuestionFitter({ questionEl, textEl }) {
  function fit() {
    if (!textEl.textContent.trim()) {
      questionEl.style.removeProperty("--q-font-size");
      return { size: 0 };
    }
    const fitsAt = (size) => {
      questionEl.style.setProperty("--q-font-size", `${size}vw`);
      return textEl.offsetHeight <= questionEl.clientHeight;
    };
    const size = chooseLargeQuestionSize({ fitsAt });
    questionEl.style.setProperty("--q-font-size", `${size}vw`);
    return { size };
  }
  return { fit };
}
