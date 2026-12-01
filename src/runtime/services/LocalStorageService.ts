import { Effect, Option, type ParseResult, Schema } from "effect";
import { LocalStorageDecodeError, LocalStorageUnavailableError } from "../../errors";
import { Organization, type OrganizationId } from "../../types/app.types";
import type { AppState } from "../AppState";

const THEME_KEY = "theme";
const CURRENT_ORG_ID_KEY = "currentOrgId";
const ORGANIZATIONS_KEY = "organizations";
const LAST_ORG_ID_KEY = "last_org_id";

const Theme = Schema.Literal("dark", "light");
const Organizations = Schema.Array(Organization);

const storage = <A>(use: (s: Storage) => A) =>
	Effect.try({
		try: () => use(window.localStorage),
		catch: (e) => new LocalStorageUnavailableError({ message: String(e) }),
	});

const decodeError = (key: string) => (e: ParseResult.ParseError) =>
	Effect.fail(new LocalStorageDecodeError({ key, message: e.message }));

const loadId = (key: string) =>
	storage((s) => Option.fromNullable(s.getItem(key) || null) as Option.Option<OrganizationId>);

export class LocalStorageService extends Effect.Service<LocalStorageService>()(
	"LocalStorageService",
	{
		succeed: {
			loadTheme: Effect.gen(function* () {
				const raw = yield* storage((s) => s.getItem(THEME_KEY));
				if (!raw) return "dark" as const;
				const parsed: unknown = yield* Effect.try({
					try: () => JSON.parse(raw),
					catch: () => raw,
				}).pipe(Effect.merge);
				return yield* Schema.decodeUnknown(Theme)(parsed).pipe(
					Effect.catchTag("ParseError", decodeError(THEME_KEY)),
				);
			}),

			loadCurrentOrgId: loadId(CURRENT_ORG_ID_KEY),
			loadLastOrgId: loadId(LAST_ORG_ID_KEY),

			saveLastOrgId: (id: OrganizationId) => storage((s) => s.setItem(LAST_ORG_ID_KEY, id)),

			loadOrganizations: Effect.gen(function* () {
				const raw = yield* storage((s) => s.getItem(ORGANIZATIONS_KEY));
				if (!raw) return [];
				return yield* Effect.try({
					try: (): unknown => JSON.parse(raw),
					catch: (e) => new LocalStorageDecodeError({ key: ORGANIZATIONS_KEY, message: String(e) }),
				}).pipe(
					Effect.flatMap(Schema.decodeUnknown(Organizations)),
					Effect.catchTag("ParseError", decodeError(ORGANIZATIONS_KEY)),
				);
			}),

			persistFromState: (state: AppState) =>
				Effect.gen(function* () {
					yield* storage((s) => s.setItem(THEME_KEY, JSON.stringify(state.theme)));
					if (Option.isSome(state.currentOrgId)) {
						const id = state.currentOrgId.value;
						yield* storage((s) => s.setItem(CURRENT_ORG_ID_KEY, id));
					}
					if (Option.isNone(state.user)) {
						const orgs = yield* Schema.encode(Organizations)(state.organizations).pipe(
							Effect.catchTag("ParseError", decodeError(ORGANIZATIONS_KEY)),
						);
						yield* storage((s) => s.setItem(ORGANIZATIONS_KEY, JSON.stringify(orgs)));
					}
				}),
		},
	},
) {}
