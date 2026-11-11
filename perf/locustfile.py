import os
import random

from locust import FastHttpUser, between, task

BUYERS = ["buyer_amira", "buyer_youssef", "buyer_salma", "buyer_karim", "buyer_ines", "buyer_mehdi"]
SEARCHES = ["robe", "chemise", "telephone", "parfum", "sac", "table"]
CARRIER = os.environ.get("PERF_CARRIER", "colisexpress")

pool = {"cases": [], "slugs": [], "products": []}


def remember(kind, values):
    for v in values:
        if v and v not in pool[kind]:
            pool[kind].append(v)
    del pool[kind][200:]


HOSTS = [h for h in os.environ.get("PERF_HOSTS", "").split(",") if h]


class Spread:
    def __init__(self, environment):
        if HOSTS:
            self.host = random.choice(HOSTS)
        super().__init__(environment)


class Visitor(Spread, FastHttpUser):
    weight = 3
    wait_time = between(1, 3)

    @task(4)
    def market(self):
        with self.client.get(
            "/api/v1/market/products", name="GET /market/products", catch_response=True
        ) as r:
            if r.ok:
                items = r.json().get("items", [])
                remember("products", [i["id"] for i in items])
                remember("slugs", [i["store"].get("slug") for i in items])

    @task(2)
    def search(self):
        self.client.get(
            "/api/v1/market/search",
            params={"q": random.choice(SEARCHES)},
            name="GET /market/search",
        )

    @task(2)
    def product(self):
        if pool["products"]:
            pid = random.choice(pool["products"])
            self.client.get(f"/api/v1/market/products/{pid}", name="GET /market/products/{id}")

    @task(3)
    def disputes(self):
        with self.client.get(
            "/api/v1/public/disputes", name="GET /public/disputes", catch_response=True
        ) as r:
            if r.ok:
                remember("cases", [i["case_number"] for i in r.json().get("items", [])])

    @task(2)
    def dispute(self):
        if pool["cases"]:
            case = random.choice(pool["cases"])
            self.client.get(f"/api/v1/public/disputes/{case}", name="GET /public/disputes/{case}")

    @task(2)
    def store_page(self):
        if pool["slugs"]:
            slug = random.choice(pool["slugs"])
            self.client.get(f"/api/v1/public/stores/{slug}", name="GET /public/stores/{slug}")

    @task(1)
    def carriers(self):
        self.client.get("/api/v1/lookup/carriers", name="GET /lookup/carriers")
        self.client.post(
            "/api/v1/lookup/carrier", json={"carrier": CARRIER}, name="POST /lookup/carrier"
        )


class Buyer(Spread, FastHttpUser):
    weight = 1
    wait_time = between(1, 3)

    def on_start(self):
        self.auth = {}
        self.login()

    def login(self):
        r = self.client.post(
            "/api/v1/dev/login-as", json={"key": random.choice(BUYERS)}, name="POST /dev/login-as"
        )
        token = r.json().get("access_token") if r.ok else None
        self.auth = {"Authorization": f"Bearer {token}"} if token else {}
        return bool(token)

    @task(3)
    def counters(self):
        if not self.auth and not self.login():
            return
        self.client.get("/api/v1/me/counters", name="GET /me/counters", headers=self.auth)

    @task(2)
    def basket(self):
        if not self.auth and not self.login():
            return
        self.client.get("/api/v1/me/basket", name="GET /me/basket", headers=self.auth)

    @task(3)
    def market(self):
        self.client.get("/api/v1/market/products", name="GET /market/products")
