import { Effect, Option } from "effect";
import { beforeEach, describe, expect, it } from "vitest";
import type { OrganizationId } from "../../types/app.types";
import { initialAppState } from "../AppState";
import { LocalStorageService } from "./LocalStorageService";

const TestLive = LocalStorageService.Default;
const run = <A>(eff: Effect.Effect<A, unknown, LocalStorageService>) =>
	Effect.runSync(Effect.provide(eff, TestLive));

describe("LocalStorageService", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it("saves and loads theme with a sane default", () => {
		const svc = run(LocalStorageService);
		expect(run(svc.loadTheme)).toBe("dark");
		run(svc.persistFromState({ ...initialAppState, theme: "light" }));
		expect(run(svc.loadTheme)).toBe("light");
	});

	it("saves and loads current organization id", () => {
		const svc = run(LocalStorageService);
		expect(run(svc.loadCurrentOrgId)).toEqual(Option.none());
		const orgId = "org-123" as OrganizationId;
		run(svc.persistFromState({ ...initialAppState, currentOrgId: Option.some(orgId) }));
		expect(run(svc.loadCurrentOrgId)).toEqual(Option.some(orgId));
	});

	it("reads the latest saved organization id each time", () => {
		const svc = run(LocalStorageService);
		expect(run(svc.loadLastOrgId)).toEqual(Option.none());
		const orgId = "org-123" as Parameters<typeof svc.saveLastOrgId>[0];
		run(svc.saveLastOrgId(orgId));
		expect(run(svc.loadLastOrgId)).toEqual(Option.some(orgId));
		window.localStorage.removeItem("last_org_id");
		expect(run(svc.loadLastOrgId)).toEqual(Option.none());
	});

	it("loads saved organizations back as domain values", () => {
		const svc = run(LocalStorageService);
		run(svc.persistFromState({ ...initialAppState, user: Option.none() }));
		const [org] = run(svc.loadOrganizations);
		expect(Option.isOption(org?.tds_percentage)).toBe(true);
		expect(org?.tds_percentage).toEqual(Option.some(10));
	});

	it.each([
		["missing TDS", { tds_percentage: undefined }],
		["negative rate", { hourly_rate: -1 }],
		["over 24 daily hours", { daily_hours: 25 }],
		["TDS over 100", { tds_percentage: { _tag: "Some", value: 150 } }],
	])("rejects a saved organization with %s", (_, patch) => {
		const svc = run(LocalStorageService);
		run(svc.persistFromState({ ...initialAppState, user: Option.none() }));
		const [saved] = JSON.parse(window.localStorage.getItem("organizations") ?? "[]");
		window.localStorage.setItem("organizations", JSON.stringify([{ ...saved, ...patch }]));
		const error = run(Effect.flip(svc.loadOrganizations));
		expect(error).toMatchObject({ _tag: "LocalStorageDecodeError", key: "organizations" });
	});

	it("loads a workspace saved by an earlier version", () => {
		const svc = run(LocalStorageService);
		window.localStorage.setItem(
			"organizations",
			JSON.stringify([
				{
					id: "guest",
					name: "Side Gig",
					hourly_rate: 600,
					daily_hours: 7,
					tds_percentage: { _tag: "Some", value: 5 },
					user_id: "",
					color: { _tag: "None" },
					created_at: { _tag: "Some", value: "2026-01-01T00:00:00.000Z" },
					updated_at: { _tag: "None" },
				},
			]),
		);
		expect(run(svc.loadOrganizations)).toMatchObject([
			{ id: "guest", name: "Side Gig", hourly_rate: 600, daily_hours: 7 },
		]);
	});

	it("returns a decode error for saved organizations that are not JSON", () => {
		const svc = run(LocalStorageService);
		window.localStorage.setItem("organizations", "{not-json");
		const error = run(Effect.flip(svc.loadOrganizations));
		expect(error).toMatchObject({ _tag: "LocalStorageDecodeError", key: "organizations" });
	});

	it("returns a decode error for an unknown saved theme", () => {
		const svc = run(LocalStorageService);
		window.localStorage.setItem("theme", "blue");
		const error = run(Effect.flip(svc.loadTheme));
		expect(error).toMatchObject({ _tag: "LocalStorageDecodeError", key: "theme" });
	});
});
