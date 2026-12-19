import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DISPLAY_SESSION_TTL_MS,
  buildDisplaySession,
  buildSessionHeartbeat,
  isExpiredSession,
  mergeSessionSnapshot,
  resolveChannelFromSession,
  buildPresencePayload,
  isPermissionDenied,
  createDisplaySessionController
} from "../scripts/display/display-session.js";

// --- 純粋な関数 -----------------------------------------------------------

test("buildDisplaySession・buildSessionHeartbeat: 期限は60秒後。日程が無ければ null", () => {
  const session = buildDisplaySession({ uid: "u1", sessionId: "s", now: 1000, eventId: "ev", scheduleId: "", displayKey: "key" });
  assert.equal(session.expiresAt, 1000 + DISPLAY_SESSION_TTL_MS);
  assert.equal(session.displayKey, "key");
  assert.equal(session.scheduleId, null);
  assert.equal(session.status, "active");
  assert.deepEqual(buildSessionHeartbeat({ now: 2000, eventId: "ev", scheduleId: "s1" }), {
    lastSeenAt: 2000,
    expiresAt: 2000 + DISPLAY_SESSION_TTL_MS,
    status: "active",
    eventId: "ev",
    scheduleId: "s1"
  });
});

test("isExpiredSession: 期限が過ぎたものだけ", () => {
  assert.equal(isExpiredSession({ expiresAt: 100 }, 100), true);
  assert.equal(isExpiredSession({ expiresAt: 101 }, 100), false);
  assert.equal(isExpiredSession({}, 100), false);
  assert.equal(isExpiredSession(null, 100), false);
});

test("mergeSessionSnapshot: イベントと日程は割り当てで補い、別の uid のセッションは使わない", () => {
  const merged = mergeSessionSnapshot(
    { sessionId: "old", extra: 1 },
    { uid: "u1", sessionId: "s", eventId: "", assignment: { eventId: "ev", scheduleId: "s1" } },
    "u1"
  );
  assert.equal(merged.eventId, "ev");
  assert.equal(merged.scheduleId, "s1");
  assert.equal(merged.sessionId, "s");
  assert.equal(merged.extra, 1);
  assert.equal(mergeSessionSnapshot(null, { uid: "u2" }, "u1"), null);
  assert.equal(mergeSessionSnapshot(null, null, "u1"), null);
});

test("resolveChannelFromSession: URL で指定したイベント・日程は変えない", () => {
  const session = { eventId: "ev", scheduleId: "", assignment: { eventId: "ev", scheduleId: "s2" } };
  // 指定なし: 割り当てに従う
  assert.deepEqual(
    resolveChannelFromSession(session, { eventPinned: false, schedulePinned: false, eventId: "", scheduleId: "" }),
    { eventId: "ev", scheduleId: "s2" }
  );
  // イベントだけ指定: 同じイベントなら日程は割り当てに従う
  assert.deepEqual(
    resolveChannelFromSession(session, { eventPinned: true, schedulePinned: false, eventId: "ev", scheduleId: "" }),
    { eventId: "ev", scheduleId: "s2" }
  );
  // 別のイベントの割り当ては無視する
  assert.equal(
    resolveChannelFromSession(session, { eventPinned: true, schedulePinned: false, eventId: "other", scheduleId: "" }),
    null
  );
  // 日程も指定: 変えない
  assert.equal(
    resolveChannelFromSession(session, { eventPinned: true, schedulePinned: true, eventId: "ev", scheduleId: "s1" }),
    null
  );
  assert.equal(resolveChannelFromSession({}, { eventPinned: false, schedulePinned: false, eventId: "", scheduleId: "" }), null);
});

test("buildPresencePayload: イベントはチャンネルのものを使い、空の値は書かない", () => {
  const payload = buildPresencePayload({
    uid: "u1",
    session: { sessionId: "s", scheduleId: "s1", assignment: { eventId: "ev2", scheduleId: "" } },
    active: true,
    reason: "heartbeat",
    now: 5,
    channel: { eventId: "ev", scheduleId: "" },
    serverTimestamp: "TS"
  });
  assert.equal(payload.eventId, "ev");
  assert.equal(payload.channelEventId, "ev");
  assert.equal(payload.assignmentEventId, "ev2");
  assert.equal("assignmentScheduleId" in payload, false);
  assert.equal("channelScheduleId" in payload, false);
  assert.equal(payload.status, "active");
  assert.equal(payload.lastSeenAt, "TS");
});

test("isPermissionDenied", () => {
  assert.equal(isPermissionDenied({ code: "PERMISSION_DENIED" }), true);
  assert.equal(isPermissionDenied(new Error("permission_denied at /x")), true);
  assert.equal(isPermissionDenied(new Error("network")), false);
});

// --- コントローラー（Firebase の代わりのメモリ上の DB） ----------------------

function createFakeDb(initial = {}) {
  const data = structuredClone(initial);
  const listeners = [];
  const split = (path) => path.split("/").filter(Boolean);
  const read = (path) => split(path).reduce((node, key) => (node == null ? undefined : node[key]), data);
  const write = (path, value) => {
    const keys = split(path);
    let node = data;
    keys.slice(0, -1).forEach((key) => {
      node[key] ||= {};
      node = node[key];
    });
    if (value === null) delete node[keys.at(-1)];
    else node[keys.at(-1)] = structuredClone(value);
  };
  const snapshot = (path) => {
    const value = read(path);
    return { exists: () => value !== undefined, val: () => (value === undefined ? null : structuredClone(value)) };
  };
  // Firebase と同じく、購読している場所の値が変わったときだけ知らせる
  const notify = () =>
    listeners.slice().forEach((entry) => {
      const current = JSON.stringify(read(entry.path) ?? null);
      if (current !== entry.last) {
        entry.last = current;
        entry.callback(snapshot(entry.path));
      }
    });
  const calls = [];
  const ops = {
    ref: (_db, path) => ({ path }),
    get: async ({ path }) => snapshot(path),
    set: async ({ path }, value) => {
      calls.push(["set", path]);
      write(path, value);
      notify();
    },
    update: async ({ path }, value) => {
      calls.push(["update", path]);
      // ルールと同じく、セッションは uid・sessionId・status が揃っていないと書けない
      if (path.includes("/sessions/") && read(path) === undefined && !("uid" in value && "sessionId" in value)) {
        const error = new Error("permission_denied");
        error.code = "PERMISSION_DENIED";
        throw error;
      }
      Object.entries(value).forEach(([key, child]) => write(`${path}/${key}`, child));
      notify();
    },
    remove: async ({ path }) => {
      calls.push(["remove", path]);
      write(path, null);
      notify();
    },
    onValue: ({ path }, callback) => {
      const entry = { path, callback, last: JSON.stringify(read(path) ?? null) };
      listeners.push(entry);
      callback(snapshot(path));
      return () => listeners.splice(listeners.indexOf(entry), 1);
    },
    onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} }),
    serverTimestamp: () => "TS"
  };
  return { data, ops, read, write, calls };
}

function createFakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    pending,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      pending.set(id, { fn, ms, repeat: false });
      return id;
    },
    clearTimeout: (id) => pending.delete(id),
    setInterval: (fn, ms) => {
      const id = nextId++;
      pending.set(id, { fn, ms, repeat: true });
      return id;
    },
    clearInterval: (id) => pending.delete(id),
    hasInterval: () => Array.from(pending.values()).some((timer) => timer.repeat)
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup({ initial = {}, channel = { eventId: "ev", scheduleId: "s1" }, renderRef = { path: "render/events/ev/s1/state" } } = {}) {
  const db = createFakeDb({ questionIntake: { events: { ev: { name: "イベント" } } }, ...initial });
  const timers = createFakeTimers();
  let clock = 1_000_000;
  let idCounter = 0;
  const logs = [];
  const sessions = [];
  const controller = createDisplaySessionController({
    database: {},
    auth: { currentUser: { uid: "u1", getIdToken: async () => "token", stsTokenManager: { expirationTime: clock + 3_600_000 } } },
    ops: db.ops,
    getChannel: () => channel,
    getRenderRef: () => renderRef,
    onSession: (session) => sessions.push(session),
    logger: {
      info: (...args) => logs.push(["info", ...args]),
      warn: (...args) => logs.push(["warn", ...args]),
      error: (...args) => logs.push(["error", ...args])
    },
    now: () => clock,
    randomId: () => `session-${++idCounter}`,
    timers
  });
  return { db, timers, controller, logs, sessions, advance: (ms) => (clock += ms) };
}

test("begin: セッションを作り、購読・在席・heartbeat を始める", async () => {
  const { db, controller, timers, sessions } = setup();
  await controller.begin();
  await flush();
  const session = db.read("render/events/ev/sessions/u1");
  assert.equal(session.sessionId, "session-1");
  assert.equal(session.eventId, "ev");
  assert.equal(session.scheduleId, "s1");
  assert.equal(controller.active, true);
  assert.equal(db.read("render/displayPresence/u1").sessionId, "session-1");
  assert.equal(timers.hasInterval(), true);
  assert.ok(sessions.length >= 1);
});

test("begin: 同時に呼んでも、セッションは1回だけ作る", async () => {
  const { db, controller } = setup();
  await Promise.all([controller.begin(), controller.begin()]);
  assert.equal(db.calls.filter(([op, path]) => op === "set" && path.includes("/sessions/")).length, 1);
});

test("begin: イベントが無いときはセッションを作らない", async () => {
  const { db, controller } = setup({ channel: { eventId: "", scheduleId: "" } });
  assert.equal(await controller.begin(), null);
  assert.equal(db.read("render/events"), undefined);
});

test("heartbeat: セッションの期限を延ばす（割り当てなど、ほかの項目は消さない）", async () => {
  const { db, controller, advance } = setup();
  await controller.begin();
  await flush();
  db.write("render/events/ev/sessions/u1/assignment", { eventId: "ev", scheduleId: "s1" });
  advance(20_000);
  await controller.heartbeat("interval");
  const session = db.read("render/events/ev/sessions/u1");
  assert.equal(session.expiresAt, 1_020_000 + DISPLAY_SESSION_TTL_MS);
  assert.deepEqual(session.assignment, { eventId: "ev", scheduleId: "s1" });
  assert.equal(session.sessionId, "session-1");
});

test("heartbeat: セッションの場所が消えていたら作り直す", async () => {
  const { db, controller } = setup();
  await controller.begin();
  await flush();
  db.write("render/events/ev/sessions/u1", null);
  await controller.heartbeat("interval");
  await flush();
  const session = db.read("render/events/ev/sessions/u1");
  assert.ok(session, "作り直されている");
  assert.equal(session.uid, "u1");
  assert.equal(controller.active, true);
});

test("heartbeat: イベントが削除されていたら、セッションを作り直さず heartbeat を止める", async () => {
  const { db, controller, timers, logs } = setup();
  await controller.begin();
  await flush();
  db.write("render/events/ev", null);
  db.write("questionIntake/events/ev", null);
  await controller.heartbeat("interval");
  await flush();
  assert.equal(db.read("render/events/ev"), undefined);
  assert.equal(controller.active, false);
  assert.equal(timers.hasInterval(), false);
  assert.ok(logs.some(([level, message]) => level === "error" && /no longer exists/.test(message)));
});

test("report: セッションが有効になるまで待ち、有効になったら最後の1件を書く", async () => {
  const { db, controller } = setup();
  await controller.report("showing", { nowShowing: { uid: "q1" } });
  await controller.report("visible", { nowShowing: { uid: "q1" } });
  await flush();
  await flush();
  const state = db.read("render/events/ev/s1/state");
  assert.equal(state.phase, "visible");
  assert.equal(db.calls.filter(([op, path]) => op === "update" && path.endsWith("/state")).length, 1);
});

test("report: 報告する場所（チャンネル）が無いときは何もしない", async () => {
  const { db, controller } = setup({ renderRef: null });
  await controller.begin();
  await flush();
  await controller.report("visible", {});
  assert.equal(db.calls.some(([op, path]) => op === "update" && path.endsWith("/state")), false);
});

test("reset: タイマーを止め、在席を消す", async () => {
  const { db, controller, timers } = setup();
  await controller.begin();
  await flush();
  controller.reset();
  await flush();
  assert.equal(timers.hasInterval(), false);
  assert.equal(db.read("render/displayPresence/u1"), undefined);
  assert.equal(controller.session, null);
  assert.equal(controller.active, false);
});
