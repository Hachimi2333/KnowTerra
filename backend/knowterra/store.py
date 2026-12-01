import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .example import EXAMPLE_FILENAME, EXAMPLE_ID, EXAMPLE_PAGES, example_world
from .schema import SourcePage, WorldDefinition


class Store:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS worlds (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    format TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    definition TEXT NOT NULL,
                    source_pages TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS progress (
                    world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
                    node_id TEXT NOT NULL,
                    explored INTEGER NOT NULL DEFAULT 0,
                    mastered INTEGER NOT NULL DEFAULT 0,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    selected_option INTEGER,
                    PRIMARY KEY (world_id, node_id)
                );
            """)
            example = example_world()
            seeded = self.insert(db, EXAMPLE_ID, example, EXAMPLE_FILENAME, "example", EXAMPLE_PAGES, seed=True)
            if not seeded:
                definition = example.model_dump_json()
                db.execute(
                    "UPDATE worlds SET definition = ? WHERE id = ? AND format = 'example' AND definition != ?",
                    (definition, EXAMPLE_ID, definition),
                )
            if seeded:
                db.executemany("INSERT INTO progress VALUES (?, ?, 1, ?, ?, ?)", [
                    (EXAMPLE_ID, "array", 1, 1, 1),
                    (EXAMPLE_ID, "list", 0, 0, None),
                    (EXAMPLE_ID, "stack", 1, 1, 2),
                    (EXAMPLE_ID, "queue", 0, 0, None),
                    (EXAMPLE_ID, "binary-tree", 0, 0, None),
                ])

    @staticmethod
    def insert(db, world_id, definition, filename, format, pages, *, seed=False):
        statement = "INSERT OR IGNORE" if seed else "INSERT"
        result = db.execute(
            f"{statement} INTO worlds (id, title, filename, format, definition, source_pages) VALUES (?, ?, ?, ?, ?, ?)",
            (world_id, definition.title, filename, format, definition.model_dump_json(), json.dumps([page.model_dump() for page in pages], ensure_ascii=False)),
        )
        return result.rowcount == 1

    def create(self, definition: WorldDefinition, filename: str, format: str, pages: list[SourcePage]) -> str:
        world_id = uuid4().hex
        with self.connection() as db:
            self.insert(db, world_id, definition, filename, format, pages)
        return world_id

    def list(self):
        with self.connection() as db:
            return db.execute("SELECT id, title, filename, format, created_at FROM worlds ORDER BY format = 'example', created_at DESC, rowid DESC").fetchall()

    def get(self, world_id):
        with self.connection() as db:
            return db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)).fetchone()

    @staticmethod
    def pages(row):
        return [SourcePage.model_validate(page) for page in json.loads(row["source_pages"])]

    @staticmethod
    def progress_record(row):
        return {
            "explored": bool(row["explored"]), "mastered": bool(row["mastered"]),
            "attempts": row["attempts"], "selected_option": row["selected_option"],
        }

    def progress(self, world_id):
        with self.connection() as db:
            rows = db.execute("SELECT * FROM progress WHERE world_id = ?", (world_id,)).fetchall()
            return {row["node_id"]: self.progress_record(row) for row in rows}

    def update_progress(self, world_id, node_id, action, correct=False, option=None):
        explored = action == "mark" or correct
        with self.connection() as db:
            db.execute("""
                INSERT INTO progress VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(world_id, node_id) DO UPDATE SET
                    explored = MAX(progress.explored, excluded.explored),
                    mastered = MAX(progress.mastered, excluded.mastered),
                    attempts = progress.attempts + excluded.attempts,
                    selected_option = CASE WHEN progress.mastered AND NOT excluded.mastered
                        THEN progress.selected_option ELSE COALESCE(excluded.selected_option, progress.selected_option) END
                """, (world_id, node_id, explored, correct, action == "answer", option))
            row = db.execute("SELECT * FROM progress WHERE world_id = ? AND node_id = ?", (world_id, node_id)).fetchone()
            return self.progress_record(row)
