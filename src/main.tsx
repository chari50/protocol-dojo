import { render } from "preact";
import { createLogStore } from "./core/log";
import { App } from "./ui/shell/App";
import { applyTheme, readTheme } from "./ui/theme/theme";
import "./ui/theme/fonts";
import "./ui/theme/tokens.css";
import "./ui/theme/base.css";
import "./ui/unit/views";

applyTheme(readTheme());
const root = document.getElementById("app");
if (root) render(<App store={createLogStore()} />, root);
