"""One-command deploy with the AWS CLI:  python infra/deploy.py [--skip-build]

Builds the data and web app, packages the Lambda with its database, creates or updates the
CloudFormation stack, uploads the site and invalidates CloudFront.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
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
    site = f"s3://{values['SiteBucketName']}"
    dist = ROOT / "web" / "dist"
    # hashed assets never change; everything else must be revalidated on each deploy
    run(AWS, "s3", "sync", str(dist / "assets"), f"{site}/assets", "--delete",
        "--cache-control", "public,max-age=31536000,immutable", "--only-show-errors")
    # CloudFront only compresses an allow-list of content types; octet-stream is not on it, wasm is.
    # The worker reads the file as an ArrayBuffer, so the label changes nothing but the transfer size.
    run(AWS, "s3", "cp", str(dist / "data" / "sales.bin"), f"{site}/data/sales.bin",
        "--content-type", "application/wasm", "--cache-control", "public,max-age=300", "--only-show-errors")
    run(AWS, "s3", "sync", str(dist), site, "--exclude", "assets/*", "--exclude", "data/sales.bin",
        "--cache-control", "public,max-age=300", "--only-show-errors")
    run(AWS, "cloudfront", "create-invalidation", "--distribution-id", values["DistributionId"],
        "--paths", "/*", "--query", "Invalidation.Status", "--output", "text")
    print("\nLive at", values["Url"])


if __name__ == "__main__":
    main()
