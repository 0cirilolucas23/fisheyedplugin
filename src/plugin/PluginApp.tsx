import { useRef, useEffect, useState, useCallback } from "react";

type LensType = "fisheye" | "barrel" | "pincushion" | "sphere";

const SIZE = 512;

const PHOTOS = [
  { id: "1506905925346-21bda4d32df4", label: "Mountain" },
  { id: "1477959858617-67f85cf4f1df", label: "City Night" },
  { id: "1519125323398-675f0ddb6308", label: "Forest" },
  { id: "1484557985045-eaf25e08e4c5", label: "Ocean" },
  { id: "1531297484001-80022131f5a1", label: "Technology" },
];

const LENS_OPTIONS: { key: LensType; label: string }[] = [
  { key: "fisheye", label: "Fisheye" },
  { key: "barrel", label: "Barrel" },
  { key: "pincushion", label: "Pincushion" },
  { key: "sphere", label: "Sphere" },
];

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = (a_pos + 1.0) * 0.5;
}`;

const FRAG = `
precision highp float;
uniform sampler2D u_tex;
uniform float u_str;
uniform float u_zoom;
uniform float u_fx;
uniform float u_fy;
uniform int u_type;
varying vec2 v_uv;
#define PI 3.14159265359
void main() {
  vec2 focal = vec2(u_fx, 1.0 - u_fy);
  vec2 d = (v_uv - focal) * 2.0;
  float r = length(d);
  vec2 sd = d;
  if (r > 0.001) {
    if (u_type == 0) {
      float rn = (2.0 / PI) * atan(r * u_str * PI * 0.5);
      sd = normalize(d) * rn;
    } else if (u_type == 1) {
      sd = d * (1.0 + u_str * r * r);
    } else if (u_type == 2) {
      sd = d * max(0.05, 1.0 - u_str * r * r);
    } else {
      float rn = sin(r * PI * 0.5 * u_str) + r * (1.0 - u_str);
      sd = normalize(d) * rn;
    }
  }
  sd /= u_zoom;
  vec2 src = sd * 0.5 + focal;
  if (src.x < 0.0 || src.x > 1.0 || src.y < 0.0 || src.y > 1.0) {
    gl_FragColor = vec4(0.028, 0.028, 0.04, 1.0);
  } else {
    gl_FragColor = texture2D(u_tex, src);
  }
}`;

function initGL(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: true });
  if (!gl) return null;
  function compile(type: number, src: string) {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src); gl!.compileShader(s); return s;
  }
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.viewport(0, 0, SIZE, SIZE);
  return { gl, prog, tex };
}

export default function PluginApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glStateRef = useRef<ReturnType<typeof initGL>>(null);
  const rafRef = useRef<number>();
  const dirtyRef = useRef(false);

  const [lensType, setLensType] = useState<LensType>("fisheye");
  const [strength, setStrength] = useState(0.75);
  const [zoom, setZoom] = useState(1.0);
  const [focal, setFocal] = useState({ x: 0.5, y: 0.5 });
  const [photoIdx, setPhotoIdx] = useState(0);
  const [source, setSource] = useState<"figma" | "photo">("figma");
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [figmaSelection, setFigmaSelection] = useState<{ name: string; width: number; height: number } | null>(null);
  const [noSelection, setNoSelection] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const lensIdx = ["fisheye", "barrel", "pincushion", "sphere"].indexOf(lensType);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    glStateRef.current = initGL(canvas);
  }, []);

  const uploadSource = useCallback((src: HTMLImageElement | HTMLCanvasElement) => {
    const state = glStateRef.current;
    if (!state) return;
    const { gl, tex } = state;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    dirtyRef.current = true;
  }, []);

  // Listen for Figma plugin messages
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;

      if (msg.type === "selection") {
        setNoSelection(false);
        setFigmaSelection({ name: msg.name, width: msg.width, height: msg.height });
        setSource("figma");
        setLoading(true);
        // Build image from bytes
        const blob = new Blob([new Uint8Array(msg.bytes as number[])], { type: "image/png" });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          uploadSource(img);
          URL.revokeObjectURL(url);
          setLoading(false);
        };
        img.src = url;
      }

      if (msg.type === "no-selection") {
        setNoSelection(true);
        setFigmaSelection(null);
        if (source === "figma") setSource("photo");
      }

      if (msg.type === "applied") {
        setApplying(false);
        setToast(`Applied: "${msg.name as string}"`);
        setTimeout(() => setToast(null), 3000);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [uploadSource, source]);

  // Load Unsplash photo
  useEffect(() => {
    if (source !== "photo") return;
    setLoading(true);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = `https://images.unsplash.com/photo-${PHOTOS[photoIdx].id}?w=${SIZE}&h=${SIZE}&fit=crop&auto=format`;
    img.onload = () => { uploadSource(img); setLoading(false); };
    img.onerror = () => setLoading(false);
  }, [photoIdx, source, uploadSource]);

  const renderGL = useCallback(() => {
    const state = glStateRef.current;
    if (!state) return;
    const { gl, prog } = state;
    const loc = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1f(loc("u_str"), strength);
    gl.uniform1f(loc("u_zoom"), zoom);
    gl.uniform1f(loc("u_fx"), focal.x);
    gl.uniform1f(loc("u_fy"), focal.y);
    gl.uniform1i(loc("u_type"), lensIdx);
    gl.uniform1i(loc("u_tex"), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }, [strength, zoom, focal, lensIdx]);

  useEffect(() => {
    const loop = () => {
      if (dirtyRef.current) { renderGL(); dirtyRef.current = false; }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [renderGL]);

  useEffect(() => { dirtyRef.current = true; }, [renderGL]);

  const updateFocal = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setFocal({
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    });
    dirtyRef.current = true;
  }, []);

  const applyToFigma = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderGL();
    setApplying(true);
    canvas.toBlob((blob) => {
      if (!blob) { setApplying(false); return; }
      blob.arrayBuffer().then((buf) => {
        const bytes = Array.from(new Uint8Array(buf));
        parent.postMessage(
          {
            pluginMessage: {
              type: "apply",
              bytes,
              width: SIZE,
              height: SIZE,
              lensType,
            },
          },
          "*"
        );
      });
    }, "image/png");
  }, [renderGL, lensType]);

  const exportPNG = () => {
    renderGL();
    const a = document.createElement("a");
    a.href = canvasRef.current!.toDataURL("image/png");
    a.download = `fisheye-${lensType}.png`;
    a.click();
  };

  return (
    <div
      className="h-screen bg-background text-foreground flex flex-col overflow-hidden"
      style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}
    >
      {/* HEADER */}
      <header className="h-11 border-b border-border flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="7" stroke="#00d4ff" strokeWidth="1.2" />
            <circle cx="8" cy="8" r="3.5" stroke="#00d4ff" strokeWidth="0.8" strokeDasharray="2 2" />
            <circle cx="8" cy="8" r="1.2" fill="#00d4ff" />
          </svg>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: "0.16em" }} className="text-foreground uppercase">
            Fisheye Studio
          </span>
          {figmaSelection && (
            <span style={{ fontSize: 10, color: "#52526a" }}>
              / {figmaSelection.name} ({figmaSelection.width}×{figmaSelection.height})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportPNG}
            className="border border-border px-3 py-1 text-muted-foreground hover:text-foreground transition-colors"
            style={{ fontSize: 10 }}
          >
            Export PNG
          </button>
          <button
            onClick={applyToFigma}
            disabled={applying}
            className="px-3 py-1 font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ background: "#00d4ff", color: "#07070a", fontSize: 10 }}
          >
            {applying ? "Applying…" : "Apply to Figma"}
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* SIDEBAR */}
        <aside className="w-52 border-r border-border flex flex-col overflow-y-auto shrink-0">
          {/* Source toggle */}
          <div className="p-3 border-b border-border">
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }} className="text-muted-foreground mb-2">
              SOURCE
            </p>
            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => { if (!noSelection) setSource("figma"); }}
                disabled={noSelection}
                className="py-1.5 border text-xs transition-all disabled:opacity-30"
                style={{
                  border: source === "figma" && !noSelection ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                  background: source === "figma" && !noSelection ? "rgba(0,212,255,0.08)" : "transparent",
                  color: source === "figma" && !noSelection ? "#00d4ff" : "#52526a",
                  fontSize: 11,
                  borderRadius: 3,
                }}
              >
                {noSelection ? "No selection" : "Figma layer"}
              </button>
              <button
                onClick={() => setSource("photo")}
                className="py-1.5 border text-xs transition-all"
                style={{
                  border: source === "photo" ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                  background: source === "photo" ? "rgba(0,212,255,0.08)" : "transparent",
                  color: source === "photo" ? "#00d4ff" : "#52526a",
                  fontSize: 11,
                  borderRadius: 3,
                }}
              >
                Photo
              </button>
            </div>
            {noSelection && (
              <p style={{ fontSize: 9, color: "#52526a", marginTop: 6 }}>
                Select a layer in Figma to use it
              </p>
            )}
          </div>

          {/* Lens type */}
          <div className="p-3 border-b border-border">
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }} className="text-muted-foreground mb-2">
              LENS TYPE
            </p>
            <div className="grid grid-cols-2 gap-1">
              {LENS_OPTIONS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => { setLensType(key); dirtyRef.current = true; }}
                  className="py-2 border text-xs transition-all"
                  style={{
                    border: lensType === key ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                    background: lensType === key ? "rgba(0,212,255,0.08)" : "transparent",
                    color: lensType === key ? "#00d4ff" : "#e8e8f0",
                    fontSize: 11,
                    borderRadius: 3,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sliders */}
          <div className="p-3 border-b border-border flex flex-col gap-4">
            {[
              { label: "STRENGTH", value: strength, min: 0, max: 2, step: 0.01, display: strength.toFixed(2), set: (v: number) => setStrength(v) },
              { label: "ZOOM", value: zoom, min: 0.5, max: 2.5, step: 0.01, display: zoom.toFixed(2) + "×", set: (v: number) => setZoom(v) },
              { label: "FOCAL X", value: focal.x, min: 0, max: 1, step: 0.01, display: focal.x.toFixed(2), set: (v: number) => setFocal(f => ({ ...f, x: v })) },
              { label: "FOCAL Y", value: focal.y, min: 0, max: 1, step: 0.01, display: focal.y.toFixed(2), set: (v: number) => setFocal(f => ({ ...f, y: v })) },
            ].map(({ label, value, min, max, step, display, set }) => (
              <div key={label}>
                <div className="flex justify-between mb-1.5">
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 8, letterSpacing: "0.12em" }} className="text-muted-foreground">
                    {label}
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: "#00d4ff" }}>
                    {display}
                  </span>
                </div>
                <input
                  type="range" min={min} max={max} step={step} value={value}
                  onChange={e => { set(parseFloat(e.target.value)); dirtyRef.current = true; }}
                  className="w-full cursor-pointer"
                  style={{ accentColor: "#00d4ff", height: 2 }}
                />
              </div>
            ))}
          </div>

          {/* Reset */}
          <div className="p-3 border-b border-border">
            <button
              onClick={() => { setStrength(0.75); setZoom(1.0); setFocal({ x: 0.5, y: 0.5 }); dirtyRef.current = true; }}
              className="w-full py-1.5 border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-all"
              style={{ fontSize: 10 }}
            >
              Reset
            </button>
          </div>

          {/* Photo selector */}
          {source === "photo" && (
            <div className="p-3">
              <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }} className="text-muted-foreground mb-2">
                PHOTOS
              </p>
              <div className="flex flex-col gap-1">
                {PHOTOS.map((p, i) => (
                  <button
                    key={p.id}
                    onClick={() => setPhotoIdx(i)}
                    className="text-left px-2.5 py-1.5 border transition-all"
                    style={{
                      fontSize: 11,
                      border: photoIdx === i ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                      background: photoIdx === i ? "rgba(0,212,255,0.08)" : "transparent",
                      color: photoIdx === i ? "#00d4ff" : "#e8e8f0",
                      borderRadius: 3,
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* CANVAS */}
        <main
          className="flex-1 flex items-center justify-center overflow-hidden relative"
          style={{ background: "#050508" }}
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          />

          {loading && (
            <div className="absolute inset-0 flex items-center justify-center z-10" style={{ background: "rgba(5,5,8,0.7)" }}>
              <span
                className="animate-pulse text-muted-foreground"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.2em" }}
              >
                LOADING...
              </span>
            </div>
          )}

          <div className="relative">
            <div
              className="absolute -inset-px pointer-events-none"
              style={{ boxShadow: "0 0 40px 0 rgba(0,212,255,0.07)", border: "1px solid rgba(0,212,255,0.12)" }}
            />
            <canvas
              ref={canvasRef}
              width={SIZE}
              height={SIZE}
              className="block cursor-crosshair"
              style={{ width: SIZE, height: SIZE }}
              onPointerDown={e => { setDragging(true); (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId); updateFocal(e); }}
              onPointerMove={e => { if (dragging) updateFocal(e); }}
              onPointerUp={() => setDragging(false)}
              onPointerLeave={() => setDragging(false)}
            />
            {/* Focal crosshair */}
            <div
              className="absolute pointer-events-none"
              style={{ left: focal.x * SIZE - 10, top: focal.y * SIZE - 10 }}
            >
              <svg width="20" height="20" viewBox="0 0 20 20">
                <circle cx="10" cy="10" r="8" fill="none" stroke="rgba(0,212,255,0.65)" strokeWidth="1" />
                <line x1="10" y1="2" x2="10" y2="18" stroke="rgba(0,212,255,0.65)" strokeWidth="1" />
                <line x1="2" y1="10" x2="22" y2="10" stroke="rgba(0,212,255,0.65)" strokeWidth="1" />
                <circle cx="10" cy="10" r="1.5" fill="rgba(0,212,255,0.9)" />
              </svg>
            </div>
          </div>

          {/* Status bar */}
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3"
            style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 8, letterSpacing: "0.12em", color: "#52526a" }}
          >
            <span>DRAG TO MOVE FOCAL POINT</span>
            <span style={{ color: "rgba(255,255,255,0.1)" }}>·</span>
            <span style={{ color: "#00d4ff" }}>{lensType.toUpperCase()}</span>
            <span style={{ color: "rgba(255,255,255,0.1)" }}>·</span>
            <span>STR {strength.toFixed(2)}</span>
          </div>
        </main>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className="absolute bottom-6 right-6 px-4 py-2.5"
          style={{
            background: "rgba(0,212,255,0.12)",
            border: "1px solid rgba(0,212,255,0.3)",
            fontSize: 11,
            color: "#00d4ff",
            borderRadius: 4,
          }}
        >
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
