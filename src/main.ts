import { App, Notice, Plugin, TFile } from "obsidian";

import { generateHash } from "./hash";
import { uploadFile, pullUpdates } from "./api";
import { SyncSettings, DEFAULT_SETTINGS, SyncSettingTab } from "./settings";

export default class SimpleSyncPlugin extends Plugin {
	settings: SyncSettings = DEFAULT_SETTINGS;
	private syncInProgress = false;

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
		console.log("═══════════════════════════════════════\n");

		this.addSettingTab(new SyncSettingTab(this.app, this));

		this.registerEvent(
			this.app.vault.on("modify", async (file) => {
				if (file instanceof TFile && file.extension === "md") {
					console.log("📝 File modified:", file.path);
					// Don't auto-upload, let manual sync handle it
				}
			}),
		);

		this.addCommand({
			id: "sync-vault",
			name: "Sync Vault",
			callback: async () => {
				await this.fullSync();
			},
		});

		new Notice(
			"Sync Loaded - Vault: " + this.settings.vaultId.substring(0, 15),
		);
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

	async fullSync() {
		if (this.syncInProgress) {
			new Notice("Sync already in progress");
			return;
		}

		this.syncInProgress = true;

		console.log("\n╔═══════════════════════════════════════╗");
		console.log("║       🔄 STARTING FULL SYNC          ║");
		console.log("╚═══════════════════════════════════════╝");
		console.log("🆔 Vault ID:", this.settings.vaultId);
		console.log("🌐 Server:", this.settings.serverUrl);

		new Notice("🔄 Syncing...");

		try {
			// Step 1: Upload ALL local files
			console.log("\n┌─────────────────────────────────────┐");
			console.log("│  STEP 1: Upload Local Files        │");
			console.log("└─────────────────────────────────────┘");
			await this.uploadAll();

			// Step 2: Pull updates from server
			console.log("\n┌─────────────────────────────────────┐");
			console.log("│  STEP 2: Pull Server Updates       │");
			console.log("└─────────────────────────────────────┘");
			await this.pullAll();

			console.log("\n✅ Sync completed successfully!\n");
			new Notice("✅ Sync completed");
		} catch (error) {
			console.error("\n❌ Sync error:", error);
			new Notice(
				"Sync failed: " +
					(error instanceof Error ? error.message : String(error)),
			);
		} finally {
			this.syncInProgress = false;
		}
	}

	async uploadAll() {
		const files = this.app.vault.getMarkdownFiles();
		console.log(`📤 Uploading ${files.length} files...\n`);

		for (const file of files) {
			await this.uploadSingleFile(file);
		}

		console.log(`\n✅ Uploaded ${files.length} files`);
	}

	async uploadSingleFile(file: TFile) {
		const content = await this.app.vault.read(file);
		const hash = generateHash(content);
		const timestamp = file.stat.mtime;

		console.log(`  ⬆️  ${file.path}`);
		console.log(`      Hash: ${hash.substring(0, 15)}...`);
		console.log(`      Size: ${content.length} chars`);

		await uploadFile(this.settings, file.path, hash, content, timestamp);
	}

	async pullAll() {
		const files = this.app.vault.getMarkdownFiles();
		const localFiles = [];

		console.log(`📋 Building local file list (${files.length} files)...\n`);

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

			console.log(
				`  📄 ${file.path} (hash: ${hash.substring(0, 15)}...)`,
			);
		}

		console.log(`\n📥 Requesting updates from server...`);
		console.log(`   Vault ID: ${this.settings.vaultId}`);
		console.log(`   Sending info about ${localFiles.length} local files\n`);

		// Get updates from server
		const data = await pullUpdates(this.settings, localFiles);

		console.log(
			`\n📊 Server response: ${data.updates.length} updates available`,
		);

		if (data.updates.length === 0) {
			console.log("✅ Already up to date!");
			new Notice("Already up to date");
			return;
		}

		// Apply updates
		for (const update of data.updates) {
			console.log(`\n  Processing: ${update.filename}`);

			const existing = this.app.vault.getAbstractFileByPath(
				update.filename,
			);

			if (existing instanceof TFile) {
				// File exists locally - check if update needed
				const currentContent = await this.app.vault.read(existing);
				const currentHash = generateHash(currentContent);
				const newHash = generateHash(update.content);

				console.log(
					`    Current hash: ${currentHash.substring(0, 15)}...`,
				);
				console.log(`    New hash:     ${newHash.substring(0, 15)}...`);

				if (currentHash !== newHash) {
					await this.app.vault.modify(existing, update.content);
					console.log(`    ✅ UPDATED`);
					new Notice("✏️ Updated: " + update.filename);
				} else {
					console.log(`    ⏭️  SKIPPED (same content)`);
				}
			} else {
				// File doesn't exist locally - create it
				await this.app.vault.create(update.filename, update.content);
				console.log(`    ✅ CREATED`);
				new Notice("➕ Created: " + update.filename);
			}
		}

		console.log(`\n✅ Applied ${data.updates.length} updates`);
	}
}
