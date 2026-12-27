"""Read-only Google Sheets access as the shared chairs account.

Shared by the event-tracker sync and the Forms points import. Revoking this
login stops both, so keep it even after the Forms import is retired.
"""

import os

import gspread
from google.oauth2.credentials import Credentials

SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]
_TOKEN_URI = "https://oauth2.googleapis.com/token"
_ENV_VARS = (
    "POINTS_OAUTH_CLIENT_ID",
    "POINTS_OAUTH_CLIENT_SECRET",
    "POINTS_OAUTH_REFRESH_TOKEN",
)


def is_configured() -> bool:
    """Return whether all three chairs-account OAuth settings are present."""
    return all(os.getenv(name, "").strip() for name in _ENV_VARS)


def get_client() -> gspread.Client:
    """Return a gspread client for the chairs account; raises when the login is incomplete."""
    if not is_configured():
        raise RuntimeError(f"Google login is incomplete; set all of {', '.join(_ENV_VARS)}")
    creds = Credentials(
        token=None,
        refresh_token=os.environ["POINTS_OAUTH_REFRESH_TOKEN"].strip(),
        client_id=os.environ["POINTS_OAUTH_CLIENT_ID"].strip(),
        client_secret=os.environ["POINTS_OAUTH_CLIENT_SECRET"].strip(),
        token_uri=_TOKEN_URI,
        scopes=SCOPES,
    )
    # Backoff: one Forms pass reads ~2 requests per response tab, past the 60/min read quota.
    client = gspread.authorize(creds, http_client=gspread.BackOffHTTPClient)
    client.set_timeout(30)
    return client
