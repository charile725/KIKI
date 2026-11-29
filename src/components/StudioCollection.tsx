import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { studioLooks, studioFile, studioLink } from "../../shared/studio";
import "../pages/TryOn.css";

export default function StudioCollection() {
  return (
    <section className="studio-collection" aria-label="KIKI 虛擬試穿體驗系列">
      <div>
        <span className="eyebrow">KIKI / TRY BEFORE YOU CHOOSE</span>
        <h2>把喜歡的風格，搭在一起。</h2>
        <p>9 件展示單品 · 18 套預覽 · 示範模特兒換裝</p>
        <Link className="text-link" to="/try-on">
          觀看免費示範穿搭 <ArrowUpRight size={14} />
        </Link>
      </div>
      <div className="studio-collection-looks">
        {studioLooks.map((look) => (
          <Link
            key={look.name}
            to={studioLink(look)}
            aria-label={`試穿${look.name}`}
          >
            <img
              src={`/try-on/${studioFile(look)}`}
              alt={look.name}
              loading="lazy"
            />
            <span>{look.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
