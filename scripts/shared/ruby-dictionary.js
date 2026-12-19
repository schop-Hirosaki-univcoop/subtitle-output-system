// ruby-dictionary.js: ルビ辞書（dictionary）の読み方と、テキストへのルビの付け方をまとめています。
// オペレーター画面のプレビューとディスプレイの表示は、必ずこの関数を使ってください
// （以前は別々に書かれていて、同じ語が複数あるときに、プレビューと表示で違うルビになっていました）。

/**
 * enabled の値を真偽に直します（文字列の "false" と数値の 0 は無効）。
 * @param {unknown} value
 * @returns {boolean}
 */
function toEnabled(value) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return value.trim().toLowerCase() !== "false";
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  return true;
}

/**
 * dictionary の中身を、語ごとに1件の一覧にします。
 * 同じ語が複数あるときは、有効なものを優先し、どちらも同じなら後のもの（新しいもの）を使います。
 * @param {unknown} data dictionary の値（オブジェクトまたは配列）
 * @returns {Array<{ uid: string, term: string, ruby: string, enabled: boolean }>}
 */
export function normalizeDictionaryEntries(data) {
  const list = Array.isArray(data) ? data : data && typeof data === "object" ? Object.values(data) : [];
  const seenUids = new Set();
  const entriesByTerm = new Map();
  list.forEach((item) => {
    const term = String(item?.term ?? "").trim();
    const ruby = String(item?.ruby ?? "").trim();
    if (!term || !ruby) {
      return;
    }
    const rawUid = item?.uid ?? item?.UID ?? item?.id ?? item?.Id ?? item?.ID;
    const uid = String(rawUid ?? "").trim() || `${term}::${ruby}`;
    if (seenUids.has(uid)) {
      return;
    }
    seenUids.add(uid);
    const entry = { uid, term, ruby, enabled: toEnabled(item?.enabled) };
    const existing = entriesByTerm.get(term);
    if (!existing || !existing.enabled || entry.enabled) {
      entriesByTerm.set(term, entry);
    }
  });
  return Array.from(entriesByTerm.values());
}

/**
 * 辞書の一覧に出す順：長い語から（同じ長さならルビの長いものから、それも同じなら五十音順）。
 * @template {{ term: string, ruby: string }} T
 * @param {T[]} entries
 * @returns {T[]}
 */
export function sortDictionaryEntries(entries) {
  return [...entries].sort(
    (a, b) => b.term.length - a.term.length || b.ruby.length - a.ruby.length || a.term.localeCompare(b.term, "ja")
  );
}

/**
 * ルビを付けるのに使う語の一覧（有効なものだけ、長い語から順）。
 * @param {unknown} data dictionary の値、または normalizeDictionaryEntries の結果
 * @returns {Array<{ term: string, ruby: string }>}
 */
export function selectRubyEntries(data) {
  return normalizeDictionaryEntries(data)
    .filter((entry) => entry.enabled)
    .map(({ term, ruby }) => ({ term, ruby }))
    .sort((a, b) => b.term.length - a.term.length);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * テキストを、ルビの付かない部分と付く部分に分けます。長い語を優先して当てはめます。
 * @param {unknown} text
 * @param {Array<{ term: string, ruby: string }>} entries selectRubyEntries の結果
 * @returns {Array<{ text: string, ruby?: string }>}
 */
export function splitRubySegments(text, entries = []) {
  const value = String(text ?? "");
  if (!value) {
    return [];
  }
  const rubyByTerm = new Map();
  [...(Array.isArray(entries) ? entries : [])]
    .filter((entry) => entry && entry.term && entry.ruby)
    .sort((a, b) => b.term.length - a.term.length)
    .forEach((entry) => {
      if (!rubyByTerm.has(entry.term)) {
        rubyByTerm.set(entry.term, entry.ruby);
      }
    });
  if (!rubyByTerm.size) {
    return [{ text: value }];
  }
  const pattern = new RegExp(Array.from(rubyByTerm.keys(), escapeRegExp).join("|"), "g");
  const segments = [];
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: value.slice(lastIndex, match.index) });
    }
    segments.push({ text: match[0], ruby: rubyByTerm.get(match[0]) });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < value.length) {
    segments.push({ text: value.slice(lastIndex) });
  }
  return segments;
}

/**
 * HTML の本文として安全な文字列にします（innerHTML がテキストを書き出すときと同じ置き換え）。
 * @param {string} value
 * @returns {string}
 */
function escapeTextHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");
}

/**
 * テキストにルビ（<ruby>語<rt>読み</rt></ruby>）を付けた HTML を返します。テキストはエスケープします。
 * @param {unknown} text
 * @param {Array<{ term: string, ruby: string }>} entries selectRubyEntries の結果
 * @returns {string}
 */
export function renderRubyHtml(text, entries = []) {
  return splitRubySegments(text, entries)
    .map((segment) =>
      segment.ruby
        ? `<ruby>${escapeTextHtml(segment.text)}<rt>${escapeTextHtml(segment.ruby)}</rt></ruby>`
        : escapeTextHtml(segment.text)
    )
    .join("");
}
