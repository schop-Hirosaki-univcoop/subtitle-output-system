// question-link-manager.js: 日程ごとの質問フォーム共通リンクの発行とコピーを担当します。
// 仕組みは scripts/shared/question-links.js を参照。

import { database, ref, get, update, getScheduleTokenRef } from "../../operator/firebase.js";
import { ensureString, logError } from "../helpers.js";
import { questionIntakeTokenPath, questionIntakeScheduleTokenPath } from "../../shared/rtdb-paths.js";
import {
  generateQuestionToken,
  buildSharedTokenRecord,
  isUsableSharedToken,
  buildQuestionFormUrl
} from "../../shared/question-links.js";

export class EventQuestionLinkManager {
  constructor(app) {
    this.app = app;
    this.busy = false;
  }

  /**
   * 日程の共通リンクの token を返します。無ければ（または無効なら）発行します。
   * @param {string} eventId
   * @param {string} scheduleId
   * @returns {Promise<string>}
   */
  async ensureScheduleToken(eventId, scheduleId) {
    const normalizedEventId = ensureString(eventId);
    const normalizedScheduleId = ensureString(scheduleId);
    if (!normalizedEventId || !normalizedScheduleId) {
      throw new Error("イベントと日程を選択してください。");
    }
    const now = Date.now();
    const pointerSnapshot = await get(getScheduleTokenRef(normalizedEventId, normalizedScheduleId));
    const existingToken = ensureString(pointerSnapshot.exists() ? pointerSnapshot.val() : "");
    if (existingToken) {
      const recordSnapshot = await get(ref(database, questionIntakeTokenPath(existingToken)));
      const record = recordSnapshot.exists() ? recordSnapshot.val() : null;
      if (isUsableSharedToken(record, { eventId: normalizedEventId, scheduleId: normalizedScheduleId, now })) {
        return existingToken;
      }
    }
    const token = generateQuestionToken();
    // token レコードと日程からの参照を1回の書き込みで作る（片方だけ残らないように）
    await update(ref(database), {
      [questionIntakeTokenPath(token)]: buildSharedTokenRecord({
        eventId: normalizedEventId,
        scheduleId: normalizedScheduleId,
        now
      }),
      [questionIntakeScheduleTokenPath(normalizedEventId, normalizedScheduleId)]: token
    });
    this.app.logFlowState("質問フォームの共通リンクを発行しました", {
      eventId: normalizedEventId,
      scheduleId: normalizedScheduleId
    });
    return token;
  }

  /**
   * 選択中の日程の質問フォーム URL をクリップボードにコピーします。
   */
  async copySelectedScheduleLink() {
    if (this.busy) {
      return;
    }
    const button = this.app.dom.scheduleQuestionLinkButton;
    const schedule = this.app.getSelectedSchedule();
    const eventId = ensureString(this.app.selectedEventId);
    if (!schedule || !eventId) {
      this.app.showAlert("日程を選択してください。");
      return;
    }
    this.busy = true;
    if (button) button.disabled = true;
    // URL は token の発行（DB の読み書き）を待ってから決まる。
    // Safari は await を挟むとクリップボードへの書き込み許可が切れるため、
    // ClipboardItem に「あとで決まる中身（Promise）」を渡して、クリック直後に書き込みを始める。
    const urlPromise = this.ensureScheduleToken(eventId, schedule.id).then((token) =>
      buildQuestionFormUrl(window.location.href, token)
    );
    try {
      await this.writeClipboard(urlPromise);
      this.flashButton(button, "コピーしました");
    } catch (error) {
      let url = "";
      try {
        url = await urlPromise;
      } catch (tokenError) {
        logError("Failed to issue question form link", tokenError);
        this.app.showAlert(tokenError?.message || "質問フォームのURLを発行できませんでした。");
        return;
      }
      // リンクは発行できたが、クリップボードに書けなかった。手でコピーできるよう表示する
      logError("Failed to copy question form link", error);
      this.app.showAlert(`クリップボードにコピーできませんでした。次のURLを手でコピーしてください: ${url}`);
    } finally {
      this.busy = false;
      if (button) button.disabled = !this.app.getSelectedSchedule();
    }
  }

  /**
   * @param {Promise<string>} textPromise
   */
  async writeClipboard(textPromise) {
    const clipboard = navigator.clipboard;
    if (clipboard && typeof clipboard.write === "function" && typeof ClipboardItem === "function") {
      const item = new ClipboardItem({
        "text/plain": textPromise.then((text) => new Blob([text], { type: "text/plain" }))
      });
      await clipboard.write([item]);
      return;
    }
    if (clipboard && typeof clipboard.writeText === "function") {
      await clipboard.writeText(await textPromise);
      return;
    }
    throw new Error("Clipboard API is not available");
  }

  flashButton(button, text) {
    if (!button) return;
    const original = button.dataset.defaultLabel || button.textContent;
    button.dataset.defaultLabel = original;
    button.textContent = text;
    setTimeout(() => {
      button.textContent = button.dataset.defaultLabel || original;
    }, 2000);
  }
}
