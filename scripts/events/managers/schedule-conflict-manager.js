// schedule-conflict-manager.js: イベント管理画面での日程の競合処理を担当します。
//
// 仕組み（docs/schedule-conflict.md も参照）:
// - 正解はディスプレイの割り当て render/events/{eventId}/activeSchedule（GAS だけが書く）。
// - 自分がテロップ操作の日程を確定したら、GAS に「この日程にして」と頼む（claim）。
//   そのとき「自分が知っている今の割り当て」を一緒に送り、GAS 側で一致したときだけ書き換える。
// - 割り当てが自分の日程と違う（mismatch）になったら、ダイアログで利用者に選んでもらう。
//   1) ディスプレイの日程に合わせる  2) ディスプレイを自分の日程に切り替える  3) テロップ操作なしで続ける
// - presence（誰がどの日程を見ているか）はダイアログで見せるだけで、判定には使わない。
//
// 状態は this.status の1つの文字列で持つ（evaluateScheduleConflict の戻り値）。

import { onValue, getActiveScheduleRef } from "../../operator/firebase.js";
import { ensureString, logError } from "../helpers.js";
import {
  evaluateScheduleConflict,
  parseActiveSchedule,
  parseLockResponse,
  isLegacyLockedByOtherError,
  isDisplayUnavailableError
} from "../../shared/schedule-conflict.js";
import { OPERATOR_MODE_SUPPORT, OPERATOR_MODE_TELOP } from "../../shared/operator-modes.js";
import { formatScheduleRange } from "../../operator/utils.js";

const CHOICE_FOLLOW = "follow";
const CHOICE_SWITCH = "switch";
const CHOICE_SUPPORT = "support";

export class EventScheduleConflictManager {
  constructor(app) {
    this.app = app;
    this.eventId = "";
    this.unsubscribe = null;
    /** @type {import("../../shared/schedule-conflict.js").ActiveSchedule | null} */
    this.assignment = null;
    /** @type {import("../../shared/schedule-conflict.js").ScheduleConflictStatus} */
    this.status = "inactive";
    // 同じ割り当てに対してダイアログを何度も出さないためのキー（`${assignmentKey}|${selfKey}`）
    this.promptedKey = "";
    // 今ダイアログに描いている状況のキー（同じ状況なら描き直さない）
    this.renderedKey = "";
    this.submitting = false;
    // GAS に割り当てを要求している間は true（その間はダイアログを自動で出さない）
    this.claiming = false;
    // ナビゲーション中に競合した場合、ダイアログで解決したあとに続ける遷移
    this.pendingNavigation = null;
  }

  // ---------------------------------------------------------------------------
  // 購読
  // ---------------------------------------------------------------------------

  /** 選択中のイベントに合わせて、割り当ての購読を張り替えます。 */
  syncSubscription() {
    const eventId = ensureString(this.app.selectedEventId);
    if (eventId === this.eventId) {
      this.refresh();
      return;
    }
    this.stopSubscription();
    this.eventId = eventId;
    this.assignment = null;
    this.promptedKey = "";
    if (!eventId) {
      this.refresh();
      return;
    }
    const ref = getActiveScheduleRef(eventId);
    try {
      this.unsubscribe = onValue(
        ref,
        (snapshot) => {
          if (this.eventId !== eventId) {
            return;
          }
          this.assignment = parseActiveSchedule(snapshot.exists() ? snapshot.val() : null);
          this.refresh();
        },
        (error) => {
          logError("Failed to monitor display assignment", error);
        }
      );
    } catch (error) {
      logError("Failed to subscribe display assignment", error);
      this.unsubscribe = null;
    }
  }

  stopSubscription() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  /** イベントの切り替えやログアウト時に状態を初期化します。 */
  reset() {
    this.stopSubscription();
    this.eventId = "";
    this.assignment = null;
    this.status = "inactive";
    this.promptedKey = "";
    this.pendingNavigation = null;
    if (this.isDialogOpen()) {
      this.closeDialog();
    }
  }

  // ---------------------------------------------------------------------------
  // 判定
  // ---------------------------------------------------------------------------

  evaluate() {
    return evaluateScheduleConflict({
      eventId: this.app.selectedEventId,
      scheduleId: this.app.hostCommittedScheduleId,
      telopEnabled: this.app.operatorMode === OPERATOR_MODE_TELOP,
      assignment: this.assignment
    });
  }

  /**
   * 割り当て・自分の日程・モードのどれかが変わったときに呼びます。
   * 競合が新しく起きたらダイアログを開き、解消したら閉じます。
   */
  refresh() {
    const previousStatus = this.status;
    const result = this.evaluate();
    this.status = result.status;

    if (result.status !== "mismatch") {
      if (this.isDialogOpen() && !this.submitting) {
        // ダイアログ表示中に競合が解消した（他の人が合わせた等）。保留中の遷移があれば続ける
        if (this.pendingNavigation) {
          this.finish();
        } else {
          this.closeDialog();
        }
      }
      if (result.status !== previousStatus) {
        this.promptedKey = "";
      }
      return result;
    }

    const promptKey = `${result.assignment?.scheduleKey || ""}|${result.selfKey}`;
    if (this.isDialogOpen()) {
      // presence の更新のたびに描き直すと選びかけた選択肢が消えるので、状況が変わったときだけ描き直す
      if (promptKey !== this.renderedKey) {
        this.renderDialog(result);
      }
    } else if (!this.claiming && promptKey !== this.promptedKey) {
      if (this.isOtherDialogOpen()) {
        // 編集中のフォームなどを閉じてしまわないよう、他のダイアログが閉じてから出す
        // （app.closeDialog が refresh を呼び直す。promptedKey は更新しない）
        return result;
      }
      this.promptedKey = promptKey;
      // 遷移とは無関係に開くので、古い保留中の遷移は捨てる
      this.pendingNavigation = null;
      this.app.logFlowState("ディスプレイの日程と自分の日程が異なります", {
        assignmentKey: result.assignment?.scheduleKey || "",
        selfKey: result.selfKey,
        lockedBy: result.assignment?.lockedByName || ""
      });
      this.openDialog({ reason: "assignment-changed" });
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // ディスプレイの割り当てを要求する
  // ---------------------------------------------------------------------------

  /**
   * ディスプレイの割り当てを scheduleId にするよう GAS に頼みます。
   * @param {string} scheduleId
   * @returns {Promise<"ok" | "conflict" | "no-display" | "error">}
   */
  async claim(scheduleId) {
    const eventId = ensureString(this.app.selectedEventId);
    const normalizedScheduleId = ensureString(scheduleId);
    if (!eventId || !normalizedScheduleId || !this.app.api) {
      return "error";
    }
    const schedule = this.findSchedule(normalizedScheduleId);
    const expectedScheduleKey =
      this.assignment && this.assignment.eventId === eventId ? this.assignment.scheduleKey : "";
    try {
      const response = await this.app.api.apiPost({
        action: "lockDisplaySchedule",
        eventId,
        scheduleId: normalizedScheduleId,
        scheduleLabel: ensureString(schedule?.label) || normalizedScheduleId,
        operatorName:
          ensureString(this.app.currentUser?.displayName) || ensureString(this.app.currentUser?.email),
        expectedScheduleKey
      });
      const parsed = parseLockResponse(response);
      if (parsed.ok) {
        if (parsed.assignment) {
          this.assignment = parsed.assignment;
        }
        this.app.logFlowState("ディスプレイの日程を設定しました", {
          eventId,
          scheduleId: normalizedScheduleId,
          expectedScheduleKey
        });
        return "ok";
      }
      // 他の人が先に変更していた。最新の割り当てで判断し直してもらう
      this.assignment = parsed.assignment;
      this.app.logFlowState("ディスプレイの日程が先に変更されていました", {
        eventId,
        requestedScheduleId: normalizedScheduleId,
        expectedScheduleKey,
        currentScheduleKey: parsed.assignment?.scheduleKey || ""
      });
      return "conflict";
    } catch (error) {
      if (isDisplayUnavailableError(error)) {
        this.app.logFlowState("ディスプレイが接続されていないため日程を設定しません", {
          eventId,
          scheduleId: normalizedScheduleId
        });
        return "no-display";
      }
      if (isLegacyLockedByOtherError(error)) {
        // GAS が旧バージョンの場合。割り当ては購読で届いているはずなので、それで判断してもらう
        return "conflict";
      }
      logError("Failed to lock display schedule", error);
      return "error";
    }
  }

  /**
   * 日程確定からテロップ操作へ進むときに呼びます（handleFlowNavigation から）。
   * 競合しなければ true を返し、そのまま遷移してよいことを示します。
   * 競合した場合はダイアログを開き、解決後に navigation を続けます。
   * @param {{ target: string, originPanel: string }} navigation
   * @returns {Promise<boolean>}
   */
  async claimForNavigation(navigation) {
    const scheduleId = ensureString(this.app.hostCommittedScheduleId);
    if (!scheduleId || this.app.operatorMode !== OPERATOR_MODE_TELOP) {
      return true;
    }
    const current = this.evaluate();
    if (current.status === "aligned") {
      return true;
    }
    if (current.status === "mismatch" && !this.canTakeOverSilently(current.assignment)) {
      // 他の人が設定した日程をディスプレイが表示中。黙って奪わず、判断してもらう
      this.pendingNavigation = navigation || null;
      this.promptedKey = `${current.assignment?.scheduleKey || ""}|${current.selfKey}`;
      this.openDialog({ reason: "navigation" });
      return false;
    }
    this.claiming = true;
    let result;
    try {
      result = await this.claim(scheduleId);
    } finally {
      this.claiming = false;
    }
    if (result === "ok" || result === "no-display") {
      this.refresh();
      return true;
    }
    if (result === "error") {
      // GAS が一時的に使えなくても運用を止めない。遷移は続け、知らせるだけにする
      // （割り当てが無いままなら、オペレーター画面の自動設定が 15 秒ごとに再試行する）
      this.app.showAlert?.("ディスプレイの日程を設定できませんでした。テロップ操作画面の表示を確認してください。");
      return true;
    }
    // conflict: 直前に誰かが割り当てを変えた。最新の割り当てで判断し直す
    const evaluation = this.evaluate();
    this.status = evaluation.status;
    if (evaluation.status === "mismatch") {
      this.pendingNavigation = navigation || null;
      this.promptedKey = `${evaluation.assignment?.scheduleKey || ""}|${evaluation.selfKey}`;
      this.openDialog({ reason: "navigation" });
      return false;
    }
    if (evaluation.status !== "unassigned") {
      // 最新の割り当てが自分の日程と同じになっていた
      return true;
    }
    // 割り当てが消えていた（ディスプレイの再接続など）。もう一度だけ試す
    this.claiming = true;
    let retry;
    try {
      retry = await this.claim(scheduleId);
    } finally {
      this.claiming = false;
    }
    this.refresh();
    if (retry === "error" || retry === "conflict") {
      this.app.showAlert?.("ディスプレイの日程を設定できませんでした。テロップ操作画面の表示を確認してください。");
    }
    // 運用を止めないため、どの結果でも遷移は続ける（mismatch なら refresh がダイアログを出す）
    return true;
  }

  /**
   * 確認なしでディスプレイの割り当てを自分の日程に切り替えてよいかを判定します。
   * 割り当て中の日程を、ほかのテロップ操作中のオペレーターが開いていなければ true（presence を参考にする）。
   * 自分が以前設定した割り当てでも、ほかの人が使っていれば確認する。
   * 注意: presence の「自分」は uid で判定するため、同じアカウントを複数人で共有していると
   * 相手を「自分」とみなしてしまい、確認なしで切り替わる。
   * @param {import("../../shared/schedule-conflict.js").ActiveSchedule | null} assignment
   * @returns {boolean}
   */
  canTakeOverSilently(assignment) {
    if (!assignment) {
      return true;
    }
    const others = this.getPresenceEntries().filter(
      (entry) =>
        !entry.isSelf &&
        !entry.skipTelop &&
        ensureString(entry.scheduleId) === assignment.scheduleId
    );
    return others.length === 0;
  }

  getPresenceEntries() {
    const eventId = ensureString(this.app.selectedEventId);
    const scheduleMap = new Map((this.app.schedules || []).map((schedule) => [schedule.id, schedule]));
    const selfUid = ensureString(this.app.currentUser?.uid);
    try {
      return this.app.firebaseManager.buildPresenceEntries(eventId, scheduleMap, selfUid).entries || [];
    } catch (error) {
      logError("Failed to build presence entries", error);
      return [];
    }
  }

  // ---------------------------------------------------------------------------
  // ダイアログ
  // ---------------------------------------------------------------------------

  isOtherDialogOpen() {
    const active = this.app.activeDialog;
    return Boolean(active && active !== this.app.dom.scheduleConflictDialog && !active.hasAttribute("hidden"));
  }

  isDialogOpen() {
    const dialog = this.app.dom.scheduleConflictDialog;
    return Boolean(dialog && !dialog.hasAttribute("hidden"));
  }

  openDialog({ reason = "" } = {}) {
    const dialog = this.app.dom.scheduleConflictDialog;
    if (!dialog) {
      return;
    }
    this.renderDialog(this.evaluate());
    this.setError("");
    if (!this.isDialogOpen()) {
      this.app.openDialog(dialog);
      this.app.logFlowState("日程の競合ダイアログを表示します", { reason });
    }
  }

  closeDialog() {
    const dialog = this.app.dom.scheduleConflictDialog;
    this.setSubmitting(false);
    if (!dialog) {
      return;
    }
    this.app.dom.scheduleConflictForm?.reset();
    if (this.isDialogOpen()) {
      this.app.closeDialog(dialog);
    }
  }

  setError(message = "") {
    const el = this.app.dom.scheduleConflictError;
    if (!el) {
      return;
    }
    const text = ensureString(message);
    el.hidden = !text;
    el.textContent = text;
  }

  setSubmitting(isSubmitting) {
    this.submitting = Boolean(isSubmitting);
    const button = this.app.dom.scheduleConflictConfirmButton;
    if (button) {
      button.disabled = this.submitting;
      if (this.submitting) {
        button.setAttribute("aria-busy", "true");
      } else {
        button.removeAttribute("aria-busy");
      }
    }
  }

  findSchedule(scheduleId) {
    const id = ensureString(scheduleId);
    return (this.app.schedules || []).find((schedule) => schedule?.id === id) || null;
  }

  describeSchedule(scheduleId) {
    const schedule = this.findSchedule(scheduleId);
    const label = ensureString(schedule?.label) || ensureString(scheduleId) || "未選択";
    const range = schedule ? formatScheduleRange(schedule.startAt, schedule.endAt) : "";
    return range ? `${label}（${range}）` : label;
  }

  renderDialog(result = this.evaluate()) {
    const assignment = result.assignment;
    this.renderedKey = `${assignment?.scheduleKey || ""}|${result.selfKey}`;
    const displayText = assignment ? this.describeSchedule(assignment.scheduleId) : "（未設定）";
    const selfText = this.describeSchedule(this.app.hostCommittedScheduleId);
    const lockedBy = ensureString(assignment?.lockedByName);

    const description = this.app.dom.scheduleConflictDescription;
    if (description) {
      const byline = lockedBy ? `（${lockedBy} さんが設定）` : "";
      description.textContent =
        `ディスプレイは「${displayText}」${byline}を表示しています。` +
        `あなたがテロップ操作に選んだ日程は「${selfText}」です。どうしますか？`;
    }
    this.renderPresence();
    this.renderChoices({ displayText, selfText });
  }

  /** 参考情報として、誰がどの日程を開いているかを表示します（判定には使いません）。 */
  renderPresence() {
    const list = this.app.dom.scheduleConflictPresence;
    const placeholder = this.app.dom.scheduleConflictPresenceEmpty;
    if (!list) {
      return;
    }
    list.innerHTML = "";
    const entries = this.getPresenceEntries();
    const groups = new Map();
    entries.forEach((entry) => {
      const key = ensureString(entry.scheduleId) || "";
      if (!groups.has(key)) {
        groups.set(key, { label: entry.scheduleLabel || "未選択", range: entry.scheduleRange || "", members: [] });
      }
      groups.get(key).members.push(entry);
    });
    if (!groups.size) {
      list.hidden = true;
      if (placeholder) placeholder.hidden = false;
      return;
    }
    list.hidden = false;
    if (placeholder) placeholder.hidden = true;
    groups.forEach((group) => {
      const item = document.createElement("li");
      item.className = "channel-presence-group";
      const label = document.createElement("div");
      label.className = "channel-presence-group__label";
      label.textContent = group.range ? `${group.label}（${group.range}）` : group.label;
      item.appendChild(label);
      const names = document.createElement("div");
      names.className = "channel-presence-group__names";
      group.members.forEach((member) => {
        const name = document.createElement("span");
        name.className = "channel-presence-group__name";
        name.textContent = member.displayName || member.uid || "—";
        if (member.isSelf) {
          const badge = document.createElement("span");
          badge.className = "channel-presence-self";
          badge.textContent = "自分";
          name.appendChild(badge);
        }
        if (member.skipTelop) {
          const badge = document.createElement("span");
          badge.className = "channel-presence-support";
          badge.textContent = "テロップ操作なし";
          name.appendChild(badge);
        }
        names.appendChild(name);
      });
      item.appendChild(names);
      list.appendChild(item);
    });
  }

  renderChoices({ displayText, selfText }) {
    const container = this.app.dom.scheduleConflictOptions;
    if (!container) {
      return;
    }
    const legend = container.querySelector("legend");
    container.innerHTML = "";
    if (legend) {
      legend.textContent = "対応を選んでください";
      container.appendChild(legend);
    }
    const choices = [
      {
        value: CHOICE_FOLLOW,
        title: `ディスプレイの日程「${displayText}」に合わせる`,
        description: "あなたのテロップ操作の日程を、ディスプレイが表示している日程に切り替えます。"
      },
      {
        value: CHOICE_SWITCH,
        title: `ディスプレイを「${selfText}」に切り替える`,
        description: "ディスプレイの表示が切り替わります。ほかのオペレーターにも、日程が変わったことが通知されます。"
      },
      {
        value: CHOICE_SUPPORT,
        title: "テロップ操作なしで続ける",
        description: "テロップは操作せず、参加者リストなどの補助作業だけを行います。"
      }
    ];
    const radioName = this.app.scheduleConflictRadioName;
    const updateSelected = () => {
      container.querySelectorAll(".conflict-option").forEach((wrapper) => {
        const input = wrapper.querySelector("input");
        wrapper.classList.toggle("is-selected", Boolean(input?.checked));
      });
    };
    choices.forEach((choice, index) => {
      const wrapper = document.createElement("label");
      wrapper.className = "conflict-option";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.id = `flow-schedule-conflict-option-${index}`;
      radio.name = radioName;
      radio.value = choice.value;
      radio.className = "visually-hidden";
      radio.required = true;
      radio.checked = index === 0;
      radio.addEventListener("change", updateSelected);
      wrapper.appendChild(radio);
      const header = document.createElement("div");
      header.className = "conflict-option__header";
      const title = document.createElement("span");
      title.className = "conflict-option__title";
      title.textContent = choice.title;
      header.appendChild(title);
      wrapper.appendChild(header);
      const detail = document.createElement("div");
      detail.className = "conflict-option__members";
      detail.textContent = choice.description;
      wrapper.appendChild(detail);
      container.appendChild(wrapper);
    });
    updateSelected();
  }

  async handleSubmit(event) {
    event?.preventDefault?.();
    if (this.submitting) {
      return;
    }
    const radioName = this.app.scheduleConflictRadioName;
    const selected = this.app.dom.scheduleConflictOptions?.querySelector(`input[name="${radioName}"]:checked`);
    const choice = ensureString(selected?.value);
    if (!choice) {
      this.setError("対応を選んでください。");
      return;
    }
    this.setError("");
    this.setSubmitting(true);
    try {
      if (choice === CHOICE_FOLLOW) {
        if (this.follow()) {
          this.finish();
        }
        return;
      }
      if (choice === CHOICE_SUPPORT) {
        this.app.setOperatorMode(OPERATOR_MODE_SUPPORT, { fromControl: true });
        this.app.setHostCommittedSchedule("", { reason: "support-mode", sync: true, force: true });
        this.finish();
        return;
      }
      // CHOICE_SWITCH
      const result = await this.claim(this.app.hostCommittedScheduleId);
      if (result === "ok" || result === "no-display") {
        this.finish();
        return;
      }
      if (result === "conflict") {
        this.renderDialog(this.evaluate());
        this.setError("直前に別のオペレーターがディスプレイの日程を変更しました。最新の状態を確認して、もう一度選んでください。");
        return;
      }
      this.setError("ディスプレイの日程を切り替えられませんでした。通信環境を確認して、もう一度お試しください。");
    } catch (error) {
      logError("Failed to resolve schedule conflict", error);
      this.setError("処理に失敗しました。もう一度お試しください。");
    } finally {
      this.setSubmitting(false);
    }
  }

  /**
   * ディスプレイの日程に自分の日程を合わせます（GAS は呼びません）。
   * @returns {boolean} 合わせられたら true
   */
  follow() {
    const assignment = this.assignment;
    if (!assignment) {
      // 割り当てが消えた（ディスプレイが切断された等）。競合ではなくなったので閉じてよい
      return true;
    }
    const schedule = this.findSchedule(assignment.scheduleId);
    if (!schedule) {
      this.setError("ディスプレイの日程がこのイベントの日程一覧に見つかりません。日程一覧を再読み込みしてください。");
      return false;
    }
    if (ensureString(this.app.selectedScheduleId) !== schedule.id) {
      this.app.selectSchedule(schedule.id);
    }
    this.app.setHostCommittedSchedule(schedule.id, {
      schedule,
      reason: "conflict-follow",
      sync: true,
      force: true
    });
    this.app.scheduleSelectionCommitted = true;
    const tools = this.app.tools;
    if (tools) {
      tools.prepareContextForSelection?.();
      const needsToolSync =
        tools.isPendingSync?.() || this.app.activePanel === "participants" || this.app.activePanel === "operator";
      const sync = needsToolSync
        ? tools.syncEmbeddedTools?.({ reason: "conflict-follow" })
        : tools.syncOperatorContext?.({ force: true, reason: "conflict-follow" });
      sync?.catch?.((error) => logError("Failed to sync tools after following display schedule", error));
    }
    const lockedBy = ensureString(assignment.lockedByName);
    this.app.showScheduleConsensusToast({
      label: ensureString(schedule.label) || schedule.id,
      range: formatScheduleRange(schedule.startAt, schedule.endAt),
      byline: lockedBy
    });
    return true;
  }

  /** ダイアログを閉じ、保留していた画面遷移を続けます。 */
  finish() {
    const navigation = this.pendingNavigation;
    this.pendingNavigation = null;
    this.closeDialog();
    this.refresh();
    if (!navigation) {
      return;
    }
    // 競合しなかったとき（handleFlowNavigation の showPanel）と同じ遷移にそろえる
    if (navigation.target) {
      this.app.showPanel(navigation.target);
    }
  }

  cleanup() {
    this.reset();
  }
}
