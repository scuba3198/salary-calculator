import { Layer, ManagedRuntime } from "effect";
import { AttendanceService } from "./services/AttendanceService";
import { AuthService } from "./services/AuthService";
import { InstallService } from "./services/InstallService";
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
		InstallService.Default,
		OrgService.Default,
		SettingsService.Default,
	),
);
