"""Index classified Query CSV files and read exact scene evidence for the assistant."""
import argparse
import csv
import json
import sqlite3
import sys
from pathlib import Path


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("CREATE TABLE IF NOT EXISTS queries (source TEXT, row_id TEXT, date TEXT, query TEXT, scene TEXT, scene2 TEXT, scene3 TEXT, mode TEXT, activity_excluded INTEGER, taxonomy_version TEXT)")
    existing = {row[1] for row in db.execute("PRAGMA table_info(queries)")}
    for name in ("rule_version", "activity_config_version", "decision_source", "activity_id", "activity_config_complete"):
        if name not in existing:
            db.execute(f"ALTER TABLE queries ADD COLUMN {name} {'INTEGER' if name == 'activity_config_complete' else 'TEXT'}")
    db.execute("CREATE INDEX IF NOT EXISTS queries_scope ON queries(date, scene, mode)")
    db.execute("CREATE INDEX IF NOT EXISTS queries_deep_scope ON queries(date, scene2, scene3)")
    return db


def import_csv(db, source):
    source = str(Path(source).resolve())
    db.execute("DELETE FROM queries WHERE source = ?", (source,))
    batch = []
    with open(source, encoding="utf-8-sig", newline="") as handle:
        for number, row in enumerate(csv.DictReader(handle), 2):
            day = (row.get("dtd") or row.get("date") or row.get("query_occurred_at") or "")[:10]
            if not day or not row.get("user_question"):
                continue
            channel = (row.get("access_channel") or "").strip().lower()
            mode = "passive" if "_auto" in channel or channel == "auto_query" else "active"
            activity = row.get("activity_excluded")
            activity = 1 if str(activity).lower() in ("1", "true", "yes") else (0 if str(activity).lower() in ("0", "false", "no") else None)
            batch.append((source, row.get("id") or f"{source}:{number}", day, row["user_question"].strip(), (row.get("scene") or "").strip(),
                          (row.get("scene2") or "").strip(), (row.get("scene3") or "").strip(), mode, activity,
                          row.get("taxonomy_version") or "", row.get("rule_version") or "",
                          row.get("activity_config_version") or "", row.get("decision_source") or "",
                          row.get("activity_id") or "", 1 if str(row.get("activity_config_complete") or "").lower() in ("1", "true", "yes") else 0))
            if len(batch) >= 10000:
                db.executemany("INSERT INTO queries (source,row_id,date,query,scene,scene2,scene3,mode,activity_excluded,taxonomy_version,rule_version,activity_config_version,decision_source,activity_id,activity_config_complete) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
                batch.clear()
    if batch:
        db.executemany("INSERT INTO queries (source,row_id,date,query,scene,scene2,scene3,mode,activity_excluded,taxonomy_version,rule_version,activity_config_version,decision_source,activity_id,activity_config_complete) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
    db.commit()
    return db.execute("SELECT COUNT(*) FROM queries WHERE source=?", (source,)).fetchone()[0]


def search_keyword(db, args):
    keyword = (args.keyword or "").strip()
    if not keyword or len(keyword) > 100:
        raise ValueError("关键词长度应为 1～100 个字符")
    if args.mode not in ("all", "active", "passive"):
        raise ValueError("关键词查询模式仅支持 all/active/passive")
    indexed = db.execute("SELECT MIN(date), MAX(date), COUNT(DISTINCT row_id) FROM queries").fetchone()
    if not indexed[0]:
        return {"status": "no_data", "keyword": keyword, "mode": args.mode,
                "indexed_from": None, "indexed_to": None, "indexed_rows": 0,
                "from": args.start, "to": args.end, "matched_count": 0, "distinct_queries": 0, "top_queries": []}
    start, end = args.start or indexed[0], args.end or indexed[1]
    if start > end:
        raise ValueError("起始日期晚于结束日期")
    clauses = ["date BETWEEN ? AND ?", "instr(query, ?) > 0"]
    params = [start, end, keyword]
    if args.mode != "all":
        clauses.append("mode = ?")
        params.append(args.mode)
    where = " AND ".join(clauses)
    totals = db.execute(f"SELECT COUNT(DISTINCT row_id), COUNT(DISTINCT query) FROM queries WHERE {where}", params).fetchone()
    top = [dict(row) for row in db.execute(
        f"SELECT query, COUNT(DISTINCT row_id) AS count FROM queries WHERE {where} "
        "GROUP BY query ORDER BY count DESC, query LIMIT 10", params)]
    return {"status": "ready" if totals[0] else "no_data", "source": "classified_query_detail",
            "scope": "indexed_records", "keyword": keyword, "mode": args.mode,
            "indexed_from": indexed[0], "indexed_to": indexed[1], "indexed_rows": indexed[2],
            "from": start, "to": end, "matched_count": totals[0],
            "distinct_queries": totals[1], "top_queries": top}


def query(db, args):
    if args.start > args.end:
        raise ValueError("起始日期晚于结束日期")
    if not args.scene:
        raise ValueError("必须传最终场景路径")
    clauses = ["date BETWEEN ? AND ?"]
    params = [args.start, args.end]
    parts = [part.strip() for part in args.scene.split("/")]
    if len(parts) > 3 or not all(parts):
        raise ValueError("场景路径应为 scene / scene2 / scene3")
    for column, value in zip(("scene", "scene2", "scene3"), parts):
        clauses.append(f"{column} = ?")
        params.append(value)
    if args.mode in ("active", "passive"):
        clauses.append("mode = ?")
        params.append(args.mode)
    elif args.mode == "noactivity":
        clauses.extend(("mode = 'active'", "activity_excluded = 0"))
    elif args.mode != "all":
        raise ValueError("模式仅支持 all/active/passive/noactivity")
    where = " AND ".join(clauses)
    total = db.execute(f"SELECT COUNT(*) FROM queries WHERE {where}", params).fetchone()[0]
    daily = [dict(row) for row in db.execute(f"SELECT date, COUNT(*) AS count FROM queries WHERE {where} GROUP BY date ORDER BY date", params)]
    top = [dict(row) for row in db.execute(f"SELECT query, COUNT(*) AS count FROM queries WHERE {where} GROUP BY query ORDER BY count DESC, query LIMIT 20", params)]
    limit = min(100, max(1, args.limit))
    offset = max(0, args.offset)
    rows = [dict(row) for row in db.execute(f"SELECT row_id AS id, date, query, scene, scene2, scene3, mode, taxonomy_version, rule_version, activity_config_version, activity_config_complete, decision_source, activity_id FROM queries WHERE {where} ORDER BY date DESC, row_id LIMIT ? OFFSET ?", params + [limit, offset])]
    versions = [row[0] for row in db.execute(f"SELECT DISTINCT taxonomy_version FROM queries WHERE {where}", params)]
    rule_versions = [row[0] for row in db.execute(f"SELECT DISTINCT rule_version FROM queries WHERE {where}", params)]
    unknown_activity = db.execute(f"SELECT COUNT(*) FROM queries WHERE {where.replace('activity_excluded = 0', '1=1')} AND mode='active' AND activity_excluded IS NULL", params).fetchone()[0] if args.mode == "noactivity" else 0
    unverified_activity = db.execute(f"SELECT COUNT(*) FROM queries WHERE {where} AND (COALESCE(activity_config_version, '') = '' OR COALESCE(activity_config_complete, 0) != 1)", params).fetchone()[0] if args.mode == "noactivity" else 0
    version_status = "ready" if len(versions) == 1 and versions[0] else "unverified" if not versions or versions == [""] else "version_mismatch"
    rule_version_status = "ready" if len(rule_versions) == 1 and rule_versions[0] else "unverified" if not rule_versions or rule_versions == [""] else "version_mismatch"
    status = "partial" if (args.mode == "noactivity" and (unknown_activity or unverified_activity)) or (total and (version_status != "ready" or rule_version_status != "ready")) else ("ready" if total else "no_data")
    result = {"status": status, "from": args.start, "to": args.end, "scene": args.scene,
            "mode": args.mode, "total": total, "daily": daily, "top_queries": top, "rows": rows,
            "limit": limit, "offset": offset, "versions": versions,
            "version_status": version_status,
            "rule_versions": rule_versions, "rule_version_status": rule_version_status,
            "unknown_activity": unknown_activity,
            "unverified_activity": unverified_activity,
            "source": "classified_query_detail",
            "reason": "分类或规则版本缺失或不一致，结果尚未完成口径核验" if (version_status != "ready" or rule_version_status != "ready") and total else
                      "部分主动 Query 缺少活动配置判定或配置版本，去活动视图覆盖不完整" if status == "partial" else ""}
    if args.baseline_from or args.baseline_to:
        if not args.baseline_from or not args.baseline_to or args.baseline_from > args.baseline_to or args.baseline_to >= args.start:
            raise ValueError("基准期日期无效或与观察期重叠")
        scope = " AND ".join(clauses[1:])
        scope_params = params[2:]
        compared = db.execute(f"SELECT query, SUM(CASE WHEN date BETWEEN ? AND ? THEN 1 ELSE 0 END) AS baseline, "
                              f"SUM(CASE WHEN date BETWEEN ? AND ? THEN 1 ELSE 0 END) AS current "
                              f"FROM queries WHERE (date BETWEEN ? AND ? OR date BETWEEN ? AND ?)"
                              + (f" AND {scope}" if scope else "") + " GROUP BY query",
                              [args.baseline_from, args.baseline_to, args.start, args.end,
                               args.baseline_from, args.baseline_to, args.start, args.end] + scope_params).fetchall()
        changes = [{"query": row[0], "baseline": row[1], "current": row[2], "delta": row[2] - row[1]} for row in compared]
        result["comparison"] = {"baseline_from": args.baseline_from, "baseline_to": args.baseline_to,
                                 "baseline_total": sum(row["baseline"] for row in changes), "current_total": sum(row["current"] for row in changes),
                                 "increases": sorted((row for row in changes if row["delta"] > 0), key=lambda row: (-row["delta"], row["query"]))[:20],
                                 "decreases": sorted((row for row in changes if row["delta"] < 0), key=lambda row: (row["delta"], row["query"]))[:20]}
        result["comparison"]["delta"] = result["comparison"]["current_total"] - result["comparison"]["baseline_total"]
        compared_versions = [row[0] for row in db.execute(f"SELECT DISTINCT taxonomy_version FROM queries WHERE (date BETWEEN ? AND ? OR date BETWEEN ? AND ?)"
                              + (f" AND {scope}" if scope else ""),
                              [args.baseline_from, args.baseline_to, args.start, args.end] + scope_params)]
        result["comparison"]["version_status"] = "ready" if len(compared_versions) == 1 and compared_versions[0] else "unverified" if not compared_versions or compared_versions == [""] else "version_mismatch"
        compared_rules = [row[0] for row in db.execute(f"SELECT DISTINCT rule_version FROM queries WHERE (date BETWEEN ? AND ? OR date BETWEEN ? AND ?)"
                              + (f" AND {scope}" if scope else ""),
                              [args.baseline_from, args.baseline_to, args.start, args.end] + scope_params)]
        result["comparison"]["rule_version_status"] = "ready" if len(compared_rules) == 1 and compared_rules[0] else "unverified" if not compared_rules or compared_rules == [""] else "version_mismatch"
    return result


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    importer = sub.add_parser("import")
    importer.add_argument("--db", required=True)
    importer.add_argument("--csv", required=True)
    reader = sub.add_parser("query")
    reader.add_argument("--db", required=True)
    reader.add_argument("--from", dest="start", required=True)
    reader.add_argument("--to", dest="end", required=True)
    reader.add_argument("--scene", required=True)
    reader.add_argument("--mode", default="all")
    reader.add_argument("--limit", type=int, default=20)
    reader.add_argument("--offset", type=int, default=0)
    reader.add_argument("--baseline-from")
    reader.add_argument("--baseline-to")
    search = sub.add_parser("search")
    search.add_argument("--db", required=True)
    search.add_argument("--keyword", required=True)
    search.add_argument("--from", dest="start")
    search.add_argument("--to", dest="end")
    search.add_argument("--mode", default="all")
    args = parser.parse_args()
    if args.action != "import" and not Path(args.db).exists():
        print(json.dumps({"status": "unavailable", "reason": "尚未接入已分类 Query 明细索引"}, ensure_ascii=False))
        return
    with connect(args.db) as db:
        result = {"imported": import_csv(db, args.csv)} if args.action == "import" else search_keyword(db, args) if args.action == "search" else query(db, args)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
