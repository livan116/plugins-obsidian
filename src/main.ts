import { App, Notice, Plugin, TFile, debounce } from "obsidian";

import { generateHash } from "./hash";
import { uploadFile, pullUpdates } from "./api";
import { SyncSettings, DEFAULT_SETTINGS, SyncSettingTab } from "./settings";

export default class SimpleSyncPlugin extends Plugin {
	settings: SyncSettings = DEFAULT_SETTINGS;
	private syncInProgress = false;
	private autoSyncInterval: number | null = null;
	private pendingChanges = new Set<string>();

	async onload() {
		console.log("\n═══════════════════════════════════════");
		console.log("🔌 SYNC PLUGIN LOADED");
		console.log("═══════════════════════════════════════");

		await this.loadSettings();

		// Auto-generate vault ID if not set
		if (!this.settings.vaultId) {
			this.settings.vaultId = this.generateVaultId();
			await this.saveSettings();
			console.log("🆔 Generated NEW Vault ID:", this.settings.vaultId);
		} else {
			console.log("🆔 Using EXISTING Vault ID:", this.settings.vaultId);
		}

		console.log("🌐 Server URL:", this.settings.serverUrl);
		console.log("⏱️  Auto-sync interval:", this.settings.autoSyncInterval, "seconds");
		console.log("═══════════════════════════════════════\n");

		this.addSettingTab(new SyncSettingTab(this.app, this));

		// Debounced upload - uploads 2 seconds after last edit
		const debouncedUpload = debounce(
			async (file: TFile) => {
				await this.uploadSingleFile(file);
				console.log("⚡ Quick-uploaded:", file.path);
			},
			2000, // Wait 2 seconds after last edit
			true
		);

		// Listen for file modifications
		this.registerEvent(
			this.app.vault.on("modify", async (file) => {
				if (file instanceof TFile && file.extension === "md") {
					console.log("📝 File modified:", file.path);
					this.pendingChanges.add(file.path);
					
					// Quick upload after 2 seconds of no changes
					await debouncedUpload(file);
				}
			}),
		);

		// Listen for file creation
		this.registerEvent(
			this.app.vault.on("create", async (file) => {
				if (file instanceof TFile && file.extension === "md") {
					console.log("➕ File created:", file.path);
					this.pendingChanges.add(file.path);
					await this.uploadSingleFile(file);
				}
			}),
		);

		// Listen for file deletion
		this.registerEvent(
			this.app.vault.on("delete", async (file) => {
				if (file instanceof TFile && file.extension === "md") {
					console.log("🗑️  File deleted:", file.path);
					// TODO: Implement deletion sync
				}
			}),
		);

		// Start auto-sync background process
		this.startAutoSync();

		// Manual sync command
		this.addCommand({
			id: "sync-vault",
			name: "Sync Vault Now",
			callback: async () => {
				await this.fullSync();
			},
		});

		// Toggle auto-sync command
		this.addCommand({
			id: "toggle-auto-sync",
			name: "Toggle Auto-Sync",
			callback: async () => {
				this.settings.autoSyncEnabled = !this.settings.autoSyncEnabled;
				await this.saveSettings();
				
				if (this.settings.autoSyncEnabled) {
					this.startAutoSync();
					new Notice("✅ Auto-sync enabled");
				} else {
					this.stopAutoSync();
					new Notice("⏸️ Auto-sync disabled");
				}
			},
		});

		new Notice("Sync Loaded - Auto-sync: " + (this.settings.autoSyncEnabled ? "ON" : "OFF"));
	}

	generateVaultId(): string {
		return "vault-" + Math.random().toString(36).substring(2, 15);
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData(),
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	startAutoSync() {
		if (!this.settings.autoSyncEnabled) {
			console.log("⏸️ Auto-sync is disabled");
			return;
		}

		this.stopAutoSync(); // Clear any existing interval

		const intervalMs = this.settings.autoSyncInterval * 1000;
		
		console.log(`🔄 Starting auto-sync every ${this.settings.autoSyncInterval}s`);

		this.autoSyncInterval = window.setInterval(async () => {
			if (!this.syncInProgress) {
				console.log("\n⏰ Auto-sync triggered");
				await this.backgroundSync();
			}
		}, intervalMs);

		this.registerInterval(this.autoSyncInterval);
	}

	stopAutoSync() {
		if (this.autoSyncInterval) {
			window.clearInterval(this.autoSyncInterval);
			this.autoSyncInterval = null;
			console.log("⏹️ Auto-sync stopped");
		}
	}

	async backgroundSync() {
		// Silent sync in background - only pull updates
		try {
			await this.pullAll(true); // true = silent mode
			
			if (this.pendingChanges.size > 0) {
				console.log(`📤 Uploading ${this.pendingChanges.size} pending changes...`);
				this.pendingChanges.clear();
			}
		} catch (error) {
			console.error("Background sync error:", error);
		}
	}

	async fullSync() {
		if (this.syncInProgress) {
			new Notice("Sync already in progress");
			return;
		}

		this.syncInProgress = true;
		
		console.log("\n╔═══════════════════════════════════════╗");
		console.log("║       🔄 MANUAL SYNC STARTED          ║");
		console.log("╚═══════════════════════════════════════╝");
		
		new Notice("🔄 Syncing...");

		try {
			// Upload all local files
      
			// Pull updates from server
			await this.pullAll(false); // false = show notifications
			await this.uploadAll();

			this.pendingChanges.clear();

			console.log("\n✅ Sync completed!\n");
			new Notice("✅ Sync completed");
		} catch (error) {
			console.error("\n❌ Sync error:", error);
			new Notice("Sync failed: " + (error instanceof Error ? error.message : String(error)));
		} finally {
			this.syncInProgress = false;
		}
	}

	async uploadAll() {
		const files = this.app.vault.getMarkdownFiles();
		console.log(`📤 Uploading ${files.length} files...`);

		for (const file of files) {
			await this.uploadSingleFile(file);
		}
	}

	async uploadSingleFile(file: TFile) {
		const content = await this.app.vault.read(file);
		const hash = generateHash(content);
		const timestamp = file.stat.mtime;

		await uploadFile(this.settings, file.path, hash, content, timestamp);
	}

	async pullAll(silent = false) {
		const files = this.app.vault.getMarkdownFiles();
		const localFiles = [];

		// Build list of local files with hashes
		for (const file of files) {
			const content = await this.app.vault.read(file);
			const hash = generateHash(content);
			const timestamp = file.stat.mtime;

			localFiles.push({
				filename: file.path,
				hash,
				timestamp,
			});
		}

		if (!silent) {
			console.log(`📥 Pulling updates...`);
		}

		// Get updates from server
		const data = await pullUpdates(this.settings, localFiles);

		if (data.updates.length === 0) {
			if (!silent) {
				console.log("✅ Already up to date");
			}
			return;
		}

		console.log(`📊 Received ${data.updates.length} updates`);

		// Apply updates
		for (const update of data.updates) {
			const existing = this.app.vault.getAbstractFileByPath(update.filename);

			if (existing instanceof TFile) {
				const currentContent = await this.app.vault.read(existing);
				const currentHash = generateHash(currentContent);
				const newHash = generateHash(update.content);

				if (currentHash !== newHash) {
					await this.app.vault.modify(existing, update.content);
					console.log(`✏️  Updated: ${update.filename}`);
					
					if (!silent) {
						new Notice("✏️ " + update.filename);
					}
				}
			} else {
				await this.app.vault.create(update.filename, update.content);
				console.log(`➕ Created: ${update.filename}`);
				
				if (!silent) {
					new Notice("➕ " + update.filename);
				}
			}
		}
	}

	onunload() {
		this.stopAutoSync();
		console.log("🔌 Sync plugin unloaded");
	}
}