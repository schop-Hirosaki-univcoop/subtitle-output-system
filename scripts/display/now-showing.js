// now-showing.js: 表示中（render/events/{eventId}/{scheduleId}/nowShowing）から、テロップに出す内容を決めます。
//
// nowShowing には質問の uid だけが入っています。質問の文やラジオネームは、質問のレコード
// （questions/normal/{uid} か questions/pickup/{uid}）を購読して読みます。
// - 購読なので、表示中の質問をオペレーターが編集（原稿修正）すると、そのまま表示に反映されます。
// - 質問が切り替わったら前の質問の購読をやめるので、前の質問が後から表示されることはありません。
// - 新しい質問の2つのレコードが届くまでは何も出しません（届く前の空の値で、テロップを消さないため）。

const trim = (value) => (value == null ? "" : String(value).trim());

/** Pick Up Question（ラジオネームの見出しを出さない）か */
export function isPickupLabel(name, pickupFlag) {
  return pickupFlag === true || trim(name).toLowerCase().replace(/\s+/g, "") === "pickupquestion";
}

/**
 * テロップに出す内容を決めます。nowShowing に直接入っている値（古いデータ）を優先し、無い項目は質問のレコードから補います。
 * 通常の質問のレコードがあればそれを、無ければ Pick Up Question のレコードを使います。
 * @param {{ data: Record<string, unknown> | null, normal: Record<string, unknown> | null, pickup: Record<string, unknown> | null }} source
 * @returns {{ uid: string, name: string, question: string, genre: string, pickup: boolean, noLabel: boolean, hasQuestion: boolean }}
 */
export function resolveTelopContent({ data, normal, pickup }) {
  const record = normal && typeof normal === "object" ? normal : pickup && typeof pickup === "object" ? pickup : null;
  const name = trim(data?.name) || trim(record?.name);
  const question = trim(data?.question) || trim(record?.question);
  const genre = trim(data?.genre) || trim(record?.genre);
  const isPickup = data?.pickup === true || record?.type === "pickup" || (!normal && Boolean(pickup));
  return {
    uid: trim(data?.uid),
    name,
    question,
    genre,
    pickup: isPickup,
    noLabel: isPickupLabel(name, isPickup),
    hasQuestion: question.length > 0
  };
}

/**
 * nowShowing の値を受け取り、表示中の質問のレコードを購読して、テロップに出す内容を知らせます。
 * @param {{
 *   database: unknown,
 *   ops: { ref: Function, onValue: Function },
 *   paths: { normal: (uid: string) => string, pickup: (uid: string) => string },
 *   onContent: (content: ReturnType<typeof resolveTelopContent>) => void,
 *   logger?: { warn: Function }
 * }} deps
 */
export function createNowShowingWatcher({ database, ops, paths, onContent, logger = console }) {
  let current = { uid: "", data: null, normal: null, pickup: null, unsubscribes: [], failed: new Set() };

  function emit() {
    if (current.uid && (current.normal === undefined || current.pickup === undefined)) {
      return;
    }
    onContent(resolveTelopContent(current));
  }

  function stopWatchingQuestion() {
    current.unsubscribes.forEach((unsubscribe) => {
      try {
        unsubscribe();
      } catch (_) {
        // 購読の解除に失敗しても続ける
      }
    });
    current.unsubscribes = [];
  }

  function watch(key, path) {
    const target = current;
    const unsubscribe = ops.onValue(
      ops.ref(database, path),
      (snapshot) => {
        if (current !== target) return;
        const value = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
        current[key] = value && typeof value === "object" ? value : null;
        emit();
      },
      (error) => {
        if (current !== target) return;
        // 承認される前のディスプレイは質問を読めない（ルール）。読めなかったものは retryFailed で読み直す（B19）
        logger.warn("Failed to watch question for nowShowing", { uid: target.uid, error });
        target.failed.add(key);
        current[key] = null;
        emit();
      }
    );
    target.unsubscribes.push(unsubscribe);
  }

  /**
   * nowShowing の新しい値を渡します。
   * @param {unknown} value
   */
  function setNowShowing(value) {
    const data = value && typeof value === "object" ? value : null;
    const uid = trim(data?.uid);
    if (uid === current.uid) {
      current.data = data;
      emit();
      return;
    }
    stopWatchingQuestion();
    current = { uid, data, normal: uid ? undefined : null, pickup: uid ? undefined : null, unsubscribes: [], failed: new Set() };
    if (uid) {
      watch("normal", paths.normal(uid));
      watch("pickup", paths.pickup(uid));
    }
    emit();
  }

  /**
   * 読めなかった質問のレコードを読み直します。ディスプレイが承認されたあと（セッションに割り当てが書かれたとき）に呼びます。
   * 承認される前に送出された質問は読めずに購読が止まるので、読み直さないと、承認されても空白のままになる（B19）。
   */
  function retryFailed() {
    if (!current.uid || !current.failed.size) return;
    const keys = Array.from(current.failed);
    current.failed.clear();
    keys.forEach((key) => {
      current[key] = undefined;
      watch(key, key === "normal" ? paths.normal(current.uid) : paths.pickup(current.uid));
    });
  }

  /** 購読をすべてやめます（チャンネルが変わったときなど）。 */
  function dispose() {
    stopWatchingQuestion();
    current = { uid: "", data: null, normal: null, pickup: null, unsubscribes: [], failed: new Set() };
  }

  return { setNowShowing, retryFailed, dispose };
}
