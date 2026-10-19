import pytest

from app.demo.scale import (
    ORDERED_PAIR,
    TARGETS,
    Column,
    Table,
    cloned,
    keep_order,
    plan_columns,
    uniquifier,
)


def users() -> Table:
    return Table(
        "users",
        [
            Column("id", "uuid", None, False),
            Column("phone_identifier_id", "uuid", None, False),
            Column("nickname", "character varying", 20, True),
            Column("email_hmac", "bytea", None, True),
        ],
        ["id"],
        fks={"phone_identifier_id": "identifiers"},
        uniques=[["phone_identifier_id"], ["nickname"], ["email_hmac"]],
    )


def test_a_copy_keeps_text_within_its_length():
    expr = uniquifier(Column("nickname", "character varying", 20, True), "g.g", "w")
    assert expr.startswith('left(src."nickname", greatest(20 - length(')
    assert "'w' || g.g::text" in expr


@pytest.mark.parametrize(
    ("kind", "part"),
    [
        ("uuid", "gen_random_uuid()"),
        ("bytea", "md5(encode("),
        ("integer", "+ g.g * 100000"),
        ("date", '"incident_date" - g.g'),
        ("timestamp with time zone", "make_interval(secs => g.g)"),
    ],
)
def test_each_kind_of_unique_value_has_its_own_change(kind, part):
    name = "incident_date" if kind == "date" else "x"
    assert part in uniquifier(Column(name, kind, None, True), "g.g", "w")


def test_columns_of_a_world_copy_follow_their_copied_parents():
    exprs = plan_columns(users(), {"phone_identifier_id"}, "g.g", "w", keep_fks=False)
    assert (
        exprs["phone_identifier_id"]
        == 'coalesce(m_phone_identifier_id.new_id, src."phone_identifier_id")'
    )
    assert "'w' || g.g::text" in exprs["nickname"]
    assert exprs["email_hmac"].startswith("decode(md5(")
    assert exprs["id"] == 'src."id"'


def test_a_unique_key_made_of_parents_only_is_left_alone_or_emptied():
    table = Table(
        "posts",
        [
            Column("id", "uuid", None, False),
            Column("community_id", "uuid", None, False),
            Column("shared_claim_id", "uuid", None, True),
        ],
        ["id"],
        fks={"community_id": "communities", "shared_claim_id": "claims"},
        uniques=[["community_id", "shared_claim_id"]],
    )
    world = plan_columns(table, {"community_id", "shared_claim_id"}, "g.g", "w", keep_fks=False)
    assert world["shared_claim_id"].startswith("coalesce(")
    fill = plan_columns(table, set(), "g.g", "f", keep_fks=True)
    assert fill["shared_claim_id"] == "null"
    assert fill["community_id"] == 'src."community_id"'


def test_an_ordered_pair_stays_ordered():
    table = Table("identifier_edges", [], ["id"], ordered=[("identifier_a_id", "identifier_b_id")])
    exprs = {"identifier_a_id": "a", "identifier_b_id": "b"}
    keep_order(table, exprs)
    assert exprs == {"identifier_a_id": "least(a, b)", "identifier_b_id": "greatest(a, b)"}
    assert ORDERED_PAIR.fullmatch("CHECK ((identifier_a_id < identifier_b_id))")


def test_lookup_tables_and_jobs_are_never_copied():
    tables = {
        "users": users(),
        "roles": Table("roles", [Column("code", "character varying", 32, False)], ["code"]),
        "outbox": Table("outbox", [Column("id", "uuid", None, False)], ["id"]),
    }
    assert [t.name for t in cloned(tables)] == ["users"]


def test_the_big_world_targets_are_the_planned_sizes():
    assert TARGETS == {
        "orders": 60_000,
        "claims": 20_000,
        "posts": 50_000,
        "comments": 50_000,
        "user_hides": 30_000,
    }
