import { Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
}

const isMobileBrowser = () => {
	const nav = navigator as Navigator & { readonly standalone?: boolean };
	const isStandalone =
		window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
	return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) && !isStandalone;
};

export default function InstallReminder() {
	const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

	useEffect(() => {
		const onInstallable = (e: Event) => {
			e.preventDefault();
			if (isMobileBrowser()) setInstallEvent(e as BeforeInstallPromptEvent);
		};
		window.addEventListener("beforeinstallprompt", onInstallable);
		return () => window.removeEventListener("beforeinstallprompt", onInstallable);
	}, []);

	if (!installEvent) return null;

	const install = () => {
		setInstallEvent(null);
		// The browser may refuse to show its prompt; there is nothing to recover.
		installEvent.prompt().catch(() => {});
	};

	return (
		<div
			style={{
				background: "var(--text-main)",
				color: "var(--canvas)",
				padding: "0.75rem 1rem",
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: "1rem",
				fontSize: "0.875rem",
				fontWeight: "500",
				boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
				zIndex: 999,
				position: "sticky",
				top: 0,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
				<Smartphone size={20} />
				<span>Use this app for a better experience on mobile!</span>
			</div>
			<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
				<button
					type="button"
					onClick={install}
					style={{
						background: "var(--accent)",
						border: "none",
						color: "#ffffff",
						padding: "0.5rem 1rem",
						borderRadius: "0.375rem",
						cursor: "pointer",
						fontSize: "0.875rem",
						fontWeight: "bold",
					}}
				>
					Install App
				</button>
				<button
					type="button"
					onClick={() => setInstallEvent(null)}
					style={{
						background: "none",
						border: "none",
						color: "inherit",
						cursor: "pointer",
						padding: "0.25rem",
						display: "flex",
					}}
				>
					<X size={18} />
				</button>
			</div>
		</div>
	);
}
