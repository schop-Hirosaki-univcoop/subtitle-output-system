// gas-actions.js: 画面が GAS（code.gs の doPost）に頼む action の名前です。画面からは、この名前だけを使う。
// code.gs の switch (action) の case と同じものであることを、tests/gas-actions.test.mjs が確かめる。
export const GAS_ACTIONS = Object.freeze({
  /** 利用できるアカウントか確かめ、管理者（admins/{uid}）を付ける。ログインのたびに呼ぶ */
  ENSURE_ADMIN: "ensureAdmin",
  /** ディスプレイの日程を設定し、つながっているディスプレイを承認する */
  LOCK_DISPLAY_SCHEDULE: "lockDisplaySchedule",
  /** 操作ログ（スプレッドシート）に1行書く */
  LOG_ACTION: "logAction",
  /** DB をスプレッドシートにバックアップする */
  BACKUP_REALTIME_DATABASE: "backupRealtimeDatabase",
  /** スプレッドシートのバックアップから DB を戻す（SUPER_ADMIN_EMAILS の人だけ） */
  RESTORE_REALTIME_DATABASE: "restoreRealtimeDatabase"
});
