import "./styles.css";
import { render } from "@solidjs/web";

import { App } from "./App.tsx";

const root = document.querySelector("#root");
if (root) render(() => <App />, root);
