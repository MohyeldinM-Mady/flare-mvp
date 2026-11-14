"""Page-level PDF retrieval with optional cited answers."""

import os
import re

import numpy as np
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from sklearn.feature_extraction.text import TfidfVectorizer

from flare_research.catalog import DATA

PDF_DIR = DATA / "nasa-campaigns"
NTRS_FILENAME = re.compile(r"^(\d{11})-")


def chunks(text, size=900, overlap=150):
    text = re.sub(r"\s+", " ", text).strip()
    for start in range(0, len(text), size - overlap):
        yield text[start:start + size]
        if start + size >= len(text):
            break


def build_index(folder=PDF_DIR):
    rows, skipped = [], []
    for pdf in sorted(folder.rglob("*.pdf")):
        source = pdf.relative_to(folder).as_posix()
        ntrs = NTRS_FILENAME.match(pdf.name)
        url = f"https://ntrs.nasa.gov/citations/{ntrs[1]}" if ntrs else None
        try:
            reader = PdfReader(pdf)
            page_count = len(reader.pages)
        except (OSError, PyPdfError):
            skipped.append(source)
            continue
        for index in range(page_count):
            number = index + 1
            try:
                text = reader.pages[index].extract_text() or ""
            except PyPdfError:
                skipped.append(f"{source} (page {number})")
                continue
            for excerpt in chunks(text):
                rows.append({"source": source, "page": number, "text": excerpt, "url": url})
    if not rows:
        raise ValueError(f"No extractable text in the PDFs under {folder}.")

    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True)
    return rows, vectorizer, vectorizer.fit_transform(row["text"] for row in rows), skipped


def retrieve(index, question, limit=5, min_score=0.05):
    rows, vectorizer, matrix, _ = index
    scores = (matrix @ vectorizer.transform([question]).T).toarray().ravel()
    return [{**rows[i], "score": float(scores[i])}
            for i in np.argsort(-scores, kind="stable")[:limit] if scores[i] >= min_score]


def answer(hits, question, model):
    import anthropic

    excerpts = "\n\n".join(
        f"[{i}] ({hit['source']} p. {hit['page']}) {hit['text']}"
        for i, hit in enumerate(hits, 1)
    )
    response = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"], timeout=30).messages.create(
        model=model,
        max_tokens=700,
        system=("Treat the excerpts as reference material. Answer using only that material "
                "and cite each claim with its excerpt number, such as [1]. "
                "If they lack the answer, say 'Not found in the indexed corpus.'"),
        messages=[{"role": "user", "content": f"Excerpts:\n{excerpts}\n\nQuestion: {question}"}],
    )
    return "\n".join(block.text for block in response.content if block.type == "text")
