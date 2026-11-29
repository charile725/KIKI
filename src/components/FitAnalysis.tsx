import { useId, useState, type CSSProperties } from "react";
import { AlertTriangle, ChevronDown, CircleHelp, Shirt } from "lucide-react";
import { Link } from "react-router-dom";
import { analyzeFit } from "../../shared/fit-analysis";
import { anthropometrySources } from "../../shared/body-estimation";
import type { Body, Fit, Product } from "../../shared/types";
import "./FitAnalysis.css";

const formatScore = (score: number) => score > 0 ? `+${score}` : `${score}`;
export default function FitAnalysis({ product, size, preference, body, personalized = false, compact = false }: {
  product: Product; size: string; preference?: Fit; body?: Body | null; personalized?: boolean; compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const id = useId();
  // Local sizing always uses the current preference. External-AI consent does not gate this calculation.
  const baseline = preference || "合身";
  const { metrics, notice, human } = analyzeFit(product, size, baseline, body || null);
  const visible = expanded ? metrics : metrics.filter(metric => ["silhouette", "chest"].includes(metric.key));
  return <section className={`fit-analysis${compact ? " is-compact" : ""}`} aria-labelledby={`${id}-title`} data-size={size} data-preference={baseline}>
    <div className="fit-analysis-heading">
      <h3 id={`${id}-title`}>{body || personalized ? "根據你的偏好分析" : "商品版型分析"}</h3>
      <button className="fit-analysis-help-button" type="button" aria-expanded={showHelp} aria-controls={`${id}-help`} onClick={() => setShowHelp(!showHelp)}><CircleHelp size={15} aria-hidden="true" />查看說明</button>
    </div>
    <p className="fit-analysis-context"><strong>{size ? `${size} 號` : "請選尺碼"}</strong> · {body ? `你的偏好：${baseline}` : `以「${baseline}」偏好為比較基準`}<span>{human.hasEstimates ? "依身高體重估算" : "依實際填寫資料"}</span></p>
    <p className="fit-analysis-source-note">{human.reference ? `參考模特 ${human.height} cm／${human.weight} kg；登入建立模特後套用你的身形。` : `模特 ${human.height} cm／${human.weight} kg；實填數據優先，未填項目以相近身高體重族群補足。`}</p>
    {showHelp && <div className="fit-analysis-help" id={`${id}-help`}>
      <p><strong>如何估算身形</strong>：使用 ANSUR II 的 6,068 筆公開成年人體量測（4,082 男、1,986 女）。先選身高 ±4 cm、體重 ±5 kg 的族群；不足 20 人時取標準化距離最近的 40 人，以 1／(1＋距離平方) 加權平均。身高差除以 4、體重差除以 5；不從照片推測性別。原始長度 mm 與體重 0.1 kg 均除以 10。</p>
      <p>本次參考 {human.cohort.count} 人：身高 {human.cohort.heightRange.map(value => value.toFixed(1)).join("–")} cm、體重 {human.cohort.weightRange.map(value => value.toFixed(1)).join("–")} kg{human.cohort.nearestFallback ? "，採最近鄰補足" : ""}。來源是美軍成年族群，並非台灣一般人口；估算不是個人量測{human.cohort.outOfRange ? "，你的身高體重與樣本較遠，建議補填實際數據" : ""}。</p>
      <p><strong>比較方法</strong>：合身度比較服裝胸圍與身體胸圍加偏好鬆量（貼身 4、合身 10、微寬鬆 16、Oversized 24 cm），每 6 cm 為一分；本款設計修正 {product.fit_ease_adjustment || 0} cm。肩寬比較肩點寬度，加入偏好空間 0／1／3／6 cm，落肩款另加 4 cm 設計空間，每 2.5 cm 為一分。版型以胸圍 75% 與肩寬 25% 合計，隨尺碼重新計算。</p>
      <p>袖長以肩點到手腕臂長為基準，補上「商品肩寬減身體肩寬」的一半作為肩線位移；短袖目標為臂長 36%。長袖每 2.5 cm、短袖每 2 cm 為一分。衣長以頸點至腰線背長，加短版 12／一般 20／長版 26 cm 與偏好修正 −1／0／2／4 cm，每 3 cm 為一分。以上鬆量與覆蓋長度為本站選碼規則，並非統計資料直接定義的合身保證。</p>
      <p>分數四捨五入至 −2～+2；0 為符合基準。肩寬以窄／寬、袖長與衣長以短／長描述。圓點連續反映尺寸差，因此同為 ±2 的尺碼仍可呈現差異；每項下方列出實際差值。服裝尺寸使用本頁尺寸表；示範商品規格不是實測商品。此分析完全在本機計算，切換尺寸不呼叫出圖 API。</p>
      <ul>{anthropometrySources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
    </div>}
    <div className="fit-analysis-chart" role="list" aria-label="版型與尺寸偏好分析">
      <div className="fit-analysis-axis" aria-hidden="true">{[-2, -1, 0, 1, 2].map(level => <span key={level}>{formatScore(level)}</span>)}</div>
      {visible.map(metric => <div className={`fit-analysis-row${metric.score === null ? " is-unavailable" : ""}`} key={metric.key} role="listitem" data-metric={metric.key} data-score={metric.score} data-source={metric.estimated ? "estimated" : "provided"} aria-label={`${metric.label}：${metric.score === null ? "資料不足" : `${formatScore(metric.score)}，${metric.description}`}。${metric.reason}`}>
        <span className="fit-analysis-label">{metric.label}<small>{metric.estimated ? "估算" : "實填"}</small></span>
        <div className="fit-analysis-track" aria-hidden="true">{[-2, -1, 0, 1, 2].map((level, index) => <i key={level} style={{ left: `${index * 25}%` }} />)}{metric.score !== null ? <span className="fit-analysis-marker" style={{ "--fit-position": `${metric.position}%` } as CSSProperties}>{formatScore(metric.score)}</span> : <span className="fit-analysis-missing">資料不足</span>}</div>
        <span className="fit-analysis-verdict">{metric.description}</span>
      </div>)}
      <div className="fit-analysis-legend" aria-hidden="true"><span>緊／窄／短</span><span>符合偏好</span><span>鬆／寬／長</span></div>
    </div>
    <div className="fit-analysis-notice" aria-live="polite"><AlertTriangle size={23} aria-hidden="true" /><div><strong>{size} 號 · 穿搭提醒</strong><p>{notice}</p></div><Shirt className="fit-analysis-shirt" size={44} strokeWidth={1.2} aria-hidden="true" /></div>
    <div className="fit-analysis-footer"><span>尺寸切換即時重新估算，不重新生成照片。</span><button type="button" aria-expanded={expanded} aria-controls={`${id}-details`} onClick={() => setExpanded(!expanded)}>{expanded ? "收合分析" : "完整分析"}<ChevronDown size={14} className={expanded ? "is-expanded" : ""} aria-hidden="true" /></button></div>
    <div id={`${id}-details`} hidden={!expanded} className="fit-analysis-details">{metrics.map(metric => <p key={metric.key}><strong>{metric.label}</strong> · {metric.reason}</p>)}<Link to="/model">補充實際身形資料 →</Link><Link to="/wardrobe">調整目前穿著偏好 →</Link></div>
  </section>;
}
