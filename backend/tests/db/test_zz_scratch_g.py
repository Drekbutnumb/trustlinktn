"""SCRATCH (helper G): deleted before the report."""

import json

from app.demo.seed import Seeder
from app.storage import create_s3_client


def show(label, obj):
    print(label, json.dumps(obj, ensure_ascii=False, default=str)[:1800])


async def test_scratch(api, signup, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run()
    await session.commit()
    print("MISMATCHES", seeder.mismatches)
    print("REPORT", [r for r in seeder.report if r.startswith("Drawn")])
    amira, _ = await signup("22 510 101")
    for sort in ("newest", "for_you"):
        r = await api.get("/api/v1/public/disputes", params={"sort": sort, "limit": 50}, headers=amira)
        print("SORT", sort, r.status_code)
        for i in r.json()["items"]:
            print("   ", i["case_number"], i["respondent"]["name"], i["public_state"], i["last_move"] if False else "")
    r = await api.get("/api/v1/feed", params={"limit": 50})
    for p in r.json()["items"]:
        sp = p.get("shared_product")
        print("POST", p["community"]["slug"], p["kind"], p["created_at"][:19], p["title"][:40], (sp or {}).get("shape"), (sp or {}).get("verified_purchase"))
    chic, _ = await signup("98 100 200")
    r = await api.get("/api/v1/me/store/faq-proposals", headers=chic)
    print("FAQ", r.status_code, r.json())
    r = await api.get("/api/v1/me/store/orders/board", headers=chic)
    print("BOARD", r.status_code)
    for c in r.json()["columns"]:
        print("  ", c["key"], c.get("count"), [(x.get("reference"), x.get("source"), x.get("channel"), x.get("parcel_photo")) for x in c.get("rows", c.get("items", []))])
    r = await api.get("/api/v1/me/conversations", headers=amira)
    show("AMIRA CONV", r.json()["counts"])
