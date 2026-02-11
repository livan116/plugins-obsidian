import { SyncSettings } from "settings";

// Update your uploadFile function signature:
export async function uploadFile(
	settings: SyncSettings,
	filename: string,
	hash: string,
	content: string,
	timestamp?: number
) {
	const response = await fetch(`${settings.serverUrl}/sync/upload`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			vaultId: settings.vaultId,
			filename,
			hash,
			content,
			timestamp: timestamp || Date.now(),
		}),
	});

	return await response.json();
}

// pullUpdates should already work, but ensure it sends timestamp:
export async function pullUpdates(settings: SyncSettings, files: any[]) {
	const response = await fetch(`${settings.serverUrl}/sync/pull`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			vaultId: settings.vaultId,
			files, // Should include timestamp from the plugin
		}),
	});

	return await response.json();
}