"""Streamlit views for the FLARE research tools."""

import hashlib
import logging
import os
from pathlib import Path
import tempfile

import pandas as pd
import streamlit as st

from flare_research import droplets, literature, vision
from flare_research.catalog import DATA, CatalogUnavailable, load_catalog
from flare_research.matching import FEATURES, GAP_THRESHOLD, coverage_plot, gap_report, rank
from flare_research.report import research_report
from matplotlib import pyplot as plt

LOGGER = logging.getLogger(__name__)
VIDEO_DIR = DATA / "videos"


def scenario_form(catalog):
    with st.sidebar:
        st.header("Scenario")
        materials = sorted(set(catalog["material"].dropna())) or ["fabric", "polymer film"]
        material = st.selectbox("Fuel material", materials, accept_new_options=True)
        gravity = st.select_slider("Gravity (g)", [1e-6, 1e-3, 0.01, 0.16, 0.38, 1.0],
                                   format_func=lambda value: f"{value:g}")
        return {
            "material": material,
            "gravity_g": gravity,
            "o2_pct": st.slider("Oxygen (%)", 15.0, 50.0, 21.0, 0.5),
            "pressure_kpa": st.slider("Pressure (kPa)", 20.0, 200.0, 101.0, 1.0),
            "flow_cm_s": st.slider("Flow (cm/s)", 0.0, 100.0, 20.0, 1.0),
        }


def show_matches(ranked):
    if ranked.empty:
        st.info("No curated experiment records are available in the research catalog.")
        return
    columns = ["id", "title", "material", *FEATURES, "known_conditions", "similarity", "source"]
    st.dataframe(ranked[columns], hide_index=True, column_config={
        "similarity": st.column_config.NumberColumn("Similarity", format="%.2f"),
        **{field: config[4] for field, config in FEATURES.items()},
    })
    st.caption("Similarity combines weighted condition differences, data completeness, and a material match bonus.")


def show_gap(catalog, query, gap):
    summary, closest = st.columns(2)
    summary.metric("Evidence status", gap["status"].capitalize())
    nearest = gap["nearest"]
    if nearest is not None:
        closest.metric("Top comparable match", nearest["id"], f"distance {nearest['distance']:.2f}",
                       delta_color="off")
    for reason in gap["reasons"]:
        st.write(reason)
    if gap["status"] == "gap":
        st.info("Look for published experiments that cover the selected combination of conditions.")
    if catalog.dropna(subset=list(FEATURES)).empty:
        st.info("The map requires at least one record with all four numeric conditions.")
        return
    left, right = st.columns(2)
    x = left.selectbox("X axis", list(FEATURES), index=1, format_func=lambda key: FEATURES[key][4])
    y = right.selectbox("Y axis", list(FEATURES), index=2, format_func=lambda key: FEATURES[key][4])
    if x == y:
        st.info("Choose two different map axes.")
        return
    figure = coverage_plot(catalog, query, x, y)
    try:
        st.pyplot(figure)
    finally:
        plt.close(figure)
    st.caption(f"Distance threshold {GAP_THRESHOLD:g}. Other conditions stay at their scenario values.")


def show_video(path, identity):
    frame_count, first_frame = vision.probe_video(path, 0)
    if first_frame is None:
        st.error("The selected video could not be decoded.")
        return
    left, middle, right = st.columns(3)
    mode = left.radio("Threshold", ["otsu", "fixed"], horizontal=True)
    cutoff = middle.slider("Fixed threshold", 50, 250, 200, disabled=mode == "otsu")
    step = right.slider("Analyze every Nth frame", 1, 30, 5)
    scale = None
    if st.checkbox("Use a calibrated image scale"):
        scale = st.number_input("mm per pixel", min_value=0.001, value=1.0, format="%.3f")
    index = st.slider("Preview frame", 0, frame_count - 1, 0) if frame_count > 1 else 0
    _, frame = vision.probe_video(path, index) if index else (frame_count, first_frame)
    if frame is not None:
        _, contour = vision.metrics(vision.flame_mask(frame, mode, cutoff), scale)
        original, detected = st.columns(2)
        original.image(frame, channels="BGR", caption="Original frame")
        detected.image(vision.overlay(frame, contour), channels="BGR", caption="Detected contour")
    else:
        st.info("The selected frame could not be decoded.")

    settings = (identity, step, scale, mode, cutoff)
    if st.button("Analyze video"):
        with st.spinner("Measuring sampled frames…"):
            result = vision.process_video(path, step, scale, mode, cutoff)
        st.session_state["video"] = (settings, result)
    previous = st.session_state.get("video")
    if previous and previous[0] == settings:
        result = previous[1]
        if result.empty:
            st.info("No flame candidates were detected in the sampled frames.")
        else:
            axis = "time_s" if result["time_s"].notna().all() else "frame"
            area = "area_mm2" if scale is not None else "area_px2"
            perimeter = "perimeter_mm" if scale is not None else "perimeter_px"
            st.line_chart(result, x=axis, y=area)
            st.line_chart(result, x=axis, y=perimeter)
            st.line_chart(result, x=axis, y=["circularity", "symmetry"])
            st.dataframe(result.describe().T)
            st.download_button("Download metrics CSV", result.to_csv(index=False),
                               "flame_metrics.csv", mime="text/csv")
    st.caption("Thresholding can pick up reflections or hardware. Check the overlay. Analysis samples up to 2,000 frames.")


def show_vision():
    uploaded = st.file_uploader("Upload an experiment video", type=vision.VIDEO_TYPES)
    local = sorted(path for path in VIDEO_DIR.glob("*")
                   if path.is_file() and path.suffix.lower().lstrip(".") in vision.VIDEO_TYPES)
    selected = st.selectbox("Local experiment video", [None, *local],
                            format_func=lambda path: path.name if path else "Choose a video")
    try:
        if uploaded is not None:
            contents = uploaded.getbuffer()
            identity = hashlib.sha256(contents).hexdigest()
            with tempfile.TemporaryDirectory(prefix="flare-video-") as folder:
                path = Path(folder) / f"experiment{Path(uploaded.name).suffix.lower()}"
                path.write_bytes(contents)
                show_video(path, identity)
        elif selected:
            show_video(selected, (selected, selected.stat().st_mtime_ns))
        else:
            st.info("Upload a video or add experiment footage to data/videos.")
    except (OSError, ValueError) as error:
        st.error(str(error))


@st.cache_resource
def pdf_index(files):
    return literature.build_index()


def show_literature():
    with st.form("literature_search"):
        question = st.text_input("Question about the NASA reports", max_chars=500)
        model = os.getenv("FLARE_MODEL")
        generate = False
        if model and os.getenv("ANTHROPIC_API_KEY"):
            generate = st.checkbox("Generate a cited answer with Anthropic")
        submitted = st.form_submit_button("Search reports")
    if submitted:
        st.session_state.pop("literature", None)
    if submitted and question.strip():
        try:
            with st.spinner("Searching NASA campaign reports…"):
                files = tuple((path, path.stat().st_mtime_ns)
                              for path in sorted(literature.PDF_DIR.rglob("*.pdf")))
                index = pdf_index(files)
                hits = literature.retrieve(index, question)
        except (ValueError, OSError) as error:
            st.error(str(error))
            return
        text = None
        if generate and hits:
            try:
                text = literature.answer(hits, question, model)
            except Exception:
                LOGGER.warning("Anthropic answer generation failed", exc_info=True)
                text = "Answer generation is unavailable. The retrieved excerpts are below."
        st.session_state["literature"] = {"question": question, "hits": hits, "text": text,
                                          "skipped": index[3]}

    result = st.session_state.get("literature")
    if result is None:
        return
    if result["skipped"]:
        st.warning("PDF sources skipped during indexing · " + ", ".join(result["skipped"]))
    if result["text"]:
        st.write(result["text"])
    if not result["hits"]:
        st.info("No relevant excerpts were found in the indexed reports.")
    for number, hit in enumerate(result["hits"], 1):
        with st.expander(f"[{number}] {hit['source']} · PDF page {hit['page']}"):
            st.text(hit["text"])
            if hit["url"]:
                st.link_button("NASA report record", hit["url"])


def show_droplets():
    datasets = sorted(droplets.DROPLET_DIR.glob("*.csv"))
    if not datasets:
        st.info("No preprocessed PSI-117 datasets are available.")
        return
    preferred = next((index for index, path in enumerate(datasets)
                      if "Burning_history" in path.name), 0)
    selected = st.selectbox("PSI-117 dataset", datasets, index=preferred,
                            format_func=lambda path: path.stem.split("Analyzed Data_", 1)[-1])
    data = pd.read_csv(selected)
    st.dataframe(data.head(50), hide_index=True)
    histories = droplets.droplet_histories(data)
    if not histories:
        st.info("This dataset has no time series with dimensional droplet measurements.")
        return
    name = st.selectbox("Droplet time series", list(histories))
    points, time_unit = histories[name]
    st.line_chart(points, x="time", y="diameter_sq_mm2",
                  x_label=f"Time ({time_unit})", y_label="Droplet diameter squared (mm²)")
    fit = droplets.fit_k(points)
    if fit is None:
        st.info("At least five valid observations and two distinct times are needed for a fit.")
        return
    left, right = st.columns(2)
    left.metric(f"Burn rate K (mm² / {time_unit})", f"{fit['K']:.4g}")
    right.metric("R²", f"{fit['r2']:.3f}" if fit["r2"] is not None else "Unavailable")
    if time_unit != "s":
        st.caption("The source table leaves the time unit unspecified.")


def run():
    st.set_page_config(page_title="FLARE Research Tools", layout="wide")
    st.title("FLARE Research Tools")
    with st.sidebar:
        default = os.getenv("FLARE_MODE", "demo")
        mode = st.radio("Catalog", ["demo", "research"], index=int(default == "research"),
                        format_func=str.capitalize)
    if mode == "demo":
        st.info("Catalog matches, gap maps and reports use fictional demo experiments.")
    try:
        catalog = load_catalog(mode)
    except CatalogUnavailable as error:
        st.error(str(error))
        st.stop()
    query = scenario_form(catalog)
    ranked = rank(catalog, query)
    gap = gap_report(ranked)
    matches, map_tab, flame, ask, drop, report = st.tabs(
        ["Matches", "Gap map", "Flame analysis", "Ask FLARE", "Droplet data", "Report"])
    with matches:
        show_matches(ranked)
    with map_tab:
        show_gap(catalog, query, gap)
    with flame:
        show_vision()
    with ask:
        show_literature()
    with drop:
        show_droplets()
    with report:
        markdown = research_report(mode, query, ranked, gap, st.session_state.get("literature"))
        st.markdown(markdown)
        st.download_button("Download Markdown report", markdown, "flare_report.md",
                           mime="text/markdown")
