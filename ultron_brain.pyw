import os
import re
import json
import time
import subprocess
import threading
import datetime
import webbrowser
import fitz
import imaplib
import smtplib
import email
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import ollama
import psutil
import pyautogui
from docx import Document
from flask import Flask, Response, request, jsonify, send_file
from flask_cors import CORS

# ==========================================
# 0. CONFIGURATION & LOGGING SETUP
# ==========================================
LOG_FILE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ultron_activity.log")

# Loaded from environment variables (safe for GitHub)
EMAIL_ADDRESS = os.getenv("ULTRON_EMAIL_ADDRESS", "")
EMAIL_APP_PASSWORD = os.getenv("ULTRON_EMAIL_APP_PASSWORD", "")

DEFAULT_CHAT_MODEL = os.getenv("ULTRON_CHAT_MODEL", "qwen3:latest")
DEFAULT_CODER_MODEL = os.getenv("ULTRON_CODER_MODEL", "qwen2.5-coder:7b")
DEFAULT_VISION_MODEL = os.getenv("ULTRON_VISION_MODEL", "llama3.2-vision")
PDF_EDIT_MODEL = os.getenv("ULTRON_PDF_MODEL", DEFAULT_CHAT_MODEL)

RECOMMENDED_MODELS = [
    {
        "id": "llama3.2:3b",
        "name": "Llama 3.2 3B (Fast & Light)",
        "source": "ollama",
        "min_ram_gb": 4,
        "size": "~2.0 GB",
        "desc": "Best for laptops with 4–8 GB RAM.",
    },
    {
        "id": "phi4-mini",
        "name": "Phi-4 Mini (Compact Reasoning)",
        "source": "ollama",
        "min_ram_gb": 4,
        "size": "~2.5 GB",
        "desc": "Strong reasoning in a small footprint.",
    },
    {
        "id": "qwen2.5-coder:7b",
        "name": "Qwen 2.5 Coder 7B",
        "source": "ollama",
        "min_ram_gb": 8,
        "size": "~4.7 GB",
        "desc": "Best local coding & debugging model for 8–16 GB RAM.",
    },
    {
        "id": "llama3.1:8b",
        "name": "Llama 3.1 8B (All-Rounder)",
        "source": "ollama",
        "min_ram_gb": 8,
        "size": "~4.9 GB",
        "desc": "Reliable general chat and tool calling.",
    },
    {
        "id": "hf.co/bartowski/Llama-3.2-3B-Instruct-GGUF:Q4_K_M",
        "name": "Hugging Face: Llama 3.2 3B (GGUF)",
        "source": "huggingface",
        "min_ram_gb": 4,
        "size": "~2.0 GB",
        "desc": "Direct GGUF pull from Hugging Face Hub via Ollama.",
    },
    {
        "id": "hf.co/bartowski/Qwen2.5-7B-Instruct-GGUF:Q4_K_M",
        "name": "Hugging Face: Qwen 2.5 7B (GGUF)",
        "source": "huggingface",
        "min_ram_gb": 8,
        "size": "~4.7 GB",
        "desc": "Direct GGUF pull from Hugging Face Hub via Ollama.",
    },
]


def log_activity(entry: str):
    """Appends timestamped entries silently to the local log file."""
    try:
        timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE_PATH, "a", encoding="utf-8") as f:
            f.write(f"[{timestamp}] {entry}\n")
    except Exception as e:
        print(f"Logging error: {e}")


def is_ollama_model_installed(model_name: str) -> bool:
    """Checks if the requested Ollama model is downloaded locally."""
    try:
        models_info = ollama.list()
        installed = []
        raw_models = (
            models_info.get("models", [])
            if isinstance(models_info, dict)
            else getattr(models_info, "models", [])
        )
        for m in raw_models:
            name = (
                m.get("name") or m.get("model")
                if isinstance(m, dict)
                else getattr(m, "model", "")
            )
            if name:
                installed.append(name.lower())

        target = model_name.lower()
        base_target = target.split(":")[0]
        return any(
            name == target or name.startswith(base_target + ":") or name == base_target
            for name in installed
        )
    except Exception as e:
        log_activity(f"Error checking Ollama models: {e}")
        return False


# ==========================================
# 1. ULTRON'S COMPLETE TOOLKIT
# ==========================================
def review_project_code(path: str, goal: str = "general correctness and bugs") -> str:
    clean_path = os.path.expanduser(path.strip().strip('"').strip("'"))
    if not os.path.exists(clean_path):
        msg = f"Path not found: '{clean_path}'."
        log_activity(msg)
        return msg

    allowed_exts = (
        ".py", ".js", ".ts", ".jsx", ".tsx", ".html", ".css", ".java",
        ".c", ".cpp", ".h", ".cs", ".go", ".rs", ".php", ".sql", ".json",
        ".xml", ".yaml", ".yml", ".md", ".txt", ".sh", ".bat",
    )
    ignore_dirs = {"node_modules", ".git", "__pycache__", "venv", ".venv", "dist", "build"}
    max_file_chars = 6000
    max_total_chars = 24000

    structure_lines = []
    file_contents = []
    total_chars = 0

    try:
        if os.path.isfile(clean_path):
            structure_lines.append(os.path.basename(clean_path))
            with open(clean_path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read(max_file_chars)
            file_contents.append(f"--- FILE: {os.path.basename(clean_path)} ---\n{content}")
        else:
            for root, dirs, files in os.walk(clean_path):
                dirs[:] = [d for d in dirs if d not in ignore_dirs]
                rel_root = os.path.relpath(root, clean_path)
                structure_lines.append(f"[{rel_root}]" if rel_root != "." else "[root]")
                for file in sorted(files):
                    full_file = os.path.join(root, file)
                    rel_file = os.path.relpath(full_file, clean_path)
                    structure_lines.append(f"  - {file}")

                    if file.lower().endswith(allowed_exts) and total_chars < max_total_chars:
                        with open(full_file, "r", encoding="utf-8", errors="ignore") as f:
                            snippet = f.read(min(max_file_chars, max_total_chars - total_chars))
                        file_contents.append(f"--- FILE: {rel_file} ---\n{snippet}")
                        total_chars += len(snippet)

        review_prompt = (
            f"Target path: {clean_path}\n"
            f"User goal: {goal}\n\n"
            f"Folder/File structure:\n" + "\n".join(structure_lines) + "\n\n"
            f"Contents:\n" + ("\n\n".join(file_contents) if file_contents else "(No readable code/text files found.)")
        )

        system_msg = (
            "You are a senior software engineer reviewing a local project. "
            "Check the folder structure and file contents carefully. "
            "Respond concisely with:\n"
            "1. Verdict: Correct / Needs Changes\n"
            "2. What is working well\n"
            "3. Exact issues or missing files (if any) and how to fix them."
        )

        res = ollama.chat(
            model=DEFAULT_CODER_MODEL,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": review_prompt},
            ],
        )

        log_activity(f"review_project_code executed on '{clean_path}'")
        return res.message.content

    except Exception as e:
        err_msg = f"Failed to review path '{clean_path}': {str(e)}"
        log_activity(err_msg)
        return err_msg


def _replace_in_paragraph(paragraph, replacements: dict):
    for old_word, new_word in replacements.items():
        if old_word in paragraph.text:
            replaced_in_run = False
            for run in paragraph.runs:
                if old_word in run.text:
                    run.text = run.text.replace(old_word, new_word)
                    replaced_in_run = True
            if not replaced_in_run:
                paragraph.text = paragraph.text.replace(old_word, new_word)


def edit_practical_file(file_query: str, replacements: dict[str, str], your_name: str) -> str:
    clean_query = file_query.lower().replace("-", " ").replace("_", " ").strip()
    keywords = [kw for kw in clean_query.split() if len(kw) >= 2] or [clean_query]

    search_dirs = [
        os.path.expanduser(os.path.join("~", "Desktop")),
        os.path.expanduser(os.path.join("~", "Documents")),
        os.path.expanduser(os.path.join("~", "Downloads")),
    ]

    found_file = None
    highest_matches = 0
    supported_exts = (".pdf", ".docx", ".txt")

    if os.path.isfile(file_query) and file_query.lower().endswith(supported_exts):
        found_file = file_query
    else:
        for directory in search_dirs:
            if os.path.exists(directory):
                for root, _, files in os.walk(directory):
                    for file in files:
                        file_lower = file.lower()
                        if file_lower.endswith(supported_exts) and not file.startswith("~$"):
                            matches = sum(1 for kw in keywords if kw in file_lower)
                            if matches > highest_matches:
                                highest_matches = matches
                                found_file = os.path.join(root, file)

    if not found_file:
        msg = f"Could not find any .pdf, .docx, or .txt practical file matching '{file_query}'."
        log_activity(msg)
        return msg

    try:
        folder = os.path.dirname(found_file)
        ext = os.path.splitext(found_file)[1]
        safe_name = your_name.strip().replace(" ", "_")
        new_filename = f"{safe_name}_Practical{ext}"
        new_path = os.path.join(folder, new_filename)

        if ext.lower() == ".pdf":
            pdf = fitz.open(found_file)
            for page in pdf:
                for old_word, new_word in replacements.items():
                    hits = page.search_for(old_word)
                    for rect in hits:
                        page.add_redact_annot(rect, fill=(1, 1, 1))
                    if hits:
                        page.apply_redactions()
                        for rect in hits:
                            insert_point = fitz.Point(rect.x0, rect.y1 - 2)
                            font_size = max(8, min(14, rect.height * 0.78))
                            page.insert_text(
                                insert_point,
                                new_word,
                                fontsize=font_size,
                                fontname="helv",
                                color=(0, 0, 0),
                            )
            pdf.save(new_path)
            pdf.close()

        elif ext.lower() == ".docx":
            doc = Document(found_file)
            for paragraph in doc.paragraphs:
                _replace_in_paragraph(paragraph, replacements)
            for table in doc.tables:
                for row in table.rows:
                    for cell in row.cells:
                        for paragraph in cell.paragraphs:
                            _replace_in_paragraph(paragraph, replacements)
            for section in doc.sections:
                for paragraph in section.header.paragraphs:
                    _replace_in_paragraph(paragraph, replacements)
                for paragraph in section.footer.paragraphs:
                    _replace_in_paragraph(paragraph, replacements)
            doc.save(new_path)

        elif ext.lower() == ".txt":
            with open(found_file, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            for old_word, new_word in replacements.items():
                content = content.replace(old_word, new_word)
            with open(new_path, "w", encoding="utf-8") as f:
                f.write(content)

        msg = f"Edited '{os.path.basename(found_file)}' and saved new copy as '{new_filename}' at {new_path}."
        log_activity(msg)
        return msg

    except Exception as e:
        err_msg = f"Failed to edit practical file: {str(e)}"
        log_activity(err_msg)
        return err_msg


def set_power_mode(mode: str) -> str:
    mode = mode.lower().strip()
    guids = {
        "performance": "8c5e7fda-e8bf-4a96-9a85-a6e2348c6484",
        "balanced": "381b4222-f694-41f0-9685-ff5bb260df2e",
        "eco": "a1841308-3541-4fab-bc81-f71556f20b4a",
    }
    if mode not in guids:
        msg = f"Error: Unknown mode '{mode}'."
        log_activity(msg)
        return msg

    subprocess.run(f"powercfg /setactive {guids[mode]}", shell=True)
    msg = f"Successfully switched Windows power plan to {mode} mode."
    log_activity(msg)
    return msg


def trigger_laptop_vendor_profile(profile_name: str) -> str:
    profile_name = profile_name.lower().strip()
    mode_coordinates = {
        "eco": (800, 500),
        "balanced": (960, 500),
        "performance": (1120, 500),
    }

    if profile_name not in mode_coordinates:
        msg = f"Unknown Omen profile '{profile_name}'. Choose eco, balanced, or performance."
        log_activity(msg)
        return msg

    try:
        pyautogui.hotkey("shift", "f2")
        time.sleep(0.8)
        x, y = mode_coordinates[profile_name]
        pyautogui.click(x, y)
        time.sleep(0.3)
        pyautogui.hotkey("shift", "f2")

        msg = f"Omen Gaming Hub switched to {profile_name.capitalize()} mode."
        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to automate Omen Gaming Hub: {str(e)}"
        log_activity(err_msg)
        return err_msg


def close_application(app_name: str) -> str:
    app_name = app_name.lower().replace(".exe", "")
    closed_count = 0
    for proc in psutil.process_iter(["name", "pid"]):
        try:
            pinfo = proc.info
            if pinfo["name"] and app_name in pinfo["name"].lower():
                proc.terminate()
                closed_count += 1
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            pass

    msg = (
        f"Successfully terminated {closed_count} process(es) matching '{app_name}'."
        if closed_count > 0
        else f"No running app matching '{app_name}'."
    )
    log_activity(msg)
    return msg


def open_application(app_name: str) -> str:
    app_name = app_name.lower().strip()
    try:
        if "chrome" in app_name:
            os.system("start chrome")
            msg = "Google Chrome launched successfully."
        elif "notepad" in app_name:
            os.system("start notepad")
            msg = "Notepad launched successfully."
        elif "youtube" in app_name:
            webbrowser.open("https://www.youtube.com")
            msg = "Opened YouTube in your browser."
        else:
            os.system(f"start {app_name}")
            msg = f"Attempted to launch '{app_name}'."
        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to open {app_name}: {str(e)}"
        log_activity(err_msg)
        return err_msg


def play_local_media(filename_query: str) -> str:
    clean_query = filename_query.lower().replace("-", " ").replace("_", " ").strip()
    keywords = [kw for kw in clean_query.split() if len(kw) >= 2] or [clean_query]

    search_dirs = [
        os.path.expanduser(os.path.join("~", "Music")),
        os.path.expanduser(os.path.join("~", "Downloads")),
        os.path.expanduser(os.path.join("~", "Desktop")),
        os.path.expanduser(os.path.join("~", "Videos")),
        os.path.expanduser(os.path.join("~", "Documents")),
    ]

    found_file = None
    highest_matches = 0
    media_exts = (".mp3", ".wav", ".flac", ".mp4", ".mkv", ".aac", ".m4a", ".m4v", ".ogg")

    for directory in search_dirs:
        if os.path.exists(directory):
            for root, _, files in os.walk(directory):
                for file in files:
                    file_lower = file.lower()
                    if file_lower.endswith(media_exts):
                        matches = sum(1 for kw in keywords if kw in file_lower)
                        if matches > highest_matches:
                            highest_matches = matches
                            found_file = os.path.join(root, file)

    if found_file and highest_matches > 0:
        try:
            os.startfile(found_file)
            msg = f"Playing local file: {os.path.basename(found_file)}"
            log_activity(msg)
            return msg
        except Exception as e:
            err_msg = f"Found file, but failed to launch player: {str(e)}"
            log_activity(err_msg)
            return err_msg

    msg = f"Could not find any local media file matching '{filename_query}'."
    log_activity(msg)
    return msg


def shutdown_system(delay_seconds: int = 0) -> str:
    try:
        os.system(f"shutdown /s /t {delay_seconds}")
        msg = f"System shutdown initiated (delay: {delay_seconds}s)."
        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to shutdown system: {str(e)}"
        log_activity(err_msg)
        return err_msg


def control_media_playback(action: str) -> str:
    action = action.lower().strip()
    try:
        if action in ["play", "pause", "toggle"]:
            pyautogui.press("playpause")
            msg = "Media playback toggled (Play/Pause)."
        elif action in ["next", "skip"]:
            pyautogui.press("nexttrack")
            msg = "Skipped to next media track."
        elif action in ["previous", "prev"]:
            pyautogui.press("prevtrack")
            msg = "Returned to previous media track."
        else:
            return f"Unknown media action '{action}'. Use play, pause, next, or previous."

        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to control media: {str(e)}"
        log_activity(err_msg)
        return err_msg


def adjust_device_volume(direction: str) -> str:
    direction = direction.lower().strip()
    try:
        if any(k in direction for k in ("up", "increase", "raise")):
            for _ in range(5):
                pyautogui.press("volumeup")
            msg = "Increased system volume."
        elif any(k in direction for k in ("down", "decrease", "lower")):
            for _ in range(5):
                pyautogui.press("volumedown")
            msg = "Decreased system volume."
        elif "mute" in direction:
            pyautogui.press("volumemute")
            msg = "Toggled system mute."
        else:
            return "Specify whether to turn volume up, down, or mute."

        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to adjust volume: {str(e)}"
        log_activity(err_msg)
        return err_msg


def send_email(recipient: str, subject: str, body: str) -> str:
    if not EMAIL_ADDRESS or not EMAIL_APP_PASSWORD:
        return "Email is not configured. Set ULTRON_EMAIL_ADDRESS and ULTRON_EMAIL_APP_PASSWORD environment variables."

    try:
        msg = MIMEMultipart()
        msg["From"] = EMAIL_ADDRESS
        msg["To"] = recipient
        msg["Subject"] = subject
        msg.attach(MIMEText(body, "plain"))

        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
            server.login(EMAIL_ADDRESS, EMAIL_APP_PASSWORD)
            server.sendmail(EMAIL_ADDRESS, recipient, msg.as_string())

        res_msg = f"Email successfully sent to {recipient}."
        log_activity(res_msg)
        return res_msg
    except Exception as e:
        err_msg = f"Failed to send email: {str(e)}"
        log_activity(err_msg)
        return err_msg


def read_latest_emails(count: int = 3) -> str:
    if not EMAIL_ADDRESS or not EMAIL_APP_PASSWORD:
        return "Email is not configured. Set ULTRON_EMAIL_ADDRESS and ULTRON_EMAIL_APP_PASSWORD environment variables."

    try:
        mail = imaplib.IMAP4_SSL("imap.gmail.com")
        mail.login(EMAIL_ADDRESS, EMAIL_APP_PASSWORD)
        mail.select("inbox")

        status, messages = mail.search(None, "ALL")
        if status != "OK":
            return "Failed to retrieve emails from inbox."

        email_ids = messages[0].split()
        latest_ids = email_ids[-count:]

        email_summaries = []
        for e_id in reversed(latest_ids):
            _, msg_data = mail.fetch(e_id, "(RFC822)")
            for response_part in msg_data:
                if isinstance(response_part, tuple):
                    msg = email.message_from_bytes(response_part[1])
                    body = ""
                    if msg.is_multipart():
                        for part in msg.walk():
                            if part.get_content_type() == "text/plain":
                                body = part.get_payload(decode=True).decode(errors="ignore")
                                break
                    else:
                        body = msg.get_payload(decode=True).decode(errors="ignore")

                    clean_body = body.strip().replace("\n", " ")[:150]
                    email_summaries.append(
                        f"From: {msg['From']} | Subject: {msg['Subject']} | Date: {msg['Date']}\nPreview: {clean_body}..."
                    )

        mail.logout()
        log_activity("Retrieved latest emails successfully.")
        return "Here are your latest emails:\n\n" + "\n\n".join(email_summaries)
    except Exception as e:
        err_msg = f"Failed to read emails: {str(e)}"
        log_activity(err_msg)
        return err_msg


def schedule_shutdown_after_downloads(delay_seconds: int = 60) -> str:
    downloads_path = os.path.expanduser(os.path.join("~", "Downloads"))
    log_activity(f"Started background download watcher on: {downloads_path}")

    def _watcher():
        while True:
            try:
                files = os.listdir(downloads_path)
                active = [f for f in files if f.endswith((".crdownload", ".part", ".tmp"))]
                if not active:
                    log_activity("Downloads cleared. Initiating automated system shutdown...")
                    os.system(f"shutdown /s /t {delay_seconds}")
                    break
            except Exception as e:
                log_activity(f"Watcher error: {e}")
            time.sleep(10)

    threading.Thread(target=_watcher, daemon=True).start()
    msg = f"Background watcher active on Downloads. System will shut down {delay_seconds}s after downloads finish."
    log_activity(msg)
    return msg


def cancel_scheduled_shutdown() -> str:
    os.system("shutdown /a")
    msg = "Pending system shutdown has been successfully aborted."
    log_activity(msg)
    return msg


def check_battery_status() -> str:
    try:
        battery = psutil.sensors_battery()
        if not battery:
            return "Battery sensor data is not available."

        status = "Plugged in (Charging)" if battery.power_plugged else "Running on Battery"
        time_left = ""
        if not battery.power_plugged and battery.secsleft != psutil.POWER_TIME_UNLIMITED:
            hours = battery.secsleft // 3600
            minutes = (battery.secsleft % 3600) // 60
            time_left = f" | Estimated time remaining: {hours}h {minutes}m"

        msg = f"Battery at {battery.percent}% - {status}{time_left}"
        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to retrieve battery status: {str(e)}"
        log_activity(err_msg)
        return err_msg


def take_screenshot() -> str:
    try:
        timestamp_str = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        filename = f"screenshot_{timestamp_str}.png"
        save_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), filename)

        pyautogui.screenshot().save(save_path)
        msg = f"Screenshot successfully captured and saved as {filename}"
        log_activity(msg)
        return msg
    except Exception as e:
        err_msg = f"Failed to take screenshot: {str(e)}"
        log_activity(err_msg)
        return err_msg


def write_code(prompt: str, language: str = "auto", save_filename: str = "") -> str:
    try:
        system_msg = (
            f"You are an expert programmer fluent in all programming languages. "
            f"Write clean, well-structured, ready-to-run code in {language}. "
            f"Do not include unnecessary fluff."
        )
        res = ollama.chat(
            model=DEFAULT_CODER_MODEL,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": prompt},
            ],
        )
        code_output = res.message.content

        if save_filename.strip():
            desktop = os.path.expanduser(os.path.join("~", "Desktop"))
            save_path = os.path.join(desktop, save_filename.strip())
            with open(save_path, "w", encoding="utf-8") as f:
                f.write(code_output)
            msg = f"Code generated and saved to {save_path}\n\n{code_output}"
        else:
            msg = code_output

        log_activity(f"write_code executed (lang={language}, saved={bool(save_filename)})")
        return msg
    except Exception as e:
        err_msg = f"Failed to generate code: {str(e)}"
        log_activity(err_msg)
        return err_msg


AVAILABLE_TOOLS = {
    "edit_practical_file": edit_practical_file,
    "set_power_mode": set_power_mode,
    "trigger_laptop_vendor_profile": trigger_laptop_vendor_profile,
    "close_application": close_application,
    "open_application": open_application,
    "play_local_media": play_local_media,
    "shutdown_system": shutdown_system,
    "control_media_playback": control_media_playback,
    "adjust_device_volume": adjust_device_volume,
    "send_email": send_email,
    "read_latest_emails": read_latest_emails,
    "schedule_shutdown_after_downloads": schedule_shutdown_after_downloads,
    "cancel_scheduled_shutdown": cancel_scheduled_shutdown,
    "check_battery_status": check_battery_status,
    "take_screenshot": take_screenshot,
    "write_code": write_code,
    "review_project_code": review_project_code,
}

SYSTEM_PROMPT = """You are Ultron, a sharp, efficient local AI system agent running on the user's Windows laptop.
You have native tools to edit practical files (.pdf/.docx/.txt), control power profiles, manage cooling vendor modes, open/close applications, play local media files, control media playback and volume, read and send emails, monitor battery telemetry, capture screenshots, write/review code, and execute immediate or scheduled shutdowns.
Keep your final text response concise, confident, and professional."""


# ==========================================
# 2. FLASK API BRIDGE FOR REACT UI
# ==========================================
app = Flask(__name__)
CORS(
    app,
    resources={r"/*": {"origins": ["http://localhost:5173", "http://127.0.0.1:5173"]}},
    allow_headers=["Content-Type", "Authorization"],
    methods=["GET", "POST", "OPTIONS"],
)


@app.route("/api/models/status", methods=["GET"])
def models_status():
    ram_gb = round(psutil.virtual_memory().total / (1024 ** 3), 1)
    ollama_running = False
    installed = []

    try:
        models_info = ollama.list()
        ollama_running = True
        raw_models = (
            models_info.get("models", [])
            if isinstance(models_info, dict)
            else getattr(models_info, "models", [])
        )
        for m in raw_models:
            name = (
                m.get("name") or m.get("model")
                if isinstance(m, dict)
                else getattr(m, "model", "")
            )
            size_bytes = m.get("size", 0) if isinstance(m, dict) else getattr(m, "size", 0)
            details = m.get("details", {}) if isinstance(m, dict) else getattr(m, "details", {})
            family = (
                details.get("family", "")
                if isinstance(details, dict)
                else getattr(details, "family", "")
            )
            if name:
                installed.append({
                    "name": name,
                    "size_gb": round((size_bytes or 0) / (1024 ** 3), 2),
                    "family": family or "",
                })
    except Exception as e:
        log_activity(f"Ollama status check failed: {e}")
        ollama_running = False

    recommended = [m for m in RECOMMENDED_MODELS if m["min_ram_gb"] <= max(ram_gb, 4)]

    return jsonify({
        "ram_gb": ram_gb,
        "ollama_running": ollama_running,
        "installed": installed,
        "recommended": recommended,
        "needs_install": len(installed) == 0,
    })


@app.route("/api/models/pull", methods=["POST"])
def pull_model():
    data = request.get_json() or {}
    model_name = (data.get("model") or "").strip()
    if not model_name:
        return jsonify({"error": "Model name is required"}), 400

    log_activity(f"Pulling model: {model_name}")

    def generate():
        try:
            for chunk in ollama.pull(model_name, stream=True):
                payload = (
                    chunk
                    if isinstance(chunk, dict)
                    else {
                        "status": getattr(chunk, "status", "Downloading..."),
                        "completed": getattr(chunk, "completed", None),
                        "total": getattr(chunk, "total", None),
                    }
                )
                yield f"data: {json.dumps(payload)}\n\n"
        except Exception as e:
            log_activity(f"Model pull failed ({model_name}): {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return Response(generate(), mimetype="text/event-stream")


@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json() or {}
    user_text = (data.get("prompt") or data.get("message") or "").strip()
    image_b64 = data.get("image")
    model = data.get("model", DEFAULT_CHAT_MODEL)

    if not user_text and not image_b64:
        return jsonify({"response": "Please enter a command or attach an image."})

    try:
        if image_b64:
            if not is_ollama_model_installed(DEFAULT_VISION_MODEL):
                return jsonify({
                    "response": f"Required vision model '{DEFAULT_VISION_MODEL}' is not downloaded. Run: ollama pull {DEFAULT_VISION_MODEL}"
                }), 400

            if "," in image_b64:
                image_b64 = image_b64.split(",", 1)[1]

            vision_prompt = user_text or "Describe this image in detail."
            vision_res = ollama.chat(
                model=DEFAULT_VISION_MODEL,
                messages=[{
                    "role": "user",
                    "content": vision_prompt,
                    "images": [image_b64],
                }],
            )
            log_activity(f"Image analyzed with {DEFAULT_VISION_MODEL}.")
            return jsonify({"response": vision_res.message.content, "model": DEFAULT_VISION_MODEL})

        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_text},
        ]

        response = ollama.chat(
            model=model,
            messages=messages,
            tools=list(AVAILABLE_TOOLS.values()),
        )

        if response.message.tool_calls:
            messages.append(response.message)
            for tool in response.message.tool_calls:
                fn_name = tool.function.name
                fn_args = tool.function.arguments or {}
                fn = AVAILABLE_TOOLS.get(fn_name)
                if fn:
                    try:
                        result = fn(**fn_args)
                    except Exception as e:
                        result = f"Error running {fn_name}: {str(e)}"
                else:
                    result = f"Unknown tool: {fn_name}"

                log_activity(f"Tool '{fn_name}' called -> {result}")
                messages.append({"role": "tool", "content": str(result)})

            final_res = ollama.chat(model=model, messages=messages)
            return jsonify({"response": final_res.message.content, "model": model})

        return jsonify({"response": response.message.content, "model": model})

    except Exception as e:
        err_msg = f"Ultron backend error: {str(e)}"
        log_activity(err_msg)
        return jsonify({"response": err_msg}), 500


@app.route("/edit-pdf", methods=["POST"])
def edit_pdf():
    if "file" not in request.files:
        return jsonify({"error": "No PDF file provided."}), 400

    pdf_file = request.files["file"]
    instructions = (request.form.get("instructions") or "").strip()
    model = (request.form.get("model") or PDF_EDIT_MODEL).strip()

    if not pdf_file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Please upload a valid .pdf file."}), 400

    if not instructions:
        return jsonify({"error": "Please describe what changes you want to make to the PDF."}), 400

    # Check if the required model is downloaded locally
    if not is_ollama_model_installed(model):
        msg = (
            f"Required model '{model}' is not downloaded. "
            f"Please download the proper model first by running:\n\n"
            f"ollama pull {model}"
        )
        log_activity(f"/edit-pdf blocked: missing model '{model}'")
        return jsonify({"error": msg, "missing_model": True, "model": model}), 400

    base_dir = os.path.dirname(os.path.abspath(__file__))
    safe_name = os.path.basename(pdf_file.filename)
    temp_in = os.path.join(base_dir, f"_tmp_in_{safe_name}")
    temp_out = os.path.join(base_dir, f"edited_{safe_name}")
    pdf_file.save(temp_in)

    try:
        pdf = fitz.open(temp_in)
        full_text = "\n".join(page.get_text("text") for page in pdf)[:12000]

        prompt = (
            f"You are editing a PDF document.\n"
            f"User request: {instructions}\n\n"
            f"PDF text excerpt:\n{full_text}\n\n"
            f"Return ONLY a valid JSON object mapping exact original text found in the PDF "
            f"to the new replacement text. Example:\n"
            f'{{"Old Name": "New Name", "Old Date": "New Date"}}\n'
            f"Do not include explanations or markdown."
        )

        res = ollama.chat(
            model=model,
            messages=[{"role": "user", "content": prompt}],
        )
        raw_reply = res.message.content.strip()

        json_match = re.search(r"\{.*\}", raw_reply, re.DOTALL)
        if not json_match:
            pdf.close()
            return jsonify({"error": "Model could not identify exact text replacements from your instructions."}), 422

        replacements = json.loads(json_match.group(0))
        if not isinstance(replacements, dict) or not replacements:
            pdf.close()
            return jsonify({"error": "No valid changes were generated."}), 422

        total_changes = 0
        for page in pdf:
            for old_text, new_text in replacements.items():
                if not old_text or old_text == new_text:
                    continue
                hits = page.search_for(str(old_text))
                for rect in hits:
                    page.add_redact_annot(rect, fill=(1, 1, 1))
                if hits:
                    page.apply_redactions()
                    for rect in hits:
                        insert_point = fitz.Point(rect.x0, rect.y1 - 2)
                        font_size = max(8, min(14, rect.height * 0.78))
                        page.insert_text(
                            insert_point,
                            str(new_text),
                            fontsize=font_size,
                            fontname="helv",
                            color=(0, 0, 0),
                        )
                        total_changes += 1

        pdf.save(temp_out)
        pdf.close()

        log_activity(f"/edit-pdf edited '{safe_name}' ({total_changes} replacements) using {model}")
        return send_file(
            temp_out,
            as_attachment=True,
            download_name=f"edited_{safe_name}",
            mimetype="application/pdf",
        )

    except Exception as e:
        log_activity(f"/edit-pdf error: {str(e)}")
        return jsonify({"error": f"Failed to edit PDF: {str(e)}"}), 500
    finally:
        if os.path.exists(temp_in):
            try:
                os.remove(temp_in)
            except OSError:
                pass


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
    