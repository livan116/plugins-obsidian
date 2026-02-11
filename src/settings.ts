import { App, PluginSettingTab, Setting } from "obsidian";
import SimpleSyncPlugin from "./main";

export interface SyncSettings {
  serverUrl: string;
  vaultId: string;
  apiKey: string;
}

export const DEFAULT_SETTINGS: SyncSettings = {
  serverUrl: "",
  vaultId: "",
  apiKey: ""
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

    new Setting(containerEl)
      .setName("Server URL")
      .addText(text =>
        text
          .setPlaceholder("https://your-server.com")
          .setValue(this.plugin.settings.serverUrl)
          .onChange(async value => {
            this.plugin.settings.serverUrl = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Vault ID")
      .addText(text =>
        text
          .setValue(this.plugin.settings.vaultId)
          .onChange(async value => {
            this.plugin.settings.vaultId = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("API Key")
      .addText(text =>
        text
          .setValue(this.plugin.settings.apiKey)
          .onChange(async value => {
            this.plugin.settings.apiKey = value;
            await this.plugin.saveSettings();
          })
      );
  }
}
