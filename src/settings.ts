import { App, PluginSettingTab, Setting, Notice } from "obsidian";
import SimpleSyncPlugin from "./main";

export interface SyncSettings {
	serverUrl: string;
	vaultId: string;
	autoSyncEnabled: boolean;
	autoSyncInterval: number; // in seconds
}

export const DEFAULT_SETTINGS: SyncSettings = {
	serverUrl: "https://obsidian-sync-server.onrender.com",
	vaultId: "",
	autoSyncEnabled: true,
	autoSyncInterval: 10, // Default: sync every 10 seconds
};

export class SyncSettingTab extends PluginSettingTab {
	plugin: SimpleSyncPlugin;

	constructor(app: App, plugin: SimpleSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		containerEl.createEl("h2", { text: "Sync Settings" });

		new Setting(containerEl)
			.setName("Server URL")
			.setDesc("URL of your sync server")
			.addText((text) =>
				text
					.setPlaceholder("https://obsidian-sync-server.onrender.com")
					.setValue(this.plugin.settings.serverUrl)
					.onChange(async (value) => {
						this.plugin.settings.serverUrl = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Vault ID")
			.setDesc("⚠️ IMPORTANT: Use SAME ID on all devices to sync together")
			.addText((text) =>
				text
					.setPlaceholder("vault-xxxxx")
					.setValue(this.plugin.settings.vaultId)
					.onChange(async (value) => {
						this.plugin.settings.vaultId = value;
						await this.plugin.saveSettings();
					}),
			)
			.addButton((button) =>
				button.setButtonText("Copy").onClick(() => {
					navigator.clipboard.writeText(this.plugin.settings.vaultId);
					new Notice("Vault ID copied!");
				}),
			)
			.addButton((button) =>
				button.setButtonText("Generate New").onClick(async () => {
					this.plugin.settings.vaultId = this.generateVaultId();
					await this.plugin.saveSettings();
					this.display();
					new Notice("New Vault ID generated!");
				}),
			);

		new Setting(containerEl)
			.setName("Enable Auto-Sync")
			.setDesc("Automatically sync in the background")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoSyncEnabled)
					.onChange(async (value) => {
						this.plugin.settings.autoSyncEnabled = value;
						await this.plugin.saveSettings();
						
						if (value) {
							this.plugin.startAutoSync();
							new Notice("Auto-sync enabled");
						} else {
							this.plugin.stopAutoSync();
							new Notice("Auto-sync disabled");
						}
					}),
			);

		new Setting(containerEl)
			.setName("Auto-Sync Interval")
			.setDesc("How often to check for updates (in seconds)")
			.addSlider((slider) =>
				slider
					.setLimits(5, 60, 5)
					.setValue(this.plugin.settings.autoSyncInterval)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.autoSyncInterval = value;
						await this.plugin.saveSettings();
						
						if (this.plugin.settings.autoSyncEnabled) {
							this.plugin.startAutoSync(); // Restart with new interval
						}
					}),
			)
			.addText((text) =>
				text
					.setValue(String(this.plugin.settings.autoSyncInterval))
					.onChange(async (value) => {
						const num = parseInt(value);
						if (!isNaN(num) && num >= 5 && num <= 300) {
							this.plugin.settings.autoSyncInterval = num;
							await this.plugin.saveSettings();
							this.display();
							
							if (this.plugin.settings.autoSyncEnabled) {
								this.plugin.startAutoSync();
							}
						}
					}),
			);

		// Info section
		const infoDiv = containerEl.createDiv();
		infoDiv.style.padding = "15px";
		infoDiv.style.backgroundColor = "var(--background-secondary)";
		infoDiv.style.borderRadius = "8px";
		infoDiv.style.marginTop = "20px";
		
		infoDiv.createEl("h3", { text: "ℹ️ How It Works" });
		
		const list = infoDiv.createEl("ul");
		list.innerHTML = `
			<li><strong>Instant Upload:</strong> Files are uploaded 2 seconds after you stop editing</li>
			<li><strong>Background Sync:</strong> Pulls updates every ${this.plugin.settings.autoSyncInterval} seconds</li>
			<li><strong>Manual Sync:</strong> Use "Sync Vault Now" command anytime</li>
			<li><strong>Same Vault ID:</strong> All devices must use the SAME Vault ID to sync</li>
		`;

		const statusDiv = containerEl.createDiv();
		statusDiv.style.marginTop = "15px";
		statusDiv.style.padding = "10px";
		statusDiv.style.backgroundColor = this.plugin.settings.autoSyncEnabled 
			? "var(--color-green)" 
			: "var(--color-orange)";
		statusDiv.style.color = "white";
		statusDiv.style.borderRadius = "5px";
		statusDiv.style.textAlign = "center";
		statusDiv.style.fontWeight = "bold";
		
		statusDiv.setText(
			this.plugin.settings.autoSyncEnabled 
				? `✅ Auto-Sync Active (every ${this.plugin.settings.autoSyncInterval}s)` 
				: "⏸️ Auto-Sync Paused"
		);
	}

	generateVaultId(): string {
		return "vault-" + Math.random().toString(36).substring(2, 15);
	}
}