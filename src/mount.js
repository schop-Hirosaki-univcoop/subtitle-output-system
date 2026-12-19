// mount.js: Vue の部品を、ページの決まった場所にマウントする共通の手順です。
// テロップ操作のマウントは src/operator/mount.js にまとめる（どの部品をどこに置き、どの操作を渡すか）。events の画面は EventsApp.vue の中に部品を置く。
import { createApp } from "vue";

/**
 * 部品を、id の要素の中にマウントします。
 * @param {Document} doc
 * @param {string} id マウント先の要素の id
 * @param {import('vue').Component} component
 * @param {Array<[symbol, unknown]>} [provides] 部品に渡す操作（inject のキーと中身）
 * @returns {import('vue').App | null} マウント先が無ければ null
 */
export function mountAt(doc, id, component, provides = []) {
  const container = doc.getElementById(id);
  if (!container) {
    console.warn(`[Vue] マウント先（#${id}）が見つかりません`);
    return null;
  }
  const vueApp = createApp(component);
  provides.forEach(([key, value]) => vueApp.provide(key, value));
  vueApp.mount(container);
  return vueApp;
}

/**
 * [id, 部品] の並びを、同じ操作を渡してマウントします。
 * @returns {import('vue').App[]}
 */
export function mountAll(doc, mounts, provides = []) {
  return mounts.map(([id, component]) => mountAt(doc, id, component, provides)).filter(Boolean);
}
