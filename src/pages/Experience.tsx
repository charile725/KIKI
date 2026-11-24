import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  ImagePlus,
  Play,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  DEMO_MODEL,
  experienceFrame,
  EXPERIENCE_DURATION,
  modelPhotos,
} from "../../shared/experience";
import TryOnPage from "./TryOn";
import "./Experience.css";

type Phase = "register" | "photos" | "generating" | "ready";
type PhotoId = (typeof modelPhotos)[number]["id"];
declare global {
  interface Window {
    KIKI_EXPERIENCE_READY?: Promise<unknown>;
    KIKI_EXPERIENCE?: {
      renderAt: (time: number) => Promise<ReturnType<typeof experienceFrame>>;
      getState: () => ReturnType<typeof experienceFrame>;
    };
  }
}
const steps = ["註冊與登入", "上傳照片", "建立模特兒", "開始穿搭"];
const cursorActions = [
  { at: 1400, target: "[data-film-target=name]" },
  { at: 2800, target: "[data-film-target=email]" },
  { at: 4300, target: "[data-film-target=password]" },
  { at: 6500, target: "[data-film-target=register]" },
  { at: 9000, target: "[data-film-target=front]" },
  { at: 11000, target: "[data-film-target=side]" },
  { at: 13000, target: "[data-film-target=back]" },
  { at: 14600, target: "[data-film-target=generate]" },
  { at: 25300, target: "[data-film-target=enter]" },
  { at: 29800, target: "[data-film-target=agent-open]" },
  { at: 32000, target: ".studio-agent-form input" },
  { at: 36000, target: "[data-film-target=agent-send]" },
];
function drawCursor(time: number) {
  const cursor = document.querySelector<HTMLElement>(".experience-cursor");
  const ripple = document.querySelector<HTMLElement>(".experience-click");
  if (!cursor || !ripple) return;
  function point(selector?: string) {
    const rect = selector
      ? document.querySelector(selector)?.getBoundingClientRect()
      : null;
    return rect
      ? { x: rect.left + rect.width * 0.65, y: rect.top + rect.height * 0.6 }
      : { x: 1360, y: 800 };
  }
  const last = [...cursorActions].reverse().find((action) => action.at <= time);
  const next = cursorActions.find((action) => action.at > time);
  let position = point(last?.target);
  if (next && next.at - time < 650) {
    const to = point(next.target),
      p = 1 - (next.at - time) / 650,
      ease = p * p * (3 - 2 * p);
    position = {
      x: position.x + (to.x - position.x) * ease,
      y: position.y + (to.y - position.y) * ease,
    };
  }
  cursor.style.transform = `translate(${position.x}px,${position.y}px)`;
  const age = last ? time - last.at : 1000;
  ripple.hidden = age > 550;
  if (age <= 550) {
    ripple.style.transform = `translate(${position.x}px,${position.y}px) scale(${0.3 + age / 550})`;
    ripple.style.opacity = String(1 - age / 550);
  }
}
export default function ExperiencePage() {
  const [params] = useSearchParams();
  const capture = params.has("capture"),
    film = capture || params.has("film");
  const navigate = useNavigate();
  const [time, setTime] = useState(0);
  const timeRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("register");
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [photos, setPhotos] = useState<Partial<Record<PhotoId, boolean>>>({});
  const [generation, setGeneration] = useState(0),
    [error, setError] = useState("");
  const [checking, setChecking] = useState<PhotoId | null>(null);
  const live = useRef(true);
  const generationStart = useRef(0);
  const frame = experienceFrame(time);
  const currentPhase = film ? frame.phase : phase;
  const currentCount = film ? frame.photoCount : Object.keys(photos).length;
  const currentGeneration = film ? frame.generation : generation;
  const currentStep =
    currentPhase === "register"
      ? 0
      : currentPhase === "photos"
        ? 1
        : currentPhase === "generating"
          ? 2
          : 3;
  timeRef.current = time;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (phase !== "generating" || film) return;
    generationStart.current = performance.now();
    const timer = setInterval(() => {
      const value = Math.min(
        100,
        Math.floor((performance.now() - generationStart.current) / 45),
      );
      setGeneration(value);
      if (value >= 100) {
        clearInterval(timer);
        setPhase("ready");
      }
    }, 80);
    return () => clearInterval(timer);
  }, [phase, film]);
  useEffect(() => {
    if (!film) return;
    const preload = [
      ...modelPhotos.map((photo) => photo.src),
      "/try-on/T01_S01_00.jpg",
    ].map((src) => {
      const image = new Image();
      image.src = src;
      return image.decode();
    });
    window.KIKI_EXPERIENCE_READY = Promise.all(preload);
    const bridge = {
      async renderAt(value: number) {
        const at = Math.max(
          0,
          Math.min(EXPERIENCE_DURATION - 1, Number(value) || 0),
        );
        flushSync(() => setTime(at));
        await Promise.all([...document.images].map((image) => image.decode()));
        drawCursor(at);
        return experienceFrame(at);
      },
      getState: () => experienceFrame(timeRef.current),
    };
    window.KIKI_EXPERIENCE = bridge;
    return () => {
      if (window.KIKI_EXPERIENCE === bridge) {
        delete window.KIKI_EXPERIENCE;
        delete window.KIKI_EXPERIENCE_READY;
      }
    };
  }, [film]);
  useEffect(() => {
    if (!film || capture) return;
    let animation = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const at = Math.min(EXPERIENCE_DURATION - 1, now - start);
      setTime(at);
      if (at < EXPERIENCE_DURATION - 1) animation = requestAnimationFrame(tick);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [film, capture]);
  useEffect(() => {
    if (film) drawCursor(time);
  }, [film, time]);
  async function upload(event: ChangeEvent<HTMLInputElement>, id: PhotoId) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (
      file.size > 10 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      setError("請選擇 10 MB 以下的 JPG、PNG 或 WebP 圖片。");
      return;
    }
    setChecking(id);
    setError("");
    try {
      const source = modelPhotos.find((photo) => photo.id === id)!;
      const response = await fetch(source.src);
      if (!response.ok) throw new Error("示範照片讀取失敗，請稍後重試。");
      const hash = async (bytes: ArrayBuffer) =>
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        ).join(",");
      const [actual, expected] = await Promise.all([
        hash(await file.arrayBuffer()),
        hash(await response.arrayBuffer()),
      ]);
      if (actual !== expected)
        throw new Error(
          "目前體驗只支援 Kiki 示範模特兒。請下載這個角度的示範原圖再上傳，或直接按「使用這張照片」。",
        );
      if (live.current) setPhotos((old) => ({ ...old, [id]: true }));
    } catch (reason) {
      if (live.current)
        setError(
          reason instanceof Error
            ? reason.message
            : "照片讀取失敗，請再試一次。",
        );
    } finally {
      if (live.current) setChecking(null);
    }
  }
  function register(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!email.includes("@") || password.length < 6) {
      setError("請填寫 Email 與至少六字元的密碼。");
      return;
    }
    setPassword("");
    setPhase("photos");
  }
  function enter() {
    try {
      sessionStorage.setItem(
        "kiki-demo-model-v1",
        JSON.stringify({
          ready: true,
          model: "kiki",
          photos: ["front", "side", "back"],
        }),
      );
    } catch {
      /* Storage is optional for this public demonstration. */
    }
    navigate("/try-on?model=kiki");
  }
  return (
    <div
      className={film ? "experience-film" : "experience-manual"}
      data-phase={currentPhase}
    >
      {currentPhase === "studio" ? (
        <TryOnPage filmTime={time - 26000} />
      ) : (
        <div className="page experience-page">
          <div className="experience-top">
            <div>
              <span className="eyebrow">KIKI / FROM YOU TO YOUR LOOK</span>
              <h1>把風格，穿成自己的樣子。</h1>
            </div>
            {!film && (
              <Link to="/experience?film=1" className="experience-play">
                <Play size={16} />
                播放完整流程示範
              </Link>
            )}
          </div>
          <ol className="experience-steps">
            {steps.map((step, index) => (
              <li
                key={step}
                className={
                  currentStep === index
                    ? "active"
                    : currentStep > index
                      ? "done"
                      : ""
                }
              >
                <span>
                  {currentStep > index ? <Check size={16} /> : index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          <p className="experience-demo-label">
            <ShieldCheck size={15} />
            示範流程 · 使用固定 Kiki 模特兒，不會建立真實帳號或送出私人照片。
          </p>
          {error && (
            <div className="experience-error" role="alert">
              {error}
            </div>
          )}
          {currentPhase === "register" && (
            <div className="experience-register">
              <div className="experience-editorial">
                <img
                  src="/demo-model/front.jpg"
                  alt="Kiki 示範模特兒正面全身"
                />
                <div>
                  <span>YOUR STYLE STARTS WITH YOU.</span>
                  <h2>
                    每一種可能，
                    <br />
                    都從你開始。
                  </h2>
                </div>
              </div>
              <form className="experience-form" onSubmit={register}>
                <span className="eyebrow">LET'S GET TO KNOW YOU</span>
                <h2>第一次見面，先認識你。</h2>
                <p>建立示範帳號，接著用三張照片開啟你的虛擬試穿間。</p>
                <label>
                  怎麼稱呼你
                  <input
                    data-film-target="name"
                    value={
                      film
                        ? time > 1400
                          ? "Kiki".slice(0, Math.floor((time - 1400) / 180))
                          : ""
                        : name
                    }
                    onChange={(e) => setName(e.target.value)}
                    readOnly={film}
                    placeholder="你的暱稱"
                    autoComplete="off"
                  />
                </label>
                <label>
                  Email
                  <input
                    data-film-target="email"
                    type="email"
                    value={
                      film
                        ? time > 2800
                          ? "kiki.demo@example.com".slice(
                              0,
                              Math.floor((time - 2800) / 65),
                            )
                          : ""
                        : email
                    }
                    onChange={(e) => setEmail(e.target.value)}
                    readOnly={film}
                    placeholder="you@example.com"
                    required
                    autoComplete="off"
                  />
                </label>
                <label>
                  密碼
                  <input
                    data-film-target="password"
                    type="password"
                    value={
                      film
                        ? time > 4300
                          ? "demoonly".slice(0, Math.floor((time - 4300) / 130))
                          : ""
                        : password
                    }
                    onChange={(e) => setPassword(e.target.value)}
                    readOnly={film}
                    placeholder="至少六個字元"
                    minLength={6}
                    required
                    autoComplete="new-password"
                  />
                </label>
                <button
                  className="btn btn-dark"
                  data-film-target="register"
                  type="submit"
                >
                  註冊並開始體驗
                </button>
                <small>
                  示範帳號僅用於這次流程；真實會員請使用原本登入入口。
                </small>
                <Link to="/auth">已有正式帳號？登入 KIKI</Link>
              </form>
            </div>
          )}
          {currentPhase === "photos" && (
            <section className="experience-photos">
              <div className="experience-section-title">
                <div>
                  <span className="eyebrow">THREE ANGLES. ONE YOU.</span>
                  <h2>讓模特兒，更接近你。</h2>
                  <p>準備正面、側面與背面全身照，頭頂與鞋子都要完整入鏡。</p>
                </div>
                <strong>
                  {currentCount}
                  <small> / 3 張照片</small>
                </strong>
              </div>
              <div className="experience-photo-grid">
                {modelPhotos.map((photo, index) => {
                  const chosen = film
                    ? currentCount > index
                    : !!photos[photo.id];
                  return (
                    <article
                      key={photo.id}
                      className={chosen ? "selected" : ""}
                    >
                      <div className="experience-photo-preview">
                        <img src={photo.src} alt={`示範${photo.name}`} />
                        {chosen && (
                          <span>
                            <CheckCircle2 size={16} />
                            已上傳
                          </span>
                        )}
                        <strong>{photo.name}</strong>
                      </div>
                      <button
                        type="button"
                        data-film-target={photo.id}
                        onClick={() => {
                          setPhotos((old) => ({ ...old, [photo.id]: true }));
                          setError("");
                        }}
                      >
                        <ImagePlus size={16} />
                        {chosen ? "已使用這張照片" : "使用這張照片"}
                      </button>
                      <label className="experience-upload">
                        <Upload size={14} />
                        {checking === photo.id ? "核對照片中…" : "從裝置上傳"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={checking !== null || film}
                          aria-label={`上傳${photo.name}`}
                          onChange={(e) => void upload(e, photo.id)}
                        />
                      </label>
                      <a href={photo.src} download={`kiki-${photo.id}.jpg`}>
                        下載示範原圖
                      </a>
                    </article>
                  );
                })}
              </div>
              <div className="experience-photo-footer">
                <p>
                  這個體驗版只支援上方這位模特兒；可直接使用三張示範照，或下載原圖後自行上傳。
                </p>
                <button
                  className="btn btn-dark"
                  disabled={currentCount !== 3 || checking !== null}
                  data-film-target="generate"
                  onClick={() => {
                    setGeneration(0);
                    setPhase("generating");
                  }}
                >
                  <ScanLine size={18} />
                  建立我的虛擬模特兒
                </button>
              </div>
            </section>
          )}
          {currentPhase === "generating" && (
            <section className="experience-generating">
              <div className="experience-scan-model">
                <img
                  src="/demo-model/front.jpg"
                  alt="正在建立的 Kiki 示範模特兒"
                />
                <div
                  className="experience-scan-beam"
                  style={{ top: `${10 + currentGeneration * 0.8}%` }}
                />
              </div>
              <div>
                <span className="eyebrow">MEET YOUR DIGITAL SELF</span>
                <h2>你的模特兒，正在準備好。</h2>
                <p>整理三個角度的示範資料，帶出專屬穿搭預覽。</p>
                <div className="experience-progress-number">
                  {currentGeneration}
                  <small>%</small>
                </div>
                <div
                  className="experience-progress"
                  role="progressbar"
                  aria-label="建立模特兒進度"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={currentGeneration}
                >
                  <i style={{ width: `${currentGeneration}%` }} />
                </div>
                <ul>
                  <li>
                    <Check size={16} />3 張照片已準備
                  </li>
                  <li>
                    <Check size={16} />
                    示範模特兒資料已就緒
                  </li>
                  <li>
                    <Sparkles size={16} />
                    準備換裝預覽
                  </li>
                </ul>
                <small>固定示範結果，不是即時建模或照片量測。</small>
              </div>
            </section>
          )}
          {currentPhase === "ready" && (
            <section className="experience-ready">
              <div className="experience-ready-model">
                <img
                  src="/try-on/T01_S01_00.jpg"
                  alt="已完成的 Kiki 虛擬模特兒"
                />
                <span>KIKI / YOUR DIGITAL SELF</span>
              </div>
              <div>
                <span className="experience-ready-badge">
                  <CheckCircle2 size={18} />
                  你的模特兒準備好了
                </span>
                <h2>你好，{film ? "Kiki" : name.trim() || "Kiki"}。</h2>
                <p>從現在開始，把喜歡的穿搭，一件一件試上身。</p>
                <div className="experience-body-data">
                  {[
                    ["身高", DEMO_MODEL.height, "cm"],
                    ["肩寬", DEMO_MODEL.shoulder, "cm"],
                    ["胸圍", DEMO_MODEL.chest, "cm"],
                    ["腰圍", DEMO_MODEL.waist, "cm"],
                    ["臀圍", DEMO_MODEL.hip, "cm"],
                  ].map(([label, value, unit]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <strong>
                        {value}
                        <em>{unit}</em>
                      </strong>
                    </div>
                  ))}
                </div>
                <p className="experience-data-note">
                  固定示範身形資料，非由照片量測。
                </p>
                <button
                  data-film-target="enter"
                  className="btn btn-dark"
                  onClick={enter}
                >
                  進入我的試穿間
                </button>
              </div>
            </section>
          )}
        </div>
      )}
      {film && (
        <>
          <div className="experience-film-caption">
            <span>完整使用流程 · 預設情境示範</span>
            <strong>
              {time < 7000
                ? "01 / 註冊，開始你的風格旅程"
                : time < 15000
                  ? "02 / 上傳同一模特兒的三視圖"
                  : time < 21000
                    ? "03 / 建立虛擬模特兒"
                    : time < 26000
                      ? "04 / 模特兒與身形數字已就緒"
                      : time < 30000
                        ? "05 / 進入 KIKI 虛擬試穿間"
                        : time < 37500
                          ? "06 / 告訴 AI：幫我搭約會的氣質套裝"
                          : time < 42500
                            ? "07 / 助理依序換上整套穿搭"
                            : "你的模特兒，你的下一套喜歡。"}
            </strong>
            <i>
              <b style={{ width: `${(time / EXPERIENCE_DURATION) * 100}%` }} />
            </i>
          </div>
          <div className="experience-cursor" aria-hidden="true">
            <svg viewBox="0 0 28 32">
              <path
                d="M2 2 23 20 14 21 10 30Z"
                fill="white"
                stroke="#293927"
                strokeWidth="2"
              />
            </svg>
          </div>
          <div className="experience-click" hidden aria-hidden="true" />
        </>
      )}
    </div>
  );
}
