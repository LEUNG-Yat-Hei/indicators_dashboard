import { previousChange, referencePositions, sparklinePath } from "./kpi-math";

type Kpi = {
  id: string;
  label: string;
  date: string;
  value: number | null;
  history: (number | null)[];
  previousDate: string | null;
  color: string;
  valueColor?: string;
  reference: number;
  unit: "%" | "";
  distanceUnit: "百分点" | "点";
  scale: [number, number];
};

const format = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function Sparkline({ values, color }: { values: (number | null)[]; color: string }) {
  const path = sparklinePath(values);
  return (
    <svg className="sparkline" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      {path && <path d={path} fill="none" stroke={color} strokeWidth="1.7" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export default function KpiTiles({ items }: { items: Kpi[] }) {
  return (
    <section className="kpi-grid" aria-label="最新指标概览">
      {items.map((item) => {
        const distance = item.value === null ? null : item.value - item.reference;
        const change = previousChange(item.value, item.history);
        const positions = item.value === null ? null : referencePositions(item.value, item.scale[0], item.scale[1], item.reference);
        return (
          <div className="kpi-tile" key={item.id}>
            <div className="kpi-title"><span>{item.label}</span><small>截至 {item.date}</small></div>
            <div className="kpi-main">
              <strong style={{ color: item.valueColor ?? item.color }}>{item.value === null ? "—" : `${format.format(item.value)}${item.unit}`}</strong>
              <Sparkline values={item.history} color={item.color} />
            </div>
            <div className="kpi-distance">距 {item.reference}{item.unit} {distance === null ? "—" : `${distance > 0 ? "+" : ""}${format.format(distance)} ${item.distanceUnit}`}</div>
            <div className="kpi-distance">较上条{item.previousDate ? `（${item.previousDate}）` : ""} {change === null ? "—" : `${change > 0 ? "▲ +" : change < 0 ? "▼ " : ""}${format.format(change)} ${item.distanceUnit}`}</div>
            <div className="reference-bar" aria-hidden="true">
              {positions && <i className="reference-distance" style={{ left: `${Math.min(positions.value, positions.reference)}%`, width: `${Math.abs(positions.value - positions.reference)}%`, backgroundColor: item.color }} />}
              <i className="reference-marker" style={{ left: `${positions?.reference ?? 50}%` }} />
              {positions && <i className="reference-value" style={{ left: `${positions.value}%`, backgroundColor: item.color }} />}
            </div>
            <div className="scale-labels"><span>{item.scale[0]}{item.unit}</span><span>{item.scale[1]}{item.unit}</span></div>
            {item.value !== null && (item.value < item.scale[0] || item.value > item.scale[1]) && <div className="kpi-distance">超出刻度范围</div>}
          </div>
        );
      })}
    </section>
  );
}
