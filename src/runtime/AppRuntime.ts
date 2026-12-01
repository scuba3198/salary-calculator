import { Effect, type Fiber, Option, Queue, Ref, Schedule, Stream, SubscriptionRef } from "effect";
import type { Theme } from "../types/app.types";
import { getCurrentDate } from "../utils/nepali-calendar";
import type { AppIntent } from "./AppIntent";
import { type AppState, initialAppState } from "./AppState";
import {
	handleAuthChanged,
	handleForceLogout,
	handleLogin,
	handleSignUp,
} from "./handlers/authHandlers";
import { AttendanceService } from "./services/AttendanceService";
import { AuthService } from "./services/AuthService";
import { type BeforeInstallPromptEvent, InstallService } from "./services/InstallService";
import { LocalStorageService } from "./services/LocalStorageService";
import { OrgService } from "./services/OrgService";
import { SettingsService } from "./services/SettingsService";
import { SupabaseService } from "./services/SupabaseService";

let deferredPrompt: BeforeInstallPromptEvent | null = null;

export const appProgram = Effect.gen(function* () {
	const supabase = yield* SupabaseService;
	const auth = yield* AuthService;
	const installService = yield* InstallService;
	const orgs = yield* OrgService;
	const attendance = yield* AttendanceService;
	const settings = yield* SettingsService;
	const localStorageService = yield* LocalStorageService;
	const theme = yield* localStorageService.loadTheme.pipe(
		Effect.catchTags({
			LocalStorageDecodeError: () => Effect.succeed<Theme>("dark"),
			LocalStorageUnavailableError: () => Effect.succeed<Theme>("dark"),
		}),
	);
	const stateRef = yield* SubscriptionRef.make<AppState>({ ...initialAppState, theme });
	const intentQueue = yield* Queue.unbounded<AppIntent>();
	const syncFiberRef = yield* Ref.make<Fiber.RuntimeFiber<void, unknown> | null>(null);

	// 1. Auth Stream → Intent Queue
	yield* auth.authChanges.pipe(
		Stream.tap(({ user }) => Queue.offer(intentQueue, { _tag: "AuthChanged", user })),
		Stream.runDrain,
		Effect.interruptible,
		Effect.forkDaemon,
	);

	// 2. Persistence Stream (watches state, writes to localStorage via LocalStorageService)
	yield* stateRef.changes.pipe(
		Stream.tap((state) =>
			Effect.gen(function* () {
				yield* localStorageService.persistFromState(state).pipe(
					Effect.catchTags({
						LocalStorageDecodeError: () => Effect.void,
						LocalStorageUnavailableError: () => Effect.void,
					}),
				);
				yield* Effect.sync(() => {
					document.documentElement.setAttribute("data-theme", state.theme);
				});
			}),
		),
		Stream.runDrain,
		Effect.forkDaemon,
	);

	// 3. Clock tick (updates currentDate every 60s)
	yield* Effect.repeat(
		Effect.gen(function* () {
			const now = getCurrentDate();
			yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, currentDate: now }));
		}),
		Schedule.spaced("60 seconds"),
	).pipe(Effect.forkDaemon);

	// 4. Install Prompt Stream
	yield* installService.installEvents.pipe(
		Stream.tap((event) =>
			Effect.gen(function* () {
				const shouldShow = yield* Effect.sync(() => {
					deferredPrompt = event;
					const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
					const nav = navigator as Navigator & { readonly standalone?: boolean };
					const isStandalone =
						window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
					return isMobile && !isStandalone;
				});

				if (shouldShow) {
					yield* Queue.offer(intentQueue, { _tag: "SetInstallPromptVisible", visible: true });
				}
			}),
		),
		Stream.runDrain,
		Effect.forkDaemon,
	);

	const showAlert = (message: string) =>
		SubscriptionRef.update(stateRef, (s) => ({ ...s, globalAlert: Option.some(message) }));

	// 5. Main Intent Loop
	const handleIntent = (intent: AppIntent) =>
		Effect.gen(function* () {
			switch (intent._tag) {
				case "AuthChanged":
					yield* handleAuthChanged(intent.user, stateRef, syncFiberRef, supabase);
					break;
				case "ForceLogout":
					yield* handleForceLogout(auth);
					break;
				case "SubmitLogin":
					yield* handleLogin(intent.email, intent.password, auth, stateRef);
					break;
				case "SubmitSignUp":
					yield* handleSignUp(intent.email, intent.password, intent.fullName, auth, stateRef);
					break;
				case "ToggleTheme":
					yield* SubscriptionRef.update(stateRef, (s) => ({
						...s,
						theme: (s.theme === "dark" ? "light" : "dark") as Theme,
					}));
					break;
				case "SetViewYear":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, viewYear: intent.year }));
					break;
				case "SetViewMonth":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, viewMonth: intent.month }));
					break;
				case "ToggleDate":
					yield* attendance.toggleDate(intent.year, intent.month, intent.day, stateRef);
					break;
				case "AddOrganization":
					yield* orgs.addOrganization(intent.name, stateRef);
					break;
				case "SwitchOrganization":
					yield* orgs.switchOrganization(intent.orgId, stateRef);
					break;
				case "UpdateOrganization":
					yield* orgs.updateOrganization(intent.id, intent.updates, stateRef);
					break;
				case "DeleteOrganization":
					yield* orgs.deleteOrganization(intent.id, stateRef);
					break;
				case "SetHourlyRate":
					yield* settings.setHourlyRate(intent.value, stateRef);
					break;
				case "SetDailyHours":
					yield* settings.setDailyHours(intent.value, stateRef);
					break;
				case "SetTdsPercentage":
					yield* settings.setTdsPercentage(intent.value, stateRef);
					break;
				case "RequestReset":
					yield* SubscriptionRef.update(stateRef, (s) => ({
						...s,
						globalConfirm: Option.some({
							message: "Are you sure you want to clear all data for this organization?",
							intentOnConfirm: { _tag: "ConfirmAction" } as const,
						}),
					}));
					break;
				case "ConfirmAction":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, globalConfirm: Option.none() }));
					yield* attendance.resetData(stateRef);
					break;
				case "DismissAlert":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, globalAlert: Option.none() }));
					break;
				case "ShowAlert":
					yield* SubscriptionRef.update(stateRef, (s) => ({
						...s,
						globalAlert: Option.some(intent.message),
					}));
					break;
				case "DismissConfirm":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, globalConfirm: Option.none() }));
					break;
				case "PromptInstall":
					if (deferredPrompt) {
						yield* installService.showPrompt(deferredPrompt);
						deferredPrompt = null;
						yield* SubscriptionRef.update(stateRef, (s) => ({
							...s,
							isInstallPromptVisible: false,
						}));
					} else {
						yield* SubscriptionRef.update(stateRef, (s) => ({
							...s,
							isInstallPromptVisible: false,
							globalAlert: Option.some(
								"To install: Tap the browser menu (usually three dots or share icon) and select 'Install app' or 'Add to Home Screen'.",
							),
						}));
					}
					break;
				case "SetInstallPromptVisible":
					yield* SubscriptionRef.update(stateRef, (s) => ({
						...s,
						isInstallPromptVisible: intent.visible,
					}));
					break;
				case "DismissInstallPrompt":
					yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, isInstallPromptVisible: false }));
					break;
				default:
					break;
			}
		});

	// A failed intent must not end the loop, or every later dispatch is ignored.
	const processIntentLoop: Effect.Effect<never, never, LocalStorageService> = Effect.forever(
		Queue.take(intentQueue).pipe(
			Effect.flatMap((intent) =>
				handleIntent(intent).pipe(
					Effect.catchTags({
						SupabaseNetworkError: (e) => showAlert(`Couldn't sync with the server: ${e.message}`),
						SupabaseQueryError: (e) => showAlert(`Couldn't sync with the server: ${e.message}`),
						AuthSignOutError: (e) => showAlert(`Couldn't log out: ${e.message}`),
					}),
					Effect.catchAllDefect((defect) =>
						Effect.logError("IntentFailed", intent._tag, defect).pipe(
							Effect.zipRight(showAlert("Something went wrong. Please try again.")),
						),
					),
				),
			),
		),
	);

	yield* Effect.forkDaemon(processIntentLoop);

	return {
		stateStream: stateRef.changes,
		intentQueue,
	};
});
