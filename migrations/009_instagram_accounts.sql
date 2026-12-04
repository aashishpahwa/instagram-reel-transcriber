-- Per-user Instagram sign-in (replaces the one-session-per-server cookies file
-- for anyone who has signed in through the product).
--
-- A creator signs in with their own username and password once; the web
-- session cookies that come back are what yt-dlp and the private web API
-- calls use for everything that user does (downloads, view counts, their
-- account listing). Both the password and the cookies are Fernet-encrypted
-- (instagram_auth.py); the password is kept only so an expired session can be
-- renewed without asking again, and is wiped on disconnect.
--
-- status: pending     sign-in started, nothing usable yet
--         two_factor  Instagram asked for a code; pending_enc holds the half-finished login
--         checkpoint  Instagram wants the login approved in the app / by email
--         ok          cookies_enc is a live session
--         expired     the session stopped answering; a re-login is needed (or runs on its own)
--         error       last attempt failed; see error

BEGIN;

CREATE TABLE IF NOT EXISTS instagram_accounts (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  username text NOT NULL,
  ds_user_id text,
  password_enc text,
  cookies_enc text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'two_factor', 'checkpoint', 'ok', 'expired', 'error')),
  pending_enc text,
  error text,
  logged_in_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
