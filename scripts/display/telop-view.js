// telop-view.js: ディスプレイの質問のテロップ（ラジオネーム・ジャンル・質問）の表示とアニメーションです。
// 何を出すかは now-showing.js が決め、ここは受け取った内容を画面に出すだけです。
// 表示の段階（showing → visible、hiding → hidden）は reportRender で報告します（display-session.js）。
// 質問文の行数と長体（display2.html では字の大きさ）は question-fit.js が決めます（文字を入れたとき・フォントが読めたとき・画面の大きさが変わったとき）。
import { createQuestionFitter, createLargeQuestionFitter } from "./question-fit.js";

/**
 * @param {{
 *   document: Document,
 *   applyRuby: (text: string) => string,
 *   reportRender: (phase: string, info?: Record<string, unknown>) => Promise<void>,
 *   logger: { info: Function, error: Function }
 * }} deps
 */
export function createTelopView({ document, applyRuby, reportRender, logger }) {
  const radioNameEl = document.getElementById("radio-name");
  const questionEl = document.getElementById("question");
  const questionTextEl = document.getElementById("question-text");
  const genrePanelEl = document.getElementById("genre-panel");
  const genreValueEl = document.getElementById("genre-label");
  const telopCanvas = document.getElementById("telop-canvas");
  const telopWrap = document.querySelector("#telop-canvas .telop-wrap");
  const nameTagEl = document.getElementById("name-tag");
  const window = document.defaultView;
  // display2.html（#telop-canvas に data-layout="large"）は、箱に収まるいちばん大きな字にする。display.html は行数と長体を決める
  const createFitter = telopCanvas.dataset.layout === "large" ? createLargeQuestionFitter : createQuestionFitter;
  const questionFitter = createFitter({ questionEl, textEl: questionTextEl });
  /** 質問文を入れて、行数と長体を決める */
  const setQuestion = (html) => {
    questionTextEl.innerHTML = html;
    questionFitter.fit();
  };
  // フォントが読めたあと・画面の大きさが変わったときは、測り直す
  document.fonts?.addEventListener?.("loadingdone", () => questionFitter.fit());
  if (typeof window.ResizeObserver === "function") {
    let lastWidth = 0;
    new window.ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width === lastWidth) return;
      lastWidth = width;
      questionFitter.fit();
    }).observe(telopCanvas);
  }

  // 初期状態は非表示に（データ到着まで）
  telopCanvas.classList.add("hidden");

  // 入場・退場の競合を防ぐトークン（後から来たものを優先）
  let __updateToken = 0;
  let __currentToken = 0;
  // 表示中の内容の切り替えの競合を防ぐトークン
  let updateToken = 0;
  let prevName = "";
  let prevQuestion = "";
  let prevGenre = "";
  let pendingClear = false;

  // 報告する nowShowing は uid だけ（質問の文などは questions から読める）
  const buildNowShowingPayload = (source = {}) => ({ uid: String(source?.uid || "").trim() });

  async function showTelop(next) {
    const token = ++__updateToken || 1;
    __currentToken = token;
    reportRender("showing", { nowShowing: buildNowShowingPayload(next) });
    try {
      if (__currentToken !== token) return;
      await flipResize(next);
      if (__currentToken !== token) return;
      await reportRender("visible", { nowShowing: buildNowShowingPayload(next) });
    } catch (e) {
      logger.error("Failed to show telop", e);
      await reportRender("error", { error: String((e && e.message) || e) });
      // 自動復帰：5秒後に hidden へ
      window.setTimeout(async () => {
        if (__currentToken === token) {
          try {
            await reportRender("hidden");
          } catch (_) {}
        }
      }, 5000);
      return;
    }
    // テキストは必ず可視状態に戻し、高さロックも解除してから入場
    ensureTextVisible();
    telopWrap.style.transform = "";
    telopWrap.style.transition = "";
    telopCanvas.classList.remove("hidden", "hide");
    void telopCanvas.offsetWidth; // アニメ再起動
    telopCanvas.classList.add("show");
  }

  async function hideTelop() {
    const token = ++__updateToken || 1;
    __currentToken = token;
    reportRender("hiding");
    try {
      if (__currentToken !== token) return;
      await buildOut();
      if (__currentToken !== token) return;
      // ビルドアウト完了時：中身もクリアしたいので nowShowing を null に
      await reportRender("hidden", { nowShowing: null });
    } catch (e) {
      logger.error("Failed to hide telop", e);
      await reportRender("error", { error: String((e && e.message) || e) });
      window.setTimeout(async () => {
        if (__currentToken === token) {
          try {
            await reportRender("hidden");
          } catch (_) {}
        }
      }, 5000);
    }
  }

  // 入退場アニメ終了時の後始末
  telopWrap?.addEventListener("animationend", (e) => {
    if (e.animationName === "telopIn") {
      // 入場アニメの transform をクリア（以降の FLIP と競合させない）
      telopCanvas.classList.remove("show");
    }
    if (e.animationName === "telopOut") {
      telopCanvas.classList.add("hidden");
      telopCanvas.classList.remove("hide");
      if (pendingClear) {
        radioNameEl.textContent = "";
        genreValueEl.textContent = "";
        genrePanelEl.classList.add("is-empty");
        setQuestion("");
        radioNameEl.classList.remove("no-label");
        prevName = "";
        prevQuestion = "";
        prevGenre = "";
        pendingClear = false;
      }
    }
  });

  // アニメの取りこぼし防止（animationend が飛ばなくても確実に進む）
  function fadeOut(el) {
    el.classList.remove("text-swap-in", "text-swap-out");
    void el.offsetWidth;
    el.classList.add("text-swap-out");
    return new Promise((resolve) => {
      const done = () => resolve();
      el.addEventListener("animationend", done, { once: true });
      window.setTimeout(done, 280); // フォールバック
    });
  }

  function fadeIn(el) {
    el.classList.remove("text-swap-out");
    void el.offsetWidth;
    el.classList.add("text-swap-in");
    const cleanup = () => el.classList.remove("text-swap-in");
    el.addEventListener("animationend", cleanup, { once: true });
    window.setTimeout(cleanup, 320); // フォールバック
  }

  // 強制的に可視へ戻す
  function ensureTextVisible() {
    [radioNameEl, genrePanelEl, questionEl].forEach((el) => {
      el.classList.remove("text-swap-out", "text-swap-in");
      el.style.opacity = "";
    });
  }

  // 退場アニメ（.hide を付けて telopOut の終了を待つ）
  function buildOut() {
    return new Promise((resolve) => {
      if (telopCanvas.classList.contains("hidden")) {
        resolve();
        return;
      }
      telopCanvas.classList.remove("show");
      void telopCanvas.offsetWidth; // reflow でアニメ再始動を安定化
      telopCanvas.classList.add("hide");

      let settled = false;
      const onEnd = (e) => {
        if (e.animationName !== "telopOut") return;
        telopWrap.removeEventListener("animationend", onEnd);
        settled = true;
        resolve();
      };
      telopWrap.addEventListener("animationend", onEnd);
      // フォールバック（アニメイベント取りこぼし対策）
      window.setTimeout(() => {
        if (!settled) {
          telopWrap.removeEventListener("animationend", onEnd);
          resolve();
        }
      }, 450);
    });
  }

  function applyTexts(next) {
    // ラベル制御 → テキストの順で（疑似要素の有無が高さに効くため）
    radioNameEl.classList.toggle("no-label", next.noLabel);
    radioNameEl.textContent = next.name || "";
    const genreText = (next.genre || "").trim();
    genreValueEl.textContent = genreText;
    genrePanelEl.classList.toggle("is-empty", !genreText);
    setQuestion(applyRuby(next.question || ""));
  }

  async function fontsReady() {
    if (!document.fonts) return;
    if (document.fonts.status === "loaded") return;
    await Promise.race([document.fonts.ready.catch(() => {}), new Promise((res) => window.setTimeout(res, 1500))]);
  }

  // FLIP：ラッパ（タブ＋本文）を scaleY、タブを scaleX で滑らかに補間
  function flipResize(next) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const firstH = telopWrap.offsetHeight | 0;
    const firstW = nameTagEl.offsetWidth | 0;
    applyTexts(next); // 先に最終内容へ（レイアウト確定）
    void telopWrap.offsetHeight;
    const lastH = telopWrap.offsetHeight | 0;
    const lastW = nameTagEl.offsetWidth | 0;

    const doH = !!firstH && !!lastH && Math.abs(lastH - firstH) >= 2;
    const doW = !!firstW && !!lastW && Math.abs(lastW - firstW) >= 2;
    if (reduce || (!doH && !doW)) return Promise.resolve();

    if (doH) {
      telopWrap.style.transition = "none";
      telopWrap.style.transform = `scaleY(${firstH / lastH})`;
    }
    if (doW) {
      nameTagEl.style.transition = "none";
      nameTagEl.style.transform = `scaleX(${firstW / lastW})`;
    }
    // transform を同フレーム適用（チラつき防止）
    void window.getComputedStyle(telopWrap).transform;
    void window.getComputedStyle(nameTagEl).transform;

    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const tr = "transform var(--dur-flip) var(--ease-flip)";
          let pending = 0;
          const cleanup = () => {
            if (doH) {
              telopWrap.style.transition = "";
              telopWrap.style.transform = "";
            }
            if (doW) {
              nameTagEl.style.transition = "";
              nameTagEl.style.transform = "";
            }
            resolve();
          };
          const done = () => {
            if (--pending <= 0) cleanup();
          };
          if (doH) {
            pending++;
            telopWrap.style.transition = tr;
            telopWrap.style.transform = "scaleY(1)";
            telopWrap.addEventListener("transitionend", done, { once: true });
          }
          if (doW) {
            pending++;
            nameTagEl.style.transition = tr;
            nameTagEl.style.transform = "scaleX(1)";
            nameTagEl.addEventListener("transitionend", done, { once: true });
          }
          window.setTimeout(cleanup, 450); // フォールバック
        });
      });
    });
  }

  /**
   * テロップに内容を出します（now-showing.js の resolveTelopContent の結果）。
   * 質問が無ければ退場し、表示中なら変わった部分だけを入れ替えます。
   */
  function render(content) {
    const { uid, name, question, genre, noLabel, hasQuestion } = content;
    if (!hasQuestion) {
      logger.info("Received nowShowing clear request", { previousName: prevName || null });
      // 非表示へ（座布団ごと退場）…中身は退場完了後に消す
      pendingClear = true;
      hideTelop();
      return;
    }
    logger.info("Received nowShowing payload", { uid: uid || null, pickup: content.pickup, name, hasGenre: !!genre });
    // 前回値との差分を把握して、必要な DOM だけを入れ替える
    const nameChanged = name !== prevName.trim();
    const qChanged = question !== prevQuestion.trim();
    const prevGenreTrim = prevGenre.trim();
    const genreChanged = genre !== prevGenreTrim;
    const labelChanged = radioNameEl.classList.contains("no-label") !== noLabel;
    const nameOrLabelChanged = nameChanged || labelChanged;
    const hadGenre = prevGenreTrim.length > 0;
    const hasGenre = genre.length > 0;
    const myToken = ++updateToken; // 後着優先
    const next = { name, question, genre, noLabel, uid };
    // 次の質問が来たら、退場のあとで中身を消さない
    pendingClear = false;

    // 非表示か退場の途中（送出クリアの直後）なら、入場からやり直す
    // （退場の途中に入れ替えると、退場の終わりで非表示になり、次の質問が出ないため）
    if (telopCanvas.classList.contains("hidden") || telopCanvas.classList.contains("hide")) {
      // 本文を先に入れてから入場（入場はクラスで実施）
      radioNameEl.textContent = name;
      genreValueEl.textContent = genre;
      genrePanelEl.classList.toggle("is-empty", !genre);
      setQuestion(applyRuby(question));
      radioNameEl.classList.toggle("no-label", noLabel);
      showTelop(next);
    } else {
      // 表示中：変化した要素を同時にフェードアウト
      const outs = [];
      if (nameOrLabelChanged) outs.push(fadeOut(radioNameEl));
      if (genreChanged && hadGenre) outs.push(fadeOut(genrePanelEl));
      if (qChanged) outs.push(fadeOut(questionEl));
      if (outs.length) {
        Promise.all(outs).then(async () => {
          if (myToken !== updateToken) return; // レース対策
          reportRender("showing", { nowShowing: buildNowShowingPayload({ uid }) });
          await fontsReady();
          await flipResize(next); // サイズ補間（座布団も滑らか）
          if (myToken !== updateToken) return; // レース対策
          // テキストはクロスフェードで復帰
          if (nameOrLabelChanged) fadeIn(radioNameEl);
          if (genreChanged && hasGenre) fadeIn(genrePanelEl);
          if (qChanged) fadeIn(questionEl);
          ensureTextVisible();
          reportRender("visible", { nowShowing: buildNowShowingPayload({ uid }) });
        });
      } else {
        // 変更なしでも不可視が残っていたら強制復帰
        ensureTextVisible();
      }
    }
    prevName = name;
    prevQuestion = question;
    prevGenre = genre;
  }

  return { render };
}
