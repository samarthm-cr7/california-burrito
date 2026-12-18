"""One-command deploy with the AWS CLI:  python infra/deploy.py [--skip-build]

Builds the data and web app, packages the Lambda with its database, creates or updates the
CloudFormation stack and publishes the site to Amplify Hosting.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STACK = "the-pass"
DEFAULT_WINDOWS_CLI = Path("C:/Program Files/Amazon/AWSCLIV2/aws.exe")
AWS = shutil.which("aws") or (str(DEFAULT_WINDOWS_CLI) if DEFAULT_WINDOWS_CLI.exists() else "aws")
NPM = shutil.which("npm") or "npm"


def run(*cmd: str, cwd: Path = ROOT, capture: bool = False) -> str:
    print("$", " ".join(Path(cmd[0]).stem if i == 0 else c for i, c in enumerate(cmd)), flush=True)
    res = subprocess.run(cmd, cwd=cwd, check=True, text=True, capture_output=capture)
    return res.stdout.strip() if capture else ""


def package() -> tuple[Path, str]:
    out = Path(tempfile.gettempdir()) / f"{STACK}-api.zip"
    digest = hashlib.sha256()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name in ("handler.py", "orders.db"):
            data = (ROOT / "api" / name).read_bytes()
            digest.update(data)
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    return out, f"api/{digest.hexdigest()[:16]}.zip"


def publish(app_id: str) -> None:
    """Amplify manual deployment: zip the build, upload to the presigned URL, start and wait."""
    dist = ROOT / "web" / "dist"
    bundle = Path(tempfile.gettempdir()) / f"{STACK}-site.zip"
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
        for file in dist.rglob("*"):
            # the uncompressed snapshot is only for tests; browsers fetch the .gz
            if file.is_file() and file.name != "sales.bin":
                z.write(file, file.relative_to(dist).as_posix())
    job = json.loads(run(AWS, "amplify", "create-deployment", "--app-id", app_id, "--branch-name", "main",
                         "--output", "json", capture=True))
    request = urllib.request.Request(job["zipUploadUrl"], data=bundle.read_bytes(), method="PUT",
                                     headers={"Content-Type": "application/zip"})
    urllib.request.urlopen(request, timeout=120).close()
    run(AWS, "amplify", "start-deployment", "--app-id", app_id, "--branch-name", "main",
        "--job-id", job["jobId"], "--query", "jobSummary.status", "--output", "text")
    for _ in range(60):
        status = run(AWS, "amplify", "get-job", "--app-id", app_id, "--branch-name", "main", "--job-id", job["jobId"],
                     "--query", "job.summary.status", "--output", "text", capture=True)
        if status == "SUCCEED":
            return
        if status in ("FAILED", "CANCELLED"):
            raise SystemExit(f"Amplify deployment {status}")
        time.sleep(3)
    raise SystemExit("Amplify deployment timed out")


def main() -> None:
    if "--skip-build" not in sys.argv:
        run(sys.executable, "etl/build.py")
        run(NPM, "ci", cwd=ROOT / "web")
        run(NPM, "test", cwd=ROOT / "web")
        run(NPM, "run", "build", cwd=ROOT / "web")

    region = run(AWS, "configure", "get", "region", capture=True)
    account = run(AWS, "sts", "get-caller-identity", "--query", "Account", "--output", "text", capture=True)
    artifacts = f"{STACK}-artifacts-{account}-{region}"
    if subprocess.run([AWS, "s3api", "head-bucket", "--bucket", artifacts], capture_output=True).returncode:
        run(AWS, "s3", "mb", f"s3://{artifacts}")

    bundle, key = package()
    run(AWS, "s3", "cp", str(bundle), f"s3://{artifacts}/{key}", "--only-show-errors")
    run(AWS, "cloudformation", "deploy", "--stack-name", STACK, "--template-file", "infra/template.yaml",
        "--capabilities", "CAPABILITY_IAM", "--no-fail-on-empty-changeset",
        "--parameter-overrides", f"CodeBucket={artifacts}", f"CodeKey={key}")

    outputs = json.loads(run(AWS, "cloudformation", "describe-stacks", "--stack-name", STACK,
                             "--query", "Stacks[0].Outputs", "--output", "json", capture=True))
    values = {o["OutputKey"]: o["OutputValue"] for o in outputs}
    publish(values["AmplifyAppId"])
    print("\nLive at", values["Url"])


if __name__ == "__main__":
    main()
