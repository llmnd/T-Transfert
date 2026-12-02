import json
import re
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import JSONResponse, PlainTextResponse, Response

router = APIRouter(prefix="/api")
PROJECT_ROOT = Path(__file__).resolve().parents[3]
SPEC_DIRECTORY = PROJECT_ROOT / "spec"
DIAGRAM_ID_PATTERN = re.compile(r"D\d{2}[a-z]?(?:-[a-z]+)?")

with (SPEC_DIRECTORY / "diagrams" / "manifest.json").open(encoding="utf-8") as manifest_file:
    diagrams = json.load(manifest_file)


@router.get("/spec/{name}")
async def get_specification(name: str) -> Response:
    if name != "api":
        return JSONResponse({"error": "Spécification introuvable."}, status_code=404)

    source = (SPEC_DIRECTORY / "api" / "openapi.yaml").read_text(encoding="utf-8")
    return PlainTextResponse(source)


@router.get("/diagrams/{diagram_id}")
async def get_diagram(diagram_id: str) -> Response:
    diagram = next((item for item in diagrams if item["id"] == diagram_id), None)
    if diagram is None or DIAGRAM_ID_PATTERN.fullmatch(diagram_id) is None:
        return JSONResponse({"error": "Diagramme introuvable."}, status_code=404)

    source = (SPEC_DIRECTORY / "diagrams" / diagram["file"]).read_text(encoding="utf-8")
    return PlainTextResponse(
        source,
        headers={"Cache-Control": "public, max-age=0, must-revalidate"},
    )
