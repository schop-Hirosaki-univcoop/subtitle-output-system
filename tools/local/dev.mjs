// dev.mjs: ローカルの確認環境を起動します（npm run dev:local から、エミュレータが動いている間に実行される）。
// 試し用のデータを入れ、ローカルの GAS と、エミュレータにつなぐ設定の Vite を起動します。Ctrl+C でまとめて止まります。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { LOCAL, OPERATORS } from "./seed-data.mjs";
import { seedDatabase, seedOperators } from "./seed.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));

await seedDatabase();
await seedOperators();

const children = [
  spawn(process.execPath, ["tools/local/gas-server.mjs"], { cwd: root, stdio: "inherit" }),
  spawn("npx", ["vite", "--strictPort", "--open", "false"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, VITE_FIREBASE_EMULATOR: "true" }
  })
];

console.log(`
ローカルの確認環境を起動しました（本番の Firebase と GAS には接続しません）。
  画面:           ${LOCAL.appUrl}
  ログイン:       Google のログイン画面の代わりに Auth エミュレータの画面が出るので、次のどれかを選ぶ
                  ${OPERATORS.map((operator) => operator.email).join(" / ")}
  ディスプレイ:   ${LOCAL.appUrl}display.html?evt=evt_local&sch=sch_day1&key=${LOCAL.displayKey}
  質問フォーム:   ${LOCAL.appUrl}question-form.html?token=tok-local-day1-0001
  GL 応募フォーム: ${LOCAL.appUrl}gl-form.html?evt=evt_local
  データを入れ直す: 別のターミナルで npm run local:seed
`);

let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  children.forEach((child) => child.kill("SIGTERM"));
  process.exit(code);
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
children.forEach((child) => child.on("exit", (code) => stop(code ?? 0)));
await new Promise(() => {});
