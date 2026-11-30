import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import type { StudioIdentityResult } from "../../shared/types";
import { studioFile, type StudioLook } from "../../shared/studio";
import { useApp } from "../context";
import { api } from "../lib/api";
import { useGeneration } from "../lib/generation";
import { errorText } from "../../shared/validation";
import { ErrorBox, Modal, PrivateImage, Spinner } from "./UI";

export function useStudioIdentity(look: StudioLook, enabled: boolean, onStart: () => void) {
  const { db, session, avatar, config, toast } = useApp();
  const photoPath = avatar?.source_path || avatar?.front_path;
  const source = photoPath?.startsWith(`${session?.user.id}/photos/`) ? photoPath : "";
  const file = studioFile(look);
  const owner = `${session?.user.id}:${source}`;
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const [results, setResults] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [consent, setConsent] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [checking, setChecking] = useState(false);
  const [reviewedFile, setReviewedFile] = useState("");
  const generation = useGeneration<StudioIdentityResult>("tryon", result => {
    if (result.type !== "studio-identity" || result.source_path !== source) return;
    setResults(previous => ({ ...previous, [`${owner}:${result.outfit}`]: result.result_path }));
    toast("照片臉孔已同步到這套穿搭。");
  }, "studio-identity");
  const path = enabled ? results[`${owner}:${file}`] || "" : "";
  const available = config?.studioIdentityAvailable;
  useEffect(() => {
    let live = true;
    setLoadError("");
    setConfirming(false);
    setConsent(false);
    setChecking(false);
    if (!enabled || !db || !source || !available) return;
    setChecking(true);
    const query = new URLSearchParams({ top: look.top, skirt: look.skirt, bag: look.bag });
    api<{ result: StudioIdentityResult | null }>(`/api/studio/identity?${query}`, { db })
      .then(({ result }) => {
        if (!live || currentOwner.current !== owner) return;
        if (result?.type === "studio-identity" && result.source_path === source && result.outfit === file)
          setResults(previous => ({ ...previous, [`${owner}:${file}`]: result.result_path }));
      })
      .catch(cause => { if (live) setLoadError(errorText(cause)); })
      .finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [db, enabled, owner, source, file, available, look.top, look.skirt, look.bag]);

  const controls = enabled && <section className="studio-identity" id="studio-identity" aria-label="照片臉孔同步">
    <div className="studio-identity-heading"><Sparkles size={17} /><strong>把你的樣貌，帶進試穿間。</strong></div>
    {source ? <>
      <div className="studio-identity-source"><PrivateImage path={source} alt="已連結的原始照片" /><p>已連結你上傳的照片。<br />{path ? "這套穿搭已同步你的臉孔。" : "選好搭配後，將模特臉孔換成你的樣貌。"}</p></div>
      {checking && <Spinner label="正在讀取已同步的穿搭" />}
      {generation.busy ? <div role="status"><Spinner label="正在同步照片臉孔" /><p>完成後會保存這套穿搭，重新整理可繼續查看。</p></div> : available && !path && <button className="btn btn-dark full" disabled={checking} onClick={() => {
        onStart(); setConsent(false); setReviewedFile(file); setConfirming(true); generation.setError("");
      }}><Sparkles size={16} />同步照片臉孔到這套穿搭</button>}
      {!available && <p className="studio-note">臉孔同步服務尚未啟用。</p>}
      <Link className="text-link" to="/model">更新我的照片 →</Link>
    </> : <><p>先在分身工作室上傳照片，這裡會自動連結同一張照片。</p><Link className="text-link" to="/model">上傳我的照片 →</Link></>}
    {(loadError || generation.error) && <ErrorBox message={loadError || generation.error} />}
    <p className="studio-note">換搭配後可同步新穿搭；已保存的結果會直接載入。臉孔預覽不代表個人身形或實際尺寸。</p>
    {confirming && <Modal title="同步你的照片臉孔" onClose={() => setConfirming(false)}>
      <p>使用已上傳的原始照片，將臉孔同步到目前這套穿搭，保留衣服、包包與示範站姿。</p>
      <div className="studio-identity-review"><PrivateImage path={source} alt="本次臉孔參考照片" /><img src={`/try-on/${reviewedFile}`} alt="本次同步的示範穿搭" /></div>
      <label className="checkbox-label"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>同意將這張照片傳送至 AI 服務，並同步一張穿搭圖。</span></label>
      <button className="btn btn-dark full" disabled={!consent || generation.busy || reviewedFile !== file} onClick={() => {
        setConfirming(false);
        void generation.submit("/api/studio/identity", { ...look, consent: true });
      }}>確認並同步這套穿搭</button>
    </Modal>}
  </section>;
  return { path, controls, busy: generation.busy };
}
