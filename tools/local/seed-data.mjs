// seed-data.mjs: ローカルの確認環境の接続先と、最初に入れる試し用のデータです。
// 接続先は src/services/firebase/emulator.js・firebase.json の emulators と揃えてください。

export const LOCAL = Object.freeze({
  projectId: "demo-subtitle",
  databaseUrl: "http://127.0.0.1:9000",
  databaseNamespace: "demo-subtitle-default-rtdb",
  authUrl: "http://127.0.0.1:9099",
  gasUrl: "http://127.0.0.1:8787",
  appUrl: "http://localhost:3000/subtitle-output-system/",
  /** 確認用イベントのディスプレイの合言葉（表示URLの key）。ディスプレイはこれが無いと登録できない */
  displayKey: "local-display-key-0000000000000000"
});

/** 確認用のオペレーター（Auth エミュレータのログイン画面で、このメールアドレスのアカウントを選ぶ） */
export const OPERATORS = Object.freeze([
  { email: "operator1@example.com", displayName: "確認用オペレーター1" },
  { email: "operator2@example.com", displayName: "確認用オペレーター2" }
]);

/** GAS の users シートの代わり（1行目は見出し） */
export const USERS_SHEET = Object.freeze([
  ["メールアドレス", "名前"],
  ...OPERATORS.map((operator) => [operator.email, operator.displayName])
]);

const pad = (value) => String(value).padStart(2, "0");

/** 日程の startAt・endAt と同じ形（ローカル時刻の YYYY-MM-DDTHH:mm） */
function localDateTime(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localDate(date) {
  return localDateTime(date).slice(0, 10);
}

/**
 * 試し用のデータ（DB 全体）を作ります。日程は今日と明日、質問フォームのリンクは日程ごとに1つです。
 * @param {number} now
 */
export function buildSeedDatabase(now = Date.now()) {
  const today = new Date(now);
  today.setHours(10, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const schedule = (start, label) => ({
    label,
    location: "確認用の会場",
    date: localDate(start),
    startAt: localDateTime(start),
    endAt: localDateTime(new Date(start.getTime() + 2 * 60 * 60 * 1000)),
    recruitGl: true,
    createdAt: now,
    updatedAt: now
  });
  const token = (scheduleId) => ({
    eventId: "evt_local",
    scheduleId,
    createdAt: now,
    updatedAt: now
  });
  const question = (uid, tokenId, name, text, genre, offset) => ({
    uid,
    token: tokenId,
    name,
    question: text,
    genre,
    ts: now - offset,
    updatedAt: now - offset,
    type: "normal"
  });
  const pickup = (uid, text, genre) => ({
    uid,
    name: "Pick Up Question",
    question: text,
    genre,
    pickup: true,
    type: "pickup",
    ts: now,
    updatedAt: now
  });

  return {
    questionIntake: {
      events: {
        evt_local: { name: "確認用イベント", createdAt: now, updatedAt: now }
      },
      schedules: {
        evt_local: {
          sch_day1: schedule(today, "1日目"),
          sch_day2: schedule(tomorrow, "2日目")
        }
      },
      tokens: {
        "tok-local-day1-0001": token("sch_day1"),
        "tok-local-day2-0001": token("sch_day2")
      },
      scheduleTokens: {
        evt_local: { sch_day1: "tok-local-day1-0001", sch_day2: "tok-local-day2-0001" }
      }
    },
    questions: {
      normal: {
        q_local_1: question("q_local_1", "tok-local-day1-0001", "ひろだい太郎", "弘大のおすすめの勉強場所はどこですか？", "学び", 3 * 60000),
        q_local_2: question("q_local_2", "tok-local-day1-0001", "りんご", "サークルはいくつ入れますか？", "活動", 2 * 60000),
        q_local_3: question("q_local_3", "tok-local-day2-0001", "雪だるま", "冬の通学で気をつけることは？", "移動・季節", 60000)
      },
      pickup: {
        p_local_1: pickup("p_local_1", "一人暮らしで大変なことは何ですか？", "暮らし"),
        p_local_2: pickup("p_local_2", "学食のおすすめメニューを教えてください。", "食・スポット")
      }
    },
    displayKeys: {
      evt_local: LOCAL.displayKey
    },
    dictionary: {
      d_local_1: { uid: "d_local_1", term: "弘大", ruby: "ひろだい", enabled: true, updatedAt: now },
      d_local_2: { uid: "d_local_2", term: "学食", ruby: "がくしょく", enabled: true, updatedAt: now }
    },
    glIntake: {
      events: {
        evt_local: {
          eventId: "evt_local",
          slug: "evt_local",
          faculties: [
            {
              faculty: "確認用学部",
              fallbackLabel: "学科",
              departmentLabel: "学科",
              unitTree: {
                label: "学科",
                placeholder: "学科を選択してください",
                allowCustom: true,
                options: [
                  { label: "確認用学科A", value: "確認用学科A" },
                  { label: "確認用学科B", value: "確認用学科B" }
                ]
              }
            }
          ],
          defaultTeams: ["1", "2"],
          schedules: {
            sch_day1: { id: "sch_day1", label: "1日目", date: localDate(today) },
            sch_day2: { id: "sch_day2", label: "2日目", date: localDate(tomorrow) }
          },
          createdAt: now,
          updatedAt: now
        }
      },
      slugIndex: { evt_local: "evt_local" },
      // 確認用のオペレーターを内部スタッフとして登録しておく（未登録だと、ログインのたびに登録のダイアログが出るため）
      applications: {
        evt_local: Object.fromEntries(
          OPERATORS.map((operator, index) => [
            `app_local_staff_${index + 1}`,
            {
              name: operator.displayName,
              email: operator.email,
              faculty: "確認用学部",
              department: "確認用学科A",
              shifts: { sch_day1: true, sch_day2: true },
              sourceType: "internal",
              eventId: "evt_local",
              slug: "evt_local",
              createdAt: now,
              updatedAt: now
            }
          ])
        )
      }
    }
  };
}
