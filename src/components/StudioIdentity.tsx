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
  const { db, session, avatar, config } = useApp();
  const avatarPath = avatar?.front_path;
  const source = avatarPath?.startsWith(`${session?.user.id}/`) ? avatarPath : "";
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

  const controls = enabled && <section className="studio-identity" id="studio-identity" aria-label="我的分身試穿">
    <div className="studio-identity-heading"><Sparkles size={17} /><strong>{source ? "在自己的分身上，看看這套搭配。" : "先用預設模特，自由試搭。"}</strong></div>
    {source ? <>
      <div className="studio-identity-source"><PrivateImage path={source} alt="我的分身" /><p>{path ? "這套搭配的試穿預覽已準備好。" : "沿用你的分身與目前選好的整套商品，看看穿在自己身上的效果。"}</p></div>
      {checking && <Spinner label="正在準備試穿預覽…" />}
      {generation.busy ? <div role="status"><Spinner label="正在準備試穿預覽…" /></div> : available && !path && <button className="btn btn-dark full" disabled={checking} onClick={() => {
        onStart(); setConsent(false); setReviewedFile(file); setConfirming(true); generation.setError("");
      }}><Sparkles size={16} />用我的分身試穿</button>}
      {!available && <p className="studio-note">個人分身試穿暫時無法使用，你可以繼續用預設虛擬模特換搭配。</p>}
      <Link className="text-link" to="/model">查看我的分身</Link>
    </> : <><p>直接用預設虛擬模特選商品、換搭配，查看整套效果，不需要上傳照片。也可以選擇建立自己的分身。</p><Link className="text-link" to="/model">建立我的分身</Link></>}
    {(loadError || generation.error) && <ErrorBox message={loadError || generation.error} />}
    <p className="studio-note">試穿預覽供搭配參考，實際尺寸請對照商品尺碼表。</p>
    {confirming && <Modal title="用我的分身試穿" onClose={() => setConfirming(false)}>
      <p>使用已建立的分身，試穿目前選好的整套搭配。請確認以下分身與商品。</p>
      <div className="studio-identity-review"><PrivateImage path={source} alt="本次試穿的分身" /><img src={`/try-on/${reviewedFile}`} alt="本次選好的整套搭配" /></div>
      <label className="checkbox-label"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>同意將分身圖片（可能包含我的照片樣貌）及這套搭配傳送至 AI 服務，製作一張試穿預覽。</span></label>
      <button className="btn btn-dark full" disabled={!consent || generation.busy || reviewedFile !== file} onClick={() => {
        setConfirming(false);
        void generation.submit("/api/studio/identity", { ...look, consent: true });
      }}>確認並試穿這套搭配</button>
    </Modal>}
  </section>;
  return { path, controls, busy: generation.busy };
}
