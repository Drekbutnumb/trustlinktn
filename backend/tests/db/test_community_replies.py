"""Replies (COM-6): following a post and being told of new replies, a PDF and photos in a reply
with the automatic check (numbers, faces) and the mask, and @mentions of members and stores.
Hard rules: nobody is suggested or listed by a mention, the text rules apply to a reply that names
someone, a phone number visible in a picture never goes public, a PDF is never in a post."""

import io
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from PIL import Image as PILImage
from sqlalchemy import select, update

from app.models.community import Media
from app.models.images import Notification
from app.models.system import Setting
from app.models.users import User
from app.services import imaging
from app.services.community import media as media_module
from app.services.imaging import Box
from app.services.ocr import OcrWord
from tests.db.test_community_core import upload_media
from tests.images import make_image
from tests.signup_flow import nickname_for

API = "/api/v1"
ADMIN, AUTHOR, OTHER, THIRD = "22920001", "22920002", "22920003", "22920004"
PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"


class FakeOcr:
    name = "fake"

    def __init__(self, words=(), fail=False):
        self.words, self.fail = list(words), fail

    def read(self, img):
        if self.fail:
            raise RuntimeError("the engine is down")
        return self.words


NUMBER_LINE = OcrWord("w0", "Tel 22 111 111", Box(40, 100, 160, 24))
NUMBER_BOX = {"x": 0.125, "y": 0.4167, "w": 0.5, "h": 0.1}  # as fractions of 320 x 240


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
        "community_new_account_limit_factor": 1.0,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


@pytest.fixture(autouse=True)
def no_real_ocr(monkeypatch):
    """The picture check reads nothing (and finds no face) unless a test says otherwise."""

    async def no_faces(img):
        return []

    monkeypatch.setattr(media_module, "get_ocr_engine", lambda: FakeOcr())
    monkeypatch.setattr(imaging, "find_faces", no_faces)


def code(r) -> str:
    return r.json()["error"]["code"]


async def set_setting(session, key, value):
    session.add(Setting(key=key, value=value))
    await session.commit()


async def member(signup, session, phone: str, role: str | None = None):
    headers, uid = await signup(phone)
    values: dict = {"created_at": datetime.now(UTC) - timedelta(days=30)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uuid.UUID(uid)).values(**values))
    await session.commit()
    return headers, uid


async def world(api, signup, session):
    h, ids = {}, {}
    h["admin"], ids["admin"] = await member(signup, session, ADMIN, role="admin")
    h["admin"], _ = await signup(ADMIN)  # a fresh token with the role
    for name, phone in (("author", AUTHOR), ("other", OTHER), ("third", THIRD)):
        h[name], ids[name] = await member(signup, session, phone)
    r = await api.post(
        f"{API}/communities", json={"slug": "fashion", "name": "Fashion"}, headers=h["admin"]
    )
    assert r.status_code == 201, r.text
    return h, ids


async def new_post(api, headers, **extra):
    body = {"community": "fashion", "title": "Où acheter des baskets ?", "body": "Des idées ?"}
    r = await api.post(f"{API}/posts", json={**body, **extra}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def reply(api, headers, post_id, text="Chez moi, à Tunis.", **extra):
    return await api.post(
        f"{API}/posts/{post_id}/comments", json={"body": text, **extra}, headers=headers
    )


async def notes(session, user_id, kind_prefix="community.") -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(
                Notification.user_id == uuid.UUID(str(user_id)),
                Notification.kind.startswith(kind_prefix),
            )
            .order_by(Notification.created_at, Notification.id)
            .execution_options(populate_existing=True)
        )
    )


async def read_all(session, user_id):
    await session.execute(
        update(Notification)
        .where(Notification.user_id == uuid.UUID(str(user_id)))
        .values(read_at=datetime.now(UTC))
    )
    await session.commit()


# ---------- following a post ----------


async def test_follow_a_post_and_be_told_of_new_replies(api, signup, session):
    h, ids = await world(api, signup, session)
    post = await new_post(api, h["author"])
    pid = post["id"]
    assert post["viewer"]["following"] is False

    for _ in range(2):  # idempotent
        r = await api.put(f"{API}/posts/{pid}/follow", headers=h["other"])
        assert r.status_code == 200 and r.json() == {"post_id": pid, "following": True}
    r = await api.get(f"{API}/posts/{pid}", headers=h["other"])
    assert r.json()["viewer"]["following"] is True
    assert (await api.get(f"{API}/posts/{pid}", headers=h["third"])).json()["viewer"][
        "following"
    ] is False
    assert (await api.get(f"{API}/posts/{pid}")).json()["viewer"]["following"] is False
    r = await api.get(f"{API}/feed", params={"tab": "latest"}, headers=h["other"])
    assert r.json()["items"][0]["viewer"]["following"] is True

    # A reply by someone else: the follower is told, once (the next ones wait behind it).
    first = (await reply(api, h["third"], pid)).json()
    await reply(api, h["third"], pid, "Un autre conseil.")
    [told] = await notes(session, ids["other"])
    assert told.kind == "community.followed_reply"
    assert told.payload == {"post_id": pid, "comment_id": first["id"]}
    # The post's author gets the usual notification for each, and no follow one.
    assert [n.kind for n in await notes(session, ids["author"])] == ["community.comment"] * 2

    # Read it: the next reply tells again. Their own replies never tell them.
    await read_all(session, ids["other"])
    await reply(api, h["other"], pid, "Merci à vous.")
    assert all(n.read_at is not None for n in await notes(session, ids["other"]))
    third = (await reply(api, h["third"], pid, "De rien.")).json()
    last = (await notes(session, ids["other"]))[-1]
    assert last.read_at is None and last.payload["comment_id"] == third["id"]
    assert len(await notes(session, ids["other"])) == 2

    # The author follows their own post: still one notification per reply, the specific one.
    await api.put(f"{API}/posts/{pid}/follow", headers=h["author"])
    before = len(await notes(session, ids["author"]))
    await reply(api, h["third"], pid, "Encore moi.")
    new = (await notes(session, ids["author"]))[before:]
    assert [n.kind for n in new] == ["community.comment"]

    # Unfollow: nothing more.
    r = await api.delete(f"{API}/posts/{pid}/follow", headers=h["other"])
    assert r.status_code == 200 and r.json() == {"post_id": pid, "following": False}
    assert (await api.delete(f"{API}/posts/{pid}/follow", headers=h["other"])).status_code == 200
    await read_all(session, ids["other"])
    count = len(await notes(session, ids["other"]))
    await reply(api, h["third"], pid, "Dernier message.")
    assert len(await notes(session, ids["other"])) == count
    # And following again works (the history is kept).
    await api.put(f"{API}/posts/{pid}/follow", headers=h["other"])
    assert (await api.get(f"{API}/posts/{pid}", headers=h["other"])).json()["viewer"]["following"]


async def test_a_reply_to_a_followers_comment_tells_them_once(api, signup, session):
    """The parent's author gets "reply", not also "followed reply": one notification each."""
    h, ids = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    mine = (await reply(api, h["other"], pid, "Ma réponse.")).json()
    await api.put(f"{API}/posts/{pid}/follow", headers=h["other"])
    await read_all(session, ids["other"])
    r = await reply(api, h["third"], pid, "Je réponds à vous.", parent_id=mine["id"])
    assert r.status_code == 201
    assert [n.kind for n in await notes(session, ids["other"])] == ["community.reply"]


async def test_following_rules(api, signup, session):
    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    r = await api.put(f"{API}/posts/{uuid.uuid4()}/follow", headers=h["other"])
    assert r.status_code == 404 and code(r) == "post_not_found"
    assert (
        await api.delete(f"{API}/posts/{uuid.uuid4()}/follow", headers=h["other"])
    ).status_code == 404
    assert (await api.put(f"{API}/posts/{pid}/follow")).status_code == 401

    # A post hidden by moderators can't be followed (unfollowing always works).
    await api.put(f"{API}/posts/{pid}/follow", headers=h["third"])
    from app.models.community import Post

    await session.execute(update(Post).where(Post.id == uuid.UUID(pid)).values(status="hidden"))
    await session.commit()
    r = await api.put(f"{API}/posts/{pid}/follow", headers=h["other"])
    assert r.status_code == 404
    r = await api.delete(f"{API}/posts/{pid}/follow", headers=h["third"])
    assert r.status_code == 200 and r.json()["following"] is False
    await session.execute(update(Post).where(Post.id == uuid.UUID(pid)).values(status="visible"))
    await session.commit()

    # An archived community is read only: no new follow.
    r = await api.put(f"{API}/communities/fashion/archived", json={}, headers=h["admin"])
    assert r.status_code == 200
    r = await api.put(f"{API}/posts/{pid}/follow", headers=h["other"])
    assert r.status_code == 409 and code(r) == "community_archived"
    await api.delete(f"{API}/communities/fashion/archived", headers=h["admin"])

    # A rate limit (setting) on the toggles.
    await set_setting(session, "community_post_follows_per_hour", 3)
    for _ in range(3):
        assert (await api.put(f"{API}/posts/{pid}/follow", headers=h["author"])).status_code == 200
    r = await api.put(f"{API}/posts/{pid}/follow", headers=h["author"])
    assert r.status_code == 429 and code(r) == "rate_limited"


# ---------- a PDF in a reply ----------


async def test_a_pdf_in_a_reply(api, signup, session, test_bucket):
    from app.storage import create_s3_client

    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    r = await upload_media(api, h["other"], PDF, mime="application/pdf")
    assert r.status_code == 200, r.text
    media = r.json()
    assert media["status"] == "ready" and media["mime"] == "application/pdf"
    assert media["url"] and media["thumb_url"] is None and media["width"] is None
    assert media["check"] == {"state": "not_checked", "phones": [], "faces": []}
    row = await session.get(Media, uuid.UUID(media["id"]))
    assert row.storage_key == f"media/{media['id']}.pdf"
    stored = create_s3_client().get_object(Bucket=test_bucket, Key=row.storage_key)["Body"].read()
    assert stored == PDF  # kept as sent, from a frozen copy

    r = await reply(api, h["other"], pid, "Voici la facture.", media_ids=[media["id"]])
    assert r.status_code == 201, r.text
    [shown] = r.json()["media"]
    assert shown["mime"] == "application/pdf" and shown["url"] and shown["check"] is None
    listed = (await api.get(f"{API}/posts/{pid}/comments")).json()["items"][0]["media"]
    assert listed[0]["id"] == media["id"] and listed[0]["check"] is None  # no check in public

    # One file per reply, none in a post, only a real PDF, 5 MB at most.
    second = (await upload_media(api, h["other"], PDF + b"2", mime="application/pdf")).json()
    third = (await upload_media(api, h["other"], PDF + b"3", mime="application/pdf")).json()
    r = await reply(api, h["other"], pid, "Deux fichiers.", media_ids=[second["id"], third["id"]])
    assert r.status_code == 422 and code(r) == "too_many_files"
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Avec un fichier", "media_ids": [second["id"]]},
        headers=h["other"],
    )
    assert r.status_code == 422 and code(r) == "file_not_allowed"
    r = await upload_media(api, h["other"], make_image(seed=4, fmt="PNG"), mime="application/pdf")
    assert r.status_code == 422 and code(r) == "invalid_file_type"
    await set_setting(session, "community_media_file_max_mb", 1)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "application/pdf", "size_bytes": 2 * 1024 * 1024},
        headers=h["other"],
    )
    assert r.status_code == 422 and code(r) == "file_too_large"
    ref = (await api.get(f"{API}/community/reference")).json()["limits"]
    assert (ref["files_per_comment"], ref["file_mimes"], ref["file_max_mb"]) == (
        1,
        ["application/pdf"],
        1,
    )

    # Files off (a setting): no PDF upload at all, and the reference says so.
    await set_setting(session, "community_files_per_comment", 0)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "application/pdf", "size_bytes": len(PDF)},
        headers=h["other"],
    )
    assert r.status_code == 422 and code(r) == "invalid_file_type"
    ref = (await api.get(f"{API}/community/reference")).json()["limits"]
    assert ref["files_per_comment"] == 0 and ref["file_mimes"] == []


async def test_photos_and_a_pdf_together_and_the_limits(api, signup, session):
    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    photos = [
        (await upload_media(api, h["other"], make_image(seed=40 + i))).json()["id"]
        for i in range(5)
    ]
    pdf = (await upload_media(api, h["other"], PDF, mime="application/pdf")).json()["id"]
    r = await reply(api, h["other"], pid, "Cinq photos.", media_ids=photos)
    assert r.status_code == 422 and code(r) == "too_many_media"
    r = await reply(api, h["other"], pid, "Quatre photos et un PDF.", media_ids=[*photos[:4], pdf])
    assert r.status_code == 201, r.text
    assert [m["mime"] for m in r.json()["media"]] == ["image/jpeg"] * 4 + ["application/pdf"]
    # Someone else's picture can't be attached.
    r = await reply(api, h["third"], pid, "Pas à moi.", media_ids=[photos[4]])
    assert r.status_code == 422 and code(r) == "media_invalid"


# ---------- the automatic check: numbers and faces ----------


async def test_a_phone_number_in_a_picture_is_flagged_masked_then_attached(
    api, signup, session, test_bucket, monkeypatch
):
    from app.storage import create_s3_client

    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    monkeypatch.setattr(media_module, "get_ocr_engine", lambda: FakeOcr([NUMBER_LINE]))
    r = await upload_media(api, h["other"], make_image(seed=5))
    assert r.status_code == 200, r.text
    media = r.json()
    assert media["check"] == {"state": "flag", "phones": [NUMBER_BOX], "faces": []}

    # Flagged: it can't join a reply or a post until it is masked or replaced.
    r = await reply(api, h["other"], pid, "Voici la photo.", media_ids=[media["id"]])
    assert r.status_code == 422 and code(r) == "media_flagged"
    assert r.json()["error"]["media_ids"] == [media["id"]]
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Avec photo", "media_ids": [media["id"]]},
        headers=h["other"],
    )
    assert r.status_code == 422 and code(r) == "media_flagged"

    # Only the sender masks it.
    r = await api.post(f"{API}/media/{media['id']}/mask", headers=h["third"])
    assert r.status_code == 404 and code(r) == "media_not_found"
    row = await session.get(Media, uuid.UUID(media["id"]), populate_existing=True)
    before = (row.sha256, row.phash)
    r = await api.post(f"{API}/media/{media['id']}/mask", headers=h["other"])
    assert r.status_code == 200, r.text
    assert r.json()["check"] == {"state": "masked", "phones": [], "faces": []}
    row = await session.get(Media, uuid.UUID(media["id"]), populate_existing=True)
    assert row.sha256 != before[0] and row.facts["check"]["masked"] == ["phone"]
    stored = create_s3_client().get_object(Bucket=test_bucket, Key=row.storage_key)["Body"].read()
    pixel = PILImage.open(io.BytesIO(stored)).convert("RGB").getpixel((120, 112))  # in the box
    assert sum(pixel) < 60  # solid black (the line is gone, not blurred)
    thumb = create_s3_client().get_object(Bucket=test_bucket, Key=row.thumb_key)["Body"].read()
    assert PILImage.open(io.BytesIO(thumb)).size == (320, 240)

    # Nothing is left to mask; the picture now joins the reply, and its check is not public.
    r = await api.post(f"{API}/media/{media['id']}/mask", headers=h["other"])
    assert r.status_code == 422 and code(r) == "nothing_to_mask"
    r = await reply(api, h["other"], pid, "Voici la photo.", media_ids=[media["id"]])
    assert r.status_code == 201, r.text
    assert r.json()["media"][0]["check"] is None
    r = await api.post(f"{API}/media/{media['id']}/mask", headers=h["other"])
    assert r.status_code == 409 and code(r) == "media_attached"


async def test_a_clean_picture_and_the_cases_where_the_check_cannot_run(
    api, signup, session, monkeypatch
):
    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    # Nothing found: ok, nothing to mask.
    clean = (await upload_media(api, h["other"], make_image(seed=6))).json()
    assert clean["check"] == {"state": "ok", "phones": [], "faces": []}
    r = await api.post(f"{API}/media/{clean['id']}/mask", headers=h["other"])
    assert r.status_code == 422 and code(r) == "nothing_to_mask"
    # A line of text without a number is not flagged.
    monkeypatch.setattr(
        media_module,
        "get_ocr_engine",
        lambda: FakeOcr([OcrWord("w0", "Robe en lin beige, taille M", Box(10, 10, 100, 20))]),
    )
    plain = (await upload_media(api, h["other"], make_image(seed=7))).json()
    assert plain["check"]["state"] == "ok" and plain["check"]["phones"] == []
    # The engine fails: the picture goes through, said "not_checked" (a help, not a requirement).
    monkeypatch.setattr(media_module, "get_ocr_engine", lambda: FakeOcr(fail=True))
    broken = (await upload_media(api, h["other"], make_image(seed=8))).json()
    assert broken["check"]["state"] == "not_checked"
    r = await reply(api, h["other"], pid, "Quand même.", media_ids=[broken["id"]])
    assert r.status_code == 201
    # The check off (a setting): no check at all.
    await set_setting(session, "community_media_check", False)
    monkeypatch.setattr(media_module, "get_ocr_engine", lambda: FakeOcr([NUMBER_LINE]))
    off = (await upload_media(api, h["other"], make_image(seed=9))).json()
    assert off["check"]["state"] == "not_checked"
    r = await reply(api, h["other"], pid, "Sans contrôle.", media_ids=[off["id"]])
    assert r.status_code == 201


async def test_faces_are_shown_and_blocking_is_a_setting(api, signup, session, monkeypatch):
    h, _ = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]

    async def one_face(img):
        return [Box(32, 24, 64, 48)]

    monkeypatch.setattr(imaging, "find_faces", one_face)
    face_box = {"x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2}
    shown = (await upload_media(api, h["other"], make_image(seed=10))).json()
    assert shown["check"] == {
        "state": "ok",
        "phones": [],
        "faces": [face_box],
    }  # shown, not blocking
    assert (
        await reply(api, h["other"], pid, "Avec un visage.", media_ids=[shown["id"]])
    ).status_code == 201

    await set_setting(session, "community_media_check_blocks", ["phone", "face"])
    blocked = (await upload_media(api, h["other"], make_image(seed=11))).json()
    assert blocked["check"]["state"] == "flag"
    r = await reply(api, h["other"], pid, "Avec un visage.", media_ids=[blocked["id"]])
    assert r.status_code == 422 and code(r) == "media_flagged"
    # Masking only the number leaves the face: still flagged; masking the face clears it.
    r = await api.post(
        f"{API}/media/{blocked['id']}/mask", json={"kinds": ["phone"]}, headers=h["other"]
    )
    assert r.status_code == 422 and code(r) == "nothing_to_mask"
    r = await api.post(
        f"{API}/media/{blocked['id']}/mask", json={"kinds": ["face"]}, headers=h["other"]
    )
    assert r.status_code == 200 and r.json()["check"] == {
        "state": "masked",
        "phones": [],
        "faces": [],
    }
    assert (
        await reply(api, h["other"], pid, "Visage caché.", media_ids=[blocked["id"]])
    ).status_code == 201


async def test_a_store_post_photo_keeps_its_check_next_to_the_photo_facts(
    api, signup, session, verified_stores
):
    h, ids = await world(api, signup, session)
    store = await verified_stores.add(uuid.UUID(ids["other"]))
    media = (await upload_media(api, h["other"], make_image(seed=12, size=(640, 480)))).json()
    post = await new_post(
        api,
        h["other"],
        kind="store_post",
        title="Sac neuf",
        price="45",
        media_ids=[media["id"]],
        store_profile_id=str(store.id),
    )
    assert post["media"][0]["facts"] is None and post["media"][0]["check"] is None
    row = await session.get(Media, uuid.UUID(media["id"]), populate_existing=True)
    assert row.image_id is not None and row.facts["check"]["checked"] is True


# ---------- mentions ----------


async def test_mentions_of_members_and_stores_in_a_reply(api, signup, session, verified_stores):
    h, ids = await world(api, signup, session)
    store = await verified_stores.add(uuid.UUID(ids["third"]))
    pid = (await new_post(api, h["author"]))["id"]
    other, author = nickname_for(OTHER), nickname_for(AUTHOR)

    r = await reply(api, h["third"], pid, f"Bien vu @{other}, et merci @{author} !")
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["member_mentions"] == [
        {"user_id": ids["other"], "nickname": other},
        {"user_id": ids["author"], "nickname": author},
    ]
    assert c["mentions"] == []
    # The mentioned member is told; the post's author already is (the comment): once.
    [n] = await notes(session, ids["other"])
    assert n.kind == "community.mention" and n.payload == {"post_id": pid, "comment_id": c["id"]}
    assert [x.kind for x in await notes(session, ids["author"])] == ["community.comment"]
    # Kept on the comment, read back in the tree.
    tree = (await api.get(f"{API}/posts/{pid}/comments")).json()["items"]
    assert tree[0]["member_mentions"] == c["member_mentions"]

    # A verified store's @handle (or its link) is a store mention, not a member.
    r = await reply(api, h["other"], pid, f"Et chez @{store.current_handle} ?")
    [m] = r.json()["mentions"]
    assert (
        m["verified"] is True
        and m["profile_id"] == str(store.id)
        and m["handle"] == store.current_handle
    )
    assert r.json()["member_mentions"] == []
    r = await reply(api, h["other"], pid, f"Voir {store.url}")
    assert r.json()["mentions"][0]["profile_id"] == str(store.id)

    # Typed by the writer, nothing guessed: an unknown nickname, a sentence without @, yourself.
    r = await reply(api, h["other"], pid, "Salut @personne_inconnue et @ab.")
    assert r.json()["member_mentions"] == [] and r.json()["mentions"] == []
    before = len(await notes(session, ids["other"]))
    r = await reply(api, h["other"], pid, f"Moi, @{other}, je confirme.")
    assert [x["nickname"] for x in r.json()["member_mentions"]] == [other]
    assert len(await notes(session, ids["other"])) == before  # never told of their own reply

    # A member who is no longer active is not a mention.
    await session.execute(
        update(User).where(User.id == uuid.UUID(ids["author"])).values(status="suspended")
    )
    await session.commit()
    r = await reply(api, h["third"], pid, f"Encore @{author}.")
    assert r.json()["member_mentions"] == []
    # Posts keep naming stores only (no member in a post).
    post = await new_post(api, h["third"], title="Question", body=f"Avec @{other} ?")
    assert post["mentions"] == []


async def test_a_reply_that_names_someone_still_follows_the_text_rules(api, signup, session):
    """A mention is typed text: a label word or a number is refused like anywhere in a community,
    so a reply can never accuse the member it names or publish a number."""
    h, ids = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    other = nickname_for(OTHER)
    r = await reply(api, h["third"], pid, f"@{other} est un arnaqueur")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["suggest"] == "file_claim"
    r = await reply(api, h["third"], pid, f"@{other} appelez le 22 111 111")
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    assert await notes(session, ids["other"]) == []  # nothing happened, nobody was told
    # Reported or not, a member is a mention in the same way: nothing about reports changes it.
    from tests.db.test_claims import claim_body, evidence_ids

    ids_ev = await evidence_ids(
        api, h["third"], "listing_screenshot", "item_photo", "chat_screenshot"
    )
    r = await api.post(
        f"{API}/claims",
        json=claim_body(ids_ev, target={"type": "phone", "value": OTHER}),
        headers=h["third"],
    )
    assert r.status_code == 201, r.text
    r = await reply(api, h["third"], pid, f"Merci @{other} pour le conseil.")
    assert r.status_code == 201
    assert [m["nickname"] for m in r.json()["member_mentions"]] == [other]


async def test_editing_a_reply_updates_its_mentions_and_tells_only_new_ones(api, signup, session):
    h, ids = await world(api, signup, session)
    pid = (await new_post(api, h["author"]))["id"]
    other, author = nickname_for(OTHER), nickname_for(AUTHOR)
    c = (await reply(api, h["third"], pid, f"Pour @{other}.")).json()
    assert len(await notes(session, ids["other"])) == 1
    r = await api.patch(
        f"{API}/comments/{c['id']}",
        json={"body": f"Pour @{other} et @{author}."},
        headers=h["third"],
    )
    assert r.status_code == 200, r.text
    assert [m["nickname"] for m in r.json()["member_mentions"]] == [other, author]
    assert len(await notes(session, ids["other"])) == 1  # already named: not told again
    assert [n.kind for n in await notes(session, ids["author"])].count("community.mention") == 1
    r = await api.patch(
        f"{API}/comments/{c['id']}", json={"body": "Plus personne."}, headers=h["third"]
    )
    assert r.json()["member_mentions"] == [] and r.json()["mentions"] == []
    r = await api.patch(
        f"{API}/comments/{c['id']}", json={"body": f"@{other} est un voleur"}, headers=h["third"]
    )
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
