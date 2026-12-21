"""Publish the static dashboard to the existing manual Amplify branch."""

import hashlib
import json
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.request import Request, urlopen


def amplify(command, *arguments):
    return json.loads(subprocess.check_output([
        "aws", "amplify", command, "--app-id", os.environ["AMPLIFY_APP"],
        "--branch-name", os.environ["AMPLIFY_BRANCH"], *arguments, "--output", "json",
    ], text=True))


def publish():
    output = Path("admin/out")
    files = {path.relative_to(output).as_posix(): path
             for path in sorted(output.rglob("*")) if path.is_file()}
    if "index.html" not in files:
        raise SystemExit("Missing dashboard export at admin/out/index.html.")

    with tempfile.TemporaryDirectory() as temp:
        file_map = Path(temp) / "files.json"
        file_map.write_text(json.dumps({
            name: hashlib.md5(path.read_bytes(), usedforsecurity=False).hexdigest()
            for name, path in files.items()
        }), encoding="utf-8")
        deployment = amplify("create-deployment", "--file-map", file_map.as_uri())

    uploads = deployment["fileUploadUrls"]
    if {name.lstrip("/") for name in uploads} != files.keys():
        raise SystemExit("Amplify did not return upload URLs for every dashboard file.")

    for name, url in uploads.items():
        content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
        request = Request(url, data=files[name.lstrip("/")].read_bytes(), method="PUT",
                          headers={"Content-Type": content_type})
        try:
            with urlopen(request, timeout=45):
                pass
        except (URLError, TimeoutError) as error:
            raise SystemExit(f"Amplify upload failed for {name} ({type(error).__name__}).") from None

    job_id = deployment["jobId"]
    amplify("start-deployment", "--job-id", job_id)
    print(f"Started Amplify deployment {job_id}.", flush=True)
    deadline = time.monotonic() + 600
    while time.monotonic() < deadline:
        status = amplify("get-job", "--job-id", job_id)["job"]["summary"]["status"]
        if status == "SUCCEED":
            return
        if status in {"FAILED", "CANCELLED", "CANCELLING"}:
            raise SystemExit(f"Amplify deployment {job_id} ended with {status}.")
        time.sleep(10)
    raise SystemExit(f"Amplify deployment {job_id} did not finish in 10 minutes.")


def check_dashboard():
    site = os.environ["DASHBOARD_URL"].rstrip("/")
    with urlopen(f"{site}/", timeout=30) as response:
        html = response.read().decode()
    assets = set(re.findall(r'(?:href|src)="(/_next/[^"]+\.(?:js|css))"', html))
    if not any(path.endswith(".js") for path in assets) or not any(path.endswith(".css") for path in assets):
        raise SystemExit("The deployed dashboard did not reference both CSS and JavaScript.")
    for path in sorted(assets):
        with urlopen(f"{site}{path}", timeout=30) as response:
            content_type = response.headers.get_content_type()
            expected = {"text/css"} if path.endswith(".css") else {"text/javascript", "application/javascript"}
            if content_type not in expected:
                raise SystemExit(f"{path} returned {content_type}, expected {', '.join(sorted(expected))}.")
    print(f"Verified {len(assets)} live dashboard assets.")


if __name__ == "__main__":
    publish()
    check_dashboard()
