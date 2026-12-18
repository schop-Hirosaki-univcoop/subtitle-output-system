// state-observer.js: 普通のオブジェクトのプロパティへの代入を検知します。
// OperatorApp は Vue の外で state を書き換えるため、質問一覧（QuestionList.vue）が
// 読むプロパティだけを getter/setter に置き換え、代入されたら通知を受け取ります。
// 検知するのは代入だけで、代入された値の中身の書き換えは検知しません。

/**
 * target の keys への代入を検知し、値が変わったときに onChange を呼びます。
 * @param {Record<string, any>} target
 * @param {string[]} keys
 * @param {(key: string, value: any, previous: any) => void} onChange
 * @returns {() => void} 元の普通のプロパティに戻す関数
 */
export function observeProperties(target, keys, onChange) {
  if (!target || typeof target !== "object") {
    return () => {};
  }
  const values = new Map();
  const installed = [];
  keys.forEach((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    // getter/setter を持つプロパティや変更できないプロパティは対象にしません
    if (descriptor && (!descriptor.configurable || !("value" in descriptor))) {
      return;
    }
    values.set(key, descriptor ? descriptor.value : undefined);
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get() {
        return values.get(key);
      },
      set(next) {
        const previous = values.get(key);
        if (Object.is(previous, next)) return;
        values.set(key, next);
        onChange(key, next, previous);
      }
    });
    installed.push(key);
  });

  return () => {
    installed.forEach((key) => {
      Object.defineProperty(target, key, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: values.get(key)
      });
    });
    installed.length = 0;
  };
}
