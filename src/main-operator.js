// main-operator.js: events の画面（operator.html）の入口。画面の全体（EventsApp.vue）をマウントする（docs/standards/vue-architecture.md）。
import { createApp } from "vue";
import EventsApp from "./components/events/EventsApp.vue";

createApp(EventsApp).mount("#operator-app");
