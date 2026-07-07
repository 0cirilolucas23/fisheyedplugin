import { useRef, useEffect, useState, useCallback } from "react";

type LensType = "barrel" | "pincushion" | "sphere" | "fisheye";

const SIZE = 560;

const PHOTOS = [
  { id: "1506905925346-21bda4d32df4", label: "Mountain" },
  { id: "1477959858617-67f85cf4f1df", label: "City Night" },
  { id: "1519125323398-675f0ddb6308", label: "Forest" },
  { id: "1484557985045-eaf25e08e4c5", label: "Ocean" },
  { id: "1531297484001-80022131f5a1", label: "Technology" },
];

const LENS_OPTIONS: { key: LensType; label: string; desc: string }[] = [
  { key: "fisheye", label: "Fisheye", desc: "Wide angle circular distortion" },
  { key: "barrel", label: "Barrel", desc: "Outward bulge from center" },
  { key: "pincushion", label: "Pincushion", desc: "Inward pinch to center" },
  { key: "sphere", label: "Sphere", desc: "Spherical projection mapping" },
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

  function compileShader(type: number, src: string) {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src);
    gl!.compileShader(s);
    return s;
  }

  const prog = gl.createProgram()!;
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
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

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  r: number | { tl: number; tr: number; bl: number; br: number }
) {
  const rad = typeof r === "number" ? { tl: r, tr: r, bl: r, br: r } : r;
  ctx.beginPath();
  ctx.moveTo(x + rad.tl, y);
  ctx.lineTo(x + w - rad.tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad.tr);
  ctx.lineTo(x + w, y + h - rad.br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad.br, y + h);
  ctx.lineTo(x + rad.bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad.bl);
  ctx.lineTo(x, y + rad.tl);
  ctx.quadraticCurveTo(x, y, x + rad.tl, y);
  ctx.closePath();
}

function drawDashboardComponent(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;

  // Background
  const bg = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  bg.addColorStop(0, "#07070c");
  bg.addColorStop(1, "#0c0710");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Grid
  ctx.strokeStyle = "rgba(255,255,255,0.025)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= SIZE; i += 56) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(SIZE, i); ctx.stroke();
  }

  // Main card
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = 1;
  roundRect(ctx, 40, 56, SIZE - 80, SIZE - 112, 18);
  ctx.fill(); ctx.stroke();

  // Header gradient bar
  const hg = ctx.createLinearGradient(40, 56, SIZE - 40, 56);
  hg.addColorStop(0, "rgba(0,212,255,0.22)");
  hg.addColorStop(1, "rgba(120,40,255,0.22)");
  ctx.fillStyle = hg;
  roundRect(ctx, 40, 56, SIZE - 80, 54, { tl: 18, tr: 18, bl: 0, br: 0 });
  ctx.fill();

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 15px Inter, -apple-system, sans-serif";
  ctx.fillText("Analytics", 72, 90);

  // Window dots
  [
    [SIZE - 76, "#ff5f56"],
    [SIZE - 52, "#ffbd2e"],
    [SIZE - 28, "#27c93f"],
  ].forEach(([x, c]) => {
    ctx.beginPath();
    ctx.fillStyle = c as string;
    ctx.arc(x as number, 83, 7, 0, Math.PI * 2);
    ctx.fill();
  });

  // Stats row
  const stats = [
    { label: "Users", value: "24,819", delta: "+12.4%", x: 56 },
    { label: "Revenue", value: "$98.2K", delta: "+8.1%", x: 196 },
    { label: "Conv.", value: "3.24%", delta: "+1.1%", x: 336 },
    { label: "Bounce", value: "41.2%", delta: "-3.2%", x: 476 },
  ];
  stats.forEach(({ label, value, delta, x }) => {
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1;
    roundRect(ctx, x - 36, 130, 108, 80, 10);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "10px 'JetBrains Mono', monospace";
    ctx.fillText(label, x - 22, 152);

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 15px Inter, sans-serif";
    ctx.fillText(value, x - 22, 173);

    ctx.fillStyle = delta.startsWith("+") ? "#00d4aa" : "#ff5566";
    ctx.font = "10px 'JetBrains Mono', monospace";
    ctx.fillText(delta, x - 22, 192);
  });

  // Chart
  const data = [28, 52, 38, 72, 45, 88, 62, 94, 71, 82, 58, 76];
  const cl = 56, cr = SIZE - 56, ct = 240, cb = 396;
  const cw = cr - cl, ch = cb - ct;

  // Dashed grid lines
  [0.25, 0.5, 0.75, 1.0].forEach((t) => {
    const yg = cb - t * ch;
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(cl, yg); ctx.lineTo(cr, yg); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.font = "9px 'JetBrains Mono', monospace";
    ctx.fillText(`${Math.round(t * 100)}`, cl - 28, yg + 4);
  });

  // Area fill
  ctx.beginPath();
  data.forEach((v, i) => {
    const px = cl + (i / (data.length - 1)) * cw;
    const py = cb - (v / 100) * ch;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  });
  ctx.lineTo(cr, cb); ctx.lineTo(cl, cb); ctx.closePath();
  const ag = ctx.createLinearGradient(0, ct, 0, cb);
  ag.addColorStop(0, "rgba(0,212,255,0.28)");
  ag.addColorStop(1, "rgba(0,212,255,0.0)");
  ctx.fillStyle = ag; ctx.fill();

  // Second area (accent)
  const data2 = [18, 35, 52, 44, 68, 55, 80, 60, 74, 65, 82, 58];
  ctx.beginPath();
  data2.forEach((v, i) => {
    const px = cl + (i / (data2.length - 1)) * cw;
    const py = cb - (v / 100) * ch;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  });
  ctx.lineTo(cr, cb); ctx.lineTo(cl, cb); ctx.closePath();
  const ag2 = ctx.createLinearGradient(0, ct, 0, cb);
  ag2.addColorStop(0, "rgba(160,80,255,0.18)");
  ag2.addColorStop(1, "rgba(160,80,255,0.0)");
  ctx.fillStyle = ag2; ctx.fill();

  // Lines
  [[data, "#00d4ff"], [data2, "#a050ff"]].forEach(([d, color]) => {
    const arr = d as number[];
    ctx.beginPath();
    arr.forEach((v, i) => {
      const px = cl + (i / (arr.length - 1)) * cw;
      const py = cb - (v / 100) * ch;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.strokeStyle = color as string;
    ctx.lineWidth = 2;
    ctx.stroke();

    arr.forEach((v, i) => {
      const px = cl + (i / (arr.length - 1)) * cw;
      const py = cb - (v / 100) * ch;
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = color as string; ctx.fill();
    });
  });

  // X labels
  ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"].forEach((m, i) => {
    const px = cl + (i / 11) * cw;
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.font = "9px 'JetBrains Mono', monospace";
    ctx.fillText(m, px - 4, cb + 18);
  });

  // Legend
  ctx.fillStyle = "#00d4ff"; ctx.beginPath(); ctx.arc(cl, cb + 36, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.font = "10px Inter, sans-serif"; ctx.fillText("Revenue", cl + 10, cb + 40);
  ctx.fillStyle = "#a050ff"; ctx.beginPath(); ctx.arc(cl + 80, cb + 36, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillText("Users", cl + 90, cb + 40);
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glStateRef = useRef<ReturnType<typeof initGL>>(null);
  const rafRef = useRef<number>();
  const dirtyRef = useRef(false);

  const [lensType, setLensType] = useState<LensType>("fisheye");
  const [strength, setStrength] = useState(0.75);
  const [zoom, setZoom] = useState(1.0);
  const [focal, setFocal] = useState({ x: 0.5, y: 0.5 });
  const [photoIdx, setPhotoIdx] = useState(0);
  const [mode, setMode] = useState<"photo" | "component">("photo");
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  const origTexRef = useRef<WebGLTexture | null>(null);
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

    // Also store original in a second texture for preview toggle
    if (!origTexRef.current) {
      origTexRef.current = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, origTexRef.current);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, origTexRef.current);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    dirtyRef.current = true;
  }, []);

  useEffect(() => {
    if (mode !== "photo") return;
    setLoading(true);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = `https://images.unsplash.com/photo-${PHOTOS[photoIdx].id}?w=${SIZE}&h=${SIZE}&fit=crop&auto=format`;
    img.onload = () => { uploadSource(img); setLoading(false); };
    img.onerror = () => setLoading(false);
  }, [photoIdx, mode, uploadSource]);

  useEffect(() => {
    if (mode !== "component") return;
    const draw = () => {
      const off = document.createElement("canvas");
      off.width = SIZE; off.height = SIZE;
      drawDashboardComponent(off);
      uploadSource(off);
    };
    if (document.fonts?.ready) {
      document.fonts.ready.then(draw);
    } else {
      draw();
    }
  }, [mode, uploadSource]);

  const renderGL = useCallback(() => {
    const state = glStateRef.current;
    if (!state) return;
    const { gl, prog } = state;
    const loc = (n: string) => gl.getUniformLocation(prog, n);

    if (showOriginal && origTexRef.current) {
      // Render original with no distortion
      gl.uniform1f(loc("u_str"), 0.0);
      gl.uniform1f(loc("u_zoom"), 1.0);
      gl.uniform1f(loc("u_fx"), 0.5);
      gl.uniform1f(loc("u_fy"), 0.5);
      gl.uniform1i(loc("u_type"), 0);
    } else {
      gl.uniform1f(loc("u_str"), strength);
      gl.uniform1f(loc("u_zoom"), zoom);
      gl.uniform1f(loc("u_fx"), focal.x);
      gl.uniform1f(loc("u_fy"), focal.y);
      gl.uniform1i(loc("u_type"), lensIdx);
    }
    gl.uniform1i(loc("u_tex"), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }, [strength, zoom, focal, lensIdx, showOriginal]);

  useEffect(() => {
    const loop = () => {
      if (dirtyRef.current) {
        renderGL();
        dirtyRef.current = false;
      }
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

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(true);
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    updateFocal(e);
  };

  const handleDownload = () => {
    renderGL();
    const a = document.createElement("a");
    a.href = canvasRef.current!.toDataURL("image/png");
    a.download = `fisheye-${lensType}.png`;
    a.click();
  };

  const canvasDisplaySize = Math.min(SIZE, typeof window !== "undefined" ? window.innerWidth - 260 - 48 : SIZE);

  return (
    <div
      className="h-screen bg-background text-foreground flex flex-col overflow-hidden"
      style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}
    >
      {/* HEADER */}
      <header className="h-11 border-b border-border flex items-center justify-between px-5 shrink-0">
        <div className="flex items-center gap-3">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <circle cx="9" cy="9" r="8" stroke="#00d4ff" strokeWidth="1.2" />
            <circle cx="9" cy="9" r="4.5" stroke="#00d4ff" strokeWidth="1" strokeDasharray="2 2" />
            <circle cx="9" cy="9" r="1.5" fill="#00d4ff" />
          </svg>
          <span
            style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: "0.18em" }}
            className="uppercase text-foreground"
          >
            FISHEYE STUDIO
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onPointerDown={() => setShowOriginal(true)}
            onPointerUp={() => { setShowOriginal(false); dirtyRef.current = true; }}
            onPointerLeave={() => { setShowOriginal(false); dirtyRef.current = true; }}
            className="text-xs border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground hover:border-foreground transition-all select-none"
            style={{ fontSize: 11 }}
          >
            Hold: Original
          </button>
          <button
            onClick={() => setMode(m => m === "photo" ? "component" : "photo")}
            className="text-xs border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground hover:border-foreground transition-all"
            style={{ fontSize: 11 }}
          >
            {mode === "photo" ? "→ Component" : "→ Photo"}
          </button>
          <button
            onClick={handleDownload}
            className="text-xs px-3 py-1.5 transition-opacity hover:opacity-80"
            style={{ background: "#00d4ff", color: "#07070a", fontSize: 11, fontWeight: 600 }}
          >
            Export PNG
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* SIDEBAR */}
        <aside className="w-56 border-r border-border flex flex-col overflow-y-auto shrink-0">
          {/* Lens type */}
          <div className="p-4 border-b border-border">
            <p
              className="text-muted-foreground mb-3"
              style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.16em" }}
            >
              LENS TYPE
            </p>
            <div className="flex flex-col gap-1">
              {LENS_OPTIONS.map(({ key, label, desc }) => (
                <button
                  key={key}
                  onClick={() => { setLensType(key); dirtyRef.current = true; }}
                  className="text-left px-3 py-2.5 border transition-all duration-100"
                  style={{
                    border: lensType === key ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                    background: lensType === key ? "rgba(0,212,255,0.08)" : "transparent",
                    borderRadius: 4,
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 500,
                      color: lensType === key ? "#00d4ff" : "#e8e8f0",
                    }}
                  >
                    {label}
                  </div>
                  <div style={{ fontSize: 10, color: "#52526a", marginTop: 1 }}>{desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Sliders */}
          <div className="p-4 border-b border-border flex flex-col gap-5">
            {[
              { label: "STRENGTH", value: strength, min: 0, max: 2, step: 0.01, display: strength.toFixed(2), set: (v: number) => setStrength(v) },
              { label: "ZOOM", value: zoom, min: 0.5, max: 2.5, step: 0.01, display: zoom.toFixed(2) + "×", set: (v: number) => setZoom(v) },
              { label: "FOCAL X", value: focal.x, min: 0, max: 1, step: 0.01, display: focal.x.toFixed(2), set: (v: number) => setFocal(f => ({ ...f, x: v })) },
              { label: "FOCAL Y", value: focal.y, min: 0, max: 1, step: 0.01, display: focal.y.toFixed(2), set: (v: number) => setFocal(f => ({ ...f, y: v })) },
            ].map(({ label, value, min, max, step, display, set }) => (
              <div key={label}>
                <div className="flex justify-between mb-2">
                  <span
                    className="text-muted-foreground"
                    style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }}
                  >
                    {label}
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#00d4ff" }}>
                    {display}
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={value}
                  onChange={e => { set(parseFloat(e.target.value)); dirtyRef.current = true; }}
                  className="w-full cursor-pointer"
                  style={{ accentColor: "#00d4ff", height: 2 }}
                />
              </div>
            ))}
          </div>

          {/* Reset */}
          <div className="p-4 border-b border-border">
            <button
              onClick={() => {
                setStrength(0.75);
                setZoom(1.0);
                setFocal({ x: 0.5, y: 0.5 });
                dirtyRef.current = true;
              }}
              className="w-full py-2 border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-all"
              style={{ fontSize: 11 }}
            >
              Reset Parameters
            </button>
          </div>

          {/* Photo picker */}
          {mode === "photo" && (
            <div className="p-4">
              <p
                className="text-muted-foreground mb-3"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }}
              >
                PHOTO SOURCE
              </p>
              <div className="flex flex-col gap-1">
                {PHOTOS.map((p, i) => (
                  <button
                    key={p.id}
                    onClick={() => setPhotoIdx(i)}
                    className="text-left px-3 py-2 border transition-all"
                    style={{
                      fontSize: 12,
                      border: photoIdx === i ? "1px solid #00d4ff" : "1px solid rgba(255,255,255,0.07)",
                      background: photoIdx === i ? "rgba(0,212,255,0.08)" : "transparent",
                      borderRadius: 4,
                      color: photoIdx === i ? "#00d4ff" : "#e8e8f0",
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
        <main className="flex-1 flex items-center justify-center overflow-hidden relative" style={{ background: "#050508" }}>
          {/* Dot grid background */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)",
              backgroundSize: "24px 24px",
            }}
          />

          {loading && (
            <div className="absolute inset-0 flex items-center justify-center z-10" style={{ background: "rgba(5,5,8,0.7)" }}>
              <span
                className="animate-pulse text-muted-foreground"
                style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: "0.2em" }}
              >
                LOADING...
              </span>
            </div>
          )}

          <div className="relative" style={{ width: canvasDisplaySize, height: canvasDisplaySize }}>
            {/* Glow */}
            <div
              className="absolute -inset-px pointer-events-none"
              style={{
                boxShadow: "0 0 60px 0 rgba(0,212,255,0.08)",
                border: "1px solid rgba(0,212,255,0.15)",
              }}
            />

            <canvas
              ref={canvasRef}
              width={SIZE}
              height={SIZE}
              className="block cursor-crosshair"
              style={{ width: canvasDisplaySize, height: canvasDisplaySize }}
              onPointerDown={onPointerDown}
              onPointerMove={e => { if (dragging) updateFocal(e); }}
              onPointerUp={() => setDragging(false)}
              onPointerLeave={() => setDragging(false)}
            />

            {/* Focal crosshair overlay */}
            {!showOriginal && (
              <div
                className="absolute pointer-events-none"
                style={{
                  left: focal.x * canvasDisplaySize - 12,
                  top: focal.y * canvasDisplaySize - 12,
                  width: 24,
                  height: 24,
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(0,212,255,0.7)" strokeWidth="1" />
                  <line x1="12" y1="2" x2="12" y2="22" stroke="rgba(0,212,255,0.7)" strokeWidth="1" />
                  <line x1="2" y1="12" x2="22" y2="12" stroke="rgba(0,212,255,0.7)" strokeWidth="1" />
                  <circle cx="12" cy="12" r="2" fill="rgba(0,212,255,0.9)" />
                </svg>
              </div>
            )}
          </div>

          {/* Bottom status bar */}
          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-4 text-muted-foreground"
            style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: "0.14em" }}
          >
            <span>DRAG CANVAS TO MOVE FOCAL POINT</span>
            <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
            <span style={{ color: "#00d4ff" }}>{lensType.toUpperCase()}</span>
            <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
            <span>STR {strength.toFixed(2)}</span>
            <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
            <span>ZOOM {zoom.toFixed(2)}×</span>
          </div>
        </main>
      </div>
    </div>
  );
}
