import { useId } from "react";
import slidesData from "../../shared/slides.json";
export const slides = slidesData;

export function Orb({
  state = "idle",
  small = false,
  level = 0,
}: {
  state?: string;
  small?: boolean;
  level?: number;
}) {
  return (
    <div
      className={"orb-system " + (small ? "orb-small " : "") + "orb-" + state}
      style={{ "--level": level } as React.CSSProperties}
      aria-hidden="true"
    >
      <div className="orb-halo" />
      <div className="orb-orbit orbit-one" />
      <div className="orb-orbit orbit-two" />
      <div className="orb-core">
        <div className="orb-flow" />
        <div className="orb-light" />
        <div className="orb-grain" />
      </div>
      <div className="orb-orbit orbit-three" />
    </div>
  );
}
function Grid({
  x,
  y,
  cols,
  rows,
  step,
  radius,
  colour = "#42e8ff",
}: {
  x: number;
  y: number;
  cols: number;
  rows: number;
  step: number;
  radius: number;
  colour?: string;
}) {
  return (
    <g className="grid-field">
      {Array.from({ length: cols * rows }, (_, i) => (
        <circle
          key={i}
          cx={x + (i % cols) * step}
          cy={y + Math.floor(i / cols) * step}
          r={radius}
          fill={colour}
          opacity={0.32 + ((i * 17) % 9) / 16}
        />
      ))}
    </g>
  );
}
function Raster({
  x,
  y,
  size,
  count,
  uid,
}: {
  x: number;
  y: number;
  size: number;
  count: number;
  uid: string;
}) {
  const step = size / count;
  return (
    <g>
      <rect
        x={x - 7}
        y={y - 7}
        width={size + 14}
        height={size + 14}
        rx="17"
        fill="#101b2d"
        stroke="#293b54"
      />
      {Array.from({ length: count * count }, (_, i) => {
        const px = ((i % count) + 0.5) / count,
          py = (Math.floor(i / count) + 0.5) / count;
        const dist = Math.hypot(px - 0.5, py - 0.5);
        const ring = dist < 0.37 && dist > 0.23;
        const ray = px > 0.5 && px < 0.57 && py > 0.24 && py < 0.76;
        const fill = ring
          ? "#42e8ff"
          : ray
            ? "#a8a0ff"
            : dist < 0.2
              ? "#233d66"
              : "#13243d";
        return (
          <rect
            key={uid + i}
            x={x + (i % count) * step + 0.6}
            y={y + Math.floor(i / count) * step + 0.6}
            width={step - 1.2}
            height={step - 1.2}
            rx={Math.min(2, step / 4)}
            fill={fill}
          />
        );
      })}
    </g>
  );
}
export function SlideVisual({
  index,
  selected = false,
  compact = false,
}: {
  index: number;
  selected?: boolean;
  compact?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const glow = id + "glow";
  const grad = id + "grad";
  return (
    <svg
      className={
        "slide-svg " +
        (selected ? "selected-visual " : "") +
        (compact ? "compact-visual" : "")
      }
      viewBox="0 0 1000 560"
      role="img"
      aria-label={slides[index]?.title_en}
    >
      <defs>
        <radialGradient id={grad}>
          <stop stopColor="#1e3554" />
          <stop offset="1" stopColor="#08101e" />
        </radialGradient>
        <filter id={glow}>
          <feGaussianBlur stdDeviation="7" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect
        x="0"
        y="0"
        width="1000"
        height="560"
        rx="24"
        fill={"url(#" + grad + ")"}
      />
      {index === 0 && (
        <>
          <g transform="translate(65 78) skewY(-4)">
            <rect
              width="515"
              height="365"
              rx="18"
              fill="#101c30"
              stroke="#3c5b79"
              strokeWidth="2"
            />
            <rect
              x="15"
              y="15"
              width="485"
              height="335"
              rx="8"
              fill="#071120"
            />
            <Grid x={34} y={35} cols={15} rows={10} step={31} radius={4.5} />
            <rect
              x="215"
              y="144"
              width="44"
              height="44"
              rx="7"
              fill="none"
              stroke="#42e8ff"
              strokeWidth="3"
              filter={"url(#" + glow + ")"}
            />
          </g>
          <path
            d="M325 235 L560 210 L610 180"
            fill="none"
            stroke="#42e8ff"
            strokeDasharray="6 7"
            strokeWidth="2"
          />
          <g className={selected ? "rgb-selected" : ""}>
            {[
              ["#ff647d", "R", "RED"],
              ["#50e8b2", "G", "GREEN"],
              ["#6f96ff", "B", "BLUE"],
            ].map(([color, label, name], i) => (
              <g
                key={label}
                transform={"translate(" + (615 + i * 112) + " 156)"}
              >
                <rect
                  width="87"
                  height="208"
                  rx="20"
                  fill={color}
                  opacity=".13"
                  stroke={color}
                  strokeWidth="2"
                />
                <rect
                  x="13"
                  y="13"
                  width="61"
                  height="182"
                  rx="15"
                  fill={color}
                  opacity=".88"
                  filter={"url(#" + glow + ")"}
                />
                <text
                  x="43"
                  y="116"
                  textAnchor="middle"
                  fill="#08111d"
                  fontSize="38"
                  fontWeight="800"
                >
                  {label}
                </text>
                <text
                  x="43"
                  y="243"
                  textAnchor="middle"
                  fill="#a3b1c9"
                  fontSize="14"
                  letterSpacing="2"
                >
                  {name}
                </text>
              </g>
            ))}
          </g>
          <text x="68" y="510" fill="#8197b4" fontSize="16" letterSpacing="2">
            DISPLAY SURFACE
          </text>
          <text x="610" y="100" fill="#42e8ff" fontSize="18" letterSpacing="4">
            RGB SUBPIXELS
          </text>
        </>
      )}
      {index === 1 && (
        <>
          <g>
            <rect
              x="45"
              y="85"
              width="440"
              height="340"
              rx="20"
              fill="#0a1424"
              stroke="#294358"
            />
            <rect
              x="515"
              y="85"
              width="440"
              height="340"
              rx="20"
              fill="#0a1424"
              stroke="#294358"
            />
            <text x="65" y="54" fill="#92a3bd" fontSize="17" letterSpacing="2">
              01 / LARGER PITCH
            </text>
            <text x="535" y="54" fill="#42e8ff" fontSize="17" letterSpacing="2">
              02 / SMALLER PITCH
            </text>
            <Grid x={93} y={135} cols={6} rows={5} step={68} radius={10} />
            <Grid
              x={550}
              y={115}
              cols={12}
              rows={9}
              step={33}
              radius={5.6}
              colour="#50e8b2"
            />
            <g
              className={
                selected ? "pitch-measure measure-active" : "pitch-measure"
              }
            >
              <circle
                cx="229"
                cy="271"
                r="15"
                fill="#42e8ff"
                filter={"url(#" + glow + ")"}
              />
              <circle
                cx="297"
                cy="271"
                r="15"
                fill="#42e8ff"
                filter={"url(#" + glow + ")"}
              />
              <line
                x1="229"
                x2="229"
                y1="271"
                y2="340"
                stroke="#42e8ff"
                strokeDasharray="4 5"
              />
              <line
                x1="297"
                x2="297"
                y1="271"
                y2="340"
                stroke="#42e8ff"
                strokeDasharray="4 5"
              />
              <path
                d="M229 330 H297 M229 330 l9 -5 M229 330 l9 5 M297 330 l-9 -5 M297 330 l-9 5"
                stroke="#42e8ff"
                strokeWidth="3"
                fill="none"
              />
              <rect
                x="197"
                y="348"
                width="132"
                height="35"
                rx="9"
                fill="#16364b"
                stroke="#42e8ff"
              />
              <text
                x="263"
                y="371"
                fontSize="16"
                textAnchor="middle"
                fill="#c5fbff"
                fontWeight="700"
              >
                PIXEL PITCH
              </text>
            </g>
            <text
              x="265"
              y="465"
              textAnchor="middle"
              fill="#f5f8ff"
              fontSize="23"
            >
              Fewer pixels
            </text>
            <text
              x="735"
              y="465"
              textAnchor="middle"
              fill="#f5f8ff"
              fontSize="23"
            >
              More pixels
            </text>
            <text
              x="500"
              y="520"
              textAnchor="middle"
              fill="#8197b4"
              fontSize="16"
            >
              Same illustrative display area · centre-to-centre distance
            </text>
          </g>
        </>
      )}
      {index === 2 && (
        <>
          <text x="65" y="55" fill="#92a3bd" fontSize="18" letterSpacing="3">
            12 × 12 SAMPLES
          </text>
          <text x="555" y="55" fill="#42e8ff" fontSize="18" letterSpacing="3">
            36 × 36 SAMPLES
          </text>
          <Raster x={72} y={88} size={360} count={12} uid="low" />
          <Raster x={565} y={88} size={360} count={36} uid="high" />
          <path
            d="M460 268 H535 M525 258 l10 10 -10 10"
            stroke="#42e8ff"
            strokeWidth="3"
            fill="none"
          />
          <text
            x="252"
            y="495"
            textAnchor="middle"
            fill="#f5f8ff"
            fontSize="24"
          >
            Coarser detail
          </text>
          <text
            x="745"
            y="495"
            textAnchor="middle"
            fill="#f5f8ff"
            fontSize="24"
          >
            Finer detail
          </text>
          <text
            x="500"
            y="535"
            textAnchor="middle"
            fill="#8197b4"
            fontSize="14"
            letterSpacing="2"
          >
            ILLUSTRATIVE VALUES
          </text>
        </>
      )}
    </svg>
  );
}
