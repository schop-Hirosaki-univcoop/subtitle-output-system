// state-observer.js: 普通のオブジェクトのプロパティへの代入を検知します。
// OperatorApp は Vue の外で state を書き換えるため、画面（質問の一覧・バナー・操作のバー）が
// 読むプロパティだけを getter/setter に置き換え、代入されたら通知を受け取ります。
// 検知するのは代入だけで、代入された値の中身の書き換えは検知しません。
// 同じプロパティを、いくつもの見張りが同時に見張れます（見張りが全部外れたら、普通のプロパティに戻す）。

/** @type {WeakMap<object, Map<string, { value: any, listeners: Set<Function> }>>} */
const watched = new WeakMap();

/**
 * target の keys への代入を検知し、値が変わったときに onChange を呼びます。
 * @param {Record<string, any>} target
 * @param {string[]} keys
 * @param {(key: string, value: any, previous: any) => void} onChange
 * @returns {() => void} 見張りを外す関数
 */
export function observeProperties(target, keys, onChange) {
  if (!target || typeof target !== "object") {
    return () => {};
  }
  let entries = watched.get(target);
  if (!entries) {
    entries = new Map();
    watched.set(target, entries);
  }
  const installed = [];
  keys.forEach((key) => {
    let entry = entries.get(key);
    if (!entry) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      // ほかが付けた getter/setter を持つプロパティや、変更できないプロパティは対象にしません
      if (descriptor && (!descriptor.configurable || !("value" in descriptor))) {
        return;
      }
      entry = { value: descriptor ? descriptor.value : undefined, listeners: new Set() };
      entries.set(key, entry);
      const current = entry;
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: true,
        get() {
          return current.value;
        },
        set(next) {
          const previous = current.value;
          if (Object.is(previous, next)) return;
          current.value = next;
          [...current.listeners].forEach((listener) => listener(key, next, previous));
        }
      });
    }
    entry.listeners.add(onChange);
    installed.push(key);
  });

  return () => {
    installed.forEach((key) => {
      const entry = entries.get(key);
      if (!entry) return;
      entry.listeners.delete(onChange);
      if (entry.listeners.size > 0) return;
      entries.delete(key);
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: entry.value
      });
    });
    installed.length = 0;
  };
}
