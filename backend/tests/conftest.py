import pytest
from unittest.mock import patch


class FakeResult:
    def __init__(self, data, count=None):
        self.data = data
        self.count = count


class FakeQuery:
    def __init__(self, table_name, store, job_counter):
        self._table = table_name
        self._store = store
        self._job_counter = job_counter
        self._op = None
        self._data = None
        self._filters = {}
        self._selected_columns = None
        self._order_by = None
        self._order_desc = False

    def select(self, *args, **kwargs):
        self._op = "select"
        selected = args[0] if args else "*"
        if selected and selected != "*":
            self._selected_columns = [
                col.strip()
                for col in selected.replace("\n", " ").split(",")
                if col.strip()
            ]
        return self

    def insert(self, data):
        self._op = "insert"
        self._data = data
        return self

    def update(self, data):
        self._op = "update"
        self._data = data
        return self

    def delete(self):
        self._op = "delete"
        return self

    def upsert(self, data, on_conflict=None):
        self._op = "upsert"
        self._data = data
        return self

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def limit(self, n):
        return self

    def order(self, col, desc=False):
        self._order_by = col
        self._order_desc = desc
        return self

    def _matching(self):
        rows = list(self._store.values())
        for col, val in self._filters.items():
            rows = [r for r in rows if r.get(col) == val]
        if self._order_by is not None:
            rows = sorted(
                rows,
                key=lambda row: row.get(self._order_by),
                reverse=self._order_desc,
            )
        return rows

    def execute(self):
        if self._op == "select":
            rows = self._matching()
            if self._selected_columns is None:
                return FakeResult(rows)
            return FakeResult([
                {col: row.get(col) for col in self._selected_columns}
                for row in rows
            ])

        if self._op == "insert":
            data = dict(self._data)
            if self._table == "jobs":
                self._job_counter[0] += 1
                data["id"] = self._job_counter[0]
                self._store[data["id"]] = data
            elif self._table == "documents":
                self._job_counter[0] += 1
                data["id"] = self._job_counter[0]
                self._store[data["id"]] = data
            elif self._table == "users":
                self._store[data["email"]] = data
            elif self._table == "profiles":
                self._store[data["user_email"]] = data
            elif self._table == "skills":
                self._store[data["name"]] = data
            elif self._table == "job_events":
                self._job_counter[0] += 1
                data["id"] = self._job_counter[0]
                self._store[data["id"]] = data
            return FakeResult([data])

        if self._op == "update":
            updated = []
            for row in self._matching():
                row.update(self._data)
                updated.append(row)
            return FakeResult(updated)

        if self._op == "delete":
            for row in self._matching():
                pk = row.get("id") if self._table in {"jobs", "documents", "job_events"} else None
                if pk is None:
                    pk = row.get("email") or row.get("user_email") or row.get("name")
                self._store.pop(pk, None)
            return FakeResult([])

        if self._op == "upsert":
            data = dict(self._data)
            if self._table == "profiles":
                self._store[data["user_email"]] = data
            return FakeResult([data])

        return FakeResult([])


class FakeSupabase:
    def __init__(self):
        self._users = {}
        self._profiles = {}
        self._jobs = {}
        self._documents = {}
        self._skills = {}
        self._job_events = {}
        self._job_counter = [0]
        self._document_counter = [0]
        self._event_counter = [0]

    def table(self, name):
        stores = {
            "users": self._users,
            "profiles": self._profiles,
            "jobs": self._jobs,
            "documents": self._documents,
            "skills": self._skills,
            "job_events": self._job_events,
        }
        if name == "documents":
            counter = self._document_counter
        elif name == "job_events":
            counter = self._event_counter
        else:
            counter = self._job_counter
        return FakeQuery(name, stores[name], counter)

    def reset(self):
        self._users.clear()
        self._profiles.clear()
        self._jobs.clear()
        self._documents.clear()
        self._skills.clear()
        self._job_events.clear()
        self._job_counter[0] = 0
        self._document_counter[0] = 0
        self._event_counter[0] = 0


_fake_supabase = FakeSupabase()


@pytest.fixture(autouse=True)
def mock_supabase():
    _fake_supabase.reset()
    with patch("app.config.supabase", _fake_supabase), patch("main.supabase", _fake_supabase):
        yield _fake_supabase
