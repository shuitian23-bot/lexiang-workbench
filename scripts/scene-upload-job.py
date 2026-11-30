"""Classify one uploaded file with the API-key-backed Query Classifier service."""
import argparse
import csv
import json
import os
import sys
import uuid
from pathlib import Path


def resolve_pipeline_dir():
    configured = os.environ.get("PYTHON_PIPELINE_DIR")
    if configured and (Path(configured) / "scene_remote_client.py").is_file():
        return Path(configured)
    bundled = Path(__file__).resolve().parent
    if (bundled / "scene_remote_client.py").is_file():
        return bundled
    local = Path(__file__).resolve().parents[2] / "lexiang-pipeline-dev"
    return local if (local / "scene_remote_client.py").is_file() else Path("/home/zhouyue118/lexiang-pipeline")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("output_dir")
    args = parser.parse_args()
    pipeline_dir = resolve_pipeline_dir()
    sys.path.insert(0, str(pipeline_dir))
    from scene_remote_client import QueryClassifierClient

    source = Path(args.input)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    if source.suffix.lower() not in {".csv", ".xlsx", ".xls"}:
        raise ValueError("仅支持 CSV 和 Excel 文件")
    uploaded = source
    converted = None
    if source.suffix.lower() != ".csv":
        import pandas as pd
        converted = output_dir / f"input-{uuid.uuid4().hex}.csv"
        pd.read_excel(source).to_csv(converted, index=False, encoding="utf-8-sig")
        uploaded = converted

    result = output_dir / f"五场景标注结果_{uuid.uuid4().hex}.csv"
    temporary = result.with_suffix(".csv.part")
    try:
        job_id = QueryClassifierClient().classify_file(uploaded, temporary)
        with uploaded.open("r", encoding="utf-8-sig", newline="") as stream:
            source_count = sum(1 for _ in csv.DictReader(stream))
        with temporary.open("r", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            required = {"scene", "scene2", "scene3"}
            if not required.issubset(reader.fieldnames or []):
                raise ValueError("分类结果缺少 scene/scene2/scene3")
            total = 0
            for row in reader:
                if any(not row.get(column, "").strip() for column in required):
                    raise ValueError(f"分类结果第 {total + 1} 行场景字段为空")
                total += 1
        if total != source_count:
            raise ValueError(f"分类结果行数不一致：输入 {source_count}，输出 {total}")
        os.replace(temporary, result)
        print(json.dumps({"output": str(result.resolve()), "total": total,
                          "taxonomy": "scene/scene2/scene3", "job_id": job_id}, ensure_ascii=False))
    finally:
        temporary.unlink(missing_ok=True)
        if converted:
            converted.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
