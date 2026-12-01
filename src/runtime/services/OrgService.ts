import { Effect, Option, SubscriptionRef } from "effect";
import type {
	AttendancePartial,
	DbOrganization,
	MarkedDatesMap,
	Organization,
	OrganizationId,
} from "../../types/app.types";
import { organizationFromDb } from "../../types/app.types";
import type { AppState } from "../AppState";
import { LocalStorageService } from "./LocalStorageService";
import { SupabaseService } from "./SupabaseService";

/** A workspace's marked days. Callers commit them to state together with the workspace. */
export const fetchMarkedDates = (supabase: SupabaseService, orgId: OrganizationId) =>
	supabase
		.query<AttendancePartial[]>(
			"fetchAttendance",
			supabase.client
				.from("attendance")
				.select("date_str, daily_hours")
				.eq("organization_id", orgId),
		)
		.pipe(
			Effect.map((rows) =>
				rows.reduce<MarkedDatesMap>((acc, row) => {
					if (row.date_str) acc[row.date_str] = row.daily_hours ?? 8;
					return acc;
				}, {}),
			),
		);

export class OrgService extends Effect.Service<OrgService>()("OrgService", {
	dependencies: [SupabaseService.Default, LocalStorageService.Default],
	effect: Effect.gen(function* () {
		const supabase = yield* SupabaseService;
		const localStorageService = yield* LocalStorageService;

		const addOrganization = Effect.fn("OrgService.addOrganization")(function* (
			name: string,
			stateRef: SubscriptionRef.SubscriptionRef<AppState>,
		) {
			const state = yield* SubscriptionRef.get(stateRef);
			const currentOrgId = Option.getOrUndefined(state.currentOrgId);
			if (Option.isNone(state.user) || currentOrgId === "guest" || !currentOrgId) return;

			const newOrgRow = yield* supabase.query<DbOrganization>(
				"addOrg",
				supabase.client
					.from("organizations")
					.insert({
						user_id: state.user.value.id,
						name,
						hourly_rate: 0,
						daily_hours: 8,
						tds_percentage: null,
					})
					.select()
					.single(),
			);
			const newOrg = organizationFromDb(newOrgRow);

			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				organizations: [...s.organizations, newOrg],
				currentOrgId: Option.some(newOrg.id),
				markedDates: {},
			}));
			yield* localStorageService.saveLastOrgId(newOrg.id).pipe(
				Effect.catchTags({
					LocalStorageUnavailableError: () => Effect.void,
				}),
			);
		});

		const stopSyncing = (stateRef: SubscriptionRef.SubscriptionRef<AppState>) =>
			SubscriptionRef.update(stateRef, (s) => ({ ...s, isSyncing: false }));

		const switchOrganization = Effect.fn("OrgService.switchOrganization")(function* (
			orgId: OrganizationId,
			stateRef: SubscriptionRef.SubscriptionRef<AppState>,
		) {
			const state = yield* SubscriptionRef.get(stateRef);
			if (Option.getOrUndefined(state.currentOrgId) === orgId) return;

			// Load the days before switching, so a failed load leaves the current workspace on screen.
			const signedIn = Option.isSome(state.user) && orgId !== "guest";
			if (signedIn) yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, isSyncing: true }));
			const markedDates = signedIn
				? yield* fetchMarkedDates(supabase, orgId).pipe(
						Effect.tapError(() => stopSyncing(stateRef)),
					)
				: {};
			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				currentOrgId: Option.some(orgId),
				markedDates,
				isSyncing: false,
			}));
			yield* localStorageService.saveLastOrgId(orgId).pipe(
				Effect.catchTags({
					LocalStorageUnavailableError: () => Effect.void,
				}),
			);
		});

		const deleteOrganization = Effect.fn("OrgService.deleteOrganization")(function* (
			id: OrganizationId,
			stateRef: SubscriptionRef.SubscriptionRef<AppState>,
		) {
			const state = yield* SubscriptionRef.get(stateRef);
			const currentOrgId = Option.getOrUndefined(state.currentOrgId);
			if (Option.isNone(state.user) || currentOrgId === "guest" || !currentOrgId) return;

			// Deleting the current workspace moves to the next one. Load its days first, so a
			// failed load deletes nothing and leaves the current workspace on screen.
			const nextId =
				currentOrgId === id ? state.organizations.find((o) => o.id !== id)?.id : undefined;
			yield* SubscriptionRef.update(stateRef, (s) => ({ ...s, isSyncing: true }));
			const nextDates = nextId
				? yield* fetchMarkedDates(supabase, nextId).pipe(
						Effect.tapError(() => stopSyncing(stateRef)),
					)
				: undefined;

			yield* supabase
				.query("deleteOrg", supabase.client.from("organizations").delete().eq("id", id))
				.pipe(Effect.tapError(() => stopSyncing(stateRef)));

			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				organizations: s.organizations.filter((o) => o.id !== id),
				...(nextId && { currentOrgId: Option.some(nextId), markedDates: nextDates ?? {} }),
				isSyncing: false,
			}));
			if (nextId) {
				yield* localStorageService.saveLastOrgId(nextId).pipe(
					Effect.catchTags({
						LocalStorageUnavailableError: () => Effect.void,
					}),
				);
			}
		});

		const updateOrganization = Effect.fn("OrgService.updateOrganization")(function* (
			id: OrganizationId,
			updates: Partial<Organization>,
			stateRef: SubscriptionRef.SubscriptionRef<AppState>,
		) {
			const state = yield* SubscriptionRef.get(stateRef);
			const currentOrgId = Option.getOrUndefined(state.currentOrgId);

			yield* SubscriptionRef.update(stateRef, (s) => ({
				...s,
				organizations: s.organizations.map((o) => (o.id === id ? { ...o, ...updates } : o)),
			}));

			if (Option.isNone(state.user) || currentOrgId === "guest" || !currentOrgId) return;

			const dbUpdates: Partial<DbOrganization> = {};
			if (updates.name !== undefined) dbUpdates.name = updates.name;
			if (updates.hourly_rate !== undefined) dbUpdates.hourly_rate = updates.hourly_rate;
			if (updates.daily_hours !== undefined) dbUpdates.daily_hours = updates.daily_hours;
			if (updates.tds_percentage !== undefined) {
				dbUpdates.tds_percentage = Option.match(updates.tds_percentage, {
					onNone: () => null,
					onSome: (n) => n,
				});
			}

			yield* supabase.query(
				"updateOrg",
				supabase.client.from("organizations").update(dbUpdates).eq("id", id),
			);
		});

		return { addOrganization, switchOrganization, deleteOrganization, updateOrganization };
	}),
}) {}
