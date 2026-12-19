// presence-manager.js: オペレーター画面で、このイベントの在席（operatorPresence/{eventId}）を読みます。
// 自分の在席を書くのは events の画面（scripts/events/managers/firebase-manager.js の syncHostPresence）だけ。
// オペレーター画面はいつも events の画面に埋め込まれていて、扱う日程も events の画面で確定したものなので、
// ここでは書かない（以前は両方が書き、同じ場所を使って互いに消していた。B26）。
// 読んだ在席は、バナーの「オペレーターの選択状況」（ui-renderer.js）と日程の競合の判定（channel-manager.js）に使う。
import { operatorPresenceStore } from "../shared/firebase/client.js";

export class PresenceManager {
  /** @param {import('./app.js').OperatorApp} app */
  constructor(app) {
    this.app = app;
    /** 購読しているイベント */
    this.subscribedEventId = "";
    this.unsubscribe = null;
  }

  /** 選んでいるイベントが変わっていれば、在席の購読を付け替えます */
  refreshOperatorPresenceSubscription() {
    const nextEventId = String(this.app.channelManager.getActiveChannel().eventId || "").trim();
    if (this.subscribedEventId === nextEventId) {
      return;
    }
    this.stopSubscription();
    this.subscribedEventId = nextEventId;
    this.app.state.operatorPresenceEventId = nextEventId;
    if (!nextEventId) {
      this.app.uiRenderer.renderChannelBanner();
      this.app.channelManager.evaluateScheduleConflict();
      return;
    }
    // イベント管理画面と同じ購読を使う（operator-presence-store.js）
    this.unsubscribe = operatorPresenceStore.watch(
      nextEventId,
      (raw) => {
        this.app.state.operatorPresenceEventId = nextEventId;
        this.app.state.operatorPresenceByUser = new Map(
          Object.entries(raw || {}).map(([entryId, payload]) => [String(entryId), payload || {}])
        );
        this.app.uiRenderer.renderChannelBanner();
        this.app.channelManager.evaluateScheduleConflict();
      },
      () => {}
    );
  }

  /** 在席の購読をやめ、読んだ在席を空にします */
  stopSubscription() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.subscribedEventId = "";
    if (this.app.state) {
      this.app.state.operatorPresenceEventId = "";
      this.app.state.operatorPresenceByUser = new Map();
    }
  }
}
