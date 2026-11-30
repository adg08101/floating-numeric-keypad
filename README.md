# Floating Numeric Keypad

Chrome extension (Manifest V3) that adds a floating on-screen numeric keypad for editable elements and a Browser mode for URL/search navigation.

## Features

- Enable/disable from popup with persistent state.
- English/Spanish language switch from popup with live updates.
- Floating keypad with two modes:
  - Numeric mode: digits + backspace/delete for page fields.
  - Browser mode: URL/search input and navigation.
- Works with `input`, `textarea`, and `contenteditable` elements.
- Uses Shadow DOM for style isolation.
- Handles React/Vue controlled input updates via native value setters + events.

## Project Structure

- `manifest.json`: MV3 extension configuration.
- `background.js`: Service worker for state, messaging, and navigation.
- `content.js`: Floating keypad app and editable operations.
- `popup.html`, `popup.css`, `popup.js`: popup UI and interactions.
- `icons/`: extension icons.

## Install (Unpacked)

1. Open `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder.

## Manual Test Checklist

- Toggle extension on/off from popup.
- Confirm keypad appears once per page (no duplicates).
- Insert digits into:
  - text `input`
  - `textarea`
  - `contenteditable` elements
- Test backspace/delete at cursor boundaries and with selection.
- Test Browser mode with:
  - `github.com`
  - `stackoverflow.com`
  - `192.168.0.1`
  - plain search text
- Test drag constraints, minimize/expand, and hide behavior.
- Verify light/dark theme behavior.

## Notes

- Stored keys:
  - `enabled` (boolean)
  - `lastBrowserUrl` (string)
- Restricted URLs (like `chrome://`) are skipped gracefully.
