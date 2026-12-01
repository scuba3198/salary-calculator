import { Effect, Layer, SubscriptionRef } from "effect";
import { expect, test } from "vitest";
import { type AppState, initialAppState } from "../AppState";
import { AttendanceService } from "./AttendanceService";
import { SupabaseService } from "./SupabaseService";

const toggleTwice = (dailyHours: number) =>
	Effect.gen(function* () {
		const attendance = yield* AttendanceService;
		const stateRef = yield* SubscriptionRef.make<AppState>({
			...initialAppState,
			organizations: initialAppState.organizations.map((o) => ({ ...o, daily_hours: dailyHours })),
		});
		yield* attendance.toggleDate(2081, 0, 1, stateRef);
		const afterFirst = (yield* SubscriptionRef.get(stateRef)).markedDates;
		yield* attendance.toggleDate(2081, 0, 1, stateRef);
		const afterSecond = (yield* SubscriptionRef.get(stateRef)).markedDates;
		return { afterFirst, afterSecond };
	}).pipe(
		Effect.provide(
			AttendanceService.DefaultWithoutDependencies.pipe(
				Layer.provide(Layer.succeed(SupabaseService, {} as SupabaseService)),
			),
		),
		Effect.runPromise,
	);

test("toggling a day twice marks then unmarks it", async () => {
	const { afterFirst, afterSecond } = await toggleTwice(8);
	expect(afterFirst).toEqual({ "2081-1-1": 8 });
	expect(afterSecond).toEqual({});
});

test("toggling a day twice unmarks it even when daily hours are 0", async () => {
	const { afterFirst, afterSecond } = await toggleTwice(0);
	expect(afterFirst).toEqual({ "2081-1-1": 0 });
	expect(afterSecond).toEqual({});
});
