import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Camera, Check, SlidersHorizontal, Sparkles } from "lucide-react";
import { useApp } from "../context";
import { ErrorBox, PrivateImage, Spinner } from "../components/UI";
import PhotoCapture, { type PhotoValue } from "../components/PhotoCapture";
import { api } from "../lib/api";
import { bucket, ensure } from "../lib/data";
import { bodySchema, errorText } from "../../shared/validation";
import type { Avatar, Body } from "../../shared/types";
import "./Model.css";

export default function ModelPage() {
  const { db, session, avatar, config, refresh } = useApp();
  const [method, setMethod] = useState<"photo" | "body">("photo");
  const [photo, setPhoto] = useState<PhotoValue | null>(null);
  const photoRef = useRef<PhotoValue | null>(null);
  const uploadRef = useRef<{ blob: Blob; path: string } | null>(null);
  const [body, setBody] = useState<Body>({ height: avatar?.height || 165, weight: avatar?.weight || 58 });
  const [result, setResult] = useState<Avatar | null>(avatar);
  const [editing, setEditing] = useState(!avatar);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"demo" | "ai">(avatar?.front_path.endsWith("-model-ai.webp") ? "ai" : "demo");
  useEffect(() => () => { if (photoRef.current) URL.revokeObjectURL(photoRef.current.url); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [editing]);
  function changePhoto(value: PhotoValue) {
    if (photoRef.current && photoRef.current.url !== value.url) URL.revokeObjectURL(photoRef.current.url);
    photoRef.current = value;
    setPhoto(value);
    setError("");
  }
  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!db || !session || busy) return;
    setError("");
    if (method === "photo" && !photo?.confirmed) {
      setError("請先拍照或上傳照片，並確認使用這張照片。");
      return;
    }
    setBusy(true);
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
      const response = await api<{ avatar: Avatar; mode: "demo" | "ai" }>("/api/models", {
        db, body: { body: parsed, source_path: sourcePath, consent },
      });
      setResult(response.avatar);
      setMode(response.mode);
      setEditing(false);
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }
  return <div className="page model-page">
    <div className="page-heading">
      <div className="eyebrow">YOUR PERSONAL MODEL / KIKI STUDIO</div>
      <h1>{editing ? "建立你的專屬模特。" : "你的模特，準備好了。"}</h1>
      <p>{editing ? "拍一張照片、上傳照片，或輸入身形資料，完成後直接看見模特。" : "從這裡開始，探索適合你的每一套穿搭。"}</p>
    </div>
    <ol className="model-steps" aria-label="建立模特流程">
      {["登入帳號", "拍照或輸入", "查看模特"].map((label, index) => <li key={label} className={index === (editing ? 1 : 2) ? "active" : ""}><span>{index === 0 ? <Check size={15} /> : `0${index + 1}`}</span>{label}</li>)}
    </ol>
    {error && <ErrorBox message={error} />}
    {editing ? <form className="model-create" onSubmit={generate}>
      <fieldset disabled={busy}>
        <legend className="eyebrow">CHOOSE YOUR STARTING POINT</legend>
        <div className="model-methods" role="group" aria-label="建立方式">
          <button type="button" aria-pressed={method === "photo"} onClick={() => { setMethod("photo"); setError(""); }}><Camera size={20} /><strong>拍照或上傳</strong><small>使用你的全身照片</small></button>
          <button type="button" aria-pressed={method === "body"} onClick={() => { setMethod("body"); setError(""); }}><SlidersHorizontal size={20} /><strong>手動輸入</strong><small>用身形資料建立模特</small></button>
        </div>
        <div className="model-inputs">
          {method === "photo" && <PhotoCapture kind="front" value={photo} onChange={changePhoto} />}
          <div className="model-details">
            <h2>{method === "photo" ? "一張全身照，就從你開始。" : "輸入你的身形。"}</h2>
            <p className="muted">{method === "photo" ? "正面站立，讓頭頂到腳底完整入鏡。拍好後確認照片，再建立模特。" : "填寫身高與體重，其餘數據選填。未提供照片時，結果不包含你的個人長相。"}</p>
            <div className="two-fields">
              {([
                ["height", "身高", "cm", 120, 220], ["weight", "體重", "kg", 30, 250],
                ...(method === "body" ? [["shoulder", "肩寬", "cm", 25, 70], ["chest", "胸圍", "cm", 50, 200], ["waist", "腰圍", "cm", 40, 200], ["hip", "臀圍", "cm", 50, 200]] : []),
              ] as Array<[keyof Body, string, string, number, number]>).map(([key, label, unit, min, max]) => <label key={key}>{label}{key !== "height" && key !== "weight" ? "（選填）" : ""}<div className="unit-input"><input type="number" aria-label={label} min={min} max={max} step="0.1" required={key === "height" || key === "weight"} value={body[key] ?? ""} onChange={(event) => setBody({ ...body, [key]: event.target.value === "" ? undefined : Number(event.target.value) })} /><span>{unit}</span></div></label>)}
            </div>
            {config?.modelMode === "ai" ? <label className="checkbox-label"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>同意將本次照片或身形資料傳送至 AI 服務，建立專屬模特。</span></label> : <p className="model-note">目前為預覽模式：照片會整理為模特預覽；手動輸入會建立身形示意圖。</p>}
            <button type="submit" className="btn btn-dark full" disabled={busy}>{busy ? <Spinner label="正在建立你的模特，請稍候" /> : <><Sparkles size={18} />建立我的模特</>}</button>
            {result && <button type="button" className="text-link" onClick={() => setEditing(false)}>返回目前模特</button>}
          </div>
        </div>
      </fieldset>
    </form> : result && <section className="model-result" aria-label="我的模特">
      <div className="model-portrait"><PrivateImage path={result.front_path} alt="我的專屬模特" /><span>KIKI / YOUR PERSONAL MODEL</span></div>
      <div className="model-result-copy"><span className="eyebrow"><Check size={16} /> 已儲存至你的帳號</span><h2>認識鏡頭裡的自己。</h2><p>你的模特已建立，可以開始挑選喜歡的衣服。</p><div className="model-measurements"><div><small>身高</small><strong>{result.height}<em>cm</em></strong></div><div><small>體重</small><strong>{result.weight}<em>kg</em></strong></div></div><Link className="btn btn-dark" to="/products?agent=1">開始挑衣試穿 <ArrowUpRight size={18} /></Link><button className="btn btn-outline" onClick={() => { setEditing(true); setError(""); }}>重新建立模特</button><p className="model-note">{mode === "ai" ? "AI 生成視覺僅供穿搭參考。" : "此為照片整理或身形示意預覽，尚未啟用 AI 模特生成。"}</p></div>
    </section>}
  </div>;
}
