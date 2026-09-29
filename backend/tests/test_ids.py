from app.core.ids import uuid7


def test_uuid7_is_version_7_and_strictly_increasing():
    ids = [uuid7() for _ in range(5000)]  # many share a millisecond
    assert all(u.version == 7 for u in ids)
    assert [u.int for u in ids] == sorted({u.int for u in ids})
