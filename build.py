"""Download the files that are too big to keep in the code: the photo and three.js.

    python build.py

Vercel runs this on every deploy (see vercel.json). On your own computer run it
once before you start the app. Files that are already there are kept.
"""
import hashlib
import time
import urllib.request
from pathlib import Path

STATIC = Path(__file__).parent / "static"
AGENT = "Patra/1.0 (https://github.com/Bhaskar-Mehta/ai-ml-intern-patra-letter-writer)"
# "Sunset view of Everest" by Nir B. Gurung, CC BY-SA 4.0
PHOTO = "https://commons.wikimedia.org/wiki/Special:FilePath/Sunset_view_of_Everest.jpg?width="
THREE = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"
THREE_SHA256 = "08fd7545d13d2c7fb65ab691530a802dafefd638596501854f267d0fb13c39e7"


def fetch(url):
    for wait in (2, 6, 15, 0):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read()
        except OSError as e:
            if not wait:
                raise SystemExit(f"Could not download {url}: {e}")
            time.sleep(wait)


def save(name, url, check):
    path = STATIC / name
    if path.exists() and check(path.read_bytes()):
        return
    data = fetch(url)
    if not check(data):
        raise SystemExit(f"{name}: the downloaded file is not what we expected")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"{name}: {len(data) // 1024} KB")


def is_jpeg(data):
    return data[:3] == b"\xff\xd8\xff" and len(data) > 20_000


if __name__ == "__main__":
    save("everest.jpg", PHOTO + "1920", is_jpeg)
    save("everest-small.jpg", PHOTO + "1280", is_jpeg)
    save("vendor/three.module.min.js", THREE, lambda d: hashlib.sha256(d).hexdigest() == THREE_SHA256)
