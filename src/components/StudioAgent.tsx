import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import {
  DEMO_PROMPT,
  recommendStudio,
  type StudioRecommendation,
} from "../../shared/experience";
import { studioItems, studioMoney, type StudioLook } from "../../shared/studio";
import "./StudioAgent.css";

export interface AgentScript {
  input: string;
  thinking: boolean;
  sent: boolean;
  reply: boolean;
}
interface Message {
  role: "user" | "assistant";
  text: string;
  recommendation?: StudioRecommendation;
}
export default function StudioAgent({
  open,
  onClose,
  onApply,
  disabled,
  script,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (look: StudioLook) => void;
  disabled: boolean;
  script?: AgentScript;
}) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (open && !script) field.current?.focus();
  }, [open, script]);
  useEffect(() => {
    if (!open || script) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open, script, onClose]);
  useEffect(() => {
    if (!script) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, thinking, script]);
  if (!open) return null;
  function submit(event?: FormEvent, value = input) {
    event?.preventDefault();
    if (disabled || thinking || !value.trim() || script) return;
    const prompt = value.trim();
    setMessages((old) => [...old, { role: "user", text: prompt }]);
    setInput("");
    setThinking(true);
    timer.current = setTimeout(() => {
      const recommendation = recommendStudio(prompt);
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text:
            recommendation?.reason ||
            "我可以用這裡的 9 件單品，幫你搭約會、通勤或週末造型。想試哪一種？這個體驗版只會套用有現成試穿圖的搭配。",
          recommendation: recommendation || undefined,
        },
      ]);
      setThinking(false);
      if (recommendation) onApply(recommendation.look);
    }, 700);
  }
  const visible: Message[] = script
    ? [
        ...(script.sent ? [{ role: "user" as const, text: DEMO_PROMPT }] : []),
        ...(script.reply
          ? [
              {
                role: "assistant" as const,
                text: recommendStudio(DEMO_PROMPT)!.reason,
                recommendation: recommendStudio(DEMO_PROMPT)!,
              },
            ]
          : []),
      ]
    : messages;
  return (
    <section
      className="studio-agent-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="studio-agent-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header>
        <span className="studio-agent-avatar">
          <Sparkles size={21} />
        </span>
        <div>
          <h2 id="studio-agent-title">衣拍即合 穿搭助理</h2>
          <p>示範模式 · 幫你搭好，也幫你換上</p>
        </div>
        <button onClick={onClose} aria-label="關閉 AI 穿搭助理">
          <X size={19} />
        </button>
      </header>
      <div
        className="studio-agent-log"
        ref={log}
        role="log"
        aria-live={script ? "off" : "polite"}
      >
        <div className="studio-agent-message assistant">
          <MessageCircle size={17} />
          <p>今天想穿出什麼感覺？告訴我場合，我幫你把整套搭起來。</p>
        </div>
        {visible.map((message, index) => (
          <div className={`studio-agent-message ${message.role}`} key={index}>
            <p>{message.text}</p>
            {message.recommendation && (
              <div className="studio-agent-result">
                <strong>{message.recommendation.title}</strong>
                <div>
                  {studioItems
                    .filter((i) =>
                      Object.values(message.recommendation!.look).includes(
                        i.id,
                      ),
                    )
                    .map((item) => (
                      <span key={item.id}>
                        <img src={`/try-on/${item.id}.jpg`} alt={item.name} />
                        <small>{item.name}</small>
                      </span>
                    ))}
                </div>
                <span>
                  {studioMoney(
                    studioItems
                      .filter((i) =>
                        Object.values(message.recommendation!.look).includes(
                          i.id,
                        ),
                      )
                      .reduce((sum, item) => sum + item.price, 0),
                  )}{" "}
                  · 展示價格
                </span>
                <button
                  disabled={disabled || !!script}
                  onClick={() => onApply(message.recommendation!.look)}
                >
                  重新套用這套穿搭
                </button>
              </div>
            )}
          </div>
        ))}
        {(script?.thinking || thinking) && (
          <p className="studio-agent-thinking" role="status">
            <Sparkles size={15} />
            正在幫你挑選搭配…
          </p>
        )}
      </div>
      {!script && messages.length === 0 && (
        <div className="studio-agent-prompts">
          {[
            "幫我搭一套適合約會的氣質套裝",
            "週末想穿得輕鬆自然",
            "上班需要俐落一點",
          ].map((prompt) => (
            <button
              key={prompt}
              disabled={disabled || thinking}
              onClick={() => submit(undefined, prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}
      <form className="studio-agent-form" onSubmit={submit}>
        <input
          ref={field}
          value={script ? script.input : input}
          readOnly={!!script}
          onChange={(e) => setInput(e.target.value)}
          aria-label="告訴 AI 助理你的穿搭需求"
          placeholder="例如：適合約會的氣質套裝…"
          maxLength={300}
          disabled={disabled || thinking}
        />
        <button
          aria-label="送出試穿需求"
          data-film-target="agent-send"
          disabled={
            disabled || thinking || !(script ? script.input : input).trim()
          }
        >
          <Send size={18} />
        </button>
      </form>
    </section>
  );
}
