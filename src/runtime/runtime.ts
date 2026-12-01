import { Layer, ManagedRuntime } from "effect";
import { AttendanceService } from "./services/AttendanceService";
import { AuthService } from "./services/AuthService";
import { LocalStorageService } from "./services/LocalStorageService";
import { OrgService } from "./services/OrgService";
import { SettingsService } from "./services/SettingsService";
import { SupabaseService } from "./services/SupabaseService";

export const runtime = ManagedRuntime.make(
	Layer.mergeAll(
		SupabaseService.Default,
		LocalStorageService.Default,
		AuthService.Default,
		AttendanceService.Default,
		OrgService.Default,
		SettingsService.Default,
	),
);
