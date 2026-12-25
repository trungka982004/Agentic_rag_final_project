"""
tools/google_workspace.py

Google Workspace API Tool for the Agentic RAG System.
Allows the agent to export analytical results to Google Docs or Google Sheets.

SETUP (One-time step):
    1. Visit https://console.cloud.google.com/ -> create a new project.
    2. Enable "Google Docs API" and "Google Sheets API".
    3. Create OAuth 2.0 Client ID (type "Desktop App"), download the JSON file.
    4. Rename the downloaded file to `credentials.json` and place it in the workspace root directory.
    5. The first execution will open a browser for authentication, then save the session to `token.json`.
"""

import os
import json
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build

# Required API access scopes
SCOPES = [
    "https://www.googleapis.com/auth/documents",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive.file",
]

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREDENTIALS_FILE = os.path.join(PROJECT_ROOT, "credentials.json")
TOKEN_FILE = os.path.join(PROJECT_ROOT, "token.json")


# Fixed port - must match exactly the Authorized redirect URI in Google Cloud Console
# Add "http://localhost:8080/" to Authorized redirect URIs in Cloud Console
OAUTH_CALLBACK_PORT = 8080


def _detect_credential_type() -> str:
    """Detect whether credentials.json is 'web' or 'installed' type."""
    try:
        with open(CREDENTIALS_FILE, "r") as f:
            data = json.load(f)
        if "web" in data:
            return "web"
        elif "installed" in data:
            return "installed"
    except Exception:
        pass
    return "unknown"


def _get_google_credentials(allow_interactive: bool = False) -> Credentials | None:
    """
    Get and refresh Google OAuth2 credentials.

    Args:
        allow_interactive: When False (default, required for HTTP/WebSocket handlers),
            never launch a blocking local OAuth server/browser popup if token.json is
            missing or invalid — return None immediately instead.
    """
    creds = None

    if os.path.exists(TOKEN_FILE):
        try:
            creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
        except Exception:
            creds = None

    if creds and creds.valid:
        return creds

    if creds and creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            with open(TOKEN_FILE, "w") as token:
                token.write(creds.to_json())
            return creds
        except Exception:
            creds = None

    if not creds or not creds.valid:
        if not allow_interactive:
            return None
        if not os.path.exists(CREDENTIALS_FILE):
            return None
        try:
            flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
            cb_port = 0 if _detect_credential_type() == "installed" else OAUTH_CALLBACK_PORT
            creds = flow.run_local_server(port=cb_port, prompt="consent", open_browser=True)
            with open(TOKEN_FILE, "w") as token:
                token.write(creds.to_json())
        except Exception as e:
            print(f"[Google OAuth] Authentication failed: {e}")
            return None

    return creds


def upload_image_to_drive(file_path: str, allow_interactive: bool = False) -> str | None:
    """Uploads an image to Google Drive and returns a public URL."""
    creds = _get_google_credentials(allow_interactive=allow_interactive)
    if not creds:
        return None
    
    try:
        from googleapiclient.http import MediaFileUpload
        service = build("drive", "v3", credentials=creds)
        
        file_metadata = {'name': os.path.basename(file_path)}
        media = MediaFileUpload(file_path, mimetype='image/png')
        file = service.files().create(body=file_metadata, media_body=media, fields='id, webContentLink').execute()
        file_id = file.get('id')
        print(f"[Google Drive] File uploaded with ID: {file_id}")
        
        # Make file public so Google Docs can pull it (required for insertInlineImage)
        service.permissions().create(
            fileId=file_id,
            body={'type': 'anyone', 'role': 'reader'}
        ).execute()
        
        # Use highly compatible direct static hosting link for Drive images (bypasses redirect issues)
        link = f"https://lh3.googleusercontent.com/d/{file_id}"
        print(f"[Google Drive] Public Direct Link generated: {link}")
        return link
    except Exception as e:
        print(f"[Google Drive] Error: {e}")
        return None


def export_to_google_docs(title: str, content: str, image_urls: list[str] = None, allow_interactive: bool = False) -> str:
    """
    Creates a new Google Doc, writes text content, and inserts images if provided.
    """
    creds = _get_google_credentials(allow_interactive=allow_interactive)
    if not creds:
        return "[Google Workspace] Credentials not configured."

    try:
        docs_service = build("docs", "v1", credentials=creds)
        doc = docs_service.documents().create(body={"title": title}).execute()
        doc_id = doc["documentId"]

        # Step 1: Write the text content first to establish document length
        requests = [{"insertText": {"location": {"index": 1}, "text": content}}]
        docs_service.documents().batchUpdate(documentId=doc_id, body={"requests": requests}).execute()
        
        # Step 2: Insert images in a second batch update to avoid Google Docs index-out-of-bounds gotchas
        if image_urls:
            print(f"[Google Docs] Inserting {len(image_urls)} images...")
            image_requests = []
            for i, url in enumerate(image_urls):
                image_requests.append({
                    "insertInlineImage": {
                        "location": {"index": len(content) + 1}, # Append at the end of the text
                        "uri": url,
                        "objectSize": {"width": {"magnitude": 450, "unit": "PT"}}
                    }
                })
            docs_service.documents().batchUpdate(documentId=doc_id, body={"requests": image_requests}).execute()

        print(f"[Google Docs] Export successful for {doc_id}")
        return f"✅ Exported to Google Docs: https://docs.google.com/document/d/{doc_id}/edit"
    except Exception as e:
        print(f"[Google Docs] Batch update error: {e}")
        return f"[Google Docs] Error: {e}"


def export_to_google_sheets(title: str, data: list[list], allow_interactive: bool = False) -> str:
    """
    Creates a new Google Spreadsheet and writes structured table data.
    """
    creds = _get_google_credentials(allow_interactive=allow_interactive)
    if not creds:
        return "[Google Workspace] Credentials error."

    try:
        sheets_service = build("sheets", "v4", credentials=creds)
        spreadsheet = sheets_service.spreadsheets().create(body={"properties": {"title": title}}).execute()
        spreadsheet_id = spreadsheet["spreadsheetId"]

        if data:
            sheets_service.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id, range="Sheet1!A1",
                valueInputOption="RAW", body={"values": data}
            ).execute()

        return f"✅ Exported to Google Sheets: https://docs.google.com/spreadsheets/d/{spreadsheet_id}/edit"
    except Exception as e:
        return f"[Google Sheets] Error: {e}"


def is_google_workspace_configured() -> bool:
    return os.path.exists(CREDENTIALS_FILE) or os.path.exists(TOKEN_FILE)
