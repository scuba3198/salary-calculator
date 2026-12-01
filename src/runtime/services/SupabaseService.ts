import { createClient } from "@supabase/supabase-js";
import { Config, ConfigProvider, Effect } from "effect";
import { SupabaseNetworkError, SupabaseQueryError } from "../../errors";
import type { Database } from "../../types/database.types";

type QueryResult<T> = PromiseLike<{
	data: T | null;
	error: { message: string; code?: string } | null;
}>;

export class SupabaseService extends Effect.Service<SupabaseService>()("SupabaseService", {
	effect: Effect.gen(function* () {
		const { url, anonKey } = yield* Config.all({
			url: Config.nonEmptyString("VITE_SUPABASE_URL"),
			anonKey: Config.nonEmptyString("VITE_SUPABASE_ANON_KEY"),
		}).pipe(Effect.withConfigProvider(ConfigProvider.fromJson(import.meta.env)));

		const client = createClient<Database>(url, anonKey, {
			auth: { persistSession: true, autoRefreshToken: true },
		});

		const query = <T>(operation: string, q: QueryResult<T>) =>
			Effect.tryPromise({
				try: () => Promise.resolve(q),
				catch: (e) =>
					new SupabaseNetworkError({
						operation,
						message: e instanceof Error ? e.message : "Network error or unexpected failure",
					}),
			}).pipe(
				Effect.flatMap(({ data, error }) =>
					error
						? Effect.fail(
								new SupabaseQueryError({
									operation,
									message: error.message || "Unknown error",
									code: error.code || "UNKNOWN",
								}),
							)
						: Effect.succeed(data as T),
				),
			);

		return { client, query };
	}),
}) {}
