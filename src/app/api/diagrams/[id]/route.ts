import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import diagramManifest from "../../../../../spec/diagrams/manifest.json";

type DiagramMetadata = {
  id: string;
  file: string;
};

const diagrams = diagramManifest as DiagramMetadata[];

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const diagram = diagrams.find((item) => item.id === id);
  if (!diagram || !/^D\d{2}[a-z]?(?:-[a-z]+)?$/.test(diagram.id)) {
    return NextResponse.json({ error: "Diagramme introuvable." }, { status: 404 });
  }

  const sourcePath = path.join(process.cwd(), "spec", "diagrams", diagram.file);
  const source = await readFile(sourcePath, "utf8");
  return new NextResponse(source, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
