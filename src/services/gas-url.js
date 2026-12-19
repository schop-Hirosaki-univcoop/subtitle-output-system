// gas-url.js: GAS（Apps Script の API）の URL です。
import { EMULATOR_ENABLED, EMULATOR_SETTINGS } from "../../scripts/shared/firebase/emulator.js";

const PRODUCTION_GAS_API_URL =
  "https://script.google.com/macros/s/AKfycbxYtklsVbr2OmtaMISPMw0x2u0shjiUdwkym2oTZW7Xk14pcWxXG1lTcVC2GZAzjoba pQ/exec".replace(
    /\s+/g,
    ""
  );

// ローカルの確認環境では、code.gs をそのまま動かすローカルの GAS（tools/local/gas-server.mjs）を使う
export const GAS_API_URL = EMULATOR_ENABLED ? EMULATOR_SETTINGS.gasUrl : PRODUCTION_GAS_API_URL;
