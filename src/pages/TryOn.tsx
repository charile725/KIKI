import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  Play,
  RotateCcw,
  Search,
  ShoppingBag,
  Square,
  X,
} from "lucide-react";
import {
  studioItems,
  studioLooks,
  studioImages,
  studioFile,
  studioMoney,
  initialStudioLook,
  validStudioLook,
  type StudioCategory,
  type StudioLook,
} from "../../shared/studio";
import { useApp } from "../context";
import "./TryOn.css";

type Change = {
  from: StudioLook;
  to: StudioLook;
  kind: StudioCategory | "full";
  start: number;
};
const categories = { top: "上衣", skirt: "裙子", bag: "包包" };
const demo = [
  { at: 2000, look: { top: "T01", skirt: "S02", bag: "00" }, kind: "skirt" },
  { at: 4000, look: { top: "T02", skirt: "S02", bag: "00" }, kind: "top" },
  { at: 6000, look: { top: "T02", skirt: "S02", bag: "B01" }, kind: "bag" },
  { at: 8000, look: { top: "T02", skirt: "S02", bag: "B02" }, kind: "bag" },
  { at: 10000, look: { top: "T03", skirt: "S03", bag: "B03" }, kind: "full" },
  { at: 12000, look: { top: "T03", skirt: "S03", bag: "B01" }, kind: "bag" },
] as const;
function reveal(kind: Change["kind"], p: number) {
  const rects = {
    top: [22, 17, 78, 42],
    skirt: [22, 35, 78, 82],
    bag: [4, 44, 38, 84],
    full: [0, 0, 100, 100],
  };
  let [left, top, right, bottom] = rects[kind];
  const smooth = (n: number) => n * n * (3 - 2 * n);
  if (p < 0.78) bottom = top + (bottom - top) * smooth(p / 0.78);
  else {
    const rest = smooth((p - 0.78) / 0.22);
    left *= 1 - rest;
    top *= 1 - rest;
    right += (100 - right) * rest;
    bottom += (100 - bottom) * rest;
  }
  return {
    clipPath: `polygon(${left}% ${top}%, ${right}% ${top}%, ${right}% ${bottom}%, ${left}% ${bottom}%)`,
    left,
    right,
    bottom,
  };
}
export default function TryOnPage() {
  const { avatar } = useApp();
  const [params, setParams] = useSearchParams();
  const requested = {
    top: params.get("top") || "T01",
    skirt: params.get("skirt") || "S01",
    bag: params.get("bag") || "00",
  };
  const look = validStudioLook(requested) ? requested : initialStudioLook;
  const [category, setCategory] = useState<StudioCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [assetState, setAssetState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [change, setChange] = useState<Change | null>(null);
  const [progress, setProgress] = useState(1);
  const [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const shop = useRef<HTMLButtonElement>(null);
  const lookRef = useRef(look);
  const updateRef = useRef<(next: StudioLook, kind: Change["kind"]) => void>(
    () => {},
  );
  lookRef.current = look;
  useEffect(() => {
    let live = true;
    setAssetState("loading");
    Promise.all(
      studioImages.map((file) => {
        const img = new Image();
        img.src = `/try-on/${file}`;
        return img.decode();
      }),
    )
      .then(() => {
        if (live) setAssetState("ready");
      })
      .catch(() => {
        if (live) setAssetState("error");
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!change) return;
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - change.start) / 850);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(tick);
      else setChange(null);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [change]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  function update(next: StudioLook, kind: Change["kind"]) {
    if (!validStudioLook(next)) return;
    const previous = lookRef.current;
    if (studioFile(previous) !== studioFile(next) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(0);
      setChange({ from: previous, to: next, kind, start: performance.now() });
    } else setChange(null);
    setParams(
      { top: next.top, skirt: next.skirt, bag: next.bag },
      { replace: true },
    );
    setNotice("");
  }
  updateRef.current = update;
  useEffect(() => {
    if (!playing) return;
    const timers = demo.map((action) =>
      setTimeout(() => updateRef.current(action.look, action.kind), action.at),
    );
    timers.push(
      setTimeout(() => {
        dialog.current?.showModal();
      }, 14000),
    );
    timers.push(setTimeout(() => setPlaying(false), 16000));
    const stop = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", stop);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [playing]);
  function choose(id: string) {
    setPlaying(false);
    const item = studioItems.find((i) => i.id === id)!;
    const next = {
      ...look,
      [item.category]: item.category === "bag" && look.bag === id ? "00" : id,
    };
    if (item.category !== "bag") next.bag = "00";
    if (!validStudioLook(next)) {
      setNotice("這個包包可搭配下方三套完整穿搭。先選一套，再換成喜歡的包包。");
      return;
    }
    update(next, item.category);
  }
  const selected = studioItems.filter((item) =>
    [look.top, look.skirt, look.bag].includes(item.id),
  );
  const total = selected.reduce((sum, item) => sum + item.price, 0);
  const file = studioFile(look);
  const activeChange = change && studioFile(change.to) === file ? change : null;
  const mask = activeChange ? reveal(activeChange.kind, progress) : null;
  const filtered = studioItems.filter(
    (item) =>
      (category === "all" || item.category === category) &&
      `${item.name} ${item.detail}`.includes(search.trim()),
  );
  const summary = (
    <>
      {selected.map((item) => (
        <div className="studio-look-row" key={item.id}>
          <img src={`/try-on/${item.id}.jpg`} alt="" />
          <div>
            <strong>{item.name}</strong>
            <small>KIKI STUDIO · {categories[item.category]}</small>
          </div>
          <span>{studioMoney(item.price)}</span>
        </div>
      ))}
    </>
  );
  return (
    <div className="page tryon-page">
      <header className="studio-heading">
        <div>
          <span className="eyebrow">KIKI / THE INTERACTIVE EDIT</span>
          <h1>你的風格，現在試穿。</h1>
          <p>先選喜歡的單品，再看看它們一起穿上的樣子。</p>
        </div>
        <Link className="text-link" to={avatar ? "/products" : "/avatar"}>
          {avatar ? "使用我的分身試穿" : "建立我的照片分身"}
          <ArrowUpRight size={16} />
        </Link>
      </header>
      <div className="studio-mode">
        <span>
          <i className="status-dot" />
          虛擬試穿間 · 示範模特兒
        </span>
        <p>以預先生成的穿搭圖探索款式；個人照片試穿請進入分身工作室。</p>
      </div>
      <div className="studio-layout">
        <section className="studio-selection" aria-label="試穿單品">
          <div className="studio-section-title">
            <h2>找到今天的靈感</h2>
            <span>09 PIECES</span>
          </div>
          <label className="studio-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋單品或材質"
              aria-label="搜尋試穿單品"
            />
          </label>
          <div className="studio-tabs" aria-label="試穿分類">
            {(["all", "top", "skirt", "bag"] as const).map((c) => (
              <button
                key={c}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c === "all" ? "全部" : categories[c]}
              </button>
            ))}
          </div>
          {(["top", "skirt", "bag"] as const).map((c) => {
            const items = filtered.filter((item) => item.category === c);
            return (
              items.length > 0 && (
                <section className="studio-category" key={c}>
                  <h3>{categories[c]}</h3>
                  <div className="studio-products">
                    {items.map((item) => {
                      const worn = selected.includes(item);
                      return (
                        <button
                          key={item.id}
                          disabled={assetState !== "ready"}
                          className={`studio-product${worn ? " worn" : ""}`}
                          aria-label={`試穿${item.name}`}
                          aria-pressed={worn}
                          onClick={() => choose(item.id)}
                        >
                          <div className="studio-product-photo">
                            <img
                              src={`/try-on/${item.id}.jpg`}
                              alt={item.detail}
                            />
                            {worn && <span>WEARING</span>}
                          </div>
                          <strong>{item.name}</strong>
                          <small>{studioMoney(item.price)}</small>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )
            );
          })}
          {filtered.length === 0 && (
            <p className="studio-note">沒有找到單品，試試別的關鍵字。</p>
          )}
        </section>
        <section className="studio-center" aria-label="模特兒穿搭預覽">
          <div className="studio-stage-caption" aria-live="polite">
            {activeChange
              ? `正在試穿 · ${activeChange.kind === "full" ? "完整穿搭" : categories[activeChange.kind]}`
              : "YOUR EVERYDAY, REIMAGINED."}
          </div>
          <div className="studio-stage" aria-busy={assetState === "loading"}>
            <div className="studio-model-frame" data-outfit={file}>
              {studioImages.map((name) => {
                const overlay = name === file;
                const base =
                  activeChange && name === studioFile(activeChange.from);
                return (
                  <img
                    key={name}
                    src={`/try-on/${name}`}
                    alt={
                      overlay
                        ? `KIKI 示範模特兒：${selected.map((i) => i.name).join("、")}`
                        : ""
                    }
                    aria-hidden={!overlay}
                    className="studio-outfit"
                    style={{
                      opacity: overlay || base ? 1 : 0,
                      zIndex: overlay ? 2 : 1,
                      clipPath: overlay && mask ? mask.clipPath : undefined,
                    }}
                  />
                );
              })}
              {mask && (
                <div
                  className="studio-scan"
                  style={{
                    left: `${mask.left}%`,
                    width: `${mask.right - mask.left}%`,
                    top: `${mask.bottom}%`,
                    opacity: progress > 0.78 ? (1 - progress) / 0.22 : 1,
                  }}
                />
              )}
            </div>
            <div className="studio-thumbs">
              {selected.map((item) => (
                <button
                  key={item.id}
                  aria-label={
                    item.category === "bag" ? "移除包包" : `查看${item.name}`
                  }
                  onClick={() =>
                    item.category === "bag"
                      ? choose(item.id)
                      : setCategory(item.category)
                  }
                  disabled={assetState !== "ready"}
                >
                  <img src={`/try-on/${item.id}.jpg`} alt={item.name} />
                  {item.category === "bag" && <X size={10} />}
                </button>
              ))}
            </div>
            {assetState !== "ready" && (
              <div
                className="studio-loading"
                role={assetState === "error" ? "alert" : "status"}
              >
                <strong>
                  {assetState === "loading"
                    ? "正在準備你的試穿間…"
                    : "穿搭圖載入失敗"}
                </strong>
                {assetState === "error" && (
                  <button
                    className="btn btn-dark"
                    onClick={() => setAttempt((a) => a + 1)}
                  >
                    重新載入
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="studio-stage-actions">
            <button
              disabled={assetState !== "ready"}
              onClick={() => {
                if (playing) setPlaying(false);
                else {
                  setSearch("");
                  setCategory("all");
                  update(initialStudioLook, "full");
                  setPlaying(true);
                }
              }}
            >
              {playing ? <Square size={14} /> : <Play size={14} />}
              {playing ? "停止示範" : "看 16 秒換裝示範"}
            </button>
            <button
              disabled={assetState !== "ready"}
              onClick={() => {
                setPlaying(false);
                update(initialStudioLook, "full");
              }}
            >
              <RotateCcw size={14} />
              重設穿搭
            </button>
          </div>
          <p className="studio-note">
            AI 款式試穿預覽 · 不代表個人身形或實際尺碼效果
          </p>
        </section>
        <aside className="studio-details">
          <div className="studio-section-title">
            <h2>你的穿搭</h2>
            <ShoppingBag size={18} />
          </div>
          {summary}
          {look.bag === "00" && (
            <p className="studio-bag-hint">＋ 選一套完整穿搭，再加上包包。</p>
          )}
          <div className="studio-total">
            <span>穿搭總價</span>
            <strong data-testid="studio-total">{studioMoney(total)}</strong>
          </div>
          <div className="studio-character">
            <h3>Style & Details</h3>
            {[
              [
                "上身輪廓",
                look.top === "T02" ? "寬版・輕鬆" : "俐落・貼近線條",
                look.top === "T02" ? 85 : 55,
              ],
              [
                "裙身線條",
                look.skirt === "S02"
                  ? "自然 A 字"
                  : look.skirt === "S03"
                    ? "柔和垂墜"
                    : "簡潔直筒",
                look.skirt === "S02" ? 85 : 60,
              ],
              [
                "配件層次",
                look.bag === "00" ? "輕簡日常" : "完整搭配",
                look.bag === "00" ? 40 : 90,
              ],
            ].map(([name, text, width]) => (
              <div key={name}>
                <span>{name}</span>
                <i>
                  <b style={{ width: `${width}%` }} />
                </i>
                <small>{text}</small>
              </div>
            ))}
            <p>依展示款式描述，非身形評分或合身度測量。</p>
          </div>
          <button
            ref={shop}
            disabled={assetState !== "ready"}
            className="btn btn-dark studio-shop"
            onClick={() => {
              setPlaying(false);
              dialog.current?.showModal();
            }}
          >
            查看這套穿搭
            <ArrowUpRight size={17} />
          </button>
          <div className="studio-complete">
            <div className="studio-section-title">
              <h3>一鍵換整套</h3>
              <span>COMPLETE LOOKS</span>
            </div>
            <div>
              {studioLooks.map((complete) => (
                <button
                  disabled={assetState !== "ready"}
                  key={complete.name}
                  aria-label={`換上${complete.name}`}
                  aria-pressed={file === studioFile(complete)}
                  onClick={() => {
                    setPlaying(false);
                    update(complete, "full");
                  }}
                >
                  <img src={`/try-on/${studioFile(complete)}`} alt="" />
                  <span>{complete.name}</span>
                  {file === studioFile(complete) && <Check size={12} />}
                </button>
              ))}
            </div>
          </div>
          <Link className="text-link studio-explore" to="/products">
            探索更多 KIKI 商品
            <ArrowUpRight size={14} />
          </Link>
        </aside>
      </div>
      {notice && (
        <div className="studio-notice" role="status">
          {notice}
          <button aria-label="關閉提示" onClick={() => setNotice("")}>
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        className="studio-dialog"
        ref={dialog}
        aria-labelledby="studio-dialog-title"
        onClose={() => {
          setPlaying(false);
          shop.current?.focus();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <button
          className="studio-dialog-close"
          aria-label="關閉穿搭清單"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <span className="eyebrow">KIKI / YOUR LOOK</span>
        <h2 id="studio-dialog-title">把喜歡的搭配記下來。</h2>
        <img
          className="studio-dialog-preview"
          src={`/try-on/${file}`}
          alt="目前的整套穿搭"
        />
        <div>
          {summary}
          <div className="studio-total">
            <span>展示總價</span>
            <strong>{studioMoney(total)}</strong>
          </div>
          <p className="studio-note">
            此為試穿體驗系列與展示價格，尚未提供結帳。網址會保留目前搭配，可複製網址下次繼續看。
          </p>
          <Link className="btn btn-dark" to="/products">
            繼續探索商品
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </dialog>
    </div>
  );
}
