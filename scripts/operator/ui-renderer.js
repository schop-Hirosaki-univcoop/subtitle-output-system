// ui-renderer.js: UI描画を担当します。

/**
 * UI描画クラス
 * UI要素の描画と更新を担当します。
 */
export class UIRenderer {
  constructor(app) {
    this.app = app;
  }



  /**
   * レンダリングチャンネルの到達状況を更新し、UIへ反映します。
   * @param {boolean|null|undefined} status
   */
  updateRenderAvailability(status) {
    if (!this.app.state) {
      return;
    }
    const sessionActive = this.app.state.isDisplaySessionActive === true;
    const snapshotActive = this.app.displayMonitor.hasActiveSession();
    let normalized = status === true ? true : status === false ? false : null;
    if (normalized === false && (sessionActive || snapshotActive)) {
      normalized = null;
    }
    if (this.app.state.renderChannelOnline === normalized) {
      return;
    }
    this.app.state.renderChannelOnline = normalized;
  }
}
