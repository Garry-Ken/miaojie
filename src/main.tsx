import React from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";
import OverlayApp from "./modes/overlay/OverlayApp";
import MainApp from "./modes/main/MainApp";
import PinApp from "./modes/pin/PinApp";

const params = new URLSearchParams(location.search);
const mode = params.get("mode") ?? "main";
document.body.dataset.mode = mode;

const App =
  mode === "overlay" ? OverlayApp : mode === "pin" ? PinApp : MainApp;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
