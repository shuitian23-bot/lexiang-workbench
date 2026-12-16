import csv
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "scene_query_index.py"


class SceneQueryIndexTests(unittest.TestCase):
    def test_keyword_search_includes_unclassified_rows_from_multiple_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            index = root / "queries.sqlite"
            for name in ("first", "second"):
                source = root / f"{name}.csv"
                with source.open("w", encoding="utf-8-sig", newline="") as handle:
                    writer = csv.DictWriter(handle, fieldnames=["dtd", "user_question"])
                    writer.writeheader()
                    writer.writerow({"dtd": "2026-11-15", "user_question": "乐豆怎么用"})
                subprocess.run([sys.executable, str(SCRIPT), "import", "--db", str(index), "--csv", str(source)], check=True, capture_output=True)
            result = subprocess.run([sys.executable, str(SCRIPT), "search", "--db", str(index), "--keyword", "乐豆"], check=True, capture_output=True, encoding="utf-8")
            data = json.loads(result.stdout)
            self.assertEqual(data["matched_count"], 2)
            self.assertEqual(data["top_queries"], [{"query": "乐豆怎么用", "count": 2}])
            self.assertEqual(data["indexed_rows"], 2)

    def test_keyword_top_ten_searches_all_indexed_queries_with_literal_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            source = root / "classified.csv"
            with source.open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=["id", "dtd", "user_question", "scene", "access_channel"])
                writer.writeheader()
                writer.writerows([
                    {"id": "1", "dtd": "2026-11-13", "user_question": "乐豆怎么用", "scene": "Member", "access_channel": "shop"},
                    {"id": "2", "dtd": "2026-11-14", "user_question": "乐豆怎么用", "scene": "Member", "access_channel": "shop"},
                    {"id": "3", "dtd": "2026-11-15", "user_question": "查乐豆", "scene": "Support", "access_channel": "auto_query"},
                    {"id": "4", "dtd": "2026-11-15", "user_question": "电脑价格", "scene": "Buy", "access_channel": "shop"},
                    {"id": "5", "dtd": "2026-11-15", "user_question": "100%乐豆", "scene": "Member", "access_channel": "shop"},
                ])
            index = root / "queries.sqlite"
            subprocess.run([sys.executable, str(SCRIPT), "import", "--db", str(index), "--csv", str(source)], check=True, capture_output=True)
            result = subprocess.run([sys.executable, str(SCRIPT), "search", "--db", str(index), "--keyword", "乐豆"], check=True, capture_output=True, encoding="utf-8")
            data = json.loads(result.stdout)
            self.assertEqual(data["matched_count"], 4)
            self.assertEqual(data["top_queries"][0], {"query": "乐豆怎么用", "count": 2})
            self.assertEqual(data["from"], "2026-11-13")
            self.assertEqual(data["to"], "2026-11-15")
            self.assertEqual(data["indexed_rows"], 5)
            active = subprocess.run([sys.executable, str(SCRIPT), "search", "--db", str(index), "--keyword", "乐豆", "--from", "2026-11-15", "--to", "2026-11-15", "--mode", "active"], check=True, capture_output=True, encoding="utf-8")
            self.assertEqual(json.loads(active.stdout)["matched_count"], 1)
            literal = subprocess.run([sys.executable, str(SCRIPT), "search", "--db", str(index), "--keyword", "%"], check=True, capture_output=True, encoding="utf-8")
            self.assertEqual(json.loads(literal.stdout)["matched_count"], 1)

    def test_exact_scene_and_period_query_from_classified_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            source = root / "classified.csv"
            with source.open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=["id", "dtd", "user_question", "scene", "scene2", "scene3", "access_channel"])
                writer.writeheader()
                writer.writerows([
                    {"id": "1", "dtd": "2026-11-13", "user_question": "方案怎么部署", "scene": "Solution 方案咨询与交付", "scene2": "方案咨询", "scene3": "部署", "access_channel": "shop"},
                    {"id": "2", "dtd": "2026-11-15", "user_question": "方案怎么部署", "scene": "Solution 方案咨询与交付", "scene2": "方案咨询", "scene3": "部署", "access_channel": "shop"},
                    {"id": "3", "dtd": "2026-11-15", "user_question": "方案报价", "scene": "Solution 方案咨询与交付", "scene2": "方案咨询", "scene3": "价格", "access_channel": "auto_query"},
                    {"id": "4", "dtd": "2026-11-15", "user_question": "电脑价格", "scene": "Buy 产品购买与采购", "scene2": "商品咨询", "scene3": "价格", "access_channel": "shop"},
                ])
            index = root / "queries.sqlite"
            subprocess.run([sys.executable, str(SCRIPT), "import", "--db", str(index), "--csv", str(source)], check=True, capture_output=True)
            result = subprocess.run([sys.executable, str(SCRIPT), "query", "--db", str(index), "--from", "2026-11-13", "--to", "2026-11-15", "--scene", "Solution 方案咨询与交付", "--mode", "active"], check=True, capture_output=True, encoding="utf-8")
            data = json.loads(result.stdout)
            self.assertEqual(data["total"], 2)
            self.assertEqual(data["status"], "partial")
            self.assertEqual(data["version_status"], "unverified")
            self.assertEqual(data["rule_version_status"], "unverified")
            self.assertEqual(data["top_queries"][0]["query"], "方案怎么部署")
            self.assertEqual(data["daily"], [{"date": "2026-11-13", "count": 1}, {"date": "2026-11-15", "count": 1}])
            self.assertEqual(len(data["rows"]), 2)
            compared = subprocess.run([sys.executable, str(SCRIPT), "query", "--db", str(index), "--from", "2026-11-15", "--to", "2026-11-15", "--baseline-from", "2026-11-13", "--baseline-to", "2026-11-14", "--scene", "Solution 方案咨询与交付", "--mode", "all"], check=True, capture_output=True, encoding="utf-8")
            change = json.loads(compared.stdout)["comparison"]
            self.assertEqual(change["delta"], 1)
            self.assertEqual(change["increases"][0]["query"], "方案报价")

    def test_noactivity_requires_activity_config_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            source = root / "classified.csv"
            with source.open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=["id", "dtd", "user_question", "scene", "scene2", "scene3", "activity_excluded", "taxonomy_version", "activity_config_version", "activity_config_complete"])
                writer.writeheader()
                writer.writerows([
                    {"id": "1", "dtd": "2026-11-15", "user_question": "每日福利", "scene": "Member", "scene2": "会员运营", "scene3": "会员活动", "activity_excluded": "false", "taxonomy_version": "2.0", "activity_config_version": ""},
                    {"id": "2", "dtd": "2026-11-15", "user_question": "会员权益", "scene": "Member", "scene2": "会员运营", "scene3": "会员权益", "activity_excluded": "false", "taxonomy_version": "2.0", "activity_config_version": "snapshot-1", "activity_config_complete": "true"},
                ])
            index = root / "queries.sqlite"
            subprocess.run([sys.executable, str(SCRIPT), "import", "--db", str(index), "--csv", str(source)], check=True, capture_output=True)
            result = subprocess.run([sys.executable, str(SCRIPT), "query", "--db", str(index), "--from", "2026-11-15", "--to", "2026-11-15", "--scene", "Member", "--mode", "noactivity"], check=True, capture_output=True, encoding="utf-8")
            data = json.loads(result.stdout)
            self.assertEqual(data["status"], "partial")
            self.assertEqual(data["unverified_activity"], 1)


if __name__ == "__main__":
    unittest.main()
