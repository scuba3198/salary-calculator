import type { User } from "@supabase/supabase-js";
import { Effect, Fiber, Option, pipe, Ref, SubscriptionRef } from "effect";
import type {
	DbOrganization,
	MarkedDatesMap,
	Organization,
	OrganizationId,
	Theme,
} from "../../types/app.types";
import { organizationFromDb } from "../../types/app.types";
import { type AppState, guestOrganization } from "../AppState";
import type { AuthService } from "../services/AuthService";
import { LocalStorageService } from "../services/LocalStorageService";
import type { SupabaseService } from "../services/SupabaseService";

/** The account whose data is loaded or loading. A failed load clears it. */
export type AccountLoad = {
	readonly userId: string;
	readonly fiber: Fiber.RuntimeFiber<void, unknown>;
} | null;

export const handleAuthChanged = (
	user: User | null,
	stateRef: SubscriptionRef.SubscriptionRef<AppState>,
	accountRef: Ref.Ref<AccountLoad>,
	supabase: SupabaseService,
) =>
	Effect.gen(function* () {
		// supabase-js reports the same user again on startup, token refresh and tab focus.
		// Reload only when that user's data is not already loaded or loading; a failed load retries.
		const account = yield* Ref.get(accountRef);
		if (user && account?.userId === user.id) {
			yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, user: Option.some(user) }));
			return;
		}

		if (account) yield* Fiber.interrupt(account.fiber);
		yield* Ref.set(accountRef, null);

		if (!user) {
			// Guest Mode - load guest state from LocalStorageService
			const storage = yield* LocalStorageService;
			const savedOrgs = yield* storage.loadOrganizations.pipe(
				Effect.catchTags({
					LocalStorageDecodeError: () => Effect.succeed<Organization[]>([]),
					LocalStorageUnavailableError: () => Effect.succeed<Organization[]>([]),
				}),
			);
			const storedCurrentOrgId = yield* storage.loadCurrentOrgId.pipe(
				Effect.catchTags({
					LocalStorageUnavailableError: () => Effect.succeed(Option.none<OrganizationId>()),
				}),
			);

			yield* SubscriptionRef.update(stateRef, (s) => {
				const organizations = savedOrgs.length > 0 ? savedOrgs : [guestOrganization];

				const currentOrgId =
					Option.isSome(storedCurrentOrgId) &&
					organizations.some((o) => o.id === storedCurrentOrgId.value)
						? storedCurrentOrgId
						: Option.some("guest" as OrganizationId);

				return {
					...s,
					user: Option.none(),
					loadingAuth: false,
					organizations,
					currentOrgId,
					markedDates: {},
				};
			});
		} else {
			// Authenticated Mode
			// Clear the guest workspaces first, so a failed load never leaves them standing in for the account's.
			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				user: Option.some(user),
				organizations: [],
				currentOrgId: Option.none(),
				markedDates: {},
				isSyncing: true,
				loadingAuth: true,
			}));

			const failedToLoad = (message: string) =>
				Ref.set(accountRef, null).pipe(
					Effect.zipRight(
						SubscriptionRef.update(stateRef, (s) => ({
							...s,
							globalAlert: Option.some(`Couldn't load your workspaces: ${message}`),
						})),
					),
				);

			// The load fails only after a network round trip, so the ref below is set before it can clear it.
			const fiber = yield* pipe(
				loadUserData(user.id, stateRef, supabase),
				Effect.catchTags({
					SupabaseNetworkError: (e) => failedToLoad(e.message),
					SupabaseQueryError: (e) => failedToLoad(e.message),
				}),
				Effect.ensuring(
					SubscriptionRef.update(stateRef, (s) => ({
						...s,
						isSyncing: false,
						loadingAuth: false,
					})),
				),
				Effect.interruptible,
				Effect.fork,
			);
			yield* Ref.set(accountRef, { userId: user.id, fiber });
		}
	});

const loadUserData = (
	userId: string,
	stateRef: SubscriptionRef.SubscriptionRef<AppState>,
	supabase: SupabaseService,
) =>
	Effect.gen(function* () {
		// Fetch Orgs
		const orgRows = yield* supabase.query<DbOrganization[]>(
			"fetchOrgs",
			supabase.client
				.from("organizations")
				.select("*")
				.eq("user_id", userId)
				.order("created_at", { ascending: true }),
		);
		const orgs = orgRows.map(organizationFromDb);

		const storage = yield* LocalStorageService;
		const savedIdOption = yield* storage.loadLastOrgId.pipe(
			Effect.catchTags({
				LocalStorageUnavailableError: () => Effect.succeed(Option.none<OrganizationId>()),
			}),
		);
		const savedId = Option.getOrUndefined(savedIdOption);
		const activeId =
			orgs.find((o) => o.id === (savedId as OrganizationId | null))?.id ?? orgs[0]?.id ?? null;
		const activeIdOption = Option.fromNullable(activeId);

		const { finalOrgs, finalActiveId } = yield* orgs.length === 0
			? Effect.gen(function* () {
					const newOrgRow = yield* supabase.query<DbOrganization>(
						"createInitialOrg",
						supabase.client
							.from("organizations")
							.insert({
								user_id: userId,
								name: "Primary Job",
								hourly_rate: 0,
								daily_hours: 8,
								tds_percentage: null,
							})
							.select()
							.single(),
					);
					const newOrg = organizationFromDb(newOrgRow);
					return { finalOrgs: [newOrg], finalActiveId: Option.some(newOrg.id) };
				})
			: Effect.succeed({ finalOrgs: orgs, finalActiveId: activeIdOption });

		yield* SubscriptionRef.update(stateRef, (s) => ({
			...s,
			organizations: finalOrgs,
			currentOrgId: finalActiveId,
		}));

		if (Option.isSome(finalActiveId)) {
			yield* storage.saveLastOrgId(finalActiveId.value).pipe(
				Effect.catchTags({
					LocalStorageUnavailableError: () => Effect.void,
				}),
			);

			// Fetch Attendance
			const attendance = yield* supabase.query<import("../../types/app.types").AttendancePartial[]>(
				"fetchAttendance",
				supabase.client
					.from("attendance")
					.select("date_str, daily_hours")
					.eq("organization_id", finalActiveId.value),
			);

			const remoteDates = attendance.reduce<MarkedDatesMap>((acc, row) => {
				if (row.date_str) {
					acc[row.date_str] = row.daily_hours ?? 8;
				}
				return acc;
			}, {});

			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				markedDates: remoteDates,
			}));
		}

		// Theme
		const settings = yield* supabase
			.query<{ theme: string | null }>(
				"fetchSettings",
				supabase.client.from("user_settings").select("theme").eq("user_id", userId).single(),
			)
			.pipe(
				Effect.catchTags({
					SupabaseNetworkError: () => Effect.succeed({ theme: null }),
					SupabaseQueryError: () => Effect.succeed({ theme: null }),
				}),
			);

		if (settings?.theme) {
			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				theme: settings.theme as Theme,
			}));
		}
	});

export const handleLogin = (
	email: string,
	password: string,
	auth: AuthService,
	stateRef: SubscriptionRef.SubscriptionRef<AppState>,
) =>
	Effect.gen(function* () {
		yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, loadingAuth: true }));
		yield* auth.signIn(email, password).pipe(
			Effect.catchTag("AuthSignInError", (err) =>
				SubscriptionRef.update(stateRef, (s) => ({
					...s,
					globalAlert: Option.some(err.message),
					loadingAuth: false,
				})),
			),
		);
	});

export const handleSignUp = (
	email: string,
	password: string,
	fullName: string,
	auth: AuthService,
	stateRef: SubscriptionRef.SubscriptionRef<AppState>,
) =>
	Effect.gen(function* () {
		yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, loadingAuth: true }));
		yield* auth.signUp(email, password, fullName).pipe(
			// Without a session no auth event follows, so nothing else would end the loading state.
			Effect.flatMap(({ signedIn }) =>
				signedIn
					? Effect.void
					: SubscriptionRef.update(stateRef, (s) => ({
							...s,
							globalAlert: Option.some("Check your email to confirm your account, then log in."),
							loadingAuth: false,
						})),
			),
			Effect.catchTag("AuthSignUpError", (err) =>
				SubscriptionRef.update(stateRef, (s) => ({
					...s,
					globalAlert: Option.some(err.message),
					loadingAuth: false,
				})),
			),
		);
	});
