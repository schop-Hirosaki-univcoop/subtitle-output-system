// list-selection.js: 一覧（イベント・日程）の選択の決まりです（Vue も DOM も使わない）。
//
// 選択は1つの集合だけ：「選択中」（selectedId。サイドバーや次のステップが使う）と、足して選んだもの（batch）を合わせたもの。
// - 行を押す・↑↓ で動かす：その1件だけを選ぶ（batch を空にする）
// - チェック・Ctrl/⌘+クリック・Space：選択に足す／外す
// - 1件のときだけ、編集・削除・次へ進むができる。2件以上のときは一括の操作だけ

/**
 * 選ばれている id を、選択中を先頭にして返します。
 * @param {string} selectedId
 * @param {Iterable<string>} batch
 * @returns {string[]}
 */
export function selectionIds(selectedId, batch) {
  const ids = selectedId ? [selectedId] : [];
  for (const id of batch || []) {
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * 1件を選択に足す・外したあとの状態を返します。
 * - 何も選んでいないときに足すと、それが選択中になる
 * - 選択中を外すと、ほかに選んでいるもの（足した順の最初）が選択中になる。なければ何も選んでいない状態
 * @param {{ selectedId: string, batch: Iterable<string>, id: string, checked: boolean }} input
 * @returns {{ selectedId: string, batch: string[] }}
 */
export function toggleSelection({ selectedId, batch, id, checked }) {
  const rest = Array.from(batch || []).filter((item) => item && item !== selectedId);
  if (checked) {
    if (!selectedId) return { selectedId: id, batch: rest.filter((item) => item !== id) };
    if (id === selectedId || rest.includes(id)) return { selectedId, batch: rest };
    return { selectedId, batch: [...rest, id] };
  }
  if (id === selectedId) {
    return rest.length ? { selectedId: rest[0], batch: rest.slice(1) } : { selectedId: "", batch: [] };
  }
  return { selectedId, batch: rest.filter((item) => item !== id) };
}
