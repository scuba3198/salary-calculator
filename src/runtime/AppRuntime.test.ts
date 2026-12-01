import { Effect, Layer, Stream } from "effect";
import { beforeEach, expect, test } from "vitest";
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

beforeEach(() => window.localStorage.clear());

test("boots in dark theme by default", async () => {
	expect(await bootTheme()).toBe("dark");
});

test("boots in the theme saved on this device", async () => {
	window.localStorage.setItem("theme", JSON.stringify("light"));
	expect(await bootTheme()).toBe("light");
});
