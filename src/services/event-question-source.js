// event-question-source.js: 選んでいるイベントの質問だけを購読します。
//
// 質問は questions/normal/{uid} に、投稿したリンクの token を持って置かれている（イベントごとには分かれていない）。
// token は questionIntake/tokens/{token} に eventId・scheduleId を持つ。そこで、
//   1. token を eventId で絞って購読し（そのイベントのリンクだけ）、
//   2. その token ごとに、質問を token で絞って購読する。
// Pick Up Question（questions/pickup）はイベントをまたいで使うので、丸ごと購読する。
// 以前は questions と questionIntake/tokens を丸ごと購読していて、過去のイベントの分も含めて、
// どの変更でも全件を読み直していた。

/**
 * @typedef {{
 *   ref: Function, query: Function, orderByChild: Function, equalTo: Function, onValue: Function
 * }} DatabaseOps
 * @typedef {{ eventId: string, scheduleId: string }} TokenInfo
 * @typedef {{
 *   eventId: string,
 *   normal: Record<string, object>,
 *   pickup: Record<string, object>,
 *   tokens: Map<string, TokenInfo>
 * }} EventQuestions
 */

/**
 * @param {{
 *   database: unknown,
 *   ops: DatabaseOps,
 *   paths: { tokens: string, normal: string, pickup: string },
 *   onChange: (questions: EventQuestions) => void,
 *   onPickup?: (pickup: Record<string, object>) => void,
 *   onPickupError?: (error: unknown) => void,
 *   schedule?: (callback: () => void) => void
 * }} options
 */
export function createEventQuestionSource({
  database,
  ops,
  paths,
  onChange,
  onPickup = () => {},
  onPickupError = () => {},
  schedule = queueMicrotask
}) {
  let eventId = "";
  let stopTokens = null;
  let stopPickup = null;
  /** @type {Map<string, TokenInfo>} */
  let tokens = new Map();
  /** token ごとの購読の解除と、その token の質問 */
  const byToken = new Map();
  let pickup = {};
  let queued = false;

  const emit = () => {
    if (queued) return;
    queued = true;
    schedule(() => {
      queued = false;
      const normal = {};
      byToken.forEach(({ questions }) => Object.assign(normal, questions));
      onChange({ eventId, normal, pickup, tokens: new Map(tokens) });
    });
  };

  const unsubscribeToken = (token) => {
    const entry = byToken.get(token);
    if (entry) entry.stop();
    byToken.delete(token);
  };

  const subscribeToken = (token) => {
    const entry = { stop: () => {}, questions: {} };
    byToken.set(token, entry);
    const tokenQuery = ops.query(ops.ref(database, paths.normal), ops.orderByChild("token"), ops.equalTo(token));
    entry.stop = ops.onValue(tokenQuery, (snapshot) => {
      if (byToken.get(token) !== entry) return;
      const value = snapshot.val();
      entry.questions = value && typeof value === "object" ? value : {};
      emit();
    });
  };

  const applyTokens = (value, forEventId) => {
    if (forEventId !== eventId) return;
    const next = new Map();
    Object.entries(value && typeof value === "object" ? value : {}).forEach(([token, record]) => {
      if (!token || !record || typeof record !== "object") return;
      // 絞り込みは eventId で済んでいるが、念のため確かめる
      if (String(record.eventId || "").trim() !== forEventId) return;
      next.set(token, { eventId: forEventId, scheduleId: String(record.scheduleId || "").trim() });
    });
    Array.from(byToken.keys()).forEach((token) => {
      if (!next.has(token)) unsubscribeToken(token);
    });
    next.forEach((_, token) => {
      if (!byToken.has(token)) subscribeToken(token);
    });
    tokens = next;
    emit();
  };

  const stopEvent = () => {
    if (typeof stopTokens === "function") stopTokens();
    stopTokens = null;
    Array.from(byToken.keys()).forEach(unsubscribeToken);
    tokens = new Map();
  };

  return {
    /**
     * 購読するイベントを決めます。同じイベントなら何もしません（空ならイベントの質問は購読しない）。
     * @param {string} nextEventId
     */
    setEvent(nextEventId) {
      const normalized = String(nextEventId || "").trim();
      if (!stopPickup) {
        // Pick Up Question のパネルも、この購読の結果を使う（onPickup。同じ場所を2回購読しない）
        stopPickup = ops.onValue(
          ops.ref(database, paths.pickup),
          (snapshot) => {
            const value = snapshot.val();
            pickup = value && typeof value === "object" ? value : {};
            onPickup(pickup);
            emit();
          },
          (error) => onPickupError(error)
        );
      }
      if (normalized === eventId && (stopTokens || !normalized)) return;
      stopEvent();
      eventId = normalized;
      if (eventId) {
        const forEventId = eventId;
        const tokensQuery = ops.query(ops.ref(database, paths.tokens), ops.orderByChild("eventId"), ops.equalTo(forEventId));
        stopTokens = ops.onValue(tokensQuery, (snapshot) => applyTokens(snapshot.val(), forEventId));
      }
      emit();
    },
    /** すべての購読をやめます（ログアウトのとき）。 */
    stop() {
      stopEvent();
      if (typeof stopPickup === "function") stopPickup();
      stopPickup = null;
      eventId = "";
      pickup = {};
    },
    /** いま購読している token の数（確かめる用） */
    get tokenCount() {
      return byToken.size;
    }
  };
}
