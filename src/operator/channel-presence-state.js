// channel-presence-state.js: オペレーター画面のバナーの「オペレーターの選択状況」（ChannelPresenceList.vue）の状態です。
// 在席の購読は scripts/operator が行い、scripts/operator/ui-renderer.js の renderChannelPresenceList がここに中身を入れます。
// 日程ごとのまとめ方は下の関数で決める（Vue も DOM も使わない）。
import { reactive } from "vue";
import { readPresenceEntry } from "../../scripts/shared/presence-keys.js";
import { ensureString } from "../../scripts/shared/text.js";

export const channelPresenceState = reactive({
  /** @type {Array<{key:string, label:string, active:boolean, members:Array<{key:string, name:string, isSelf:boolean}>}>} */
  groups: []
});

/**
 * 在席を、日程ごとにまとめて日程の名前の順に並べます。
 * @param {object} options
 * @param {Iterable<[string, any]>} options.presence 在席（[entryId, 中身] の並び。Map をそのまま渡せる）
 * @param {string} options.eventId 開いているイベント（違うイベントの在席は除く）
 * @param {string} [options.selfUid] 自分の uid
 * @param {string} [options.currentKey] 自分が開いている日程のキー（その日程を目立たせる）
 * @param {(scheduleKey:string, label:string, scheduleId:string) => string} options.resolveLabel 日程の名前を出す
 */
export function buildChannelPresenceGroups({
  presence,
  eventId,
  selfUid = "",
  currentKey = "",
  resolveLabel
}) {
  const targetEventId = ensureString(eventId);
  if (!targetEventId || !presence) {
    return [];
  }
  const groups = new Map();
  for (const [entryId, value] of presence) {
    if (!value) continue;
    const entry = readPresenceEntry(targetEventId, entryId, value);
    if (entry.eventId && entry.eventId !== targetEventId) continue;
    const key = entry.scheduleKey;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: ensureString(resolveLabel(key, entry.scheduleLabel, entry.scheduleId)) || "未選択",
        active: Boolean(key && key === ensureString(currentKey)),
        members: []
      });
    }
    groups.get(key).members.push({
      key: entry.entryId || entry.uid,
      name: entry.displayName || "—",
      isSelf: Boolean(entry.uid && entry.uid === ensureString(selfUid))
    });
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "ja"));
}
