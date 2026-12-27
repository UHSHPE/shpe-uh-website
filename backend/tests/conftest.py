import pytest
import os
import secrets
from datetime import date, timedelta

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlmodel.pool import StaticPool

from database import get_session
from services.dependencies import get_current_user
from services.time_services import utcnow
from models.event import Event
from models.user.user import User
from models.user.user_enums import (
    Classification,
    Colleges,
    ExpGradDate,
    Gender,
    GPA,
    MembershipStatus,
    Role,
    ShirtSize,
)

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://shpe:shpe_dev_password@localhost:5433/shpe_test",
)


# slowapi's in-memory counters persist across tests in the same process —
# reset them so rate-limited endpoints (/login, /password-reset/request)
# don't 429 unrelated tests.
@pytest.fixture(autouse=True)
def reset_rate_limiter():
    from services.rate_limit import limiter

    limiter.reset()
    yield


# Square charges read SQUARE_* env vars at call time — clear them so tests
# always run in dev-mode no-op and never hit the real Square API, no matter
# what the developer's backend/.env contains (load_dotenv() leaks .env into
# the test process).
@pytest.fixture(autouse=True)
def disable_square_payments(monkeypatch):
    # Import main BEFORE clearing: the client fixtures lazily `from main
    # import app`, and the first such import runs every route module's
    # load_dotenv(), which would re-leak .env into os.environ mid-test.
    import main  # noqa: F401

    for var in ("SQUARE_ACCESS_TOKEN", "SQUARE_LOCATION_ID", "SQUARE_ENVIRONMENT"):
        monkeypatch.delenv(var, raising=False)
# The breached-password check hits the Have I Been Pwned API from /signup and
# /password-reset/confirm — stub it out so tests never touch the network.
# Route code calls it as a module attribute (hibp_services.is_password_pwned),
# so patching the module works. Tests that need a "pwned" answer monkeypatch
# it again to True in their own body (fixtures apply before the test runs).
@pytest.fixture(autouse=True)
def disable_hibp_check(monkeypatch):
    from services import hibp_services

    monkeypatch.setattr(hibp_services, "is_password_pwned", lambda password: False)


# Drive sync reads GDRIVE_* env vars at call time — clear them so tests are
# always in dev-mode no-op and never hit the real Google Drive API, no matter
# what the developer's backend/.env contains.
@pytest.fixture(autouse=True)
def disable_drive_sync(monkeypatch):
    for var in (
        "GDRIVE_RESUME_FOLDER_ID",
        "GDRIVE_OAUTH_CLIENT_ID",
        "GDRIVE_OAUTH_CLIENT_SECRET",
        "GDRIVE_OAUTH_REFRESH_TOKEN",
    ):
        monkeypatch.delenv(var, raising=False)


# Event tracker sync reads SHEET_ID at call time —
# clear it so tests are always in dev-mode no-op and never hit the real
# Google Sheet, no matter what the developer's backend/.env contains.
@pytest.fixture(autouse=True)
def disable_event_tracker_sync(monkeypatch):
    # Import main first, or its load_dotenv() would re-leak SHEET_ID after this.
    import main  # noqa: F401

    monkeypatch.delenv("SHEET_ID", raising=False)


@pytest.fixture(autouse=True)
def disable_google_oauth(monkeypatch):
    """Keep tests from logging in to Google as the chairs account, which the
    event sync and the Forms import share."""
    import main  # noqa: F401 -- before clearing, as in disable_event_tracker_sync

    for var in ("POINTS_OAUTH_CLIENT_ID", "POINTS_OAUTH_CLIENT_SECRET", "POINTS_OAUTH_REFRESH_TOKEN"):
        monkeypatch.delenv(var, raising=False)


@pytest.fixture(autouse=True)
def disable_forms_import(monkeypatch):
    """Keep tests from reading the live points sheet."""
    # Import main first: autouse fixtures run alphabetically, so the first
    # `import main` (disable_square_payments) would otherwise re-leak .env after this.
    import main  # noqa: F401

    monkeypatch.delenv("POINTS_SHEET_ID", raising=False)


@pytest.fixture(autouse=True)
def disable_dues_import_sync(monkeypatch):
    """Keep tests from using the live membership spreadsheet."""
    monkeypatch.delenv("DUES_SHEET_ID", raising=False)
    monkeypatch.delenv("DUES_TRACKER_CREDENTIALS", raising=False)


@pytest.fixture(autouse=True)
def disable_slack_invite(monkeypatch):
    """Hide a developer's real SLACK_URL so only tests that set it see the
    invite block on a dues receipt."""
    monkeypatch.delenv("SLACK_URL", raising=False)


# send_email branches on SMTP_HOST at call time, so a developer with real SMTP
# credentials in backend/.env would have tests mailing live addresses through
# the chapter's relay — and, now that signup 502s on a failed send, a relay
# that merely rate-limits them would fail unrelated tests with a confusing
# error. Nothing here needs real SMTP: tests that assert on email content
# monkeypatch send_email where it is imported.
@pytest.fixture(autouse=True)
def disable_smtp(monkeypatch):
    for var in (
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_PASSWORD",
        "EMAIL_FROM",
    ):
        monkeypatch.delenv(var, raising=False)


@pytest.fixture(scope="session")
def engine():
    name = TEST_DATABASE_URL.rsplit("/", 1)[-1].split("?")[0]
    if not name.endswith("_test"):
        pytest.exit(f"refusing to run against {name!r} — database name must end in _test")
    eng = create_engine(TEST_DATABASE_URL)
    SQLModel.metadata.drop_all(eng)
    SQLModel.metadata.create_all(eng)
    yield eng
    eng.dispose()


@pytest.fixture
def session(engine):
    connection = engine.connect()
    transaction = connection.begin()
    sess = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield sess
    sess.close()
    transaction.rollback()
    connection.close()

def make_user(session, **overrides):
    fields = dict(
        first_name="Test",
        last_name="User",
        cougarnet_email="test@cougarnet.uh.edu",
        personal_email="test@gmail.com",
        role=Role.member,
        points=0,
        phone_num="713-555-1234",
        psid="1234567",
        birthday=date(2000, 1, 1),
        gender=Gender.male,
        first_gen=True,
        college=Colleges.nsm,
        major="Computer Science",
        classification=Classification.senior,
        gpa=GPA.gpa_350_400,
        exp_grad_date=ExpGradDate.spring_2027,
        in_slack=True,
        is_returning=MembershipStatus.new,
        is_national_member=True,
        shirt_size=ShirtSize.m,
        hashed_password="not-a-real-hash",
        email_verified=True,
    )
    fields.update(overrides)
    user = User(**fields)
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def make_event(session, *, start_in=timedelta(days=7), **overrides):
    fields = dict(
        title="General Meeting",
        description="A test event",
        location="PGH 232",
        start_time=utcnow() + start_in,
        end_time=None,
        points_value=10,
        event_type="General Meeting",
        sign_in_code=secrets.token_urlsafe(16),
        sign_out_code=secrets.token_urlsafe(16),
    )
    fields.update(overrides)
    event = Event(**fields)
    session.add(event)
    session.commit()
    session.refresh(event)
    return event


@pytest.fixture
def user(session):
    return make_user(session)


@pytest.fixture
def client(session, user):
    from main import app

    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_current_user] = lambda: user
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def unauth_client(session):
    from main import app

    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()
