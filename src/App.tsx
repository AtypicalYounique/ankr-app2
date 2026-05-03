import { useMemo, useState, useRef } from "react";
import "./styles.css";
import { BRAND } from "./brand";

const TITLE = "Ankr Premium Credit Estimator";
const SUB =
  "An independent sizing calculator built around Ankr's published API Credit pricing. Move the sliders to model your chain mix, method profile, and peak throughput, then see which Ankr Service Plan (Public, Freemium, Premium PAYG, Premium Deal, Enterprise) fits and what your monthly USD cost looks like.";

// Ankr published API credit weights for representative methods.
// Source: ankr.com/docs/rpc-service/pricing/ (per-chain credit table).
// Numbers are the published averages. Beacon/Solana methods carry a higher per-call credit weight than EVM reads.
const CREDITS = {
  // EVM reads
  eth_call: 30,
  eth_blockNumber: 10,
  eth_getBalance: 25,
  eth_getLogs: 75,
  eth_getTransactionByHash: 17,
  eth_getTransactionReceipt: 15,
  eth_getBlockByNumber: 16,
  // EVM writes
  eth_sendRawTransaction: 250,
  // Solana (heavier weight per call, $0.00005/credit, 500 credits)
  solana_call: 500,
  // Beacon chain (700 credits, $0.00007/credit)
  beacon_call: 700,
  // Trace/debug
  debug_trace: 309,
  trace_block: 71,
  // Advanced API (REST, replaces dozens of RPC calls)
  advanced_call: 700,
};

// Ankr USD-per-credit pricing (PAYG). Solana = $0.00005/credit, Beacon = $0.00007/credit.
// We use a blended PAYG rate of $0.00005/credit for EVM reads and writes (representative).
const USD_PER_CREDIT_EVM = 0.00005;
const USD_PER_CREDIT_SOLANA = 0.00005;
const USD_PER_CREDIT_BEACON = 0.00007;
const USD_PER_CREDIT_ADVANCED = 0.00007;

const FREEMIUM_CREDITS = 200_000_000; // 200M API credits / month at no charge
const PUBLIC_RPS = 30; // public-tier limit
const PREMIUM_RPS = 1500; // Premium-tier ceiling

type AddonChoice = "Advanced API (Token/NFT/Query)" | "Archive nodes" | "Trace + Debug" | "Multi-region routing" | "WebSocket subscriptions";

function App() {
  const [requestsPerMonth, setRequestsPerMonth] = useState(50_000_000); // 1M..2B
  const [peakRps, setPeakRps] = useState(120); // 10..5000
  const [evmShare, setEvmShare] = useState(60); // % EVM reads
  const [solanaShare, setSolanaShare] = useState(15); // % Solana
  const [beaconShare, setBeaconShare] = useState(0); // % Beacon chain
  const [logsShare, setLogsShare] = useState(10); // % eth_getLogs
  const [writeShare, setWriteShare] = useState(5); // % writes
  const [traceShare, setTraceShare] = useState(0); // % trace + debug
  const [advancedShare, setAdvancedShare] = useState(10); // % Advanced API REST
  const [chains, setChains] = useState(3); // 1..15
  const [regions, setRegions] = useState(2); // 1..6 geographic regions served
  const [addons, setAddons] = useState<AddonChoice[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [toast, setToast] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  const toggleAddon = (a: AddonChoice) => {
    setAddons((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  // Normalize shares
  const normalized = useMemo(() => {
    const sum = evmShare + solanaShare + beaconShare + logsShare + writeShare + traceShare + advancedShare;
    const scale = sum > 100 ? 100 / sum : 1;
    const e = evmShare * scale;
    const s = solanaShare * scale;
    const b = beaconShare * scale;
    const l = logsShare * scale;
    const w = writeShare * scale;
    const t = traceShare * scale;
    const a = advancedShare * scale;
    const misc = Math.max(0, 100 - (e + s + b + l + w + t + a));
    return { e, s, b, l, w, t, a, misc };
  }, [evmShare, solanaShare, beaconShare, logsShare, writeShare, traceShare, advancedShare]);

  // Estimated monthly API credit consumption by method weight
  const monthlyCredits = useMemo(() => {
    const total = requestsPerMonth;
    const evmReadMix =
      CREDITS.eth_call * 0.55 +
      CREDITS.eth_getBalance * 0.2 +
      CREDITS.eth_blockNumber * 0.1 +
      CREDITS.eth_getBlockByNumber * 0.1 +
      CREDITS.eth_getTransactionReceipt * 0.05;
    const traceMix = CREDITS.debug_trace * 0.5 + CREDITS.trace_block * 0.5;

    const credits =
      total * (normalized.e / 100) * evmReadMix +
      total * (normalized.s / 100) * CREDITS.solana_call +
      total * (normalized.b / 100) * CREDITS.beacon_call +
      total * (normalized.l / 100) * CREDITS.eth_getLogs +
      total * (normalized.w / 100) * CREDITS.eth_sendRawTransaction +
      total * (normalized.t / 100) * traceMix +
      total * (normalized.a / 100) * CREDITS.advanced_call +
      total * (normalized.misc / 100) * CREDITS.eth_call;

    return Math.round(credits);
  }, [requestsPerMonth, normalized]);

  // Estimated monthly USD cost on PAYG (after Freemium 200M credits free)
  const monthlyUSD = useMemo(() => {
    const total = requestsPerMonth;
    // Each segment's credit cost converted to USD via segment-specific rate
    const evmReadMix =
      CREDITS.eth_call * 0.55 +
      CREDITS.eth_getBalance * 0.2 +
      CREDITS.eth_blockNumber * 0.1 +
      CREDITS.eth_getBlockByNumber * 0.1 +
      CREDITS.eth_getTransactionReceipt * 0.05;
    const traceMix = CREDITS.debug_trace * 0.5 + CREDITS.trace_block * 0.5;

    const evmUSD = total * (normalized.e / 100) * evmReadMix * USD_PER_CREDIT_EVM;
    const solUSD = total * (normalized.s / 100) * CREDITS.solana_call * USD_PER_CREDIT_SOLANA;
    const beaconUSD = total * (normalized.b / 100) * CREDITS.beacon_call * USD_PER_CREDIT_BEACON;
    const logsUSD = total * (normalized.l / 100) * CREDITS.eth_getLogs * USD_PER_CREDIT_EVM;
    const writeUSD = total * (normalized.w / 100) * CREDITS.eth_sendRawTransaction * USD_PER_CREDIT_EVM;
    const traceUSD = total * (normalized.t / 100) * traceMix * USD_PER_CREDIT_EVM;
    const advUSD = total * (normalized.a / 100) * CREDITS.advanced_call * USD_PER_CREDIT_ADVANCED;
    const miscUSD = total * (normalized.misc / 100) * CREDITS.eth_call * USD_PER_CREDIT_EVM;

    const grossUSD = evmUSD + solUSD + beaconUSD + logsUSD + writeUSD + traceUSD + advUSD + miscUSD;
    // Freemium covers first 200M credits free
    const freeFraction = Math.min(1, FREEMIUM_CREDITS / Math.max(1, monthlyCredits));
    const billable = Math.max(0, grossUSD * (1 - freeFraction));
    return billable;
  }, [requestsPerMonth, normalized, monthlyCredits]);

  // Plan recommendation
  const planRec = useMemo(() => {
    if (monthlyCredits <= FREEMIUM_CREDITS && peakRps <= PUBLIC_RPS && chains <= 3) {
      return {
        plan: "Public",
        reason: "Inside Public-tier rate limits and credit ceiling. Free public endpoints fit, but expect to graduate to Freemium once you need private endpoints.",
        priceLine: "$0/month",
      };
    }
    if (monthlyCredits <= FREEMIUM_CREDITS && peakRps <= PUBLIC_RPS) {
      return {
        plan: "Freemium",
        reason: `Under the 200M credits/month Freemium ceiling at Public-tier rate limits. ${chains} chains is within Freemium's 65+ chain coverage.`,
        priceLine: "$0/month (Public-tier rate limits)",
      };
    }
    if (peakRps > PREMIUM_RPS || monthlyCredits > 5_000_000_000) {
      return {
        plan: "Enterprise",
        reason: `At ${(monthlyCredits / 1_000_000_000).toFixed(2)}B credits/month and ${peakRps} req/sec peak, Enterprise's dedicated nodes, custom SLAs, and 80+ chain coverage are the obvious fit.`,
        priceLine: "Custom pricing · contact Ankr sales",
      };
    }
    if (monthlyCredits > 1_500_000_000) {
      return {
        plan: "Premium Deal",
        reason: `At ${(monthlyCredits / 1_000_000_000).toFixed(2)}B credits/month, a committed-spend annual contract typically beats PAYG. Unlocks 1500 req/sec, 55+ chains, 3 projects, multi-project stats, team accounts.`,
        priceLine: "Annual committed spend · 10 to 25% discount over PAYG typical",
      };
    }
    return {
      plan: "Premium PAYG",
      reason: `Above Freemium ceiling but below volume where Deal commits earn back. Premium PAYG charges per credit (Solana $0.00005, Beacon $0.00007) with private endpoints and 1500 req/sec.`,
      priceLine: `Estimated ~$${monthlyUSD.toFixed(0)}/month after Freemium`,
    };
  }, [monthlyCredits, peakRps, chains, monthlyUSD]);

  // Add-on fitness scores
  const addonFit = useMemo(() => {
    const fit: Record<AddonChoice, { score: number; reason: string }> = {
      "Advanced API (Token/NFT/Query)": {
        score: Math.min(100, Math.round(normalized.a * 5 + (normalized.l > 10 ? 20 : 5) + (chains > 3 ? 10 : 0))),
        reason:
          "Advanced API replaces dozens of raw RPC calls per portfolio/NFT/transaction-history query with one REST call. Higher Advanced share or heavy getLogs usage means a bigger payoff.",
      },
      "Archive nodes": {
        score: Math.min(100, Math.round(normalized.t * 6 + (chains > 4 ? 20 : 5))),
        reason:
          "Archive access is required for trace_block, debug_traceTransaction, and historical state reads beyond ~128 blocks. Trace usage above 5% of mix makes archive a hard requirement.",
      },
      "Trace + Debug": {
        score: Math.min(100, Math.round(normalized.t * 5 + (writeShare > 5 ? 20 : 5))),
        reason:
          "Trace and debug methods (309 credits/call for debug_traceTransaction, 71 for trace_block) are premium-only. Heavy write traffic plus any trace usage makes this clearly worth enabling.",
      },
      "Multi-region routing": {
        score: Math.min(100, Math.round(regions * 12 + (peakRps > 500 ? 25 : 5))),
        reason:
          "Ankr's DePIN spans 30+ regions and 760k geo locations. Multi-region traffic plus high peak RPS means routing latency wins translate directly to user-perceived performance.",
      },
      "WebSocket subscriptions": {
        score: Math.min(100, Math.round((logsShare > 10 ? 30 : 5) + (writeShare > 5 ? 20 : 5) + (advancedShare > 0 ? 10 : 0))),
        reason:
          "WSS eth_subscribe and Solana account subscriptions remove the polling overhead that drives most eth_getLogs and getSignaturesForAddress consumption.",
      },
    };
    return fit;
  }, [normalized, writeShare, peakRps, chains, regions, logsShare, advancedShare]);

  const tradeoffs = useMemo(() => {
    const out: string[] = [];
    if (logsShare > 15)
      out.push(
        "eth_getLogs share above 15% is expensive at 75 credits per call. WebSocket subscriptions or Advanced API getEvents typically replace dozens of getLogs calls."
      );
    if (writeShare > 10)
      out.push(
        "eth_sendRawTransaction at 250 credits per call plus retries is one of the most expensive lines on Ankr PAYG. Idempotent submission and gas-bumping logic save real dollars at this volume."
      );
    if (normalized.s > 30 && peakRps > 200)
      out.push(
        "High Solana share with high peak RPS hits Ankr's per-method pricing hardest (500 credits/call at $0.00005). Solana getProgramAccounts in particular is worth caching aggressively."
      );
    if (normalized.b > 5)
      out.push(
        "Beacon chain reads carry the highest per-credit rate ($0.00007 vs $0.00005). Worth confirming whether you actually need Beacon or whether execution-layer reads suffice."
      );
    if (peakRps > PREMIUM_RPS)
      out.push(
        `Peak RPS ${peakRps} exceeds the Premium 1500 req/sec ceiling. Either Enterprise dedicated nodes or a multi-tenant strategy across providers is needed to absorb peaks.`
      );
    if (chains > 6)
      out.push(
        `${chains} chains is above Premium's 55+ chain coverage threshold but below Enterprise's 80+. Worth checking which chains you actually need archive on, since archive coverage is the typical gating factor.`
      );
    if (normalized.t > 5 && !addons.includes("Archive nodes"))
      out.push(
        "Trace + debug usage above 5% without archive selection is inconsistent. Archive is required for historical trace and debug operations."
      );
    if (normalized.a > 25)
      out.push(
        "Advanced API at 700 credits per call sounds expensive but typically replaces 20 to 40 raw RPC calls per query. At your share, this is already paying off versus building it in-house."
      );
    return out.slice(0, 7);
  }, [logsShare, writeShare, normalized, peakRps, chains, addons]);

  const measureNext = [
    "Top 10 RPC methods by credit consumption in your last 30 days, segmented by chain.",
    "Share of eth_getLogs that could be replaced by WebSocket subscriptions or Advanced API getEvents.",
    "Solana getProgramAccounts hit ratio: how much benefit does aggressive caching deliver?",
    "Burst-to-steady ratio on peak RPS to size against the Premium 1500 req/sec ceiling.",
    "API credits per active wallet to model unit economics at scale.",
  ];
  const askInternal = [
    "Which methods drive most of our credit consumption, and are any of them avoidable with subscriptions or caching?",
    "Are we paying Lido/Jito-equivalent integration costs that ankrETH or ankrBNB would replace?",
    "How many of our chains genuinely need archive access vs. light state reads?",
    "Does our peak fit inside Premium's 1500 req/sec ceiling, or do we already need Enterprise dedicated nodes?",
    "What is our region-weighted p99 latency, and would Ankr's 30+ region DePIN routing improve it?",
  ];
  const askAnkr = [
    "What is the credit weight on the methods we use most (eth_call, eth_getLogs, Solana getProgramAccounts)?",
    "At what monthly credit volume does Premium Deal start to beat PAYG?",
    "Are Trace, Debug, and archive methods bundled with Premium, or are they separately priced?",
    "What is the SLA on Premium PAYG vs. Premium Deal vs. Enterprise?",
    "What is the cost delta between Freemium (200M credits) and the smallest Premium commitment?",
  ];

  const brief = useMemo(() => {
    const lines: string[] = [];
    lines.push(TITLE);
    lines.push(`Estimated monthly API credits: ${monthlyCredits.toLocaleString()}`);
    lines.push(`Estimated monthly USD (PAYG, after Freemium): $${monthlyUSD.toFixed(2)}`);
    lines.push(`Recommended Service Plan: ${planRec.plan} · ${planRec.priceLine}`);
    lines.push("");
    lines.push("Inputs:");
    lines.push(`  • Active chains: ${chains}`);
    lines.push(`  • Geographic regions served: ${regions}`);
    lines.push(`  • Requests / month: ${requestsPerMonth.toLocaleString()}`);
    lines.push(`  • Peak RPS: ${peakRps}`);
    lines.push(`  • Method mix: EVM ${normalized.e.toFixed(0)}% / Solana ${normalized.s.toFixed(0)}% / Beacon ${normalized.b.toFixed(0)}% / getLogs ${normalized.l.toFixed(0)}% / writes ${normalized.w.toFixed(0)}% / trace ${normalized.t.toFixed(0)}% / advanced ${normalized.a.toFixed(0)}% / misc ${normalized.misc.toFixed(0)}%`);
    lines.push(`  • Add-ons in scope: ${addons.length ? addons.join(", ") : "none"}`);
    lines.push("");
    lines.push("Add-on fitness:");
    (Object.keys(addonFit) as AddonChoice[]).forEach((k) => {
      lines.push(`  - ${k}: ${addonFit[k].score}/100 · ${addonFit[k].reason}`);
    });
    lines.push("");
    lines.push("Likely tradeoffs:");
    tradeoffs.forEach((p) => lines.push(`  - ${p}`));
    lines.push("");
    lines.push("What to measure next:");
    measureNext.forEach((p) => lines.push(`  - ${p}`));
    lines.push("");
    lines.push("Questions to ask internally:");
    askInternal.forEach((p) => lines.push(`  - ${p}`));
    lines.push("");
    lines.push("Questions to ask Ankr:");
    askAnkr.forEach((p) => lines.push(`  - ${p}`));
    lines.push("");
    lines.push("Disclaimer: directional sizing based on Ankr's published API credit table and PAYG pricing. Real bills depend on actual method-by-method usage and per-chain credit weights.");
    return lines.join("\n");
  }, [chains, regions, requestsPerMonth, peakRps, normalized, addons, monthlyCredits, monthlyUSD, planRec, addonFit, tradeoffs]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setToast(true); setTimeout(() => setToast(false), 1600);
    } catch {
      const ta = document.createElement("textarea"); ta.value = brief; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
      setToast(true); setTimeout(() => setToast(false), 1600);
    }
  };

  const onGenerate = () => { setShowResult(true); setTimeout(() => ref.current?.scrollIntoView({behavior:"smooth", block:"start"}), 50); };

  const meterColor = (v: number) => v < 40 ? "#16a34a" : v < 70 ? "#d97706" : "#dc2626";

  const fmtCredits = (n: number) => {
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
    return n.toLocaleString();
  };

  return (
    <div className="wrap">
      <header className="brand-bar">
        <a
          href={BRAND.homepage}
          target="_blank"
          rel="noopener noreferrer"
          className="brand-logo"
          aria-label={BRAND.company}
        >
          <span dangerouslySetInnerHTML={{ __html: BRAND.logoSvg }} />
        </a>
        <span className="brand-chip">Independent calculator</span>
      </header>
      <div className="eyebrow">Sizing tool · Ankr API Credit pricing · Pattern-based</div>
      <h1>{TITLE}</h1>
      <p className="lede">{SUB}</p>

      <div className="card">
        <div className="row">
          <div>
            <label>Active chains: <span className="num">{chains}</span></label>
            <input type="range" min={1} max={15} value={chains} onChange={e => setChains(+e.target.value)} />
          </div>
          <div>
            <label>Requests / month: <span className="num">{requestsPerMonth.toLocaleString()}</span></label>
            <input type="range" min={1_000_000} max={2_000_000_000} step={1_000_000} value={requestsPerMonth} onChange={e => setRequestsPerMonth(+e.target.value)} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <div>
            <label>Peak RPS: <span className="num">{peakRps.toLocaleString()}</span></label>
            <input type="range" min={10} max={5000} step={10} value={peakRps} onChange={e => setPeakRps(+e.target.value)} />
          </div>
          <div>
            <label>Geographic regions served: <span className="num">{regions}</span></label>
            <input type="range" min={1} max={6} value={regions} onChange={e => setRegions(+e.target.value)} />
          </div>
        </div>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
          <label style={{ marginBottom: 12, fontWeight: 600, color: "var(--text)" }}>Method mix (% of total requests)</label>
          <div className="row3">
            <div>
              <label>EVM reads: <span className="num">{evmShare}%</span></label>
              <input type="range" min={0} max={100} value={evmShare} onChange={e => setEvmShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>~25 credits avg</div>
            </div>
            <div>
              <label>Solana methods: <span className="num">{solanaShare}%</span></label>
              <input type="range" min={0} max={100} value={solanaShare} onChange={e => setSolanaShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>500 credits each, $0.00005</div>
            </div>
            <div>
              <label>Beacon chain: <span className="num">{beaconShare}%</span></label>
              <input type="range" min={0} max={100} value={beaconShare} onChange={e => setBeaconShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>700 credits, $0.00007</div>
            </div>
          </div>
          <div className="row3" style={{ marginTop: 12 }}>
            <div>
              <label>eth_getLogs: <span className="num">{logsShare}%</span></label>
              <input type="range" min={0} max={100} value={logsShare} onChange={e => setLogsShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>75 credits each</div>
            </div>
            <div>
              <label>Writes (sendRawTransaction): <span className="num">{writeShare}%</span></label>
              <input type="range" min={0} max={100} value={writeShare} onChange={e => setWriteShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>250 credits each</div>
            </div>
            <div>
              <label>Trace + Debug: <span className="num">{traceShare}%</span></label>
              <input type="range" min={0} max={100} value={traceShare} onChange={e => setTraceShare(+e.target.value)} />
              <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>71 to 309 credits</div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <label>Advanced API (Token/NFT/Query/Earnings, REST): <span className="num">{advancedShare}%</span></label>
            <input type="range" min={0} max={100} value={advancedShare} onChange={e => setAdvancedShare(+e.target.value)} />
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>700 credits each, replaces dozens of raw RPC calls</div>
          </div>
          <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 10 }}>
            Total mix: {(normalized.e + normalized.s + normalized.b + normalized.l + normalized.w + normalized.t + normalized.a).toFixed(0)}% accounted for, {normalized.misc.toFixed(0)}% misc EVM reads.
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <label>Add-ons in scope (toggle any combination)</label>
          <div className="pillgroup">
            {(["Advanced API (Token/NFT/Query)", "Archive nodes", "Trace + Debug", "Multi-region routing", "WebSocket subscriptions"] as AddonChoice[]).map(a => (
              <button key={a} type="button" className={"pill " + (addons.includes(a) ? "active" : "")} onClick={() => toggleAddon(a)}>{a}</button>
            ))}
          </div>
        </div>

        <div style={{ marginTop: 18, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={onGenerate}>Calculate plan & credit sizing</button>
        </div>
      </div>

      {showResult && (
        <div ref={ref}>
          <div className="row3">
            <div className="card tight">
              <div className="eyebrow">Estimated monthly credits</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{fmtCredits(monthlyCredits)}</div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>Based on Ankr's published per-method credit table.</div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Recommended Service Plan</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6, color: "var(--accent)" }}>{planRec.plan}</div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>{planRec.priceLine}</div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Freemium headroom</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>
                {Math.max(0, Math.round(((FREEMIUM_CREDITS - monthlyCredits) / FREEMIUM_CREDITS) * 100))}%
              </div>
              <div className="meter">
                <div style={{
                  width: Math.min(100, (monthlyCredits / FREEMIUM_CREDITS) * 100) + "%",
                  background: meterColor(Math.min(100, (monthlyCredits / FREEMIUM_CREDITS) * 100))
                }} />
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>200M credits/month free.</div>
            </div>
          </div>

          <div className="card">
            <h2>Plan recommendation</h2>
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>
              <strong>{planRec.plan}.</strong> {planRec.reason}
            </div>
            <div style={{ marginTop: 8, color: "var(--muted)", fontSize: 13 }}>{planRec.priceLine}</div>
          </div>

          <div className="card">
            <h2>Add-on fitness</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {(Object.keys(addonFit) as AddonChoice[]).map((k) => (
                <div key={k}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{k}</strong>
                    <span className="num">{addonFit[k].score} / 100</span>
                  </div>
                  <div className="meter"><div style={{ width: addonFit[k].score + "%", background: meterColor(100 - addonFit[k].score) }} /></div>
                  <div style={{ color: "var(--muted)", fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>{addonFit[k].reason}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>Likely tradeoffs</h2>
            <ul className="ticks">
              {tradeoffs.length === 0 && <li>No major tradeoffs flagged. Healthy starting profile for Ankr's product surface.</li>}
              {tradeoffs.map((p,i) => <li key={i}>{p}</li>)}
            </ul>
          </div>

          <div className="row">
            <div className="card tight">
              <h2>What to measure next</h2>
              <ul className="ticks">{measureNext.map((p,i) => <li key={i}>{p}</li>)}</ul>
            </div>
            <div className="card tight">
              <h2>Questions to ask internally</h2>
              <ul className="ticks">{askInternal.map((p,i) => <li key={i}>{p}</li>)}</ul>
            </div>
          </div>

          <div className="card">
            <h2>Questions to ask Ankr</h2>
            <ul className="ticks">{askAnkr.map((p,i) => <li key={i}>{p}</li>)}</ul>
          </div>

          <div className="card">
            <h2>What this does not prove</h2>
            <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
              Credit weights vary by method and conditional behavior (eth_getLogs scales with block range, debug_traceTransaction varies by trace depth). This calculator uses Ankr's published per-method credit averages. Real bills will vary. Use the shape of the answer to inform a sales conversation, not as the final bill.
            </div>
          </div>

          <div className="card">
            <button className="btn" onClick={onCopy}>Copy calculator brief</button>
          </div>
        </div>
      )}

      <div className="footer-note">
        Independent sizing tool built around Ankr's published API Credit pricing (Public free, Freemium 200M credits/month free, Premium PAYG per credit, Premium Deal annual commit, Enterprise custom). Credit weights per method come from Ankr's documented pricing table. Not affiliated with Ankr. No data leaves your browser.
      </div>

      <footer className="attribution">{BRAND.attribution}</footer>

      <div className={"toast " + (toast ? "show" : "")}>Brief copied to clipboard</div>
    </div>
  );
}

export default App;
