"""Streaming HTTP client for the hosted Query Classifier job API."""

import http.client
import json
import os
import time
import uuid
from pathlib import Path
from urllib.parse import quote, urlparse
from urllib.request import urlopen


DEFAULT_URL = "http://152.136.216.117/query-classifier/"


class QueryClassifierClient:
    def __init__(self, base_url=None, poll_interval=5, max_wait=7200):
        self.base_url = (base_url or os.environ.get("LEXIANG_SCENE_CLASSIFIER_URL") or DEFAULT_URL).rstrip("/") + "/"
        parsed = urlparse(self.base_url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError("invalid Query Classifier URL")
        self.poll_interval = poll_interval
        self.max_wait = max_wait

    def _url(self, relative):
        return self.base_url + relative.lstrip("/")

    def _json(self, relative):
        with urlopen(self._url(relative), timeout=30) as response:
            return json.load(response)

    def health(self):
        return self._json("health")

    def submit_file(self, path):
        path = Path(path)
        parsed = urlparse(self.base_url)
        boundary = "lexiang-" + uuid.uuid4().hex
        prefix = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{path.name}\"\r\n"
                  "Content-Type: text/csv\r\n\r\n").encode("utf-8")
        suffix = f"\r\n--{boundary}--\r\n".encode("ascii")
        endpoint = "api/large-jobs" if path.stat().st_size >= 100 * 1024 * 1024 else "api/jobs"
        connection_type = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
        connection = connection_type(parsed.hostname, parsed.port, timeout=3600)
        try:
            connection.putrequest("POST", parsed.path + endpoint)
            connection.putheader("Content-Type", f"multipart/form-data; boundary={boundary}")
            connection.putheader("Content-Length", str(len(prefix) + path.stat().st_size + len(suffix)))
            connection.endheaders()
            connection.send(prefix)
            with open(path, "rb") as source:
                while chunk := source.read(1024 * 1024):
                    connection.send(chunk)
            connection.send(suffix)
            response = connection.getresponse()
            body = response.read()
            if response.status >= 400:
                raise RuntimeError(f"classifier upload HTTP {response.status}: {body[:500]!r}")
            job = json.loads(body)
            job_id = job.get("job_id")
            if not isinstance(job_id, str) or not job_id:
                raise ValueError("classifier did not return job_id")
            return job_id
        finally:
            connection.close()

    def wait_for_job(self, job_id):
        deadline = time.monotonic() + self.max_wait
        encoded = quote(job_id, safe="")
        while time.monotonic() < deadline:
            job = self._json(f"api/jobs/{encoded}")
            status = job.get("status")
            if status == "done":
                return job
            if status in ("failed", "cancelled", "canceled"):
                raise RuntimeError(f"classifier job {status}: {job.get('error', '')}")
            time.sleep(self.poll_interval)
        raise TimeoutError("classifier job did not finish within max_wait")

    def download(self, job_id, output_path):
        output_path = Path(output_path)
        temporary = output_path.with_suffix(output_path.suffix + ".part")
        try:
            with urlopen(self._url(f"api/jobs/{quote(job_id, safe='')}/download"), timeout=3600) as response:
                with open(temporary, "wb") as target:
                    while chunk := response.read(1024 * 1024):
                        target.write(chunk)
            os.replace(temporary, output_path)
        finally:
            temporary.unlink(missing_ok=True)

    def classify_file(self, input_path, output_path):
        health = self.health()
        if health.get("status") != "ok" or health.get("vision_configured") is not True:
            raise RuntimeError("API-key-backed classifier is not ready")
        job_id = self.submit_file(input_path)
        self.wait_for_job(job_id)
        self.download(job_id, output_path)
        return job_id
