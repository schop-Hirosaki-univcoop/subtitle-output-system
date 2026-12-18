// sdk-database.js: Firebase SDK（firebase-database）の読み込み口です。
// SDK の URL とバージョンは scripts/shared/firebase/ の3つのファイルにだけ書きます。
// ページごとにバージョンがずれると、同じページに SDK が2つ読み込まれ、ログイン状態などが共有されなくなるためです。
// バージョンを上げるときは、sdk-app.js・sdk-auth.js・sdk-database.js の3つを同時に変えてください。
export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
