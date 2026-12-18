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

const DISPLAY_SESSION_TTL_MS = 60 * 1000;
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

// 値がDateならISO形式の文字列(2025-11-20T...Z)に変換し、
// それ以外なら元の値をそのまま返す。
// ログやデバッグ用に「日付をそれなりに読みやすく」するための関数。
/**
 * 値をISO 8601(JST)文字列に正規化するか、生値のトリム結果を返します。
 * @param {any} value
 * @returns {string}
 */
function toIsoStringOrValue_(value) {
  const date = parseDateCell_(value);
  if (date) {
    return toIsoJst_(date);
  }
  return String(value || "").trim();
}

/**
 * セル値を真偽値に変換します。文字列や数値の一般的な truthy 記法にも対応します。
 * @param {any} value
 * @returns {boolean}
 */
function toBooleanCell_(value) {
  if (value === true) return true;
  if (value === false || value == null) return false;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return (
      normalized === "true" ||
      normalized === "1" ||
      normalized === "yes" ||
      normalized === "y"
    );
  }
  return false;
}

function formatQuestionTimestamp_(value) {
  const date = parseDateCell_(value) || new Date();
  return Utilities.formatDate(date, "Asia/Tokyo", "yyyy/MM/dd HH:mm:ss");
}

function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// 値がDateならISO形式の文字列(2025-11-20T...Z)に変換し、
// それ以外なら元の値をそのまま返す。
// ログやデバッグ用に「日付をそれなりに読みやすく」するための関数。
/**
 * 値をISO 8601(JST)文字列に正規化するか、生値のトリム結果を返します。
 * @param {any} value
 * @returns {string}
 */
/**
 * セル値を真偽値に変換します。文字列や数値の一般的な truthy 記法にも対応します。
 * @param {any} value
 * @returns {boolean}
 */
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

    // 画面表示セッション系のアクション
    const displayActions = new Set([
      "beginDisplaySession",
      "heartbeatDisplaySession",
      "endDisplaySession",
    ]);

    // 認証なしで呼び出せる例外アクション
    // - submitQuestion: 視聴者からの質問投稿
    // - processQuestionQueueForToken: トークン単位のキュー処理
    const noAuthActions = new Set([
      "submitQuestion",
      "processQuestionQueueForToken",
    ]);
    let principal = null;

    // 認証が必要なアクションについては、idTokenを検証してユーザー情報を取得する。
    // display系のアクションだけは匿名許可オプション付き。
    if (!noAuthActions.has(action)) {
      principal = requireAuth_(
        idToken,
        displayActions.has(action) ? { allowAnonymous: true } : {}
      );
    }

    const ok = (payload) => jsonOk(payload, requestOrigin);

    // ここから下は action ごとの振り分け。
    // それぞれの case で、専用の処理関数を呼び出し、その結果を ok(...) でラップして返す。
    switch (action) {
      // 例: 質問投稿
      case "submitQuestion":
        return ok(submitQuestion_(req));

      // 例: 質問キューの処理
      case "processQuestionQueueForToken":
        return ok(processQuestionQueueForToken_(req.token));

      // 例: 表示用セッションの開始 / 心拍 / 終了
      // （display.html 側からの定期的な通信）
      case "beginDisplaySession":
        return ok(beginDisplaySession_(principal, req.eventId));
      case "heartbeatDisplaySession":
        return ok(
          heartbeatDisplaySession_(principal, req.sessionId, req.eventId)
        );
      case "endDisplaySession":
        return ok(
          endDisplaySession_(principal, req.sessionId, req.reason, req.eventId)
        );

      case "ensureAdmin":
        return ok(ensureAdmin_(principal));
      case "processQuestionQueue":
        assertOperator_(principal);
        return ok(processQuestionSubmissionQueue_());
      case "fetchSheet":
        assertOperator_(principal);
        if (
          String(req.sheet || "")
            .trim()
            .toLowerCase() !== "users"
        ) {
          throw new Error("fetchSheet is only available for the users sheet.");
        }
        return ok({ data: getSheetData_(req.sheet) });
      case "addTerm":
        assertOperator_(principal);
        return ok(addDictionaryTerm(req.term, req.ruby, req.uid));
      case "updateTerm":
        assertOperator_(principal);
        return ok(updateDictionaryTerm(req.uid, req.term, req.ruby));
      case "deleteTerm":
        assertOperator_(principal);
        return ok(deleteDictionaryTerm(req.uid, req.term));
      case "toggleTerm":
        assertOperator_(principal);
        return ok(toggleDictionaryTerm(req.uid, req.enabled, req.term));
      case "batchDeleteTerms":
        assertOperator_(principal);
        return ok(batchDeleteDictionaryTerms(req.uids));
      case "batchToggleTerms":
        assertOperator_(principal);
        return ok(batchToggleDictionaryTerms(req.uids, req.enabled));
      case "updateStatus":
        assertOperator_(principal);
        return ok(
          updateAnswerStatus(req.uid, req.status, req.eventId, req.scheduleId)
        );
      case "editQuestion":
        assertOperator_(principal);
        return ok(editQuestionText(req.uid, req.text));
      case "batchUpdateStatus":
        assertOperator_(principal);
        return ok(
          batchUpdateStatus(
            req.uids,
            req.status,
            req.eventId,
            req.scheduleId,
            principal
          )
        );
      case "updateSelectingStatus":
        assertOperator_(principal);
        return ok(updateSelectingStatus(req.uid, req.scheduleId, principal));
      case "clearSelectingStatus":
        assertOperator_(principal);
        return ok(clearSelectingStatus(principal));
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
      case "saveScheduleRotation":
        assertOperator_(principal);
        return ok(
          saveScheduleRotation_(
            principal,
            req.eventId,
            req.entries != null
              ? req.entries
              : (req.rotation && req.rotation.entries) || req.rotation,
            {
              operatorName: req.operatorName,
              defaultDwellMs: req.defaultDwellMs,
              defaultDurationMs: req.defaultDurationMs,
              entries: req.rotation && req.rotation.entries,
            }
          )
        );
      case "clearScheduleRotation":
        assertOperator_(principal);
        return ok(clearScheduleRotation_(principal, req.eventId));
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
      case "migrateLegacyPaths":
        assertOperator_(principal);
        assertSuperAdmin_(principal);
        return ok(migrateLegacyPaths_(req.dryRun !== false));
      case "whoami":
        // デバッグ用途: 現在のprincipal情報（認証されたユーザー）を返す。
        return ok({ principal });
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

// ================================
// 視聴者からの質問投稿を受け付ける
// ================================
// 質問フォーム(question-form.htmlなど)から送られてくるデータを受け取り、
// 1. ラジオネーム・質問本文などをバリデーションする
// 2. token(一時リンク)をRTDB上で検証する
// 3. イベント・日程・参加者情報と整合しているかチェックする
// 4. 「質問受付キュー(questionIntake/submissions/...)」に1件分として積む
//
// ここではあくまで「キューに積むだけ」で、本番の質問一覧への反映は
// processQuestionSubmissionQueue_ 側でまとめて行う。
function submitQuestion_(payload) {
  const radioName = String(payload.radioName || payload.name || "").trim();
  const questionText = String(payload.question || payload.text || "").trim();
  const payloadGroupNumber = String(
    payload.groupNumber || payload.group || ""
  ).trim();
  const rawGenre = String(payload.genre || "").trim();
  const payloadScheduleLabel = String(
    payload.schedule || payload.date || ""
  ).trim();
  const payloadScheduleLocation = String(payload.scheduleLocation || "").trim();
  const payloadScheduleStart = String(payload.scheduleStart || "").trim();
  const payloadScheduleEnd = String(payload.scheduleEnd || "").trim();
  const payloadEventId = String(payload.eventId || "").trim();
  const payloadEventName = String(payload.eventName || "").trim();
  const payloadScheduleId = String(payload.scheduleId || "").trim();
  const payloadParticipantId = String(payload.participantId || "").trim();
  const payloadScheduleDate = String(payload.scheduleDate || "").trim();
  const rawToken = String(payload.token || "").trim();
  const payloadQuestionLength = Number(payload.questionLength || 0);

  // --- 基本的なバリデーション --------------------
  if (!radioName) throw new Error("ラジオネームを入力してください。");
  if (!questionText) throw new Error("質問・お悩みを入力してください。");
  if (!rawToken) {
    throw new Error(
      "アクセス情報を確認できませんでした。配布されたリンクから再度アクセスしてください。"
    );
  }
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(rawToken)) {
    throw new Error(
      "アクセスリンクが無効です。最新のURLからアクセスしてください。"
    );
  }

  // --- tokenを使ってRTDBからリンク情報を取得 --------------------
  let accessToken;
  try {
    // Firebase RTDB にアクセスするためのアクセストークンを取得
    accessToken = getFirebaseAccessToken_();
  } catch (error) {
    throw new Error(
      "アクセスリンクの検証に失敗しました。時間をおいて再試行してください。"
    );
  }

  let tokenRecord = null;
  try {
    // questionIntake/tokens/{token} から、イベントや参加者に紐づく情報を取得
    tokenRecord = fetchRtdb_("questionIntake/tokens/" + rawToken, accessToken);
  } catch (error) {
    throw new Error(
      "アクセスリンクの検証に失敗しました。時間をおいて再試行してください。"
    );
  }

  if (!tokenRecord) {
    throw new Error(
      "このリンクは無効化されています。運営までお問い合わせください。"
    );
  }
  if (tokenRecord.revoked) {
    throw new Error(
      "このリンクは無効化されています。運営までお問い合わせください。"
    );
  }
  const expiresAt = Number(tokenRecord.expiresAt || 0);
  if (expiresAt && Date.now() > expiresAt) {
    throw new Error(
      "このリンクの有効期限が切れています。運営までお問い合わせください。"
    );
  }

  // --- token に紐づくイベント/日程/参加者情報との整合性チェック ----
  const tokenEventId = String(tokenRecord.eventId || "").trim();
  const tokenScheduleId = String(tokenRecord.scheduleId || "").trim();
  // 参加者ID は空でよい（質問フォームは日程ごとの共通リンクで、参加者に紐づかない）
  const tokenParticipantId = String(tokenRecord.participantId || "").trim();
  if (!tokenEventId || !tokenScheduleId) {
    throw new Error(
      "リンクに紐づくイベント情報が確認できません。運営までお問い合わせください。"
    );
  }

  // フォーム側から渡されてきた eventId / scheduleId / participantId が
  // トークンに紐づいているものと矛盾していないか確認する。
  if (payloadEventId && payloadEventId !== tokenEventId) {
    throw new Error(
      "送信されたイベント情報が一致しません。リンクを再度開き直してください。"
    );
  }
  if (payloadScheduleId && payloadScheduleId !== tokenScheduleId) {
    throw new Error(
      "送信された日程情報が一致しません。リンクを再度開き直してください。"
    );
  }
  if (payloadParticipantId && payloadParticipantId !== tokenParticipantId) {
    throw new Error(
      "送信された参加者情報が一致しません。リンクを再度開き直してください。"
    );
  }

  // --- token とフォームからの値をマージして、質問キュー用の1レコードを作る ----
  // 完全正規化: 正規化された場所から情報を取得
  const eventId = tokenEventId;
  const scheduleId = tokenScheduleId;
  const participantId = tokenParticipantId;

  // 正規化された場所から情報を取得
  let eventRecord = {};
  let scheduleRecord = {};
  try {
    eventRecord =
      fetchRtdb_(`questionIntake/events/${eventId}`, accessToken) || {};
  } catch (ignoreEventError) {
    eventRecord = {};
  }
  try {
    scheduleRecord =
      fetchRtdb_(
        `questionIntake/schedules/${eventId}/${scheduleId}`,
        accessToken
      ) || {};
  } catch (ignoreScheduleError) {
    scheduleRecord = {};
  }
  const eventName = String(eventRecord.name || payloadEventName || "").trim();
  const scheduleLabel = String(
    scheduleRecord.label || payloadScheduleLabel || ""
  ).trim();
  const scheduleLocation = String(
    scheduleRecord.location || payloadScheduleLocation || ""
  ).trim();
  const scheduleDate = String(
    scheduleRecord.date || payloadScheduleDate || ""
  ).trim();
  const scheduleStartRaw = String(
    scheduleRecord.startAt || payloadScheduleStart || ""
  ).trim();
  const scheduleEndRaw = String(
    scheduleRecord.endAt || payloadScheduleEnd || ""
  ).trim();
  const guidance = String(
    tokenRecord.guidance || payload.guidance || ""
  ).trim();
  const groupNumber = String(
    tokenRecord.groupNumber || payloadGroupNumber || ""
  ).trim();

  const now = Date.now();
  const questionLength =
    Number.isFinite(payloadQuestionLength) && payloadQuestionLength > 0
      ? Math.floor(payloadQuestionLength)
      : String(questionText).length;
  const clientTimestampRaw = Number(payload.clientTimestamp || 0);
  const clientTimestamp =
    Number.isFinite(clientTimestampRaw) && clientTimestampRaw > 0
      ? clientTimestampRaw
      : now;

  // ベースとなる送信データ（nullや空文字はあとで削る）
  // tokenから取得できる情報（eventId, scheduleId, participantId, eventName, scheduleLabel等）は重複のため含めない
  const submissionBase = {
    token: rawToken,
    radioName,
    question: questionText,
    questionLength,
    genre: rawGenre || "その他",
    clientTimestamp,
    language: String(payload.language || "").trim(),
    userAgent: String(payload.userAgent || "").trim(),
    referrer: String(payload.referrer || "").trim(),
    formVersion: String(payload.formVersion || "").trim(),
    origin: sanitizeOrigin_(payload.origin || payload.requestOrigin || ""),
    status: "pending",
  };

  // ベースとなる送信データ（nullや空文字はあとで削る）
  const submission = {};
  Object.keys(submissionBase).forEach((key) => {
    const value = submissionBase[key];
    if (value == null || value === "") {
      return;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) {
        submission[key] = trimmed;
      }
      return;
    }
    submission[key] = value;
  });

  submission.submittedAt = now;

  // --- RTDBのキュー(questionIntake/submissions/{token}/{entryId})に積む ----
  const entryId = Utilities.getUuid().replace(/-/g, "");
  const updates = {};
  updates[`questionIntake/submissions/${rawToken}/${entryId}`] = submission;

  try {
    patchRtdb_(updates, accessToken);
  } catch (error) {
    console.warn("Failed to queue question submission", error);
    throw new Error(
      "質問の登録に失敗しました。時間をおいて再試行してください。"
    );
  }

  // フロント側用の簡単な結果（キューに入ったかどうか）
  return { queued: true, entryId, submittedAt: toIsoJst_(new Date(now)) };
}

// ================================
// 特定トークンに紐づく質問キューを処理する
// ================================
// submitQuestion_ によって questionIntake/submissions/{token}/... に
// 積まれている質問を、そのtoken分だけまとめて本番の質問一覧に反映する。
// 1. tokenの形式チェックとRTDB上での有効性チェック
// 2. processQuestionSubmissionQueue_ を tokenFilter 付きで呼び出す
// 3. 処理件数などのサマリを呼び出し元に返す
function processQuestionQueueForToken_(rawToken) {
  const token = String(rawToken || "").trim();
  if (!token) {
    throw new Error(
      "アクセスリンクが無効です。最新のURLからアクセスしてください。"
    );
  }
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(token)) {
    throw new Error(
      "アクセスリンクが無効です。最新のURLからアクセスしてください。"
    );
  }

  const accessToken = getFirebaseAccessToken_();
  let tokenRecord = null;
  try {
    tokenRecord = fetchRtdb_("questionIntake/tokens/" + token, accessToken);
  } catch (error) {
    throw new Error(
      "アクセスリンクの検証に失敗しました。時間をおいて再試行してください。"
    );
  }

  if (!tokenRecord || tokenRecord.revoked) {
    throw new Error(
      "このリンクは無効化されています。運営までお問い合わせください。"
    );
  }
  const expiresAt = Number(tokenRecord.expiresAt || 0);
  if (expiresAt && Date.now() > expiresAt) {
    throw new Error(
      "このリンクの有効期限が切れています。運営までお問い合わせください。"
    );
  }

  // 実際のキュー処理は processQuestionSubmissionQueue_ に任せ、
  // ここでは「このtokenに紐づく分だけ」を対象にする。
  const result =
    processQuestionSubmissionQueue_(accessToken, { tokenFilter: [token] }) ||
    {};
  return {
    processed: Number(result.processed || 0),
    discarded: Number(result.discarded || 0),
  };
}

// === 名前の検索用にキーを正規化する =====================
// ユーザー名・ラジオネームなどを検索や突き合わせに使うとき、
// そのままだと全角/半角や見えない文字の違いで一致判定が難しい。
// ここでは:
//  - 前後の空白を除去
//  - Unicode正規化(NFKC)で全角/半角などを揃える
// を行い、「名前のキー」として扱いやすい形に整える。
function normalizeNameKey_(value) {
  return String(value || "")
    .trim()
    .normalize("NFKC");
}

// normalizeNameKey_で正規化した上で、
// ゼロ幅スペースなどの見えない制御文字を取り除く。
// シートやフォーム由来の微妙な差異を吸収して検索しやすくする目的。
function normalizeNameForLookup_(value) {
  return normalizeNameKey_(value).replace(/[\u200B-\u200D\uFEFF]/g, "");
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
  return { status: 200 };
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
    Action: String(actionType || ""),
    Details: String(details || ""),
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

// === RTDBバックアップ用シート(backups)を用意する =========
// アクティブなスプレッドシート内に "backups" という名前のシートを確保し、
// 存在しなければ新規作成する。
// 1行目には [Timestamp, Data] というヘッダを自動で挿入する。
// RTDB全体スナップショットをJSON文字列で保存するための置き場。
function ensureBackupSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = "backups";
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Timestamp", "Data"]);
  }
  return sheet;
}

// === RTDB全体のスナップショットをbackupsシートに保存する ===
// Firebase Realtime Database のルート("/")を丸ごと取得し、
// スプレッドシート "backups" の末尾に
//   [取得時刻, JSON文字列化したスナップショット]
// の形式で1行追記する。
// rowCountは、ヘッダ行を除いたバックアップ件数。
function backupRealtimeDatabase_() {
  const token = getFirebaseAccessToken_();
  const snapshot = fetchRtdb_("", token) || {};
  const sheet = ensureBackupSheet_();
  const now = new Date();
  sheet.appendRow([now, JSON.stringify(snapshot)]);
  return {
    timestamp: toIsoJst_(now),
    rowCount: Math.max(0, sheet.getLastRow() - 1),
  };
}

// === backupsシートの最新バックアップからRTDBを復元する ===
// backupsシートの一番下の行(最新のバックアップ)を取得し、
// JSONをパースしてRTDBのルート("/")にそのままputする。
// 誤操作などでデータが壊れたときに、直近の状態に巻き戻す用途。
// バックアップが無い・壊れている場合はエラーを投げる。
function restoreRealtimeDatabase_() {
  const sheet = ensureBackupSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    throw new Error("バックアップが存在しません。");
  }
  const [[rawTimestamp, rawPayload]] = sheet
    .getRange(lastRow, 1, 1, 2)
    .getValues();
  if (!rawPayload) {
    throw new Error("バックアップデータが空です。");
  }
  let data;
  try {
    data = JSON.parse(rawPayload);
  } catch (error) {
    throw new Error("バックアップデータの解析に失敗しました。");
  }
  const token = getFirebaseAccessToken_();
  putRtdb_("", data, token);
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

function requireAuth_(idToken, options) {
  options = options || {};
  if (!idToken) throw new Error("Missing idToken");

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

function assertOperator_(principal) {
  const email = String((principal && principal.email) || "")
    .trim()
    .toLowerCase();
  if (!email) throw new Error("Forbidden: missing email");
  const users = getSheetData_("users");
  const ok = users.some(
    (row) =>
      String(row["メールアドレス"] || row["email"] || "")
        .trim()
        .toLowerCase() === email
  );
  if (!ok) throw new Error("Forbidden: not in users sheet");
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
  return withCors_(
    ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: String((err && err.message) || err),
        errorId: id,
      })
    ).setMimeType(ContentService.MimeType.JSON),
    requestOrigin
  );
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
function assertSuperAdmin_(principal) {
  const raw =
    PropertiesService.getScriptProperties().getProperty("SUPER_ADMIN_EMAILS") ||
    "";
  const allowed = raw
    .split(",")
    .map((value) => normalizeEmail_(value))
    .filter(Boolean);
  const email = normalizeEmail_(principal && principal.email);
  if (!email || allowed.indexOf(email) === -1) {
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

function toPositiveInteger_(value) {
  if (value == null || value === "") {
    return null;
  }
  const number = Number(value);
  if (!isFinite(number) || number <= 0) {
    return null;
  }
  return Math.round(number);
}

function buildScheduleKey_(eventId, scheduleId) {
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    return "";
  }
  return eventKey + "::" + normalizeScheduleId_(scheduleId);
}

function buildRenderEventBasePath_(eventId, scheduleId) {
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    return "";
  }
  const scheduleKey = normalizeScheduleId_(scheduleId);
  return `render/events/${eventKey}/${scheduleKey}`;
}

function getRenderStatePath_(eventId, scheduleId) {
  const basePath = buildRenderEventBasePath_(eventId, scheduleId);
  if (!basePath) {
    throw new Error("eventId is required for render state path");
  }
  return `${basePath}/state`;
}

function getNowShowingPath_(eventId, scheduleId) {
  const basePath = buildRenderEventBasePath_(eventId, scheduleId);
  if (!basePath) {
    throw new Error("eventId is required for nowShowing path");
  }
  return `${basePath}/nowShowing`;
}

function getEventActiveSchedulePath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `render/events/${eventKey}/activeSchedule` : "";
}

function getEventRotationPath_(eventId) {
  const eventKey = normalizeEventId_(eventId);
  return eventKey ? `render/events/${eventKey}/rotationAssignments` : "";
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

function getActiveSchedulePathForSession_(session) {
  if (!session || typeof session !== "object") {
    return "";
  }
  const assignment =
    session.assignment && typeof session.assignment === "object"
      ? session.assignment
      : null;
  if (assignment && normalizeEventId_(assignment.eventId)) {
    return getEventActiveSchedulePath_(assignment.eventId);
  }
  if (normalizeEventId_(session.eventId)) {
    return getEventActiveSchedulePath_(session.eventId);
  }
  return "";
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

function requireSessionId_(raw) {
  const sessionId = String(raw || "").trim();
  if (!sessionId) throw new Error("Missing sessionId");
  return sessionId;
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

function isDisplayPrincipal_(principal) {
  if (!principal) return false;
  if (principal.isAnonymous === true) return true;
  const email = String(principal.email || "").trim();
  return email === "";
}

function ensureDisplayPrincipal_(principal, message) {
  if (!isDisplayPrincipal_(principal)) {
    throw new Error(
      message || "Only anonymous display accounts can perform this action"
    );
  }
  return principal;
}

// === display用セッションの開始(begin) ======================
// display.html 側が立ち上がったときに最初に呼ばれるエンドポイント。
// 1. principal(uid)とeventIdを元にセッションIDを決める
// 2. render/events/{eventId}/sessions/{uid} にセッション情報(status, startedAt など)を書き込む
// 3. 承認（screens/approved/{uid}）は付けない（消しもしない）。
//    承認はオペレーターがディスプレイの日程を設定したとき（lockDisplaySchedule_）だけ付く。
// 4. render/displayPresence/{uid} にプレゼンス情報をセットし、
//    管理画面側から「どのスクリーンがオンラインか」を把握できるようにする。
// 5. 複数イベントの同時操作に対応するため、render/events/{eventId}/sessions/{uid} にセッションを保存する
function beginDisplaySession_(principal, rawEventId) {
  ensureDisplayPrincipal_(
    principal,
    "Only anonymous display accounts can begin sessions"
  );
  const token = getFirebaseAccessToken_();
  const now = Date.now();
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required for display session");
  }
  const principalUid = normalizeKey_(principal && principal.uid);
  if (!principalUid) {
    throw new Error("Missing display uid for session start");
  }
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションを分ける
  const eventSessionPath = getEventSessionPath_(eventId, principalUid);
  const current = fetchRtdb_(eventSessionPath, token);
  const updates = {};

  // 既存のセッションがある場合、期限切れチェックとクリーンアップ
  if (current && current.sessionId) {
    const normalizedCurrentUid = normalizeKey_(current.uid);
    const currentExpires = Number(current.expiresAt || 0);
    const currentExpired = currentExpires && currentExpires <= now;
    // 同じuidのセッションが期限切れの場合のみクリーンアップ
    if (normalizedCurrentUid === principalUid && currentExpired) {
      // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
      updates[`render/displayPresence/${principalUid}`] = null;
    }
    const previousActivePath = getActiveSchedulePathForSession_(current);
    if (previousActivePath) {
      updates[previousActivePath] = null;
    }
  }

  const sessionId = Utilities.getUuid();
  const expiresAt = now + DISPLAY_SESSION_TTL_MS;
  // assignmentは保持しない
  // 理由：
  // 1. ディスプレイは複数のイベントで同時に使われる可能性がある
  // 2. assignmentは「最後に固定したオペレーターのイベント」を表すが、これは他のオペレーターにとっては無関係な情報
  // 3. オペレーターがイベントを選んでいない状態で、ディスプレイのassignmentが表示されるのは設計上の問題
  // 4. オペレーターがイベントを選択した際に、必要に応じてlockDisplaySchedule_でassignmentを設定する
  let preservedAssignment = null;
  const session = {
    uid: principalUid,
    sessionId,
    status: "active",
    startedAt: now,
    lastSeenAt: now,
    expiresAt,
    grantedBy: "gas",
  };
  // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
  if (preservedAssignment) {
    session.assignment = preservedAssignment;
    session.eventId = preservedAssignment.eventId;
    session.scheduleId = preservedAssignment.scheduleId;
    // scheduleLabelは削除（scheduleIdから取得可能）
  } else if (current) {
    if (current.eventId) session.eventId = normalizeKey_(current.eventId);
    if (current.scheduleId)
      session.scheduleId = normalizeScheduleId_(current.scheduleId);
    // scheduleLabelは削除（scheduleIdから取得可能）
  }

  // 承認（screens/approved）はここでは付けない。匿名サインインだけで承認済みにならないようにする。
  // 既に付いている承認も消さない。ディスプレイは書き込みを拒否されるとセッションを開始し直すため、
  // ここで消すと「承認 → 開始し直しで消える → 拒否 → 開始し直し」を繰り返してしまう。
  // 承認はオペレーターが日程を設定したとき（lockDisplaySchedule_）に付き、
  // セッションの終了（endDisplaySession_）と期限切れ（heartbeat）で消える。
  // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
  // イベントごとのセッションに保存（複数display.htmlの同時表示に対応、uidごとに分ける）
  updates[eventSessionPath] = session;
  updates[`render/displayPresence/${principalUid}`] = null;
  const activeSchedulePath = getActiveSchedulePathForSession_(session);
  const activeRecord = buildActiveScheduleRecord_(
    session.assignment,
    session,
    principalUid
  );
  if (activeSchedulePath && activeRecord) {
    updates[activeSchedulePath] = activeRecord;
  }
  patchRtdb_(updates, token);
  return { session };
}

// === displayセッションのハートビート(heartbeat) ===========
// 一定間隔で呼ばれ、現在のセッションがまだ生きていることを通知する。
// screens/sessions/{uid} の lastSeenAt / expiresAt を更新し、
// render/displayPresence/{uid} も更新することで、
// 管理画面側から「いまも接続中かどうか」を判別できるようにする。
function heartbeatDisplaySession_(principal, rawSessionId, rawEventId) {
  ensureDisplayPrincipal_(
    principal,
    "Only anonymous display accounts can send heartbeats"
  );
  const sessionId = requireSessionId_(rawSessionId);
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required for display session heartbeat");
  }
  const token = getFirebaseAccessToken_();
  const now = Date.now();
  const principalUid = normalizeKey_(principal && principal.uid);
  if (!principalUid) {
    throw new Error("Missing display uid for heartbeat");
  }
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションを分ける
  const eventSessionPath = getEventSessionPath_(eventId, principalUid);
  const current = fetchRtdb_(eventSessionPath, token);
  const currentUid = normalizeKey_(current && current.uid);
  if (
    !current ||
    currentUid !== principalUid ||
    current.sessionId !== sessionId
  ) {
    const updates = {};
    if (current && Number(current.expiresAt || 0) <= now) {
      updates[eventSessionPath] = null;
      if (currentUid) {
        updates[`screens/approved/${currentUid}`] = null;
        // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
        updates[`render/displayPresence/${currentUid}`] = null;
      }
      const activePath = getActiveSchedulePathForSession_(current);
      if (activePath) {
        updates[activePath] = null;
      }
    }
    updates[`render/displayPresence/${principalUid}`] = null;
    patchRtdb_(updates, token);
    return { active: false };
  }

  if (Number(current.expiresAt || 0) <= now) {
    const updates = {};
    updates[eventSessionPath] = null;
    updates[`screens/approved/${currentUid}`] = null;
    // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
    const activePath = getActiveSchedulePathForSession_(current);
    if (activePath) {
      updates[activePath] = null;
    }
    updates[`render/displayPresence/${currentUid}`] = null;
    patchRtdb_(updates, token);
    return { active: false };
  }

  const session = Object.assign({}, current, {
    status: "active",
    lastSeenAt: now,
    expiresAt: now + DISPLAY_SESSION_TTL_MS,
    uid: principalUid,
  });
  const updates = {};
  // 承認はここでは付けない（lockDisplaySchedule_ だけが付ける）
  // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
  // イベントごとのセッションに保存（複数display.htmlの同時表示に対応、uidごとに分ける）
  updates[eventSessionPath] = session;
  updates[`render/displayPresence/${principalUid}`] = null;
  patchRtdb_(updates, token);
  return { active: true, session };
}

// === displayセッションの終了処理(end) ======================
// display.html を閉じる／切断する際に呼ばれる想定のエンドポイント。
// 1. render/events/{eventId}/sessions/{uid} を削除
// 2. screens/approved/{uid}, render/displayPresence/{uid} を削除
// 3. そのセッションに紐づいていた「アクティブなスケジュール」情報もクリア
// といった後片付けを一括で行う。
function endDisplaySession_(principal, rawSessionId, reason, rawEventId) {
  ensureDisplayPrincipal_(
    principal,
    "Only anonymous display accounts can end sessions"
  );
  const sessionId = requireSessionId_(rawSessionId);
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required for display session end");
  }
  const token = getFirebaseAccessToken_();
  const now = Date.now();
  const principalUid = normalizeKey_(principal && principal.uid);
  if (!principalUid) {
    throw new Error("Missing display uid for session end");
  }
  // 複数のdisplay.htmlが同じeventIdで同時に表示できるように、uidごとにセッションを分ける
  const eventSessionPath = getEventSessionPath_(eventId, principalUid);
  const current = fetchRtdb_(eventSessionPath, token);
  const currentUid = normalizeKey_(current && current.uid);
  if (
    !current ||
    currentUid !== principalUid ||
    current.sessionId !== sessionId
  ) {
    return { ended: false };
  }

  const session = Object.assign({}, current, {
    status: "ended",
    endedAt: now,
    expiresAt: now,
    lastSeenAt: now,
    endedReason: reason || null,
    uid: principalUid,
  });
  const updates = {};
  updates[`screens/approved/${principalUid}`] = null;
  // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
  // イベントごとのセッションを終了（複数display.htmlの同時表示に対応、uidごとに分ける）
  updates[eventSessionPath] = null;
  updates[`render/displayPresence/${principalUid}`] = null;
  const activePath = getActiveSchedulePathForSession_(current);
  if (activePath) {
    updates[activePath] = null;
  }
  patchRtdb_(updates, token);
  return { ended: true };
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

function saveScheduleRotation_(principal, rawEventId, rawRotationEntries, rawOptions) {
  return withDisplayLock_(() =>
    saveScheduleRotationLocked_(principal, rawEventId, rawRotationEntries, rawOptions)
  );
}

function clearScheduleRotation_(principal, rawEventId) {
  return withDisplayLock_(() => clearScheduleRotationLocked_(principal, rawEventId));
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
  const scheduleLabel = String(rawScheduleLabel || "").trim();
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
  // 有効なセッションを抽出（status: "active" かつ期限切れでないもの）
  const activeSessions = [];
  Object.entries(sessions).forEach(([uid, session]) => {
    if (!session || typeof session !== "object") return;
    const sessionStatus = String(session.status || "").trim();
    const expiresAt = Number(session.expiresAt || 0);
    if (sessionStatus === "active" && expiresAt > now) {
      activeSessions.push({ uid: normalizeKey_(uid), session });
    }
  });
  if (activeSessions.length === 0) {
    throw new Error("ディスプレイのセッションが有効ではありません。");
  }
  // 割り当ては全ての有効なセッションに同じものを設定する。
  // activeSchedule に書くセッション情報には、最初の有効なセッションを使う。
  const firstSession = activeSessions[0].session;
  const sessionUid = normalizeKey_(firstSession.uid);
  if (!sessionUid) {
    throw new Error("ディスプレイのセッション情報が不完全です。");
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
    activeSessions.forEach(({ uid, session }) => {
      approvals[`screens/approved/${uid}`] = true;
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
  const fallbackLabel =
    normalizedScheduleId === DEFAULT_SCHEDULE_KEY
      ? "未選択"
      : normalizedScheduleId || eventId;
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
    updates[`screens/approved/${uid}`] = true;
    // レガシーパスscreens/sessionsへの書き込みは削除（新規パスのみ使用）
    // 各uidごとのセッションパスに保存
    const sessionPath = getEventSessionPath_(eventId, uid);
    updates[sessionPath] = nextSessionForUid;
  });
  const activeSchedulePath = getEventActiveSchedulePath_(eventId);
  const activeRecord = buildActiveScheduleRecord_(
    assignment,
    nextSession,
    operatorUid
  );
  if (activeSchedulePath && activeRecord) {
    updates[activeSchedulePath] = activeRecord;
  }
  const rotationPath = getEventRotationPath_(eventId);
  if (rotationPath) {
    updates[rotationPath] = null;
  }
  patchRtdb_(updates, token);
  return { assignment };
}

// === ローテーション設定(entries)を正規化する ================
// saveScheduleRotation_ に渡される entries 配列をチェックし、
// 1. scheduleId を正規化して無効なエントリを除外
// 2. 同じscheduleIdが重複している場合は最初の1件だけ残す
// 3. 表示時間(dwellMs)やdurationMsなどが未指定の場合はデフォルト値を補う
// といった正規化を行い、「サーバー側で扱いやすい形」に整えて返す。
function normalizeRotationEntries_(eventId, rawEntries) {
  const list = Array.isArray(rawEntries) ? rawEntries : [];
  const seenKeys = new Set();
  const normalized = [];
  list.forEach((entry) => {
    if (!entry || typeof entry !== "object") {
      return;
    }
    const scheduleId = normalizeScheduleId_(entry.scheduleId);
    const scheduleKey = buildScheduleKey_(eventId, scheduleId);
    if (!scheduleKey) {
      return;
    }
    if (seenKeys.has(scheduleKey)) {
      return;
    }
    seenKeys.add(scheduleKey);
    const label = String(entry.scheduleLabel || entry.label || "").trim();
    const dwellMs =
      toPositiveInteger_(entry.dwellMs) ||
      toPositiveInteger_(entry.durationMs) ||
      (toPositiveInteger_(entry.dwellSeconds)
        ? toPositiveInteger_(entry.dwellSeconds) * 1000
        : null) ||
      (toPositiveInteger_(entry.durationSeconds)
        ? toPositiveInteger_(entry.durationSeconds) * 1000
        : null);
    // 完全正規化: scheduleLabelは削除（scheduleIdから取得可能）
    const record = {
      eventId,
      scheduleId,
      scheduleKey,
      dwellMs: dwellMs || null,
      order: normalized.length,
    };
    if (record.dwellMs != null) {
      record.dwellSeconds = Math.round(record.dwellMs / 100) / 10;
    }
    normalized.push(record);
  });
  return normalized;
}

function buildRotationActiveScheduleRecord_(
  eventId,
  rotationRecord,
  timestamp
) {
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    return null;
  }
  const now =
    Number(timestamp || (rotationRecord && rotationRecord.updatedAt)) ||
    Date.now();
  const updatedByUid = normalizeKey_(
    rotationRecord && rotationRecord.updatedByUid
  );
  const updatedByEmail = String(
    (rotationRecord && rotationRecord.updatedByEmail) || ""
  ).trim();
  let updatedByName = String(
    (rotationRecord && rotationRecord.updatedByName) || ""
  ).trim();
  if (!updatedByName) {
    updatedByName = updatedByEmail || updatedByUid || "";
  }
  const dwellDefault =
    toPositiveInteger_(rotationRecord && rotationRecord.dwellMsDefault) || null;
  const entries = Array.isArray(rotationRecord && rotationRecord.entries)
    ? rotationRecord.entries
    : [];
  return {
    eventId: eventKey,
    mode: "rotation",
    type: "rotation",
    scheduleId: null,
    scheduleKey: null,
    // 完全正規化: scheduleLabelは削除（mode: "rotation"から判断可能）
    lockedAt: now,
    lockedByUid: updatedByUid,
    lockedByEmail: updatedByEmail,
    lockedByName: updatedByName,
    sessionUid: null,
    sessionId: null,
    expiresAt: null,
    rotation: {
      entries,
      dwellMsDefault: dwellDefault,
    },
    updatedAt: now,
  };
}

// === スケジュールのローテーション設定を保存する ===================
// オペレーターが設定した「◯◯→△△→□□ と自動で切り替える」ルールを、
// screens/rotations/{eventId} に保存し、
// さらに現在の時刻を元に「今どのスケジュールを表示すべきか」を
// buildRotationActiveScheduleRecord_ で計算して render/activeSchedules に反映する。
function saveScheduleRotationLocked_(
  principal,
  rawEventId,
  rawRotationEntries,
  rawOptions
) {
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required.");
  }
  assertOperatorForEvent_(principal, eventId);

  let entriesSource = rawRotationEntries;
  if (
    entriesSource &&
    typeof entriesSource === "object" &&
    !Array.isArray(entriesSource)
  ) {
    entriesSource = entriesSource.entries;
  }
  if (
    !Array.isArray(entriesSource) &&
    rawOptions &&
    Array.isArray(rawOptions.entries)
  ) {
    entriesSource = rawOptions.entries;
  }

  const entries = normalizeRotationEntries_(eventId, entriesSource);
  if (!entries.length) {
    throw new Error("ローテーションに設定する日程を1件以上指定してください。");
  }

  const operatorUid = normalizeKey_(principal && principal.uid);
  const operatorEmail = String((principal && principal.email) || "").trim();
  const operatorName = String(
    (rawOptions && rawOptions.operatorName) || ""
  ).trim();
  const defaultDwell =
    toPositiveInteger_(
      rawOptions && (rawOptions.defaultDwellMs || rawOptions.defaultDurationMs)
    ) || null;
  const now = Date.now();
  const rotationRecord = {
    eventId,
    entries,
    dwellMsDefault: defaultDwell,
    updatedAt: now,
    updatedByUid: operatorUid,
    updatedByEmail: operatorEmail,
    updatedByName: operatorName || operatorEmail || operatorUid || "",
  };

  const token = getFirebaseAccessToken_();
  const updates = {};
  const rotationPath = getEventRotationPath_(eventId);
  if (rotationPath) {
    updates[rotationPath] = rotationRecord;
  }
  const activePath = getEventActiveSchedulePath_(eventId);
  const activeRecord = buildRotationActiveScheduleRecord_(
    eventId,
    rotationRecord,
    now
  );
  if (activePath && activeRecord) {
    updates[activePath] = activeRecord;
  }
  patchRtdb_(updates, token);
  return { rotation: rotationRecord, active: activeRecord };
}

// === スケジュールローテーション設定を解除する ======================
// 指定イベントの screens/rotations/{eventId} を削除し、
// activeSchedules 側にもローテーション由来のレコードがあればクリアする。
// 手動操作に戻したいときに使う。
function clearScheduleRotationLocked_(principal, rawEventId) {
  const eventId = normalizeEventId_(rawEventId);
  if (!eventId) {
    throw new Error("eventId is required.");
  }
  assertOperatorForEvent_(principal, eventId);
  const token = getFirebaseAccessToken_();
  const updates = {};
  const rotationPath = getEventRotationPath_(eventId);
  if (rotationPath) {
    updates[rotationPath] = null;
  }
  const activePath = getEventActiveSchedulePath_(eventId);
  if (activePath) {
    let currentActive = null;
    try {
      currentActive = fetchRtdb_(activePath, token);
    } catch (error) {
      currentActive = null;
    }
    const mode = String(
      (currentActive && (currentActive.mode || currentActive.type)) || ""
    ).toLowerCase();
    if (!currentActive || mode === "rotation") {
      updates[activePath] = null;
    }
  }
  if (!Object.keys(updates).length) {
    return { cleared: false };
  }
  patchRtdb_(updates, token);
  return { cleared: true };
}

let eventOperatorAclCache_ = null;

function parseEventOperatorAclRaw_(raw) {
  if (!raw) {
    return {};
  }
  if (typeof raw !== "string") {
    return {};
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }
  if (trimmed[0] === "{") {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch (error) {
      // fall through to line parsing
    }
  }
  const map = {};
  const segments = trimmed.split(/[\n;]+/);
  segments.forEach((segment) => {
    const value = String(segment || "").trim();
    if (!value) {
      return;
    }
    let separatorIndex = value.indexOf(":");
    const equalsIndex = value.indexOf("=");
    if (
      separatorIndex === -1 ||
      (equalsIndex !== -1 && equalsIndex < separatorIndex)
    ) {
      separatorIndex = equalsIndex;
    }
    if (separatorIndex === -1) {
      return;
    }
    const key = value.slice(0, separatorIndex).trim();
    const rest = value.slice(separatorIndex + 1).trim();
    if (!key || !rest) {
      return;
    }
    map[key] = rest
      .split(",")
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  });
  return map;
}

function getEventOperatorAcl_() {
  if (eventOperatorAclCache_) {
    return eventOperatorAclCache_;
  }
  const properties = PropertiesService.getScriptProperties();
  const raw = properties.getProperty("EVENT_OPERATOR_ACL") || "";
  const parsed = parseEventOperatorAclRaw_(raw);
  const normalized = {};
  Object.keys(parsed || {}).forEach((key) => {
    const trimmedKey = String(key || "").trim();
    if (!trimmedKey) {
      return;
    }
    const entries = Array.isArray(parsed[key]) ? parsed[key] : [];
    const normalizedEntries = entries
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    if (!normalizedEntries.length) {
      normalized[
        trimmedKey === "*"
          ? "_default"
          : normalizeEventId_(trimmedKey) || trimmedKey
      ] = [];
      return;
    }
    if (trimmedKey === "*" || trimmedKey === "_default") {
      normalized["_default"] = normalizedEntries;
    } else {
      const eventKey = normalizeEventId_(trimmedKey);
      if (eventKey) {
        normalized[eventKey] = normalizedEntries;
      }
    }
  });
  eventOperatorAclCache_ = normalized;
  return normalized;
}

function isOperatorAllowedForEvent_(principal, eventId) {
  const acl = getEventOperatorAcl_();
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    return false;
  }
  const email = normalizeEmail_(principal && principal.email);
  if (!email) {
    return false;
  }
  let list = [];
  let explicit = false;
  if (acl && Object.prototype.hasOwnProperty.call(acl, eventKey)) {
    list = acl[eventKey];
    explicit = true;
  } else if (acl && Object.prototype.hasOwnProperty.call(acl, "_default")) {
    list = acl["_default"];
  }
  if (!Array.isArray(list) || !list.length) {
    return !explicit;
  }
  return list.some((entry) => {
    const raw = String(entry || "").trim();
    if (!raw) {
      return false;
    }
    if (raw === "*" || raw.toLowerCase() === "all") {
      return true;
    }
    if (raw[0] === "@") {
      return email.endsWith(raw.toLowerCase());
    }
    return normalizeEmail_(raw) === email;
  });
}

// === principalがイベントのオペレーターかどうかを検証する ==========
// principal(uid/email) と eventId を元に、
// イベントごとのオペレーターACLを参照し、
// 「このユーザーが指定イベントの操作をしてよいか」をチェックする。
// 許可されていない場合はErrorを投げて処理を止める。
// sendParticipantMail_ や lockDisplaySchedule_ など、
// イベント単位で権限が必要な処理の入り口で呼び出す。
function assertOperatorForEvent_(principal, eventId) {
  assertOperator_(principal);
  const eventKey = normalizeEventId_(eventId);
  if (!eventKey) {
    throw new Error("eventId is required.");
  }
  if (!isOperatorAllowedForEvent_(principal, eventKey)) {
    throw new Error("このイベントに対する操作権限がありません。");
  }
}
function normalizeDictionaryEnabled_(value) {
  if (value === true || value === false) {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["", "0", "false", "off", "no"].includes(normalized)) {
      return false;
    }
    if (["1", "true", "on", "yes"].includes(normalized)) {
      return true;
    }
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  return Boolean(value);
}

function normalizeDictionaryTermKey_(value) {
  return normalizeNameForLookup_(value).toLowerCase();
}

function loadDictionaryBranch_() {
  const token = getFirebaseAccessToken_();
  const branch = fetchRtdb_("dictionary", token) || {};
  return { token, branch };
}

function resolveDictionaryEntry_(branch, uid) {
  if (!branch || typeof branch !== "object") {
    return null;
  }
  const key = String(uid || "").trim();
  if (!key) {
    return null;
  }
  const entry = branch[key];
  if (!entry) {
    return null;
  }
  return {
    uid: key,
    term: String(entry.term || "").trim(),
    ruby: String(entry.ruby || "").trim(),
    enabled: normalizeDictionaryEnabled_(entry.enabled),
    createdAt: parseDateToMillis_(entry.createdAt, 0),
    updatedAt: parseDateToMillis_(entry.updatedAt, 0),
  };
}

function findDictionaryUidByTerm_(branch, termKey) {
  if (!branch || typeof branch !== "object") {
    return "";
  }
  const normalizedKey = String(termKey || "").trim();
  if (!normalizedKey) {
    return "";
  }
  const entries = Object.entries(branch);
  for (let i = 0; i < entries.length; i++) {
    const [uid, entry] = entries[i];
    const candidateKey = normalizeDictionaryTermKey_(entry && entry.term);
    if (candidateKey === normalizedKey) {
      return uid;
    }
  }
  return "";
}

// === 辞書(よみがな)エントリを追加する ===============================
// 指定イベントに対して、新しい「表記→よみがな」辞書エントリを追加する。
// term, reading, enabled などを受け取り、normalizeDictionaryTermKey_ で
// キーを正規化した上で RTDB(dictionary/...) に保存する。
function addDictionaryTerm(term, ruby, providedUid) {
  const normalizedTerm = String(term || "").trim();
  const normalizedRuby = String(ruby || "").trim();
  if (!normalizedTerm || !normalizedRuby) {
    throw new Error("Term and ruby are required.");
  }
  const { token, branch } = loadDictionaryBranch_();
  const termKey = normalizeDictionaryTermKey_(normalizedTerm);
  const now = Date.now();
  const existingUid = findDictionaryUidByTerm_(branch, termKey);
  const updates = {};
  if (existingUid) {
    const existing = resolveDictionaryEntry_(branch, existingUid) || {};
    updates[`dictionary/${existingUid}`] = {
      uid: existingUid,
      term: normalizedTerm,
      ruby: normalizedRuby,
      enabled: true,
      termKey,
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };
    patchRtdb_(updates, token);
    return {
      success: true,
      message: `Term "${normalizedTerm}" updated.`,
      uid: existingUid,
    };
  }
  const uid = String(providedUid || "").trim() || Utilities.getUuid();
  updates[`dictionary/${uid}`] = {
    uid,
    term: normalizedTerm,
    ruby: normalizedRuby,
    enabled: true,
    termKey,
    createdAt: now,
    updatedAt: now,
  };
  patchRtdb_(updates, token);
  return { success: true, message: `Term "${normalizedTerm}" added.`, uid };
}

// === 既存の辞書エントリを更新する ================================
// 辞書エントリのよみや有効/無効フラグを更新する。
// term自体を変えたい場合はキーの再計算が必要になるため、
// その扱いも考慮した上で RTDB をpatchする。
function updateDictionaryTerm(uid, term, ruby) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("uid is required.");
  }
  const normalizedTerm = String(term || "").trim();
  const normalizedRuby = String(ruby || "").trim();
  if (!normalizedTerm || !normalizedRuby) {
    throw new Error("Term and ruby are required.");
  }
  const { token, branch } = loadDictionaryBranch_();
  const current = resolveDictionaryEntry_(branch, normalizedUid);
  if (!current) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }
  const termKey = normalizeDictionaryTermKey_(normalizedTerm);
  const now = Date.now();
  const updates = {};
  updates[`dictionary/${normalizedUid}`] = {
    uid: normalizedUid,
    term: normalizedTerm,
    ruby: normalizedRuby,
    enabled: true,
    termKey,
    createdAt: current.createdAt || now,
    updatedAt: now,
  };
  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} updated.` };
}

// === 辞書エントリを削除する =====================================
// 指定uidの辞書エントリを RTDB から削除する。
// 一括削除(batchDeleteDictionaryTerms)では、複数uidをまとめてnullにする。
function deleteDictionaryTerm(uid, term) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("uid is required.");
  }
  const { token, branch } = loadDictionaryBranch_();
  const current = resolveDictionaryEntry_(branch, normalizedUid);
  if (!current) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }
  const updates = {};
  updates[`dictionary/${normalizedUid}`] = null;
  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} deleted.` };
}

function toggleDictionaryTerm(uid, enabled, term) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("uid is required.");
  }
  const normalizedEnabled = normalizeDictionaryEnabled_(enabled);
  const { token, branch } = loadDictionaryBranch_();
  const current = resolveDictionaryEntry_(branch, normalizedUid);
  if (!current) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }
  const now = Date.now();
  const termKey = normalizeDictionaryTermKey_(current.term || term || "");
  const updates = {};
  updates[`dictionary/${normalizedUid}`] = {
    uid: normalizedUid,
    term: current.term || String(term || "").trim(),
    ruby: current.ruby,
    enabled: normalizedEnabled,
    termKey,
    createdAt: current.createdAt || now,
    updatedAt: now,
  };
  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} toggled.` };
}

function batchDeleteDictionaryTerms(uids) {
  if (!Array.isArray(uids) || !uids.length) {
    return { success: true, message: "No entries specified." };
  }
  const normalized = uids
    .map((uid) => String(uid || "").trim())
    .filter(Boolean);
  if (!normalized.length) {
    return { success: true, message: "No entries specified." };
  }
  const { token, branch } = loadDictionaryBranch_();
  const updates = {};
  let deleted = 0;
  normalized.forEach((uid) => {
    if (resolveDictionaryEntry_(branch, uid)) {
      updates[`dictionary/${uid}`] = null;
      deleted++;
    }
  });
  if (deleted) {
    patchRtdb_(updates, token);
  }
  return { success: true, message: `${deleted} entries deleted.` };
}

function batchToggleDictionaryTerms(uids, enabled) {
  if (!Array.isArray(uids) || !uids.length) {
    return { success: true, message: "No entries specified." };
  }
  const normalized = uids
    .map((uid) => String(uid || "").trim())
    .filter(Boolean);
  if (!normalized.length) {
    return { success: true, message: "No entries specified." };
  }
  const { token, branch } = loadDictionaryBranch_();
  const normalizedEnabled = normalizeDictionaryEnabled_(enabled);
  const now = Date.now();
  const updates = {};
  let updated = 0;
  normalized.forEach((uid) => {
    const current = resolveDictionaryEntry_(branch, uid);
    if (!current) {
      return;
    }
    updates[`dictionary/${uid}`] = {
      uid,
      term: current.term,
      ruby: current.ruby,
      enabled: normalizedEnabled,
      termKey: normalizeDictionaryTermKey_(current.term),
      createdAt: current.createdAt || now,
      updatedAt: now,
    };
    updated++;
  });
  if (updated) {
    patchRtdb_(updates, token);
  }
  return { success: true, message: `${updated} entries updated.` };
}

// === 日次バッチでフォームや状態をリセットする =====================
// Apps Scriptの時間主導トリガーから1日1回呼び出す想定の処理。
// ユーザーフォームの状態や期限付きのフラグなどをチェックし、
// 期限切れのものをOFFにする・リセットするなどのメンテナンスを行う。
function dailyCheckAndResetUserForm() {
  const today = new Date();
  const month = today.getMonth() + 1;
  const day = today.getDate();

  if (month === 5 && day === 1) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const formUrl = ss.getFormUrl();

    if (formUrl) {
      const form = FormApp.openByUrl(formUrl);
      form.deleteAllResponses();
      Logger.log("User registration form has been reset.");
    } else {
      const userSheet = ss.getSheetByName("users");
      if (userSheet && userSheet.getLastRow() > 1) {
        userSheet
          .getRange(2, 1, userSheet.getLastRow() - 1, userSheet.getLastColumn())
          .clearContent();
        Logger.log("User sheet has been cleared.");
      }
    }
  }
}

// === Firebase RTDB用のアクセストークンを取得する ==================
// サービスアカウント情報(スクリプトプロパティなど)からJWTを組み立て、
// Googleのトークンエンドポイントに対してOAuthトークンを発行してもらう。
// fetchRtdb_ / patchRtdb_ / postRtdb_ でAuthorization: Bearer に
// セットするための短命アクセストークンを返す。
function getFirebaseAccessToken_() {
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
  return responseData.access_token;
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

  const lock = LockService.getScriptLock();
  if (lock.tryLock(10000)) {
    try {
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
    } finally {
      lock.releaseLock();
    }
  }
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
// === 質問受付キュー(questionIntake)を本番リストに反映する ==========
// submitQuestion_ によって RTDB上の questionIntake/submissions/... に
// 積まれている質問キューを走査し、
// 1. 有効なトークン・期限内のエントリだけを対象にする
// 2. 本番の質問リスト(questions/...)に書き込み
// 3. 正常に移行できたキューは削除する
// といった処理をまとめて行う。
// options.tokenFilter に配列を渡すと、特定のtokenに紐づくキューだけを
// 処理対象に絞り込める。
function processQuestionSubmissionQueue_(providedAccessToken, options) {
  const accessToken = providedAccessToken || getFirebaseAccessToken_();
  const queueBranch =
    fetchRtdb_("questionIntake/submissions", accessToken) || {};
  const opts = options || {};
  let tokenFilter = null;
  if (opts && opts.tokenFilter != null) {
    const list = Array.isArray(opts.tokenFilter)
      ? opts.tokenFilter
      : [opts.tokenFilter];
    tokenFilter = new Set(
      list.map((value) => String(value || "").trim()).filter(Boolean)
    );
  }

  const ensureString = (value) => String(value || "").trim();

  const queueTokens = Object.keys(queueBranch || {})
    .map((token) => ensureString(token))
    .filter((token) => {
      if (!token) return false;
      if (tokenFilter && !tokenFilter.has(token)) {
        return false;
      }
      return true;
    });

  if (!queueTokens.length) {
    return { processed: 0, discarded: 0 };
  }

  const tokenRecords = fetchRtdb_("questionIntake/tokens", accessToken) || {};
  const updates = {};
  let processed = 0;
  let discarded = 0;

  queueTokens.forEach((token) => {
    const submissions =
      queueBranch[token] && typeof queueBranch[token] === "object"
        ? queueBranch[token]
        : {};
    const tokenRecord = tokenRecords[token] || {};
    const revoked = tokenRecord && tokenRecord.revoked === true;
    const expiresAt = Number((tokenRecord && tokenRecord.expiresAt) || 0);
    const eventId = ensureString(tokenRecord && tokenRecord.eventId);
    const scheduleId = ensureString(tokenRecord && tokenRecord.scheduleId);
    const participantId = ensureString(
      tokenRecord && tokenRecord.participantId
    );

    Object.keys(submissions).forEach((entryId) => {
      const submissionPath = `questionIntake/submissions/${token}/${entryId}`;
      const entry =
        submissions[entryId] && typeof submissions[entryId] === "object"
          ? submissions[entryId]
          : null;

      updates[submissionPath] = null;

      if (!entry) {
        discarded += 1;
        return;
      }

      // entryからは削除されているため、tokenRecordからeventId、scheduleId、participantIdを取得
      const entryEventId = ensureString(tokenRecord.eventId);
      const entryScheduleId = ensureString(tokenRecord.scheduleId);

      if (
        !tokenRecord ||
        !entryEventId ||
        !entryScheduleId ||
        revoked ||
        (expiresAt && Date.now() > expiresAt)
      ) {
        discarded += 1;
        return;
      }

      try {
        const radioName = ensureString(entry.radioName);
        const questionText = ensureString(entry.question);
        if (!radioName) throw new Error("ラジオネームが空です。");
        if (!questionText) throw new Error("質問内容が空です。");

        const questionLength = Number(entry.questionLength);
        if (!Number.isFinite(questionLength) || questionLength <= 0) {
          throw new Error("質問文字数が不正です。");
        }

        const now = Date.now();
        const timestampCandidate = Number(
          entry.submittedAt || entry.clientTimestamp || now
        );
        const ts =
          Number.isFinite(timestampCandidate) && timestampCandidate > 0
            ? timestampCandidate
            : now;
        const genreValue = ensureString(entry.genre) || "その他";
        const providedUid = ensureString(entry.uid) || ensureString(entryId);
        const uid = providedUid || Utilities.getUuid();

        // tokenから取得できる情報（eventId, scheduleId, participantId, eventName, scheduleLabel等）は重複のため含めない
        const record = {
          uid,
          name: radioName,
          question: questionText,
          genre: genreValue,
          token,
          ts,
          updatedAt: ts,
          type: "normal",
        };

        if (Number.isFinite(questionLength) && questionLength > 0) {
          record.questionLength = Math.round(questionLength);
        }

        updates[`questions/normal/${uid}`] = record;
        // イベントごとのquestionStatusパスを使用
        if (!entryEventId || !entryEventId.trim()) {
          throw new Error(`Question UID ${uid} has no eventId.`);
        }
        // 質問の状態は作らない（状態が無い質問は、オペレーター画面で未回答として扱われる）
        processed += 1;
      } catch (error) {
        console.warn("Failed to process queued submission", error);
        discarded += 1;
      }
    });
  });

  if (Object.keys(updates).length) {
    patchRtdb_(updates, accessToken);
  }

  return { processed, discarded };
}

function resolveQuestionRecordForUid_(uid, token) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    return { branch: "", record: null };
  }
  const accessToken = token || getFirebaseAccessToken_();
  const branches = ["normal", "pickup"];
  for (let i = 0; i < branches.length; i++) {
    const branch = branches[i];
    const path = `questions/${branch}/${normalizedUid}`;
    try {
      const record = fetchRtdb_(path, accessToken);
      if (record && typeof record === "object") {
        return { branch, record, token: accessToken };
      }
    } catch (error) {
      // Ignore missing branch errors and continue searching other branches.
    }
  }
  return { branch: "", record: null, token: accessToken };
}

// 通常質問の状態のパス。オペレーター画面（scripts/shared/channel-paths.js の getQuestionStatusPath）と同じく、
// questionStatus/{eventId}/{scheduleId}/{uid} に置く。イベントと日程は質問の token から求め、
// token が無いときは引数の値を使う。イベントが分からなければ "" を返す。
function resolveNormalQuestionStatusPath_(record, uid, token, fallbackEventId, fallbackScheduleId) {
  const questionToken = String((record && record.token) || "").trim();
  const tokenRecord = questionToken
    ? fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {}
    : {};
  const eventId = normalizeEventId_(tokenRecord.eventId || fallbackEventId);
  if (!eventId) {
    return "";
  }
  const scheduleId = normalizeScheduleId_(tokenRecord.scheduleId || fallbackScheduleId);
  return `questionStatus/${eventId}/${scheduleId}/${uid}`;
}

function updateAnswerStatus(uid, status, eventId, scheduleId) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("UID is required.");
  }

  const token = getFirebaseAccessToken_();
  const { branch, record } = resolveQuestionRecordForUid_(normalizedUid, token);
  if (!record || !branch) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }

  // イベントIDを確認（Pick Up Questionも通常質問も同じ構造でイベントごとに分離）
  // record.eventIdは削除されているため、引数のeventIdを使用
  const resolvedEventId = String(eventId || "").trim();
  if (!resolvedEventId) {
    throw new Error(`UID: ${normalizedUid} has no eventId.`);
  }

  // pickupquestionの場合はscheduleIdを含むパスを使用
  const isPickup = branch === "pickup";
  let statusPath;
  if (isPickup) {
    const normalizedScheduleId = String(scheduleId || "").trim();
    if (!normalizedScheduleId) {
      // scheduleIdが取得できない場合は、tokenから取得を試みる
      // ただし、PUQにはtokenがない場合があるため、エラーを投げる前に確認
      const questionToken = String(record.token || "").trim();
      if (questionToken) {
        const tokenRecord =
          fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
        const tokenScheduleId = String(tokenRecord.scheduleId || "").trim();
        if (tokenScheduleId) {
          statusPath = `questionStatus/${resolvedEventId}/${tokenScheduleId}/${normalizedUid}`;
        } else {
          throw new Error(
            `UID: ${normalizedUid} has no scheduleId for pickup question. scheduleId parameter is required.`
          );
        }
      } else {
        // PUQにはtokenがない場合があるため、scheduleIdパラメータが必須
        throw new Error(
          `UID: ${normalizedUid} has no scheduleId for pickup question. scheduleId parameter is required when token is not available.`
        );
      }
    } else {
      statusPath = `questionStatus/${resolvedEventId}/${normalizedScheduleId}/${normalizedUid}`;
    }
  } else {
    statusPath = resolveNormalQuestionStatusPath_(
      record,
      normalizedUid,
      token,
      resolvedEventId,
      scheduleId
    );
  }

  const currentStatus = fetchRtdb_(statusPath, token);

  if (!currentStatus || typeof currentStatus !== "object") {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }

  const isAnswered =
    status === true || status === "true" || status === 1 || status === "1";
  const now = Date.now();
  const updates = {};
  updates[`${statusPath}/answered`] = isAnswered;
  updates[`${statusPath}/updatedAt`] = now;

  if (branch) {
    updates[`questions/${branch}/${normalizedUid}/answered`] = isAnswered;
    updates[`questions/${branch}/${normalizedUid}/updatedAt`] = now;
  }

  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} updated.` };
}

// === 複数の質問のステータスを一括更新する ========================
// 質問一覧の中から、指定されたuidsに対応するレコードを探し、
// それぞれの status フィールドを requestedStatus に更新する。
// まとめてPATCHすることでRTDBへの書き込み回数を削減する。
// 司会用に「この質問群を一括で採用済みにする」といった操作で使う。
function batchUpdateStatus(uids, status, eventId, scheduleId, principal) {
  if (!Array.isArray(uids)) {
    throw new Error("UIDs array is required.");
  }
  const normalized = Array.from(
    new Set(uids.map((value) => String(value || "").trim()).filter(Boolean))
  );
  if (!normalized.length) {
    return { success: true, message: "0 items updated." };
  }

  const token = getFirebaseAccessToken_();
  const isAnswered =
    status === true || status === "true" || status === 1 || status === "1";
  const now = Date.now();
  const updates = {};
  let updatedCount = 0;

  normalized.forEach((uid) => {
    const { branch, record } = resolveQuestionRecordForUid_(uid, token);
    if (!record || !branch) {
      return;
    }

    const isPickup = branch === "pickup";
    let statusPath;

    if (isPickup) {
      // pickupquestionの場合はscheduleIdが必要
      // 引数でscheduleIdが渡されている場合はそれを使用、そうでない場合はtokenから取得を試みる
      // ただし、PUQにはtokenがない場合があるため、引数のscheduleIdが必須
      const questionToken = String(record.token || "").trim();
      let resolvedScheduleId = String(scheduleId || "").trim();

      // 引数でeventIdが渡されている場合はそれを使用
      let resolvedEventId = String(eventId || "").trim();

      // 引数でeventIdが渡されていない場合、tokenから取得を試みる
      if (!resolvedEventId && questionToken) {
        const tokenRecord =
          fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
        resolvedEventId = String(tokenRecord.eventId || "").trim();
      }

      // 引数でscheduleIdが渡されていない場合、tokenから取得を試みる
      if (!resolvedScheduleId && questionToken) {
        const tokenRecord =
          fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
        resolvedScheduleId = String(tokenRecord.scheduleId || "").trim();
      }

      // PUQの場合、eventIdとscheduleIdが必須
      if (!resolvedEventId) {
        // eventIdが取得できない場合はスキップ（エラーを投げずにスキップ）
        return;
      }
      if (!resolvedScheduleId) {
        // scheduleIdが取得できない場合はスキップ（エラーを投げずにスキップ）
        return;
      }
      statusPath = `questionStatus/${resolvedEventId}/${resolvedScheduleId}/${uid}`;
    } else {
      // 通常質問は日程の中に置く（イベントと日程は token から求める）
      statusPath = resolveNormalQuestionStatusPath_(
        record,
        uid,
        token,
        eventId,
        scheduleId
      );
      if (!statusPath) {
        return; // イベントが分からない場合はスキップ
      }
    }

    const currentStatus = fetchRtdb_(statusPath, token);

    if (!currentStatus || typeof currentStatus !== "object") {
      return;
    }

    updatedCount += 1;
    updates[`${statusPath}/answered`] = isAnswered;
    updates[`${statusPath}/updatedAt`] = now;
    if (branch) {
      updates[`questions/${branch}/${uid}/answered`] = isAnswered;
      updates[`questions/${branch}/${uid}/updatedAt`] = now;
    }
  });

  if (!updatedCount) {
    return { success: true, message: "0 items updated." };
  }

  patchRtdb_(updates, token);
  return { success: true, message: `${updatedCount} items updated.` };
}

function updateSelectingStatus(uid, scheduleId, principal) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("UID is required.");
  }
  const token = getFirebaseAccessToken_();

  // 指定されたUIDの質問レコードを取得して、イベントIDを確認
  const { branch, record } = resolveQuestionRecordForUid_(normalizedUid, token);
  if (!record || !branch) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }

  const isPickup = branch === "pickup";

  // イベントIDを確認（Pick Up Questionも通常質問も同じ構造でイベントごとに分離）
  // record.eventIdは削除されているため、tokenから取得
  const questionToken = String(record.token || "").trim();
  let eventId = "";
  if (questionToken) {
    const tokenRecord =
      fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
    eventId = String(tokenRecord.eventId || "").trim();
  }
  if (!eventId) {
    // pickupquestionにはtokenがない場合があるため、scheduleIdが引数で渡されている場合はそれを使用
    if (isPickup && scheduleId) {
      // eventIdを取得するために、questions/pickup/${normalizedUid}から取得を試みる
      // ただし、通常はtokenから取得できるはずなので、エラーを投げる
      throw new Error(`UID: ${normalizedUid} has no eventId.`);
    } else {
      throw new Error(`UID: ${normalizedUid} has no token.`);
    }
  }

  const now = Date.now();
  const updates = {};

  if (isPickup) {
    // pickupquestionの場合は、scheduleIdが必要
    let resolvedScheduleId = String(scheduleId || "").trim();
    if (!resolvedScheduleId && questionToken) {
      const tokenRecord =
        fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
      resolvedScheduleId = String(tokenRecord.scheduleId || "").trim();
    }
    if (!resolvedScheduleId) {
      // scheduleIdが引数で渡されていない場合は、questionStatus/${eventId}配下の全scheduleIdを走査
      const questionStatusBasePath = `questionStatus/${eventId}`;
      const statusBranch = fetchRtdb_(questionStatusBasePath, token) || {};
      let found = false;
      Object.entries(statusBranch).forEach(([key, value]) => {
        // keyがscheduleIdノードの場合（通常質問のUIDではない場合）を判定
        // scheduleIdノードの場合は、その配下にuidが含まれる構造になっている
        // 通常質問のUIDノードの場合は、直接statusが含まれる構造（answered, selectingなど）
        const isScheduleIdNode =
          value &&
          typeof value === "object" &&
          !(value.answered !== undefined || value.selecting !== undefined) &&
          Object.values(value).some(
            (v) =>
              v &&
              typeof v === "object" &&
              (v.answered !== undefined || v.selecting !== undefined)
          );

        if (isScheduleIdNode && value[normalizedUid]) {
          const scheduleStatus = value[normalizedUid];
          found = true;
          // このscheduleIdのselecting状態を更新
          const selecting = true; // このuidをselectingにする
          updates[
            `${questionStatusBasePath}/${key}/${normalizedUid}/selecting`
          ] = selecting;
          updates[
            `${questionStatusBasePath}/${key}/${normalizedUid}/updatedAt`
          ] = now;
          // 他のuidのselectingをfalseにする
          Object.keys(value).forEach((otherUid) => {
            if (otherUid !== normalizedUid) {
              updates[
                `${questionStatusBasePath}/${key}/${otherUid}/selecting`
              ] = false;
              updates[
                `${questionStatusBasePath}/${key}/${otherUid}/updatedAt`
              ] = now;
            }
          });
        }
      });
      if (!found) {
        throw new Error(`UID: ${normalizedUid} not found in any schedule.`);
      }
    } else {
      // scheduleIdが指定されている場合は、そのscheduleIdのみを更新
      const statusPath = `questionStatus/${eventId}/${resolvedScheduleId}`;
      const statusBranch = fetchRtdb_(statusPath, token) || {};

      if (
        !statusBranch ||
        typeof statusBranch !== "object" ||
        !statusBranch[normalizedUid]
      ) {
        throw new Error(`UID: ${normalizedUid} not found.`);
      }

      Object.keys(statusBranch).forEach((key) => {
        const normalizedKey = String(key || "").trim();
        if (!normalizedKey) {
          return;
        }
        const selecting = normalizedKey === normalizedUid;
        updates[`${statusPath}/${normalizedKey}/selecting`] = selecting;
        updates[`${statusPath}/${normalizedKey}/updatedAt`] = now;
        const { branch: itemBranch } = resolveQuestionRecordForUid_(
          normalizedKey,
          token
        );
        if (itemBranch) {
          updates[`questions/${itemBranch}/${normalizedKey}/selecting`] =
            selecting;
          updates[`questions/${itemBranch}/${normalizedKey}/updatedAt`] = now;
        }
      });
    }
  } else {
    // 通常質問の処理（既存のまま）
    const questionStatusBasePath = `questionStatus/${eventId}`;
    const statusBranch = fetchRtdb_(questionStatusBasePath, token) || {};

    if (
      !statusBranch ||
      typeof statusBranch !== "object" ||
      !statusBranch[normalizedUid]
    ) {
      throw new Error(`UID: ${normalizedUid} not found.`);
    }

    Object.keys(statusBranch).forEach((key) => {
      const normalizedKey = String(key || "").trim();
      if (!normalizedKey) {
        return;
      }
      // keyがscheduleIdノードの場合はスキップ（pickupquestion用）
      const value = statusBranch[key];
      const isScheduleIdNode =
        value &&
        typeof value === "object" &&
        !(value.answered !== undefined || value.selecting !== undefined) &&
        Object.values(value).some(
          (v) =>
            v &&
            typeof v === "object" &&
            (v.answered !== undefined || v.selecting !== undefined)
        );
      if (isScheduleIdNode) {
        return; // scheduleIdノードはスキップ
      }
      const selecting = normalizedKey === normalizedUid;
      updates[`${questionStatusBasePath}/${normalizedKey}/selecting`] =
        selecting;
      updates[`${questionStatusBasePath}/${normalizedKey}/updatedAt`] = now;
      const { branch: itemBranch } = resolveQuestionRecordForUid_(
        normalizedKey,
        token
      );
      if (itemBranch) {
        updates[`questions/${itemBranch}/${normalizedKey}/selecting`] =
          selecting;
        updates[`questions/${itemBranch}/${normalizedKey}/updatedAt`] = now;
      }
    });
  }

  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} is now selecting.` };
}

function clearSelectingStatus() {
  const token = getFirebaseAccessToken_();

  // すべての質問レコードを取得して、イベントごとに選択中ステータスをクリア
  // 注意: questionRecord.eventIdは削除されているため、tokenからeventIdを取得
  const normalQuestions = fetchRtdb_("questions/normal", token) || {};
  const pickupQuestions = fetchRtdb_("questions/pickup", token) || {};
  const allQuestions = { ...normalQuestions, ...pickupQuestions };

  const updates = {};
  let changed = false;
  const now = Date.now();
  const processedEventIds = new Set();

  Object.entries(allQuestions).forEach(([uid, questionRecord]) => {
    if (!uid || !questionRecord || typeof questionRecord !== "object") {
      return;
    }
    // questionRecord.eventIdは削除されているため、tokenから取得
    const questionToken = String(questionRecord.token || "").trim();
    if (!questionToken) {
      return; // tokenがない場合はスキップ
    }
    const tokenRecord =
      fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
    const eventId = String(tokenRecord.eventId || "").trim();
    if (!eventId) {
      return; // eventIdがない場合はスキップ
    }

    // 各イベントごとに一度だけquestionStatusを取得
    if (!processedEventIds.has(eventId)) {
      processedEventIds.add(eventId);
      const statusBranch = fetchRtdb_(`questionStatus/${eventId}`, token) || {};
      if (statusBranch && typeof statusBranch === "object") {
        Object.entries(statusBranch).forEach(([key, value]) => {
          // keyがscheduleIdノードかuidノードかを判定
          // scheduleIdノードの場合は、その配下にuidが含まれる構造になっている
          // 通常質問のUIDノードの場合は、直接statusが含まれる構造（answered, selectingなど）
          const isScheduleIdNode =
            value &&
            typeof value === "object" &&
            !(value.answered !== undefined || value.selecting !== undefined) &&
            Object.values(value).some(
              (v) =>
                v &&
                typeof v === "object" &&
                (v.answered !== undefined || v.selecting !== undefined)
            );

          if (isScheduleIdNode) {
            // scheduleIdノードの場合（pickupquestion用）
            // 配下のすべてのuidを走査
            Object.entries(value).forEach(([statusUid, statusRecord]) => {
              if (
                statusRecord &&
                typeof statusRecord === "object" &&
                statusRecord.selecting === true
              ) {
                changed = true;
                updates[
                  `questionStatus/${eventId}/${key}/${statusUid}/selecting`
                ] = false;
                updates[
                  `questionStatus/${eventId}/${key}/${statusUid}/updatedAt`
                ] = now;
                const { branch } = resolveQuestionRecordForUid_(
                  statusUid,
                  token
                );
                if (branch) {
                  updates[`questions/${branch}/${statusUid}/selecting`] = false;
                  updates[`questions/${branch}/${statusUid}/updatedAt`] = now;
                }
              }
            });
          } else {
            // 通常質問のUIDノードの場合
            if (
              value &&
              typeof value === "object" &&
              value.selecting === true
            ) {
              changed = true;
              updates[`questionStatus/${eventId}/${key}/selecting`] = false;
              updates[`questionStatus/${eventId}/${key}/updatedAt`] = now;
              const { branch } = resolveQuestionRecordForUid_(key, token);
              if (branch) {
                updates[`questions/${branch}/${key}/selecting`] = false;
                updates[`questions/${branch}/${key}/updatedAt`] = now;
              }
            }
          }
        });
      }
    }
  });

  if (changed) {
    patchRtdb_(updates, token);
  }

  return { success: true, changed };
}

function editQuestionText(uid, newText) {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid) {
    throw new Error("UID is required.");
  }
  if (typeof newText === "undefined") {
    throw new Error("New text is required.");
  }
  const trimmed = String(newText || "").trim();
  if (!trimmed) {
    throw new Error("質問内容を入力してください。");
  }

  const token = getFirebaseAccessToken_();
  const { branch, record } = resolveQuestionRecordForUid_(normalizedUid, token);
  if (!branch || !record) {
    throw new Error(`UID: ${normalizedUid} not found.`);
  }

  const isPickup = branch === "pickup";

  // イベントIDを確認（Pick Up Questionも通常質問も同じ構造でイベントごとに分離）
  // record.eventIdは削除されているため、tokenから取得
  const questionToken = String(record.token || "").trim();
  let eventId = "";
  if (questionToken) {
    const tokenRecord =
      fetchRtdb_(`questionIntake/tokens/${questionToken}`, token) || {};
    eventId = String(tokenRecord.eventId || "").trim();
  }
  if (!eventId) {
    // pickupquestionにはtokenがない場合があるため、エラーを投げる
    throw new Error(`UID: ${normalizedUid} has no eventId.`);
  }

  const now = Date.now();
  const updates = {};
  updates[`questions/${branch}/${normalizedUid}/question`] = trimmed;
  updates[`questions/${branch}/${normalizedUid}/updatedAt`] = now;

  if (isPickup) {
    // pickupquestionの場合は、全日程のquestionStatus/${eventId}/${scheduleId}/${normalizedUid}/updatedAtを更新
    // または、現在のscheduleIdのみを更新する（実装方針による）
    // ここでは、questionStatus/${eventId}配下の全scheduleIdノードを走査し、該当するuidのupdatedAtを更新
    const questionStatusBasePath = `questionStatus/${eventId}`;
    const statusBranch = fetchRtdb_(questionStatusBasePath, token) || {};
    Object.entries(statusBranch).forEach(([key, value]) => {
      // keyがscheduleIdノードの場合（通常質問のUIDではない場合）
      const isScheduleIdNode =
        value &&
        typeof value === "object" &&
        !(value.answered !== undefined || value.selecting !== undefined) &&
        Object.values(value).some(
          (v) =>
            v &&
            typeof v === "object" &&
            (v.answered !== undefined || v.selecting !== undefined)
        );
      if (isScheduleIdNode && value[normalizedUid]) {
        // このscheduleIdノードの配下のuidのupdatedAtを更新
        updates[`${questionStatusBasePath}/${key}/${normalizedUid}/updatedAt`] =
          now;
      }
    });
  } else {
    // 通常質問は日程の中に置く。状態がまだ無ければ作らない
    const statusPath = resolveNormalQuestionStatusPath_(
      record,
      normalizedUid,
      token,
      eventId,
      ""
    );
    if (statusPath && fetchRtdb_(statusPath, token)) {
      updates[`${statusPath}/updatedAt`] = now;
    }
  }

  patchRtdb_(updates, token);
  return { success: true, message: `UID: ${normalizedUid} question updated.` };
}

// === レガシーパスから新規パスへのデータ移行スクリプト =========
// レガシーパス（render/state, render/session, screens/sessions, questionStatus/$uid）
// から新規パス（render/events/$eventId/$scheduleId/..., render/events/$eventId/sessions/$uid, questionStatus/$eventId/$uid）
// へのデータ移行を実行します。
// @param {boolean} dryRun - trueの場合、実際には書き込まずに移行計画のみを返す
// @returns {Object} 移行結果のサマリー
function migrateLegacyPaths_(dryRun = true) {
  const token = getFirebaseAccessToken_();
  const summary = {
    dryRun: dryRun,
    timestamp: toIsoJst_(new Date()),
    migrated: {
      renderState: 0,
      sessions: 0,
      questionStatus: 0,
    },
    skipped: {
      renderState: 0,
      sessions: 0,
      questionStatus: 0,
    },
    errors: [],
  };

  try {
    // 1. レンダリング状態の移行（render/state → render/events/$eventId/$scheduleId/state）
    const renderStateData = fetchRtdb_("render/state", token);
    if (renderStateData && typeof renderStateData === "object") {
      // レガシーパスにはeventId/scheduleId情報がないため、既存のイベント/スケジュールから推測
      // または、デフォルトのeventId/scheduleIdを使用
      const events = fetchRtdb_("questionIntake/events", token) || {};
      const eventIds = Object.keys(events);

      if (eventIds.length > 0) {
        // 最初のイベントを使用（実際の運用では、より適切な推測ロジックが必要）
        const defaultEventId = eventIds[0];
        const schedules =
          fetchRtdb_(`questionIntake/schedules/${defaultEventId}`, token) || {};
        const scheduleIds = Object.keys(schedules);
        const defaultScheduleId =
          scheduleIds.length > 0 ? scheduleIds[0] : DEFAULT_SCHEDULE_KEY;

        const newStatePath = getRenderStatePath_(
          defaultEventId,
          defaultScheduleId
        );
        const newNowShowingPath = getNowShowingPath_(
          defaultEventId,
          defaultScheduleId
        );
        const newSideTelopsPath = `${buildRenderEventBasePath_(
          defaultEventId,
          defaultScheduleId
        )}/sideTelops`;

        if (!dryRun) {
          const updates = {};
          // render/stateの内容をrender/events/$eventId/$scheduleId/stateに移行
          // phase, updatedAtなどはそのまま移行
          if (renderStateData.phase !== undefined) {
            updates[`${newStatePath}/phase`] = renderStateData.phase;
          }
          if (renderStateData.updatedAt !== undefined) {
            updates[`${newStatePath}/updatedAt`] = renderStateData.updatedAt;
          }
          if (renderStateData.nowShowing !== undefined) {
            updates[`${newStatePath}/nowShowing`] = renderStateData.nowShowing;
          }
          // nowShowingは独立したパスにも存在する可能性がある
          if (renderStateData.nowShowing !== undefined) {
            updates[newNowShowingPath] = renderStateData.nowShowing;
          }
          // sideTelopsの移行
          if (renderStateData.sideTelops !== undefined) {
            updates[newSideTelopsPath] = renderStateData.sideTelops;
          }
          if (Object.keys(updates).length > 0) {
            patchRtdb_(updates, token);
            summary.migrated.renderState = 1;
          }
        } else {
          summary.migrated.renderState = 1;
        }
      } else {
        summary.skipped.renderState = 1;
        summary.errors.push("レンダリング状態の移行: イベントが見つかりません");
      }
    }

    // 2. セッション情報の移行
    // 2-1. render/session → render/events/$eventId/sessions/$uid
    const legacySession = fetchRtdb_("render/session", token);
    if (legacySession && typeof legacySession === "object") {
      const sessionEventId = String(legacySession.eventId || "").trim();
      const sessionUid = String(legacySession.uid || "").trim();

      if (sessionEventId && sessionUid) {
        const newSessionPath = getEventSessionPath_(sessionEventId, sessionUid);
        if (!dryRun) {
          putRtdb_(newSessionPath, legacySession, token);
          summary.migrated.sessions += 1;
        } else {
          summary.migrated.sessions += 1;
        }
      } else {
        summary.skipped.sessions += 1;
        summary.errors.push(
          "セッション情報の移行: eventIdまたはuidが欠落しています"
        );
      }
    }

    // 2-2. screens/sessions/$uid → render/events/$eventId/sessions/$uid
    const screensSessions = fetchRtdb_("screens/sessions", token);
    if (screensSessions && typeof screensSessions === "object") {
      Object.entries(screensSessions).forEach(([uid, sessionData]) => {
        if (sessionData && typeof sessionData === "object") {
          const sessionEventId = String(sessionData.eventId || "").trim();
          if (sessionEventId) {
            const newSessionPath = getEventSessionPath_(sessionEventId, uid);
            if (!dryRun) {
              putRtdb_(newSessionPath, sessionData, token);
              summary.migrated.sessions += 1;
            } else {
              summary.migrated.sessions += 1;
            }
          } else {
            summary.skipped.sessions += 1;
            summary.errors.push(
              `セッション情報の移行 (screens/sessions/${uid}): eventIdが欠落しています`
            );
          }
        }
      });
    }

    // 3. questionStatusの移行（questionStatus/$uid → questionStatus/$eventId/$uid）
    const legacyQuestionStatus = fetchRtdb_("questionStatus", token);
    if (legacyQuestionStatus && typeof legacyQuestionStatus === "object") {
      // イベントIDで始まるキーはスキップ（既に新規パス）
      const questionStatusEntries = Object.entries(legacyQuestionStatus).filter(
        ([key]) => !key.includes("/")
      );

      if (questionStatusEntries.length > 0) {
        // 質問データからeventIdを取得
        const questions = fetchRtdb_("questions/normal", token) || {};
        const questionEventMap = {};
        Object.entries(questions).forEach(([uid, question]) => {
          if (question && typeof question === "object" && question.eventId) {
            questionEventMap[uid] = String(question.eventId).trim();
          }
        });

        questionStatusEntries.forEach(([uid, statusData]) => {
          if (statusData && typeof statusData === "object") {
            const eventId = questionEventMap[uid];
            if (eventId) {
              const newStatusPath = `questionStatus/${eventId}/${uid}`;
              if (!dryRun) {
                putRtdb_(newStatusPath, statusData, token);
                summary.migrated.questionStatus += 1;
              } else {
                summary.migrated.questionStatus += 1;
              }
            } else {
              summary.skipped.questionStatus += 1;
              summary.errors.push(
                `questionStatusの移行 (${uid}): 対応する質問データからeventIdを取得できませんでした`
              );
            }
          }
        });
      }
    }
  } catch (error) {
    summary.errors.push(
      `移行中にエラーが発生しました: ${error.message || String(error)}`
    );
  }

  return summary;
}
