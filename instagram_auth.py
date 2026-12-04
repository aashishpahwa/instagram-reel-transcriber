"""Instagram sign-in with the creator's own username and password.

The product asks a creator for their Instagram credentials once, signs in the
way instagram.com's own login page does, and keeps the resulting web session
cookies (sessionid, csrftoken, ds_user_id, ...) for that app user. Those are
exactly the cookies the rest of app.py already drives yt-dlp and the private web
API with - this module just obtains them per user instead of per server.

Pure on purpose: no database, no Flask. app.py owns storage (instagram_accounts
table) and decides when to call login / two_factor / session_ok. Everything that
touches Instagram's login flow is here, so swapping the method later (official
API, a browser-based login, a different library) is a one-file change.

Credentials and cookies are encrypted at rest with Fernet. The key comes from
CREDENTIALS_KEY (env) or, failing that, data/credentials.key, generated once.
Losing the key only means every creator signs in again.

Instagram's answers worth knowing:
  {"authenticated": true, "userId": "..."}                 success; cookies set
  {"authenticated": false, "user": true}                   wrong password
  {"authenticated": false, "user": false}                  unknown username
  {"two_factor_required": true, "two_factor_info": {...}}  code needed; keep the session
  {"checkpoint_url": "/challenge/..."}                     Instagram wants a tap in the app / email code
  {"message": "checkpoint_required"}                       same thing, other shape
  HTML / 429                                               rate limited or blocked for this IP
"""

import json
import os
import re
import sys
import time
from pathlib import Path

import requests
from cryptography.fernet import Fernet, InvalidToken

BASE = "https://www.instagram.com"
WEB_APP_ID = "936619743392459"
USER_AGENT = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36")
TIMEOUT = 30


class LoginError(Exception):
    """Something the user can act on: wrong password, unknown handle, rate limit."""


class TwoFactorRequired(Exception):
    def __init__(self, identifier, methods, pending):
        super().__init__("two_factor")
        self.identifier = identifier
        self.methods = methods      # e.g. ["app", "sms"]
        self.pending = pending      # what two_factor() needs to finish: {csrf, cookies, identifier, username}


class CheckpointRequired(Exception):
    def __init__(self, url, message):
        super().__init__(message)
        self.url = url


# ----------------------------------------------------------------- crypto ----

_fernet = None


def _key_path():
    return Path(__file__).parent / "data" / "credentials.key"


def _fernet_instance():
    global _fernet
    if _fernet is not None:
        return _fernet
    key = (os.environ.get("CREDENTIALS_KEY") or "").strip()
    if not key:
        path = _key_path()
        if path.exists():
            key = path.read_text(encoding="utf-8").strip()
        else:
            key = Fernet.generate_key().decode("ascii")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(key, encoding="utf-8")
            try:
                os.chmod(path, 0o600)
            except OSError:
                pass
            print(f"[instagram_auth] generated {path} - back it up or set CREDENTIALS_KEY; losing it means "
                  "every creator signs in again", file=sys.stderr)
    _fernet = Fernet(key.encode("ascii"))
    return _fernet


def encrypt(value):
    """str or JSON-able -> opaque token string. None stays None."""
    if value is None:
        return None
    raw = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return _fernet_instance().encrypt(raw.encode("utf-8")).decode("ascii")


def decrypt(token, as_json=False):
    if not token:
        return None
    try:
        raw = _fernet_instance().decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None
    if as_json:
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None
    return raw


# ---------------------------------------------------------------- session ----

def _new_session(cookies=None):
    s = requests.Session()
    s.headers.update({"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9",
                      "Accept": "*/*", "X-IG-App-ID": WEB_APP_ID})
    for name, value in (cookies or {}).items():
        s.cookies.set(name, value, domain=".instagram.com", path="/")
    return s


def _csrf(session):
    """The login page sets csrftoken (and mid / ig_did) on a plain GET."""
    try:
        session.get(f"{BASE}/accounts/login/", timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise LoginError(f"Couldn't reach Instagram: {exc}")
    token = session.cookies.get("csrftoken")
    if not token:
        # Some edges only hand it out on the shared-data call.
        try:
            r = session.get(f"{BASE}/api/v1/web/data/shared_data/", timeout=TIMEOUT)
            token = session.cookies.get("csrftoken") or (r.json().get("config") or {}).get("csrf_token")
        except Exception:
            token = None
    if not token:
        raise LoginError("Instagram didn't start a session for this server - it may be rate limiting the IP. "
                         "Try again in a few minutes.")
    return token


def _ajax_headers(csrf, referer):
    return {"X-CSRFToken": csrf, "X-Requested-With": "XMLHttpRequest", "X-Instagram-AJAX": "1010",
            "X-ASBD-ID": "129477", "Referer": referer, "Origin": BASE,
            "Content-Type": "application/x-www-form-urlencoded"}


def _parse(resp):
    try:
        return resp.json()
    except ValueError:
        if resp.status_code == 429:
            raise LoginError("Instagram is rate limiting sign-ins from this server. Wait 10-15 minutes and try again.")
        raise LoginError(f"Instagram answered the sign-in with HTTP {resp.status_code} instead of a result. "
                         "It may be blocking automated sign-ins from this server's IP.")


def _cookie_dict(session):
    return {c.name: c.value for c in session.cookies if "instagram.com" in (c.domain or "")}


def _finish(session, data, username):
    cookies = _cookie_dict(session)
    if not cookies.get("sessionid"):
        raise LoginError("Instagram said the sign-in worked but set no session. Try again.")
    return {"cookies": cookies, "ds_user_id": cookies.get("ds_user_id") or str(data.get("userId") or ""),
            "username": username}


def _raise_for(data, session, username):
    """Interpret a login-shaped answer; raises unless it is a success."""
    if data.get("two_factor_required"):
        info = data.get("two_factor_info") or {}
        methods = []
        if info.get("totp_two_factor_on"):
            methods.append("app")
        if info.get("sms_two_factor_on"):
            methods.append("sms")
        if info.get("whatsapp_two_factor_on"):
            methods.append("whatsapp")
        pending = {"username": info.get("username") or username, "identifier": info.get("two_factor_identifier"),
                   "csrf": session.cookies.get("csrftoken") or "", "cookies": _cookie_dict(session),
                   "obfuscated_phone": info.get("obfuscated_phone_number"), "methods": methods or ["app"],
                   # When an authenticator app is on, Instagram does NOT text a code
                   # unless asked (request_sms); the app's code is what it expects.
                   "sms_sent": bool(info.get("sms_two_factor_on") and not info.get("totp_two_factor_on"))}
        raise TwoFactorRequired(pending["identifier"], methods or ["app"], pending)
    if data.get("checkpoint_url") or data.get("message") == "checkpoint_required":
        raise CheckpointRequired(data.get("checkpoint_url"),
                                 "Instagram wants you to confirm this sign-in. Open the Instagram app (or your email), "
                                 "approve the login attempt, then try again here.")
    if data.get("spam"):
        raise LoginError("Instagram flagged this sign-in as automated. Wait a while and try again.")
    if data.get("status") == "fail" and data.get("message"):
        raise LoginError(f"Instagram: {data['message']}")
    if not data.get("authenticated"):
        if data.get("user") is False:
            raise LoginError("Instagram doesn't know that username.")
        raise LoginError("Wrong password for that Instagram account.")


def login(username, password):
    """Sign in. Returns {"cookies", "ds_user_id", "username"} or raises
    LoginError / TwoFactorRequired / CheckpointRequired."""
    username = (username or "").strip().lstrip("@").lower()
    if not re.fullmatch(r"[a-z0-9_.]{1,30}", username):
        raise LoginError("That doesn't look like an Instagram username.")
    if not password:
        raise LoginError("Enter the account's password.")
    session = _new_session()
    csrf = _csrf(session)
    enc_password = f"#PWD_INSTAGRAM_BROWSER:0:{int(time.time())}:{password}"
    try:
        resp = session.post(f"{BASE}/api/v1/web/accounts/login/ajax/",
                            data={"username": username, "enc_password": enc_password, "queryParams": "{}",
                                  "optIntoOneTap": "false", "trustedDeviceRecords": "{}"},
                            headers=_ajax_headers(csrf, f"{BASE}/accounts/login/"), timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise LoginError(f"Couldn't reach Instagram: {exc}")
    data = _parse(resp)
    _raise_for(data, session, username)
    return _finish(session, data, username)


def two_factor(pending, code):
    """Second step after TwoFactorRequired. `pending` is what the exception
    carried (persist it encrypted between the two requests)."""
    code = re.sub(r"\D", "", code or "")
    if len(code) < 6:
        raise LoginError("Enter the 6-digit code.")
    session = _new_session(pending.get("cookies"))
    csrf = pending.get("csrf") or session.cookies.get("csrftoken") or ""
    try:
        resp = session.post(f"{BASE}/api/v1/web/accounts/login/ajax/two_factor/",
                            data={"username": pending["username"], "verificationCode": code,
                                  "identifier": pending["identifier"], "queryParams": "{}", "trust_signal": "true"},
                            headers=_ajax_headers(csrf, f"{BASE}/accounts/login/two_factor?next=%2F"), timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise LoginError(f"Couldn't reach Instagram: {exc}")
    data = _parse(resp)
    if not data.get("authenticated"):
        msg = str(data.get("message") or "")
        if "checkpoint" in msg:
            raise CheckpointRequired(data.get("checkpoint_url"),
                                     "Instagram wants you to approve this sign-in in the app, then try again.")
        raise LoginError(f"Instagram: {msg}" if msg else "That code didn't work. Check it and try again.")
    return _finish(session, data, pending["username"])


def request_sms(pending):
    """Ask Instagram to text the 2FA code to the account's phone. Needed when an
    authenticator app is enabled (then nothing is sent automatically) or when
    the first text didn't arrive. Returns the updated `pending` to persist."""
    session = _new_session(pending.get("cookies"))
    csrf = pending.get("csrf") or session.cookies.get("csrftoken") or ""
    try:
        resp = session.post(f"{BASE}/api/v1/web/accounts/send_two_factor_login_sms/",
                            data={"username": pending["username"], "identifier": pending["identifier"], "queryParams": "{}"},
                            headers=_ajax_headers(csrf, f"{BASE}/accounts/login/two_factor?next=%2F"), timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise LoginError(f"Couldn't reach Instagram: {exc}")
    data = _parse(resp)
    if data.get("status") != "ok":
        raise LoginError(f"Instagram wouldn't send a text: {data.get('message') or 'try again in a minute'}")
    info = data.get("two_factor_info") or {}
    updated = dict(pending)
    if info.get("two_factor_identifier"):
        updated["identifier"] = info["two_factor_identifier"]
    if info.get("obfuscated_phone_number"):
        updated["obfuscated_phone"] = info["obfuscated_phone_number"]
    updated["cookies"] = _cookie_dict(session) or pending.get("cookies")
    updated["csrf"] = session.cookies.get("csrftoken") or csrf
    updated["sms_sent"] = True
    return updated


def session_ok(cookies):
    """True if the session still answers as a logged-in user, False if it is
    dead, None if Instagram couldn't be asked (network / rate limit)."""
    if not (cookies or {}).get("sessionid"):
        return False
    session = _new_session(cookies)
    try:
        r = session.get(f"{BASE}/api/v1/accounts/current_user/?edit=true", timeout=TIMEOUT,
                        headers={"X-CSRFToken": cookies.get("csrftoken", ""), "Referer": f"{BASE}/"})
    except requests.RequestException:
        return None
    if r.status_code == 200:
        try:
            return bool((r.json().get("user") or {}).get("pk"))
        except ValueError:
            return None
    if r.status_code in (401, 403):
        return False
    return None


def to_netscape(cookies):
    """The cookies.txt text yt-dlp reads (cookiefile=)."""
    exp = int(time.time()) + 365 * 86400
    lines = ["# Netscape HTTP Cookie File", "# Written by instagram_auth.py", ""]
    for name, value in (cookies or {}).items():
        lines.append("\t".join([".instagram.com", "TRUE", "/", "TRUE", str(exp), name, value]))
    return "\n".join(lines) + "\n"
