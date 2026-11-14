"""Loopback service for the React workspace's Python analyses."""

import base64
import json
import logging
import os
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

import cv2
import pandas as pd

from flare_research import droplets, literature, vision
from flare_research.catalog import CatalogUnavailable
from flare_research.scenarios import analyze_scenario

MAX_VIDEO_BYTES = 50 * 1024 * 1024


@lru_cache(maxsize=1)
def pdf_index(files):
    return literature.build_index()


def generator_model():
    return os.getenv("FLARE_MODEL") if os.getenv("ANTHROPIC_API_KEY") else None


def search_reports(query, generate=False):
    if not 1 <= len(query) <= 500:
        raise ValueError("Enter a question of up to 500 characters.")
    files = tuple((file, file.stat().st_mtime_ns) for file in sorted(literature.PDF_DIR.rglob("*.pdf")))
    index = pdf_index(files)
    hits = literature.retrieve(index, query)
    result = {"hits": hits, "skipped": index[3]}
    if generate and hits:
        model = generator_model()
        if not model:
            result["generationError"] = "Answer generation is unavailable. The retrieved excerpts are below."
        else:
            try:
                result["answer"] = literature.answer(hits, query, model)
            except Exception:
                logging.warning("Anthropic answer generation failed", exc_info=True)
                result["generationError"] = "Answer generation failed. The retrieved excerpts are below."
    return result


def droplet_datasets():
    datasets = []
    for path in sorted(droplets.DROPLET_DIR.glob("*.csv")):
        data = pd.read_csv(path)
        series = []
        for label, (points, unit) in droplets.droplet_histories(data).items():
            series.append({"label": label, "unit": unit, "fit": droplets.fit_k(points),
                           "points": points.to_dict(orient="records")})
        if series:
            datasets.append({"name": path.stem.split("Analyzed Data_", 1)[-1],
                             "source": data["reference_doi"].dropna().iloc[0],
                             "series": series})
    return {"datasets": datasets}


def video_analysis(body, length, params):
    kind = params.get("type", "")
    if kind not in vision.VIDEO_TYPES or not 1 <= length <= MAX_VIDEO_BYTES:
        raise ValueError("Choose an MP4, AVI, MOV, or MKV file under 50 MB.")
    step = int(params.get("step", 5))
    mode = params.get("mode", "otsu")
    threshold = int(params.get("threshold", 200))
    scale = float(params["scale"]) if params.get("scale") else None
    if not 1 <= step <= 30 or mode not in ("otsu", "fixed") or not 0 <= threshold <= 255:
        raise ValueError("Invalid video analysis settings.")
    if scale is not None and not 0.001 <= scale <= 100:
        raise ValueError("Calibration must be between 0.001 and 100 mm per pixel.")
    with TemporaryDirectory(prefix="flare-video-") as folder:
        path = Path(folder) / f"clip.{kind}"
        with path.open("wb") as file:
            while length:
                chunk = body.read(min(length, 1024 * 1024))
                if not chunk:
                    raise ValueError("The video upload was interrupted.")
                file.write(chunk)
                length -= len(chunk)
        _, frame = vision.probe_video(path, 0)
        if frame is None:
            raise ValueError("The video could not be decoded.")
        rows = vision.process_video(path, step, scale, mode, threshold, max_samples=300)
        preview = None
        if not rows.empty:
            _, detected = vision.probe_video(path, int(rows.iloc[0]["frame"]))
            if detected is not None:
                _, contour = vision.metrics(vision.flame_mask(detected, mode, threshold), scale)
                marked = vision.overlay(detected, contour)
                if marked.shape[1] > 960:
                    marked = cv2.resize(marked, (960, round(marked.shape[0] * 960 / marked.shape[1])))
                ok, jpeg = cv2.imencode(".jpg", marked)
                if ok:
                    preview = "data:image/jpeg;base64," + base64.b64encode(jpeg).decode("ascii")
        return {"metrics": json.loads(rows.to_json(orient="records")), "preview": preview,
                "csv": rows.to_csv(index=False) if not rows.empty else ""}


class AnalysisHandler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(30)
        super().setup()

    def send_json(self, status, payload):
        body = json.dumps(payload, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def dispatch(self):
        url = urlsplit(self.path)
        params = {key: values[0] for key, values in parse_qs(url.query).items()}
        if self.command == "GET" and url.path == "/literature":
            return search_reports(params.get("q", "").strip())
        if self.command == "GET" and url.path == "/capabilities":
            return {"citedAnswers": bool(generator_model())}
        if self.command == "GET" and url.path == "/scenario":
            return analyze_scenario(params.get("catalog_mode"), params)
        if self.command == "POST" and url.path == "/literature":
            length = int(self.headers.get("Content-Length", 0))
            if not 1 <= length <= 8192:
                raise ValueError("Enter a question of up to 500 characters.")
            payload = json.loads(self.rfile.read(length))
            if (not isinstance(payload, dict) or not isinstance(payload.get("question"), str)
                    or not isinstance(payload.get("generate", False), bool)):
                raise ValueError("Provide a question and a boolean generation preference.")
            return search_reports(payload["question"].strip(), payload.get("generate", False))
        if self.command == "GET" and url.path == "/droplets":
            return droplet_datasets()
        if self.command == "POST" and url.path == "/video":
            return video_analysis(self.rfile, int(self.headers.get("Content-Length", 0)), params)
        return None

    def handle_analysis(self):
        try:
            result = self.dispatch()
            self.send_json(200, result) if result is not None else self.send_json(404, {"error": "Unknown analysis."})
        except (BrokenPipeError, ConnectionResetError):
            return
        except CatalogUnavailable as error:
            self.send_json(503, {"error": str(error)})
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except Exception:
            logging.exception("FLARE analysis failed")
            self.send_json(500, {"error": "Analysis failed. Check the server log."})

    do_GET = handle_analysis
    do_POST = handle_analysis


if __name__ == "__main__":
    port = int(os.getenv("FLARE_ANALYSIS_PORT", "3001"))
    with HTTPServer(("127.0.0.1", port), AnalysisHandler) as server:
        print(f"FLARE analysis listening on 127.0.0.1:{port}", flush=True)
        server.serve_forever()
