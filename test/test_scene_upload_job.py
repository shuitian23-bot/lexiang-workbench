import json
import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "scene-upload-job.py"


class SceneUploadJobTests(unittest.TestCase):
    def test_missing_external_client_uses_bundled_client(self):
        spec = importlib.util.spec_from_file_location("scene_upload_job", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with mock.patch.dict(os.environ, {"PYTHON_PIPELINE_DIR": str(SCRIPT.parent / "missing")}, clear=True):
            self.assertEqual(module.resolve_pipeline_dir(), SCRIPT.parent)
            self.assertTrue((module.resolve_pipeline_dir() / "scene_remote_client.py").is_file())

    def test_local_client_path_uses_workspace_sibling_without_server_override(self):
        spec = importlib.util.spec_from_file_location("scene_upload_job", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertTrue((module.resolve_pipeline_dir() / "scene_remote_client.py").exists())

    def test_accepts_complete_five_scene_result(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as root:
            folder = Path(root)
            (folder / "scene_remote_client.py").write_text(
                "class QueryClassifierClient:\n"
                "    def classify_file(self, source, target):\n"
                "        target.write_text('user_question,scene,scene2,scene3\\n价格,Buy,商品咨询,价格费用\\n', encoding='utf-8')\n"
                "        return 'test-job'\n", encoding="utf-8")
            source = folder / "input.csv"
            source.write_text("user_question\n价格\n", encoding="utf-8")
            env = {**os.environ, "PYTHON_PIPELINE_DIR": root}
            result = subprocess.run([sys.executable, str(SCRIPT), str(source), root],
                                    env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            payload = json.loads(result.stdout)
            self.assertEqual(payload["total"], 1)
            self.assertEqual(payload["taxonomy"], "scene/scene2/scene3")
            self.assertTrue(Path(payload["output"]).is_file())

    def test_rejects_missing_scene3_without_publishing_result(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as root:
            folder = Path(root)
            (folder / "scene_remote_client.py").write_text(
                "class QueryClassifierClient:\n"
                "    def classify_file(self, source, target):\n"
                "        target.write_text('user_question,scene,scene2,scene3\\n价格,Buy,商品咨询,\\n', encoding='utf-8')\n"
                "        return 'test-job'\n", encoding="utf-8")
            source = folder / "input.csv"
            source.write_text("user_question\n价格\n", encoding="utf-8")
            result = subprocess.run([sys.executable, str(SCRIPT), str(source), root],
                                    env={**os.environ, "PYTHON_PIPELINE_DIR": root}, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("场景字段为空", result.stderr)
            self.assertEqual(list(folder.glob("五场景标注结果_*.csv")), [])


if __name__ == "__main__":
    unittest.main()
