// main-operator.js: events の画面（operator.html）の入口。
// 先に画面の全体（EventsApp.vue）を描き、そのあとで今の動き（scripts/events/index.js）を読み込む。
// 今の動きは、読み込んだときに画面の要素を id で探すので、この順番にする（docs/standards/vue-architecture.md）。
import { createApp } from "vue";
import EventsApp from "./components/events/EventsApp.vue";

createApp(EventsApp).mount("#operator-app");
import("../scripts/events/index.js").catch((error) => console.error("events の画面を読み込めませんでした", error));
