// question-form-constants.js: 質問フォームの固定値と検証の上限です。

// ジャンルはテロップ操作と同じ一覧を使う
export { GENRE_OPTIONS } from "./operator-constants.js";
export const TOKEN_PARAM_KEYS = ["token", "t", "key"];
export const MAX_RADIO_NAME_LENGTH = 20;
export const MAX_QUESTION_LENGTH = 60;
export const FORM_VERSION = "question-form@2024.11";

