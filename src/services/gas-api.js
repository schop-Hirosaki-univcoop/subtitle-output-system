// gas-api.js: events の画面から GAS を呼ぶ窓口（1つだけ）。呼ぶたびに、ログインしている人の ID トークンを付ける。
import { auth, onAuthStateChanged } from "../../scripts/shared/firebase/client.js";
import { createApiClient } from "../../scripts/operator/api-client.js";

export const eventsApi = createApiClient(auth, onAuthStateChanged);
