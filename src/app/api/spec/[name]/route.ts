import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  if (name !== "api") {
    return NextResponse.json({ error: "Spécification introuvable." }, { status: 404 });
  }

  const content = await readFile(path.join(process.cwd(), "spec", "api", "openapi.yaml"), "utf8");
  return new NextResponse(content, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
