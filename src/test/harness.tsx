import { act, render } from "@testing-library/react";
import { beforeAll, vi } from "vitest";

export interface FakeRequest {
	readonly method: string;
	readonly table: string;
	readonly search: URLSearchParams;
	readonly body: unknown;
}

export type FakeResponse = { readonly status: number; readonly body?: unknown };
export type Route = (req: FakeRequest) => FakeResponse | Promise<FakeResponse> | undefined;

export const USER = {
	id: "00000000-0000-0000-0000-000000000001",
	aud: "authenticated",
	role: "authenticated",
	email: "worker@example.test",
	app_metadata: {},
	user_metadata: { full_name: "Test Worker" },
	created_at: "2026-01-01T00:00:00Z",
};

export const orgRow = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
	id,
	name,
	user_id: USER.id,
	hourly_rate: 500,
	daily_hours: 8,
	tds_percentage: 10,
	color: null,
	created_at: "2026-01-01T00:00:00Z",
	updated_at: null,
	...extra,
});

const session = () => ({
	access_token: "test-access-token",
	refresh_token: "test-refresh-token",
	token_type: "bearer",
	expires_in: 3600,
	expires_at: Math.floor(Date.now() / 1000) + 3600,
	user: USER,
});

export const seedSession = () =>
	window.localStorage.setItem("sb-dummy-auth-token", JSON.stringify(session()));

export const sessionResponse = (): FakeResponse => ({ status: 200, body: session() });

/** Replaces fetch so supabase-js talks to `routes`. Unmatched requests answer 404. */
export const fakeSupabase = (...routes: Route[]) => {
	const calls: FakeRequest[] = [];
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(typeof input === "string" ? input : input.toString());
		const rawBody = init?.body;
		const req: FakeRequest = {
			method: (init?.method ?? "GET").toUpperCase(),
			table: url.pathname.replace(/^\/(rest|auth)\/v1\//, ""),
			search: url.searchParams,
			body: typeof rawBody === "string" && rawBody.length > 0 ? JSON.parse(rawBody) : undefined,
		};
		calls.push(req);
		const res = (await routes.reduce<FakeResponse | Promise<FakeResponse> | undefined>(
			(found, r) => found ?? r(req),
			undefined,
		)) ?? {
			status: 404,
			body: { message: `no fake route for ${req.method} ${req.table}`, code: "404" },
		};
		return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
			status: res.status,
			headers: { "content-type": "application/json" },
		});
	});
	vi.stubGlobal("fetch", fetchMock);
	// Clients from earlier tests in the same file would otherwise react to this test's sign-ins.
	vi.stubGlobal("BroadcastChannel", undefined);
	return {
		calls,
		count: (method: string, table: string) =>
			calls.filter((c) => c.method === method && c.table === table).length,
	};
};

export const route =
	(
		method: string,
		table: string,
		respond: (req: FakeRequest) => FakeResponse | Promise<FakeResponse>,
	): Route =>
	(req) =>
		req.method === method && req.table === table ? respond(req) : undefined;

/** Boots the app the way main.tsx does, with fresh modules, and renders it. */
// Transform the app once, so a cold cache does not count against the first test's timeout.
beforeAll(() => import("../App"), 30_000);

export const bootApp = async () => {
	vi.resetModules();
	const { runtime } = await import("../runtime/runtime");
	const { appProgram } = await import("../runtime/AppRuntime");
	const bridge = await import("../hooks/useAppRuntime");
	const { default: App } = await import("../App");
	const { stateStream, intentQueue } = await runtime.runPromise(appProgram);
	bridge.__bridgeInit(stateStream, intentQueue);
	const view = await act(async () => render(<App />));
	return { ...view, dispatch: bridge.dispatch };
};
