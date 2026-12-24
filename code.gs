// code.gs: Google Apps Script上でSpreadsheetやFirebase連携を行うサーバー側スクリプトのエントリーです。

// === WebアプリのGETリクエスト入口 ==========================
// 通常はこのWebアプリはGETアクセスを想定しておらず、
// 405相当のレスポンスを返すだけ。
/**
 * WebAppとしてアクセスされた際に応答を生成するエントリポイント。
 * GETリクエストには405相当のJSONレスポンスを返します。
 * （以前は参加者メールのプレビューなどを返していたが、メール機能の廃止に伴い削除した）
 * @param {GoogleAppsScript.Events.DoGet} e - リクエストコンテキスト
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  return withCors_(
    ContentService.createTextOutput(
      JSON.stringify({ success: false, error: "GET not allowed" })
    ).setMimeType(ContentService.MimeType.JSON),
    getRequestOrigin_(e)
  );
}

const DEFAULT_SCHEDULE_KEY = "__default_schedule__";
const ALLOWED_ORIGINS = [
  "https://schop-hirosaki-univcoop.github.io",
  "https://schop-hirosaki-univcoop.github.io/",
];

// === スプレッドシートの日付セルをDate型に変換する =========
// シリアル値や文字列など、シート上に入っている日付っぽい値を
// Google Apps ScriptのDateオブジェクトに変換するための共通処理。
// 「どのセルにも同じルールで」日付変換したいときに使う。
/**
 * Spreadsheetセル値をDateオブジェクトに変換します。
 * 数値シリアル値・UNIX秒・ISO文字列をサポートし、不正値はnullを返します。
 * @param {any} value
 * @returns {Date|null}
 */
function parseDateCell_(value) {
  if (!value && value !== 0) return null;
  if (value instanceof Date && !isNaN(value)) return value;
  if (typeof value === "number" && !isNaN(value)) {
    if (value > 1e12) return new Date(value);
    if (value > 1e10) return new Date(value * 1000);
    if (value > 20000 && value < 70000) {
      return new Date(Math.round((value - 25569) * 86400 * 1000));
    }
    if (value > 1e6) return new Date(value * 1000);
    if (value > 0) return new Date(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed.replace(" ", "T"));
    if (!isNaN(parsed)) return parsed;
  }
  return null;
}

// Date型や日付っぽい値を「ミリ秒の数値」に変換する。
// DBに保存したり大小比較したりするときに扱いやすくするためのヘルパー。
function parseDateToMillis_(value, fallback) {
  const date = parseDateCell_(value);
  if (date) {
    return date.getTime();
  }
  return fallback == null ? 0 : fallback;
}

// ================================
// Webアプリとしての入口（POST / JSON API）
// ================================
// GitHub Pages 側のフロントエンドから送られてくる
// すべてのAPIリクエストを1本で受ける「玄関」です。
// リクエストボディをparseBody_で解析し、
// req.action の内容に応じて個別の処理関数へ振り分けます。
// ここで認証チェックやCORS対応もまとめて行います。
function doPost(e) {
  let requestOrigin = getRequestOrigin_(e);
  try {
    // リクエストボディをJSONやフォームとして解析する。
    const req = parseBody_(e);
    // body側にorigin情報があればそちらを優先して、CORS用のOriginとして覚えておく。
    requestOrigin = getRequestOrigin_(e, req) || requestOrigin;
    const { action, idToken } = req;
    // どんなactionのリクエストが来たか簡単にログに残す。
    console.log("[doPost] action received", {
      action: action || "",
      origin: requestOrigin || "",
      hasIdToken: !!idToken,
    });
    if (!action) throw new Error("Missing action");

    // どの action も、idToken を検証してユーザー情報を取得してから処理する。
    // 認証なしで呼べるアクションと、匿名アカウント（ディスプレイ）で呼べるアクションは無い。
    const principal = requireAuth_(idToken);

    const ok = (payload) => jsonOk(payload, requestOrigin);

    // ここから下は action ごとの振り分け。
    // それぞれの case で、専用の処理関数を呼び出し、その結果を ok(...) でラップして返す。
    switch (action) {
      // ディスプレイのセッションの開始・ハートビート・終了は、display.html が Firebase に直接書き込む
      // （以前の beginDisplaySession / heartbeatDisplaySession / endDisplaySession は削除した）

      case "ensureAdmin":
        return ok(ensureAdmin_(principal));
      case "lockDisplaySchedule":
        assertOperator_(principal);
        return ok(
          lockDisplaySchedule_(
            principal,
            req.eventId,
            req.scheduleId,
            req.scheduleLabel,
            req.operatorName,
            { expectedScheduleKey: req.expectedScheduleKey }
          )
        );
      case "logAction":
        assertOperator_(principal);
        return ok(logAction_(principal, req.action_type, req.details));
      case "backupRealtimeDatabase":
        assertOperator_(principal);
        return ok(backupRealtimeDatabase_());
      case "restoreRealtimeDatabase":
        // データベース全体を上書きするため、SUPER_ADMIN_EMAILS に載っている人だけ
        assertOperator_(principal);
        assertSuperAdmin_(principal);
        return ok(restoreRealtimeDatabase_());
      default:
        // 未知のactionが来たらエラー扱いにする。
        throw new Error("Unknown action: " + action);
    }
  } catch (err) {
    // ここで例外をJSONエラーとして整形し、CORSヘッダ付きで返す。
    return jsonErr_(err, requestOrigin);
  }
}

// ================================
// CORSプレフライト(OPTIONS)リクエストへの応答
// ================================
// ブラウザがクロスオリジンのPOSTを送る前に投げてくる
// OPTIONSリクエストに対して、空のレスポンス＋CORSヘッダを返す。
// 実際の処理はwithCors_でAccess-Control-Allow-*ヘッダを付けるだけ。
// 注意: OPTIONSリクエストではOriginヘッダーを直接取得できない場合があるため、
// 許可されたOriginリストから適切なOriginを返すようにする。
function doOptions(e) {
  // OPTIONSリクエストではOriginをパラメータから取得できない場合があるため、
  // getRequestOrigin_で取得を試み、取得できない場合は許可されたOriginを返す
  let origin = getRequestOrigin_(e);
  // Originが取得できない、または許可されていない場合は、許可リストから最初のOriginを使用
  if (!origin || ALLOWED_ORIGINS.indexOf(origin) === -1) {
    origin = ALLOWED_ORIGINS[0] || "";
  }
  const empty = ContentService.createTextOutput("").setMimeType(
    ContentService.MimeType.TEXT
  );
  return withCors_(empty, origin);
}

// === 管理者ユーザーとしてRTDBに登録する =================
// principal(認証済みユーザー情報)を元に、
// 1. usersシートにメールアドレスが載っているか確認し、
//    「この人は管理者候補かどうか」を判定する。
// 2. 載っていれば admins/{uid}=true と adminDirectory/{uid}（メールアドレス・付与時刻）を書く。
//    載っていなければ、以前付与した admins/{uid} を削除してからエラーにする
//    （usersシートから外した人の権限が残り続けないようにする）。
// adminDirectory は pruneAdmins_（定期実行）が「誰の権限か」を知るために使う。
// admins / adminDirectory はルールで画面側からの書き込みを禁止しており、GAS だけが書く。
function ensureAdmin_(principal) {
  const uid = principal && principal.uid;
  const email = String((principal && principal.email) || "")
    .trim()
    .toLowerCase();
  if (!uid || !email) throw new Error("No uid/email");

  const allowedEmails = getAdminEmailSet_();
  const token = getFirebaseAccessToken_();
  if (!allowedEmails.has(email)) {
    try {
      patchRtdb_(
        { [`admins/${uid}`]: null, [`adminDirectory/${uid}`]: null },
        token
      );
    } catch (error) {
      console.error("[ensureAdmin_] Failed to revoke admin", error);
    }
    throw new Error("Not in users sheet");
  }

  patchRtdb_(
    {
      [`admins/${uid}`]: true,
      [`adminDirectory/${uid}`]: { email, grantedAt: Date.now() },
    },
    token
  );
  // 画面が「復元」を権限のある人だけに出せるように、SUPER_ADMIN_EMAILS に載っているかも返す
  return { status: 200, isSuperAdmin: isSuperAdmin_(principal) };
}

// usersシートに載っているメールアドレス（小文字）の集合を返す。
function getAdminEmailSet_() {
  const users = getSheetData_("users");
  const set = new Set();
  users.forEach((row) => {
    const m = String(row["メールアドレス"] || row["email"] || "")
      .trim()
      .toLowerCase();
    if (m) set.add(m);
  });
  return set;
}

// === usersシートから外れた人の管理者権限を削除する（定期実行用） ====
// Apps Script の「トリガー」で、時間主導型（1日1回など）に設定して使う。
// （docs/manual-deploy-checklist.md の C-4 を参照）
// - adminDirectory にメールアドレスがあり、それが users シートに無い → 削除
// - admins にあるが adminDirectory に記録が無い（この仕組みより前に付与された）→ 削除
//   次にログインしたとき ensureAdmin_ が付け直すので、シートに載っている人は困らない。
function pruneAdmins_() {
  const allowedEmails = getAdminEmailSet_();
  const token = getFirebaseAccessToken_();
  const admins = fetchRtdb_("admins", token) || {};
  const directory = fetchRtdb_("adminDirectory", token) || {};
  const updates = {};
  const removed = [];
  Object.keys(admins).forEach((uid) => {
    const record = directory[uid];
    const email = String((record && record.email) || "")
      .trim()
      .toLowerCase();
    if (!email || !allowedEmails.has(email)) {
      updates[`admins/${uid}`] = null;
      updates[`adminDirectory/${uid}`] = null;
      removed.push({ uid, email: email || "(記録なし)" });
    }
  });
  Object.keys(directory).forEach((uid) => {
    if (!Object.prototype.hasOwnProperty.call(admins, uid)) {
      updates[`adminDirectory/${uid}`] = null;
    }
  });
  if (Object.keys(updates).length) {
    patchRtdb_(updates, token);
  }
  console.log("[pruneAdmins_] removed admins", JSON.stringify(removed));
  return { removed: removed.length };
}

// トリガーの一覧に表示される名前（アンダースコアで終わる関数はトリガーに選べないため）
function pruneAdmins() {
  return pruneAdmins_();
}

// === 参加者リスト廃止に伴うデータ移行（1回だけ手動で実行する） ============
// Apps Script エディタで次のどちらかを選んで実行する（docs/manual-deploy-checklist.md の C-5）。
//   - migrateToScheduleQuestionLinksDryRun: 何も書き換えず、移行内容を「実行ログ」に出すだけ
//   - migrateToScheduleQuestionLinks:       実際に移行する
// 移行内容:
//   1. 日程ごとに、質問フォームの共通リンクの token を用意する
//      （questionIntake/tokens/{token} と questionIntake/scheduleTokens/{eventId}/{scheduleId}）
//   2. 参加者ごとのリンクから投稿された既存の質問（questions/normal/{uid}.token）と、
//      処理待ちの投稿（questionIntake/submissions/{token}/...）を、同じ日程の共通リンクに付け替える
//   3. 参加者ごとのリンクの token と、参加者データ（questionIntake/participants）を削除する
// 何度実行しても同じ結果になる（2回目以降は変更なし）。
function migrateToScheduleQuestionLinksDryRun() {
  return migrateToScheduleQuestionLinks_({ dryRun: true });
}

function migrateToScheduleQuestionLinks() {
  return migrateToScheduleQuestionLinks_({ dryRun: false });
}

// === 日程を挟まない古い質問の状態を削除する（1回だけ） ===========
// 質問の状態は questionStatus/{eventId}/{scheduleId}/{uid} に置く（オペレーター画面が読むのはここだけ）。
// 以前は質問フォームと GAS の一部が questionStatus/{eventId}/{uid} にも書いていたため、
// どこからも読まれないデータが残っている。これを削除する。
// - 子が状態のレコード（answered などの値を直接持ち、オブジェクトの子を持たない）なら、その子ごと削除する
// - 日程のノードに状態の値（answered など）が混ざっていれば、その値だけを削除する
// Apps Script エディタから cleanupFlatQuestionStatusDryRun → cleanupFlatQuestionStatus の順に実行する。
function cleanupFlatQuestionStatusDryRun() {
  return cleanupFlatQuestionStatus_({ dryRun: true });
}

function cleanupFlatQuestionStatus() {
  return cleanupFlatQuestionStatus_({ dryRun: false });
}

function cleanupFlatQuestionStatus_(options) {
  const dryRun = !options || options.dryRun !== false;
  const token = getFirebaseAccessToken_();
  const statusRoot = fetchRtdb_("questionStatus", token) || {};
  const STATUS_FIELDS = ["answered", "selecting", "pickup", "updatedAt"];
  const updates = {};
  const summary = {
    dryRun,
    events: 0,
    deletedFlatRecords: 0,
    deletedStrayFields: 0,
    keptScheduleNodes: 0,
  };

  Object.entries(statusRoot).forEach(([eventId, eventBranch]) => {
    if (!eventBranch || typeof eventBranch !== "object") return;
    summary.events += 1;
    Object.entries(eventBranch).forEach(([key, child]) => {
      const basePath = `questionStatus/${eventId}/${key}`;
      if (!child || typeof child !== "object") {
        // questionStatus/{eventId}/{値} のように、ノードでない値が直接置かれている
        updates[basePath] = null;
        summary.deletedStrayFields += 1;
        return;
      }
      const values = Object.values(child);
      const hasObjectChildren = values.some((value) => value && typeof value === "object");
      if (!hasObjectChildren) {
        // 日程を挟まない状態のレコード（questionStatus/{eventId}/{uid}）
        updates[basePath] = null;
        summary.deletedFlatRecords += 1;
        return;
      }
      summary.keptScheduleNodes += 1;
      STATUS_FIELDS.forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(child, field) && (child[field] === null || typeof child[field] !== "object")) {
          updates[`${basePath}/${field}`] = null;
          summary.deletedStrayFields += 1;
        }
      });
    });
  });

  if (!dryRun && Object.keys(updates).length) {
    patchRtdb_(updates, token);
  }
  console.log(JSON.stringify({ summary }, null, 2));
  return summary;
}

// === 古い形のデータを、今の形に変える（1回だけ） ====================
// #1〜#700 の作り直しで形が変わったデータを、今の画面が書く形にそろえ、どこからも使わない名残を消す。
// C-5（参加者リスト廃止の移行）と C-6（古い質問の状態の削除）のあとに、Apps Script エディタから
// migrateLegacyDataDryRun → migrateLegacyData の順に実行する（docs/manual-deploy-checklist.md の C-7）。
// 何度実行しても同じ結果になる（2回目以降は変更なし）。変え方は、今の画面（GL 応募フォームなど）が古い形を読むときと同じ。
function migrateLegacyDataDryRun() {
  return migrateLegacyData_({ dryRun: true });
}

function migrateLegacyData() {
  return migrateLegacyData_({ dryRun: false });
}

function migrateLegacyData_(options) {
  const dryRun = !options || options.dryRun !== false;
  const token = getFirebaseAccessToken_();
  const data = {};
  ["glIntake", "glAssignments", "render", "questionIntake/schedules", "questionIntake/tokens", "questionIntake/submissionErrors", "questions", "screens/approved"].forEach((path) => {
    data[path] = fetchRtdb_(path, token);
  });
  const plan = planLegacyDataMigration_(data);
  if (!dryRun && Object.keys(plan.updates).length) {
    patchRtdb_(plan.updates, token);
  }
  const summary = Object.assign({ dryRun }, plan.summary);
  console.log(JSON.stringify({ summary }, null, 2));
  return summary;
}

const isPlainObject_ = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const legacyString_ = (value) => (value === null || value === undefined ? "" : String(value).trim());
const listOf_ = (value) => (Array.isArray(value) ? value : isPlainObject_(value) ? Object.values(value) : []);
const sameJson_ = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- 学部（src/lib/gl-form-utils.js の parseFaculties・parseUnitLevel・parseUnitOption と同じ読み方） ---
function legacyUnitOption_(raw, fallbackValue) {
  if (typeof raw === "string" || typeof raw === "number") {
    const value = legacyString_(raw);
    return value ? { label: value, value } : null;
  }
  if (!isPlainObject_(raw)) return null;
  const pick = (...values) => values.find((v) => v !== null && v !== undefined);
  const value = legacyString_(pick(raw.value, raw.id, raw.code, fallbackValue, raw.label, raw.name, ""));
  const label = legacyString_(pick(raw.label, raw.name, value));
  if (!value && !label) return null;
  const option = { label: label || value, value: value || label };
  const childSource = pick(raw.children, raw.next, raw.units, null);
  const children = childSource ? legacyUnitLevel_(childSource, legacyString_(pick(raw.childLabel, raw.nextLabel, "")) || undefined) : null;
  if (children) option.children = children;
  return option;
}

function legacyUnitLevel_(raw, fallbackLabel) {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    const options = raw.map((item, index) => legacyUnitOption_(item, String(index))).filter(Boolean);
    if (!options.length) return null;
    const label = legacyString_(fallbackLabel) || "所属";
    return { label, placeholder: `${label}を選択してください`, allowCustom: true, options };
  }
  if (!isPlainObject_(raw)) return null;
  const pick = (...values) => values.find((v) => v !== null && v !== undefined);
  const label = legacyString_(pick(raw.label, raw.name, raw.title, raw.type, fallbackLabel)) || "学科";
  const placeholder = legacyString_(pick(raw.placeholder, raw.hint, "")) || `${label}を選択してください`;
  const source = pick(raw.options, raw.values, raw.items, raw.list, raw.departments, raw.choices, null);
  let options = [];
  if (Array.isArray(source)) options = source.map((item, index) => legacyUnitOption_(item, String(index))).filter(Boolean);
  else if (isPlainObject_(source)) options = Object.keys(source).map((key) => legacyUnitOption_(source[key], key)).filter(Boolean);
  if (!options.length && Array.isArray(raw.children)) {
    options = raw.children.map((item, index) => legacyUnitOption_(item, String(index))).filter(Boolean);
  }
  if (!options.length) return null;
  return { label, placeholder, allowCustom: raw.allowCustom !== false, options };
}

/** 学部の一覧を、今の形（faculty・fallbackLabel・departmentLabel・unitTree）にする。名前の無いものは、画面も読まないので除く */
function normalizeLegacyFaculties_(raw) {
  return listOf_(raw)
    .map((entry) => {
      if (typeof entry === "string" || typeof entry === "number") {
        const faculty = legacyString_(entry);
        return faculty ? { faculty, fallbackLabel: "学科", departmentLabel: "学科" } : null;
      }
      if (!isPlainObject_(entry)) return null;
      const faculty = legacyString_(entry.faculty !== undefined ? entry.faculty : entry.name);
      if (!faculty) return null;
      const unitLabel = legacyString_(entry.departmentLabel !== undefined ? entry.departmentLabel : entry.unitLabel);
      const source = [entry.units, entry.unitTree, entry.hierarchy].find((v) => v !== null && v !== undefined);
      let unitTree = legacyUnitLevel_(source, unitLabel || "学科");
      if (!unitTree && Array.isArray(entry.departments)) {
        const values = entry.departments.map(legacyString_).filter(Boolean);
        const label = unitLabel || "学科";
        if (values.length) {
          unitTree = { label, placeholder: `${label}を選択してください`, allowCustom: true, options: values.map((v) => ({ label: v, value: v })) };
        }
      }
      const fallbackLabel = legacyString_(entry.fallbackLabel) || unitLabel || (unitTree && unitTree.label) || "学科";
      const result = { faculty };
      // 種別（学部・大学院（修士）・大学院（博士））は今の形なので、そのまま残す（もう一度実行しても消さない）。
      // 項目の順は画面（normalizeFacultyList）と同じにする（順が違うと、変わったとみなして書き直してしまう）
      if (["undergraduate", "master", "doctoral"].indexOf(entry.kind) >= 0) result.kind = entry.kind;
      result.fallbackLabel = fallbackLabel;
      result.departmentLabel = unitLabel || fallbackLabel;
      if (unitTree) result.unitTree = unitTree;
      return result;
    })
    .filter(Boolean);
}

// --- GL の班（src/lib/gl-utils.js の sanitizeTeamList と同じ） ---
function legacyTeamList_(source) {
  const list = Array.isArray(source) ? source : isPlainObject_(source) && Array.isArray(source.teams) ? source.teams : [];
  return list
    .map(legacyString_)
    .filter((team, index, array) => Boolean(team) && array.indexOf(team) === index)
    .slice(0, 50);
}

// --- GL の割り当て（src/lib/gl-utils.js の normalizeAssignmentEntry と同じ） ---
function legacyAssignmentEntry_(raw) {
  if (!isPlainObject_(raw)) return null;
  const status = legacyString_(raw.status);
  const teamId = legacyString_(raw.teamId);
  if (!status && !teamId) return null;
  const entry = { status: status || "team", teamId, updatedAt: Number(raw.updatedAt) || 0 };
  if (legacyString_(raw.updatedByUid)) entry.updatedByUid = legacyString_(raw.updatedByUid);
  if (legacyString_(raw.updatedByName)) entry.updatedByName = legacyString_(raw.updatedByName);
  return entry;
}

/**
 * 古い形のデータを今の形に変える書き込み（updates）と、件数（summary）を作ります（RTDB に触らない）。
 * @param {Record<string, any>} data 読んだデータ（キーは読んだ場所）
 */
function planLegacyDataMigration_(data) {
  const updates = {};
  const summary = {
    convertedFaculties: 0,
    convertedGlConfigs: 0,
    convertedGlAssignments: 0,
    convertedNowShowing: 0,
    clearedNowShowing: 0,
    removedRotationAssignments: 0,
    removedScheduleFields: 0,
    removedTokenFields: 0,
    removedSubmissionErrors: 0,
    removedStudentIds: 0,
    removedOldApprovals: 0
  };
  const glIntake = data.glIntake || {};
  const intakeSchedules = data["questionIntake/schedules"] || {};

  // 1. 学部の一覧（共通の一覧と、イベントごとの GL の設定）
  const catalog = glIntake.facultyCatalog;
  if (isPlainObject_(catalog) && catalog.faculties !== undefined) {
    const next = normalizeLegacyFaculties_(catalog.faculties);
    if (!sameJson_(next, catalog.faculties)) {
      updates["glIntake/facultyCatalog/faculties"] = next;
      summary.convertedFaculties += 1;
    }
  }

  // 2. GL の募集設定
  Object.keys(glIntake.events || {}).forEach((eventId) => {
    const config = glIntake.events[eventId];
    if (!isPlainObject_(config)) return;
    const base = `glIntake/events/${eventId}`;
    let changed = false;
    if (config.faculties !== undefined) {
      const next = normalizeLegacyFaculties_(config.faculties);
      if (!sameJson_(next, config.faculties)) {
        updates[`${base}/faculties`] = next;
        summary.convertedFaculties += 1;
      }
    }
    // 班：teams（古い名前）は defaultTeams に寄せる
    if (config.teams !== undefined) {
      if (config.defaultTeams === undefined) updates[`${base}/defaultTeams`] = legacyTeamList_(config.teams);
      updates[`${base}/teams`] = null;
      changed = true;
    }
    // 日程ごとの班：配列だけの古い形は { teams, teamCount } にする
    Object.keys(isPlainObject_(config.scheduleTeams) ? config.scheduleTeams : {}).forEach((scheduleId) => {
      const value = config.scheduleTeams[scheduleId];
      if (isPlainObject_(value) && (value.teams !== undefined || value.teamCount !== undefined)) return;
      const teams = legacyTeamList_(value);
      updates[`${base}/scheduleTeams/${scheduleId}`] = teams.length ? { teams, teamCount: teams.length } : null;
      changed = true;
    });
    // 日程：scheduleSummary・scheduleOptions（古い名前）は schedules に寄せる。日程に置いていた班は消す
    let schedules = config.schedules;
    ["scheduleSummary", "scheduleOptions"].forEach((key) => {
      if (config[key] === undefined) return;
      if (!schedules || !listOf_(schedules).length) schedules = config[key];
      updates[`${base}/${key}`] = null;
      changed = true;
    });
    if (schedules !== undefined) {
      const map = {};
      (Array.isArray(schedules) ? schedules.map((s) => [s && s.id, s]) : Object.keys(schedules || {}).map((k) => [k, schedules[k]])).forEach(([key, schedule]) => {
        const id = legacyString_((schedule && schedule.id) || key);
        if (!id) return;
        map[id] = { id, label: legacyString_((schedule && (schedule.label || schedule.date)) || id), date: legacyString_(schedule && schedule.date) };
      });
      if (!sameJson_(map, config.schedules)) {
        updates[`${base}/schedules`] = map;
        changed = true;
      }
    }
    if (changed) summary.convertedGlConfigs += 1;
  });

  // 3. GL の割り当て：glAssignments/{eventId}/{glId} に直接置いた古い形を、日程ごと（{eventId}/{scheduleId}/{glId}）にする。
  //    日程の無い割り当ては、日程ごとのものが無いすべての日程に入れる（今の画面が読むときと同じ）
  Object.keys(data.glAssignments || {}).forEach((eventId) => {
    const branch = data.glAssignments[eventId];
    if (!isPlainObject_(branch)) return;
    Object.keys(branch).forEach((glId) => {
      const node = branch[glId];
      const fallback = legacyAssignmentEntry_(node);
      if (!fallback) return;
      const explicit = {};
      const scheduleSource = isPlainObject_(node.schedules) ? node.schedules : {};
      Object.keys(node).concat(Object.keys(scheduleSource)).forEach((key) => {
        const entry = legacyAssignmentEntry_(Object.prototype.hasOwnProperty.call(scheduleSource, key) ? scheduleSource[key] : node[key]);
        if (entry && key !== "schedules") explicit[key] = entry;
      });
      const scheduleIds = new Set(Object.keys(intakeSchedules[eventId] || {}).concat(Object.keys(explicit)));
      scheduleIds.forEach((scheduleId) => {
        const current = isPlainObject_(branch[scheduleId]) && !legacyAssignmentEntry_(branch[scheduleId]) ? branch[scheduleId][glId] : null;
        if (current) return; // 日程ごとの今の形が先にあれば、そちらを使う
        updates[`glAssignments/${eventId}/${scheduleId}/${glId}`] = explicit[scheduleId] || fallback;
      });
      updates[`glAssignments/${eventId}/${glId}`] = null;
      summary.convertedGlAssignments += 1;
    });
  });

  // 4. 表示：nowShowing は uid だけにする（名前・質問文は質問から引く）。uid の無い古い形は、名前と質問文から質問を探す
  const questions = data.questions || {};
  const findQuestionUid = (now) => {
    for (const kind of ["normal", "pickup"]) {
      const branch = questions[kind] || {};
      const uid = Object.keys(branch).find((key) => {
        const q = branch[key] || {};
        return legacyString_(q.name) === legacyString_(now.name) && legacyString_(q.question) === legacyString_(now.question);
      });
      if (uid) return uid;
    }
    return "";
  };
  const renderEvents = (data.render && data.render.events) || {};
  Object.keys(renderEvents).forEach((eventId) => {
    const branch = renderEvents[eventId];
    if (!isPlainObject_(branch)) return;
    if (branch.rotationAssignments !== undefined) {
      updates[`render/events/${eventId}/rotationAssignments`] = null;
      summary.removedRotationAssignments += 1;
    }
    Object.keys(branch).forEach((scheduleId) => {
      if (["activeSchedule", "sessions", "rotationAssignments"].includes(scheduleId)) return;
      const node = branch[scheduleId];
      const now = isPlainObject_(node) ? node.nowShowing : null;
      if (!isPlainObject_(now)) return;
      const base = `render/events/${eventId}/${scheduleId}`;
      const right = legacyString_(now.sideTelopRight !== undefined ? now.sideTelopRight : now.sideRight);
      if (right && !(isPlainObject_(node.sideTelops) && node.sideTelops.right)) {
        updates[`${base}/sideTelops/right`] = { items: [right], activeIndex: 0 };
      }
      const uid = legacyString_(now.uid) || findQuestionUid(now);
      if (!uid) {
        updates[`${base}/nowShowing`] = null;
        summary.clearedNowShowing += 1;
      } else if (!sameJson_(now, { uid })) {
        updates[`${base}/nowShowing`] = { uid };
        summary.convertedNowShowing += 1;
      }
    });
  });

  // 5. 日程：今は書かない参加者数・班を消す
  Object.keys(intakeSchedules).forEach((eventId) => {
    Object.keys(intakeSchedules[eventId] || {}).forEach((scheduleId) => {
      const schedule = intakeSchedules[eventId][scheduleId];
      if (!isPlainObject_(schedule)) return;
      ["participantCount", "glTeamCount", "teams"].forEach((field) => {
        if (schedule[field] === undefined) return;
        updates[`questionIntake/schedules/${eventId}/${scheduleId}/${field}`] = null;
        summary.removedScheduleFields += 1;
      });
    });
  });

  // 6. 質問フォームのリンク：参加者ごとのリンクの名残（空の participantId・groupNumber・participantUid）を消す（C-5 のあと）
  const tokens = data["questionIntake/tokens"] || {};
  Object.keys(tokens).forEach((token) => {
    const record = tokens[token];
    if (!isPlainObject_(record) || legacyString_(record.participantId)) return;
    ["participantId", "groupNumber", "participantUid"].forEach((field) => {
      if (record[field] === undefined) return;
      updates[`questionIntake/tokens/${token}/${field}`] = null;
      summary.removedTokenFields += 1;
    });
  });

  // 7. そのほかの名残：送信エラーの記録・応募の学籍番号（#767）・古い形のディスプレイの承認（#835）
  if (data["questionIntake/submissionErrors"] !== null && data["questionIntake/submissionErrors"] !== undefined) {
    updates["questionIntake/submissionErrors"] = null;
    summary.removedSubmissionErrors += 1;
  }
  const applications = glIntake.applications || {};
  Object.keys(applications).forEach((eventId) => {
    Object.keys(applications[eventId] || {}).forEach((applicationId) => {
      const application = applications[eventId][applicationId];
      if (isPlainObject_(application) && application.studentId !== undefined) {
        updates[`glIntake/applications/${eventId}/${applicationId}/studentId`] = null;
        summary.removedStudentIds += 1;
      }
    });
  });
  const approved = data["screens/approved"] || {};
  Object.keys(approved).forEach((key) => {
    if (approved[key] === true) {
      updates[`screens/approved/${key}`] = null;
      summary.removedOldApprovals += 1;
    }
  });

  return { updates, summary };
}

function generateQuestionToken_() {
  // 32文字の [0-9a-f]（GAS の token 形式 /^[A-Za-z0-9_-]{12,128}$/ を満たす）
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").slice(0, 32);
}

function migrateToScheduleQuestionLinks_(options) {
  const dryRun = !options || options.dryRun !== false;
  const token = getFirebaseAccessToken_();
  const now = Date.now();
  const schedules = fetchRtdb_("questionIntake/schedules", token) || {};
  const tokens = fetchRtdb_("questionIntake/tokens", token) || {};
  const scheduleTokens = fetchRtdb_("questionIntake/scheduleTokens", token) || {};
  const questions = fetchRtdb_("questions/normal", token) || {};
  const submissions = fetchRtdb_("questionIntake/submissions", token) || {};
  const participants = fetchRtdb_("questionIntake/participants", token);

  const updates = {};
  const summary = {
    dryRun,
    createdScheduleTokens: 0,
    reassignedQuestions: 0,
    movedSubmissions: 0,
    deletedParticipantTokens: 0,
    deletedParticipantsBranch: Boolean(participants),
    questionsWithUnknownToken: 0,
    // 参加者ごとのリンクに eventId / scheduleId が無く、付け替え先を決められなかった質問・投稿
    unresolvableReferences: 0,
  };

  // 日程ごとの共通リンク token（既存のものが有効なら使う）
  const sharedTokenFor = {};
  const keyOf = (eventId, scheduleId) => `${eventId}::${scheduleId}`;
  const ensureShared = (eventId, scheduleId) => {
    const e = normalizeKey_(eventId);
    const sid = normalizeKey_(scheduleId);
    if (!e || !sid) return "";
    const key = keyOf(e, sid);
    if (sharedTokenFor[key]) return sharedTokenFor[key];
    const existing = normalizeKey_(scheduleTokens[e] && scheduleTokens[e][sid]);
    const record = existing ? tokens[existing] : null;
    if (
      existing &&
      record &&
      record.revoked !== true &&
      normalizeKey_(record.eventId) === e &&
      normalizeKey_(record.scheduleId) === sid &&
      !normalizeKey_(record.participantId)
    ) {
      sharedTokenFor[key] = existing;
      return existing;
    }
    const created = generateQuestionToken_();
    updates[`questionIntake/tokens/${created}`] = {
      eventId: e,
      scheduleId: sid,
      participantId: "",
      groupNumber: "",
      createdAt: now,
      updatedAt: now,
    };
    updates[`questionIntake/scheduleTokens/${e}/${sid}`] = created;
    summary.createdScheduleTokens += 1;
    sharedTokenFor[key] = created;
    return created;
  };

  // 1. すべての日程に共通リンクを用意する
  Object.keys(schedules).forEach((eventId) => {
    const branch = schedules[eventId];
    if (!branch || typeof branch !== "object") return;
    Object.keys(branch).forEach((scheduleId) => ensureShared(eventId, scheduleId));
  });

  // 参加者ごとのリンク（participantId が入っている token）
  const participantTokens = Object.keys(tokens).filter((oldToken) => {
    const record = tokens[oldToken];
    return record && typeof record === "object" && normalizeKey_(record.participantId);
  });
  const isParticipantToken = {};
  participantTokens.forEach((oldToken) => {
    isParticipantToken[oldToken] = true;
  });
  // 付け替え先の共通リンク。質問・投稿から実際に参照されているときだけ作る
  // （削除済みの日程に共通リンクを作り直さないため）
  const replacementOf = (oldToken) => {
    const record = tokens[oldToken] || {};
    return ensureShared(record.eventId, record.scheduleId);
  };

  // 2. 既存の質問を付け替える
  Object.keys(questions).forEach((uid) => {
    const question = questions[uid];
    const oldToken = normalizeKey_(question && question.token);
    if (!oldToken) return;
    if (isParticipantToken[oldToken]) {
      const next = replacementOf(oldToken);
      if (next) {
        updates[`questions/normal/${uid}/token`] = next;
        summary.reassignedQuestions += 1;
      } else {
        summary.unresolvableReferences += 1;
      }
    } else if (!tokens[oldToken]) {
      summary.questionsWithUnknownToken += 1;
    }
  });

  // 処理待ちの投稿も付け替える
  Object.keys(submissions).forEach((oldToken) => {
    const entries = submissions[oldToken];
    if (!isParticipantToken[oldToken] || !entries || typeof entries !== "object") return;
    const next = replacementOf(oldToken);
    if (!next) {
      summary.unresolvableReferences += Object.keys(entries).length;
      return;
    }
    Object.keys(entries).forEach((submissionId) => {
      const entry = entries[submissionId];
      if (!entry || typeof entry !== "object") return;
      updates[`questionIntake/submissions/${next}/${submissionId}`] = Object.assign({}, entry, {
        token: next,
      });
      summary.movedSubmissions += 1;
    });
    updates[`questionIntake/submissions/${oldToken}`] = null;
  });

  // 3. 参加者ごとのリンクと参加者データを削除する
  participantTokens.forEach((oldToken) => {
    updates[`questionIntake/tokens/${oldToken}`] = null;
    summary.deletedParticipantTokens += 1;
  });
  if (participants) {
    updates["questionIntake/participants"] = null;
  }

  console.log("[migrateToScheduleQuestionLinks] summary", JSON.stringify(summary));
  if (!dryRun && Object.keys(updates).length) {
    patchRtdb_(updates, token);
    console.log("[migrateToScheduleQuestionLinks] 移行が完了しました");
  }
  return summary;
}

// === Firebase Realtime Database 用のフルURLを作る ========
// スクリプトプロパティに設定してある FIREBASE_DB_URL を元に、
// 与えられた path を結合して「◯◯.firebaseio.com/... .json」形式の
// REST API 向けURLを生成する。
// 前後の / をいい感じに調整してくれるヘルパー。
function rtdbUrl_(path) {
  const FIREBASE_DB_URL =
    PropertiesService.getScriptProperties().getProperty("FIREBASE_DB_URL");
  return (
    FIREBASE_DB_URL.replace(/\/$/, "") +
    "/" +
    String(path || "").replace(/^\//, "") +
    ".json"
  );
}

// === 管理者の操作履歴をRTDBに記録する ====================
// principal(操作ユーザー), actionType(操作の種類), details(詳細文字列)
// を受け取り、logs/history コレクションに1件として追加する。
// これにより、後から「誰がいつどんな操作をしたか」を追跡できる。
// 追加後は notifyUpdate('logs') を呼び、必要に応じて通知を飛ばす。
// 操作ログの1件の長さの上限（GAS は管理者の権限で書くので、ルールでは止まらない）。
// 長いものは捨てずに切り詰める（記録は残したいため）
const LOG_ACTION_TYPE_MAX_LENGTH = 64;
const LOG_DETAILS_MAX_LENGTH = 2000;

function truncateText_(value, maxLength) {
  const text = String(value || "");
  return text.length > maxLength ? text.slice(0, maxLength - 1) + "…" : text;
}

function logAction_(principal, actionType, details) {
  const now = new Date();
  const timestampMs = now.getTime();
  const userEmail =
    String((principal && principal.email) || "").trim() || "unknown";
  const payload = {
    Timestamp: toIsoJst_(now),
    timestamp: timestampMs,
    User: userEmail,
    UserId: String((principal && principal.uid) || "").trim(),
    Action: truncateText_(actionType, LOG_ACTION_TYPE_MAX_LENGTH),
    Details: truncateText_(details, LOG_DETAILS_MAX_LENGTH),
    createdAt: timestampMs,
    updatedAt: timestampMs,
  };
  const token = getFirebaseAccessToken_();
  let name = "";
  try {
    const res = postRtdb_("logs/history", payload, token);
    if (res && typeof res === "object" && res.name) {
      name = String(res.name || "");
    }
  } finally {
    try {
      notifyUpdate("logs");
    } catch (error) {
      console.error("notifyUpdate failed", error);
    }
  }
  return { ok: true, id: name };
}

// === RTDB のバックアップ ==========================================
// DB 全体を JSON にして、スプレッドシートの "rtdbBackups" シートに保存する。
// スプレッドシートの1つのセルは 50,000 文字までなので、JSON を区切って複数の行に分けて入れる。
//   列: [Timestamp, BackupId, Part, Parts, Data]（同じ BackupId の行が1回分。Part は 1 から）
// 以前の "backups" シート（[Timestamp, Data] の1行で1回分）は読むだけにする（新しいシートにまだ無いときの復元用）。
const BACKUP_SHEET_NAME = "rtdbBackups";
const LEGACY_BACKUP_SHEET_NAME = "backups";
const BACKUP_HEADER = ["Timestamp", "BackupId", "Part", "Parts", "Data"];
// セルの上限（50,000 文字）より小さくする
const BACKUP_CHUNK_LENGTH = 40000;

function ensureBackupSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(BACKUP_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(BACKUP_SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(BACKUP_HEADER);
  }
  return sheet;
}

/** 文字列を size 文字ずつに区切る（空なら1つの空文字） */
function splitIntoChunks_(text, size) {
  const value = String(text || "");
  if (!value) return [""];
  const chunks = [];
  for (let index = 0; index < value.length; index += size) {
    chunks.push(value.slice(index, index + size));
  }
  return chunks;
}

/**
 * 区切って保存したバックアップの行から、最新の1回分の JSON を組み立てる。
 * rows は [Timestamp, BackupId, Part, Parts, Data] の配列（ヘッダを除いたシートの順）。
 * 最新の1回分の行がそろっていなければ（途中で失敗した保存など）、その前の回を使う。
 * @returns {{ timestamp: unknown, json: string } | null}
 */
function assembleLatestBackup_(rows) {
  const groups = new Map();
  const order = [];
  rows.forEach((row) => {
    const backupId = String(row[1] || "").trim();
    if (!backupId) return;
    if (!groups.has(backupId)) {
      groups.set(backupId, { timestamp: row[0], parts: Number(row[3]) || 0, chunks: new Map() });
      order.push(backupId);
    }
    groups.get(backupId).chunks.set(Number(row[2]) || 0, String(row[4] == null ? "" : row[4]));
  });
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const group = groups.get(order[index]);
    if (!group.parts || group.chunks.size !== group.parts) continue;
    const pieces = [];
    for (let part = 1; part <= group.parts; part += 1) {
      if (!group.chunks.has(part)) {
        pieces.length = 0;
        break;
      }
      pieces.push(group.chunks.get(part));
    }
    if (pieces.length === group.parts) {
      return { timestamp: group.timestamp, json: pieces.join("") };
    }
  }
  return null;
}

// === RTDB全体のスナップショットを保存する ===
function backupRealtimeDatabase_() {
  const token = getFirebaseAccessToken_();
  const snapshot = fetchRtdb_("", token) || {};
  const sheet = ensureBackupSheet_();
  const now = new Date();
  const backupId = Utilities.getUuid();
  const chunks = splitIntoChunks_(JSON.stringify(snapshot), BACKUP_CHUNK_LENGTH);
  const rows = chunks.map((chunk, index) => [now, backupId, index + 1, chunks.length, chunk]);
  const startRow = sheet.getLastRow() + 1;
  // Data の列は書式なしテキストにする（"=" や数字で始まる区切りが、式や数値として読まれないように）
  sheet.getRange(startRow, 5, rows.length, 1).setNumberFormat("@");
  sheet.getRange(startRow, 1, rows.length, BACKUP_HEADER.length).setValues(rows);
  return {
    timestamp: toIsoJst_(now),
    parts: chunks.length,
  };
}

/** 最新のバックアップを読む。新しいシートに無ければ、以前の "backups" シートの最後の行を読む */
function readLatestBackup_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(BACKUP_SHEET_NAME);
  if (sheet && sheet.getLastRow() >= 2) {
    const rows = sheet
      .getRange(2, 1, sheet.getLastRow() - 1, BACKUP_HEADER.length)
      .getValues();
    const latest = assembleLatestBackup_(rows);
    if (latest) return latest;
  }
  const legacy = ss.getSheetByName(LEGACY_BACKUP_SHEET_NAME);
  if (legacy && legacy.getLastRow() >= 2) {
    const [[rawTimestamp, rawPayload]] = legacy
      .getRange(legacy.getLastRow(), 1, 1, 2)
      .getValues();
    if (rawPayload) {
      return { timestamp: rawTimestamp, json: String(rawPayload) };
    }
  }
  return null;
}

// === 最新のバックアップから RTDB を復元する ===
// 誤操作などでデータが壊れたときに、直近の状態に巻き戻す用途。
// バックアップが無い・壊れている場合はエラーを投げる（DB には何も書かない）。
function restoreRealtimeDatabase_() {
  const latest = readLatestBackup_();
  if (!latest) {
    throw new Error("バックアップが存在しません。");
  }
  if (!latest.json) {
    throw new Error("バックアップデータが空です。");
  }
  let data;
  try {
    data = JSON.parse(latest.json);
  } catch (error) {
    throw new Error("バックアップデータの解析に失敗しました。");
  }
  const token = getFirebaseAccessToken_();
  putRtdb_("", data, token);
  const rawTimestamp = latest.timestamp;
  const timestamp =
    rawTimestamp instanceof Date
      ? toIsoJst_(rawTimestamp)
      : String(rawTimestamp || "");
  return { timestamp };
}

// ================================
// リクエストボディの共通パーサ
// ================================
// フロントエンドから送られてくるPOSTリクエストを、
// - JSON (application/json)
// - フォーム (x-www-form-urlencoded / multipart/form-data)
// のどちらでも受け取れるようにして、
// 最終的に「普通のオブジェクト」に統一して返す役割。
// doPostから最初に呼び出される。
function parseBody_(e) {
  if (!e) throw new Error("No body");

  const postData = e.postData;
  const parameter = e && typeof e.parameter === "object" ? e.parameter : null;
  const parameters =
    e && typeof e.parameters === "object" ? e.parameters : null;

  if (postData) {
    const type = String(postData.type || "").toLowerCase();
    const contents = postData.contents || "";

    // application/x-www-form-urlencoded または multipart/form-data
    // → e.parameter / e.parameters から組み立て直す
    if (type.indexOf("application/json") !== -1) {
      try {
        return contents ? JSON.parse(contents) : {};
      } catch (error) {
        throw new Error("Invalid JSON");
      }
    }

    if (
      type.indexOf("application/x-www-form-urlencoded") !== -1 ||
      type.indexOf("multipart/form-data") !== -1
    ) {
      return parseParameterObject_(parameter, parameters);
    }

    // それ以外で中身があればJSONとして解釈を試みる
    if (contents) {
      try {
        return JSON.parse(contents);
      } catch (error) {
        if (!parameter || !Object.keys(parameter).length) {
          throw new Error("Invalid JSON");
        }
      }
    }
  }

  // POSTにbodyが無いか、JSONが壊れていた場合はパラメータから組み立てる
  if (parameter && Object.keys(parameter).length) {
    return parseParameterObject_(parameter, parameters);
  }

  throw new Error("No body");
}

function parseParameterObject_(parameter, parameters) {
  const single = parameter && typeof parameter === "object" ? parameter : {};
  const multi = parameters && typeof parameters === "object" ? parameters : {};
  const result = {};

  Object.keys(single).forEach((key) => {
    result[key] = single[key];
  });

  Object.keys(multi).forEach((key) => {
    const values = multi[key];
    if (Array.isArray(values) && values.length > 1) {
      result[key] = values.slice();
    }
  });

  return result;
}

// ログインの確認（identitytoolkit への問い合わせ）の結果を、同じ idToken の間だけ使い回す。
// 画面は操作のたびに GAS を呼ぶので、毎回問い合わせると UrlFetch の往復がそのまま待ち時間になる。
// 使い回すのは確認に通った結果だけで、長くても AUTH_CACHE_SECONDS_ 秒、idToken の期限まで。
const AUTH_CACHE_SECONDS_ = 300;

function requireAuth_(idToken, options) {
  options = options || {};
  if (!idToken) throw new Error("Missing idToken");
  const allowAnonymousOption = options.allowAnonymous === true;
  const authCacheKey = buildAuthCacheKey_(idToken, allowAnonymousOption);
  const cachedPrincipal = cacheGetJson_(authCacheKey);
  if (cachedPrincipal && cachedPrincipal.uid) {
    return cachedPrincipal;
  }
  const principal = lookupAuth_(idToken, options);
  cachePutJson_(authCacheKey, principal, authCacheSeconds_(idToken));
  return principal;
}

function buildAuthCacheKey_(idToken, allowAnonymous) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(idToken),
    Utilities.Charset.UTF_8
  );
  return (
    "auth:v1:" +
    (allowAnonymous ? "a:" : "n:") +
    Utilities.base64EncodeWebSafe(digest)
  );
}

// idToken の残りの期限（秒）と AUTH_CACHE_SECONDS_ の短い方。期限が読めなければ使い回さない
function authCacheSeconds_(idToken) {
  try {
    const payload = parseJwt_(idToken);
    const remaining = Math.floor(Number(payload && payload.exp) - Date.now() / 1000);
    if (!Number.isFinite(remaining) || remaining <= 0) return 0;
    return Math.min(AUTH_CACHE_SECONDS_, remaining);
  } catch (e) {
    return 0;
  }
}

function lookupAuth_(idToken, options) {
  options = options || {};

  const KEY = PropertiesService.getScriptProperties().getProperty(
    "FIREBASE_WEB_API_KEY"
  );
  if (!KEY) throw new Error("Missing FIREBASE_WEB_API_KEY");

  const url =
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + KEY;
  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ idToken }),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code !== 200) throw new Error("Auth HTTP " + code);

  const obj = JSON.parse(res.getContentText());
  const user = obj.users && obj.users[0];
  if (!user) throw new Error("Auth failed: user not found");

  const providerInfo = Array.isArray(user.providerUserInfo)
    ? user.providerUserInfo
    : [];
  let tokenPayload = null;
  try {
    tokenPayload = parseJwt_(idToken);
  } catch (e) {
    tokenPayload = null;
  }

  const providerIds = providerInfo
    .map((info) => String((info && info.providerId) || ""))
    .filter(Boolean);
  const normalizedProviderIds = providerIds.map((id) => id.toLowerCase());
  const signInProvider =
    tokenPayload &&
    tokenPayload.firebase &&
    tokenPayload.firebase["sign_in_provider"];
  const allowAnonymous = options.allowAnonymous === true;

  const resolvedEmail =
    user.email ||
    (providerInfo.find((p) => p.email) || {}).email ||
    (tokenPayload && tokenPayload.email ? tokenPayload.email : "") ||
    "";

  const providersLookAnonymous =
    normalizedProviderIds.length === 0 ||
    normalizedProviderIds.every(
      (id) => id === "anonymous" || id === "firebase"
    );
  let isAnonymous = signInProvider === "anonymous";
  if (!isAnonymous) {
    if (!resolvedEmail && providersLookAnonymous) {
      isAnonymous = true;
    } else if (!resolvedEmail && allowAnonymous) {
      isAnonymous = true;
    }
  }

  if (isAnonymous && !allowAnonymous)
    throw new Error("Anonymous auth not allowed");

  let email = "";
  if (!isAnonymous) {
    email = String(resolvedEmail || "").trim();

    const allowed = getAllowedDomains_().map((d) => String(d).toLowerCase());
    if (allowed.length && email) {
      const domain = String(email).split("@")[1] || "";
      if (!allowed.includes(domain.toLowerCase()))
        throw new Error("Unauthorized domain");
    }
    if (user.emailVerified !== true) throw new Error("Email not verified");
  }

  if (user.disabled === true) throw new Error("User disabled");

  return {
    uid: user.localId,
    email: String(email || "").trim(),
    emailVerified: user.emailVerified === true,
    isAnonymous: isAnonymous,
  };
}

function parseJwt_(t) {
  const p = t.split(".")[1];
  return JSON.parse(
    Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString()
  );
}

function getAllowedDomains_() {
  const raw =
    PropertiesService.getScriptProperties().getProperty(
      "ALLOWED_EMAIL_DOMAINS"
    ) || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// オペレーターかどうか（usersシートに載っているか）の確認は操作のたびに走るので、
// シートの中身（メールアドレスの一覧）を OPERATOR_EMAILS_CACHE_SECONDS_ 秒だけ使い回す。
// ログインのとき（ensureAdmin_）と定期の権限の整理（pruneAdmins_）は、使い回さずにシートを読む。
const OPERATOR_EMAILS_CACHE_KEY_ = "operatorEmails:v1";
const OPERATOR_EMAILS_CACHE_SECONDS_ = 300;

function assertOperator_(principal) {
  const email = String((principal && principal.email) || "")
    .trim()
    .toLowerCase();
  if (!email) throw new Error("Forbidden: missing email");
  let emails = cacheGetJson_(OPERATOR_EMAILS_CACHE_KEY_);
  if (!Array.isArray(emails)) {
    emails = Array.from(getAdminEmailSet_());
    cachePutJson_(OPERATOR_EMAILS_CACHE_KEY_, emails, OPERATOR_EMAILS_CACHE_SECONDS_);
  }
  if (emails.indexOf(email) === -1) throw new Error("Forbidden: not in users sheet");
}

// === 結果の使い回し（CacheService のスクリプトキャッシュ）=================
// 使えないとき（容量・一時的な失敗）は使い回さずに、毎回読む。
function scriptCache_() {
  try {
    return CacheService.getScriptCache();
  } catch (e) {
    return null;
  }
}

function cacheGetJson_(key) {
  const cache = scriptCache_();
  if (!cache) return null;
  try {
    const raw = cache.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function cachePutJson_(key, value, seconds) {
  const cache = scriptCache_();
  const ttl = Math.floor(Number(seconds) || 0);
  if (!cache || ttl <= 0) return;
  try {
    cache.put(key, JSON.stringify(value), Math.min(ttl, 21600));
  } catch (e) {
    console.warn("cache put failed", key, e);
  }
}

function jsonOk(payload, requestOrigin) {
  const body = Object.assign({ success: true }, payload || {});
  return withCors_(
    ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
      ContentService.MimeType.JSON
    ),
    requestOrigin
  );
}

// ================================
// エラー応答(JSON)の共通フォーマット
// ================================
// 例外が発生したときに、サーバ側ログとクライアント側の両方に
// 分かりやすい情報を残すための共通関数。
// - ログには短いID付きでスタックトレースを出力
// - クライアントには success:false, error, errorId をJSONで返却
// CORSヘッダ付与は withCors_ に任せる。
function jsonErr_(err, requestOrigin) {
  const id = Utilities.getUuid().slice(0, 8);
  console.error("[" + id + "]", (err && err.stack) || err);
  const body = {
    success: false,
    error: String((err && err.message) || err),
    errorId: id,
  };
  // 画面が文で分けなくてよいように、分け方の決まっている失敗には理由（reason）を付けて返す
  if (err && typeof err.reason === "string" && err.reason) {
    body.reason = err.reason;
  }
  return withCors_(
    ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON),
    requestOrigin
  );
}

// 理由（reason）付きのエラーを作る。jsonErr_ が reason を応答に入れる
function errorWithReason_(message, reason) {
  const error = new Error(message);
  error.reason = reason;
  return error;
}

// ================================
// CORSヘッダ付与の共通ラッパー
// ================================
// ContentServiceのレスポンスに対して、
// Access-Control-Allow-* 系のヘッダをまとめて付与する。
// 実際に許可するOriginは normalizeAllowedOrigin_ で
// 設定済みのホワイトリストに基づいて決定する。
function withCors_(output, requestOrigin) {
  if (!output || typeof output.setHeader !== "function") {
    return output;
  }
  const origin = normalizeAllowedOrigin_(requestOrigin);
  return output
    .setHeader("Access-Control-Allow-Origin", origin)
    .setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    .setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Accept, X-Requested-With, Origin"
    )
    .setHeader("Access-Control-Max-Age", "600")
    .setHeader("Vary", "Origin");
}

function normalizeAllowedOrigin_(requestOrigin) {
  const origin = String(requestOrigin || "").trim();
  if (origin && ALLOWED_ORIGINS.indexOf(origin) !== -1) {
    return origin;
  }
  if (ALLOWED_ORIGINS.indexOf("*") !== -1) {
    return "*";
  }
  return ALLOWED_ORIGINS[0] || "*";
}

function normalizeKey_(value) {
  return String(value || "").trim();
}

// === データベース全体に関わる操作の権限確認 ==================
// スクリプトプロパティ SUPER_ADMIN_EMAILS（カンマ区切りのメールアドレス）に
// 載っている人だけを許可する。未設定なら誰も許可しない。
function isSuperAdmin_(principal) {
  const raw =
    PropertiesService.getScriptProperties().getProperty("SUPER_ADMIN_EMAILS") ||
    "";
  const allowed = raw
    .split(",")
    .map((value) => normalizeEmail_(value))
    .filter(Boolean);
  const email = normalizeEmail_(principal && principal.email);
  return Boolean(email) && allowed.indexOf(email) !== -1;
}

function assertSuperAdmin_(principal) {
  if (!isSuperAdmin_(principal)) {
    throw new Error(
      "この操作は許可された管理者だけが実行できます（SUPER_ADMIN_EMAILS）。"
    );
  }
}

function normalizeEmail_(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function normalizeEventId_(eventId) {
  return normalizeKey_(eventId);
}

function normalizeScheduleId_(scheduleId) {
  const normalized = normalizeKey_(scheduleId);
  return normalized || DEFAULT_SCHEDULE_KEY;
}

function buildScheduleKey_(eventId, scheduleId) {
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    return "";
  }
  return eventKey + "::" + normalizeScheduleId_(scheduleId);
}

function getEventActiveSchedulePath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `render/events/${eventKey}/activeSchedule` : "";
}

function getEventSessionPath_(eventId, uid = null) {
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    throw new Error("eventId is required for session path");
  }
  const uidKey = uid ? normalizeKey_(uid) : "";
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションを分ける
  return uidKey
    ? `render/events/${eventKey}/sessions/${uidKey}`
    : `render/events/${eventKey}/sessions`;
}

function getEventSessionsPath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `render/events/${eventKey}/sessions` : "";
}

// イベントのディスプレイの合言葉（表示URLの key）。管理画面が作り、ディスプレイはセッションに入れる
function getDisplayKeyPath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `displayKeys/${eventKey}` : "";
}

// イベントごとの、承認されたディスプレイ（{uid: true}）。日程を設定するたびに入れ替える
function getDisplayApprovalsPath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `screens/approved/${eventKey}` : "";
}

function buildActiveScheduleRecord_(assignment, session, operatorUid) {
  if (!assignment || typeof assignment !== "object") {
    return null;
  }
  const eventId = normalizeEventId_(assignment.eventId);
  if (!eventId) {
    return null;
  }
  const scheduleId = normalizeScheduleId_(assignment.scheduleId);
  const scheduleKey = buildScheduleKey_(eventId, scheduleId);
  const sessionUid = normalizeKey_(session && session.uid);
  const sessionId = normalizeKey_(session && session.sessionId);
  const lockedAt = Number(assignment.lockedAt || Date.now());
  // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
  return {
    eventId,
    scheduleId,
    scheduleKey,
    mode: "locked",
    lockedAt,
    updatedAt: lockedAt,
    lockedByUid: normalizeKey_(assignment.lockedByUid || operatorUid),
    lockedByEmail: String(assignment.lockedByEmail || "").trim(),
    lockedByName: String(assignment.lockedByName || "").trim(),
    sessionUid,
    sessionId,
    expiresAt: Number((session && session.expiresAt) || 0) || null,
  };
}

// ================================
// リクエスト元Originの推定
// ================================
// フロントエンドから送られてきたリクエストの中から、
// 「どのOrigin(https://example.com)から呼ばれたか」を推定する。
// - JSONボディ内の origin / requestOrigin
// - URLパラメータの origin など
// を見て、URLとして妥当なものだけを取り出し、origin部分だけに正規化する。
function getRequestOrigin_(event, body) {
  const fallback =
    extractOriginFromBody_(body) || extractOriginFromParams_(event);
  if (fallback) {
    return fallback;
  }
  return "";
}

function extractOriginFromBody_(body) {
  if (!body || typeof body !== "object") {
    return "";
  }
  return sanitizeOrigin_(body.origin || body.requestOrigin || "");
}

function extractOriginFromParams_(event) {
  if (!event) return "";
  const single = event.parameter && event.parameter.origin;
  if (single) {
    const value = Array.isArray(single) ? single[0] : single;
    const normalized = sanitizeOrigin_(value);
    if (normalized) {
      return normalized;
    }
  }
  const multi = event.parameters && event.parameters.origin;
  if (Array.isArray(multi) && multi.length) {
    for (let i = 0; i < multi.length; i++) {
      const normalized = sanitizeOrigin_(multi[i]);
      if (normalized) {
        return normalized;
      }
    }
  }
  return "";
}

function sanitizeOrigin_(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.origin;
  } catch (error) {
    return "";
  }
}

// === Firebase RTDB REST APIラッパー =========================
// fetchRtdb_: 指定パスのノードをGETしてJSONとして返す。
// patchRtdb_: 複数パスに対する部分更新(PATCH)をまとめて行う。
// postRtdb_: 指定パスにpush形式で新しい子ノードを追加する。
// すべてBearerトークン認証付きでUrlFetchAppを通して叩く。
function fetchRtdb_(path, token) {
  const res = UrlFetchApp.fetch(rtdbUrl_(path), {
    method: "get",
    headers: token ? { Authorization: "Bearer " + token } : {},
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code === 200) {
    const text = res.getContentText();
    if (!text || text === "null") return null;
    return JSON.parse(text);
  }
  if (code === 404) return null;
  throw new Error("RTDB fetch failed: HTTP " + code);
}

function patchRtdb_(updates, token) {
  if (!updates || typeof updates !== "object") return;
  const res = UrlFetchApp.fetch(rtdbUrl_(""), {
    method: "patch",
    contentType: "application/json",
    payload: JSON.stringify(updates),
    headers: { Authorization: "Bearer " + token },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 400) {
    throw new Error(
      "RTDB patch failed: HTTP " + code + " " + res.getContentText()
    );
  }
}

function putRtdb_(path, data, token) {
  const res = UrlFetchApp.fetch(rtdbUrl_(path), {
    method: "put",
    contentType: "application/json",
    payload: JSON.stringify(data),
    headers: { Authorization: "Bearer " + token },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 400) {
    throw new Error(
      "RTDB put failed: HTTP " + code + " " + res.getContentText()
    );
  }
}

function postRtdb_(path, data, token) {
  const res = UrlFetchApp.fetch(rtdbUrl_(path), {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(data),
    headers: { Authorization: "Bearer " + token },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 400) {
    throw new Error(
      "RTDB post failed: HTTP " + code + " " + res.getContentText()
    );
  }
  const textBody = res.getContentText();
  return textBody ? JSON.parse(textBody) : null;
}

// === ディスプレイの割り当てを書き換える処理の排他制御 =============
// 日程の設定（lockDisplaySchedule_）と、ローテーションの保存・解除は、
// どれも render/events/{eventId}/activeSchedule を書き換える。
// 同時に動くと後勝ちで上書きされるため、同じ ScriptLock の中で行う。
// （ディスプレイのセッションの開始・ハートビート・終了は、display.html が Firebase に直接書き込むため、ここでは守れない）
function withDisplayLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error("他の操作が処理中です。数秒後にもう一度お試しください。");
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// 現在の割り当て（日程を固定したもの）を activeSchedule から読む。
// 画面側（scripts/shared/schedule-conflict.js の parseActiveSchedule）と同じく、
// 日程を持たないもの（ローテーションなど）は割り当て無しとして扱う。
function readLockedAssignment_(eventId, token) {
  const activePath = getEventActiveSchedulePath_(eventId);
  if (!activePath) return null;
  const record = fetchRtdb_(activePath, token);
  if (!record || typeof record !== "object") return null;
  const recordEventId = normalizeEventId_(record.eventId);
  const rawScheduleId = String(record.scheduleId || "").trim();
  if (!recordEventId || recordEventId !== normalizeEventId_(eventId) || !rawScheduleId) {
    return null;
  }
  const scheduleId = normalizeScheduleId_(rawScheduleId);
  return {
    eventId: recordEventId,
    scheduleId,
    scheduleKey: buildScheduleKey_(recordEventId, scheduleId),
    lockedAt: Number(record.lockedAt || record.updatedAt || 0) || 0,
    lockedByUid: normalizeKey_(record.lockedByUid),
    lockedByEmail: String(record.lockedByEmail || "").trim(),
    lockedByName: String(record.lockedByName || "").trim(),
  };
}

// === ディスプレイの表示日程（assignment）を設定する =================
// イベントごとの「ディスプレイがどの日程を表示するか」は、この関数が書く
// render/events/{eventId}/activeSchedule が唯一の正解（各セッションの assignment はその写し）。
// 画面側の日程の競合判定はすべてこの値を基準にする
// （docs/schedule-conflict.md を参照）。
//
// options.expectedScheduleKey:
//   - 文字列で渡された場合（"" を含む）: 比較して一致すれば書き換える（compare-and-set）。
//     サーバー上の現在の割り当てのキーが expectedScheduleKey と一致する場合のみ書き換える。
//     一致しない場合は例外ではなく { conflict: true, assignment } を返し、
//     画面側に「最新の割り当て」を見せて判断し直してもらう。
//     一致する場合は、他のオペレーターが設定した割り当てでも明示的に引き継げる。
//   - 渡されない場合（旧クライアント）: 従来どおり、他人の割り当ては上書きできない。
//
// 読み取りから書き込みまでを ScriptLock で囲み（withDisplayLock_）、同時操作で後勝ちにならないようにする。
function lockDisplaySchedule_(
  principal,
  rawEventId,
  rawScheduleId,
  rawScheduleLabel,
  rawOperatorName,
  options
) {
  return withDisplayLock_(() =>
    lockDisplayScheduleLocked_(
      principal,
      rawEventId,
      rawScheduleId,
      rawScheduleLabel,
      rawOperatorName,
      options || {}
    )
  );
}

function lockDisplayScheduleLocked_(
  principal,
  rawEventId,
  rawScheduleId,
  rawScheduleLabel,
  rawOperatorName,
  options
) {
  const hasExpectation = typeof options.expectedScheduleKey === "string";
  const expectedScheduleKey = hasExpectation
    ? String(options.expectedScheduleKey).trim()
    : "";
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required.");
  }
  const scheduleId = normalizeKey_(rawScheduleId);
  const operatorName = String(rawOperatorName || "").trim();
  const operatorUid = normalizeKey_(principal && principal.uid);
  if (!operatorUid) {
    throw new Error("操作アカウントを特定できませんでした。");
  }
  assertOperatorForEvent_(principal, eventId);
  const token = getFirebaseAccessToken_();
  const now = Date.now();
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、全てのセッションを取得
  const eventSessionsPath = getEventSessionsPath_(eventId);
  const sessions = fetchRtdb_(eventSessionsPath, token) || {};
  // 有効なセッションを抽出（status: "active" かつ期限切れでなく、イベントの合言葉と合うもの）。
  // 合言葉は表示URLの key。合わないセッション（合言葉を作り直す前のものなど）は承認しない
  const displayKey = String(fetchRtdb_(getDisplayKeyPath_(eventId), token) || "");
  const activeSessions = [];
  Object.entries(sessions).forEach(([uid, session]) => {
    if (!session || typeof session !== "object") return;
    const sessionStatus = String(session.status || "").trim();
    const expiresAt = Number(session.expiresAt || 0);
    const keyMatches = Boolean(displayKey) && String(session.displayKey || "") === displayKey;
    if (sessionStatus === "active" && expiresAt > now && keyMatches) {
      activeSessions.push({ uid: normalizeKey_(uid), session });
    }
  });
  // このイベントで承認するディスプレイ。前の承認は入れ替えて消す（今つながっているディスプレイだけにする）
  const approvedDisplays = {};
  activeSessions.forEach(({ uid }) => {
    approvedDisplays[uid] = true;
  });
  if (activeSessions.length === 0) {
    throw errorWithReason_("ディスプレイのセッションが有効ではありません。", "no-display");
  }
  // 割り当ては全ての有効なセッションに同じものを設定する。
  // activeSchedule に書くセッション情報には、最初の有効なセッションを使う。
  const firstSession = activeSessions[0].session;
  const sessionUid = normalizeKey_(firstSession.uid);
  if (!sessionUid) {
    throw errorWithReason_("ディスプレイのセッション情報が不完全です。", "no-display");
  }
  const normalizedScheduleId = normalizeScheduleId_(scheduleId);
  const scheduleKey = buildScheduleKey_(eventId, normalizedScheduleId);
  // 現在の割り当ては activeSchedule から読む（画面が競合の判定に使うのと同じ値）。
  // セッションごとの assignment は、ディスプレイが再接続するとセッションごと書き直されて消えるため使わない。
  const existingAssignment = readLockedAssignment_(eventId, token);
  const currentKey = existingAssignment ? existingAssignment.scheduleKey : "";
  if (existingAssignment && currentKey === scheduleKey) {
    // 同じ日程が設定済みでも、あとから接続したディスプレイ（未承認）を承認し、
    // 再接続で消えた activeSchedule を書き直す
    const approvals = {};
    approvals[getDisplayApprovalsPath_(eventId)] = approvedDisplays;
    activeSessions.forEach(({ uid, session }) => {
      const sessionAssignment =
        session.assignment && typeof session.assignment === "object"
          ? session.assignment
          : null;
      const sessionKey = sessionAssignment
        ? buildScheduleKey_(sessionAssignment.eventId, sessionAssignment.scheduleId)
        : "";
      if (sessionKey !== currentKey) {
        approvals[getEventSessionPath_(eventId, uid)] = Object.assign({}, session, {
          eventId,
          scheduleId: normalizedScheduleId,
          assignment: existingAssignment,
        });
      }
    });
    const activePathForExisting = getEventActiveSchedulePath_(eventId);
    const activeRecordForExisting = buildActiveScheduleRecord_(
      existingAssignment,
      firstSession,
      normalizeKey_(existingAssignment.lockedByUid) || operatorUid
    );
    if (activePathForExisting && activeRecordForExisting) {
      approvals[activePathForExisting] = activeRecordForExisting;
    }
    patchRtdb_(approvals, token);
    return {
      assignment: Object.assign({}, existingAssignment, {
        scheduleKey: currentKey,
      }),
    };
  }
  if (hasExpectation) {
    if (currentKey !== expectedScheduleKey) {
      return {
        conflict: true,
        assignment: existingAssignment
          ? Object.assign({}, existingAssignment, { scheduleKey: currentKey })
          : null,
      };
    }
  } else if (existingAssignment) {
    const lockedByUid = normalizeKey_(existingAssignment.lockedByUid);
    if (lockedByUid && lockedByUid !== operatorUid) {
      throw new Error("他のオペレーターがディスプレイを固定しています。");
    }
  }
  // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
  const assignment = {
    eventId,
    scheduleId: normalizedScheduleId,
    scheduleKey,
    lockedAt: now,
    lockedByUid: operatorUid,
    lockedByEmail: String(principal.email || "").trim(),
    lockedByName: operatorName || String(principal.email || "").trim(),
  };
  // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
  const nextSession = Object.assign({}, firstSession, {
    eventId,
    scheduleId: normalizedScheduleId,
    assignment,
  });
  const updates = {};
  // 全ての有効なセッションに対してassignmentを設定（複数display.htmlの同時表示に対応）
  // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
  activeSessions.forEach(({ uid, session }) => {
    const nextSessionForUid = Object.assign({}, session, {
      eventId,
      scheduleId: normalizedScheduleId,
      assignment,
    });
    // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
    // 各uidごとのセッションパスに保存
    const sessionPath = getEventSessionPath_(eventId, uid);
    updates[sessionPath] = nextSessionForUid;
  });
  updates[getDisplayApprovalsPath_(eventId)] = approvedDisplays;
  const activeSchedulePath = getEventActiveSchedulePath_(eventId);
  const activeRecord = buildActiveScheduleRecord_(
    assignment,
    nextSession,
    operatorUid
  );
  if (activeSchedulePath && activeRecord) {
    updates[activeSchedulePath] = activeRecord;
  }
  patchRtdb_(updates, token);
  return { assignment };
}

// === イベント単位の操作の入り口で、オペレーターかと eventId を確かめる ==========
// users シートのオペレーターは、どのイベントも操作できる（イベントごとの権限は持たない）。
function assertOperatorForEvent_(principal, eventId) {
  assertOperator_(principal);
  if (!normalizeEventId_(eventId)) {
    throw new Error("eventId is required.");
  }
}
// === 年度が変わったら、利用者の登録（users シートと登録フォーム）をリセットする ====
// Apps Script の時間主導トリガーから1日1回呼び出す（docs/manual-deploy-checklist.md の C-4）。
// 年度は5月1日から。年度が変わってから最初の実行で、次の2つを行う。
//   1. スプレッドシートにつながっている登録フォームの回答を消す（フォームにもう一度答えられるようになる）
//   2. users シートと、フォームの回答が入るシートの行を消す（前の年度の人がログインできないようにする）
// 消したあと、users シートに載っていない人の管理者権限は、夜間の pruneAdmins が消す。
// 以前は「5月1日に動いたときだけ」で、フォームがあるとフォームの回答しか消さず、users シートが残っていた。
// リセットした年度はスクリプトプロパティ USER_REGISTRATION_RESET_YEAR に記録する（同じ年度に2回リセットしない）。
const USER_REGISTRATION_RESET_PROPERTY_ = "USER_REGISTRATION_RESET_YEAR";
const USER_REGISTRATION_RESET_MONTH_ = 5;

// 年度（5月1日から翌年4月30日まで）。2026年4月30日は2025年度、2026年5月1日は2026年度
function userRegistrationFiscalYear_(date) {
  const year = date.getFullYear();
  return date.getMonth() + 1 >= USER_REGISTRATION_RESET_MONTH_ ? year : year - 1;
}

// リセットするかを決める（Apps Script を使わないので、テストで確かめられる）。
// 記録が無い（この仕組みを入れたばかり）ときは、リセットせずに今の年度を記録するだけにする
// （反映した日にいきなり全員の登録が消えないように）。
function planUserRegistrationReset_(now, recordedYear) {
  const fiscalYear = userRegistrationFiscalYear_(now);
  const recorded = Number(recordedYear);
  if (!recordedYear || !Number.isFinite(recorded)) {
    return { reset: false, record: fiscalYear };
  }
  if (fiscalYear > recorded) {
    return { reset: true, record: fiscalYear };
  }
  return { reset: false, record: null };
}

// 見出しの行（1行目）を残して、下の行を消す。シートの行をすべて消すことはできないので、
// 消すと行が残らない場合は先に空の行を1つ足す
function deleteSheetDataRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const count = lastRow - 1;
  const frozen = sheet.getFrozenRows();
  if (sheet.getMaxRows() - frozen <= count) {
    sheet.insertRowAfter(lastRow);
  }
  sheet.deleteRows(2, count);
  return count;
}

// 利用者の登録をリセットする（年度に関係なく、すぐに消す）
function resetUserRegistration_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const formUrl = ss.getFormUrl();
  if (formUrl) {
    FormApp.openByUrl(formUrl).deleteAllResponses();
    console.log("[resetUserRegistration_] 登録フォームの回答を消しました");
  }
  const usersSheet = ss.getSheetByName("users");
  const targets = ss.getSheets().filter((sheet) => sheet.getFormUrl() || sheet.getName() === "users");
  targets.forEach((sheet) => {
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      // users シートが、フォームの回答のシートを式で写しているだけなら、写し元を消せば空になる。式は消さない
      const formulas = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getFormulas();
      if (formulas.some((row) => row.some((formula) => formula))) {
        console.log(`[resetUserRegistration_] 「${sheet.getName()}」は式で作られているので、行を消しません`);
        return;
      }
    }
    const removed = deleteSheetDataRows_(sheet);
    console.log(`[resetUserRegistration_] 「${sheet.getName()}」の ${removed} 行を消しました`);
  });
  if (!usersSheet) {
    console.warn("[resetUserRegistration_] users シートが見つかりません");
  }
}

// トリガーに設定する関数（名前は以前と同じ。設定済みのトリガーがそのまま使える）
function dailyCheckAndResetUserForm() {
  const properties = PropertiesService.getScriptProperties();
  const plan = planUserRegistrationReset_(new Date(), properties.getProperty(USER_REGISTRATION_RESET_PROPERTY_));
  if (plan.reset) {
    resetUserRegistration_();
  }
  if (plan.record !== null) {
    properties.setProperty(USER_REGISTRATION_RESET_PROPERTY_, String(plan.record));
  }
  console.log("[dailyCheckAndResetUserForm]", JSON.stringify(plan));
}

// 手で、今すぐ登録をリセットするとき（Apps Script エディタで選んで実行する）。
// 全員の登録が消え、登録フォームに答え直すまで誰もログインできなくなる
function resetUserRegistrationNow() {
  resetUserRegistration_();
  PropertiesService.getScriptProperties().setProperty(
    USER_REGISTRATION_RESET_PROPERTY_,
    String(userRegistrationFiscalYear_(new Date()))
  );
}

// === Firebase RTDB用のアクセストークンを取得する ==================
// サービスアカウント情報(スクリプトプロパティなど)からJWTを組み立て、
// Googleのトークンエンドポイントに対してOAuthトークンを発行してもらう。
// fetchRtdb_ / patchRtdb_ / postRtdb_ でAuthorization: Bearer に
// セットするための短命アクセストークンを返す。
// 発行したトークン（1時間有効）は、期限の5分前まで使い回す。
// 以前は GAS を呼ぶたびに（logAction では2回）署名とトークンの発行をしていた。
const FIREBASE_TOKEN_CACHE_KEY_ = "firebaseAccessToken:v1";

function getFirebaseAccessToken_() {
  const cached = cacheGetJson_(FIREBASE_TOKEN_CACHE_KEY_);
  if (cached && typeof cached.token === "string" && cached.token) {
    return cached.token;
  }
  const issued = issueFirebaseAccessToken_();
  cachePutJson_(
    FIREBASE_TOKEN_CACHE_KEY_,
    { token: issued.token },
    issued.expiresIn - 300
  );
  return issued.token;
}

function issueFirebaseAccessToken_() {
  const properties = PropertiesService.getScriptProperties();
  const CLIENT_EMAIL = properties.getProperty("CLIENT_EMAIL");
  const privateKeyFromProperties = properties.getProperty("PRIVATE_KEY");
  const PRIVATE_KEY = privateKeyFromProperties.replace(/\\n/g, "\n");

  const header = {
    alg: "RS256",
    typ: "JWT",
  };

  const now = Math.floor(Date.now() / 1000);
  const claimSet = {
    iss: CLIENT_EMAIL,
    sub: CLIENT_EMAIL,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
    scope:
      "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
  };

  const jwtHeader = Utilities.base64EncodeWebSafe(JSON.stringify(header));
  const jwtClaimSet = Utilities.base64EncodeWebSafe(JSON.stringify(claimSet));
  const signatureInput = `${jwtHeader}.${jwtClaimSet}`;

  const signature = Utilities.computeRsaSha256Signature(
    signatureInput,
    PRIVATE_KEY
  );
  const encodedSignature = Utilities.base64EncodeWebSafe(signature);

  const signedJwt = `${signatureInput}.${encodedSignature}`;

  const response = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
    method: "post",
    contentType: "application/x-www-form-urlencoded",
    payload: {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signedJwt,
    },
  });

  const responseData = JSON.parse(response.getContentText());
  return {
    token: responseData.access_token,
    expiresIn: Number(responseData.expires_in) || 3600,
  };
}

function notifyUpdate(kind, maybeKind) {
  function coerceKind(value) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed || "";
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    return "";
  }

  let resolvedKind = coerceKind(kind);
  if (!resolvedKind) {
    resolvedKind = coerceKind(maybeKind);
  }
  if (!resolvedKind && kind && typeof kind === "object") {
    resolvedKind =
      coerceKind(kind.kind) ||
      coerceKind(kind.parameter && kind.parameter.kind) ||
      coerceKind(kind.namedValues && kind.namedValues.kind);
  }
  if (!resolvedKind) {
    resolvedKind = "misc";
  }

  const sanitizedKind = resolvedKind
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const safeKind = sanitizedKind || "misc";

  // 通知は同じ場所に「いつ変わったか」を上書きするだけなので、鍵で順番を待たない
  // （以前は鍵を取っていて、ほかの GAS の処理と順番待ちになっていた）
  const properties = PropertiesService.getScriptProperties();
  const FIREBASE_DB_URL = properties.getProperty("FIREBASE_DB_URL");
  if (!FIREBASE_DB_URL) {
    throw new Error("FIREBASE_DB_URL script property is not configured.");
  }
  const accessToken = getFirebaseAccessToken_();

  const baseUrl = FIREBASE_DB_URL.replace(/\/+$/, "");
  const url = `${baseUrl}/signals/${encodeURIComponent(safeKind)}.json`;
  const payload = {
    triggeredAt: new Date().getTime(),
    resolvedKind: safeKind,
  };

  const options = {
    method: "put",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    headers: {
      Authorization: "Bearer " + accessToken,
    },
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(url, options);
  Logger.log(
    "Firebase notified via OAuth2. Response: " + response.getContentText()
  );
}
function toIsoJst_(d) {
  return Utilities.formatDate(d, "Asia/Tokyo", "yyyy-MM-dd'T'HH:mm:ssXXX");
}

// === シートの内容を「ヘッダ行付きの配列」に変換して取得する =========
// 指定したシート名の1行目をキーとして扱い、2行目以降のデータを
// [{ヘッダ1: 値, ヘッダ2: 値, ...}, ...] という形の配列にして返す。
// usersシートやconfigシートなど、ヘッダ付きテーブルを扱うときの共通入り口。
function getSheetData_(sheetKey) {
  const normalized = String(sheetKey || "")
    .trim()
    .toLowerCase();
  if (normalized !== "users") {
    throw new Error("Invalid sheet: " + sheetKey);
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("users");
  if (!sheet) {
    throw new Error("Sheet not found: users");
  }

  const values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    return [];
  }

  const headers = values[0].map((header, index) => {
    const label = String(header || "").trim();
    return label || `column_${index}`;
  });

  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (
      !row ||
      row.length === 0 ||
      row.every((value) => value === "" || value == null)
    ) {
      continue;
    }
    const entry = {};
    headers.forEach((header, index) => {
      entry[header] = row[index];
    });
    rows.push(entry);
  }

  return rows;
}
