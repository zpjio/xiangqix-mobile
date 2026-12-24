#!/usr/bin/env python3
"""Verify 16 KB ELF LOAD segment alignment for all 64-bit native libraries
(arm64-v8a / x86_64) inside Android release AAB/APK archives.

Required by Google Play for apps targeting Android 15+ (API 35+).
Usage:
    python3 scripts/verify-android-16kb.py [path/to/app-release.aab ...]
"""

import glob
import os
import re
import subprocess
import sys
import tempfile
import zipfile

MIN_ALIGN = 0x4000  # 16 KB


def main() -> int:
    archives = sys.argv[1:] if len(sys.argv) > 1 else sorted(
        glob.glob("packages/app/android/app/build/outputs/bundle/release/*.aab")
        + glob.glob("packages/app/android/app/build/outputs/apk/release/*.apk")
    )
    if not archives:
        print("ERROR: No release AAB/APK found to verify 16 KB ELF alignment.", file=sys.stderr)
        return 1

    checked_so = 0
    failures = []
    with tempfile.TemporaryDirectory() as tmpdir:
        for arch in archives:
            if not os.path.isfile(arch):
                failures.append(f"Archive not found: {arch}")
                continue
            with zipfile.ZipFile(arch, "r") as zf:
                for member in zf.namelist():
                    if not member.endswith(".so"):
                        continue
                    if "/arm64-v8a/" not in member and "/x86_64/" not in member:
                        continue
                    checked_so += 1
                    out_path = os.path.join(tmpdir, f"lib_{checked_so}.so")
                    with zf.open(member) as src, open(out_path, "wb") as dst:
                        dst.write(src.read())
                    out = subprocess.check_output(["readelf", "-lW", out_path], text=True)
                    for line in out.splitlines():
                        if re.match(r"^\s*LOAD\s+", line):
                            align = int(line.split()[-1], 16)
                            if align < MIN_ALIGN:
                                failures.append(
                                    f"{os.path.basename(arch)}::{member} LOAD align=0x{align:x} (< 0x{MIN_ALIGN:x})"
                                )

    if failures:
        for item in failures:
            print(f"::error::16 KB page alignment violation: {item}", file=sys.stderr)
        return 1

    print(
        f"16 KB ELF alignment check passed ({len(archives)} archive(s), {checked_so} 64-bit .so checked)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
