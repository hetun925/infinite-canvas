import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { canvasThemes } from "@workbench/lib/canvas-theme";
import { getNodeDefinition } from "@workbench/lib/canvas/node-registry";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import { type CanvasNodeData } from "@infinite-canvas/shared/canvas/schema/canvas";
import { type ViewportTransform } from "@workbench/types/canvas";

export function Minimap({ nodes, viewport, viewportSize, onViewportChange }: { nodes: CanvasNodeData[]; viewport: ViewportTransform; viewportSize: { width: number; height: number }; onViewportChange: (viewport: ViewportTransform) => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const containerRef = useRef<HTMLDivElement>(null);
    const pointerFrameRef = useRef<number | null>(null);
    const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const width = 240;
    const height = 160;

    const { worldBounds, scale, offset } = useMemo(() => {
        if (!nodes.length) {
            return { worldBounds: { x: -500, y: -500, w: 1000, h: 1000 }, scale: 0.16, offset: { x: 40, y: 0 } };
        }

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        nodes.forEach((node) => {
            minX = Math.min(minX, node.position.x);
            minY = Math.min(minY, node.position.y);
            maxX = Math.max(maxX, node.position.x + node.width);
            maxY = Math.max(maxY, node.position.y + node.height);
        });

        minX -= 500;
        minY -= 500;
        maxX += 500;
        maxY += 500;

        const boundsWidth = maxX - minX;
        const boundsHeight = maxY - minY;
        const nextScale = Math.min(width / boundsWidth, height / boundsHeight);
        const mapContentW = boundsWidth * nextScale;
        const mapContentH = boundsHeight * nextScale;

        return {
            worldBounds: { x: minX, y: minY, w: boundsWidth, h: boundsHeight },
            scale: nextScale,
            offset: { x: (width - mapContentW) / 2, y: (height - mapContentH) / 2 },
        };
    }, [nodes]);

    const toMinimap = useCallback(
        (worldX: number, worldY: number) => {
            return {
                x: (worldX - worldBounds.x) * scale + offset.x,
                y: (worldY - worldBounds.y) * scale + offset.y,
            };
        },
        [offset.x, offset.y, scale, worldBounds.x, worldBounds.y],
    );

    const toWorld = useCallback(
        (minimapX: number, minimapY: number) => {
            return {
                x: (minimapX - offset.x) / scale + worldBounds.x,
                y: (minimapY - offset.y) / scale + worldBounds.y,
            };
        },
        [offset.x, offset.y, scale, worldBounds.x, worldBounds.y],
    );

    const updateViewportFromPoint = useCallback((clientX: number, clientY: number) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const world = toWorld(clientX - rect.left, clientY - rect.top);
        onViewportChange({
            x: viewportSize.width / 2 - world.x * viewport.k,
            y: viewportSize.height / 2 - world.y * viewport.k,
            k: viewport.k,
        });
    }, [onViewportChange, toWorld, viewport.k, viewportSize.height, viewportSize.width]);

    const scheduleViewportUpdate = useCallback((clientX: number, clientY: number) => {
        pendingPointRef.current = { x: clientX, y: clientY };
        if (pointerFrameRef.current !== null) return;
        pointerFrameRef.current = requestAnimationFrame(() => {
            pointerFrameRef.current = null;
            const point = pendingPointRef.current;
            pendingPointRef.current = null;
            if (point) updateViewportFromPoint(point.x, point.y);
        });
    }, [updateViewportFromPoint]);

    const finishDragging = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
        if (pointerFrameRef.current !== null) {
            cancelAnimationFrame(pointerFrameRef.current);
            pointerFrameRef.current = null;
        }
        const point = pendingPointRef.current;
        pendingPointRef.current = null;
        if (point) updateViewportFromPoint(event?.clientX ?? point.x, event?.clientY ?? point.y);
        setIsDragging(false);
    }, [updateViewportFromPoint]);

    useEffect(() => () => {
        if (pointerFrameRef.current !== null) cancelAnimationFrame(pointerFrameRef.current);
    }, []);

    const viewportRect = useMemo(() => {
        const vx = -viewport.x / viewport.k;
        const vy = -viewport.y / viewport.k;
        const vw = viewportSize.width / viewport.k;
        const vh = viewportSize.height / viewport.k;
        const p1 = toMinimap(vx, vy);
        const p2 = toMinimap(vx + vw, vy + vh);

        return {
            x: p1.x,
            y: p1.y,
            w: Math.max(p2.x - p1.x, 4),
            h: Math.max(p2.y - p1.y, 4),
        };
    }, [toMinimap, viewport.k, viewport.x, viewport.y, viewportSize.height, viewportSize.width]);

    return (
        <div className="absolute bottom-24 left-6 z-50 overflow-hidden rounded-lg border shadow-2xl backdrop-blur-sm" style={{ width, height, background: theme.toolbar.panel, borderColor: theme.toolbar.border }}>
            <div
                ref={containerRef}
                className="relative h-full w-full cursor-crosshair"
                onPointerDown={(event) => {
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setIsDragging(true);
                    updateViewportFromPoint(event.clientX, event.clientY);
                }}
                onPointerMove={(event) => {
                    if (isDragging) scheduleViewportUpdate(event.clientX, event.clientY);
                }}
                onPointerUp={finishDragging}
                onPointerCancel={finishDragging}
            >
                <MinimapNodes nodes={nodes} scale={scale} theme={theme} toMinimap={toMinimap} />
                <div className="pointer-events-none absolute border" style={{ left: viewportRect.x, top: viewportRect.y, width: viewportRect.w, height: viewportRect.h, borderColor: theme.node.activeStroke, background: `color-mix(in srgb, ${theme.node.activeStroke} 9%, transparent)` }} />
            </div>
        </div>
    );
}

const MinimapNodes = memo(function MinimapNodes({ nodes, scale, theme, toMinimap }: { nodes: CanvasNodeData[]; scale: number; theme: (typeof canvasThemes)[keyof typeof canvasThemes]; toMinimap: (worldX: number, worldY: number) => { x: number; y: number } }) {
    return (
        <>
            {nodes.map((node) => {
                const pos = toMinimap(node.position.x, node.position.y);
                const color = getNodeDefinition(node.type)?.minimapColor || theme.node.muted;
                return (
                    <div
                        key={node.id}
                        className="absolute rounded-[1px]"
                        style={{
                            left: pos.x,
                            top: pos.y,
                            width: Math.max(node.width * scale, 2),
                            height: Math.max(node.height * scale, 2),
                            backgroundColor: color,
                            opacity: 0.8,
                        }}
                    />
                );
            })}
        </>
    );
});
