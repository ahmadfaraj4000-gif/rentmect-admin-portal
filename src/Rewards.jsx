import React, { useEffect, useState, useRef } from "react";
import { ScanLine, QrCode, Search, Plus } from "lucide-react";
import "./rewards.css";
function Camera({ choose }) {
  const ref = useRef(null);
  const [message, setMessage] = useState("Starting camera…");
  useEffect(() => {
    let stopped = false,
      stream,
      timer;
    async function start() {
      try {
        const { default: decode } = await import("jsqr");
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = ref.current;
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        setMessage("Center the member QR in the frame.");
        const canvas = document.createElement("canvas");
        const c = canvas.getContext("2d", { willReadFrequently: true });
        canvas.width = canvas.height = 540;
        timer = setInterval(() => {
          const w = video.videoWidth,
            h = video.videoHeight,
            s = Math.min(w, h);
          if (!s || stopped) return;
          c.drawImage(video, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 540, 540);
          const qr = decode(c.getImageData(0, 0, 540, 540).data, 540, 540);
          if (!qr) return;
          if (/^RM-[a-f0-9-]{36}$/.test(qr.data)) {
            clearInterval(timer);
            choose(qr.data.slice(3));
          } else setMessage("Use the member card QR, not the sign-up code.");
        }, 180);
      } catch {
        setMessage(
          "Camera unavailable. Close this window and search by name or phone.",
        );
      }
    }
    start();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <>
      <div className="viewfinder">
        <video ref={ref} playsInline muted />
      </div>
      <p role="status">{message}</p>
    </>
  );
}
export default function Rewards({ client }) {
  const [mode, setMode] = useState(""),
    [query, setQuery] = useState(""),
    [member, setMember] = useState(null),
    [results, setResults] = useState([]),
    [rid, setRid] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const dialog = useRef(null),
    lock = useRef(false);
  useEffect(() => {
    if (mode) dialog.current.showModal();
    else dialog.current.close();
  }, [mode]);
  async function request(args) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMsg("");
    setMode("");
    try {
      const { data, error } = await client.rpc("manage_rewards", args);
      if (error) throw error;
      if (Array.isArray(data)) {
        setResults(data);
        setMember(null);
        if (!data.length) setMsg("No matching members.");
        return;
      }
      setResults([]);
      setMember(data);
      setRid(args.rid || args.undo_id ? "" : data.rentals[0]?.id || "");
      if (args.rid)
        setMsg(
          data.points % 4
            ? "Point added."
            : "Point added. A 25% code is ready.",
        );
      if (args.undo_id) setMsg("Point removed.");
    } catch (e) {
      setMsg(e.message || "Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="rm-rewards">
      <div className="rm-actions">
        <button type="button" disabled={busy} onClick={() => setMode("scan")}>
          <ScanLine />
          Scan member card
        </button>
        <button type="button" onClick={() => setMode("show")}>
          <QrCode />
          Show signup QR
        </button>
      </div>
      <dialog
        ref={dialog}
        onCancel={() => setMode("")}
        aria-label={
          mode === "scan" ? "Scan member card" : "Join RentMe CT Rewards"
        }
      >
        <button type="button" onClick={() => setMode("")}>
          Close
        </button>
        {mode === "scan" ? (
          <Camera
            choose={(mid) => {
              setMember(null);
              request({ mid });
            }}
          />
        ) : mode === "show" ? (
          <>
            <h2>RentMe CT Rewards</h2>
            <p>Scan to join or open your card</p>
            <img
              src="https://rentmect.com/rewards/counter.svg"
              alt="Scan to join RentMe CT Rewards"
            />
            <strong>rentmect.com/rewards</strong>
            <p>Four rentals earn 25% off a future base rate.</p>
            <a
              href="https://rentmect.com/rewards/counter.pdf"
              target="_blank"
              rel="noopener"
            >
              Print signup QR (PDF)
            </a>
          </>
        ) : null}
      </dialog>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          request({ search_term: query.trim() });
        }}
      >
        <input
          type="search"
          aria-label="Full name or phone"
          placeholder="Full name or phone"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setMember(null);
            setResults([]);
            setMsg("");
          }}
          disabled={busy}
        />
        <button
          disabled={busy || query.trim().length < 2}
          aria-label="Search members"
        >
          <Search />
        </button>
      </form>
      <p role="status">{busy ? "Checking…" : msg}</p>
      {results.map((m) => (
        <button
          key={m.id}
          disabled={busy}
          onClick={() => request({ mid: m.id })}
        >
          {m.full_name} · {m.phone}
        </button>
      ))}
      {member && (
        <article>
          <h3>{member.name}</h3>
          {member.phone}
          <p>
            <strong>
              {member.points % 4 || (member.coupons.length ? 4 : 0)} of 4
            </strong>{" "}
            · {member.points} lifetime points
          </p>
          {member.coupons.map((code) => (
            <p key={code}>
              25% off · <code>{code}</code>
            </p>
          ))}
          {member.rentals.length ? (
            <>
              <select
                aria-label="Rental pickup"
                value={rid}
                onChange={(e) => setRid(e.target.value)}
                disabled={busy}
              >
                <option value="">Select another pickup</option>
                {member.rentals.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.pickup_date} · {r.name} · {r.id.slice(0, 6)}
                  </option>
                ))}
              </select>
              <button
                className="rm-add"
                disabled={busy || !rid}
                onClick={() => request({ mid: member.id, rid })}
              >
                <Plus />
                Add point
              </button>
            </>
          ) : (
            <p>No uncredited pickups for this phone number.</p>
          )}
          <h4>Recent activity</h4>
          {member.history.map((h) => (
            <div key={h.id} className="rm-row">
              <span>
                {h.pickup_date} · {h.rental.slice(0, 6)}
                <br />
                {h.reversed
                  ? "Reversed"
                  : "+1 on " + new Date(h.awarded).toLocaleDateString()}
              </span>
              {!h.reversed && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove this point? If needed, the latest unused coupon will be cancelled.",
                      )
                    )
                      request({ mid: member.id, undo_id: h.id });
                  }}
                >
                  Undo
                </button>
              )}
            </div>
          ))}
        </article>
      )}
    </div>
  );
}
