import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Camera, Check, SlidersHorizontal, Sparkles } from "lucide-react";
import { useApp } from "../context";
import { ErrorBox, Modal, PrivateImage, Spinner } from "../components/UI";
import PhotoCapture, { type PhotoValue } from "../components/PhotoCapture";
import { bucket, ensure, updateProfile } from "../lib/data";
import { useGeneration } from "../lib/generation";
import { bodySchema, errorText } from "../../shared/validation";
import { fits, normalizeFit, type Avatar, type Body, type Fit, type GenerationResult } from "../../shared/types";
import "./Model.css";

const fields: Array<[keyof Body, string, string, number, number]> = [
  ["height", "身高", "cm", 120, 220], ["weight", "體重", "kg", 30, 250],
  ["shoulder", "肩寬", "cm", 25, 70], ["chest", "胸圍", "cm", 50, 200],
  ["waist", "腰圍", "cm", 40, 200], ["hip", "臀圍", "cm", 50, 200],
  ["arm", "臂長（肩點至手腕）", "cm", 30, 100], ["torso", "背長（頸點至腰線）", "cm", 25, 80],
];

export default function ModelPage() {
  const { db, session, avatar, profile, config, refresh, toast } = useApp();
  const savedFit = profile?.fit_preference ? normalizeFit(profile.fit_preference) : "";
  // New profiles have a database default; creating a model still requires an explicit choice.
  const [fit, setFit] = useState<Fit | "">(avatar && fits.includes(savedFit as Fit) ? savedFit : "");
  const [fitError, setFitError] = useState(false);
  const firstFitRef = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<"photo" | "body">("photo");
  const [photo, setPhoto] = useState<PhotoValue | null>(null);
  const photoRef = useRef<PhotoValue | null>(null);
  const uploadRef = useRef<{ blob: Blob; path: string } | null>(null);
  const uploadingRef = useRef(false);
  const [body, setBody] = useState<Body>({ height: avatar?.height || 165, weight: avatar?.weight || 58,
    ...(avatar?.shoulder ? { shoulder: avatar.shoulder } : {}), ...(avatar?.chest ? { chest: avatar.chest } : {}),
    ...(avatar?.waist ? { waist: avatar.waist } : {}), ...(avatar?.hip ? { hip: avatar.hip } : {}),
    ...(avatar?.arm ? { arm: avatar.arm } : {}), ...(avatar?.torso ? { torso: avatar.torso } : {}),
  });
  const [measurementsOpen, setMeasurementsOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [result, setResult] = useState<Avatar | null>(avatar);
  const [editing, setEditing] = useState(!avatar);
  const [compare, setCompare] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingMeasurements, setSavingMeasurements] = useState(false);
  const [localError, setLocalError] = useState("");
  const [mode, setMode] = useState<"demo" | "ai">(avatar?.front_path.endsWith("-model-ai.webp") ? "ai" : "demo");
  const generation = useGeneration<GenerationResult>("model", (response) => {
    if (!response.avatar) return;
    setResult(response.avatar);
    setMode(response.mode || "ai");
    setEditing(false);
    setCompare(false);
    setConfirming(false);
    if (response.reused) toast("已沿用相同設定的模特，這次沒有重新出圖。");
    void refresh().catch(() => toast("模特已保存，帳號資料稍後重新整理即可同步。"));
  });
  const busy = uploading || generation.busy || savingMeasurements;
  const error = localError || generation.error;
  useEffect(() => () => { if (photoRef.current) URL.revokeObjectURL(photoRef.current.url); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [editing]);
  function changePhoto(value: PhotoValue) {
    if (photoRef.current && photoRef.current.url !== value.url) URL.revokeObjectURL(photoRef.current.url);
    photoRef.current = value;
    setPhoto(value);
    setLocalError("");
  }
  function requireFit() {
    setFitError(!fit);
    if (!fit) firstFitRef.current?.focus();
    return fit;
  }
  function review(event: FormEvent) {
    event.preventDefault();
    if (busy || uploadingRef.current) return;
    setLocalError("");
    generation.setError("");
    if (!requireFit()) return;
    if (method === "photo" && !photo?.confirmed) { setLocalError("請先拍照或上傳照片，並確認使用這張照片。"); return; }
    try { bodySchema.parse(body); setConfirming(true); }
    catch (cause) { setLocalError(errorText(cause)); }
  }
  async function saveMeasurements() {
    if (!db || !session || !result || busy || uploadingRef.current) return;
    const selectedFit = requireFit();
    if (!selectedFit) return;
    uploadingRef.current = true;
    setSavingMeasurements(true);
    setLocalError("");
    generation.setError("");
    try {
      const parsed = bodySchema.parse(body);
      await updateProfile(db, session.user.id, { fit_preference: selectedFit });
      const { data, error } = await db.from("kiki_avatars").update({
        ...parsed, shoulder: parsed.shoulder ?? null, chest: parsed.chest ?? null,
        waist: parsed.waist ?? null, hip: parsed.hip ?? null, arm: parsed.arm ?? null, torso: parsed.torso ?? null,
      }).eq("user_id", session.user.id).eq("id", result.id).select().single();
      ensure(error);
      setResult(data as Avatar);
      await refresh();
      setEditing(false);
      toast("身形資料已更新，尺寸分析將重新估算，這次沒有重新出圖。");
    } catch (cause) { setLocalError(errorText(cause)); }
    finally { uploadingRef.current = false; setSavingMeasurements(false); }
  }
  async function generate() {
    if (!db || !session || busy || uploadingRef.current) return;
    const selectedFit = requireFit();
    if (!selectedFit) { setConfirming(false); return; }
    if (config?.modelMode === "ai" && !consent) return;
    uploadingRef.current = true;
    setUploading(true);
    setLocalError("");
    try {
      const parsed = bodySchema.parse(body);
      let sourcePath: string | undefined;
      if (method === "photo" && photo) {
        if (uploadRef.current?.blob !== photo.blob) {
          const path = `${session.user.id}/photos/${crypto.randomUUID()}-model.jpg`;
          const { error } = await db.storage.from(bucket).upload(path, photo.blob, { contentType: "image/jpeg" });
          ensure(error);
          uploadRef.current = { blob: photo.blob, path };
        }
        sourcePath = uploadRef.current!.path;
      }
      await updateProfile(db, session.user.id, { fit_preference: selectedFit });
      setConfirming(false);
      await generation.submit("/api/models", { body: parsed, source_path: sourcePath, description, consent });
    } catch (cause) { setLocalError(errorText(cause)); }
    finally { uploadingRef.current = false; setUploading(false); }
  }
  return <div className="page model-page">
    <div className="page-heading">
      <div className="eyebrow">YOUR PERSONAL MODEL / 衣拍即合 STUDIO</div>
      <h1>{busy ? "正在準備你的專屬模特。" : editing ? "建立你的專屬模特。" : "你的模特，準備好了。"}</h1>
      <p>{editing ? "拍照、上傳或輸入身形，確認後才會開始生成。" : "你的模特已保存，隨時回來都能繼續挑衣試穿。"}</p>
    </div>
    {!result && !busy && <section className="model-tryon-entry" aria-label="免照片試穿">
      <div><h2>先試穿，再決定要不要建立分身。</h2><p>不必上傳照片，也能用預設虛擬模特選商品、換搭配，查看整套效果。建立我的分身是選用功能。</p></div>
      <Link className="btn btn-dark" to="/try-on">使用預設虛擬模特試穿 <ArrowUpRight size={18} /></Link>
    </section>}
    <ol className="model-steps" aria-label="建立模特流程">
      {["登入帳號", "拍照或輸入", "查看模特"].map((label, index) => <li key={label} className={index === (editing ? 1 : 2) ? "active" : ""}><span>{index === 0 ? <Check size={15} /> : `0${index + 1}`}</span>{label}</li>)}
    </ol>
    {error && <ErrorBox message={error} />}
    {busy && <div className="model-processing" role="status"><Spinner label={savingMeasurements ? "儲存身形資料，不會出圖" : "圖片處理中，請稍候"} /><p>{savingMeasurements ? "更新後，尺寸分析會依新數據重新估算。" : "不用再次送出。重新整理後會繼續讀取這次進度，不會自動重新出圖。"}</p></div>}
    {editing && !busy ? <form className="model-create" onSubmit={review}>
      <fieldset disabled={busy}>
        <legend className="eyebrow">CHOOSE YOUR STARTING POINT</legend>
        <div className="model-methods" role="group" aria-label="建立方式">
          <button type="button" aria-pressed={method === "photo"} onClick={() => { setMethod("photo"); setLocalError(""); }}><Camera size={20} /><strong>拍照或上傳</strong><small>保留你的樣貌與身形</small></button>
          <button type="button" aria-pressed={method === "body"} onClick={() => { setMethod("body"); setLocalError(""); }}><SlidersHorizontal size={20} /><strong>手動輸入</strong><small>建立一般身形模特</small></button>
        </div>
        <div className="model-inputs">
          {method === "photo" && <PhotoCapture kind="front" value={photo} onChange={changePhoto} />}
          <div className="model-details">
            <h2>{method === "photo" ? "一張清楚的全身照，就從你開始。" : "輸入你的身形。"}</h2>
            <p className="muted">{method === "photo" ? "正面站立、光線均勻，讓頭頂到鞋底完整入鏡。避免厚外套、遮擋或美顏濾鏡，生成效果會更穩定。身高、體重與穿著偏好為必填，其餘身體數據選填。" : "身高、體重與穿著偏好為必填，其餘身體數據選填。沒有照片時會生成一般成年模特，不會還原你的個人長相。"}</p>
            <div className="two-fields">
              {fields.slice(0, 2).map(([key, label, unit, min, max]) => <label key={key}>{label}（必填）<div className="unit-input"><input type="number" aria-label={label} min={min} max={max} step="0.1" required value={body[key] ?? ""} onChange={(event) => setBody({ ...body, [key]: event.target.value === "" ? undefined : Number(event.target.value) })} /><span>{unit}</span></div></label>)}
            </div>
            <fieldset className="model-fit" role="radiogroup" aria-labelledby="model-fit-label" aria-required="true" aria-invalid={fitError} aria-describedby={fitError ? "model-fit-error" : undefined}>
              <legend id="model-fit-label">穿著偏好（必填）</legend>
              <div className="model-fit-options">
                {fits.map((option, index) => <label key={option} className={fit === option ? "selected" : ""}>
                  <input ref={index === 0 ? firstFitRef : undefined} type="radio" name="fit-preference" value={option} checked={fit === option} onChange={() => { setFit(option); setFitError(false); }} />
                  <span>{option}</span>
                </label>)}
              </div>
              {fitError && <p id="model-fit-error" className="model-fit-error" role="alert">請選擇你的穿著偏好</p>}
            </fieldset>
            {(method === "body" || measurementsOpen) && <div className="two-fields">
              {fields.slice(2).map(([key, label, unit, min, max]) => <label key={key}>{label}（選填）<div className="unit-input"><input type="number" aria-label={label} min={min} max={max} step="0.1" value={body[key] ?? ""} onChange={(event) => setBody({ ...body, [key]: event.target.value === "" ? undefined : Number(event.target.value) })} /><span>{unit}</span></div></label>)}
            </div>}
            {method === "photo" && <button type="button" className="text-link" aria-expanded={measurementsOpen} onClick={() => setMeasurementsOpen(!measurementsOpen)}>{measurementsOpen ? "收合實際量測" : "補充肩寬、胸圍與臂長等實際量測（選填）"}</button>}
            <label className="model-description">穿搭風格（選填）<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={400} rows={3} placeholder="例如：簡單白上衣、深色長褲、自然站姿。" /></label>
            <p className="model-note">拍照、換照片及修改資料都不會出圖。下一步先確認內容，再生成一張模特。</p>
            <button type="submit" className="btn btn-dark full"><Sparkles size={18} />確認模特設定</button>
            {result && <button type="button" className="btn btn-outline full" onClick={() => void saveMeasurements()}>只更新身形資料，不重新出圖</button>}
            {result && <button type="button" className="text-link" onClick={() => setEditing(false)}>返回已保存模特</button>}
          </div>
        </div>
      </fieldset>
    </form> : !busy && result && <section className="model-result" aria-label="我的模特">
      <div className="model-portrait"><PrivateImage path={compare && result.source_path ? result.source_path : result.front_path} alt={compare ? "原始全身照片" : "我的專屬模特"} /><span>{compare ? "YOUR ORIGINAL PHOTO" : "衣拍即合 / YOUR PERSONAL MODEL"}</span></div>
      <div className="model-result-copy">
        <span className="eyebrow"><Check size={16} /> 已儲存至你的帳號</span>
        <h2>你的風格，從這裡開始。</h2>
        <p>在試穿間選好整套搭配後，點「用我的分身試穿」，就能查看穿在自己分身上的效果。</p>
        <div className="model-measurements">
          <div><small>身高</small><strong>{result.height}<em>cm</em></strong></div>
          <div><small>體重</small><strong>{result.weight}<em>kg</em></strong></div>
        </div>
        {savedFit && <p className="model-saved-fit">穿著偏好：{savedFit}</p>}
        <Link className="btn btn-dark" to="/products">使用這個模特，開始選衣 <ArrowUpRight size={18} /></Link>
        <Link className="btn btn-outline" to="/try-on">進入試穿間 <ArrowUpRight size={18} /></Link>
        {result.source_path && <button className="btn btn-outline" onClick={() => setCompare(!compare)}>{compare ? "查看生成模特" : "對照原始照片"}</button>}
        <button className="text-link" onClick={() => { setFit(fits.includes(savedFit as Fit) ? savedFit : ""); setFitError(false); setEditing(true); setLocalError(""); generation.setError(""); }}>修改照片或資料</button>
        <p className="model-note">{mode === "ai" ? "AI 圖片供穿搭參考，實際尺寸仍請對照商品尺碼表。" : "此為照片整理或身形示意預覽，尚未啟用 AI 模特生成。"}</p>
      </div>
    </section>}
    {confirming && <Modal title="確認這次模特設定" onClose={() => setConfirming(false)}>
      {method === "photo" && photo && <img className="model-confirm-photo" src={photo.url} alt="本次生成使用的照片" />}
      <p>{method === "photo" ? "使用這張照片建立專屬模特，保留你的臉部與身形特徵。" : "依身形資料建立一般成年模特，不會還原本人長相。"}</p>
      <p className="model-confirm-summary">{body.height} cm · {body.weight} kg · {fit}{description ? ` · ${description}` : ""}</p>
      <p className="model-note">只生成一張。相同照片與設定已有結果時會直接沿用；修改資料不會自動出圖。</p>
      {config?.modelMode === "ai" ? <label className="checkbox-label"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>同意將本次照片或身形資料傳送至 AI 服務，並確認生成一張圖片。</span></label> : <p className="model-note">目前是預覽模式。</p>}
      <button type="button" className="btn btn-dark full" disabled={busy || (config?.modelMode === "ai" && !consent)} onClick={() => void generate()}><Sparkles size={18} />確認並生成一張模特</button>
      <button type="button" className="btn btn-outline full" onClick={() => setConfirming(false)}>返回修改</button>
    </Modal>}
  </div>;
}
