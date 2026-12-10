"""Fill unambiguous parent links in existing projects and retain reversible snapshots."""

import argparse
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import sqlite3
import sys
from tempfile import NamedTemporaryFile
from typing import Literal

from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.schema import NODE_LEVEL_ORDER, ProjectDefinition


class ProjectSnapshot(BaseModel):
    project_id: str
    definition_before: str
    migrated_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")


class HierarchyBackup(BaseModel):
    version: Literal[1]
    database: str
    projects: list[ProjectSnapshot] = Field(min_length=1)


def _known_parents(definition: ProjectDefinition) -> dict[str, str]:
    nodes = {node.id: node for region in definition.regions for node in region.nodes}
    ranks = {level: index for index, level in enumerate(NODE_LEVEL_ORDER)}
    parents = {}

    def infer(node_ids, scopes):
        for node_id in node_ids:
            node = nodes[node_id]
            if node.parent_id is not None or node.level == "domain":
                continue
            for scope in scopes:
                candidates = [nodes[key] for key in scope if ranks[nodes[key].level] < ranks[node.level]]
                if candidates:
                    nearest = max(ranks[candidate.level] for candidate in candidates)
                    closest = [candidate.id for candidate in candidates if ranks[candidate.level] == nearest]
                    if len(closest) == 1:
                        parents[node_id] = closest[0]
                    break

    if definition.exploration_map:
        pending = [(definition.exploration_map, ())]
        while pending:
            branch, enclosing_scopes = pending.pop()
            scopes = (branch.node_ids, *enclosing_scopes)
            infer(branch.node_ids, scopes)
            pending.extend((child, scopes) for child in reversed(branch.children))
    else:
        for region in definition.regions:
            node_ids = [node.id for node in region.nodes]
            infer(node_ids, (node_ids,))
    return parents


def plan_definition(original: str) -> tuple[str, dict[str, str]]:
    raw = json.loads(original)
    definition = ProjectDefinition.model_validate(raw)
    parents = _known_parents(definition)
    if not parents:
        return original, {}
    # Keep optional and unknown fields in the stored JSON, changing only the inferred links.
    for region in raw["regions"]:
        for node in region["nodes"]:
            if node["id"] in parents:
                node["parent_id"] = parents[node["id"]]
    ProjectDefinition.model_validate(raw)
    return json.dumps(raw, ensure_ascii=False, separators=(",", ":")), parents


def _definition_hash(definition: str) -> str:
    return sha256(definition.encode("utf-8")).hexdigest()


def _save_backup(directory: Path, backup: HierarchyBackup) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=directory, prefix="hierarchy-", suffix=".json",
                            mode="w", encoding="utf-8", delete=False) as output:
        output.write(backup.model_dump_json(indent=2) + "\n")
        output.flush()
        os.fsync(output.fileno())
    return Path(output.name)


def migrate(db: sqlite3.Connection, database: Path, backup_dir: Path,
            project_ids: list[str], *, dry_run: bool) -> None:
    if not dry_run:
        db.execute("BEGIN IMMEDIATE")
    ids = set(project_ids)
    rows = db.execute("SELECT id, definition FROM projects ORDER BY id").fetchall()
    if missing := ids - {project_id for project_id, _ in rows}:
        raise ValueError(f"项目不存在：{', '.join(sorted(missing))}")
    snapshots = []
    updates = []
    link_count = 0
    for project_id, original in rows:
        if ids and project_id not in ids:
            continue
        try:
            migrated, parents = plan_definition(original)
        except ValueError as error:
            raise ValueError(f"项目 {project_id} 的定义校验失败：{error}") from error
        for node_id, parent_id in parents.items():
            print(f"{project_id}: {node_id} → {parent_id}")
        if parents:
            link_count += len(parents)
            updates.append((migrated, project_id))
            snapshots.append(ProjectSnapshot(project_id=project_id, definition_before=original,
                                             migrated_sha256=_definition_hash(migrated)))
    if dry_run or not updates:
        print(f"{'预览' if dry_run else '迁移'} {len(updates)} 个项目，需要补挂 {link_count} 条父子链接。")
        return

    backup = HierarchyBackup(version=1, database=str(database), projects=snapshots)
    path = _save_backup(backup_dir, backup)
    print(f"迁移前备份 {path}")
    db.executemany("UPDATE projects SET definition = ? WHERE id = ?", updates)
    db.commit()
    print(f"迁移 {len(updates)} 个项目，补挂 {link_count} 条父子链接。")


def rollback(db: sqlite3.Connection, backup_path: Path) -> None:
    backup = HierarchyBackup.model_validate_json(backup_path.read_text(encoding="utf-8-sig"))
    db.execute("BEGIN IMMEDIATE")
    updates = []
    seen = set()
    for entry in backup.projects:
        if entry.project_id in seen:
            raise ValueError(f"备份重复包含项目 {entry.project_id}")
        seen.add(entry.project_id)
        ProjectDefinition.model_validate_json(entry.definition_before)
        row = db.execute("SELECT definition FROM projects WHERE id = ?", (entry.project_id,)).fetchone()
        if row is None:
            raise ValueError(f"项目不存在：{entry.project_id}")
        current, = row
        if current == entry.definition_before:
            continue
        if _definition_hash(current) != entry.migrated_sha256:
            raise ValueError(f"项目 {entry.project_id} 在迁移后已更改，回滚已停止以保留后续编辑。")
        updates.append((entry.definition_before, entry.project_id))
    db.executemany("UPDATE projects SET definition = ? WHERE id = ?", updates)
    db.commit()
    print(f"已恢复 {len(updates)} 个项目的原始 definition。")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True, help="现有 KnowTerra SQLite 文件")
    parser.add_argument("--project-id", action="append", default=[], help="限定项目，可重复；默认扫描全部")
    parser.add_argument("--backup-dir", type=Path, help="备份目录，默认为数据库旁的 hierarchy-backups")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="只读连接，打印将补挂的链接")
    mode.add_argument("--rollback", type=Path, help="从迁移前 JSON 备份原样恢复")
    args = parser.parse_args(argv)
    if args.rollback and (args.project_id or args.backup_dir):
        parser.error("回滚范围来自备份，不能同时指定 --project-id 或 --backup-dir。")

    database = args.db.resolve()
    uri = database.as_uri() + ("?mode=ro" if args.dry_run else "?mode=rw")
    try:
        with closing(sqlite3.connect(uri, uri=True, timeout=10)) as db, db:
            if args.rollback:
                rollback(db, args.rollback)
            else:
                migrate(db, database, args.backup_dir or database.parent / "hierarchy-backups",
                        args.project_id, dry_run=args.dry_run)
    except (OSError, sqlite3.Error, ValueError) as error:
        print(f"层级迁移失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
