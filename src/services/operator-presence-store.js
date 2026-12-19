// operator-presence-store.js: オペレーターの在席（operatorPresence/{eventId}）を、画面の中で1つの購読にまとめます。
//
// イベント管理画面（競合のダイアログ・自分の在席の書き込み）とテロップ操作画面（バナー・自分の在席）は、
// 同じイベントの在席を使う。以前はそれぞれが購読していて、同じ変更を2回受け、2回読み取っていた。
// ここでイベントごとに1つだけ購読し、届いた中身（読み取った値）を見ている人みんなに渡す。
// 見ている人がいなくなったら購読をやめる。

// 中身はみんなで共有するので、1人が書き換えてほかの人の見え方が変わらないように凍らせる（在席1件ずつまで）
function freezeEntries(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  Object.values(source).forEach((entry) => {
    if (entry && typeof entry === "object") Object.freeze(entry);
  });
  return Object.freeze(source);
}

/**
 * @param {{ subscribe: (eventId: string, onValue: (raw: Record<string, object>) => void, onError: (error: unknown) => void) => () => void }} options
 */
export function createOperatorPresenceStore({ subscribe }) {
  /** @type {Map<string, { stop: () => void, listeners: Set<Function>, raw: Record<string, object> | undefined }>} */
  const feeds = new Map();

  return {
    /**
     * イベントの在席を見ます。すでに届いている中身があれば、すぐに1回渡します。
     * @param {string} eventId
     * @param {(raw: Record<string, object>) => void} listener 中身はほかの人と共有するので書き換えない
     * @param {(error: unknown) => void} [onError]
     * @returns {() => void} 見るのをやめる
     */
    watch(eventId, listener, onError = () => {}) {
      const key = String(eventId || "").trim();
      if (!key || typeof listener !== "function") {
        return () => {};
      }
      let feed = feeds.get(key);
      if (!feed) {
        feed = { stop: () => {}, listeners: new Set(), raw: undefined };
        feeds.set(key, feed);
        const current = feed;
        current.stop = subscribe(
          key,
          (raw) => {
            current.raw = freezeEntries(raw);
            Array.from(current.listeners).forEach((entry) => entry.listener(current.raw));
          },
          (error) => Array.from(current.listeners).forEach((entry) => entry.onError(error))
        );
      }
      const entry = { listener, onError };
      feed.listeners.add(entry);
      if (feed.raw !== undefined) {
        listener(feed.raw);
      }
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        const target = feeds.get(key);
        if (!target) return;
        target.listeners.delete(entry);
        if (target.listeners.size === 0) {
          target.stop();
          feeds.delete(key);
        }
      };
    },
    /** 今購読しているイベントの数（確かめる用） */
    get size() {
      return feeds.size;
    }
  };
}
