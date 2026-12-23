# Obsidian Folder Limit

A lightweight Obsidian plugin that helps you keep your file explorer clean by limiting the number of files visible in long folders.

If you have folders with hundreds of files (like daily notes, attachments, or Zettelkasten folders), your file explorer can quickly become cluttered and difficult to navigate. This plugin allows you to set a maximum number of files to show per folder, hiding the rest until you need them.

## Features

- **Limit Visible Files**: Set a global limit (e.g., 5 files) for how many files are shown in a folder.
- **Native Context Menu**: Right-click on any folder to toggle between "Show all files" and "Show less files".
- **Zero Scroll Glitches**: Deeply integrated into Obsidian's virtual list rendering to ensure your scrollbars remain accurate, completely avoiding the UI glitches caused by other CSS-hiding plugins.
- **Optional desktop folder scrolling**: Enable Scroll inside folders to browse direct files without moving the outer explorer. Traditional limiting remains the default and is used on mobile.

## How to use

1. Install and enable the plugin.
2. By default, folders will only show the first 5 files.
3. To view all files in a folder, simply **right-click** the folder in the file explorer and select **"Show all files"**.
4. To collapse the folder back to the limit, right-click it again and select **"Show less files"**.

## Settings

You can customize the maximum number of files shown per folder in the plugin settings under **Folder Limit**. Changing this value updates the file tree immediately.

On desktop, Scroll inside folders adds independent folder windows, a visible range, optional draggable scrollbars, and optional parent-scroll locking at both ends. The scroll mode keeps subfolders visible and leaves root files unlimited. Disable it to return to traditional limiting. The original Show all files / Show less files context menu remains available. No network requests, note contents, or telemetry are used.

## Installation

### From the Community Plugins list
1. Open Obsidian Settings.
2. Go to **Community plugins** and ensure Safe mode is **off**.
3. Click **Browse** and search for "Folder Limit".
4. Install and enable the plugin.

### Manual Installation
1. Download the `main.js`, `manifest.json`, and `styles.css` files from the latest [Release](https://github.com/Naggischnulu/obsidian-folder-limit/releases) on GitHub.
2. Create a new folder named `folder-limit` inside your vault's `.obsidian/plugins/` directory.
3. Place the downloaded files into that folder.
4. Reload Obsidian and enable the plugin in the Community Plugins settings.

## Development checks

Run `npm ci`, `npm run build`, `npm run lint`, `node tests/window-model.test.mjs`, and `node tests/legacy-limit.test.mjs`. The two browser fixtures in `tests/` exercise independent scrolling and switching modes using synthetic explorer data and local Chromium on Windows; they do not access a vault.

## License

This project is licensed under the 0-BSD License.
