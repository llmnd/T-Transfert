"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import {
  Copy,
  Download,
  Expand,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import styles from "@/styles/diagram-viewer.module.css";
import { apiUrl } from "@/lib/api";
import type { DiagramMetadata } from "@/lib/types";

interface DiagramViewerProps {
  diagram: DiagramMetadata;
}

export function DiagramViewer({ diagram }: DiagramViewerProps) {
  const generatedId = useId().replace(/:/g, "");
  const viewportRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState("");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const dragOrigin = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  useEffect(() => {
    let active = true;
    async function renderDiagram() {
      try {
        const response = await fetch(apiUrl(`/api/diagrams/${encodeURIComponent(diagram.id)}`));
        if (!response.ok) throw new Error(`Impossible de charger ${diagram.id} (${response.status}).`);
        const code = await response.text();
        const renderId = `diagram-${generatedId}-${diagram.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
        const mermaid = await import("mermaid");
        mermaid.default.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: {
            background: "#fbfaf7",
            primaryColor: "#e9eee8",
            primaryTextColor: "#1d2b24",
            primaryBorderColor: "#b9c9bd",
            lineColor: "#668072",
            secondaryColor: "#f1eee5",
            tertiaryColor: "#fbfaf7",
            fontFamily: "Arial, sans-serif",
          },
        });
        const result = await mermaid.default.render(renderId, code);
        const parsed = new DOMParser().parseFromString(result.svg, "image/svg+xml");
        if (parsed.documentElement.localName !== "svg") {
          throw new Error("Le rendu du diagramme n’a pas produit un SVG valide.");
        }
        parsed.documentElement.setAttribute("id", renderId);
        if (!active) return;
        setSource(code);
        setSvg(new XMLSerializer().serializeToString(parsed.documentElement));
      } catch (renderError) {
        if (active) {
          setError(
            renderError instanceof Error
              ? renderError.message
              : "Le diagramme n’a pas pu être affiché.",
          );
        }
      }
    }

    void renderDiagram();
    return () => {
      active = false;
    };
  }, [diagram.id, generatedId]);

  useEffect(() => {
    if (!svg || !viewportRef.current) return;
    const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
    const svgElement = parsed.documentElement;
    if (svgElement.localName !== "svg") return;
    svgElement.setAttribute("role", "img");
    svgElement.setAttribute("aria-label", diagram.title);
    viewportRef.current.replaceChildren(document.importNode(svgElement, true));
  }, [diagram.title, svg]);

  async function copySource() {
    try {
      await navigator.clipboard.writeText(source);
    } catch {
      setError("La copie a échoué. Vérifie les permissions du presse-papiers.");
    }
  }

  function downloadSvg() {
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    downloadBlob(blob, `${diagram.id}.svg`);
  }

  async function downloadPng() {
    const svgNode = viewportRef.current?.querySelector("svg");
    if (!svgNode) return;
    const svgBlob = new Blob([new XMLSerializer().serializeToString(svgNode)], {
      type: "image/svg+xml;charset=utf-8",
    });
    const objectUrl = URL.createObjectURL(svgBlob);
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const bounds = svgNode.getBoundingClientRect();
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(bounds.width * 2));
      canvas.height = Math.max(1, Math.ceil(bounds.height * 2));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Le navigateur ne permet pas l’export PNG.");
      context.fillStyle = "#fbfaf7";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.scale(2, 2);
      context.drawImage(image, 0, 0, bounds.width, bounds.height);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("La création du PNG a échoué."));
        }, "image/png");
      });
      downloadBlob(png, `${diagram.id}.png`);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export PNG impossible.");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function downloadBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOrigin.current = {
      x: event.clientX,
      y: event.clientY,
      left: position.x,
      top: position.y,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (!dragOrigin.current) return;
    setPosition({
      x: dragOrigin.current.left + event.clientX - dragOrigin.current.x,
      y: dragOrigin.current.top + event.clientY - dragOrigin.current.y,
    });
  }

  function stopDrag() {
    dragOrigin.current = null;
  }

  async function toggleFullscreen() {
    const element = viewportRef.current?.parentElement;
    if (!element) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await element.requestFullscreen();
  }

  return (
    <section className={styles.card} aria-label={`Diagramme ${diagram.id}`}>
      <div className={styles.header}>
        <div>
          <div className={styles.eyebrow}>{diagram.id} · {diagram.audience}</div>
          <h3>{diagram.title}</h3>
          <p>{diagram.description}</p>
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={() => setZoom((value) => Math.min(2.5, value + 0.15))} aria-label="Zoom avant"><Plus size={16} /></button>
          <button type="button" onClick={() => setZoom((value) => Math.max(0.55, value - 0.15))} aria-label="Zoom arrière"><Minus size={16} /></button>
          <button type="button" onClick={() => { setZoom(1); setPosition({ x: 0, y: 0 }); }} aria-label="Réinitialiser le zoom"><RotateCcw size={16} /></button>
          <button type="button" onClick={() => void toggleFullscreen()} aria-label="Plein écran"><Expand size={16} /></button>
          <button type="button" onClick={() => void copySource()} disabled={!source} aria-label="Copier la source"><Copy size={16} /></button>
          <button type="button" onClick={downloadSvg} disabled={!svg} aria-label="Télécharger SVG"><Download size={16} /><span>SVG</span></button>
          <button type="button" onClick={() => void downloadPng()} disabled={!svg} aria-label="Télécharger PNG"><Download size={16} /><span>PNG</span></button>
        </div>
      </div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {!svg && !error ? <div className={styles.loading}>Préparation du diagramme…</div> : null}
      <div
        className={styles.viewport}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onWheel={(event) => {
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            setZoom((value) => Math.max(0.55, Math.min(2.5, value - event.deltaY * 0.001)));
          }
        }}
        aria-label="Zone de diagramme déplaçable. Utilisez la molette avec Ctrl pour zoomer."
      >
        <div
          ref={viewportRef}
          className={styles.canvas}
          style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${zoom})` }}
        />
      </div>
      <div className={styles.footer}>
        <span>Exigences liées : {diagram.requirementIds.join(", ") || "Aucune"}</span>
        <span>Mis à jour le {diagram.updatedAt}</span>
      </div>
      {source ? (
        <details className={styles.source}>
          <summary>Voir le code Mermaid</summary>
          <pre>{source}</pre>
        </details>
      ) : null}
    </section>
  );
}
