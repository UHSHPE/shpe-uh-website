# API tests for chair-created committee meetings: POST and GET /events/meetings,
# PATCH and DELETE /events/meetings/{id}. The chair sends only a start time; the
# committee comes from their role, so the body never names one.

from datetime import timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from database import get_session
from models.committee import CommitteeMembership
from models.event import Event
from models.event_host import EventHost
from models.event_reminder import EventReminder
from models.user.user_enums import Role
from services.attendance_services import record_sign_in
from services.dependencies import get_current_user
from services.event_tracker_services import SHEET_TZ
from services.time_services import utcnow
from tests.conftest import make_event, make_user
from tests.event_tests.conftest import link_host, make_committee, make_meeting


LOCKED = "This meeting has already started or been scanned, so it can't be changed."
DAY_TAKEN = "Your committee already has a meeting that day."


def central_7pm(days=7):
    """7 PM Central that many days out. 7 PM is already tomorrow in UTC, so
    these also catch a day compared in the wrong timezone."""
    return (
        (utcnow() + timedelta(days=days))
        .replace(tzinfo=timezone.utc)
        .astimezone(SHEET_TZ)
        .replace(hour=19, minute=0, second=0, microsecond=0)
    )


def naive_utc(local):
    return local.astimezone(timezone.utc).replace(tzinfo=None)


def central_7pm_next_week():
    """(ISO string with offset as the browser sends it, expected naive-UTC start_time)."""
    local = central_7pm()
    return local.isoformat(), naive_utc(local)


def meetings_in_db(session):
    return session.exec(select(Event).where(Event.is_committee_meeting == True)).all()  # noqa: E712


# --- POST /events/meetings ---

def test_chair_creates_a_meeting_for_their_committee(chair_client, session, committee):
    start, expected_start = central_7pm_next_week()

    resp = chair_client.post("/events/meetings", json={"start_time": start})

    assert resp.status_code == 201
    [meeting] = meetings_in_db(session)
    assert meeting.title == "Social Meeting"
    assert meeting.start_time == expected_start
    assert meeting.end_time is None
    assert meeting.sheet_row is None
    assert meeting.event_type == "social"
    assert meeting.sign_in_code
    assert meeting.sign_out_code is None
    hosts = session.exec(select(EventHost).where(EventHost.event_id == meeting.id)).all()
    assert [h.committee_id for h in hosts] == [committee.id]


def test_a_committee_id_in_the_body_is_ignored(chair_client, session, committee):
    outreach = make_committee(session, name="Outreach", chair_role=Role.outreach_chair)
    start, _ = central_7pm_next_week()

    resp = chair_client.post("/events/meetings", json={"start_time": start, "committee_id": outreach.id})

    assert resp.status_code == 201
    [meeting] = meetings_in_db(session)
    hosts = session.exec(select(EventHost).where(EventHost.event_id == meeting.id)).all()
    assert [h.committee_id for h in hosts] == [committee.id]


def test_a_regular_member_cannot_create_a_meeting(client, session):
    start, _ = central_7pm_next_week()

    resp = client.post("/events/meetings", json={"start_time": start})

    assert resp.status_code == 403
    assert meetings_in_db(session) == []


def test_a_stale_chair_row_without_the_chair_role_cannot_create(session, committee):
    # Access follows the live role, so a demoted chair loses it immediately.
    from main import app

    former = make_user(
        session,
        cougarnet_email="former@cougarnet.uh.edu",
        personal_email="former@gmail.com",
        psid="3333333",
        role=Role.member,
    )
    session.add(CommitteeMembership(user_id=former.id, committee_id=committee.id, status=True, is_chair=True))
    session.commit()
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_current_user] = lambda: former
    try:
        start, _ = central_7pm_next_week()
        resp = TestClient(app).post("/events/meetings", json={"start_time": start})
    finally:
        app.dependency_overrides.clear()

    assert resp.status_code == 403
    assert meetings_in_db(session) == []


@pytest.mark.parametrize("body", [
    {},
    {"start_time": "tomorrow"},
    {"start_time": "2026-12-03"},   # a date with no time
    {"start_time": (utcnow() - timedelta(hours=1)).replace(tzinfo=timezone.utc).isoformat()},   # in the past
])
def test_bad_start_time_is_rejected(chair_client, session, body):
    resp = chair_client.post("/events/meetings", json=body)

    assert resp.status_code == 422
    assert meetings_in_db(session) == []


# --- GET /events/meetings ---

def test_listing_shows_only_this_committees_live_meetings(chair_client, session, committee):
    outreach = make_committee(session, name="Outreach", chair_role=Role.outreach_chair)
    mine = make_meeting(session, committee)
    make_meeting(session, committee, deleted_at=utcnow())
    make_meeting(session, outreach)
    regular = make_event(session, title="Mixer", event_type="social")
    link_host(session, regular, committee)

    resp = chair_client.get("/events/meetings")

    assert resp.status_code == 200
    assert [m["id"] for m in resp.json()] == [mine.id]


def test_a_regular_member_cannot_list_meetings(client):
    assert client.get("/events/meetings").status_code == 403


# --- can_manage ---

def test_a_created_meeting_is_manageable_by_its_chair(chair_client, committee):
    start, _ = central_7pm_next_week()

    body = chair_client.post("/events/meetings", json={"start_time": start}).json()

    assert body["is_committee_meeting"] is True
    assert body["can_manage"] is True


def test_listing_marks_locked_meetings_unmanageable(chair_client, session, committee, user):
    started = make_meeting(session, committee, start_in=timedelta(minutes=-5))
    scanned = make_meeting(session, committee, start_in=timedelta(minutes=30))
    record_sign_in(session, user, scanned)
    open_meeting = make_meeting(session, committee)

    rows = chair_client.get("/events/meetings").json()

    assert {r["id"]: r["can_manage"] for r in rows} == {
        started.id: False, scanned.id: False, open_meeting.id: True,
    }


# --- PATCH /events/meetings/{id} ---

def test_chair_moves_their_meeting(chair_client, session, committee):
    meeting = make_meeting(session, committee, sign_in_code="downloaded-qr")
    new_start = central_7pm(days=10)

    resp = chair_client.patch(f"/events/meetings/{meeting.id}", json={"start_time": new_start.isoformat()})

    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == meeting.id
    assert body["sign_in_code"] == "downloaded-qr"   # a downloaded QR still works
    assert body["can_manage"] is True
    session.refresh(meeting)
    assert meeting.start_time == naive_utc(new_start)
    assert meeting.sign_in_code == "downloaded-qr"
    assert meeting.sign_out_code is None
    assert meeting.title == "Social Meeting"


def test_moving_a_meeting_moves_its_reminders(chair_client, session, committee, user):
    # Members can't set one on a meeting, but anything that moves start_time
    # must keep stored reminders in step.
    meeting = make_meeting(session, committee)
    reminder = EventReminder(user_id=user.id, event_id=meeting.id, remind_at=utcnow())
    session.add(reminder)
    session.commit()
    new_start = central_7pm(days=10)

    chair_client.patch(f"/events/meetings/{meeting.id}", json={"start_time": new_start.isoformat()})

    session.refresh(reminder)
    assert reminder.remind_at == naive_utc(new_start) - timedelta(hours=24)


def test_a_meeting_cannot_be_moved_into_the_past(chair_client, session, committee):
    meeting = make_meeting(session, committee)
    before = meeting.start_time
    past = (utcnow() - timedelta(hours=1)).replace(tzinfo=timezone.utc).isoformat()

    resp = chair_client.patch(f"/events/meetings/{meeting.id}", json={"start_time": past})

    assert resp.status_code == 422
    session.refresh(meeting)
    assert meeting.start_time == before


# --- DELETE /events/meetings/{id} ---

def test_chair_deletes_their_meeting_softly(chair_client, session, committee):
    meeting = make_meeting(session, committee)

    resp = chair_client.delete(f"/events/meetings/{meeting.id}")

    assert resp.status_code == 204
    session.refresh(meeting)   # raises if the row were gone
    assert meeting.deleted_at is not None
    assert chair_client.get("/events/meetings").json() == []
    assert chair_client.get(f"/events/code/{meeting.sign_in_code}").status_code == 404


# --- who may edit and delete, and until when ---

def change(client, method, event_id):
    """PATCH with a valid body, or DELETE -- the two share every rule below."""
    body = {"json": {"start_time": central_7pm(days=10).isoformat()}} if method == "PATCH" else {}
    return client.request(method, f"/events/meetings/{event_id}", **body)


both_methods = pytest.mark.parametrize("method", ["PATCH", "DELETE"])


def assert_unchanged(session, event, start_time):
    session.refresh(event)
    assert event.start_time == start_time
    assert event.deleted_at is None


@both_methods
def test_a_regular_member_cannot_change_a_meeting(client, session, committee, method):
    meeting = make_meeting(session, committee)
    before = meeting.start_time

    resp = change(client, method, meeting.id)

    assert resp.status_code == 403
    assert resp.json()["detail"] == "Only committee chairs can manage committee meetings"
    assert_unchanged(session, meeting, before)


@both_methods
def test_the_president_cannot_change_a_meeting(president_client, session, committee, method):
    meeting = make_meeting(session, committee)
    before = meeting.start_time

    assert change(president_client, method, meeting.id).status_code == 403
    assert_unchanged(session, meeting, before)


@both_methods
def test_another_committees_meeting_is_a_404(chair_client, session, method):
    outreach = make_committee(session, name="Outreach", chair_role=Role.outreach_chair)
    meeting = make_meeting(session, outreach)
    before = meeting.start_time

    resp = change(chair_client, method, meeting.id)

    assert resp.status_code == 404
    assert resp.json()["detail"] == "Meeting not found"
    assert_unchanged(session, meeting, before)


@both_methods
def test_a_hosted_event_that_is_not_a_meeting_is_a_404(chair_client, session, committee, method):
    # The sheet owns its events; a chair must not edit one through this route.
    event = make_event(session, title="Mixer", event_type="social", sheet_row=5)
    link_host(session, event, committee)
    before = event.start_time

    assert change(chair_client, method, event.id).status_code == 404
    assert_unchanged(session, event, before)


@both_methods
def test_a_deleted_or_unknown_meeting_is_a_404(chair_client, session, committee, method):
    deleted = make_meeting(session, committee, deleted_at=utcnow())

    assert change(chair_client, method, deleted.id).status_code == 404
    assert change(chair_client, method, 999999).status_code == 404


@both_methods
def test_a_started_meeting_is_locked(chair_client, session, committee, method):
    meeting = make_meeting(session, committee, start_in=timedelta(minutes=-1))
    before = meeting.start_time

    resp = change(chair_client, method, meeting.id)

    assert resp.status_code == 409
    assert resp.json()["detail"] == LOCKED
    assert_unchanged(session, meeting, before)


@both_methods
def test_a_scanned_meeting_is_locked_before_it_starts(chair_client, session, committee, user, method):
    # Check-in opens an hour early, so a scan can land before start_time.
    meeting = make_meeting(session, committee, start_in=timedelta(minutes=30))
    before = meeting.start_time
    record_sign_in(session, user, meeting)

    resp = change(chair_client, method, meeting.id)

    assert resp.status_code == 409
    assert resp.json()["detail"] == LOCKED
    assert_unchanged(session, meeting, before)


# --- one meeting per committee per Central day ---

def test_a_second_meeting_on_the_same_central_day_is_rejected(chair_client, session, committee):
    evening = central_7pm()
    make_meeting(session, committee, start_time=naive_utc(evening))

    # 10 AM and 7 PM Central are one Central day but two UTC days.
    resp = chair_client.post("/events/meetings", json={"start_time": evening.replace(hour=10).isoformat()})

    assert resp.status_code == 409
    assert resp.json()["detail"] == DAY_TAKEN
    assert len(meetings_in_db(session)) == 1


def test_the_next_central_day_is_free(chair_client, session, committee):
    evening = central_7pm()
    make_meeting(session, committee, start_time=naive_utc(evening))

    # 10 AM the next Central day shares a UTC day with 7 PM the night before.
    next_morning = evening.replace(hour=10) + timedelta(days=1)
    resp = chair_client.post("/events/meetings", json={"start_time": next_morning.isoformat()})

    assert resp.status_code == 201


def test_other_events_and_committees_do_not_take_the_day(chair_client, session, committee):
    start = central_7pm()
    outreach = make_committee(session, name="Outreach", chair_role=Role.outreach_chair)
    make_meeting(session, outreach, start_time=naive_utc(start))
    mixer = make_event(session, title="Mixer", event_type="social", start_time=naive_utc(start))
    link_host(session, mixer, committee)

    assert chair_client.post("/events/meetings", json={"start_time": start.isoformat()}).status_code == 201


def test_a_deleted_meeting_frees_its_day(chair_client, session, committee):
    start = central_7pm()
    meeting = make_meeting(session, committee, start_time=naive_utc(start))
    chair_client.delete(f"/events/meetings/{meeting.id}")

    assert chair_client.post("/events/meetings", json={"start_time": start.isoformat()}).status_code == 201


def test_a_meeting_cannot_move_onto_another_meetings_day(chair_client, session, committee):
    taken = central_7pm()
    make_meeting(session, committee, start_time=naive_utc(taken))
    meeting = make_meeting(session, committee, start_time=naive_utc(taken + timedelta(days=3)))
    before = meeting.start_time

    resp = chair_client.patch(
        f"/events/meetings/{meeting.id}", json={"start_time": taken.replace(hour=10).isoformat()},
    )

    assert resp.status_code == 409
    assert resp.json()["detail"] == DAY_TAKEN
    assert_unchanged(session, meeting, before)


def test_a_meeting_can_change_time_within_its_own_day(chair_client, session, committee):
    start = central_7pm()
    meeting = make_meeting(session, committee, start_time=naive_utc(start))
    earlier = start.replace(hour=18)

    resp = chair_client.patch(f"/events/meetings/{meeting.id}", json={"start_time": earlier.isoformat()})

    assert resp.status_code == 200
    session.refresh(meeting)
    assert meeting.start_time == naive_utc(earlier)
