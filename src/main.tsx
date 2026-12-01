import { Effect } from "effect";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { __bridgeInit } from "./hooks/useAppRuntime.ts";
import { appProgram } from "./runtime/AppRuntime.ts";
import { runtime } from "./runtime/runtime.ts";

runtime
	.runPromise(appProgram)
	.then(({ stateStream, intentQueue }) => {
		__bridgeInit(stateStream, intentQueue);
		const rootElement = document.getElementById("root");
		if (rootElement) {
			ReactDOM.createRoot(rootElement).render(
				<React.StrictMode>
					<App />
				</React.StrictMode>,
			);
		}
	})
	.catch((err) => {
		Effect.runFork(Effect.logError("BootFailure", err));
	});
