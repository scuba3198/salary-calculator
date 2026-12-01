import { Effect, Layer, Option, Queue, Stream } from "effect";
import { beforeEach, expect, test } from "vitest";
import { SupabaseQueryError } from "../errors";
import { appProgram } from "./AppRuntime";
import { AttendanceService } from "./services/AttendanceService";
import { AuthService } from "./services/AuthService";
import { InstallService } from "./services/InstallService";
import { LocalStorageService } from "./services/LocalStorageService";
import { OrgService } from "./services/OrgService";
import { SettingsService } from "./services/SettingsService";
import { SupabaseService } from "./services/SupabaseService";

const bootTheme = () =>
	Effect.gen(function* () {
		const { stateStream } = yield* appProgram;
		const [first] = yield* Stream.runCollect(Stream.take(stateStream, 1));
		return first?.theme;
	}).pipe(
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(
				LocalStorageService.Default,
				Layer.succeed(AuthService, { authChanges: Stream.never } as unknown as AuthService),
				Layer.succeed(InstallService, { installEvents: Stream.never } as unknown as InstallService),
				Layer.succeed(SupabaseService, {} as SupabaseService),
				Layer.succeed(OrgService, {} as OrgService),
				Layer.succeed(AttendanceService, {} as AttendanceService),
				Layer.succeed(SettingsService, {} as SettingsService),
			),
		),
		Effect.runPromise,
	);

const afterFailedSave = (failure: Effect.Effect<void, SupabaseQueryError>) =>
	Effect.gen(function* () {
		const { stateStream, intentQueue } = yield* appProgram;
		yield* Queue.offer(intentQueue, { _tag: "SetHourlyRate", value: 750 });
		yield* Queue.offer(intentQueue, { _tag: "ToggleTheme" });
		return yield* stateStream.pipe(
			Stream.filter((s) => s.theme === "light"),
			Stream.runHead,
			Effect.timeout("1 second"),
		);
	}).pipe(
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(
				LocalStorageService.Default,
				Layer.succeed(AuthService, { authChanges: Stream.never } as unknown as AuthService),
				Layer.succeed(InstallService, { installEvents: Stream.never } as unknown as InstallService),
				Layer.succeed(SupabaseService, {} as SupabaseService),
				Layer.succeed(OrgService, {} as OrgService),
				Layer.succeed(AttendanceService, {} as AttendanceService),
				Layer.succeed(SettingsService, {
					setHourlyRate: () => failure,
				} as unknown as SettingsService),
			),
		),
		Effect.runPromise,
	);

beforeEach(() => window.localStorage.clear());

test("keeps handling intents after a save fails, and says the save failed", async () => {
	const state = await afterFailedSave(
		Effect.fail(
			new SupabaseQueryError({ operation: "updateHourlyRate", message: "offline", code: "X" }),
		),
	);
	expect(Option.map(state, (s) => s.theme)).toEqual(Option.some("light"));
	expect(Option.flatMap(state, (s) => s.globalAlert)).toEqual(
		Option.some("Couldn't sync with the server: offline"),
	);
});

test("keeps handling intents after a handler throws", async () => {
	const state = await afterFailedSave(Effect.die(new Error("boom")));
	expect(Option.map(state, (s) => s.theme)).toEqual(Option.some("light"));
});

test("boots in dark theme by default", async () => {
	expect(await bootTheme()).toBe("dark");
});

test("boots in the theme saved on this device", async () => {
	window.localStorage.setItem("theme", JSON.stringify("light"));
	expect(await bootTheme()).toBe("light");
});
