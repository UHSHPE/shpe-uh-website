"""Login must not hold a database connection while it hashes the password.

Releasing it means the user's row can change mid-hash, so these also cover what
login does when it reloads the row. `during_hash` runs a callback at that exact
moment; `other_request` writes on the raw connection, so the route's session
doesn't know the row changed — just like a real second request."""
from datetime import timedelta

import pytest
from sqlalchemy import delete, update

from models.user.user import User
from routes.auth_routes import LOCKOUT_THRESHOLD
from security import hashing
from services.time_services import utcnow
from tests.conftest import make_user

PASSWORD = "correct-horse-battery"
WRONG = "wrong-password-guess"


@pytest.fixture
def login_user(session):
    return make_user(session, hashed_password=hashing.get_password_hash(PASSWORD))


@pytest.fixture
def during_hash(monkeypatch):
    real = hashing._password_hash

    def install(callback):
        class Hasher:
            def verify(self, password, hashed_password):
                callback()
                return real.verify(password, hashed_password)

        monkeypatch.setattr(hashing, "_password_hash", Hasher())

    return install


def other_request(session, statement):
    session.get_bind().execute(statement)


def login(client, user_email, password):
    return client.post("/login", data={"username": user_email, "password": password})


def test_no_connection_held_while_hashing(unauth_client, session, login_user, during_hash):
    held = []
    # A session holds a connection exactly as long as it is in a transaction.
    during_hash(lambda: held.append(session.in_transaction()))

    assert login(unauth_client, login_user.cougarnet_email, PASSWORD).status_code == 200
    assert held == [False]


def test_simultaneous_failures_are_all_counted(unauth_client, session, login_user, during_hash):
    email, user_id = login_user.cougarnet_email, login_user.id
    during_hash(lambda: other_request(
        session, update(User).where(User.id == user_id).values(failed_login_count=1)))

    assert login(unauth_client, email, WRONG).status_code == 401

    session.refresh(login_user)
    assert login_user.failed_login_count == 2


def test_lock_set_while_hashing_is_respected(unauth_client, session, login_user, during_hash):
    email, user_id = login_user.cougarnet_email, login_user.id
    locked_until = utcnow() + timedelta(minutes=5)
    during_hash(lambda: other_request(
        session, update(User).where(User.id == user_id).values(
            failed_login_count=LOCKOUT_THRESHOLD, locked_until=locked_until)))

    assert login(unauth_client, email, PASSWORD).status_code == 429

    session.refresh(login_user)
    assert login_user.failed_login_count == LOCKOUT_THRESHOLD
    assert login_user.locked_until == locked_until


def test_account_deleted_while_hashing_returns_401(unauth_client, session, login_user, during_hash):
    email, user_id = login_user.cougarnet_email, login_user.id
    during_hash(lambda: other_request(session, delete(User).where(User.id == user_id)))

    assert login(unauth_client, email, PASSWORD).status_code == 401
