// app-actions.js: events の画面の部品に渡す操作の入れ物です（provide / inject のキーごとに1つ）。
// EventsApp.vue が provide し、今の動き（scripts/events）を読み込んだあとで src/events/mount.js が中身を入れる。
// 部品は押されたときに操作を呼ぶので、描いた時点で中身が空でもよい。今の動きを移し終えたら、操作は状態のモジュールの関数になり、これはなくなる。
const holders = new Map();

/** そのキーの操作の入れ物（無ければ作る） */
export function actionsFor(key) {
  if (!holders.has(key)) {
    holders.set(key, {});
  }
  return holders.get(key);
}

/** そのキーの操作を入れる */
export function provideActions(key, actions) {
  Object.assign(actionsFor(key), actions);
}
