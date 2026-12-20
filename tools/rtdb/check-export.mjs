// check-export.mjs: 本番の Realtime Database から書き出した JSON を、今のルール（firebase.rules.json）と比べて、
// 不要な可能性があるデータ（名残）を一覧にします。何も書き換えません。
//
// 使い方（手順は docs/manual-deploy-checklist.md の C-8）:
//   node tools/rtdb/check-export.mjs firebase.rules.json <書き出した JSON>
//
// 結果は2種類:
//   - 「C-7 で消えるはずのもの」: C-7（migrateLegacyData）を実行していないか、実行後に古い画面が書いたもの。C-7 をもう一度実行する
//   - 「ルールに無いもの」: 今のルールでは書けない場所・項目（ルールを厳しくする前に書かれたもの）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** C-7（code.gs の planLegacyDataMigration_）が今の形に変える・消すもの */
const MIGRATED_BY_C7 = [
  [/^render\/events\/[^/]+\/rotationAssignments$/, "日程のローテーション（廃止）"],
  [/^render\/events\/[^/]+\/[^/]+\/nowShowing\/(?!uid$)[^/]+$/, "表示中の質問の uid 以外の項目"],
  [/^questionIntake\/schedules\/[^/]+\/[^/]+\/(participantCount|glTeamCount|teams)$/, "日程の参加者数・GL の班"],
  [/^questionIntake\/tokens\/[^/]+\/(participantId|groupNumber|participantUid)$/, "質問フォームのリンクの参加者の項目"],
  [/^questionIntake\/submissionErrors$/, "送信エラーの記録"],
  [/^questionStatus\/[^/]+\/[^/]+\/(answered|selecting|pickup|updatedAt)$/, "日程の無い古い質問の状態（C-6）"],
  [/^screens\/approved\/[^/]+$/, "古い形のディスプレイの承認", (value) => value === true],
  [/^glIntake\/applications\/[^/]+\/[^/]+\/studentId$/, "応募の学籍番号"],
  [/^glIntake\/events\/[^/]+\/(teams|scheduleSummary|scheduleOptions)$/, "GL の募集設定の古い名前"],
  [/^glIntake\/(events\/[^/]+|facultyCatalog)\/faculties\/[^/]+\/(departments|units|hierarchy|name|unitLabel)$/, "学部の古い形"]
];

const childKeys = (node) => Object.keys(node || {}).filter((key) => !key.startsWith("."));

/**
 * 書き出したデータを、ルールに書いてある形と比べます。
 * @param {object} rules firebase.rules.json の rules
 * @param {object} data 書き出したデータ（ルートから）
 * @returns {Array<{ kind: "migrated" | "unknown", path: string, note: string }>}
 */
export function findLeftovers(rules, data) {
  const findings = [];
  const migrated = (path, value) => MIGRATED_BY_C7.find(([pattern, , test]) => pattern.test(path) && (!test || test(value)));
  const walk = (value, rule, path) => {
    const match = migrated(path, value);
    if (match) {
      findings.push({ kind: "migrated", path, note: match[1] });
      return;
    }
    if (!rule || value === null || typeof value !== "object") return;
    const keys = childKeys(rule);
    if (!keys.length) return; // ルールが中身を決めていない
    const wildcard = keys.find((key) => key.startsWith("$") && key !== "$other");
    for (const key of Object.keys(value)) {
      const child = path ? `${path}/${key}` : key;
      const childRule = keys.includes(key) ? rule[key] : wildcard ? rule[wildcard] : null;
      if (childRule) walk(value[key], childRule, child);
      else {
        const childMatch = migrated(child, value[key]);
        findings.push(
          childMatch
            ? { kind: "migrated", path: child, note: childMatch[1] }
            : { kind: "unknown", path: child, note: "今のルールでは書けない場所・項目" }
        );
      }
    }
  };
  walk(data, rules, "");
  return findings;
}

/** 見つかったものを、種類と説明ごとにまとめた文にします */
export function formatFindings(findings) {
  if (!findings.length) return "不要な可能性があるものは見つかりませんでした。";
  const groups = new Map();
  findings.forEach(({ kind, path, note }) => {
    const key = `${kind === "migrated" ? "C-7 で消えるはずのもの" : "ルールに無いもの"}：${note}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(path);
  });
  return [...groups]
    .map(([title, paths]) => [`■ ${title}（${paths.length}件）`, ...paths.slice(0, 30).map((p) => `  ${p}`), ...(paths.length > 30 ? [`  …ほか ${paths.length - 30} 件`] : [])].join("\n"))
    .join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [rulesPath, dataPath] = process.argv.slice(2);
  if (!rulesPath || !dataPath) {
    console.error("使い方: node tools/rtdb/check-export.mjs firebase.rules.json <書き出した JSON>");
    process.exit(1);
  }
  const rules = JSON.parse(readFileSync(rulesPath, "utf8")).rules;
  const data = JSON.parse(readFileSync(dataPath, "utf8"));
  console.log(formatFindings(findLeftovers(rules, data)));
}
