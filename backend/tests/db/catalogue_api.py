"""Helpers of the store-catalogue tests (section 6, part A): a verified store and its products
through the API, so the tests exercise the real routes (rows written directly: `catalogue_factory`).
"""

import uuid
from datetime import UTC, datetime, timedelta

import httpx

from app.models.system import Setting
from tests.images import make_image

API = "/api/v1"
PRODUCTS = f"{API}/me/store/products"
FASHION_AXES = ["colour", "size_clothes"]


def err(r) -> dict:
    return r.json()["error"]


async def set_setting(session, key: str, value) -> None:
    session.add(Setting(key=key, value=value))
    await session.commit()


def in_days(days: float) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


async def upload_picture(api, headers, seed: int = 1) -> str:
    """A picture upload as the community does it: presigned PUT, then complete."""
    data = make_image(seed=seed)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    r = await api.post(f"{API}/media/{ticket['media']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["id"]


async def draft(api, headers, category: str = "fashion", **fields) -> dict:
    r = await api.post(PRODUCTS, json={"category_code": category, **fields}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def patch(api, headers, product_id: str, **fields):
    return await api.patch(f"{PRODUCTS}/{product_id}", json=fields, headers=headers)


async def get_product(api, headers, product_id: str) -> dict:
    r = await api.get(f"{PRODUCTS}/{product_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def put_grid(api, headers, product_id: str, cells: list[dict]):
    return await api.put(
        f"{PRODUCTS}/{product_id}/variants", json={"variants": cells}, headers=headers
    )


async def add_photo(api, headers, product_id: str, seed: int = 1):
    media_id = await upload_picture(api, headers, seed)
    return await api.post(
        f"{PRODUCTS}/{product_id}/photos", json={"media_id": media_id}, headers=headers
    )


async def ready_product(
    api,
    headers,
    *,
    category: str = "fashion",
    name: str = "Robe lin beige",
    price: str = "89.000",
    seed: int = 1,
    axes: list[str] | None = None,
    cells: list[dict] | None = None,
    **fields,
) -> dict:
    """A draft that has everything publishing needs: name, price, one photo, stock (a fashion
    product by default: colour x size). Returns the product as the API shows it."""
    axes = FASHION_AXES if axes is None and category == "fashion" else (axes or [])
    if cells is None:
        cells = (
            [{"options": {"colour": "beige", "size_clothes": "m"}, "stock": 3}]
            if axes == FASHION_AXES
            else [{"options": {}, "stock": 5}]
        )
    product = await draft(
        api, headers, category, name=name, price=price, option_axes=axes, **fields
    )
    r = await add_photo(api, headers, product["id"], seed)
    assert r.status_code == 201, r.text
    r = await put_grid(api, headers, product["id"], cells)
    assert r.status_code == 200, r.text
    return r.json()


async def publish(api, headers, product_id: str, **body):
    return await api.post(f"{PRODUCTS}/{product_id}/publish", json=body or None, headers=headers)


def event_kinds(product: dict) -> list[str]:
    """The kinds of the product's latest events, oldest first."""
    return [e["kind"] for e in reversed(product["events"])]


def new_id() -> str:
    return str(uuid.uuid4())
