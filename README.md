Set-Content -Path "README.md" -Encoding utf8 -Value @'
# ULTRON

A standalone Windows desktop AI assistant built with **React**, **Electron**, and a bundled **Python/Flask** backend (`PyMuPDF` + `Ollama`), packaged for zero-command startup.

## Features
- **Standalone Desktop App:** Launches cleanly from a single installer (`ULTRON Setup 1.0.0.exe`) with no need to install Python, Node.js, or run terminal commands.
- **Local AI Chat & Vision:** Powered by local Ollama models (including `llama3.2-vision` for image understanding).
- **Offline PDF Editing:** Parse, redact, and replace text inside PDFs locally using `PyMuPDF` (`fitz`).
- **Quick Attachments:** Attach images, camera captures, or PDFs directly from the chat input menu.

## Requirements (For End Users)
Everything needed to run ULTRON (Python, Flask, PyMuPDF, Electron, and the UI) is bundled inside the installer. The only external requirement is **Ollama**:

1. Download and install the [Ollama desktop app](https://ollama.com/download).
2. Open a terminal and pull the model(s) you plan to use, for example:
   ```powershell
   ollama pull llama3.2-vision
